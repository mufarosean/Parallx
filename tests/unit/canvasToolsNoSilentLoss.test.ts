// canvasToolsNoSilentLoss.test.ts — the canvas AI tools, called as a small
// model misuses them, over the real data services and the app's SQL: a call
// changes only what it names, what it cannot read is an error, and a read
// that stops early says so. (canvas_edit_page: canvasPageEditKeepsBlocks.)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CanvasDataService } from '../../src/built-in/canvas/canvasDataService';
import { DatabaseDataService } from '../../src/built-in/canvas/database/databaseDataService';
import { createDatabaseTools } from '../../src/built-in/canvas/ai/databaseTools';
import { createCreatePageTool, createFindPagesTool, createMovePageTool, createReadPageTool, createSetPagePropertyTool, createSetPageStyleTool } from '../../src/built-in/canvas/ai/pageTools';
import { dataServicePageWriter } from '../../src/built-in/canvas/ai/pageWriter';
import { createRelatePagesTool, relatePagesOver } from '../../src/built-in/canvas/ai/relatePagesTool';
import { _resetResourceRegistryForTest, pageResourceKey, resourceReadState, wasResourceSeen } from '../../src/services/toolResourceRegistry';
import type { IChatTool } from '../../src/services/chatTypes';
import { realSqlite } from './realSqlite';

let env: ReturnType<typeof realSqlite>;
let pages: CanvasDataService;
let dbs: DatabaseDataService;
let tools: Map<string, IChatTool>;
const call = (name: string, args: Record<string, unknown>) =>
  tools.get(name)!.handler(args, { isCancellationRequested: false } as never, { sessionId: 's1' } as never);

beforeEach(() => {
  _resetResourceRegistryForTest();
  env = realSqlite();
  (globalThis as any).window = { parallxElectron: { database: env.bridge } };
  pages = new CanvasDataService();
  dbs = new DatabaseDataService(pages);
  const db = env.toolDb as never;
  const writer = dataServicePageWriter(pages as never);
  tools = new Map([
    createFindPagesTool(db), createReadPageTool(db), createSetPagePropertyTool(db, dbs), createSetPageStyleTool(db, undefined, undefined, writer),
    createCreatePageTool(db, undefined, undefined, async (parentId, title) => (await pages.createChildPageWithBlock({ parentId, title })).id, undefined, undefined, writer),
    createMovePageTool(db, (pageId, newParentId, afterSiblingId) => pages.movePageWithBlocks({ pageId, newParentId, afterSiblingId })),
    createRelatePagesTool(relatePagesOver(() => pages.getPageSummaryTree(), (pageId, newParentId) => pages.movePageWithBlocks({ pageId, newParentId }))),
    ...createDatabaseTools(dbs),
  ].map((t) => [t.name, t]));
});
afterEach(() => { dbs.dispose(); pages.dispose(); delete (globalThis as any).window; });

const page = async (title: string, parentId: string | null = null): Promise<string> =>
  (parentId ? await pages.createChildPageWithBlock({ parentId, title }) : await pages.createPage(null, title)).id;
const parentOf = async (id: string) => (await pages.getPage(id))!.parentId ?? null;
const countPages = (): number => Number((env.db.prepare('SELECT COUNT(*) AS n FROM pages').get() as { n: number }).n);

describe('canvas_move_page', () => {
  it('leaving the destination out never takes a page out of its parent', async () => {
    const parent = await page('Parent');
    const a = await page('A', parent), b = await page('B', parent);
    const lone = await call('canvas_move_page', { pageId: a });
    expect(lone.isError).toBe(true);
    expect(await parentOf(a)).toBe(parent);
    const reorder = await call('canvas_move_page', { pageId: a, newParentId: '', afterSiblingId: b });
    expect(reorder.isError).toBeFalsy();
    expect(await parentOf(a)).toBe(parent);
    expect((await pages.getChildren(parent)).map((p) => p.title)).toEqual(['B', 'A']);
  });

  it('goes to the top level when told, and says where it was', async () => {
    const parent = await page('Parent');
    const a = await page('A', parent);
    const res = await call('canvas_move_page', { pageId: a, newParentId: 'top' });
    expect(await parentOf(a)).toBeNull();
    expect(res.content).toContain(`from "Parent" (${parent})`);
    expect((await call('canvas_move_page', { pageId: a, newParentId: 'top' })).content).toContain('Nothing was moved');
  });

  it('refuses a sibling that is not under the destination', async () => {
    const parent = await page('Parent'), other = await page('Other');
    const a = await page('A', parent), far = await page('Far', other);
    expect((await call('canvas_move_page', { pageId: a, afterSiblingId: far })).isError).toBe(true);
    expect((await call('canvas_move_page', { pageId: a, newParentId: 'top', afterSiblingId: far })).isError).toBe(true);
    expect(await parentOf(a)).toBe(parent);
  });
});

describe('canvas_create_database', () => {
  it('a column type it does not know makes nothing, and names the types', async () => {
    const before = countPages();
    const res = await call('canvas_create_database', { title: 'P', properties: [{ name: 'Cost', type: 'number' }, { name: 'Stage', type: 'multi_select' }] });
    expect(res.isError).toBe(true);
    expect(res.content).toMatch(/"multi_select" is not a column type.*tags/s);
    expect(countPages()).toBe(before);
  });

  it('reads columns sent as JSON text and options sent as objects, and says what is there', async () => {
    const res = await call('canvas_create_database', { title: 'P', properties: JSON.stringify([{ name: 'Name', type: 'title' }, { name: 'Stage', type: 'select', options: [{ name: 'A' }, 'B'] }, { name: 'S', type: 'status', options: ['Later', 'Now', 'Finished'] }]) });
    expect(res.content).toContain('columns: Title, Stage (select: A, B), S (status: Later, Now, Finished)');
    const id = /id: ([\w-]+)/.exec(res.content)![1]!;
    const status = (await dbs.listProperties(id)).find((p) => p.name === 'S')!;
    expect((status.config['options'] as { group: string }[]).map((o) => o.group)).toEqual(['todo', 'in_progress', 'complete']);
  });
});

describe('canvas_add_database_row', () => {
  const db = async () => { const d = await dbs.createDatabase({ title: 'Tasks' }); await dbs.addProperty(d.id, 'Tags', 'tags'); await dbs.addProperty(d.id, 'Due', 'date'); return d.id; };

  it('reads values sent as JSON text and finds an option whatever its case', async () => {
    const databaseId = await db();
    const res = await call('canvas_add_database_row', { databaseId, title: 'r', values: '{"status": "done", "Due": "2026-12-01"}' });
    expect(res.content).toContain('Status = Done, Due = 2026-12-01');
    const options = (await dbs.listProperties(databaseId)).find((p) => p.name === 'Status')!.config['options'] as { value: string }[];
    expect(options.map((o) => o.value)).toEqual(['To do', 'In progress', 'Done']);
  });

  it('one value it cannot place refuses the row', async () => {
    const databaseId = await db();
    for (const values of [{ Stauts: 'Done' }, { Due: 'next week' }, { Tags: 'work, home' }, 'Done']) {
      const res = await call('canvas_add_database_row', { databaseId, title: 'r', values });
      expect(res.isError, JSON.stringify(values)).toBe(true);
    }
    expect(await dbs.listRows(databaseId)).toEqual([]);
  });

  it('says when a row with the title is there already', async () => {
    const databaseId = await db();
    await call('canvas_add_database_row', { databaseId, title: 'r' });
    expect((await call('canvas_add_database_row', { databaseId, title: 'R' })).content).toContain('already has this title');
  });

  it('a link to a row of another database is found by title, and a stranger is refused', async () => {
    const people = await dbs.createDatabase({ title: 'People' });
    const ann = await dbs.addRow(people.id, 'Ann');
    const databaseId = await db();
    const link = await dbs.addProperty(databaseId, 'Who', 'relation', { databaseId: people.id });
    expect((await call('canvas_add_database_row', { databaseId, title: 'a', values: { Who: 'Bob' } })).isError).toBe(true);
    await call('canvas_add_database_row', { databaseId, title: 'a', values: { Who: ['ann'] } });
    expect((await dbs.listRows(databaseId))[0]!.values[link.id]).toEqual([ann.pageId]);
  });
});

describe('canvas_add_page_to_database', () => {
  it('names a page that is not there, and refuses a database as a row', async () => {
    const d = await dbs.createDatabase({ title: 'D' });
    expect((await call('canvas_add_page_to_database', { databaseId: d.id, pageId: 'nope' })).content).toContain('Page not found');
    expect((await call('canvas_add_page_to_database', { databaseId: d.id, pageId: d.id })).isError).toBe(true);
    expect(await dbs.listRows(d.id)).toEqual([]);
  });
});

describe('canvas_query_database', () => {
  it('a filter it cannot read is an error, never every row', async () => {
    const d = await dbs.createDatabase({ title: 'D' });
    await dbs.addProperty(d.id, 'Due', 'date');
    const row = await dbs.addRow(d.id, 'x');
    await dbs.addRow(d.id, 'y');
    const bad = [[{ property: 'Status', op: 'is', value: 'Done' }], [{ property: 'Stat', op: 'equals', value: 'Done' }], [{ property: 'Status', op: 'equals' }], [{ property: 'Due', op: 'less_than', value: 'soon' }], [{ property: 'Status', op: 'equals', val: 'x' }], 'Status = Done'];
    for (const filter of bad) expect((await call('canvas_query_database', { databaseId: d.id, filter })).isError, JSON.stringify(filter)).toBe(true);
    expect((await call('canvas_query_database', { databaseId: d.id, sort: { property: 'Nope' } })).isError).toBe(true);
    await dbs.setCellValue(d.id, row.pageId, (await dbs.listProperties(d.id))[0]!.id, 'Done');
    const one = await call('canvas_query_database', { databaseId: d.id, filter: { property: 'status', op: 'equals', value: 'done' } });
    expect(one.content).toContain('1 row(s) match, of 2');
    expect((await call('canvas_query_database', { databaseId: d.id, filter: [{ property: 'Status', op: 'equals', value: 'Later' }] })).content).toContain('is not an option of Status');
  });

  it('shows every row in turns, a file by its name, and a line break as one', async () => {
    const d = await dbs.createDatabase({ title: 'D' });
    const files = await dbs.addProperty(d.id, 'Files', 'files');
    const note = await dbs.addProperty(d.id, 'Note', 'text');
    for (let i = 0; i < 104; i++) await dbs.addRow(d.id, `row${i}`);
    await dbs.addRow(d.id, 'last', { [files.id]: ['a/b.pdf'], [note.id]: 'one\ntwo' });
    const first = await call('canvas_query_database', { databaseId: d.id });
    expect(first.content).toContain('105 row(s)');
    expect(first.content).toContain('rows 1 to 100 of 105. Read on with `offset`: 100');
    const rest = await call('canvas_query_database', { databaseId: d.id, offset: 100 });
    expect(rest.content).toMatch(/\| last \|.*\| b\.pdf \| one \/ two \|/);
  });
});

describe('canvas_set_page_property', () => {
  async function tagged() {
    const d = await dbs.createDatabase({ title: 'D' });
    const tags = await dbs.addProperty(d.id, 'Tags', 'tags');
    const row = await dbs.addRow(d.id, 'x', { [tags.id]: ['work', 'home'] });
    return { set: (more: Record<string, unknown>) => call('canvas_set_page_property', { pageId: row.pageId, propertyName: 'tags', ...more }), now: async () => (await dbs.getRowValues(d.id, row.pageId))[tags.id] };
  }

  it('one tag does not take the others off; naming them does', async () => {
    const { set, now } = await tagged();
    const res = await set({ value: ['urgent'] });
    expect(res.isError).toBe(true);
    expect(res.content).toContain('"work", "home"');
    expect(await now()).toEqual(['work', 'home']);
    await set({ value: ['work', 'home', 'urgent'] });
    expect((await set({ removeTags: ['Home'] })).content).toContain('It was ["work","home","urgent"]');
    expect(await now()).toEqual(['work', 'urgent']);
    expect((await set({ removeTags: ['gone'] })).isError).toBe(true);
  });

  it('an empty value changes nothing; clear empties', async () => {
    const { set, now } = await tagged();
    for (const value of ['', null, []]) expect((await set({ value })).isError).toBe(true);
    expect(await now()).toEqual(['work', 'home']);
    await set({ clear: true });
    expect(await now()).toEqual([]);
  });
});

describe('canvas_find_pages', () => {
  it('says how many there are and reads on', async () => {
    for (let i = 0; i < 60; i++) await page(`Note ${i}`);
    const first = await call('canvas_find_pages', {});
    expect(first.content).toContain('60 page(s) in workspace');
    expect(first.content).toContain('Shown: 1 to 50 of 60. Read on with `offset`: 50');
    expect((await call('canvas_find_pages', { query: 'note', offset: 50 })).content.match(/\(id:/g)).toHaveLength(10);
  });

  it('dates, tags and names of any case filter as they do in the database', async () => {
    const d = await dbs.createDatabase({ title: 'D' });
    const tags = await dbs.addProperty(d.id, 'Tags', 'tags'), due = await dbs.addProperty(d.id, 'Due', 'date');
    await dbs.addRow(d.id, 'Early', { [tags.id]: ['urgent', 'x'], [due.id]: '2026-01-05' });
    await dbs.addRow(d.id, 'Late', { [due.id]: '2026-12-05' });
    const find = async (filter: unknown) => (await call('canvas_find_pages', { filter })).content;
    for (const filter of [[{ prop: 'Due', op: 'less_than', value: '2026-06-01' }], [{ prop: 'tags', op: 'equals', value: 'urgent' }], { prop: 'due', op: 'equals', value: '2026-01-05' }]) {
      const said = await find(filter);
      expect(said).toContain('**Early**');
      expect(said).not.toContain('**Late**');
    }
    expect(await find([{ prop: 'Tags', op: 'is_empty' }])).toContain('**Late**');
    expect(await find([{ prop: 'Dew', op: 'equals', value: 'x' }])).toMatch(/No database has a property "Dew".*Due/);
    const sorted = (await call('canvas_find_pages', { sort: { by: 'Due' } })).content;
    expect(sorted.indexOf('**Early**')).toBeLessThan(sorted.indexOf('**Late**'));
  });
});

describe('canvas_read_page', () => {
  it('a name several pages share is a question, and none counts as read', async () => {
    const one = await page('Notes'), two = await page('Notes');
    await page('Notebook');
    const res = await call('canvas_read_page', { pageId: 'notes' });
    expect(res.isError).toBe(true);
    expect(res.content).toContain(one);
    expect(res.content).toContain(two);
    expect((await call('canvas_read_page', { pageId: 'Note' })).isError).toBe(true);
    expect(wasResourceSeen('s1', pageResourceKey(one))).toBe(false);
    expect((await call('canvas_read_page', { pageId: 'noteb' })).content).toContain('No page is titled "noteb"');
  });

  it('a database says it is one, and a read remembers what the page held', async () => {
    const d = await dbs.createDatabase({ title: 'Tasks' });
    expect((await call('canvas_read_page', { pageId: 'Tasks' })).content).toContain('This page is a DATABASE');
    const content = (await pages.getPage(d.id))!.content;
    expect(resourceReadState('s1', pageResourceKey(d.id), content)).toEqual({ whole: true, changed: false });
    expect(resourceReadState('s1', pageResourceKey(d.id), `${content} `)).toEqual({ whole: true, changed: true });
  });
});

describe('canvas_create_page', () => {
  it('`content` is markdown too, and the answer shows the page as stored', async () => {
    const res = await call('canvas_create_page', { title: 'X', content: '# H\n\n- a\n- b' });
    expect(res.content).toMatch(/The page now, 2 blocks:\n1\. heading "H"\n2\. bulletList, 2 lines "a \/ b"/);
  });

  it('the same call twice makes one page; the same title says so', async () => {
    const before = countPages();
    await call('canvas_create_page', { title: 'X', markdown: 'one' });
    expect((await call('canvas_create_page', { title: 'X', markdown: 'one' })).content).toContain('No second page was made');
    expect(countPages()).toBe(before + 1);
    expect((await call('canvas_create_page', { title: 'x', markdown: 'two' })).content).toContain('There was already a page titled "X"');
  });

  it('text beside a template, a card of another page, and a database as parent are refused', async () => {
    const d = await dbs.createDatabase({ title: 'D' });
    const before = countPages();
    const card = '<!-- parallx:block {"type":"pageBlock","attrs":{"pageId":"zz","title":"Kid"}} -->\nKid\n<!-- /parallx:block -->';
    for (const args of [{ templateId: 't', markdown: 'hi' }, { markdown: card }, { parentId: d.id, markdown: 'hi' }]) {
      expect((await call('canvas_create_page', { title: 'Y', ...args })).isError, JSON.stringify(args)).toBe(true);
    }
    expect(countPages()).toBe(before);
  });
});

describe('canvas_set_page_style', () => {
  it('"false" turns off, and a field or value it does not know changes nothing', async () => {
    const id = await page('P');
    await call('canvas_set_page_style', { pageId: id, style: { fullWidth: true } });
    expect((await call('canvas_set_page_style', { pageId: id, style: { smallText: true, colour: 'red' } })).isError).toBe(true);
    expect((await call('canvas_set_page_style', { pageId: id, style: { smallText: 'yes please' } })).isError).toBe(true);
    expect((await pages.getPage(id))!.smallText).toBe(false);
    const res = await call('canvas_set_page_style', { pageId: id, style: { fullWidth: 'false' } });
    expect(res.content).toContain('fullWidth: on is now off');
    expect((await pages.getPage(id))!.fullWidth).toBe(false);
  });
});

describe('canvas_relate_pages', () => {
  it('a title two pages share moves neither, and the old place of a moved page is told', async () => {
    const hub = await page('Hub'), old = await page('Old');
    const a = await page('A', old), t1 = await page('Twin'), t2 = await page('Twin');
    const res = await call('canvas_relate_pages', { hub: 'hub', related: ['A', 'Twin', 'Nope'] });
    expect(await parentOf(a)).toBe(hub);
    expect(await parentOf(t1)).toBeNull();
    expect(await parentOf(t2)).toBeNull();
    expect(res.content).toContain('"A" was under "Old"');
    expect(res.content).toContain('2 pages are titled "Twin"');
    expect(res.content).toContain('Could not find: Nope');
    expect((await call('canvas_relate_pages', { hub: 'hub', related: 'A' })).content).toContain('Already there: A');
  });

  it('a move that fails says why instead of "could not find"', async () => {
    const top = await page('Top');
    await page('Hub', top);
    const res = await call('canvas_relate_pages', { hub: 'Hub', related: ['Top'] });
    expect(res.isError).toBe(true);
    expect(res.content).toMatch(/"Top" was not moved: .*descendant/);
  });
});
