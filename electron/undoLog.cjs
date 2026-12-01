// undoLog.cjs — what a run changed in a database, kept so it can be taken back.
//
// While a capture is open, every row inserted, changed or deleted in the
// database is noted with the statement that reverses it and with what the
// row looked like afterwards. Undo replays those statements newest first. A
// row that has changed again since (the owner edited it) is a conflict: it
// is reported and left alone unless forced.
//
// The noting is done by TEMP triggers, so it costs nothing while no capture
// is open and leaves the schema as it was. It works on any connection with
// better-sqlite3's shape (exec, prepare().all/get/run).

'use strict';

const LOG = 'companion_undo';
const STATE = 'temp.companion_undo_state';

/**
 * Tables whose rows are never captured: the log itself and the companion's
 * own record, and the app's own logs, indexes, caches and histories. Those
 * follow the work; taking a run back must not rewrite them, and a log that
 * trims itself would read as "changed since" a day later.
 */
const NEVER = /^(sqlite_|companion_|_migrations$|activity_log$|chunk_metadata$|indexing_metadata$|chat_messages$|chat_sessions$|conversation_memories$|lineage_classification_cache$|refresh_history$|refresh_pass_state$|semantic_graph_|source_distinctive_terms$|concept_node|page_revisions$|user_preferences$)/;
/** Shadow tables of virtual tables (full-text and vector indexes) follow their owner. */
const SHADOW = /_(data|idx|content|docsize|config|chunks|rowids|info|vector_chunks\d*)$/;

function q(name) { return `"${String(name).replace(/"/g, '""')}"`; }
function lit(text) { return `'${String(text).replace(/'/g, "''")}'`; }

function ensureLog(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS ${LOG} (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    capture TEXT NOT NULL,
    tbl     TEXT NOT NULL,
    row     INTEGER NOT NULL DEFAULT 0,
    op      TEXT NOT NULL,
    undo    TEXT NOT NULL,
    after   TEXT,
    at      INTEGER NOT NULL DEFAULT (CAST(strftime('%s','now') AS INTEGER) * 1000),
    undone  INTEGER NOT NULL DEFAULT 0
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS ${LOG}_capture_idx ON ${LOG}(capture, id)`);
}

/** The tables whose rows can be captured: ordinary ones with a rowid. */
function capturable(db) {
  const virtual = new Set();
  const out = [];
  const rows = db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table'`).all();
  for (const r of rows) if (/^\s*CREATE\s+VIRTUAL/i.test(r.sql || '')) virtual.add(r.name);
  // SQLite's own word on which tables are an index's storage, where it gives one.
  const shadow = new Set();
  try { for (const t of db.prepare(`PRAGMA table_list`).all()) if (t.schema === 'main' && (t.type === 'shadow' || t.type === 'virtual')) shadow.add(t.name); } catch { /* an older SQLite: the names below */ }
  for (const r of rows) {
    const name = r.name;
    if (NEVER.test(name) || virtual.has(name) || shadow.has(name)) continue;
    if (/WITHOUT\s+ROWID/i.test(r.sql || '')) continue;
    const owner = name.replace(SHADOW, '');
    if (owner !== name && virtual.has(owner)) continue;
    const columns = db.prepare(`PRAGMA table_xinfo(${q(name)})`).all().filter((c) => !c.hidden).map((c) => c.name);
    if (columns.length > 0) out.push({ name, columns });
  }
  return out;
}

function triggersFor(table) {
  const t = q(table.name);
  const when = `WHEN (SELECT active FROM ${STATE}) = 1`;
  const capture = `(SELECT capture FROM ${STATE})`;
  const image = (alias) => table.columns.map((c) => `quote(${alias}.${q(c)})`).join(`||','||`);
  const sets = table.columns.map((c) => `${lit(`${q(c)}=`)}||quote(old.${q(c)})`).join(`||','||`);
  const cols = table.columns.map(q).join(',');
  const olds = table.columns.map((c) => `quote(old.${q(c)})`).join(`||','||`);
  const name = (suffix) => q(`companion_undo_${table.name}_${suffix}`);
  return [
    `CREATE TEMP TRIGGER IF NOT EXISTS ${name('i')} AFTER INSERT ON main.${t} ${when} BEGIN
       INSERT INTO ${LOG}(capture, tbl, row, op, undo, after)
       VALUES (${capture}, ${lit(table.name)}, new.rowid, 'insert', ${lit(`DELETE FROM ${t} WHERE rowid=`)}||new.rowid, ${image('new')});
     END`,
    `CREATE TEMP TRIGGER IF NOT EXISTS ${name('u')} AFTER UPDATE ON main.${t} ${when} BEGIN
       INSERT INTO ${LOG}(capture, tbl, row, op, undo, after)
       VALUES (${capture}, ${lit(table.name)}, old.rowid, 'update', ${lit(`UPDATE ${t} SET `)}||${sets}||${lit(' WHERE rowid=')}||old.rowid, ${image('new')});
     END`,
    `CREATE TEMP TRIGGER IF NOT EXISTS ${name('d')} AFTER DELETE ON main.${t} ${when} BEGIN
       INSERT INTO ${LOG}(capture, tbl, row, op, undo, after)
       VALUES (${capture}, ${lit(table.name)}, old.rowid, 'delete', ${lit(`INSERT INTO ${t}(rowid,${cols}) VALUES(`)}||old.rowid||','||${olds}||')', NULL);
     END`,
  ];
}

const armed = new WeakMap();

/** Make the connection ready to capture. Done again when its tables have changed. */
function arm(db) {
  ensureLog(db);
  const version = db.prepare('PRAGMA schema_version').get();
  const stamp = version ? Object.values(version)[0] : 0;
  const tables = capturable(db);
  const key = `${stamp}:${tables.map((t) => `${t.name}(${t.columns.join(',')})`).join(';')}`;
  if (armed.get(db) === key) return;
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS companion_undo_state (active INTEGER NOT NULL, capture TEXT NOT NULL)`);
  if (!db.prepare(`SELECT 1 AS x FROM ${STATE}`).get()) db.exec(`INSERT INTO ${STATE}(active, capture) VALUES (0, '')`);
  for (const old of db.prepare(`SELECT name FROM sqlite_temp_master WHERE type = 'trigger' AND name LIKE 'companion_undo_%'`).all()) {
    db.exec(`DROP TRIGGER IF EXISTS temp.${q(old.name)}`);
  }
  for (const table of tables) {
    // A table SQLite will not put a trigger on (an index's own storage under a
    // name this file does not know) is left out, not a reason to capture nothing.
    try { for (const sql of triggersFor(table)) db.exec(sql); } catch { /* not capturable */ }
  }
  // Re-read: creating the log and triggers may itself have moved the schema on.
  const after = db.prepare('PRAGMA schema_version').get();
  const stampAfter = after ? Object.values(after)[0] : 0;
  armed.set(db, `${stampAfter}:${tables.map((t) => `${t.name}(${t.columns.join(',')})`).join(';')}`);
}

/** From now until end(), what changes in this database is noted under `captureId`. */
function begin(db, captureId) {
  arm(db);
  // A row replaced by INSERT OR REPLACE is noted as deleted only with this on
  // (SQLite fires no delete trigger for it otherwise), and its undo would
  // then delete the row instead of putting back what it held.
  try { db.exec('PRAGMA recursive_triggers = ON'); } catch { /* an old SQLite: replaced rows are not restored */ }
  db.prepare(`UPDATE ${STATE} SET active = 1, capture = ?`).run(String(captureId));
}

/** Stop noting. Gives how many changes the capture holds. */
function end(db, captureId) {
  try { db.prepare(`UPDATE ${STATE} SET active = 0, capture = ''`).run(); } catch { /* never armed */ }
  try { db.exec('PRAGMA recursive_triggers = OFF'); } catch { /* as above */ }
  return count(db, captureId);
}

function count(db, captureId) {
  try {
    const row = db.prepare(`SELECT COUNT(*) AS n FROM ${LOG} WHERE capture = ? AND undone = 0 AND tbl NOT LIKE '@%'`).get(String(captureId));
    return row ? Number(row.n) : 0;
  } catch { return 0; }
}

function currentImage(db, table, columns, rowid) {
  const image = columns.map((c) => `quote(${q(c)})`).join(`||','||`);
  const row = db.prepare(`SELECT ${image} AS image FROM ${q(table)} WHERE rowid = ?`).get(rowid);
  return row ? row.image : null;
}

/** The columns a thing is known by, most telling first. */
const NAME_COLUMNS = ['title', 'name', 'label', 'subject', 'description', 'text'];

/**
 * A row's own name, where it has one: read from the row as it is now, else
 * from the way the capture left it (an image is a list of SQL literals).
 */
function labelOf(db, table, columns, rowid, after) {
  const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : undefined);
  /** Column `at` of the row: as it is now, else as the capture left it. */
  const valueAt = (at) => {
    try {
      const now = db.prepare(`SELECT ${q(columns[at])} AS v FROM ${q(table)} WHERE rowid = ?`).get(rowid);
      if (now && now.v !== null && now.v !== undefined) return now.v;
    } catch { /* the table changed shape */ }
    try {
      if (typeof after !== 'string' || !after) return undefined;
      const row = db.prepare(`SELECT * FROM (VALUES(${after}))`).get();
      return row ? Object.values(row)[at] : undefined;
    } catch { return undefined; }
  };
  const nameAt = (cols) => NAME_COLUMNS.map((n) => cols.findIndex((c) => c.toLowerCase() === n)).find((i) => i >= 0);
  const at = nameAt(columns);
  if (at !== undefined) return clean(valueAt(at));
  // No name of its own: it is part of something that has one (a value of a
  // page is known by the page's title). The link declared last is the closest.
  try {
    const links = db.prepare(`PRAGMA foreign_key_list(${q(table)})`).all();
    const single = links.filter((l) => links.filter((o) => o.id === l.id).length === 1).sort((a, b) => a.id - b.id);
    for (const l of single) {
      const from = columns.findIndex((c) => c === l.from);
      if (from < 0) continue;
      const parentColumns = db.prepare(`PRAGMA table_info(${q(l.table)})`).all().map((c) => c.name);
      const name = nameAt(parentColumns);
      const key = valueAt(from);
      if (name === undefined || key === undefined || key === null) continue;
      const to = l.to || (db.prepare(`PRAGMA table_info(${q(l.table)})`).all().find((c) => c.pk === 1) || {}).name;
      if (!to) continue;
      const parent = db.prepare(`SELECT ${q(parentColumns[name])} AS v FROM ${q(l.table)} WHERE ${q(to)} = ?`).get(key);
      if (parent && clean(parent.v)) return clean(parent.v);
    }
  } catch { /* no link to follow */ }
  return undefined;
}

/**
 * Take back what a capture changed, newest first. A row that no longer looks
 * the way the capture left it is a conflict: reported and left alone, unless
 * `force`. All or nothing: with a conflict and no force, nothing is changed.
 */
function conflictsOf(db, captureId, rows, together) {
  const columnsOf = new Map(capturable(db).map((t) => [t.name, t.columns]));
  // Taken back together with later captures of the same run: a row one of
  // them changed after this one is theirs to answer for, not a change "since".
  const laterOwner = Array.isArray(together) && together.length > 1
    ? db.prepare(`SELECT capture FROM ${LOG} WHERE tbl = ? AND row = ? AND undone = 0 AND capture IN (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT 1`)
    : null;
  const set = laterOwner ? JSON.stringify(together.map(String)) : '';
  // Only the newest change to a row says what it should look like now.
  const seen = new Set();
  const conflicts = [];
  for (const r of rows) {
    const key = `${r.tbl}:${r.row}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (laterOwner) {
      const owner = laterOwner.get(r.tbl, r.row, set);
      if (owner && owner.capture !== String(captureId)) continue;
    }
    const columns = columnsOf.get(r.tbl);
    if (!columns) { conflicts.push({ table: r.tbl, row: Number(r.row), why: 'its table is gone or has changed shape' }); continue; }
    const now = currentImage(db, r.tbl, columns, r.row);
    if (r.op === 'delete') {
      if (now !== null) conflicts.push({ table: r.tbl, row: Number(r.row), why: 'something else is there now' });
    } else if (now === null) {
      conflicts.push({ table: r.tbl, row: Number(r.row), why: 'it has been deleted since' });
    } else if (now !== r.after) {
      conflicts.push({ table: r.tbl, row: Number(r.row), why: 'it has been changed since' });
    }
  }
  for (const c of conflicts) {
    const columns = columnsOf.get(c.table);
    const mine = rows.find((r) => r.tbl === c.table && Number(r.row) === c.row);
    const label = columns ? labelOf(db, c.table, columns, c.row, mine && mine.after) : undefined;
    if (label) c.label = label;
  }
  return conflicts;
}

function rowsOf(db, captureId) {
  return db.prepare(`SELECT id, tbl, row, op, undo, after FROM ${LOG} WHERE capture = ? AND undone = 0 AND tbl NOT LIKE '@%' ORDER BY id DESC`).all(String(captureId));
}

/** What stands in the way of taking a capture back. Changes nothing. */
function check(db, captureId, opts = {}) {
  ensureLog(db);
  return { undone: 0, conflicts: conflictsOf(db, captureId, rowsOf(db, captureId), opts.with) };
}

function undo(db, captureId, opts = {}) {
  ensureLog(db);
  const force = opts.force === true;
  const rows = rowsOf(db, captureId);
  if (rows.length === 0) return { undone: 0, conflicts: [] };
  const conflicts = conflictsOf(db, captureId, rows);
  if (conflicts.length > 0 && !force) return { undone: 0, conflicts };

  const skip = new Set(force ? conflicts.map((c) => `${c.table}:${c.row}`) : []);
  try { db.prepare(`UPDATE ${STATE} SET active = 0, capture = ''`).run(); } catch { /* never armed on this connection */ }
  let undone = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('PRAGMA defer_foreign_keys = ON');
    for (const r of rows) {
      // What is left as it is now stays noted as not taken back.
      if (skip.has(`${r.tbl}:${r.row}`)) continue;
      db.exec(r.undo); undone++;
      db.prepare(`UPDATE ${LOG} SET undone = 1 WHERE id = ?`).run(r.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
    throw err;
  }
  return { undone, conflicts };
}

/** What a capture changed, for a reader: table, row and what was done. */
function describe(db, captureId) {
  try {
    return db.prepare(`SELECT tbl AS "table", row, op, undone FROM ${LOG} WHERE capture = ? AND tbl NOT LIKE '@%' ORDER BY id`).all(String(captureId))
      .map((r) => ({ table: r.table, row: Number(r.row), op: r.op, undone: Number(r.undone) === 1 }));
  } catch { return []; }
}

/** Forget captures older than `beforeMs`: what was done then can no longer be taken back. */
function prune(db, beforeMs) {
  try { return Number(db.prepare(`DELETE FROM ${LOG} WHERE at < ?`).run(beforeMs).changes || 0); } catch { return 0; }
}

/** One door for the database layer: `op` is begin, end, count, undo, describe or prune. */
function run(db, op, captureId, opts) {
  switch (op) {
    case 'begin': begin(db, captureId); return null;
    case 'end': return end(db, captureId);
    case 'count': return count(db, captureId);
    case 'undo': return undo(db, captureId, opts);
    case 'check': return check(db, captureId, opts);
    case 'describe': return describe(db, captureId);
    case 'prune': ensureLog(db); return prune(db, Number(captureId) || 0);
    case 'ensure': ensureLog(db); return null;
    default: throw new Error(`[undoLog] Unknown op: ${op}`);
  }
}

module.exports = { arm, begin, end, count, undo, check, describe, prune, capturable, run };
