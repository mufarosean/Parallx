// A mini-app's database: the app's `data:` line, the choice a block keeps,
// and what `parallx.data` answers out of the one database chosen.
import { describe, expect, it, vi } from 'vitest';
import { parseMiniApp, parseMiniAppColumns } from '../../src/ui/answerFormApp';
import { DATABASE_GONE, NO_DATABASE, createMiniAppData, defaultMapping, readBinding, type DataBase, type DataRow, type MiniAppDatabases } from '../../src/built-in/chat/rendering/miniAppData';

function fakeDbs() {
  const db: DataBase & { trashed?: boolean } = { id: 'd1', title: 'Tasks', columns: [{ name: 'Name', type: 'title' }, { name: 'State', type: 'select' }, { name: 'Due', type: 'date' }, { name: 'Notes', type: 'text' }] };
  const rows: DataRow[] = [{ pageId: 'r1', title: 'Read Mack', values: { State: 'Doing', Due: '2027-01-04', Notes: 'ch. 2' } }];
  const listeners: (() => void)[] = [];
  const calls: unknown[][] = [];
  const dbs: MiniAppDatabases = {
    list: async () => [{ id: db.id, title: db.title }],
    get: async (id) => (id === db.id ? db : null),
    create: async () => db,
    listRows: async () => rows,
    getRow: async (_id, pageId) => rows.find((r) => r.pageId === pageId) ?? null,
    ensureColumns: async () => db.columns,
    addRow: async (id, row) => { calls.push(['add', id, row]); return { pageId: 'r2', title: row.title, values: { ...(row.values ?? {}) } }; },
    updateRow: async (id, pageId, patch) => { calls.push(['update', id, pageId, patch]); },
    removeRow: async (id, pageId) => { calls.push(['remove', id, pageId]); },
    onDidChange: (_id, listener) => { listeners.push(() => listener({})); return { dispose() { listeners.length = 0; } }; },
  };
  return { db, rows, dbs, calls, listeners };
}

describe('the data line of an app', () => {
  it('names the columns it expects, each with a type; text when left out or not known; a name once', () => {
    expect(parseMiniAppColumns('Status (select), Due (date), Points(number), Notes, Odd (wibble), status')).toEqual([
      { name: 'Status', type: 'select' }, { name: 'Due', type: 'date' }, { name: 'Points', type: 'number' }, { name: 'Notes', type: 'text' }, { name: 'Odd', type: 'text' },
    ]);
    const app = parseMiniApp('title: Tracker\ndata: Status (select), Due (date)\nheight: 400\n<p>x</p>');
    expect(app).toMatchObject({ title: 'Tracker', height: 400, html: '<p>x</p>', data: [{ name: 'Status', type: 'select' }, { name: 'Due', type: 'date' }] });
    expect(parseMiniApp('<p>x</p>')?.data).toBeUndefined();
  });
});

describe('the choice a block keeps', () => {
  it('is read from its config; none without a database', () => {
    expect(readBinding({ src: 'x' })).toBeNull();
    expect(readBinding({ database: 'd1', columns: { Status: 'State', Bad: 3 } })).toEqual({ database: 'd1', columns: { Status: 'State' } });
  });
  it('each declared column defaults to the column of the same name, any case, else not used', () => {
    expect(defaultMapping([{ name: 'due', type: 'date' }, { name: 'Status', type: 'select' }, { name: 'Name', type: 'text' }], fakeDbs().db.columns)).toEqual({ due: 'Due', Status: '', Name: '' });
  });
});

describe('parallx.data for one block', () => {
  const declared = [{ name: 'Status', type: 'select' }, { name: 'Due', type: 'date' }, { name: 'Points', type: 'number' }];
  const binding = { database: 'd1', columns: { Status: 'State', Due: 'Due', Points: '' } };

  it('rejects every call until a database is chosen, and when the chosen one is gone or in the Trash', async () => {
    const f = fakeDbs();
    await expect(createMiniAppData(f.dbs, () => null, declared).request('rows', [])).rejects.toThrow(NO_DATABASE);
    await expect(createMiniAppData(f.dbs, () => ({ database: 'nope', columns: {} }), declared).request('rows', [])).rejects.toThrow(DATABASE_GONE);
    f.db.trashed = true;
    await expect(createMiniAppData(f.dbs, () => binding, declared).request('add', [{ title: 'x' }])).rejects.toThrow(DATABASE_GONE);
    expect(f.calls).toEqual([]);
  });

  it('shows the rows under the app\'s own names; a column not used is absent', async () => {
    const f = fakeDbs();
    const data = createMiniAppData(f.dbs, () => binding, declared);
    expect(await data.request('columns', [])).toEqual([{ name: 'Status', type: 'select', used: true }, { name: 'Due', type: 'date', used: true }, { name: 'Points', type: 'number', used: false }]);
    expect(await data.request('rows', [])).toEqual([{ id: 'r1', title: 'Read Mack', values: { Status: 'Doing', Due: '2027-01-04' } }]);
  });

  it('writes go to the database\'s own columns; a name the app does not have, or one not used, is refused and nothing is written', async () => {
    const f = fakeDbs();
    const data = createMiniAppData(f.dbs, () => binding, declared);
    await data.request('update', ['r1', { values: { Status: 'Done' } }]);
    expect(await data.request('add', [{ title: 'New', values: { Due: '2027-02-01' } }])).toEqual({ id: 'r2', title: 'New', values: { Due: '2027-02-01' } });
    await data.request('remove', ['r1']);
    expect(f.calls).toEqual([['update', 'd1', 'r1', { values: { State: 'Done' } }], ['add', 'd1', { title: 'New', values: { Due: '2027-02-01' } }], ['remove', 'd1', 'r1']]);
    await expect(data.request('update', ['r1', { values: { Points: 3 } }])).rejects.toThrow(/not used with this database/);
    await expect(data.request('update', ['r1', { values: { Notes: 'x' } }])).rejects.toThrow(/not one of this app's columns/);
    await expect(data.request('remove', [])).rejects.toThrow(/id is missing/);
    expect(f.calls).toHaveLength(3);
  });

  it('a declared column called Name is refused with what to do: it is the row\'s title', async () => {
    const f = fakeDbs();
    const data = createMiniAppData(f.dbs, () => ({ database: 'd1', columns: { Name: '', Status: 'State' } }), [{ name: 'Name', type: 'text' }, { name: 'Status', type: 'select' }]);
    await expect(data.request('add', [{ values: { Name: 'X' } }])).rejects.toThrow(/row's own name: give it as title/);
    expect(f.calls).toHaveLength(0);
  });

  it('with no data line the app sees the database\'s own columns', async () => {
    const f = fakeDbs();
    const data = createMiniAppData(f.dbs, () => ({ database: 'd1', columns: {} }), null);
    expect(await data.request('columns', [])).toEqual([{ name: 'State', type: 'select' }, { name: 'Due', type: 'date' }, { name: 'Notes', type: 'text' }]);
    expect(await data.request('rows', [])).toEqual([{ id: 'r1', title: 'Read Mack', values: { State: 'Doing', Due: '2027-01-04', Notes: 'ch. 2' } }]);
  });

  it('hears changes to its database, and nothing when none is chosen', () => {
    const f = fakeDbs();
    const heard = vi.fn();
    const sub = createMiniAppData(f.dbs, () => binding, declared).onChange(heard);
    f.listeners[0]();
    expect(heard).toHaveBeenCalledOnce();
    sub.dispose();
    createMiniAppData(f.dbs, () => null, declared).onChange(heard).dispose();
    expect(f.listeners).toHaveLength(0);
  });
});

describe('parallx.data for an app that is given its database (a view of it)', () => {
  it('matches declared columns by name with nothing chosen, and shows only the rows it is given, in that order', async () => {
    const f = fakeDbs();
    f.rows.push({ pageId: 'r0', title: 'Earlier', values: { State: 'Done' } }, { pageId: 'r9', title: 'Filtered out', values: {} });
    const data = createMiniAppData(f.dbs, () => ({ database: 'd1', columns: {} }), [{ name: 'state', type: 'select' }, { name: 'Points', type: 'number' }], { byName: true, rowIds: async () => ['r0', 'gone', 'r1'] });
    expect(await data.request('columns', [])).toEqual([{ name: 'state', type: 'select', used: true }, { name: 'Points', type: 'number', used: false }]);
    expect(await data.request('rows', [])).toEqual([
      { id: 'r0', title: 'Earlier', values: { state: 'Done' } },
      { id: 'r1', title: 'Read Mack', values: { state: 'Doing' } },
    ]);
    await data.request('update', ['r1', { values: { state: 'Done' } }]);
    expect(f.calls).toEqual([['update', 'd1', 'r1', { values: { State: 'Done' } }]]);
  });
  it('on a row\'s page row() is that row, by the app\'s names; anywhere else it is null', async () => {
    const f = fakeDbs();
    const onRow = createMiniAppData(f.dbs, () => ({ database: 'd1', columns: {} }), [{ name: 'state', type: 'select' }], { byName: true, rowId: 'r1' });
    expect(await onRow.request('row', [])).toEqual({ id: 'r1', title: 'Read Mack', values: { state: 'Doing' } });
    expect((await onRow.request('rows', []) as unknown[]).length).toBeGreaterThan(0);
    const gone = createMiniAppData(f.dbs, () => ({ database: 'd1', columns: {} }), null, { byName: true, rowId: 'not-a-row' });
    expect(await gone.request('row', [])).toBeNull();
    const elsewhere = createMiniAppData(f.dbs, () => ({ database: 'd1', columns: {} }), null, { byName: true });
    expect(await elsewhere.request('row', [])).toBeNull();
  });
  it('with no data line sees the database\'s own columns', async () => {
    const f = fakeDbs();
    const data = createMiniAppData(f.dbs, () => ({ database: 'd1', columns: {} }), null, { byName: true, rowIds: async () => ['r1'] });
    expect(await data.request('rows', [])).toEqual([{ id: 'r1', title: 'Read Mack', values: { State: 'Doing', Due: '2027-01-04', Notes: 'ch. 2' } }]);
  });
});
