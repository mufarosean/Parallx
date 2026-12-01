// electron/database.cjs — SQLite database manager for the Electron main process
//
// Manages the lifecycle of a per-workspace SQLite database:
//   - open(dbPath)  → open or create database, enable WAL + foreign keys
//   - close()       → close the current database cleanly
//   - migrate(dir)  → apply *.sql migration files in order
//   - run/get/all   → execute SQL with parameter binding
//
// The database file lives at <workspacePath>/.parallx/data.db.
// Migrations are tracked in a `_migrations` table so each is applied once.
//
// This module runs only in the Electron main process (CommonJS).

const Database = require('better-sqlite3');
const undoLog = require('./undoLog.cjs');
const path = require('path');
const fs = require('fs');
const sqliteVec = require('sqlite-vec');

// ─── DatabaseManager ─────────────────────────────────────────────────────────

const { preparedStatement } = require('./statementCache.cjs');

class DatabaseManager {
  /** @type {import('better-sqlite3').Database | null} */
  _db = null;
  /** Prepared statements by SQL text; cleared when the database closes. */
  _statements = new Map();

  /** @type {string | null} */
  _dbPath = null;

  // ── Open / Close ──

  /**
   * Open (or create) a SQLite database at the given path.
   * Enables WAL mode and foreign key enforcement.
   *
   * @param {string} dbPath — absolute path to the database file
   */
  open(dbPath) {
    if (this._db) {
      this.close();
    }

    // Ensure the parent directory exists
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this._db = new Database(dbPath);
    this._dbPath = dbPath;
    this._statements.clear();

    // performance PRAGMAs.
    //
    // journal_mode = WAL: writers don't block readers; fsync only on
    //   checkpoint (not per commit). Big win on slow disks (USB).
    // synchronous = NORMAL: safe with WAL. Cuts fsync count by trading
    //   a tiny durability window (an OS crash within ~ms of commit
    //   could lose the most recent transactions — already accepted by
    //   the autosave debounce model).
    // wal_autocheckpoint = 1000: keep WAL bounded on long sessions.
    // temp_store = MEMORY: keep intermediate sort/group/CTE data in
    //   RAM rather than spilling to the workspace volume.
    this._db.pragma('journal_mode = WAL');
    this._db.pragma('synchronous = NORMAL');
    this._db.pragma('wal_autocheckpoint = 1000');
    this._db.pragma('temp_store = MEMORY');
    // cache_size: 32 MB of pages in memory (negative = KiB); mmap_size: read
    // the file through the OS page cache up to 256 MB instead of copying.
    this._db.pragma('cache_size = -32000');
    this._db.pragma('mmap_size = 268435456');

    // Enforce foreign key constraints
    this._db.pragma('foreign_keys = ON');

    // Load sqlite-vec extension for vector similarity search
    sqliteVec.load(this._db);

    console.log(`[DatabaseManager] Opened database: ${dbPath}`);
  }

  _prepare(sql) {
    return preparedStatement(this._statements, this._db, sql);
  }

  /**
   * Close the current database cleanly.
   */
  close() {
    this._statements.clear();
    if (this._db) {
      try {
        this._db.close();
        console.log(`[DatabaseManager] Closed database: ${this._dbPath}`);
      } catch (err) {
        console.error(`[DatabaseManager] Error closing database:`, err.message);
      }
      this._db = null;
      this._dbPath = null;
    }
  }

  /**
   * Whether a database is currently open.
   * @returns {boolean}
   */
  get isOpen() {
    return this._db !== null;
  }

  /**
   * The path to the currently open database.
   * @returns {string | null}
   */
  get currentPath() {
    return this._dbPath;
  }

  // ── Migrations ──

  /** The table that records applied migrations; created on first use. */
  _ensureMigrationsTable() {
    this._db.exec(`
      CREATE TABLE IF NOT EXISTS _migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
  }

  /**
   * Apply SQL migration files from a directory.
   *
   * Reads all `*.sql` files, sorts them lexicographically, and applies
   * any that haven't been recorded in the `_migrations` table yet.
   * Each migration runs inside a transaction for atomicity.
   *
   * @param {string} migrationsDir — directory containing *.sql files
   */
  migrate(migrationsDir) {
    this._ensureOpen();
    this._ensureMigrationsTable();

    // Read migration files
    let files;
    try {
      files = fs.readdirSync(migrationsDir)
        .filter(f => f.endsWith('.sql'))
        .sort(); // lexicographic: 001_xxx.sql, 002_xxx.sql, ...
    } catch (err) {
      console.warn(`[DatabaseManager] Cannot read migrations directory "${migrationsDir}":`, err.message);
      return;
    }

    if (files.length === 0) {
      console.log('[DatabaseManager] No migration files found');
      return;
    }

    // Get already-applied migrations
    const applied = new Set(
      this._prepare('SELECT name FROM _migrations').all().map(r => r.name),
    );

    let appliedCount = 0;
    for (const file of files) {
      if (applied.has(file)) continue;

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      const runMigration = this._db.transaction(() => {
        this._db.exec(sql);
        this._prepare('INSERT INTO _migrations (name) VALUES (?)').run(file);
      });

      try {
        runMigration();
        appliedCount++;
        console.log(`[DatabaseManager] Applied migration: ${file}`);
      } catch (err) {
        console.error(`[DatabaseManager] Migration "${file}" failed:`, err.message);
        throw err; // Fail fast — don't skip broken migrations
      }
    }

    if (appliedCount > 0) {
      console.log(`[DatabaseManager] ${appliedCount} migration(s) applied`);
    } else {
      console.log('[DatabaseManager] All migrations already applied');
    }
  }

  // ── Query Methods ──

  /**
   * Execute a SQL statement with optional parameters.
   * Use for INSERT, UPDATE, DELETE, CREATE, etc.
   *
   * @param {string} sql — SQL statement
   * @param {any[]} [params] — bound parameters
   * @returns {{ changes: number, lastInsertRowid: number | bigint }}
   */
  run(sql, params = []) {
    this._ensureOpen();
    return this._prepare(sql).run(...params);
  }

  /** What a run changes here, noted so it can be taken back (undoLog.cjs). */
  undo(op, captureId, opts) {
    this._ensureOpen();
    return undoLog.run(this._db, op, captureId, opts);
  }

  /**
   * Fetch a single row. Returns undefined if no match.
   *
   * @param {string} sql — SQL query
   * @param {any[]} [params] — bound parameters
   * @returns {object | undefined}
   */
  get(sql, params = []) {
    this._ensureOpen();
    return this._prepare(sql).get(...params);
  }

  /**
   * Fetch all matching rows.
   *
   * @param {string} sql — SQL query
   * @param {any[]} [params] — bound parameters
   * @returns {object[]}
   */
  all(sql, params = []) {
    this._ensureOpen();
    return this._prepare(sql).all(...params);
  }

  /**
   * Execute multiple operations inside a single IMMEDIATE transaction.
   *
   * Each operation is `{ type: 'run' | 'get' | 'all', sql: string, params?: any[] }`.
   * Returns an array of results in the same order. For 'run' operations the
   * result is `{ changes, lastInsertRowid }`; for 'get' it is the row or
   * undefined; for 'all' it is the array of rows.
   *
   * @param {{ type: 'run' | 'get' | 'all', sql: string, params?: any[] }[]} operations
   * @returns {any[]}
   */
  runTransaction(operations) {
    this._ensureOpen();

    const txn = this._db.transaction(() => {
      const results = [];
      let lastRowId = null;
      for (const op of operations) {
        // Replace '$lastRowId' sentinel with the most recent INSERT's rowid.
        // This lets callers reference an auto-generated rowid from a preceding
        // INSERT without needing a round-trip to the renderer.
        const params = (op.params || []).map(p =>
          p === '$lastRowId' ? lastRowId : p,
        );
        let result;
        switch (op.type) {
          case 'run':
            result = this._prepare(op.sql).run(...params);
            // Atomicity guard: an op flagged `expectChanges` that matches 0 rows
            // means its optimistic-concurrency `WHERE ... revision = ?` clause
            // missed (a concurrent writer bumped the revision). Throw so
            // better-sqlite3 rolls back the ENTIRE transaction. Without this, a
            // prior INSERT in the same op list commits while this guarded UPDATE
            // silently no-ops — the canvas sub-page "nested in the sidebar but no
            // card in the parent" half-apply. The message contains "revision
            // conflict" so callers' retry-on-conflict logic re-runs cleanly.
            if (op.expectChanges && result.changes === 0) {
              throw new Error('revision conflict: guarded transaction op affected 0 rows');
            }
            if (result.lastInsertRowid != null) {
              lastRowId = typeof result.lastInsertRowid === 'bigint'
                ? Number(result.lastInsertRowid)
                : result.lastInsertRowid;
            }
            results.push(result);
            break;
          case 'get':
            results.push(this._prepare(op.sql).get(...params));
            break;
          case 'all':
            results.push(this._prepare(op.sql).all(...params));
            break;
          default:
            throw new Error(`[DatabaseManager] Unknown operation type: ${op.type}`);
        }
      }
      return results;
    });

    return txn.immediate();
  }

  // ── Internal ──

  /**
   * Drop all tables and migration records belonging to an external tool.
   *
   * Finds tables by prefix (e.g. 'mo_' for media-organizer) and removes
   * matching entries from the `_migrations` table.
   *
   * @param {string} migrationPrefix — prefix of migration filenames (e.g. 'media-organizer')
   * @param {string} tablePrefix — prefix of table names (e.g. 'mo_')
   * @returns {{ droppedTables: string[], removedMigrations: number }}
   */
  dropToolData(migrationPrefix, tablePrefix) {
    this._ensureOpen();
    // A tool can be turned off or uninstalled before any migration has ever
    // run on this database (a fresh workspace, a tool with no migrations):
    // the records table must exist for the DELETE below to be a no-op
    // rather than an error.
    this._ensureMigrationsTable();

    // Validate prefixes to prevent SQL injection — only allow [a-zA-Z0-9_-]
    if (!/^[a-zA-Z0-9_-]+$/.test(migrationPrefix)) {
      throw new Error(`Invalid migration prefix: ${migrationPrefix}`);
    }
    if (!/^[a-zA-Z0-9_]+$/.test(tablePrefix)) {
      throw new Error(`Invalid table prefix: ${tablePrefix}`);
    }

    const dropAll = this._db.transaction(() => {
      // Find all tables matching the prefix
      const tables = this._db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE ? AND name != '_migrations'")
        .all(`${tablePrefix}%`)
        .map(r => r.name);

      // Drop each table
      for (const table of tables) {
        // Table names are from sqlite_master — safe to interpolate
        this._db.exec(`DROP TABLE IF EXISTS "${table}"`);
      }

      // Remove migration records
      const migResult = this._db
        .prepare('DELETE FROM _migrations WHERE name LIKE ?')
        .run(`${migrationPrefix}%`);

      return { droppedTables: tables, removedMigrations: migResult.changes };
    });

    const result = dropAll();
    console.log(
      `[DatabaseManager] Dropped tool data: ${result.droppedTables.length} tables, ` +
      `${result.removedMigrations} migration(s) for prefix "${migrationPrefix}"`,
    );
    return result;
  }

  /**
   * Throw if no database is open.
   */
  _ensureOpen() {
    if (!this._db) {
      throw new Error('[DatabaseManager] No database is open. Call open(dbPath) first.');
    }
  }
}

// ─── ExtensionDatabaseManager ────────────────────────────────────────────────
//
// Manages per-extension SQLite databases.  Each external extension gets its
// own database file at <workspace>/.parallx/extensions/<name>/data.db.
// Deleting the extension's folder removes all its data.

class ExtensionDatabaseManager {
  /** @type {Map<string, import('better-sqlite3').Database>} extensionId → db */
  _databases = new Map();

  /** @type {Map<string, string>} extensionId → dbPath */
  _paths = new Map();

  /** @type {Map<string, Map<string, any>>} extensionId → prepared statements by SQL text */
  _statements = new Map();

  /**
   * Open (or create) a database for the given extension.
   *
   * @param {string} extensionId — unique extension identifier (e.g. 'media-organizer')
   * @param {string} workspacePath — absolute path to the workspace root
   * @returns {string} The database file path.
   */
  open(extensionId, workspacePath) {
    // Already open for this extension — check if workspace path matches
    if (this._databases.has(extensionId)) {
      const cachedPath = this._paths.get(extensionId);
      const expectedPath = path.join(workspacePath, '.parallx', 'extensions', extensionId, 'data.db');
      if (cachedPath === expectedPath) {
        return cachedPath;
      }
      // Workspace changed — close stale connection before opening new one
      console.log(`[ExtensionDB] Workspace changed for "${extensionId}": closing stale DB at ${cachedPath}`);
      this.close(extensionId);
    }

    const extDir = path.join(workspacePath, '.parallx', 'extensions', extensionId);
    if (!fs.existsSync(extDir)) {
      fs.mkdirSync(extDir, { recursive: true });
    }

    const dbPath = path.join(extDir, 'data.db');
    const db = new Database(dbPath);
    // same performance PRAGMAs as the workspace DB.
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('wal_autocheckpoint = 1000');
    db.pragma('temp_store = MEMORY');
    db.pragma('cache_size = -32000');
    db.pragma('mmap_size = 268435456');
    db.pragma('foreign_keys = ON');
    sqliteVec.load(db);

    this._databases.set(extensionId, db);
    this._paths.set(extensionId, dbPath);
    this._statements.set(extensionId, new Map());

    console.log(`[ExtensionDB] Opened database for "${extensionId}": ${dbPath}`);
    return dbPath;
  }

  /**
   * Close the database for a specific extension.
   * @param {string} extensionId
   */
  close(extensionId) {
    const db = this._databases.get(extensionId);
    if (db) {
      try {
        db.close();
        console.log(`[ExtensionDB] Closed database for "${extensionId}"`);
      } catch (err) {
        console.error(`[ExtensionDB] Error closing database for "${extensionId}":`, err.message);
      }
      this._databases.delete(extensionId);
      this._paths.delete(extensionId);
      this._statements.delete(extensionId);
    }
  }

  /**
   * Close all open extension databases.
   */
  closeAll() {
    for (const id of [...this._databases.keys()]) {
      this.close(id);
    }
  }

  /**
   * Whether a database is open for the given extension.
   * @param {string} extensionId
   * @returns {boolean}
   */
  isOpen(extensionId) {
    return this._databases.has(extensionId);
  }

  /**
   * @param {string} extensionId
   * @returns {import('better-sqlite3').Database}
   */
  _getDb(extensionId) {
    const db = this._databases.get(extensionId);
    if (!db) {
      throw new Error(`[ExtensionDB] No database open for extension "${extensionId}". Call open() first.`);
    }
    return db;
  }

  /** The prepared statement for `sql` on the extension's database, reused across calls. */
  _prepare(extensionId, sql) {
    const db = this._getDb(extensionId);
    let cache = this._statements.get(extensionId);
    if (!cache) {
      cache = new Map();
      this._statements.set(extensionId, cache);
    }
    return preparedStatement(cache, db, sql);
  }

  /**
   * Run migrations for an extension.
   * @param {string} extensionId
   * @param {string} migrationsDir
   */
  migrate(extensionId, migrationsDir) {
    const db = this._getDb(extensionId);

    db.exec(`
      CREATE TABLE IF NOT EXISTS _migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    let files;
    try {
      files = fs.readdirSync(migrationsDir)
        .filter(f => f.endsWith('.sql'))
        .sort();
    } catch (err) {
      console.warn(`[ExtensionDB] Cannot read migrations dir "${migrationsDir}":`, err.message);
      return;
    }

    if (files.length === 0) return;

    const applied = new Set(
      db.prepare('SELECT name FROM _migrations').all().map(r => r.name),
    );

    let appliedCount = 0;
    for (const file of files) {
      if (applied.has(file)) continue;

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      const runMigration = db.transaction(() => {
        db.exec(sql);
        db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(file);
      });

      try {
        runMigration();
        appliedCount++;
        console.log(`[ExtensionDB] Applied migration for "${extensionId}": ${file}`);
      } catch (err) {
        console.error(`[ExtensionDB] Migration "${file}" failed for "${extensionId}":`, err.message);
        throw err;
      }
    }

    if (appliedCount > 0) {
      console.log(`[ExtensionDB] ${appliedCount} migration(s) applied for "${extensionId}"`);
    }
  }

  /** @param {string} extensionId */
  run(extensionId, sql, params = []) {
    return this._prepare(extensionId, sql).run(...params);
  }

  /**
   * The same undo step on every extension database that is open. Gives one
   * answer per database, each named by its extension.
   */
  undoAll(op, captureId, opts) {
    const out = [];
    for (const [extensionId, db] of this._databases) {
      try { out.push({ extensionId, result: undoLog.run(db, op, captureId, opts) }); }
      catch (err) { out.push({ extensionId, error: err?.message ?? String(err) }); }
    }
    return out;
  }

  /** @param {string} extensionId */
  get(extensionId, sql, params = []) {
    return this._prepare(extensionId, sql).get(...params);
  }

  /** @param {string} extensionId */
  all(extensionId, sql, params = []) {
    return this._prepare(extensionId, sql).all(...params);
  }

  /**
   * Execute multiple operations in a single IMMEDIATE transaction.
   * @param {string} extensionId
   * @param {{ type: 'run'|'get'|'all', sql: string, params?: any[] }[]} operations
   * @returns {any[]}
   */
  runTransaction(extensionId, operations) {
    const db = this._getDb(extensionId);

    const txn = db.transaction(() => {
      const results = [];
      let lastRowId = null;
      for (const op of operations) {
        const params = (op.params || []).map(p =>
          p === '$lastRowId' ? lastRowId : p,
        );
        let result;
        switch (op.type) {
          case 'run':
            result = this._prepare(extensionId, op.sql).run(...params);
            if (result.lastInsertRowid != null) {
              lastRowId = typeof result.lastInsertRowid === 'bigint'
                ? Number(result.lastInsertRowid)
                : result.lastInsertRowid;
            }
            results.push(result);
            break;
          case 'get':
            results.push(this._prepare(extensionId, op.sql).get(...params));
            break;
          case 'all':
            results.push(this._prepare(extensionId, op.sql).all(...params));
            break;
          default:
            throw new Error(`[ExtensionDB] Unknown operation type: ${op.type}`);
        }
      }
      return results;
    });

    return txn.immediate();
  }
}

// Export singleton instances (main process is single-threaded)
const databaseManager = new DatabaseManager();
const extensionDatabaseManager = new ExtensionDatabaseManager();

module.exports = { DatabaseManager, databaseManager, ExtensionDatabaseManager, extensionDatabaseManager };
