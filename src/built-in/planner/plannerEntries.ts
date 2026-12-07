// plannerEntries.ts — other tools' days in Planner, put through the core's
// calendar seam (src/services/calendarSources.ts, plannerCalendarSource.ts).
//
// An entry is an event with source_provider `owner:<tool>` in a calendar
// kept for that tool (`cal-entries-<tool>`, local: no source_provider of its
// own). The sync's push takes only events with no source_provider or its own
// provider's, so an entry never goes upstream, and deleting one leaves no
// tombstone. An owner's entries show while `entryShown(owner)` says the tool
// runs; otherwise every read of events and calendars leaves them out, so a
// tool turned off takes its days from every view at once, and they are there
// again (not doubled: replaced by sourceId) when it puts them again.

import { PlannerDataService, generateId, rowToEvent } from './plannerDataService.js';
import { eventQueryCap, eventQueryKeeps } from './plannerEventQuery.js';
import type { EventQuery, PlannerCalendar, PlannerEvent } from './plannerTypes.js';

/** The source_provider of another tool's entry: `owner:<tool>`. Never a sync provider's id. */
export const ENTRY_PROVIDER_PREFIX = 'owner:';
/** The id of the calendar a tool's entries go in: `cal-entries-<tool>`. */
export const ENTRY_CALENDAR_PREFIX = 'cal-entries-';

const after = (value: string | null | undefined, prefix: string): string | null =>
  typeof value === 'string' && value.startsWith(prefix) && value.length > prefix.length ? value.slice(prefix.length) : null;

/** The tool an event's source_provider says put it, or null for Planner's own and synced events. */
export const entryOwnerOf = (sourceProvider: string | null | undefined): string | null => after(sourceProvider, ENTRY_PROVIDER_PREFIX);
/** The tool a calendar is kept for, or null. */
export const entryCalendarOwner = (calendarId: string | null | undefined): string | null => after(calendarId, ENTRY_CALENDAR_PREFIX);

/** One of another tool's days, as it is put (ICalendarEntry). */
export interface OwnerEntryInput {
  readonly sourceId: string;
  readonly title: string;
  readonly startAt: number;
  readonly endAt: number;
  readonly allDay?: boolean;
  readonly description?: string;
}

/** Planner's data with other tools' entries: kept, shown while their tool runs, replaced as a whole. */
export class PlannerDataWithEntries extends PlannerDataService {
  private _entryShown: ((owner: string) => boolean) | null = null;
  private _entryQueue: Promise<unknown> = Promise.resolve();

  /** Which owners' entries show (null: all of them). Fires a change so the views read again. */
  setEntryOwnerShown(shown: ((owner: string) => boolean) | null): void {
    this._entryShown = shown;
    this._onDidChange.fire({ kind: 'calendar-changed' });
  }

  private _hides(owner: string | null): boolean {
    return owner !== null && !!this._entryShown && !this._entryShown(owner);
  }

  /**
   * Every event of the window is read, then what this read keeps (not a
   * hidden owner's entry, and what its filter wants), then the cap: a left-out
   * event never takes the place of one that is kept.
   */
  override async listEvents(query: EventQuery): Promise<PlannerEvent[]> {
    const events = await super.listEvents({ from: query.from, to: query.to, all: true });
    const kept = events.filter((e) => !this._hides(entryOwnerOf(e.sourceProvider)) && eventQueryKeeps(e, query));
    return kept.slice(0, eventQueryCap(query));
  }

  override async listCalendars(): Promise<PlannerCalendar[]> {
    return (await super.listCalendars()).filter((c) => !this._hides(entryCalendarOwner(c.id)));
  }

  /** Another tool's entry leaves no tombstone: nothing of it is upstream, and the tool puts its days again. */
  protected override async _recordEventTombstone(ev: PlannerEvent): Promise<void> {
    if (entryOwnerOf(ev.sourceProvider) !== null) return;
    await super._recordEventTombstone(ev);
  }

  /**
   * Replace every entry of `owner` with `entries` (matched by sourceId): new
   * ones made, changed ones updated, the rest removed, in the owner's own
   * calendar named `label` (made when missing). One at a time; one change
   * fires when anything changed.
   */
  replaceOwnerEntries(owner: string, label: string, entries: readonly OwnerEntryInput[]): Promise<void> {
    const run = this._entryQueue.then(() => this._replace(owner, label, entries));
    this._entryQueue = run.catch(() => undefined);
    return run;
  }

  private async _replace(owner: string, label: string, entries: readonly OwnerEntryInput[]): Promise<void> {
    const db = this._db;
    const provider = `${ENTRY_PROVIDER_PREFIX}${owner}`;
    const calId = `${ENTRY_CALENDAR_PREFIX}${owner}`;
    const now = Date.now();
    let changed = false;
    const cal = await db.get(`SELECT name FROM planner_calendars WHERE id = ?`, [calId]);
    if (!cal.row) {
      const max = await db.get(`SELECT MAX(sort_order) AS m FROM planner_calendars`);
      const order = (max.row && typeof max.row.m === 'number') ? max.row.m + 1 : 100;
      const res = await db.run(
        `INSERT OR IGNORE INTO planner_calendars (id, name, color, visible, is_default, sort_order, created_at, updated_at) VALUES (?, ?, ?, 1, 0, ?, ?, ?)`,
        [calId, label || owner, '#8a7fd1', order, now, now],
      );
      if (res.error) throw new Error(`replaceOwnerEntries failed: ${res.error.message}`);
      changed = true;
    } else if (label && cal.row.name !== label) {
      await db.run(`UPDATE planner_calendars SET name = ?, updated_at = ? WHERE id = ?`, [label, now, calId]);
      changed = true;
    }
    const had = await db.all(`SELECT * FROM planner_events WHERE source_provider = ?`, [provider]);
    if (had.error) throw new Error(`replaceOwnerEntries failed: ${had.error.message}`);
    const bySource = new Map((had.rows ?? []).map((r) => [String(r.source_id ?? ''), rowToEvent(r)] as const));
    const wanted = new Set<string>();
    for (const e of entries) {
      const sourceId = String(e.sourceId ?? '');
      if (!sourceId || wanted.has(sourceId) || !Number.isFinite(e.startAt) || !Number.isFinite(e.endAt)) continue;
      wanted.add(sourceId);
      const row = { title: String(e.title ?? ''), description: e.description ?? null, startAt: e.startAt, endAt: Math.max(e.startAt, e.endAt), allDay: !!e.allDay };
      const was = bySource.get(sourceId);
      if (was) {
        if (was.title === row.title && (was.description ?? null) === row.description && was.startAt === row.startAt
          && was.endAt === row.endAt && was.allDay === row.allDay && was.calendarId === calId) continue;
        await db.run(
          `UPDATE planner_events SET title = ?, description = ?, start_at = ?, end_at = ?, all_day = ?, calendar_id = ?, updated_at = ? WHERE id = ?`,
          [row.title, row.description, row.startAt, row.endAt, row.allDay ? 1 : 0, calId, now, was.id],
        );
      } else {
        await db.run(
          `INSERT INTO planner_events (id, title, description, start_at, end_at, all_day, location, calendar_id, color, recurrence, source_provider, source_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, ?, ?, ?, ?)`,
          [generateId('event'), row.title, row.description, row.startAt, row.endAt, row.allDay ? 1 : 0, calId, provider, sourceId, now, now],
        );
      }
      changed = true;
    }
    for (const [sourceId, ev] of bySource) {
      if (wanted.has(sourceId)) continue;
      await db.run(`DELETE FROM planner_events WHERE id = ?`, [ev.id]);
      changed = true;
    }
    if (changed) this._onDidChange.fire({ kind: 'calendar-changed', calendarId: calId });
  }
}
