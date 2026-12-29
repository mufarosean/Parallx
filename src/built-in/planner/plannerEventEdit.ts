// plannerEventEdit.ts — an AI's change to an event that exists
//
// A repeating event is read as one row per day, each with its own id
// (`series::day`). A change to such an id is a change to that day, unless the
// call says the whole series is meant. Moving the start keeps the length.

import { appDateParts, appTime, formatLocalDateTime } from '../../services/localTime.js';
import { applyOverrideToInstance, instanceOriginalStart, type PlannerDataService } from './plannerDataService.js';
import { describeRRule, expandRecurrence } from './plannerRecurrence.js';
import { PlannerArgError } from './plannerToolArgs.js';
import type { PlannerEvent, UpdateEventInput } from './plannerTypes.js';

export interface EventEditAsk {
  readonly id: string;
  readonly wholeSeries: boolean;
  readonly patch: UpdateEventInput;
}

export interface EventEditDone {
  readonly before: PlannerEvent;
  readonly after: PlannerEvent;
  /** What the change was made to, in words. */
  readonly scope: string;
}

/** An event as it stands: the row, or the one day of a series an id names. Null when there is none. */
export async function eventAsRead(data: PlannerDataService, id: string): Promise<{ base: PlannerEvent; slot: number | null; now: PlannerEvent } | null> {
  const base = await data.getEvent(id);
  if (!base) return null;
  const slot = instanceOriginalStart(id);
  if (!base.recurrence) return id === base.id ? { base, slot: null, now: base } : null;
  if (slot === null) return id === base.id ? { base, slot: null, now: base } : null;
  const length = Math.max(0, base.endAt - base.startAt);
  if (!expandRecurrence(base.startAt, length, base.recurrence, slot, slot).some((o) => o.startAt === slot)) return null;
  const own = (await data.listOverrides(base.id)).find((o) => o.originalStartAt === slot);
  if (own?.cancelled) return null;
  const now = own ? applyOverrideToInstance(base, slot, own) : { ...base, id, startAt: slot, endAt: slot + length, seriesId: base.id };
  return { base, slot, now };
}

const at = (ms: number): string => formatLocalDateTime(ms, { bare: true });

/**
 * The end that keeps an event's length when its start moves. Something that
 * lasts a day or more, or runs from midnight, keeps its calendar days and its
 * closing time: a day on which the clock changes is not 24 hours long.
 */
export function endKeepingLength(was: { readonly startAt: number; readonly endAt: number }, startAt: number): number {
  const start = appDateParts(was.startAt), end = appDateParts(was.endAt), from = appDateParts(startAt);
  const days = Math.round((Date.UTC(end.year, end.month, end.day) - Date.UTC(start.year, start.month, start.day)) / 86_400_000);
  const wholeDay = start.hour === 0 && start.minute === 0 && end.hour === 23 && end.minute === 59;
  if ((days < 1 && !wholeDay) || from.hour !== start.hour || from.minute !== start.minute) return startAt + Math.max(0, was.endAt - was.startAt);
  return appTime(from.year, from.month, from.day + days, end.hour, end.minute, end.second, end.millisecond);
}

export async function editEvent(data: PlannerDataService, ask: EventEditAsk): Promise<EventEditDone> {
  const found = await eventAsRead(data, ask.id);
  if (!found) throw new PlannerArgError(`Event not found: ${ask.id}. Read the events again with planner.read what="events" and use an id from there.`);
  const { base, slot, now } = found;
  const repeats = !!base.recurrence;
  const patch: { -readonly [K in keyof UpdateEventInput]: UpdateEventInput[K] } = { ...ask.patch };

  if (repeats && slot === null && !ask.wholeSeries) {
    throw new PlannerArgError(`"${base.title}" repeats (${describeRRule(base.recurrence)}) and this id is the whole series. To change one day, use that day's own id from planner.read what="events". To change every one, call again with wholeSeries: true.`);
  }
  // A new start keeps the length; the two together are taken as given.
  if (patch.startAt !== undefined && patch.endAt === undefined) patch.endAt = endKeepingLength(now, patch.startAt);
  const start = patch.startAt ?? now.startAt;
  const end = patch.endAt ?? now.endAt;
  if (end < start) throw new PlannerArgError(`The end (${at(end)}) is before the start (${at(start)}). The event is now ${at(now.startAt)} to ${at(now.endAt)}.`);

  const movesTime = start !== now.startAt || end !== now.endAt;
  if (!repeats) {
    const after = await data.updateEvent(base.id, patch);
    if (!after) throw new PlannerArgError(`Event not found: ${ask.id}.`);
    return { before: now, after, scope: 'this event' };
  }

  if (!ask.wholeSeries) {
    if (patch.calendarId !== undefined && patch.calendarId !== base.calendarId) throw new PlannerArgError('One day of a repeating event cannot be in another calendar than the rest. Leave the calendar out, or move every one with wholeSeries: true.');
    // An emptied text is '' on one day: null there means "as the series".
    await data.applySeriesEdit(ask.id, {
      ...patch, calendarId: undefined,
      ...(patch.description === null ? { description: '' } : {}), ...(patch.location === null ? { location: '' } : {}),
    }, 'this');
    const after = (await eventAsRead(data, ask.id))?.now ?? now;
    return { before: now, after, scope: `only the one on ${at(now.startAt)}; the others of this repeating event are as they were` };
  }

  if (movesTime) {
    if (slot === null) throw new PlannerArgError('To move every one of a repeating event, use the id of ONE day from planner.read what="events" with the new time for that day, and wholeSeries: true: the others move by as much.');
    // The day keeps its place in the rule; a shift to another day would leave the rule's weekdays behind.
    const from = appDateParts(slot), to = appDateParts(start);
    if (from.year !== to.year || from.month !== to.month || from.day !== to.day) throw new PlannerArgError(`Moving the whole series to another day is not something this tool can do: ${at(slot)} would become ${at(start)}. It can change the time of day of every one, or move single days. Tell the user the day of a series is changed in Planner.`);
    const own = await data.listOverrides(base.id);
    if (own.length > 0) throw new PlannerArgError(`${own.length} day(s) of this repeating event have been changed or removed on their own, and moving the whole series would lose that. Nothing was changed. Move the days one at a time, or tell the user to move the series in Planner.`);
  }
  if (slot !== null && movesTime) await data.applySeriesEdit(ask.id, patch, 'all');
  else await data.updateEvent(base.id, { ...patch, startAt: undefined, endAt: undefined });
  const after = await data.getEvent(base.id);
  if (!after) throw new PlannerArgError(`Event not found: ${ask.id}.`);
  return { before: base, after, scope: `every one of this repeating event (${describeRRule(after.recurrence)})` };
}
