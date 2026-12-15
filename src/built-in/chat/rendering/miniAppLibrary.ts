// miniAppLibrary.ts — one Mini-App on many pages.
//
// A saved app is a row of an ordinary database titled Mini-Apps: its title
// is the app's title, its Source column the app's text. The database is the
// person's like any other (in the tree, a table, rows renamed or sent to the
// Trash). A block that uses a saved app keeps { database, row } in its config
// (`app`) and runs the row's Source, so a change made once, from any
// placement or from the table, reaches every page. Each placement keeps its
// own `state` and its own chosen database. The block's `src` is the last
// copy it saw: with the row gone it runs that, as its own. Everything goes
// through the databases door (api.canvas.databases), as any tool's would.

import type { IDisposable } from '../../../platform/lifecycle.js';
import type { CanvasBlockAction, CanvasBlockContext } from '../../../api/bridges/canvasBlocksBridge.js';
import { createMenu } from '../../../ui/kit.js';
import { parseMiniApp } from '../../../ui/answerFormApp.js';
import type { MiniAppDatabases } from './miniAppData.js';

export const LIBRARY_TITLE = 'Mini-Apps';
export const SOURCE_COLUMN = 'Source';
export const SAVE_TO_LIBRARY = 'Save To Library';
export const USE_LIBRARY_APP = 'Use Library App…';
export const USE_OWN_COPY = 'Use Own Copy';
export const SHARED_HINT = 'The same text the chat writes. Done draws it again, on every page that uses this app.';

/** Where a block's saved app is: the library database and the row. */
export interface LibraryRef { readonly database: string; readonly row: string }

/** The saved app a block's config names, or null for an app of its own. */
export function readLibraryRef(config: Readonly<Record<string, unknown>>): LibraryRef | null {
  const app = config.app as { database?: unknown; row?: unknown } | null | undefined;
  if (!app || typeof app !== 'object' || typeof app.database !== 'string' || typeof app.row !== 'string' || !app.database || !app.row) return null;
  return { database: app.database, row: app.row };
}

const sourceOf = (values: Readonly<Record<string, unknown>>): string => {
  const v = values[SOURCE_COLUMN];
  return typeof v === 'string' ? v : '';
};

/** The library database: the first one titled Mini-Apps that is not in the Trash, or null. */
export async function findLibrary(dbs: MiniAppDatabases): Promise<string | null> {
  return (await dbs.list()).find((d) => d.title === LIBRARY_TITLE)?.id ?? null;
}

// Saves are made one after another, so two at once make one library, not two.
let saving: Promise<unknown> = Promise.resolve();

/** The source saved as a new row of the library (made, with its Source column, when there is none). */
export function saveToLibrary(dbs: MiniAppDatabases, src: string): Promise<LibraryRef> {
  const run = async (): Promise<LibraryRef> => {
    let database = await findLibrary(dbs);
    if (!database) database = (await dbs.create({ title: LIBRARY_TITLE, columns: [{ name: SOURCE_COLUMN, type: 'text' }] })).id;
    else await dbs.ensureColumns(database, [{ name: SOURCE_COLUMN, type: 'text' }]);
    const row = await dbs.addRow(database, { title: parseMiniApp(src)?.title || 'Mini-App', values: { [SOURCE_COLUMN]: src } });
    return { database, row: row.pageId };
  };
  const next = saving.then(run, run);
  saving = next.catch(() => undefined);
  return next;
}

/** The saved apps, by title, in the library's order. */
export async function listLibrary(dbs: MiniAppDatabases): Promise<readonly { ref: LibraryRef; title: string; src: string }[]> {
  const database = await findLibrary(dbs);
  if (!database) return [];
  // A library whose Source column was renamed or deleted offers nothing: its rows hold no app text to run.
  if (!hasSource(await dbs.get(database))) return [];
  return (await dbs.listRows(database)).map((r) => ({ ref: { database, row: r.pageId }, title: r.title || 'Untitled', src: sourceOf(r.values) }));
}

const hasSource = (db: { readonly columns: readonly { readonly name: string }[] } | null): boolean => !!db?.columns.some((c) => c.name === SOURCE_COLUMN);

/**
 * A saved app as read now: its text, and whether it is still in the library (false: its row is in the Trash).
 * `src` is null while the library has no Source column (renamed or deleted): the text cannot be read, which is not
 * an empty app. Null when the row is gone.
 */
export async function readSaved(dbs: MiniAppDatabases, ref: LibraryRef): Promise<{ src: string | null; live: boolean } | null> {
  const db = await dbs.get(ref.database).catch(() => null);
  const row = db ? await dbs.getRow(ref.database, ref.row).catch(() => null) : null;
  if (!db || !row) return null;
  return { src: hasSource(db) ? sourceOf(row.values) : null, live: !db.trashed && !row.trashed };
}

/** What a block holds of its saved app while it is drawn. */
export interface LibraryLink {
  /** The text to run when the block uses a saved app (its last text, if its row is in the Trash); null: the block's own `src`. */
  readonly source: string | null;
  /** The block runs a saved app that is still in the library. */
  readonly shared: boolean;
  /** Resolves once the block's saved app has been read. */
  readonly ready: Promise<void>;
  /** The config changed: follow the saved app it now names. */
  follow(config: Readonly<Record<string, unknown>>): void;
  /** Save To Library, Use Library App… or Use Own Copy, as the block is now (none on a page that cannot be changed). */
  actions(): CanvasBlockAction[];
  /** Edit Source's Done on a shared block: the saved app's text, for every page. */
  write(src: string): Promise<void>;
  dispose(): void;
}

/**
 * The link between one block and the library. `changed('source')`: the text
 * to run changed (draw again); `changed('mark')`: only whether it is shared.
 */
export function createLibraryLink(dbs: MiniAppDatabases, ctx: CanvasBlockContext, changed: (what: 'source' | 'mark') => void): LibraryLink {
  let ref: LibraryRef | null = null;
  let saved: { src: string; live: boolean } | null = null;
  let watch: IDisposable | null = null;
  let reads = 0;
  let ready: Promise<void> = Promise.resolve();

  const sameRef = (a: LibraryRef | null, b: LibraryRef | null): boolean => a?.database === b?.database && a?.row === b?.row;

  /** Read the saved app again and say what changed. */
  const refresh = (): Promise<void> => {
    const at = ref;
    if (!at) return Promise.resolve();
    const mine = ++reads;
    return readSaved(dbs, at).catch(() => null).then((read) => {
      if (mine !== reads || !sameRef(at, ref)) return;
      const was = saved;
      // No Source column to read: the block keeps the text it has (and writes none) until there is one again.
      const got = read && { src: read.src ?? was?.src ?? String(ctx.config.src ?? ''), live: read.live };
      saved = got;
      // Gone from the library: the last text is the block's own from now on (where the page can be changed).
      if (!got?.live && ctx.editable) {
        const last = got?.src ?? String(ctx.config.src ?? '');
        unlink();
        ctx.setConfig({ app: undefined, src: last }, { undoable: false });
        changed(last !== (was?.src ?? null) ? 'source' : 'mark');
        return;
      }
      // Its last copy kept with the block, for when the row is gone.
      if (got?.live && read?.src !== null && ctx.editable && got.src !== String(ctx.config.src ?? '')) ctx.setConfig({ src: got.src }, { undoable: false });
      if ((got?.src ?? null) !== (was?.src ?? null)) changed('source');
      else if ((got?.live ?? false) !== (was?.live ?? false)) changed('mark');
    });
  };

  const unlink = (): void => { watch?.dispose(); watch = null; ref = null; saved = null; reads++; };

  // A change to its row, or to the rows (one sent to the Trash, the database restored), is read again.
  const watchRow = (at: LibraryRef): void => {
    watch = dbs.onDidChange(at.database, (e) => {
      const pageId = (e as { pageId?: string } | null)?.pageId;
      if (!pageId || pageId === at.row) void refresh();
    });
  };

  const link = (next: LibraryRef | null): void => {
    if (sameRef(next, ref)) return;
    unlink();
    ref = next;
    if (!next) return;
    watchRow(next);
    ready = refresh();
  };

  const saveHere = async (): Promise<void> => {
    const src = String(ctx.config.src ?? '');
    const made = await saveToLibrary(dbs, src);
    unlink();
    ref = made;
    saved = { src, live: true };
    watchRow(made);
    ctx.setConfig({ app: { ...made } });
    changed('mark');
  };

  const pick = async (button: HTMLElement): Promise<void> => {
    const apps = await listLibrary(dbs);
    // From the button: the menu is named after it, its rows take the keys, and Escape gives the focus back.
    button.focus();
    const anchor = button;
    // A pick is made once the menu has closed and given the focus back to its button, so the bar's redraw can move it on.
    createMenu(anchor, {
      id: null,
      label: 'Use Library App',
      items: apps.length > 0
        ? apps.map((a) => ({ label: a.title, onSelect: () => { setTimeout(() => use(a.ref, a.src), 0); } }))
        : [{ label: `No saved apps yet. ${SAVE_TO_LIBRARY} adds one.`, disabled: true }],
    });
  };

  const use = (next: LibraryRef, src: string): void => {
    const other = !sameRef(next, ref);
    unlink();
    ref = next;
    saved = { src, live: true };
    watchRow(next);
    // Another app starts with nothing kept: what the old one kept was its own.
    ctx.setConfig({ app: { ...next }, src, ...(other ? { state: undefined } : {}) });
    changed('source');
  };

  const ownCopy = (): void => {
    const src = saved?.src ?? String(ctx.config.src ?? '');
    unlink();
    ctx.setConfig({ app: undefined, src });
    changed('mark');
  };

  const fail = (what: string) => (err: unknown): void => console.warn(`[miniApp] ${what} failed:`, err);

  return {
    get source() { return ref && saved ? saved.src : null; },
    get shared() { return !!ref && !!saved?.live; },
    get ready() { return ready; },
    follow: (config) => link(readLibraryRef(config)),
    actions() {
      if (!ctx.editable) return [];
      if (ref && saved?.live) return [{ label: USE_OWN_COPY, run: ownCopy }];
      return [
        { label: SAVE_TO_LIBRARY, run: () => { void saveHere().catch(fail(SAVE_TO_LIBRARY)); } },
        { label: USE_LIBRARY_APP, run: (button) => { void pick(button).catch(fail(USE_LIBRARY_APP)); } },
      ];
    },
    async write(src) {
      const at = ref;
      if (!at) return;
      saved = { src, live: true };
      await dbs.updateRow(at.database, at.row, { values: { [SOURCE_COLUMN]: src } });
    },
    dispose: unlink,
  };
}
