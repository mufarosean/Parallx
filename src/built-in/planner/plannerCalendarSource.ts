// plannerCalendarSource.ts — Planner as the core's calendar source
// (src/services/calendarSources.ts), registered while Planner runs.
//
// Any tool reads Planner's events as busy time (with their calendar) and
// puts its own days in it as entries. An entry is an event with
// source_provider `owner:<tool>` in a calendar kept for that tool: the sync's
// push takes only events with no source_provider (plannerSyncOrchestrator.ts,
// "localOnly") or its own provider's, so an entry never goes upstream. An
// owner's entries show while its opener is registered with the core; when it
// goes (the tool turned off) they leave every view at once, kept in the
// table for when the tool puts them again. Planner names no tool here: an
// owner is whoever put the entries.

import type { IDisposable } from '../../platform/lifecycle.js';
import { calendarRegistry, type ICalendarRegistry, type ICalendarSource } from '../../services/calendarSources.js';
import { ENTRY_PROVIDER_PREFIX, entryCalendarOwner, entryOwnerOf, type PlannerDataWithEntries } from './plannerEntries.js';
import type { PlannerEvent } from './plannerTypes.js';

/** The tool that put an event in Planner, or null for Planner's own and synced events. */
export function plannerEntryOwner(ev: Pick<PlannerEvent, 'sourceProvider'>): string | null {
  return entryOwnerOf(ev.sourceProvider);
}

/** The opener of an event's owner while that tool runs: what "Open in …" offers. */
export function plannerEntryOpener(ev: Pick<PlannerEvent, 'sourceProvider' | 'sourceId'>, registry: ICalendarRegistry = calendarRegistry): { label: string; open: () => Promise<boolean> } | null {
  const owner = entryOwnerOf(ev.sourceProvider);
  const opener = owner ? registry.getOpener(owner) : undefined;
  if (!opener || !ev.sourceId) return null;
  const sourceId = ev.sourceId;
  return { label: opener.label, open: () => opener.open(sourceId) };
}

/** Register Planner's data as a calendar source; the disposable takes it out and shows every entry again. */
export function registerPlannerCalendarSource(data: PlannerDataWithEntries, registry: ICalendarRegistry = calendarRegistry): IDisposable {
  const source: ICalendarSource = {
    id: 'parallx.planner',
    name: 'Planner',
    // Every event of the stretch the filter wants, filtered in the query and never capped.
    async listBusy(fromMs, toMs, filter) {
      const events = await data.listEvents({
        from: fromMs, to: toMs, all: true,
        ...(filter?.calendarIds ? { calendarIds: filter.calendarIds } : {}),
        ...(filter?.allDayOnly ? { allDayOnly: true } : {}),
        ...(filter?.exceptOwner ? { exceptProvider: `${ENTRY_PROVIDER_PREFIX}${filter.exceptOwner}` } : {}),
      });
      return events.map((e) => {
        const owner = entryOwnerOf(e.sourceProvider);
        return { id: e.id, title: e.title, startAt: e.startAt, endAt: e.endAt, allDay: e.allDay, calendarId: e.calendarId ?? '', ...(owner ? { owner } : {}) };
      });
    },
    async listCalendars() {
      return (await data.listCalendars()).map((c) => {
        const owner = entryCalendarOwner(c.id);
        return { id: c.id, name: c.name, color: c.color, ...(owner ? { owner } : {}) };
      });
    },
    putEntries: (owner, label, entries) => data.replaceOwnerEntries(owner, label, entries),
    onDidChange: (listener) => data.onDidChange((e) => { if (e.kind.startsWith('event') || e.kind === 'calendar-changed') listener(); }),
  };
  // The filter asks the registry each time; the views are told to read again only when the owners with an opener changed.
  const shown = (owner: string): boolean => !!registry.getOpener(owner);
  const ownersNow = (): string => registry.listOpeners().join('\n');
  let owners = ownersNow();
  data.setEntryOwnerShown(shown);
  const reg = registry.registerSource(source);
  const sub = registry.onDidChange(() => {
    const now = ownersNow();
    if (now === owners) return;
    owners = now;
    data.setEntryOwnerShown(shown);
  });
  return {
    dispose() {
      sub.dispose();
      reg.dispose();
      data.setEntryOwnerShown(null);
    },
  };
}
