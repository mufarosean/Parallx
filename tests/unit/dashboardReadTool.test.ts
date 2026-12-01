// dashboardReadTool.test.ts — chat reads what a dashboard widget shows.

import { describe, expect, it } from 'vitest';
import { createDashboardReadTool } from '../../src/built-in/dashboard/dashboardReadTool';

const AT = new Date(2026, 11, 1, 5, 2, 0).getTime();
function tool(widgets: Array<Record<string, unknown>>, ready = true) {
  const data = {
    listPages: async () => [{ id: 'p1', name: 'Morning' }],
    listWidgets: async () => widgets,
  };
  return createDashboardReadTool({ data: () => (ready ? data as never : null), typeName: (id) => (id === 't.news' ? 'News Brief' : undefined) });
}
const news = { id: 'w-news', widgetTypeId: 't.news', appearance: { title: null }, cachedOutput: '## UTSA\nJeff Traylor\'s last game is the conference championship against North Texas.', cachedAt: AT, errorMessage: null };
const quote = { id: 'w-quote', widgetTypeId: 't.custom', appearance: { title: 'Quote Of The Day' }, cachedOutput: null, cachedAt: null, errorMessage: 'no model' };

describe('dashboard_read_widgets', () => {
  it('lists every widget with its page, title, id and when it was written', async () => {
    const out = await tool([news, quote]).handler({});
    expect(out.isError).toBe(false);
    expect(out.content).toContain('"News Brief" on Morning (id w-news');
    expect(out.content).toContain('"Quote Of The Day" on Morning (id w-quote, nothing shown yet)');
  });

  it('gives one widget\'s content by its title, part of it, or its id', async () => {
    for (const args of [{ title: 'news brief' }, { title: 'news' }, { instanceId: 'w-news' }]) {
      const out = await tool([news, quote]).handler(args);
      expect(out.isError).toBe(false);
      expect(out.content).toContain('last game is the conference championship against North Texas');
    }
  });

  it('says so when a widget shows nothing, when none matches, when two do, and when the dashboard is not ready', async () => {
    expect((await tool([news, quote]).handler({ title: 'quote of the day' })).content).toMatch(/shows nothing yet \(its last refresh failed: no model\)/);
    const none = await tool([news, quote]).handler({ title: 'weather' });
    expect([none.isError, none.content.includes('w-news')]).toEqual([true, true]);
    const two = await tool([news, { ...news, id: 'w-news-2' }]).handler({ title: 'news' });
    expect([two.isError, two.content.includes('w-news-2')]).toEqual([true, true]);
    expect((await tool([], false).handler({})).isError).toBe(true);
    expect((await tool([]).handler({})).content).toBe('There are no widgets on any dashboard.');
  });
});
