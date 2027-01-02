// dashboardRenderTool.ts — the AI delivers content to a dashboard widget
//
// Every widget keeps its saved state in one place, and for most of them that
// is the user's own: a checklist, a note's page, a timer. So only a widget
// type that says it takes delivered content (`acceptsContent`) can be written
// to, and what it showed before is kept, to be put back.

import type { DashboardDataService } from './dashboardDataService.js';
import { DASHBOARD_LIMITS, type WidgetTypeRegistration } from './dashboardTypes.js';
import { everyWidget, findWidgets, listWidgetLines, widgetTitle, type WidgetLookupDeps } from './dashboardWidgetLookup.js';
import { stripRefreshBanner } from './widgets/customAiWidget.js';
import { isStillBuilding } from './widgets/liveWidget.js';

interface RenderDeps extends WidgetLookupDeps {
  readonly data: () => DashboardDataService | null;
  readonly typeOf: (typeId: string) => WidgetTypeRegistration<unknown> | undefined;
}

/** What content a type takes: what it declares, or Markdown for an AI widget the dashboard itself renders. */
export function contentTaken(type: WidgetTypeRegistration<unknown> | undefined): 'markdown' | 'html' | null {
  if (!type) return null;
  if (type.acceptsContent) return type.acceptsContent;
  return type.category === 'ai' && type.renderMode === 'markdown' ? 'markdown' : null;
}

const excerpt = (text: string): string => { const one = text.replace(/\s+/g, ' ').trim(); return one.length > 120 ? `${one.slice(0, 119)}…` : one; };

export function createDashboardRenderTool(deps: RenderDeps) {
  return {
    description:
      'Deliver finished content to a dashboard widget. Call this once you have gathered and formatted the result a widget asked for. Identify the target either by the instanceId the widget gave you, or by its title (the name shown on the widget) — supply at least one. '
      + 'Content replaces ALL the widget shows, so send the whole of it, not only what is new: Markdown for a normal widget, or a self-contained HTML fragment for a Live (HTML) widget — follow the format the widget’s request asked for. '
      + 'Only AI widgets take content; a task list, a note or a timer is the user\'s own and is refused. What the widget showed before is kept: `restorePrevious: true` puts it back.',
    parameters: {
      type: 'object',
      properties: {
        instanceId: { type: 'string', description: 'The widget instance id provided in the request. Deliver to exactly this id when you have it.' },
        title: { type: 'string', description: 'The widget’s title, used to find it when no instanceId is given (e.g. the user said "update my Morning News widget"). Must match exactly one widget.' },
        content: { type: 'string', description: 'The finished content to display in the widget, all of it.' },
        restorePrevious: { type: 'boolean', description: 'True, with no content, to put back what the widget showed before the last delivery.' },
      },
    },
    handler: async (args: Record<string, unknown>) => {
      const refuse = (content: string) => ({ isError: true, content: `Error: ${content}` });
      const data = deps.data();
      if (!data) return refuse('the dashboard is not ready.');
      const id = typeof args['instanceId'] === 'string' ? args['instanceId'].trim() : '';
      const title = typeof args['title'] === 'string' ? args['title'].trim() : '';
      const restore = args['restorePrevious'] === true || args['restorePrevious'] === 'true';
      const raw = args['content'];
      if (raw !== undefined && raw !== null && typeof raw !== 'string') return refuse('content must be one text, Markdown or HTML.');
      const content = raw ?? '';
      if (restore && content.trim()) return refuse('give either content or restorePrevious, not both.');
      if (!restore && !content.trim()) return refuse('content is empty. Nothing was delivered.');
      if (content.length > DASHBOARD_LIMITS.MAX_CACHED_OUTPUT_BYTES) return refuse(`content is ${content.length} characters, and a widget holds ${DASHBOARD_LIMITS.MAX_CACHED_OUTPUT_BYTES}. Nothing was delivered.`);
      if (!id && !title) return refuse('provide an instanceId or a title to identify the target widget.');

      const all = await everyWidget(data);
      const hits = findWidgets(all, deps, { id, title });
      if (hits.length === 0) return refuse(`no widget ${id ? `with instanceId "${id}"` : `titled "${title}"`}. The widgets:\n${listWidgetLines(all, deps)}`);
      if (hits.length > 1) return refuse(`${hits.length} widgets are titled "${title}". Give the instanceId of one:\n${listWidgetLines(hits, deps)}`);
      const { page, widget } = hits[0]!;
      const name = `"${widgetTitle(widget, deps)}" on ${page} (id ${widget.id})`;

      const type = deps.typeOf(widget.widgetTypeId);
      if (!type) return refuse(`${name} belongs to a tool that is off, so nothing can be shown in it. Nothing was changed.`);
      const takes = contentTaken(type);
      if (!takes) {
        const open = all.filter((w) => contentTaken(deps.typeOf(w.widget.widgetTypeId)));
        return refuse(`${name} is a ${type.displayName} widget: it holds the user's own things and takes no delivered content. Nothing was changed. `
          + (open.length > 0 ? `Widgets that take content:\n${listWidgetLines(open, deps)}` : 'No widget on the dashboard takes content; the user can add an AI widget.'));
      }

      if (restore) {
        if (!(await data.restorePreviousOutput(widget.id))) return refuse(`nothing earlier is kept for ${name}. Nothing was changed.`);
        const now = (await data.getWidget(widget.id))?.cachedOutput ?? '';
        return { isError: false, content: `Put back what ${name} showed before: "${excerpt(now)}". Calling this again brings the newer content back.` };
      }

      if (takes === 'html' && !/<[a-z!][^>]*>/i.test(content)) return refuse(`${name} shows HTML, and the content has no HTML in it. Send a self-contained HTML fragment. Nothing was changed.`);
      const shown = widget.cachedOutput ?? '';
      const before = isStillBuilding(shown) ? '' : stripRefreshBanner(shown);
      await data.deliverWidgetOutput(widget.id, content, before || null);
      const stored = (await data.getWidget(widget.id))?.cachedOutput;
      if (stored !== content) return refuse(`the content did not reach ${name}. Try once more.`);
      const was = before && before !== content ? ` It replaced all it showed before ("${excerpt(before)}", ${before.length} characters), which is kept: restorePrevious: true puts it back.` : '';
      return { isError: false, content: `Delivered ${content.length} characters to ${name}.${was}` };
    },
    describeCall: (args: Readonly<Record<string, unknown>>, result: { readonly content: string; readonly isError?: boolean }) => {
      const m = /^Delivered \d+ characters to "(.+?)" on (.+?) \(id ([^)]+)\)/.exec(result.content) ?? /^Put back what "(.+?)" on (.+?) \(id ([^)]+)\)/.exec(result.content);
      const what = m?.[1] ?? (typeof args['title'] === 'string' ? args['title'] : undefined);
      const base = { icon: 'layout-dashboard', noun: ['widget', 'widgets'] as const, failed: 'could not be updated', ...(what ? { what } : {}), ...(m ? { where: m[2] } : {}) };
      return result.isError || !m ? base : { ...base, made: `Updated ${m[1]} on ${m[2]}`, command: 'dashboard.open', commandArgs: [m[3]] };
    },
    requiresConfirmation: false,
  };
}
