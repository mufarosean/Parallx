// dashboardReadTool.ts — the AI reads what a dashboard widget shows.
//
// A widget's content is written by a background run (or by a refresh). When
// the owner then asks about it in chat, chat reads the same content here: it
// is the same companion, and it must not have to guess what the widget says.

import type { DashboardDataService } from './dashboardDataService.js';
import { everyWidget, findWidgets, listWidgetLines, shownSince, widgetTitle, type WidgetLookupDeps } from './dashboardWidgetLookup.js';

const CONTENT_MAX = 16_000;

interface ReadDeps extends WidgetLookupDeps {
  readonly data: () => DashboardDataService | null;
}

export function createDashboardReadTool(deps: ReadDeps) {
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
        offset: { type: 'number', description: 'Characters to skip, to read on in content that was too long for one answer.' },
      },
    },
    handler: async (args: Record<string, unknown>) => {
      const data = deps.data();
      if (!data) return { isError: true, content: 'Error: the dashboard is not ready.' };
      const all = await everyWidget(data);
      if (all.length === 0) return { isError: false, content: 'There are no widgets on any dashboard.' };
      const id = typeof args['instanceId'] === 'string' ? args['instanceId'].trim() : '';
      const title = typeof args['title'] === 'string' ? args['title'].trim() : '';
      if (!id && !title) return { isError: false, content: `${all.length} widget(s):\n${listWidgetLines(all, deps)}` };
      const near = findWidgets(all, deps, { id, title }, true);
      if (near.length === 0) return { isError: true, content: `No widget matches. The widgets:\n${listWidgetLines(all, deps)}` };
      if (near.length > 1) return { isError: true, content: `More than one widget matches; ask for one by its id:\n${listWidgetLines(near, deps)}` };
      const { page, widget } = near[0]!;
      const name = `"${widgetTitle(widget, deps)}" on ${page}`;
      const content = widget.cachedOutput?.trim();
      if (!content) return { isError: false, content: `${name} shows nothing yet${widget.errorMessage ? ` (its last refresh failed: ${widget.errorMessage})` : ''}.` };
      const from = Number(args['offset'] ?? 0);
      if (!Number.isInteger(from) || from < 0 || from >= content.length) return { isError: true, content: `\`offset\` must be a whole number from 0 to ${content.length - 1}: ${name} holds ${content.length} characters.` };
      const end = Math.min(content.length, from + CONTENT_MAX);
      const more = from > 0 || end < content.length ? `\n\n[Characters ${from + 1} to ${end} of ${content.length}.${end < content.length ? ` Read on with offset: ${end}.` : ''}]` : '';
      return { isError: false, content: `${name}, ${shownSince(widget)}:\n\n${content.slice(from, end)}${more}` };
    },
    requiresConfirmation: false,
  };
}
