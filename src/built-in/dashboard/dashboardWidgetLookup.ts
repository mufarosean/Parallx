// dashboardWidgetLookup.ts — how the AI's dashboard tools find a widget the user names
//
// Every widget, on the dashboards and seated in the workbench. A widget with
// no title of its own goes by its type's name, as on screen.

import type { DashboardDataService } from './dashboardDataService.js';
import { WORKBENCH_PAGE_ID, type DashboardWidgetRow } from './dashboardTypes.js';

export interface WidgetLookupDeps {
  /** A widget type's own name, for a widget with no title of its own. */
  readonly typeName: (typeId: string) => string | undefined;
}

export interface PlacedWidget { readonly page: string; readonly widget: DashboardWidgetRow }

export const widgetTitle = (w: DashboardWidgetRow, deps: WidgetLookupDeps): string => w.appearance.title?.trim() || deps.typeName(w.widgetTypeId) || 'Widget';

export const shownSince = (w: DashboardWidgetRow): string => (w.cachedAt ? `shown since ${new Date(w.cachedAt).toLocaleString()}` : 'nothing shown yet');

export async function everyWidget(data: Pick<DashboardDataService, 'listPages' | 'listWidgets'>): Promise<PlacedWidget[]> {
  const out = new Map<string, PlacedWidget>();
  const pages = [...(await data.listPages()).map((p) => ({ id: p.id, name: p.name })), { id: WORKBENCH_PAGE_ID, name: 'the workbench' }];
  for (const page of pages) {
    for (const widget of await data.listWidgets(page.id)) if (!out.has(widget.id)) out.set(widget.id, { page: page.name, widget });
  }
  return [...out.values()];
}

export const listWidgetLines = (rows: readonly PlacedWidget[], deps: WidgetLookupDeps): string =>
  rows.map(({ page, widget }) => `- "${widgetTitle(widget, deps)}" on ${page} (id ${widget.id}, ${shownSince(widget)})`).join('\n');

/** By id when there is one, else by the whole title, whatever its case. `partly`: a part of the title will do when no whole one matches. */
export function findWidgets(all: readonly PlacedWidget[], deps: WidgetLookupDeps, by: { id: string; title: string }, partly = false): PlacedWidget[] {
  if (by.id) return all.filter(({ widget }) => widget.id === by.id);
  const wanted = by.title.toLowerCase();
  const whole = all.filter(({ widget }) => widgetTitle(widget, deps).toLowerCase() === wanted);
  return whole.length > 0 || !partly ? whole : all.filter(({ widget }) => widgetTitle(widget, deps).toLowerCase().includes(wanted));
}
