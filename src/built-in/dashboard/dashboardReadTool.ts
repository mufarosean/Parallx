// dashboardReadTool.ts — the AI reads what a dashboard widget shows.
//
// A widget's content is written by a background run (or by a refresh). When
// the owner then asks about it in chat, chat reads the same content here: it
// is the same companion, and it must not have to guess what the widget says.

import type { DashboardDataService } from './dashboardDataService.js';
import type { DashboardWidgetRow } from './dashboardTypes.js';

const CONTENT_MAX = 16_000;

interface ReadDeps {
  readonly data: () => DashboardDataService | null;
  /** A widget type's own name, for a widget with no title of its own. */
  readonly typeName: (typeId: string) => string | undefined;
}

export function createDashboardReadTool(deps: ReadDeps) {
  const titleOf = (w: DashboardWidgetRow): string => w.appearance.title?.trim() || deps.typeName(w.widgetTypeId) || 'Widget';
  const whenOf = (w: DashboardWidgetRow): string => (w.cachedAt ? `shown since ${new Date(w.cachedAt).toLocaleString()}` : 'nothing shown yet');
  return {
    description:
      'READ what the dashboard\'s widgets show. With no arguments it lists every widget: its page, title, id and when its content was last written. '
      + 'With `title` or `instanceId` it gives that widget\'s full content as it is on screen. '
      + 'Use it FIRST when the owner asks about something on a dashboard, a widget or a brief ("on the news brief, does it say…"), before searching files or the web.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'The widget\'s title, or part of it.' },
        instanceId: { type: 'string', description: 'The widget\'s id, from the list.' },
      },
    },
    handler: async (args: Record<string, unknown>) => {
      const data = deps.data();
      if (!data) return { isError: true, content: 'Error: the dashboard is not ready.' };
      const all: Array<{ page: string; widget: DashboardWidgetRow }> = [];
      for (const page of await data.listPages()) {
        for (const widget of await data.listWidgets(page.id)) all.push({ page: page.name, widget });
      }
      if (all.length === 0) return { isError: false, content: 'There are no widgets on any dashboard.' };
      const id = typeof args['instanceId'] === 'string' ? args['instanceId'].trim() : '';
      const title = typeof args['title'] === 'string' ? args['title'].trim().toLowerCase() : '';
      const list = (rows: typeof all): string => rows.map(({ page, widget }) => `- "${titleOf(widget)}" on ${page} (id ${widget.id}, ${whenOf(widget)})`).join('\n');
      if (!id && !title) return { isError: false, content: `${all.length} widget(s):\n${list(all)}` };
      const found = id
        ? all.filter(({ widget }) => widget.id === id)
        : all.filter(({ widget }) => titleOf(widget).toLowerCase() === title);
      const near = found.length ? found : (title ? all.filter(({ widget }) => titleOf(widget).toLowerCase().includes(title)) : []);
      if (near.length === 0) return { isError: true, content: `No widget matches. The widgets:\n${list(all)}` };
      if (near.length > 1) return { isError: true, content: `More than one widget matches; ask for one by its id:\n${list(near)}` };
      const { page, widget } = near[0];
      const content = widget.cachedOutput?.trim();
      if (!content) return { isError: false, content: `"${titleOf(widget)}" on ${page} shows nothing yet${widget.errorMessage ? ` (its last refresh failed: ${widget.errorMessage})` : ''}.` };
      const clipped = content.length > CONTENT_MAX ? `${content.slice(0, CONTENT_MAX)}\n… (the rest is left out)` : content;
      return { isError: false, content: `"${titleOf(widget)}" on ${page}, ${whenOf(widget)}:\n\n${clipped}` };
    },
    requiresConfirmation: false,
  };
}
