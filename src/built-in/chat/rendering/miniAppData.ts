// miniAppData.ts — the database a mini-app on a page is given.
//
// A mini-app reaches no database by itself. The person chooses one for a
// block (Choose Database… in its bar); that choice is the permission, and it
// is kept with the block: { database, columns }. The app then works on that
// one database through `parallx.data` (ui/sandboxedHtml.ts): no call names a
// database. An app may say which columns it expects (its `data:` line); the
// person says which of the database's columns each one is, and the app sees
// the rows under its own names. The databases are reached through the same
// door any tool uses (api.canvas.databases).

import type { IDisposable } from '../../../platform/lifecycle.js';
import type { FrameDataSource } from '../../../ui/sandboxedHtml.js';
import type { MiniAppColumn } from '../../../ui/answerFormApp.js';
import { showDialog, type IKitDialog } from '../../../ui/dialog.js';
import { createSelect, type IKitSelect } from '../../../ui/kit.js';
import { escapeHtml } from '../../../ui/format.js';
import { htmlFragment } from '../../../ui/answerForms.js';

export interface DataColumn { readonly name: string; readonly type: string }
export interface DataRow { readonly pageId: string; readonly title: string; readonly values: Readonly<Record<string, unknown>> }
export interface DataBase { readonly id: string; readonly title: string; readonly columns: readonly DataColumn[]; readonly trashed?: boolean }

/** The part of api.canvas.databases a mini-app's data needs. */
export interface MiniAppDatabases {
  list(): Promise<readonly { readonly id: string; readonly title: string }[]>;
  get(databaseId: string): Promise<DataBase | null>;
  create(options: { title: string; columns?: readonly { name: string; type: string }[] }): Promise<DataBase>;
  listRows(databaseId: string): Promise<readonly DataRow[]>;
  getRow(databaseId: string, pageId: string): Promise<(DataRow & { readonly trashed?: boolean }) | null>;
  ensureColumns(databaseId: string, columns: readonly { name: string; type: string }[]): Promise<readonly DataColumn[]>;
  addRow(databaseId: string, row: { title: string; values?: Readonly<Record<string, unknown>> }): Promise<DataRow>;
  updateRow(databaseId: string, pageId: string, patch: { title?: string; values?: Readonly<Record<string, unknown>> }): Promise<void>;
  removeRow(databaseId: string, pageId: string): Promise<void>;
  onDidChange(databaseId: string, listener: (e: unknown) => void): IDisposable;
}

/** What a block keeps of the person's choice: the database, and for each column the app declared, the database's column ('' = not used). */
export interface MiniAppBinding { readonly database: string; readonly columns: Readonly<Record<string, string>> }

export const CHOOSE_DATABASE = 'Choose Database…';
export const USE_DATABASE_COMMAND = 'chat.miniApp.useDatabase';
const NEW_DATABASE = '__new__';
const NOT_USED = '';

export const NO_DATABASE = `No database is chosen for this app. Use ${CHOOSE_DATABASE} on its block.`;
export const DATABASE_GONE = `The database this app used is in the Trash or gone. Use ${CHOOSE_DATABASE} to pick another.`;

/** The choice a block's config holds, or null when none was made. */
export function readBinding(config: Readonly<Record<string, unknown>>): MiniAppBinding | null {
  const database = typeof config.database === 'string' ? config.database : '';
  if (!database) return null;
  const columns: Record<string, string> = {};
  if (config.columns && typeof config.columns === 'object') {
    for (const [k, v] of Object.entries(config.columns as Record<string, unknown>)) if (typeof v === 'string') columns[k] = v;
  }
  return { database, columns };
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** For each declared column, the database's column of the same name (any case), else not used. */
export function defaultMapping(declared: readonly MiniAppColumn[], columns: readonly DataColumn[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of declared) out[d.name] = columns.find((c) => c.type !== 'title' && sameName(c.name, d.name))?.name ?? NOT_USED;
  return out;
}

/** For an app that is given its database (a view of it), not one chosen for it. */
export interface MiniAppGiven {
  /** Each declared column is the database's column of the same name; no mapping was chosen. */
  readonly byName?: boolean;
  /** The rows the app sees, in this order (page ids); others are left out. */
  rowIds?(): Promise<readonly string[]>;
  /** The row whose page the app is on (a section of a row's page): what `parallx.data.row()` gives. */
  readonly rowId?: string;
}

/**
 * `parallx.data` for one block: the database of `binding()`, seen under the
 * names in `declared` (the app's `data:` line; null: the database's own).
 */
export function createMiniAppData(dbs: MiniAppDatabases, binding: () => MiniAppBinding | null, declared: readonly MiniAppColumn[] | null, given: MiniAppGiven = {}): FrameDataSource {
  const open = async (): Promise<{ db: DataBase; map: Readonly<Record<string, string>> | null }> => {
    const b = binding();
    if (!b) throw new Error(NO_DATABASE);
    const db = await dbs.get(b.database).catch(() => null);
    if (!db || db.trashed) throw new Error(DATABASE_GONE);
    if (!declared) return { db, map: null };
    // Only columns that are still there: one he deleted or renamed since reads as not used.
    const map: Record<string, string> = {};
    for (const d of declared) {
      const actual = (given.byName ? defaultMapping(declared, db.columns)[d.name] : b.columns[d.name]) ?? NOT_USED;
      if (actual && db.columns.some((c) => c.name === actual)) map[d.name] = actual;
    }
    return { db, map };
  };
  const toApp = (row: DataRow, map: Readonly<Record<string, string>> | null) => {
    if (!map) return { id: row.pageId, title: row.title, values: { ...row.values } };
    const values: Record<string, unknown> = {};
    for (const [name, actual] of Object.entries(map)) if (actual in row.values) values[name] = row.values[actual];
    return { id: row.pageId, title: row.title, values };
  };
  const fromApp = (values: unknown, map: Readonly<Record<string, string>> | null): Record<string, unknown> | undefined => {
    if (values === undefined || values === null) return undefined;
    if (typeof values !== 'object' || Array.isArray(values)) throw new Error('values is an object: a value for each column, by name.');
    if (!map) return { ...(values as Record<string, unknown>) };
    const out: Record<string, unknown> = {};
    for (const [name, v] of Object.entries(values as Record<string, unknown>)) {
      const key = Object.keys(map).find((k) => sameName(k, name));
      if (!key) {
        if (isRowName(name)) throw new Error(`"${name}" is the row's own name: give it as title, not in values.`);
        if (declared?.some((d) => sameName(d.name, name))) throw new Error(`"${name}" is not used with this database. ${CHOOSE_DATABASE} says which of its columns it is.`);
        throw new Error(`"${name}" is not one of this app's columns.`);
      }
      out[map[key]] = v;
    }
    return out;
  };
  const text = (v: unknown, what: string): string => {
    if (typeof v !== 'string' || !v) throw new Error(`${what} is missing.`);
    return v;
  };
  return {
    async request(op, args) {
      const { db, map } = await open();
      switch (op) {
        case 'columns':
          // Every column the app declared, as it declared it; `used` false for one he marked Not used (absent from a row's values).
          return map && declared
            ? declared.map((d) => ({ name: d.name, type: d.type, used: d.name in map }))
            : db.columns.filter((c) => c.type !== 'title').map((c) => ({ name: c.name, type: c.type }));
        case 'rows': {
          const all = await dbs.listRows(db.id);
          if (!given.rowIds) return all.map((r) => toApp(r, map));
          const byId = new Map(all.map((r) => [r.pageId, r]));
          return (await given.rowIds()).flatMap((id) => { const r = byId.get(id); return r ? [toApp(r, map)] : []; });
        }
        case 'row': {
          // The row whose page the app is on; null for an app that is on no row's page.
          const mine = given.rowId ? (await dbs.listRows(db.id)).find((r) => r.pageId === given.rowId) : undefined;
          return mine ? toApp(mine, map) : null;
        }
        case 'add': {
          const row = (args[0] ?? {}) as { title?: unknown; values?: unknown };
          if (typeof row !== 'object' || Array.isArray(row)) throw new Error('add takes { title, values }.');
          return toApp(await dbs.addRow(db.id, { title: typeof row.title === 'string' ? row.title : '', values: fromApp(row.values, map) }), map);
        }
        case 'update': {
          const id = text(args[0], 'The row\'s id');
          const patch = (args[1] ?? {}) as { title?: unknown; values?: unknown };
          if (typeof patch !== 'object' || Array.isArray(patch)) throw new Error('update takes the row\'s id and { title, values }.');
          await dbs.updateRow(db.id, id, { ...(typeof patch.title === 'string' ? { title: patch.title } : {}), ...(patch.values !== undefined && patch.values !== null ? { values: fromApp(patch.values, map) } : {}) });
          return null;
        }
        case 'remove':
          await dbs.removeRow(db.id, text(args[0], 'The row\'s id'));
          return null;
        default:
          throw new Error('Unknown request.');
      }
    },
    onChange(listener) {
      const b = binding();
      return b ? dbs.onDidChange(b.database, () => listener()) : { dispose() { /* nothing chosen, nothing to hear */ } };
    },
  };
}

// ── Choose Database… ────────────────────────────────────────────────────────

/** A declared column called like the row's own name: a new database already has that one. */
const isRowName = (name: string): boolean => name.trim().toLowerCase() === 'name';

/** The dialog in front: what Use Database does. */
let _confirm: (() => Promise<void>) | null = null;

/** Run by the dialog's main button (USE_DATABASE_COMMAND). */
export function useChosenDatabase(): Promise<void> { return _confirm ? _confirm() : Promise.resolve(); }

/**
 * Choose Database…: one of his databases, or a new one made with the columns
 * the app declared; for an existing one, which of its columns each declared
 * column is. `pick` is told the choice; nothing changes until Use Database.
 */
export async function openChooseDatabase(dbs: MiniAppDatabases, app: { readonly title: string; readonly data: readonly MiniAppColumn[] | null }, current: MiniAppBinding | null, pick: (binding: MiniAppBinding) => void): Promise<void> {
  const declared = app.data ?? [];
  const list = [...await dbs.list()].sort((a, b) => a.title.localeCompare(b.title));
  let chosen = current && list.some((d) => d.id === current.database) ? current.database : (list[0]?.id ?? NEW_DATABASE);
  let mapping: Record<string, string> = {};
  let columns: readonly DataColumn[] = [];
  const selects: IKitSelect[] = [];
  const mapSelects: IKitSelect[] = [];
  let busy = false;

  const dialog: IKitDialog = showDialog({
    id: 'chat.miniApp.database',
    title: 'Choose Database',
    description: `${app.title} reads and changes the rows of the database you choose, and no other. You can choose another at any time.`,
    primary: { label: 'Use Database', icon: 'database', command: USE_DATABASE_COMMAND },
    form: true,
    onClose: () => { _confirm = null; for (const s of [...selects, ...mapSelects.splice(0)]) s.dispose(); },
  });
  dialog.body.replaceChildren(htmlFragment(
    '<div class="px-af-data"><label class="px-af-data__row"><span class="px-af-data__name">Database</span><span class="px-af-data__pick" data-pick="database"></span></label>'
    + '<div class="px-af-data__columns"></div><p class="px-af-data__why" role="alert"></p></div>',
  ));
  const why = dialog.body.querySelector<HTMLElement>('.px-af-data__why')!;
  const columnsHost = dialog.body.querySelector<HTMLElement>('.px-af-data__columns')!;

  const drawColumns = async (): Promise<void> => {
    for (const s of mapSelects.splice(0)) s.dispose();
    why.textContent = '';
    if (chosen === NEW_DATABASE) {
      columnsHost.replaceChildren(htmlFragment(`<p class="px-af-data__note">${escapeHtml(declared.length
        ? `A database named ${app.title} is made in your pages, with these columns: ${declared.filter((d) => !isRowName(d.name)).map((d) => d.name).join(', ')}.`
        : `A database named ${app.title} is made in your pages.`)}</p>`));
      return;
    }
    const mine = chosen;
    const db = await dbs.get(mine).catch(() => null);
    if (mine !== chosen || !dialog.open) return;
    columns = (db?.columns ?? []).filter((c) => c.type !== 'title');
    mapping = defaultMapping(declared, columns);
    // What he chose before for this database stands, where the column is still there.
    if (current && current.database === mine) for (const d of declared) { const was = current.columns[d.name]; if (was !== undefined && (was === NOT_USED || columns.some((c) => c.name === was))) mapping[d.name] = was; }
    if (!declared.length) { columnsHost.replaceChildren(); return; }
    columnsHost.replaceChildren(htmlFragment('<p class="px-af-data__note">Which of its columns is each one the app uses?</p>'
      + declared.map((d, i) => `<label class="px-af-data__row"><span class="px-af-data__name">${escapeHtml(d.name)}</span><span class="px-af-data__pick" data-pick="${i}"></span></label>`).join('')));
    declared.forEach((d, i) => {
      const slot = columnsHost.querySelector<HTMLElement>(`[data-pick="${i}"]`);
      mapSelects.push(createSelect(slot, {
        id: `chat.miniApp.database.column.${i}`, label: `Column for ${d.name}`,
        items: [...columns.map((c) => ({ value: c.name, label: c.name })), { value: NOT_USED, label: 'Not used' }],
        value: mapping[d.name] ?? NOT_USED,
        onChange: (v) => { mapping[d.name] = v; },
      }));
    });
  };

  selects.push(createSelect(dialog.body.querySelector<HTMLElement>('[data-pick="database"]'), {
    id: 'chat.miniApp.database.pick', label: 'Database',
    items: [...list.map((d) => ({ value: d.id, label: d.title || 'Untitled' })), { value: NEW_DATABASE, label: 'New Database' }],
    value: chosen,
    onChange: (v) => { chosen = v; void drawColumns(); },
  }));
  await drawColumns();

  _confirm = async () => {
    if (busy) return;
    busy = true;
    try {
      if (chosen === NEW_DATABASE) {
        const made = await dbs.create({ title: app.title, columns: declared.filter((d) => !isRowName(d.name)).map((d) => ({ name: d.name, type: d.type })) });
        pick({ database: made.id, columns: Object.fromEntries(declared.map((d) => [d.name, isRowName(d.name) ? NOT_USED : d.name])) });
      } else {
        pick({ database: chosen, columns: { ...mapping } });
      }
      dialog.close();
    } catch (err) {
      busy = false;
      why.textContent = err instanceof Error ? err.message : String(err);
    }
  };
}
