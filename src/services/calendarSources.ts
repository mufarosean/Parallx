// calendarSources.ts — the person's calendar, offered to any tool that plans days
//
// Two sides meet here, and neither names the other (CLAUDE.md, the first
// principle). A calendar tool registers a SOURCE while it runs: the busy time
// it holds (`listBusy`), its calendars (`listCalendars`), and a place for
// other tools' days (`putEntries`). A tool that has days of its own (a revision
// plan, a rota) reads the busy time as time off, and writes its days as
// ENTRIES under its own owner id; it registers an OPENER for them, so the
// calendar can offer "Open in <label>" on one of its entries. A tool with
// counts by day (reviews due, things to go over) registers a DAY-LOAD
// provider, and a calendar shows them as badges on its days.
//
// What an owner put is replace-all: each `putEntries(owner, entries)` is the
// owner's whole set, matched by `sourceId`, so the same day put twice is one
// entry. The registry keeps each owner's last set and hands it to a source
// that registers later (the calendar turned on after the tool). An owner's
// entries show only while its opener is registered: when the opener goes
// (the tool turned off), `onDidChange` fires, the registry forgets the set,
// and a source drops the entries from its views at once; when the tool comes
// back it registers and puts again, and nothing is doubled.
//
// Module-global registry (sources and openers survive activation order).
// Built-ins import it; extensions reach the same live object through the
// core command `calendar.getRegistry` (src/commands/calendarCommands.ts).

import { Emitter, type Event } from '../platform/events.js';
import { toDisposable, type IDisposable } from '../platform/lifecycle.js';

/** An event of the calendar over a stretch of time; `owner` is set on another tool's entry. */
export interface ICalendarBusy {
  readonly id: string;
  readonly title: string;
  /** ms epoch. An all-day event starts at the local midnight of its first day. */
  readonly startAt: number;
  readonly endAt: number;
  readonly allDay: boolean;
  readonly calendarId: string;
  readonly owner?: string;
}

/**
 * Which busy events a reader wants. A source filters by it before any limit of
 * its own, so what comes back is every event over the stretch that matches;
 * the registry holds each source's answer to it as well.
 */
export interface ICalendarBusyFilter {
  /** Only events of these calendars (an empty list matches none). */
  readonly calendarIds?: readonly string[];
  /** Only all-day events. */
  readonly allDayOnly?: boolean;
  /** Not the entries this owner put (a tool leaving out its own days). */
  readonly exceptOwner?: string;
}

/** Whether a busy event is one the filter wants. */
export function calendarBusyMatches(e: ICalendarBusy, filter?: ICalendarBusyFilter): boolean {
  if (!filter) return true;
  if (filter.calendarIds && !filter.calendarIds.includes(e.calendarId)) return false;
  if (filter.allDayOnly && !e.allDay) return false;
  if (filter.exceptOwner && e.owner === filter.exceptOwner) return false;
  return true;
}

/** A calendar a person keeps; `owner` is set on one a source keeps for a tool's entries. */
export interface ICalendarInfo {
  readonly id: string;
  readonly name: string;
  readonly color?: string;
  readonly owner?: string;
}

/** One of a tool's own days (or times), put in the calendar. `sourceId` is the tool's own key for it. */
export interface ICalendarEntry {
  readonly sourceId: string;
  readonly title: string;
  readonly startAt: number;
  readonly endAt: number;
  readonly allDay?: boolean;
  readonly description?: string;
}

/** How a tool opens one of its entries where it lives; resolves false when it could not. */
export interface ICalendarOpener {
  /** The tool's name, as "Open in <label>" says it. */
  readonly label: string;
  open(sourceId: string): Promise<boolean>;
}

/** A calendar tool, while it runs. */
export interface ICalendarSource {
  readonly id: string;
  readonly name: string;
  /** Every event overlapping [fromMs, toMs] that the filter wants: filtered first, never cut short. */
  listBusy(fromMs: number, toMs: number, filter?: ICalendarBusyFilter): Promise<readonly ICalendarBusy[]>;
  listCalendars(): Promise<readonly ICalendarInfo[]>;
  /** Replace every entry of `owner` with these (matched by sourceId); `label` names the owner. */
  putEntries(owner: string, label: string, entries: readonly ICalendarEntry[]): Promise<void>;
  /** Fires when any event or calendar may have changed. */
  onDidChange(listener: () => void): IDisposable;
}

/** A count a tool puts on one day of the calendar; `dayStartMs` is the local midnight of that day. */
export interface ICalendarDayLoad {
  readonly dayStartMs: number;
  readonly count: number;
  /** Short words for the badge's tooltip: what is counted, e.g. "reviews due". */
  readonly label: string;
}

/**
 * A tool's counts by day, for a calendar to show as badges on its days (never
 * as events). Read each time the calendar draws; `onDidChange` asks it to
 * draw again.
 */
export interface ICalendarDayLoadProvider {
  readonly id: string;
  /** The loads of [fromMs, toMs): only days with a count above 0. */
  getDayLoads(fromMs: number, toMs: number): Promise<readonly ICalendarDayLoad[]>;
  onDidChange?(listener: () => void): IDisposable;
}

/** The live object `calendar.getRegistry` returns. */
export interface ICalendarRegistry {
  registerSource(source: ICalendarSource): IDisposable;
  /** Whether any calendar is there to read or write. */
  hasSource(): boolean;
  /** Every source's events overlapping [fromMs, toMs], all of them, or those the filter wants. */
  listBusy(fromMs: number, toMs: number, filter?: ICalendarBusyFilter): Promise<ICalendarBusy[]>;
  listCalendars(): Promise<ICalendarInfo[]>;
  /** Replace-all: `entries` is the owner's whole set. Kept for a source that comes later. */
  putEntries(owner: string, entries: readonly ICalendarEntry[]): Promise<void>;
  /** While registered, the owner's entries show and offer "Open in <label>"; disposed, they go. */
  registerOpener(owner: string, opener: ICalendarOpener): IDisposable;
  getOpener(owner: string): ICalendarOpener | undefined;
  /** The owners with an opener now, sorted. */
  listOpeners(): string[];
  /** Fires when a source or an opener comes or goes, or a source's events change. */
  readonly onDidChange: Event<void>;
  /** A tool's counts by day, shown by whatever calendar runs; one to an id (the later takes its place). */
  registerDayLoadProvider(provider: ICalendarDayLoadProvider): IDisposable;
  listDayLoadProviders(): readonly ICalendarDayLoadProvider[];
  /** Fires when a day-load provider comes or goes, or says its counts changed. */
  readonly onDidChangeDayLoads: Event<void>;
}

const ownerOk = (owner: unknown): owner is string => typeof owner === 'string' && owner.trim().length > 0;

/** A registry of its own (the module keeps one, `calendarRegistry`; tests make theirs). */
export function createCalendarRegistry(): ICalendarRegistry {
  const sources = new Map<ICalendarSource, IDisposable>();
  const openers = new Map<string, ICalendarOpener>();
  const kept = new Map<string, readonly ICalendarEntry[]>();
  const changed = new Emitter<void>();
  const loads = new Map<string, { provider: ICalendarDayLoadProvider; sub: IDisposable | undefined }>();
  const loadsChanged = new Emitter<void>();
  const labelOf = (owner: string): string => openers.get(owner)?.label || owner;
  const put = async (source: ICalendarSource, owner: string, entries: readonly ICalendarEntry[]): Promise<void> => {
    try { await source.putEntries(owner, labelOf(owner), entries); } catch (err) {
      console.warn(`[calendarSources] "${source.id}" could not take the entries of "${owner}":`, err);
    }
  };
  async function gather<T>(read: (s: ICalendarSource) => Promise<readonly T[]>): Promise<T[]> {
    const lists = await Promise.all([...sources.keys()].map((s) => read(s).then((l) => [...(l || [])], (err) => {
      console.warn(`[calendarSources] "${s.id}" could not be read:`, err);
      return [] as T[];
    })));
    return lists.flat();
  }
  return {
    registerSource(source) {
      if (!source || typeof source.listBusy !== 'function' || typeof source.putEntries !== 'function') {
        throw new Error('[calendarSources] A source needs listBusy and putEntries.');
      }
      const sub = source.onDidChange(() => { if (sources.has(source)) changed.fire(); });
      sources.set(source, sub);
      for (const [owner, entries] of kept) void put(source, owner, entries);
      changed.fire();
      return toDisposable(() => {
        const s = sources.get(source);
        if (!s) return;
        sources.delete(source);
        s.dispose();
        changed.fire();
      });
    },
    hasSource: () => sources.size > 0,
    listBusy: async (fromMs, toMs, filter) => {
      const busy = await gather((s) => s.listBusy(fromMs, toMs, filter));
      return filter ? busy.filter((e) => e && calendarBusyMatches(e, filter)) : busy;
    },
    listCalendars: () => gather((s) => s.listCalendars()),
    async putEntries(owner, entries) {
      if (!ownerOk(owner)) throw new Error('[calendarSources] Entries need an owner.');
      const list = [...(entries || [])];
      kept.set(owner, list);
      await Promise.all([...sources.keys()].map((s) => put(s, owner, list)));
    },
    registerOpener(owner, opener) {
      if (!ownerOk(owner)) throw new Error('[calendarSources] An opener needs an owner.');
      if (!opener || typeof opener.open !== 'function') throw new Error(`[calendarSources] The opener of "${owner}" needs open().`);
      openers.set(owner, opener);
      changed.fire();
      return toDisposable(() => {
        if (openers.get(owner) !== opener) return;
        openers.delete(owner);
        kept.delete(owner);
        changed.fire();
      });
    },
    getOpener: (owner) => openers.get(owner),
    listOpeners: () => [...openers.keys()].sort(),
    onDidChange: changed.event,
    registerDayLoadProvider(provider) {
      if (!provider || !ownerOk(provider.id) || typeof provider.getDayLoads !== 'function') {
        throw new Error('[calendarSources] A day-load provider needs an id and getDayLoads.');
      }
      loads.get(provider.id)?.sub?.dispose();
      let sub: IDisposable | undefined;
      try { sub = provider.onDidChange?.(() => { if (loads.get(provider.id)?.provider === provider) loadsChanged.fire(); }); } catch { sub = undefined; }
      loads.set(provider.id, { provider, sub });
      loadsChanged.fire();
      return toDisposable(() => {
        const held = loads.get(provider.id);
        if (!held || held.provider !== provider) return;
        loads.delete(provider.id);
        held.sub?.dispose();
        loadsChanged.fire();
      });
    },
    listDayLoadProviders: () => [...loads.values()].map((l) => l.provider),
    onDidChangeDayLoads: loadsChanged.event,
  };
}

/** The one live registry: built-ins import it, extensions get it from `calendar.getRegistry`. */
export const calendarRegistry: ICalendarRegistry = createCalendarRegistry();
