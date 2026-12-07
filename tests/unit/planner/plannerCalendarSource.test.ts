// plannerCalendarSource.test.ts — Planner as the core's calendar source
// (src/services/calendarSources.ts), over SQLite with every Planner migration.
//
// Another tool's days are put through the core registry: they land in a
// calendar of their own, carry a sourceProvider (so the sync's push, which
// takes only events with none, never sends them upstream), are replaced by
// sourceId (never doubled), leave Planner's views the moment the tool's opener
// goes and come back when it returns. Planner's own events are read back as
// busy time with their calendar; the tool's entries carry their owner.

import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PlannerDataWithEntries } from '../../../src/built-in/planner/plannerEntries.js';
import { registerPlannerCalendarSource, plannerEntryOwner } from '../../../src/built-in/planner/plannerCalendarSource.js';
import { createCalendarRegistry } from '../../../src/services/calendarSources.js';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

const MIGRATIONS = join(__dirname, '../../../src/built-in/planner/migrations');

function harness() {
  const sql = new DatabaseSync(':memory:');
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) sql.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  const wrap = (fn: () => object) => { try { return { error: null, ...fn() }; } catch (e: any) { return { error: { code: 'E', message: e.message } }; } };
  const data = new PlannerDataWithEntries();
  data.attachDatabase({
    get: async (q: string, p: unknown[] = []) => wrap(() => ({ row: sql.prepare(q).get(...(p as any[])) ?? null })),
    all: async (q: string, p: unknown[] = []) => wrap(() => ({ rows: sql.prepare(q).all(...(p as any[])) })),
    run: async (q: string, p: unknown[] = []) => wrap(() => ({ changes: Number(sql.prepare(q).run(...(p as any[])).changes) })),
  });
  const registry = createCalendarRegistry();
  const reg = registerPlannerCalendarSource(data, registry);
  return { sql, data, registry, reg };
}

const DAY = 86400000;
const at = (d: number, h = 0) => new Date(2027, 0, d, h).getTime();
const day = (d: number, title = `Study day ${d}`) => ({ sourceId: `2027-01-${String(d).padStart(2, '0')}`, title, startAt: at(d), endAt: at(d, 23) + 59 * 60000, allDay: true });
const opener = { label: 'Tool X', open: async () => true };

describe('Planner as a calendar source', () => {
  it('reads its own events back as busy time, with their calendar and no owner', async () => {
    const { data, registry } = harness();
    const leave = await data.createCalendar({ name: 'Leave' });
    await data.createEvent({ title: 'Trip', startAt: at(5), endAt: at(5, 23), allDay: true, calendarId: leave.id });
    const busy = await registry.listBusy(at(1), at(10));
    expect(busy).toEqual([expect.objectContaining({ title: 'Trip', allDay: true, calendarId: leave.id })]);
    expect(busy[0].owner).toBeUndefined();
    expect((await registry.listCalendars()).map((c) => c.name)).toContain('Leave');
  });

  it('puts a tool\'s entries in a calendar of the tool\'s, each with a sourceProvider, replaced by sourceId and never doubled', async () => {
    const { data, registry } = harness();
    registry.registerOpener('tool.x', opener);
    await registry.putEntries('tool.x', [day(4), day(5)]);
    await registry.putEntries('tool.x', [day(5, 'Study day five'), day(6)]);
    const evs = await data.listEvents({ from: at(1), to: at(10) });
    expect(evs.map((e) => e.title)).toEqual(['Study day five', 'Study day 6']);
    expect(evs.every((e) => !!e.sourceProvider && e.sourceProvider !== 'google')).toBe(true);
    expect(evs.every((e) => plannerEntryOwner(e) === 'tool.x')).toBe(true);
    const cal = (await data.listCalendars()).find((c) => c.id === evs[0].calendarId);
    expect(cal?.name).toBe('Tool X');
    expect(cal?.sourceProvider).toBeNull();
    const busy = await registry.listBusy(at(1), at(10));
    expect(busy.every((b) => b.owner === 'tool.x')).toBe(true);
    expect((await registry.listCalendars()).find((c) => c.id === cal?.id)?.owner).toBe('tool.x');
  });

  it('two puts at once still make one event a day', async () => {
    const { data, registry } = harness();
    registry.registerOpener('tool.x', opener);
    await Promise.all([registry.putEntries('tool.x', [day(4)]), registry.putEntries('tool.x', [day(4)])]);
    expect((await data.listEvents({ from: at(1), to: at(10) })).length).toBe(1);
  });

  it('never offers them to the sync\'s push as local events', async () => {
    const { data, registry, sql } = harness();
    // A calendar mirrored from a provider, made the one new events go to: the tool's entries still keep their own calendar and provider.
    sql.prepare("INSERT INTO planner_calendars (id, name, source_provider, source_id) VALUES ('g1', 'Mirror', 'google', 'x')").run();
    registry.registerOpener('tool.x', opener);
    await registry.putEntries('tool.x', [day(4)]);
    const push = await data.listEventsToPush('google');
    expect(push.filter((e) => !e.sourceProvider)).toEqual([]);
  });

  it('takes them from its views when the tool\'s opener goes, with a change fired, and shows them again when it comes back', async () => {
    const { data, registry } = harness();
    const changed = vi.fn();
    data.onDidChange(changed);
    const d = registry.registerOpener('tool.x', opener);
    await registry.putEntries('tool.x', [day(4)]);
    const calId = (await data.listEvents({ from: at(1), to: at(10) }))[0].calendarId;
    changed.mockClear();
    d.dispose();
    expect(changed).toHaveBeenCalled();
    expect(await data.listEvents({ from: at(1), to: at(10) })).toEqual([]);
    expect((await data.listCalendars()).some((c) => c.id === calId)).toBe(false);
    registry.registerOpener('tool.x', opener);
    expect((await data.listEvents({ from: at(1), to: at(10) })).map((e) => e.title)).toEqual(['Study day 4']);
    await registry.putEntries('tool.x', [day(4)]);
    expect((await data.listEvents({ from: at(1), to: at(10) })).length).toBe(1);
  });

  it('returns every busy event over a long stretch, past any cap a view uses, recurring occurrences included', async () => {
    const { data, registry } = harness();
    const work = await data.createCalendar({ name: 'Work' });
    const leave = await data.createCalendar({ name: 'Leave' });
    // About four events a day for four months: past the 500 a view of Planner shows.
    for (const [title, h] of [['Commute', 7], ['Standup', 9], ['Lunch', 12], ['Gym', 18]] as const) {
      await data.createEvent({ title, startAt: at(1, h), endAt: at(1, h + 1), calendarId: work.id, recurrence: 'FREQ=DAILY' });
    }
    registry.registerOpener('tool.x', opener);
    await registry.putEntries('tool.x', Array.from({ length: 120 }, (_, i) => ({ sourceId: `d${i}`, title: 'S', startAt: at(1 + i), endAt: at(1 + i, 23), allDay: true })));
    await data.createEvent({ title: 'Day off', startAt: at(115), endAt: at(115, 23), allDay: true, calendarId: leave.id });
    const busy = await registry.listBusy(at(1), at(120, 23));
    expect(busy.length).toBe(4 * 120 + 120 + 1);
    expect(busy.some((b) => b.title === 'Day off')).toBe(true);
    // Asked for one calendar's all-day events, not the tool's own: only those, filtered before anything is cut.
    const off = await registry.listBusy(at(1), at(120, 23), { calendarIds: [leave.id], allDayOnly: true, exceptOwner: 'tool.x' });
    expect(off.map((b) => b.title)).toEqual(['Day off']);
    expect((await registry.listBusy(at(1), at(120, 23), { exceptOwner: 'tool.x' })).some((b) => b.owner === 'tool.x')).toBe(false);
    expect((await registry.listBusy(at(1), at(120, 23), { allDayOnly: true })).length).toBe(121);
  });

  it('a hidden tool\'s entries take no place in a view\'s cap', async () => {
    const { data, registry } = harness();
    // tool.y has no opener: its entries are hidden. 600 of them come before his one event.
    await registry.putEntries('tool.y', Array.from({ length: 600 }, (_, i) => ({ sourceId: `y${i}`, title: 'Y', startAt: at(1, 1), endAt: at(1, 2) })));
    await data.createEvent({ title: 'Mine', startAt: at(2), endAt: at(2, 1) });
    expect((await data.listEvents({ from: at(1), to: at(10) })).map((e) => e.title)).toEqual(['Mine']);
  });

  it('a source no longer registered takes no entries and hides nothing', async () => {
    const { data, registry, reg } = harness();
    await data.createEvent({ title: 'Mine', startAt: at(3), endAt: at(3, 2) });
    reg.dispose();
    registry.registerOpener('tool.x', opener);
    await registry.putEntries('tool.x', [day(4)]);
    expect((await data.listEvents({ from: at(1), to: at(10) })).map((e) => e.title)).toEqual(['Mine']);
    expect(registry.hasSource()).toBe(false);
    void DAY;
  });
});
