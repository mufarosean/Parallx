// plannerToolsNoSilentLoss.test.ts — Planner's chat tools, called as a small
// model misuses them, over the real service and its SQL: a day of a series is
// not the series, a value it cannot read is an error, and nothing is emptied
// unless it is named.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerPlannerChatTools } from '../../src/built-in/planner/plannerChatTools';
import { endKeepingLength } from '../../src/built-in/planner/plannerEventEdit';
import { PlannerDataService } from '../../src/built-in/planner/plannerDataService';
import { addAppDays, appTime, appDateParts, startOfAppDay } from '../../src/services/localTime';

let data: PlannerDataService;
let tools: Map<string, (args: unknown) => Promise<{ content: string; isError?: boolean }>>;
const call = (name: string, args: unknown) => tools.get(`planner.${name}`)!(args);
const json = async (name: string, args: unknown) => JSON.parse((await call(name, args)).content);

beforeEach(() => {
  const db = new DatabaseSync(':memory:');
  const dir = join(__dirname, '../../src/built-in/planner/migrations');
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(join(dir, f), 'utf8'));
  const p = (x?: unknown[]) => (x ?? []) as never[];
  data = new PlannerDataService();
  data.attachDatabase({
    get: async (sql: string, x?: unknown[]) => ({ error: null, row: db.prepare(sql).get(...p(x)) ?? null }),
    all: async (sql: string, x?: unknown[]) => ({ error: null, rows: db.prepare(sql).all(...p(x)) }),
    run: async (sql: string, x?: unknown[]) => ({ error: null, changes: Number(db.prepare(sql).run(...p(x)).changes) }),
  } as never);
  tools = new Map();
  registerPlannerChatTools({ registerTool: (id: string, def: { handler: never }) => { tools.set(id, def.handler); return { dispose() { /* none */ } }; } } as never, data);
});
afterEach(() => data.dispose());

const HOUR = 3_600_000;
/** 9:00 on the day `n` days from today. */
const nine = (n: number, hour = 9): number => { const d = appDateParts(addAppDays(startOfAppDay(Date.now()), n)); return appTime(d.year, d.month, d.day, hour); };
const iso = (ms: number): string => { const d = appDateParts(ms); const two = (x: number) => String(x).padStart(2, '0'); return `${d.year}-${two(d.month + 1)}-${two(d.day)}T${two(d.hour)}:${two(d.minute)}`; };

describe('planner.captureEvent on a repeating event', () => {
  const standup = () => data.createEvent({ title: 'Standup', startAt: nine(-3), endAt: nine(-3) + HOUR / 2, recurrence: 'RRULE:FREQ=DAILY' });
  const days = async () => (await data.listEvents({ from: nine(-4), to: nine(3, 23) })).map((e) => [e.startAt, e.endAt - e.startAt]);
  const readDay = async (n: number) => (await json('read', { what: 'events', from: iso(nine(n, 0)), to: iso(nine(n, 23)) })).events[0];

  it('moving one day moves that day only, keeps its length, and says so', async () => {
    await standup();
    const before = await days();
    const tomorrow = await readDay(1);
    const said = await json('captureEvent', { eventId: tomorrow.id, startAt: iso(nine(1, 14)), description: '', location: '' });
    expect(said.result).toContain('only the one on');
    expect(Object.keys(said.changed)).toEqual(['startAt', 'endAt']);
    const after = await days();
    expect(after).toEqual(before.map(([s, l]) => (s === nine(1) ? [nine(1, 14), l] : [s, l])));
    // The same day again, by the id it still has.
    await json('captureEvent', { eventId: tomorrow.id, title: 'Late standup' });
    expect(await readDay(1)).toMatchObject({ title: 'Late standup', startAt: nine(1, 14) });
    expect((await readDay(2)).title).toBe('Standup');
  });

  it('every day changes only with wholeSeries, and none is lost', async () => {
    const { id } = await standup();
    expect((await call('captureEvent', { eventId: id, title: 'X' })).isError).toBe(true);
    const day = await readDay(1);
    await json('captureEvent', { eventId: day.id, startAt: iso(nine(1, 14)), wholeSeries: true });
    expect(await days()).toEqual([-3, -2, -1, 0, 1, 2, 3].map((n) => [nine(n, 14), HOUR / 2]));
    expect((await call('captureEvent', { eventId: day.id, startAt: iso(nine(2, 14)), wholeSeries: true })).isError).toBe(true);
  });

  it('refuses to move the series over days changed on their own, and a day that is not in it', async () => {
    const { id } = await standup();
    const day = await readDay(1);
    await json('captureEvent', { eventId: day.id, title: 'Only this' });
    const res = await call('captureEvent', { eventId: day.id, startAt: iso(nine(1, 14)), wholeSeries: true });
    expect(res.isError).toBe(true);
    expect((await call('captureEvent', { eventId: `${id}::12345`, title: 'X' })).content).toContain('Event not found');
    expect(await data.listOverrides(id)).toHaveLength(1);
  });
});

describe('planner.captureEvent', () => {
  it('a later start moves the end with it; an end before the start is refused', async () => {
    const { id } = await data.createEvent({ title: 'Dentist', startAt: nine(1), endAt: nine(1) + HOUR, location: 'Main St' });
    const said = await json('captureEvent', { eventId: id, startAt: iso(nine(1, 14)), location: '' });
    expect(said.event).toMatchObject({ startAt: nine(1, 14), endAt: nine(1, 15), location: 'Main St' });
    expect((await call('captureEvent', { eventId: id, endAt: iso(nine(1, 10)) })).isError).toBe(true);
    expect((await call('captureEvent', { title: 'New', startAt: iso(nine(1, 14)), endAt: iso(nine(1, 10)) })).isError).toBe(true);
    expect((await json('captureEvent', { eventId: id, clear: ['location'] })).changed).toEqual({ location: { before: 'Main St', after: null } });
  });

  it('the same event twice makes one', async () => {
    await call('captureEvent', { title: 'Dentist', startAt: iso(nine(1)) });
    const again = await call('captureEvent', { eventId: '', title: 'dentist', startAt: iso(nine(1)) });
    expect(again.isError).toBe(true);
    expect(await data.listEvents({ from: nine(0), to: nine(2) })).toHaveLength(1);
    expect((await call('captureEvent', { title: 'Dentist', startAt: iso(nine(1)), duplicate: true })).isError).toBeFalsy();
  });
});

describe('planner.captureTask', () => {
  const tax = () => data.createTask({ title: 'Tax', description: 'long notes', dueAt: nine(2), tags: ['money', 'home'] });

  it('a status or a date it cannot read changes nothing and names what it takes', async () => {
    const { id } = await tax();
    const status = await call('captureTask', { taskId: id, status: 'completed' });
    expect(status.isError).toBe(true);
    expect(status.content).toContain('reviewing, planned, done, cancelled');
    for (const dueAt of ['next week', 'Friday', 'March 5', '2026-02-30', '2026-13-01T10:00', 5]) {
      expect((await call('captureTask', { taskId: id, dueAt, title: 'New' })).isError, String(dueAt)).toBe(true);
      expect((await call('captureTask', { title: 'Pay rent', dueAt })).isError, String(dueAt)).toBe(true);
    }
    expect(await data.listTasks()).toMatchObject([{ title: 'Tax', dueAt: nine(2) }]);
  });

  it('empty values leave a field; clear and removeTags empty it; the answer has before and after', async () => {
    const { id } = await tax();
    const said = await json('captureTask', { taskId: id, status: 'done', description: '', dueAt: '', reminderAt: null, tags: [] });
    expect(said.changed).toEqual({ status: { before: 'reviewing', after: 'done' } });
    expect(await data.getTask(id)).toMatchObject({ description: 'long notes', dueAt: nine(2), tags: ['money', 'home'] });
    expect((await call('captureTask', { taskId: id, tags: ['urgent'] })).content).toContain('"money", "home"');
    const next = await json('captureTask', { taskId: id, tags: ['urgent', 'money'], removeTags: ['home'], clear: ['description', 'dueAt'] });
    expect(next.changed).toMatchObject({ description: { before: 'long notes', after: null }, tags: { before: ['money', 'home'], after: ['urgent', 'money'] } });
    expect(await data.getTask(id)).toMatchObject({ description: null, dueAt: null, tags: ['urgent', 'money'] });
    expect((await json('captureTask', { taskId: id, status: 'done' })).result).toContain('Nothing was changed');
  });

  it('a create for a task that is open already is refused, with its id', async () => {
    const { id } = await tax();
    const res = await call('captureTask', { taskId: '', title: 'tax', status: 'done' });
    expect(res.isError).toBe(true);
    expect(res.content).toContain(id);
    expect((await call('captureTask', { title: 'Tax', duplicate: true })).isError).toBeFalsy();
  });
});

describe('planner.read', () => {
  it('tasks due within days start with today, and undated and overdue ones are told of', async () => {
    await data.createTask({ title: 'Today', dueAt: startOfAppDay(Date.now()) });
    await data.createTask({ title: 'Tomorrow', dueAt: nine(1, 23) });
    await data.createTask({ title: 'Later', dueAt: nine(2) });
    await data.createTask({ title: 'Late', dueAt: nine(-1) });
    await data.createTask({ title: 'Undated', dueAt: null });
    const titles = async (args: object) => (await json('read', { what: 'tasks', ...args })).tasks.map((t: { title: string }) => t.title);
    expect(await titles({ dueWithinDays: 0 })).toEqual(['Today']);
    expect(await titles({ dueWithinDays: '1', includeUndated: true })).toEqual(['Today', 'Tomorrow', 'Undated']);
    expect((await json('read', { what: 'tasks', dueWithinDays: 1 })).overdue).toContain('1 open task');
    expect((await call('read', { what: 'tasks', status: 'open' })).isError).toBe(true);
  });

  it('says how many there are and reads on', async () => {
    for (let i = 0; i < 60; i++) await data.createTask({ title: `t${i}`, dueAt: nine(1) + i });
    const first = await json('read', { what: 'tasks' });
    expect(first).toMatchObject({ total: 60, returned: 50 });
    expect(first.more).toContain('offset: 50');
    expect((await json('read', { what: 'tasks', offset: 50 })).tasks).toHaveLength(10);
  });

  it('free-slot refuses hours that cannot hold the block', async () => {
    expect((await call('read', { what: 'free-slot', durationMinutes: 30, startHour: 18, endHour: 9 })).isError).toBe(true);
    expect((await call('read', { what: 'free-slot', durationMinutes: 600 })).isError).toBe(true);
    expect((await json('read', { what: 'free-slot', durationMinutes: '30' })).slot).not.toBeNull();
  });
});

describe('a calendar by part of its name', () => {
  it('two that match are a question, not a pick', async () => {
    await data.createCalendar({ name: 'Work A' } as never);
    await data.createCalendar({ name: 'Work B' } as never);
    const res = await call('captureTask', { title: 'X', calendarName: 'work' });
    expect(res.isError).toBe(true);
    expect(res.content).toContain('2 calendars match');
  });
});

describe('the length of a moved event', () => {
  // Every start of 2027, so whichever day this machine's zone changes its clock is among them.
  it('whole days stay whole days, also across a clock change', () => {
    const from = { startAt: appTime(2027, 0, 5), endAt: appTime(2027, 0, 5, 23, 59) };
    const three = { startAt: appTime(2027, 0, 5), endAt: appTime(2027, 0, 8) };
    for (let day = 1; day <= 365; day++) {
      const start = appTime(2027, 0, day);
      expect(endKeepingLength(from, start)).toBe(appTime(2027, 0, day, 23, 59));
      expect(endKeepingLength(three, start)).toBe(appTime(2027, 0, day + 3));
    }
  });
  it('an hour stays an hour', () => {
    expect(endKeepingLength({ startAt: nine(0), endAt: nine(0) + HOUR }, nine(4, 14))).toBe(nine(4, 14) + HOUR);
  });
});
