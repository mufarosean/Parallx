// dashboardRenderTool.test.ts — the AI delivers content only to a widget that
// takes it, and what the widget showed before can be put back. Over the real
// service and its SQL.
import { beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DashboardDataService } from '../../src/built-in/dashboard/dashboardDataService';
import { createDashboardReadTool } from '../../src/built-in/dashboard/dashboardReadTool';
import { contentTaken, createDashboardRenderTool } from '../../src/built-in/dashboard/dashboardRenderTool';
import { CUSTOM_AI_WIDGET } from '../../src/built-in/dashboard/widgets/customAiWidget';
import { LIVE_WIDGET } from '../../src/built-in/dashboard/widgets/liveWidget';
import { NOTES_WIDGET } from '../../src/built-in/dashboard/widgets/notesWidget';
import { SAVED_QUERY_WIDGET } from '../../src/built-in/dashboard/widgets/savedQueryWidget';
import { TASKS_WIDGET } from '../../src/built-in/dashboard/widgets/tasksWidget';

const TYPES = [CUSTOM_AI_WIDGET, LIVE_WIDGET, NOTES_WIDGET, SAVED_QUERY_WIDGET, TASKS_WIDGET] as any[];
let data: DashboardDataService;
let pageId: string;
let render: (args: Record<string, unknown>) => Promise<{ isError: boolean; content: string }>;
let read: typeof render;

beforeEach(async () => {
  const db = new DatabaseSync(':memory:');
  const dir = join(__dirname, '../../src/built-in/dashboard/migrations');
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(join(dir, f), 'utf8'));
  const p = (x?: unknown[]) => (x ?? []) as never[];
  const bridge = {
    get: async (sql: string, x?: unknown[]) => ({ error: null, row: db.prepare(sql).get(...p(x)) ?? null }),
    all: async (sql: string, x?: unknown[]) => ({ error: null, rows: db.prepare(sql).all(...p(x)) }),
    run: async (sql: string, x?: unknown[]) => ({ error: null, changes: Number(db.prepare(sql).run(...p(x)).changes) }),
  };
  (globalThis as any).window = { parallxElectron: { database: bridge } };
  data = new DashboardDataService();
  pageId = (await data.createPage('Home')).id;
  const typeOf = (id: string) => TYPES.find((t) => t.typeId === id);
  const deps = { data: () => data, typeName: (id: string) => typeOf(id)?.displayName, typeOf };
  render = createDashboardRenderTool(deps).handler;
  read = createDashboardReadTool(deps).handler;
});

const widget = async (type: { typeId: string }, title: string | null, output?: string): Promise<string> => {
  const w = await data.createWidget({ pageId, widgetTypeId: type.typeId, placement: { row: 0, col: 0, rowSpan: 1, colSpan: 4 }, config: {}, refreshPolicy: { kind: 'manual' }, appearance: { background: 'default', backgroundColor: null, border: 'default', borderColor: null, title, titleHidden: false } });
  if (output !== undefined) await data.setWidgetCachedOutput(w.id, output);
  return w.id;
};
const shows = async (id: string) => (await data.getWidget(id))!.cachedOutput;

describe('dashboard_render_widget', () => {
  it('a loading message is not kept as what the widget showed before', async () => {
    const news = await widget(CUSTOM_AI_WIDGET, 'News', '_Working on it… the result will appear here when ready._');
    const res = await render({ instanceId: news, content: 'Rain today' });
    expect(res.content).not.toContain('It replaced');
    expect((await render({ instanceId: news, restorePrevious: true })).isError).toBe(true);
    expect(await shows(news)).toBe('Rain today');
  });

  it('a task list and a note are the user\'s own: refused, and left as they were', async () => {
    const list = '[{"id":"1","text":"call mum","done":false}]';
    const tasks = await widget(TASKS_WIDGET, 'Tasks', list);
    const note = await widget(NOTES_WIDGET, null, '{"pageId":"p"}');
    const news = await widget(CUSTOM_AI_WIDGET, 'News');
    const res = await render({ title: 'tasks', content: '- buy milk' });
    expect(res.isError).toBe(true);
    expect(res.content).toContain(news);
    expect((await render({ instanceId: note, content: 'x' })).isError).toBe(true);
    expect([await shows(tasks), await shows(note)]).toEqual([list, '{"pageId":"p"}']);
  });

  it('delivers to an AI widget, says what went, and puts it back when asked', async () => {
    const id = await widget(CUSTOM_AI_WIDGET, 'News', '_Refreshing…_\n\nOld news');
    const res = await render({ title: 'News', content: 'New news' });
    expect(res.isError).toBe(false);
    expect(res.content).toContain('"Old news", 8 characters');
    expect(await shows(id)).toBe('New news');
    await render({ instanceId: id, content: 'New news' }); // the same again does not lose the older one
    expect((await render({ instanceId: id, restorePrevious: true })).content).toContain('Old news');
    expect(await shows(id)).toBe('Old news');
    await render({ instanceId: id, restorePrevious: true });
    expect(await shows(id)).toBe('New news');
    const fresh = await widget(CUSTOM_AI_WIDGET, 'Empty');
    expect((await render({ instanceId: fresh, restorePrevious: true })).isError).toBe(true);
  });

  it('an id that is not there is not swapped for the title, and two of a title are a question', async () => {
    const a = await widget(CUSTOM_AI_WIDGET, 'News', 'a'), b = await widget(CUSTOM_AI_WIDGET, 'news', 'b');
    expect((await render({ instanceId: 'gone', title: 'News', content: 'x' })).isError).toBe(true);
    const two = await render({ title: 'News', content: 'x' });
    expect([two.content.includes(a), two.content.includes(b)]).toEqual([true, true]);
    expect([await shows(a), await shows(b)]).toEqual(['a', 'b']);
  });

  it('a widget with no title goes by its type\'s name; a live one takes only HTML; too long or nothing is refused', async () => {
    const live = await widget(LIVE_WIDGET, null, '<p>old</p>');
    expect((await render({ title: 'Live widget', content: '## Markdown' })).isError).toBe(true);
    expect((await render({ title: 'live widget', content: '<p>new</p>' })).isError).toBe(false);
    expect((await render({ instanceId: live, content: 'x'.repeat(300_000) })).isError).toBe(true);
    expect((await render({ instanceId: live, content: ' ' })).isError).toBe(true);
    expect(await shows(live)).toBe('<p>new</p>');
  });

  it('who takes content: what a type declares, or an AI widget the dashboard renders', () => {
    expect(TYPES.map(contentTaken)).toEqual(['markdown', 'html', null, 'markdown', null]);
    expect(contentTaken({ category: 'ai', renderMode: 'markdown' } as any)).toBe('markdown');
    expect(contentTaken({ category: 'query', renderMode: 'markdown' } as any)).toBeNull();
    expect(contentTaken(undefined)).toBeNull();
  });
});

describe('dashboard_read_widgets', () => {
  it('a long widget reads in parts, each saying where it stands', async () => {
    const id = await widget(CUSTOM_AI_WIDGET, 'Long', `${'a'.repeat(16_000)}THE END`);
    const first = await read({ instanceId: id });
    expect(first.content).toContain('[Characters 1 to 16000 of 16007. Read on with offset: 16000.]');
    expect((await read({ instanceId: id, offset: 16_000 })).content).toContain('THE END');
  });
});
