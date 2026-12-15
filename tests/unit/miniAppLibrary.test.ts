// @vitest-environment jsdom
// One Mini-App on many pages (chat's miniAppLibrary.ts): a saved app is a
// row of a database titled Mini-Apps; a block that uses it runs the row's
// Source, follows a change to it, keeps its last copy, and can take its own.
import { describe, expect, it, vi } from 'vitest';
import { LIBRARY_TITLE, SAVE_TO_LIBRARY, SOURCE_COLUMN, USE_LIBRARY_APP, USE_OWN_COPY, createLibraryLink, listLibrary, readLibraryRef, saveToLibrary } from '../../src/built-in/chat/rendering/miniAppLibrary';
import type { DataBase, DataRow, MiniAppDatabases } from '../../src/built-in/chat/rendering/miniAppData';
import type { CanvasBlockContext } from '../../src/api/bridges/canvasBlocksBridge';

const turn = () => new Promise((r) => setTimeout(r, 0));

/** An in-memory door: databases with rows, rows that can go to the Trash, and listeners. */
function fakeDoor() {
  const bases = new Map<string, { db: DataBase; rows: (DataRow & { trashed?: boolean })[] }>();
  const listeners: { id: string; fn: (e: unknown) => void }[] = [];
  let n = 0;
  const fire = (id: string, e: unknown) => { for (const l of listeners.filter((x) => x.id === id)) l.fn(e); };
  const dbs: MiniAppDatabases = {
    list: async () => [...bases.values()].filter((b) => !b.db.trashed).map((b) => ({ id: b.db.id, title: b.db.title })),
    get: async (id) => bases.get(id)?.db ?? null,
    create: vi.fn(async ({ title, columns }) => { const db = { id: `d${++n}`, title, columns: [{ name: 'Name', type: 'title' }, ...(columns ?? [])] }; bases.set(db.id, { db, rows: [] }); return db; }),
    ensureColumns: vi.fn(async (id, columns) => { const b = bases.get(id)!; for (const c of columns) if (!b.db.columns.some((x) => x.name === c.name)) b.db = { ...b.db, columns: [...b.db.columns, c] }; return b.db.columns; }),
    listRows: async (id) => (bases.get(id)?.rows ?? []).filter((r) => !r.trashed),
    getRow: async (id, pageId) => bases.get(id)?.rows.find((r) => r.pageId === pageId) ?? null,
    addRow: async (id, row) => { const r = { pageId: `r${++n}`, title: row.title, values: { ...(row.values ?? {}) } }; bases.get(id)!.rows.push(r); fire(id, { kind: 'rows' }); return r; },
    updateRow: async (id, pageId, patch) => { const rows = bases.get(id)!.rows; const i = rows.findIndex((r) => r.pageId === pageId); rows[i] = { ...rows[i]!, ...(patch.title ? { title: patch.title } : {}), values: { ...rows[i]!.values, ...(patch.values ?? {}) } }; fire(id, { kind: 'cells', pageId }); },
    removeRow: async () => {},
    onDidChange: (id, fn) => { const l = { id, fn }; listeners.push(l); return { dispose: () => { listeners.splice(listeners.indexOf(l), 1); } }; },
  };
  const trash = (id: string, pageId: string) => { const rows = bases.get(id)!.rows; const i = rows.findIndex((r) => r.pageId === pageId); rows[i] = { ...rows[i]!, trashed: true }; fire(id, { kind: 'rows', pageId }); };
  const gone = (id: string, pageId: string) => { const b = bases.get(id)!; b.rows = b.rows.filter((r) => r.pageId !== pageId); fire(id, { kind: 'rows', pageId }); };
  const setSource = (id: string, pageId: string, src: string) => dbs.updateRow(id, pageId, { values: { [SOURCE_COLUMN]: src } });
  return { dbs, bases, listeners, trash, gone, setSource };
}

/** A block's context as the canvas gives it: config merged on setConfig (undefined drops a key, as storing does). */
function block(start: Record<string, unknown>, editable = true) {
  let config: Record<string, unknown> = { ...start };
  const setConfig = vi.fn((patch: Record<string, unknown>) => {
    if (!editable) throw new Error('locked');
    config = Object.fromEntries(Object.entries({ ...config, ...patch }).filter(([, v]) => v !== undefined));
  });
  const ctx = { get config() { return config; }, editable, setConfig, setTitle: vi.fn(), setActions: vi.fn(), showNote: vi.fn() } as unknown as CanvasBlockContext;
  return { ctx, setConfig, get config() { return config; } };
}

const app = (title: string, mark: string) => `title: ${title}\n<p>${mark}</p>`;
const labels = (actions: readonly { label: string }[]) => actions.map((a) => a.label);
const press = (actions: readonly { label: string; run(button: HTMLElement): void }[], label: string, button: HTMLElement = document.body) => actions.find((a) => a.label === label)!.run(button);

describe('the library', () => {
  it('Save To Library makes one database titled Mini-Apps with a text column Source; a second save is a second row of it', async () => {
    const f = fakeDoor();
    const one = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    const two = await saveToLibrary(f.dbs, app('Other', 'Z1'));
    expect(f.dbs.create).toHaveBeenCalledTimes(1);
    expect(f.dbs.create).toHaveBeenCalledWith({ title: LIBRARY_TITLE, columns: [{ name: SOURCE_COLUMN, type: 'text' }] });
    expect(two.database).toBe(one.database);
    expect((await listLibrary(f.dbs)).map((a) => [a.title, a.src])).toEqual([['Counter', app('Counter', 'V1')], ['Other', app('Other', 'Z1')]]);
  });

  it('two saves at once still make one library', async () => {
    const f = fakeDoor();
    await Promise.all([saveToLibrary(f.dbs, app('A', '1')), saveToLibrary(f.dbs, app('B', '2'))]);
    expect(f.dbs.create).toHaveBeenCalledTimes(1);
    expect(await listLibrary(f.dbs)).toHaveLength(2);
  });

  it('a database titled Mini-Apps that lacks Source gains it before a row is added', async () => {
    const f = fakeDoor();
    const made = await f.dbs.create({ title: LIBRARY_TITLE });
    await saveToLibrary(f.dbs, app('A', '1'));
    expect(f.dbs.ensureColumns).toHaveBeenCalledWith(made.id, [{ name: SOURCE_COLUMN, type: 'text' }]);
    expect(f.dbs.create).toHaveBeenCalledTimes(1);
  });

  it('a block\'s saved app is read from its config; anything else is an app of its own', () => {
    expect(readLibraryRef({ app: { database: 'd1', row: 'r1' } })).toEqual({ database: 'd1', row: 'r1' });
    for (const app of [undefined, null, 'x', { database: 'd1' }, { database: '', row: 'r' }, { database: 1, row: 'r' }]) expect(readLibraryRef({ app })).toBeNull();
  });
});

describe('a block and its saved app', () => {
  it('an app of its own offers Save To Library and Use Library App…; saved, it is shared and offers Use Own Copy, its source and state unchanged', async () => {
    const f = fakeDoor();
    const b = block({ src: app('Counter', 'V1'), state: { n: 2 } });
    const changed = vi.fn();
    const link = createLibraryLink(f.dbs, b.ctx, changed);
    link.follow(b.config);
    expect(labels(link.actions())).toEqual([SAVE_TO_LIBRARY, USE_LIBRARY_APP]);
    expect(link.shared).toBe(false);
    press(link.actions(), SAVE_TO_LIBRARY); await turn(); await turn();
    const [lib] = await listLibrary(f.dbs);
    expect(b.config).toEqual({ src: app('Counter', 'V1'), state: { n: 2 }, app: lib!.ref });
    expect(link.shared).toBe(true);
    expect(link.source).toBe(app('Counter', 'V1'));
    expect(labels(link.actions())).toEqual([USE_OWN_COPY]);
    expect(changed).toHaveBeenCalledWith('mark');
    expect(changed).not.toHaveBeenCalledWith('source');
  });

  it('a change to the row reaches every placement, each keeping its own state and last copy', async () => {
    const f = fakeDoor();
    const ref = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    const a = block({ src: app('Counter', 'V1'), app: ref, state: { n: 2 } });
    const b = block({ src: app('Counter', 'V1'), app: ref, state: { n: 1 } });
    const ca = vi.fn(); const cb = vi.fn();
    const la = createLibraryLink(f.dbs, a.ctx, ca); la.follow(a.config); await la.ready;
    const lb = createLibraryLink(f.dbs, b.ctx, cb); lb.follow(b.config); await lb.ready;
    expect([la.shared, lb.shared]).toEqual([true, true]);
    // Edit Source's Done on one placement.
    await la.write(app('Counter', 'V2')); await turn();
    expect((await listLibrary(f.dbs))[0]!.src).toBe(app('Counter', 'V2'));
    expect(lb.source).toBe(app('Counter', 'V2'));
    expect(cb).toHaveBeenCalledWith('source');
    expect(b.config).toMatchObject({ src: app('Counter', 'V2'), state: { n: 1 } });
    // From the table, not a block.
    await f.setSource(ref.database, ref.row, app('Counter', 'V3')); await turn();
    expect([la.source, lb.source]).toEqual([app('Counter', 'V3'), app('Counter', 'V3')]);
    expect([a.config.state, b.config.state]).toEqual([{ n: 2 }, { n: 1 }]);
    // A change to another row of the library is not read as this app's.
    const other = await saveToLibrary(f.dbs, app('Other', 'Z1'));
    ca.mockClear();
    await f.setSource(other.database, other.row, app('Other', 'Z2')); await turn();
    expect(ca).not.toHaveBeenCalled();
  });

  it('Use Library App… lists the saved apps by title; picked, the block runs that app, shared, with nothing kept from the old one', async () => {
    const f = fakeDoor();
    const ref = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    await saveToLibrary(f.dbs, app('Other', 'Z1'));
    const b = block({ src: app('Local', 'B0'), state: { n: 9 } });
    const changed = vi.fn();
    const link = createLibraryLink(f.dbs, b.ctx, changed); link.follow(b.config);
    // The menu is named after the button that opens it.
    const anchor = document.createElement('button'); anchor.textContent = USE_LIBRARY_APP; document.body.appendChild(anchor);
    press(link.actions(), USE_LIBRARY_APP, anchor); await turn(); await turn();
    const menu = document.querySelector('.context-menu')!;
    expect(menu.getAttribute('aria-label')).toBe('Use Library App');
    const items = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    expect(items.map((i) => i.textContent?.trim())).toEqual(['Counter', 'Other']);
    items[0]!.click(); await turn();
    expect(b.config).toEqual({ src: app('Counter', 'V1'), app: ref });
    expect(link.shared).toBe(true);
    expect(changed).toHaveBeenCalledWith('source');
  });

  it('Use Library App… with nothing saved says how to add one', async () => {
    const f = fakeDoor();
    const b = block({ src: app('Local', 'B0') });
    const link = createLibraryLink(f.dbs, b.ctx, vi.fn()); link.follow(b.config);
    document.body.replaceChildren();
    press(link.actions(), USE_LIBRARY_APP); await turn(); await turn();
    const items = [...document.querySelectorAll<HTMLElement>('.context-menu [role^="menuitem"]')];
    expect(items.map((i) => [i.textContent?.trim(), i.getAttribute('aria-disabled')])).toEqual([[`No saved apps yet. ${SAVE_TO_LIBRARY} adds one.`, 'true']]);
  });

  it('Use Own Copy keeps the source of that moment and stops following', async () => {
    const f = fakeDoor();
    const ref = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    const b = block({ src: app('Counter', 'V1'), app: ref, state: { n: 3 } });
    const link = createLibraryLink(f.dbs, b.ctx, vi.fn()); link.follow(b.config); await link.ready;
    await f.setSource(ref.database, ref.row, app('Counter', 'V4')); await turn();
    press(link.actions(), USE_OWN_COPY);
    expect(b.config).toEqual({ src: app('Counter', 'V4'), state: { n: 3 } });
    expect(link.shared).toBe(false);
    expect(link.source).toBeNull();
    await f.setSource(ref.database, ref.row, app('Counter', 'V5')); await turn();
    expect(b.config.src).toBe(app('Counter', 'V4'));
    expect(f.listeners).toHaveLength(0);
  });

  it('the row in the Trash: the block runs its last text as its own; on a locked page it runs it unshared, with nothing written', async () => {
    const f = fakeDoor();
    const ref = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    const open = block({ src: app('Counter', 'V1'), app: ref, state: { n: 2 } });
    const locked = block({ src: app('Counter', 'V0'), app: ref, state: { n: 1 } }, false);
    const lo = createLibraryLink(f.dbs, open.ctx, vi.fn()); lo.follow(open.config); await lo.ready;
    const ll = createLibraryLink(f.dbs, locked.ctx, vi.fn()); ll.follow(locked.config); await ll.ready;
    expect(labels(ll.actions())).toEqual([]);
    await f.setSource(ref.database, ref.row, app('Counter', 'V6')); await turn();
    f.trash(ref.database, ref.row); await turn();
    expect(open.config).toEqual({ src: app('Counter', 'V6'), state: { n: 2 } });
    expect([lo.shared, lo.source]).toEqual([false, null]);
    expect(labels(lo.actions())).toEqual([SAVE_TO_LIBRARY, USE_LIBRARY_APP]);
    // Locked: its stored text is old, but it runs the row's last text, unshared.
    expect([ll.shared, ll.source]).toEqual([false, app('Counter', 'V6')]);
    expect(locked.setConfig).not.toHaveBeenCalled();
  });

  it('the Source column renamed or deleted: the block keeps running the text it has and writes nothing; back, it follows again', async () => {
    const f = fakeDoor();
    const ref = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    const b = block({ src: app('Counter', 'V1'), app: ref });
    const changed = vi.fn();
    const link = createLibraryLink(f.dbs, b.ctx, changed); link.follow(b.config); await link.ready;
    changed.mockClear();
    const base = f.bases.get(ref.database)!;
    const named = (name: string) => { base.db = { ...base.db, columns: base.db.columns.map((c) => (c.type === 'text' ? { ...c, name } : c)) }; };
    named('Code');
    await f.setSource(ref.database, ref.row, app('Counter', 'V1')); await turn();
    expect([link.source, link.shared]).toEqual([app('Counter', 'V1'), true]);
    expect(b.setConfig).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(await listLibrary(f.dbs)).toEqual([]);
    named(SOURCE_COLUMN);
    await f.setSource(ref.database, ref.row, app('Counter', 'V2')); await turn();
    expect(link.source).toBe(app('Counter', 'V2'));
    expect(b.config.src).toBe(app('Counter', 'V2'));
  });

  it('the row deleted for good: the block runs the last copy it kept', async () => {
    const f = fakeDoor();
    const ref = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    const b = block({ src: app('Counter', 'V1'), app: ref });
    const link = createLibraryLink(f.dbs, b.ctx, vi.fn()); link.follow(b.config); await link.ready;
    await f.setSource(ref.database, ref.row, app('Counter', 'V2')); await turn();
    f.gone(ref.database, ref.row); await turn();
    expect(b.config).toEqual({ src: app('Counter', 'V2') });
    expect(link.shared).toBe(false);
  });

  it('a block opened on a library changed since keeps that text as its last copy, not as a step of undo', async () => {
    const f = fakeDoor();
    const ref = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    await f.setSource(ref.database, ref.row, app('Counter', 'V7'));
    const b = block({ src: app('Counter', 'V1'), app: ref });
    const link = createLibraryLink(f.dbs, b.ctx, vi.fn()); link.follow(b.config); await link.ready;
    expect(link.source).toBe(app('Counter', 'V7'));
    expect(b.setConfig).toHaveBeenCalledWith({ src: app('Counter', 'V7') }, { undoable: false });
  });

  it('disposed, it hears nothing more', async () => {
    const f = fakeDoor();
    const ref = await saveToLibrary(f.dbs, app('Counter', 'V1'));
    const b = block({ src: app('Counter', 'V1'), app: ref });
    const link = createLibraryLink(f.dbs, b.ctx, vi.fn()); link.follow(b.config); await link.ready;
    link.dispose();
    expect(f.listeners).toHaveLength(0);
  });
});
