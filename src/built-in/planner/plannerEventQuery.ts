// plannerEventQuery.ts — what a read of Planner's events keeps, and how many.
//
// A view reads at most 500 events of its window; a reader that must see all
// of it (the calendar seam's busy time) asks for `all`. A filter (calendars,
// all-day only, not one source_provider) is applied to every event of the
// window, occurrences included, BEFORE the cap, so the cap never leaves out
// an event the read wants in favour of one it drops.

import type { EventQuery, PlannerEvent } from './plannerTypes.js';

/** How many events a read returns at most: 500 (or its smaller limit), or every one with `all`. */
export function eventQueryCap(query: EventQuery): number {
  if (query.all) return Infinity;
  return query.limit && query.limit > 0 ? Math.min(500, Math.floor(query.limit)) : 500;
}

/** Whether an event is one the read's filter wants. An event with no calendar counts as calendar ''. */
export function eventQueryKeeps(ev: PlannerEvent, query: EventQuery): boolean {
  if (query.calendarIds && !query.calendarIds.includes(ev.calendarId ?? '')) return false;
  if (query.allDayOnly && !ev.allDay) return false;
  if (query.exceptProvider !== undefined && ev.sourceProvider === query.exceptProvider) return false;
  return true;
}
