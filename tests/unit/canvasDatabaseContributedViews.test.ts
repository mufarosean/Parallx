// canvasDatabaseContributedViews.test.ts — a kind of database view a tool adds
// (api.canvas.registerDatabaseView), on a real SQLite database with the app's
// migrations: offered while the tool runs, kept and noted while it is off,
// and its drawing kept while the pane redraws.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CanvasDataService } from '../../src/built-in/canvas/canvasDataService';
import { DatabaseDataService } from '../../src/built-in/canvas/database/databaseDataService';
import { DatabaseEditorPane } from '../../src/built-in/canvas/database/databaseEditorPane';
import { CanvasDatabaseViewsBridge, getContributedDatabaseViews, type CanvasDatabaseViewContext } from '../../src/api/bridges/canvasDatabaseViewsBridge';
import { viewTypeChoices } from '../../src/built-in/canvas/database/viewTypes';
import { updateDatabaseMeta } from '../../src/built-in/canvas/database/databaseMeta';
import type { IDisposable } from '../../src/platform/lifecycle';
import { realSqlite } from './realSqlite';
import { installDatabaseCommandStub } from './databaseCommandStub';
// @ts-expect-error — jsdom ships no types here
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  (globalThis as any)[key] = key === 'window' ? dom.window : (dom.window as any)[key];
}
installDatabaseCommandStub();

let env: ReturnType<typeof realSqlite>;
let pages: CanvasDataService;
let dbs: DatabaseDataService;
let host: HTMLElement;
let pane: DatabaseEditorPane | null = null;
let tool: CanvasDatabaseViewsBridge | null = null;
let subs: IDisposable[] = [];

beforeEach(() => {
  env = realSqlite();
  (window as any).parallxElectron = { database: env.bridge };
  pages = new CanvasDataService();
  dbs = new DatabaseDataService(pages);
  host = document.createElement('div');
  document.body.appendChild(host);
});
afterEach(() => {
  pane?.dispose(); pane = null;
  tool?.dispose(); tool = null; subs = [];
  host.remove();
  dbs.dispose();
  pages.dispose();
  delete (window as any).parallxElectron;
});

const until = async (check: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const settle = () => new Promise((r) => setTimeout(r, 80));
const mount = (databaseId: string) => {
  pane = new DatabaseEditorPane(host, databaseId, { db: dbs, openPage: () => {}, renamePage: (id, t) => pages.updatePage(id, { title: t }).then(() => {}) });
};
const body = () => host.querySelector('.canvas-db-body') as HTMLElement;

/** A tool with one view type that writes the row ids it is given, and counts its draws. */
function tallyTool() {
  const seen = { renders: 0, updates: 0, disposed: 0, ctx: null as CanvasDatabaseViewContext | null };
  tool = new CanvasDatabaseViewsBridge('lab', 'View Lab', subs);
  tool.registerDatabaseView({
    typeId: 'lab.tally', label: 'Tally', icon: 'sigma',
    render(el, ctx) {
      seen.renders++; seen.ctx = ctx;
      const mark = document.createElement('div');
      mark.className = 'tally';
      el.appendChild(mark);
      const draw = () => void ctx.rowIds().then((ids) => { mark.textContent = `${ids.length} rows`; mark.dataset.ids = ids.join(','); });
      draw();
      return { update() { seen.updates++; draw(); }, dispose() { seen.disposed++; } };
    },
  });
  return seen;
}

describe('a database view a tool contributes', () => {
  it('is offered after the built-in types only while its tool runs, and its id must be the tool\'s own', () => {
    expect(viewTypeChoices().map((c) => c.type)).toEqual(['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'chart']);
    tallyTool();
    expect(viewTypeChoices().at(-1)).toEqual({ type: 'lab.tally', label: 'Tally', icon: 'sigma' });
    expect(() => tool!.registerDatabaseView({ typeId: 'other.view', label: 'X', icon: 'sigma', render() {} })).toThrow(/must start with "lab\."/);
    tool!.dispose();
    expect(getContributedDatabaseViews()).toEqual([]);
    expect(viewTypeChoices()).toHaveLength(7);
  });

  it('draws with the rows the view\'s filter and sort give, in order', async () => {
    const seen = tallyTool();
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const b = await dbs.addRow(d.id, 'Banana');
    const a = await dbs.addRow(d.id, 'Apple');
    const view = await dbs.addView(d.id, 'Tally', 'lab.tally');
    await dbs.updateView(d.id, view.id, { sort: [{ propertyId: '__title', dir: 'asc' }] });
    mount(d.id);
    await until(() => !!host.querySelector('.canvas-db-tab'));
    pane!['_activeViewId'] = view.id; pane!['_render']();
    await until(() => host.querySelector<HTMLElement>('.tally')?.dataset.ids === `${a.pageId},${b.pageId}`);
    expect(seen.ctx!.databaseId).toBe(d.id);
    expect(seen.ctx!.viewId).toBe(view.id);
    expect(seen.ctx!.editable).toBe(true);
  });

  it('keeps its drawing while rows change and while it keeps something, and keeps each type\'s settings apart', async () => {
    const seen = tallyTool();
    const d = await dbs.createDatabase({ title: 'Fruit' });
    await dbs.addRow(d.id, 'Apple');
    const view = await dbs.addView(d.id, 'Tally', 'lab.tally');
    mount(d.id);
    await until(() => !!host.querySelector('.canvas-db-tab'));
    pane!['_activeViewId'] = view.id; pane!['_render']();
    await until(() => host.querySelector('.tally')?.textContent === '1 rows');
    await settle(); // the tool's name is written to the view once
    const mark = host.querySelector('.tally')!;
    const tabs = host.querySelector('.canvas-db-tabs')!;
    const renders = seen.renders;

    await dbs.addRow(d.id, 'Pear');
    await until(() => mark.textContent === '2 rows');
    await seen.ctx!.setConfig({ note: 'kept' });
    await seen.ctx!.setConfig({ more: 1 });
    await settle();
    expect(seen.renders).toBe(renders);
    expect(mark.isConnected).toBe(true);
    // Only what the view keeps changed: the tabs were not built again.
    expect(host.querySelector('.canvas-db-tabs')).toBe(tabs);
    expect(seen.ctx!.config).toEqual({ note: 'kept', more: 1 });

    const stored = (await dbs.listViews(d.id)).find((v) => v.id === view.id)!;
    expect(stored.type).toBe('lab.tally');
    expect(stored.config.contributed).toEqual({ 'lab.tally': { from: 'View Lab', config: { note: 'kept', more: 1 } } });

    // To a table and back: what it kept is still there.
    await dbs.updateView(d.id, view.id, { type: 'table' });
    await until(() => !!host.querySelector('.canvas-db-cell__titletext'));
    expect(seen.disposed).toBe(1);
    await dbs.updateView(d.id, view.id, { type: 'lab.tally' });
    await until(() => !!host.querySelector('.tally'));
    expect(seen.ctx!.config).toEqual({ note: 'kept', more: 1 });
  });

  it('with its tool off stays a tab with a note naming the tool, never a table, and draws again when the tool is back', async () => {
    const seen = tallyTool();
    const d = await dbs.createDatabase({ title: 'Fruit' });
    await dbs.addRow(d.id, 'Apple');
    const view = await dbs.addView(d.id, 'Tally', 'lab.tally');
    mount(d.id);
    await until(() => !!host.querySelector('.canvas-db-tab'));
    pane!['_activeViewId'] = view.id; pane!['_render']();
    await until(() => host.querySelector('.tally')?.textContent === '1 rows');
    await seen.ctx!.setConfig({ note: 'kept' });
    await settle();
    const before = JSON.stringify((await dbs.listViews(d.id)).find((v) => v.id === view.id));

    tool!.dispose(); tool = null;
    await until(() => !!host.querySelector('.canvas-db-view-note'));
    expect(host.querySelector('.canvas-db-view-note')!.textContent).toContain('View Lab, which is turned off');
    expect(host.querySelector('.tally')).toBeNull();
    expect(host.querySelector('.canvas-db-cell__titletext')).toBeNull();
    expect([...host.querySelectorAll('.canvas-db-tab')].map((t) => t.textContent)).toContain('Tally');
    await settle();
    expect(JSON.stringify((await dbs.listViews(d.id)).find((v) => v.id === view.id))).toBe(before);

    const again = tallyTool();
    await until(() => host.querySelector('.tally')?.textContent === '1 rows');
    expect(again.ctx!.config).toEqual({ note: 'kept' });
    expect(body().querySelector('.canvas-db-view-note')).toBeNull();
  });

  it('on a locked database is not editable and cannot keep anything', async () => {
    const seen = tallyTool();
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const view = await dbs.addView(d.id, 'Tally', 'lab.tally');
    mount(d.id);
    await until(() => !!host.querySelector('.canvas-db-tab'));
    pane!['_activeViewId'] = view.id; pane!['_render']();
    await until(() => !!host.querySelector('.tally'));
    await settle();
    await updateDatabaseMeta(dbs, d.id, { isLocked: true });
    await until(() => seen.ctx!.editable === false);
    await expect(seen.ctx!.setConfig({ note: 'no' })).rejects.toThrow(/locked/);
    expect(seen.ctx!.config).toEqual({});
  });
});
