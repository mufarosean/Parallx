// databaseDataService.ts — renderer-side data service for Notion-style
// databases, over the schema that has existed since migration 006/007.
//
// Composition with the page world:
//   - a database IS a page (databases.id = pages.id) — title/icon on pages;
//   - a ROW is a child page (parent_id = database id) plus a database_pages
//     membership row — so rows nest in the sidebar and open as pages for free;
//   - cell values live in page_property_values (page, property, database);
//   - page CRUD is delegated to CanvasDataService (events, archival, revision
//     discipline all reused, not duplicated).
//
// Self-healing: deleting the database page cascades cleanup of the database
// tables via the page-change subscription (no orphans without FK enforcement).

import { Disposable } from '../../../platform/lifecycle.js';
import { Emitter, Event } from '../../../platform/events.js';
import type { ICanvasDataService } from '../canvasTypes.js';
import { PageChangeKind } from '../canvasTypes.js';
import type { PropertyType } from '../properties/propertyTypes.js';
import type {
  IDatabaseInfo,
  IDatabaseProperty,
  IDatabaseRow,
  IDatabaseView,
  IFilterConfig,
  ISortRule,
} from './databaseTypes.js';
import { EMPTY_FILTER, asViewType } from './databaseTypes.js';
import { parseFilterConfig, parseSortConfig, viewWithoutProperties } from './databaseViewModel.js';
import { coerceCellValue, missingOptions } from './cellValues.js';
import { backfillUniqueIds, nextUniqueIds } from './uniqueIds.js';
import { NEW_OPTION_COLORS, addRows, removeRows, updateRows, type IBulkRowsHost } from './bulkRows.js';
import { keptBy, keptRefusal, mayWrite } from './keptColumns.js';
import { DEFAULT_STATUS_OPTIONS, ensureWorkspaceDatabase, findDatabaseByRole, reconcileSingleHome, type WorkspaceDatabaseRole } from './workspaceDatabases.js';
export type { WorkspaceDatabaseRole } from './workspaceDatabases.js';

export interface DatabaseBridge {
  run(sql: string, params?: unknown[]): Promise<{ error: { code: string; message: string } | null; changes?: number }>;
  get(sql: string, params?: unknown[]): Promise<{ error: { code: string; message: string } | null; row?: Record<string, unknown> | null }>;
  all(sql: string, params?: unknown[]): Promise<{ error: { code: string; message: string } | null; rows?: Record<string, unknown>[] }>;
  runTransaction(operations: { type: 'run' | 'get' | 'all'; sql: string; params?: unknown[] }[]): Promise<{ error: { code: string; message: string } | null; results?: unknown[] }>;
}

function rowToView(r: Record<string, unknown>): IDatabaseView {
  return {
    id: r.id as string,
    databaseId: r.database_id as string,
    name: (r.name as string) ?? 'Default view',
    type: asViewType(r.type),
    groupBy: (r.group_by as string) ?? null,
    hideEmptyGroups: !!(r.hide_empty_groups as number),
    filter: parseFilterConfig(r.filter_config as string),
    sort: parseSortConfig(r.sort_config as string),
    config: (() => { try { return JSON.parse((r.config as string) || '{}'); } catch { return {}; } })(),
    sortOrder: (r.sort_order as number) ?? 0,
  };
}

function rowToProperty(r: Record<string, unknown>): IDatabaseProperty {
  return {
    id: r.id as string,
    databaseId: r.database_id as string,
    name: r.name as string,
    type: r.type as PropertyType,
    config: (() => { try { return JSON.parse((r.config as string) || '{}'); } catch { return {}; } })(),
    sortOrder: (r.sort_order as number) ?? 0,
  };
}

/** One change to a database, said once: what changed, and to which row when it is one row. */
export interface IDatabaseChange {
  readonly databaseId: string;
  /** rows: added, removed, retitled. cells: values. columns: a property added, changed or deleted. */
  readonly kind: 'rows' | 'cells' | 'columns';
  readonly pageId?: string;
}

/** Placeholder for the page id of a row being created (see addRow). */
const CELL_PAGE = Symbol('cell-page');


export class DatabaseDataService extends Disposable {
  private readonly _onDidChangeStructure = this._register(new Emitter<string>()); // databaseId
  /** Properties or views of a database changed. */
  readonly onDidChangeStructure: Event<string> = this._onDidChangeStructure.event;

  private readonly _onDidChangeRows = this._register(new Emitter<string>()); // databaseId
  /** Membership or cell values changed. */
  readonly onDidChangeRows: Event<string> = this._onDidChangeRows.event;

  private readonly _onDidChangeCell = this._register(new Emitter<{ databaseId: string; pageId: string }>());
  /** A single page's cell value changed (page-scoped — used for reindexing). */
  readonly onDidChangeCell: Event<{ databaseId: string; pageId: string }> = this._onDidChangeCell.event;

  private readonly _onDidChange = this._register(new Emitter<IDatabaseChange>());
  /**
   * Every change, once, with its kind: for listeners outside the editor (the
   * tools' door, databaseDoor.ts). The three events above are what the views
   * reload on; a cell write fires two of them, a view setting fires the
   * structure one, so they cannot say what happened.
   */
  readonly onDidChange: Event<IDatabaseChange> = this._onDidChange.event;

  /** Row pages this service is writing itself (its own event follows the write). */
  private readonly _ownPageWrites = new Set<string>();

  /** Known database ids (kept fresh for cheap sync isDatabase checks). */
  private readonly _databaseIds = new Set<string>();
  private _idsLoaded = false;

  constructor(private readonly _pages: ICanvasDataService) {
    super();
    // Self-healing cleanup: when a database PAGE is permanently deleted
    // through any page path, drop the database schema rows too.  Trash is not
    // delete: an archived database keeps its rows, columns and views so
    // Restore brings back the database, not an empty page (C2).
    this._register(this._pages.onDidChangePage((e) => {
      if (e.kind === PageChangeKind.Deleted && !e.archived && this._databaseIds.has(e.pageId)) {
        void this._cleanupDatabaseRows(e.pageId);
      }
      // A row is a page, and a page is also changed from outside the table:
      // retitled in its own editor, sent to the Trash from the sidebar,
      // restored from the Trash. So is a database: in the Trash its rows are
      // not listed, and Restore lists them again.
      if (this._ownPageWrites.has(e.pageId) || this._databaseIds.size === 0) return;
      const restored = e.kind === PageChangeKind.Updated && !!e.changedFields?.includes('isArchived');
      if (this._databaseIds.has(e.pageId) && (restored || (e.kind === PageChangeKind.Deleted && e.archived))) {
        this._onDidChange.fire({ databaseId: e.pageId, kind: 'rows' });
      }
      if (e.kind === PageChangeKind.Updated && !restored && e.page?.parentId && this._databaseIds.has(e.page.parentId)
        && (!e.changedFields || e.changedFields.includes('title'))) {
        this._onDidChange.fire({ databaseId: e.page.parentId, kind: 'rows', pageId: e.pageId });
      } else if ((e.kind === PageChangeKind.Deleted || restored) && !this._databaseIds.has(e.pageId)) {
        void this.listDatabasesForPage(e.pageId).then((ids) => {
          for (const databaseId of ids) this._onDidChange.fire({ databaseId, kind: 'rows', pageId: e.pageId });
        }).catch(() => { /* the store is closing */ });
      }
    }));
  }

  /** Injected at activation: the IDatabaseService tool bridge, so writes
   *  land on the unified data stream. Raw preload bridge stays as the
   *  fallback (tests, pre-DI construction). */
  private _attachedDb: DatabaseBridge | undefined;
  attachDatabase(bridge: DatabaseBridge): void { this._attachedDb = bridge; }

  private get _db(): DatabaseBridge {
    if (this._attachedDb) return this._attachedDb;
    const electron = (window as unknown as { parallxElectron?: { database?: DatabaseBridge } }).parallxElectron;
    if (!electron?.database) {
      throw new Error('[DatabaseDataService] window.parallxElectron.database not available');
    }
    return electron.database;
  }

  // ── Databases ──────────────────────────────────────────────────────────────

  async ensureIdsLoaded(): Promise<void> {
    if (this._idsLoaded) return;
    const res = await this._db.all('SELECT id FROM databases');
    if (!res.error) {
      for (const r of res.rows ?? []) this._databaseIds.add(r.id as string);
      this._idsLoaded = true;
    }
  }

  /** Synchronous check against the loaded id set (load via ensureIdsLoaded). */
  isDatabase(pageId: string): boolean {
    return this._databaseIds.has(pageId);
  }

  listDatabaseIds(): readonly string[] {
    return [...this._databaseIds];
  }

  /**
   * Create a database: a page row (delegated — sidebar events fire), the
   * databases row, a starter property (Status select — unless
   * `seedDefaults: false`; a caller naming its own columns passes that), and
   * a default table view. Optionally nested under a parent page.
   */
  async createDatabase(opts: { title?: string; parentId?: string | null; seedDefaults?: boolean } = {}): Promise<IDatabaseInfo> {
    const page = opts.parentId
      ? await this._pages.createChildPageWithBlock({ parentId: opts.parentId, title: opts.title || 'Untitled' })
      : await this._pages.createPage(null, opts.title || 'Untitled');

    const statusPropId = crypto.randomUUID();
    const viewId = crypto.randomUUID();
    const ops: { type: 'run'; sql: string; params: unknown[] }[] = [
      { type: 'run', sql: 'INSERT INTO databases (id, page_id) VALUES (?, ?)', params: [page.id, page.id] },
    ];
    if (opts.seedDefaults !== false) {
      ops.push({
        type: 'run',
        sql: 'INSERT INTO database_properties (id, database_id, name, type, config, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
        params: [statusPropId, page.id, 'Status', 'select', JSON.stringify({ options: DEFAULT_STATUS_OPTIONS }), 1],
      });
    }
    ops.push({
      type: 'run',
      sql: 'INSERT INTO database_views (id, database_id, name, type, sort_order) VALUES (?, ?, ?, ?, ?)',
      params: [viewId, page.id, 'Table', 'table', 1],
    });
    const txn = await this._db.runTransaction(ops);
    if (txn.error) throw new Error(`[DatabaseDataService] createDatabase failed: ${txn.error.message}`);

    this._databaseIds.add(page.id);
    this._onDidChangeStructure.fire(page.id);
    this._onDidChange.fire({ databaseId: page.id, kind: 'columns' });
    return {
      id: page.id, title: page.title, icon: page.icon,
      description: null, isLocked: false,
      createdAt: page.createdAt, updatedAt: page.updatedAt,
    };
  }

  async getDatabase(databaseId: string): Promise<IDatabaseInfo | null> {
    const res = await this._db.get(
      `SELECT d.id, d.description, d.is_locked, d.created_at, d.updated_at, p.title, p.icon
         FROM databases d JOIN pages p ON p.id = d.id WHERE d.id = ?`,
      [databaseId],
    );
    if (res.error || !res.row) return null;
    const r = res.row;
    this._databaseIds.add(databaseId);
    return {
      id: r.id as string, title: r.title as string, icon: (r.icon as string) ?? null,
      description: (r.description as string) ?? null, isLocked: !!(r.is_locked as number),
      createdAt: r.created_at as string, updatedAt: r.updated_at as string,
    };
  }

  private async _cleanupDatabaseRows(databaseId: string): Promise<void> {
    await this._db.runTransaction([
      { type: 'run', sql: 'DELETE FROM page_property_values WHERE database_id = ?', params: [databaseId] },
      { type: 'run', sql: 'DELETE FROM database_pages WHERE database_id = ?', params: [databaseId] },
      { type: 'run', sql: 'DELETE FROM database_views WHERE database_id = ?', params: [databaseId] },
      { type: 'run', sql: 'DELETE FROM database_properties WHERE database_id = ?', params: [databaseId] },
      { type: 'run', sql: 'DELETE FROM databases WHERE id = ?', params: [databaseId] },
    ]).catch(() => { /* cleanup is best-effort */ });
    this._databaseIds.delete(databaseId);
  }

  // ── Properties (columns) ──────────────────────────────────────────────────

  async listProperties(databaseId: string): Promise<IDatabaseProperty[]> {
    const res = await this._db.all(
      'SELECT * FROM database_properties WHERE database_id = ? ORDER BY sort_order',
      [databaseId],
    );
    if (res.error) throw new Error(res.error.message);
    return (res.rows ?? []).map(rowToProperty);
  }

  async addProperty(databaseId: string, name: string, type: PropertyType, config: Record<string, unknown> = {}): Promise<IDatabaseProperty> {
    const existing = await this.listProperties(databaseId);
    const id = crypto.randomUUID();
    const sortOrder = Math.max(0, ...existing.map((p) => p.sortOrder)) + 1;
    const res = await this._db.run(
      'INSERT INTO database_properties (id, database_id, name, type, config, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
      [id, databaseId, name, type, JSON.stringify(config), sortOrder],
    );
    if (res.error) throw new Error(res.error.message);
    this._onDidChangeStructure.fire(databaseId);
    this._onDidChange.fire({ databaseId, kind: 'columns' });
    if (type === 'unique_id') await backfillUniqueIds(this, databaseId, id);
    return { id, databaseId, name, type, config, sortOrder };
  }

  async updateProperty(
    databaseId: string,
    propertyId: string,
    patch: Partial<Pick<IDatabaseProperty, 'name' | 'type' | 'config' | 'sortOrder'>>,
    writer?: string,
  ): Promise<void> {
    // A column a tool keeps (keptColumns.ts) stays that tool's: nobody else
    // changes its type, and a new config from anyone else keeps the mark.
    if (patch.type !== undefined || patch.config !== undefined) {
      const current = (await this.listProperties(databaseId)).find((p) => p.id === propertyId);
      if (current && !mayWrite(current, writer)) {
        if (patch.type !== undefined && patch.type !== current.type) throw new Error(keptRefusal(current).replace('sets it', 'changes its type'));
        if (patch.config !== undefined) patch = { ...patch, config: { ...patch.config, computedBy: keptBy(current) } };
      }
    }
    const sets: string[] = []; const params: unknown[] = [];
    if (patch.name !== undefined) { sets.push('name = ?'); params.push(patch.name); }
    if (patch.type !== undefined) { sets.push('type = ?'); params.push(patch.type); }
    if (patch.config !== undefined) { sets.push('config = ?'); params.push(JSON.stringify(patch.config)); }
    if (patch.sortOrder !== undefined) { sets.push('sort_order = ?'); params.push(patch.sortOrder); }
    if (sets.length === 0) return;
    sets.push("updated_at = datetime('now')");
    params.push(propertyId, databaseId);
    const res = await this._db.run(
      `UPDATE database_properties SET ${sets.join(', ')} WHERE id = ? AND database_id = ?`,
      params,
    );
    if (res.error) throw new Error(res.error.message);
    this._onDidChangeStructure.fire(databaseId);
    this._onDidChange.fire({ databaseId, kind: 'columns' });
  }

  /**
   * Replace a select/tags column's options.  Cells store option names, so a
   * rename rewrites every cell that holds the old name (and view filters on
   * it), and a removed option leaves the cells that held it: a select is
   * cleared, a tag list loses that tag.  All in one transaction.
   *
   * `renames` maps an old name to its new one.  Names must be unique.
   */
  async setOptions(
    databaseId: string,
    propertyId: string,
    options: readonly { value: string; color: string; group?: string }[],
    renames: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    const names = options.map((o) => o.value.trim());
    if (names.some((n) => !n)) throw new Error('An option needs a name.');
    if (new Set(names).size !== names.length) throw new Error('Two options have the same name.');
    const prop = (await this.listProperties(databaseId)).find((p) => p.id === propertyId);
    if (!prop) throw new Error(`Property "${propertyId}" is not in this database.`);
    const keep = new Set(names);
    const mapName = (name: string): string | null => {
      const next = Object.prototype.hasOwnProperty.call(renames, name) ? renames[name]! : name;
      return keep.has(next) ? next : null;
    };

    const ops: { type: 'run'; sql: string; params: unknown[] }[] = [{
      type: 'run',
      sql: "UPDATE database_properties SET config = ?, updated_at = datetime('now') WHERE id = ? AND database_id = ?",
      params: [JSON.stringify({ ...prop.config, options: options.map((o) => ({ ...o, value: o.value.trim() })) }), propertyId, databaseId],
    }];
    const cells = await this._db.all(
      'SELECT page_id, value FROM page_property_values WHERE property_id = ? AND database_id = ?',
      [propertyId, databaseId],
    );
    if (cells.error) throw new Error(cells.error.message);
    for (const cell of cells.rows ?? []) {
      let value: unknown;
      try { value = JSON.parse(cell.value as string); } catch { value = cell.value; }
      let next: unknown = value;
      if (Array.isArray(value)) {
        next = value.map((v) => mapName(String(v))).filter((v): v is string => v !== null)
          .filter((v, i, all) => all.indexOf(v) === i);
      } else if (typeof value === 'string' && value) {
        next = mapName(value);
      }
      if (JSON.stringify(next) === JSON.stringify(value)) continue;
      ops.push({
        type: 'run',
        sql: "UPDATE page_property_values SET value = ?, updated_at = datetime('now') WHERE page_id = ? AND property_id = ? AND database_id = ?",
        params: [JSON.stringify(next ?? null), cell.page_id, propertyId, databaseId],
      });
    }
    // Filters naming a renamed option follow it.
    for (const view of await this._readViews(databaseId)) {
      let changed = false;
      const rules = view.filter.rules.map((r) => {
        if (r.propertyId !== propertyId || typeof r.value !== 'string' || !Object.prototype.hasOwnProperty.call(renames, r.value)) return r;
        changed = true;
        return { ...r, value: renames[r.value] };
      });
      if (changed) {
        ops.push({
          type: 'run',
          sql: "UPDATE database_views SET filter_config = ?, updated_at = datetime('now') WHERE id = ? AND database_id = ?",
          params: [JSON.stringify({ ...view.filter, rules }), view.id, databaseId],
        });
      }
    }
    const txn = await this._db.runTransaction(ops);
    if (txn.error) throw new Error(txn.error.message);
    this._onDidChangeStructure.fire(databaseId);
    this._onDidChangeRows.fire(databaseId);
    this._onDidChange.fire({ databaseId, kind: 'columns' });
    if (ops.length > 1) this._onDidChange.fire({ databaseId, kind: 'cells' });
  }

  async deleteProperty(databaseId: string, propertyId: string): Promise<void> {
    // Views lose their filter, sort and grouping on the property in the same
    // transaction: a filter on a deleted property matched no row, so the view
    // showed nothing and had no rule left to remove.
    const viewOps = (await this._readViews(databaseId)).flatMap((view) => {
      const cleaned = viewWithoutProperties(view, (id) => id === propertyId);
      return cleaned ? [this._viewCleanupOp(view.id, databaseId, cleaned)] : [];
    });
    const txn = await this._db.runTransaction([
      { type: 'run', sql: 'DELETE FROM page_property_values WHERE property_id = ? AND database_id = ?', params: [propertyId, databaseId] },
      { type: 'run', sql: 'DELETE FROM database_properties WHERE id = ? AND database_id = ?', params: [propertyId, databaseId] },
      ...viewOps,
    ]);
    if (txn.error) throw new Error(txn.error.message);
    this._onDidChangeStructure.fire(databaseId);
    this._onDidChange.fire({ databaseId, kind: 'columns' });
  }

  // ── Views ──────────────────────────────────────────────────────────────────

  private async _readViews(databaseId: string): Promise<IDatabaseView[]> {
    const res = await this._db.all(
      'SELECT * FROM database_views WHERE database_id = ? ORDER BY sort_order',
      [databaseId],
    );
    if (res.error) throw new Error(res.error.message);
    return (res.rows ?? []).map(rowToView);
  }

  private _viewCleanupOp(
    viewId: string,
    databaseId: string,
    cleaned: NonNullable<ReturnType<typeof viewWithoutProperties>>,
  ): { type: 'run'; sql: string; params: unknown[] } {
    return {
      type: 'run',
      sql: "UPDATE database_views SET filter_config = ?, sort_config = ?, group_by = ?, config = ?, updated_at = datetime('now') WHERE id = ? AND database_id = ?",
      params: [JSON.stringify(cleaned.filter), JSON.stringify(cleaned.sort), cleaned.groupBy, JSON.stringify(cleaned.config), viewId, databaseId],
    };
  }

  async listViews(databaseId: string): Promise<IDatabaseView[]> {
    let views = await this._readViews(databaseId);
    // Views saved before deleting a property cleaned them up still point at
    // it: drop those references, and store the repair.
    if (views.length > 0) {
      const known = new Set((await this.listProperties(databaseId)).map((p) => p.id));
      const repairs: { type: 'run'; sql: string; params: unknown[] }[] = [];
      views = views.map((view) => {
        const cleaned = viewWithoutProperties(view, (id) => !known.has(id));
        if (!cleaned) return view;
        repairs.push(this._viewCleanupOp(view.id, databaseId, cleaned));
        return { ...view, ...cleaned };
      });
      if (repairs.length > 0) {
        const txn = await this._db.runTransaction(repairs);
        if (txn.error) console.warn('[DatabaseDataService] view repair failed for', databaseId, txn.error.message);
      }
    }
    if (views.length === 0) {
      // A database must always have at least one view — self-heal.
      const id = crypto.randomUUID();
      await this._db.run(
        'INSERT INTO database_views (id, database_id, name, type, sort_order) VALUES (?, ?, ?, ?, ?)',
        [id, databaseId, 'Table', 'table', 1],
      );
      return [{
        id, databaseId, name: 'Table', type: 'table', groupBy: null,
        hideEmptyGroups: false, filter: EMPTY_FILTER, sort: [], config: {}, sortOrder: 1,
      }];
    }
    return views;
  }

  async addView(databaseId: string, name: string, type: string): Promise<IDatabaseView> {
    const existing = await this.listViews(databaseId);
    const id = crypto.randomUUID();
    const sortOrder = Math.max(0, ...existing.map((v) => v.sortOrder)) + 1;
    const res = await this._db.run(
      'INSERT INTO database_views (id, database_id, name, type, sort_order) VALUES (?, ?, ?, ?, ?)',
      [id, databaseId, name, type, sortOrder],
    );
    if (res.error) throw new Error(res.error.message);
    this._onDidChangeStructure.fire(databaseId);
    return { id, databaseId, name, type, groupBy: null, hideEmptyGroups: false, filter: EMPTY_FILTER, sort: [], config: {}, sortOrder };
  }

  async updateView(
    databaseId: string,
    viewId: string,
    patch: Partial<{
      name: string; type: string; groupBy: string | null;
      hideEmptyGroups: boolean; filter: IFilterConfig; sort: readonly ISortRule[];
      config: Record<string, unknown>;
    }>,
  ): Promise<void> {
    const sets: string[] = []; const params: unknown[] = [];
    if (patch.name !== undefined) { sets.push('name = ?'); params.push(patch.name); }
    if (patch.type !== undefined) { sets.push('type = ?'); params.push(patch.type); }
    if (patch.groupBy !== undefined) { sets.push('group_by = ?'); params.push(patch.groupBy); }
    if (patch.hideEmptyGroups !== undefined) { sets.push('hide_empty_groups = ?'); params.push(patch.hideEmptyGroups ? 1 : 0); }
    if (patch.filter !== undefined) { sets.push('filter_config = ?'); params.push(JSON.stringify(patch.filter)); }
    if (patch.sort !== undefined) { sets.push('sort_config = ?'); params.push(JSON.stringify(patch.sort)); }
    if (patch.config !== undefined) { sets.push('config = ?'); params.push(JSON.stringify(patch.config)); }
    if (sets.length === 0) return;
    sets.push("updated_at = datetime('now')");
    params.push(viewId, databaseId);
    const res = await this._db.run(
      `UPDATE database_views SET ${sets.join(', ')} WHERE id = ? AND database_id = ?`,
      params,
    );
    if (res.error) throw new Error(res.error.message);
    this._onDidChangeStructure.fire(databaseId);
  }

  async deleteView(databaseId: string, viewId: string): Promise<void> {
    const views = await this.listViews(databaseId);
    if (views.length <= 1) throw new Error('A database must keep at least one view.');
    const res = await this._db.run('DELETE FROM database_views WHERE id = ? AND database_id = ?', [viewId, databaseId]);
    if (res.error) throw new Error(res.error.message);
    this._onDidChangeStructure.fire(databaseId);
  }

  // ── Rows ───────────────────────────────────────────────────────────────────

  /** All member rows with their decoded cell values (unfiltered/unsorted —
   *  evaluation belongs to databaseViewModel). */
  async listRows(databaseId: string): Promise<IDatabaseRow[]> {
    const [membersRes, valuesRes] = await Promise.all([
      this._db.all(
        `SELECT dp.page_id, dp.sort_order, p.title, p.icon, p.created_at, p.updated_at
           FROM database_pages dp JOIN pages p ON p.id = dp.page_id
          WHERE dp.database_id = ? AND p.is_archived = 0
          ORDER BY dp.sort_order`,
        [databaseId],
      ),
      this._db.all(
        'SELECT page_id, property_id, value FROM page_property_values WHERE database_id = ?',
        [databaseId],
      ),
    ]);
    if (membersRes.error) throw new Error(membersRes.error.message);
    if (valuesRes.error) throw new Error(valuesRes.error.message);

    const valuesByPage = new Map<string, Record<string, unknown>>();
    for (const v of valuesRes.rows ?? []) {
      const pageId = v.page_id as string;
      if (!valuesByPage.has(pageId)) valuesByPage.set(pageId, {});
      let decoded: unknown = null;
      try { decoded = JSON.parse((v.value as string) ?? 'null'); } catch { decoded = v.value; }
      valuesByPage.get(pageId)![v.property_id as string] = decoded;
    }

    return (membersRes.rows ?? []).map((m) => ({
      pageId: m.page_id as string,
      title: (m.title as string) ?? 'Untitled',
      icon: (m.icon as string) ?? null,
      sortOrder: (m.sort_order as number) ?? 0,
      values: valuesByPage.get(m.page_id as string) ?? {},
      createdAt: m.created_at as string,
      updatedAt: m.updated_at as string,
    }));
  }

  /**
   * Create a row: a child page of the database, its membership and its
   * starting values (a board column's value, what the view's filter asks
   * for).  Membership and values are one transaction, and the page is
   * removed again if that fails, so a failed add leaves no page behind
   * that is in the tree but not in the table.  One change event, after.
   */
  async addRow(databaseId: string, title?: string, values: Record<string, unknown> = {}, writer?: string): Promise<IDatabaseRow> {
    // Values are checked before anything is written; an ID column takes its next number.
    const cells: { ops: { type: 'run'; sql: string; params: unknown[] }[]; addedOptions: boolean; propertyId: string; value: unknown }[] = [];
    const props = await this.listProperties(databaseId);
    values = { ...(await nextUniqueIds(this, databaseId, props)), ...values };
    for (const [propertyId, value] of Object.entries(values)) {
      const prop = props.find((p) => p.id === propertyId);
      // A column a tool keeps is not seeded by anyone else: a row the person
      // adds in a view filtered on it, or from a template, starts without it.
      if (prop && !mayWrite(prop, writer)) continue;
      cells.push(await this._cellWrite(databaseId, '', propertyId, value, writer, prop));
    }
    const page = await this._pages.createPage(databaseId, title || 'Untitled');
    try {
      const orderRes = await this._db.get(
        'SELECT MAX(sort_order) as max_sort FROM database_pages WHERE database_id = ?',
        [databaseId],
      );
      if (orderRes.error) throw new Error(orderRes.error.message);
      const sortOrder = ((orderRes.row?.max_sort as number) ?? 0) + 1;
      const ops: { type: 'run'; sql: string; params: unknown[] }[] = [
        { type: 'run', sql: 'INSERT INTO database_pages (database_id, page_id, sort_order) VALUES (?, ?, ?)', params: [databaseId, page.id, sortOrder] },
      ];
      for (const c of cells) {
        for (const op of c.ops) ops.push({ ...op, params: op.params.map((p) => (p === CELL_PAGE ? page.id : p)) });
      }
      const res = await this._db.runTransaction(ops);
      if (res.error) throw new Error(res.error.message);
      if (cells.some((c) => c.addedOptions)) { this._onDidChangeStructure.fire(databaseId); this._onDidChange.fire({ databaseId, kind: 'columns' }); }
      this._onDidChangeRows.fire(databaseId);
      this._onDidChange.fire({ databaseId, kind: 'rows', pageId: page.id });
      return {
        pageId: page.id, title: page.title, icon: page.icon, sortOrder,
        values: Object.fromEntries(cells.map((c) => [c.propertyId, c.value])),
        createdAt: page.createdAt, updatedAt: page.updatedAt,
      };
    } catch (err) {
      // The page was made by this call a moment ago and holds nothing yet.
      try { await this._pages.deletePage(page.id); } catch { /* best effort */ }
      throw err;
    }
  }

  /**
   * Add an EXISTING page as a row — membership only, the page keeps its place
   * in the tree (database membership is the database_pages table, not
   * parent_id). SINGLE-HOME INVARIANT: a page belongs to AT MOST ONE database
   * (its home — Notion semantics; the home's schema IS the page's properties).
   * Adding a page that already has a DIFFERENT home throws. Idempotent for
   * the same home.
   */
  async addExistingPageAsRow(databaseId: string, pageId: string): Promise<void> {
    const home = await this.getHomeDatabaseForPage(pageId);
    if (home && home !== databaseId) {
      const info = await this.getDatabase(home);
      throw new Error(
        `Page ${pageId} already belongs to the database "${info?.title ?? home}". A page has exactly one home database.`,
      );
    }
    const orderRes = await this._db.get(
      'SELECT MAX(sort_order) as max_sort FROM database_pages WHERE database_id = ?',
      [databaseId],
    );
    const sortOrder = ((orderRes.row?.max_sort as number) ?? 0) + 1;
    const res = await this._db.run(
      'INSERT OR IGNORE INTO database_pages (database_id, page_id, sort_order) VALUES (?, ?, ?)',
      [databaseId, pageId, sortOrder],
    );
    if (res.error) throw new Error(res.error.message);
    this._onDidChangeRows.fire(databaseId);
    this._onDidChange.fire({ databaseId, kind: 'rows', pageId });
  }

  /** The page's HOME database (single-home invariant), or null. */
  async getHomeDatabaseForPage(pageId: string): Promise<string | null> {
    const res = await this._db.get(
      'SELECT database_id FROM database_pages WHERE page_id = ? ORDER BY created_at LIMIT 1',
      [pageId],
    );
    if (res.row) return res.row.database_id as string;
    // A template page (templates.ts): its database's config names it.
    const t = await this._db.get("SELECT id FROM databases WHERE json_valid(config) AND EXISTS (SELECT 1 FROM json_each(config, '$.templates') WHERE value = ?) LIMIT 1", [pageId]);
    return t.row ? (t.row.id as string) : null;
  }

  /** Collapse multi-membership left by earlier versions into one home per page (workspaceDatabases.ts). */
  reconcileSingleHome(): Promise<number> { return reconcileSingleHome(this); }

  /** Remove a row: drop membership + its cell values, and archive the page (trash). */
  async removeRow(databaseId: string, pageId: string): Promise<void> {
    const txn = await this._db.runTransaction([
      { type: 'run', sql: 'DELETE FROM page_property_values WHERE page_id = ? AND database_id = ?', params: [pageId, databaseId] },
      { type: 'run', sql: 'DELETE FROM database_pages WHERE database_id = ? AND page_id = ?', params: [databaseId, pageId] },
    ]);
    if (txn.error) throw new Error(txn.error.message);
    try { await this._pages.archivePage(pageId); } catch { /* membership already gone; page archive is best-effort */ }
    this._onDidChangeRows.fire(databaseId);
    this._onDidChange.fire({ databaseId, kind: 'rows', pageId });
  }

  /** Many rows added, changed or removed in one transaction and one change event (bulkRows.ts). */
  addRows(databaseId: string, rows: readonly { title?: string; values?: Readonly<Record<string, unknown>> }[], writer?: string): ReturnType<typeof addRows> { return addRows(this._bulk(), databaseId, rows, writer); }
  updateRows(databaseId: string, patches: readonly { pageId: string; title?: string; values?: Readonly<Record<string, unknown>> }[], writer?: string): Promise<void> { return updateRows(this._bulk(), databaseId, patches, writer); }
  removeRows(databaseId: string, pageIds: readonly string[]): Promise<void> { return removeRows(this._bulk(), databaseId, pageIds); }
  private _bulk(): IBulkRowsHost {
    return {
      bridge: this._db, pages: this._pages,
      listProperties: (id) => this.listProperties(id),
      nextUniqueIds: (id, props) => nextUniqueIds(this, id, props),
      cellWrite: (databaseId, pageId, propertyId, value, writer, prop) => this._cellWrite(databaseId, pageId, propertyId, value, writer, prop),
      changed: (databaseId, kind, pageIds, structure) => {
        if (structure) { this._onDidChangeStructure.fire(databaseId); this._onDidChange.fire({ databaseId, kind: 'columns' }); }
        this._onDidChangeRows.fire(databaseId);
        if (kind === 'cells') for (const pageId of pageIds) this._onDidChangeCell.fire({ databaseId, pageId });
        this._onDidChange.fire({ databaseId, kind });
      },
    };
  }

  /** Upsert one cell. Values are stored JSON-encoded. */
  /**
   * Store a cell, in the one shape its property type takes (cellValues.ts).
   * A value the type cannot take is refused with a sentence saying why; a
   * select or tag name that is not an option yet becomes one, so it gets a
   * color and a board column like any other.
   */
  async setCellValue(databaseId: string, pageId: string, propertyId: string, value: unknown, writer?: string): Promise<void> {
    const { ops, addedOptions } = await this._cellWrite(databaseId, pageId, propertyId, value, writer);
    const res = await this._db.runTransaction(ops);
    if (res.error) throw new Error(res.error.message);
    if (addedOptions) { this._onDidChangeStructure.fire(databaseId); this._onDidChange.fire({ databaseId, kind: 'columns' }); }
    this._onDidChangeRows.fire(databaseId);
    this._onDidChangeCell.fire({ databaseId, pageId });
    this._onDidChange.fire({ databaseId, kind: 'cells', pageId });
  }

  /**
   * Change one row in one go: its title and any number of cells (by property
   * id), the cells in a single transaction, and one change event for all of
   * it. Every value is checked before anything is written.
   */
  async updateRow(databaseId: string, pageId: string, patch: { title?: string; values?: Readonly<Record<string, unknown>> }, writer?: string): Promise<void> {
    const member = await this._db.get('SELECT 1 AS n FROM database_pages WHERE database_id = ? AND page_id = ?', [databaseId, pageId]);
    if (member.error) throw new Error(member.error.message);
    if (!member.row) throw new Error(`Page ${pageId} is not a row of this database.`);
    const entries = Object.entries(patch.values ?? {});
    const props = entries.length > 0 ? await this.listProperties(databaseId) : [];
    const ops: { type: 'run'; sql: string; params: unknown[] }[] = [];
    let addedOptions = false;
    for (const [propertyId, value] of entries) {
      const cell = await this._cellWrite(databaseId, pageId, propertyId, value, writer, props.find((p) => p.id === propertyId));
      ops.push(...cell.ops);
      addedOptions = addedOptions || cell.addedOptions;
    }
    const retitle = patch.title !== undefined;
    if (retitle) {
      this._ownPageWrites.add(pageId);
      try { await this._pages.updatePage(pageId, { title: patch.title }); } finally { this._ownPageWrites.delete(pageId); }
    }
    if (ops.length > 0) {
      const res = await this._db.runTransaction(ops);
      if (res.error) throw new Error(res.error.message);
    }
    if (!retitle && ops.length === 0) return;
    if (addedOptions) { this._onDidChangeStructure.fire(databaseId); this._onDidChange.fire({ databaseId, kind: 'columns' }); }
    this._onDidChangeRows.fire(databaseId);
    if (ops.length > 0) this._onDidChangeCell.fire({ databaseId, pageId });
    this._onDidChange.fire({ databaseId, kind: retitle ? 'rows' : 'cells', pageId });
  }

  /** The writes that store one cell (and any new select/tag options), after
   *  checking the value against the property's type.  `pageId` '' leaves a
   *  CELL_PAGE placeholder for a row that does not exist yet. */
  private async _cellWrite(databaseId: string, pageId: string, propertyId: string, value: unknown, writer?: string, known?: IDatabaseProperty): Promise<{
    ops: { type: 'run'; sql: string; params: unknown[] }[]; addedOptions: boolean; propertyId: string; value: unknown;
  }> {
    let prop = known;
    if (!prop) {
      const propRes = await this._db.get(
        'SELECT * FROM database_properties WHERE id = ? AND database_id = ?',
        [propertyId, databaseId],
      );
      if (propRes.error) throw new Error(propRes.error.message);
      if (!propRes.row) throw new Error(`Property "${propertyId}" is not in this database.`);
      prop = rowToProperty(propRes.row);
    }
    // The one gate for a column a tool keeps: every writer comes through
    // here (the views, the row's page, the commands, the chat's tools), and
    // only the keeping tool passes.
    if (!mayWrite(prop, writer)) throw new Error(keptRefusal(prop));
    const coerced = coerceCellValue(prop.type, value);
    if (!coerced.ok) throw new Error(`"${prop.name}": ${coerced.reason}.`);

    const ops: { type: 'run'; sql: string; params: unknown[] }[] = [];
    const options = Array.isArray(prop.config['options']) ? prop.config['options'] as { value: string; color: string }[] : [];
    const added = missingOptions(prop.type, coerced.value, options);
    if (added.length > 0) {
      const next = [...options, ...added.map((name, i) => ({ value: name, color: NEW_OPTION_COLORS[(options.length + i) % NEW_OPTION_COLORS.length]! }))];
      ops.push({
        type: 'run',
        sql: "UPDATE database_properties SET config = ?, updated_at = datetime('now') WHERE id = ? AND database_id = ?",
        params: [JSON.stringify({ ...prop.config, options: next }), propertyId, databaseId],
      });
    }
    ops.push({
      type: 'run',
      sql: `INSERT INTO page_property_values (page_id, property_id, database_id, value, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(page_id, property_id, database_id)
       DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
      params: [pageId || CELL_PAGE, propertyId, databaseId, JSON.stringify(coerced.value ?? null)],
    });
    return { ops, addedOptions: added.length > 0, propertyId, value: coerced.value ?? null };
  }

  /** Rename a row (delegates to the page title — cards/sidebar stay in sync). */
  async renameRow(databaseId: string, pageId: string, title: string): Promise<void> {
    this._ownPageWrites.add(pageId);
    try { await this._pages.updatePage(pageId, { title }); } finally { this._ownPageWrites.delete(pageId); }
    this._onDidChangeRows.fire(databaseId);
    this._onDidChange.fire({ databaseId, kind: 'rows', pageId });
  }

  /** The live database that holds a workspace role, if any. */
  findDatabaseByRole(role: WorkspaceDatabaseRole): Promise<string | null> { return findDatabaseByRole(this, role); }
  /** Ensure a well-known workspace database exists, optionally with one seeded property (workspaceDatabases.ts). */
  ensureWorkspaceDatabase(role: WorkspaceDatabaseRole, seedProperty?: { name: string; type: PropertyType; config?: Record<string, unknown> }): Promise<{ databaseId: string; propertyId?: string }> {
    return ensureWorkspaceDatabase(this, role, seedProperty);
  }

  /** Notify listeners that a database's rows/cells changed via an external
   *  writer (e.g. the canvas_set_page_property tool's raw upsert) so open
   *  database editors and row sections refresh. */
  notifyRowsChanged(databaseId: string): void { this._onDidChangeRows.fire(databaseId); this._onDidChange.fire({ databaseId, kind: 'cells' }); }
  notifyStructureChanged(databaseId: string): void { this._onDidChangeStructure.fire(databaseId); }
  /** The SQL bridge, for the modules that extend this service (databaseMeta.ts and the like). */
  get bridge(): DatabaseBridge { return this._db; }

  /** Live databases the user made (not the app's bookkeeping ones), by title. */
  async listDatabases(): Promise<{ id: string; title: string; icon: string | null }[]> {
    const res = await this._db.all(
      `SELECT d.id, p.title, p.icon FROM databases d JOIN pages p ON p.id = d.page_id
        WHERE p.is_archived = 0 AND (d.role IS NULL OR d.role NOT IN ('page-properties', 'migrated-properties'))
        ORDER BY p.title COLLATE NOCASE`,
    );
    if (res.error) throw new Error(res.error.message);
    return (res.rows ?? []).map((r) => ({ id: String(r.id), title: String(r.title || 'Untitled'), icon: (r.icon as string | null) ?? null }));
  }

  async listDatabasesForPage(pageId: string): Promise<string[]> {
    const res = await this._db.all('SELECT database_id FROM database_pages WHERE page_id = ?', [pageId]);
    if (res.error) return [];
    return (res.rows ?? []).map((r) => r.database_id as string);
  }

  /** One row's decoded cell values for a database. */
  async getRowValues(databaseId: string, pageId: string): Promise<Record<string, unknown>> {
    const res = await this._db.all(
      'SELECT property_id, value FROM page_property_values WHERE database_id = ? AND page_id = ?',
      [databaseId, pageId],
    );
    const out: Record<string, unknown> = {};
    for (const r of res.rows ?? []) {
      try { out[r.property_id as string] = JSON.parse((r.value as string) ?? 'null'); }
      catch { out[r.property_id as string] = r.value; }
    }
    return out;
  }
}
