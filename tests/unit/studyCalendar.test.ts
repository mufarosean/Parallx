// studyCalendar.test.ts — Study and the calendar both ways (piece 5), through
// the generated main.js against SQLite with every migration and a stand-in for
// the core's calendar registry (src/services/calendarSources.ts).
//
// Read: the all-day events of the one calendar he chose (st_plans.timeoff_source)
// are time off on the plan, marked as from that calendar; a timed event, an
// event of another calendar and Study's own entries are not; no task moves for
// them; with no calendar there is none of it. Write: one entry a study day (a
// day of the plan, not off, with tasks), titled with the day's papers; a day off
// (his or the calendar's) has none; a move is followed. Nothing is put again
// when nothing changed.

import { describe, it, expect } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';
import { createCalendarRegistry, type ICalendarBusy, type ICalendarEntry } from '../../src/services/calendarSources';

const OWNER = 'parallx-community.study';
const WEEK = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
const ms = (date: string, h = 0, m = 0) => new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), h, m).getTime();

const NAMES = ['__testables', 'stCalBreaksFrom', 'stCalStudyEntries', 'stCalAttach', 'stCalRead', 'stCalWrite', 'stCalReset', 'stCalendarChoices', 'stRecPlan', 'stRecPlanSet', 'stRecTaskAdd', 'stRecTasksBetween', 'stCalOpenDay', 'stRecBreakMovesApply', 'stRecReplanUndo'];

function setup() {
  const h = studyHarness(NAMES);
  const S = h.S;
  h.sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (1, 'Exam 7', 1)").run();
  h.sql.prepare("INSERT INTO st_papers (id, subject_id, name, ord, guide_pages, created_at) VALUES (11, 1, 'Mack (1994)', 1, 30, 1), (12, 1, 'Venter (1998)', 2, 7, 1)").run();
  h.sql.prepare("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, 1, 'Spring', 1, '2027-01-04', '2027-02-01', 14, ?, 1)").run(JSON.stringify(WEEK));
  const add = (date: string, paperId: number, title: string) => S.stRecTaskAdd(1, date, { title, kind: 'read', paperId, minutes: 60 }, { by: 'study' });
  // A calendar: Leave (his time off) and Work; Study's own entries come back as busy time with their owner.
  const busy: ICalendarBusy[] = [];
  const puts: { owner: string; entries: readonly ICalendarEntry[] }[] = [];
  const listeners = new Set<() => void>();
  const registry = createCalendarRegistry();
  const source = {
    id: 'cal', name: 'Cal',
    listBusy: async (from: number, to: number) => busy.filter((b) => b.endAt >= from && b.startAt <= to),
    listCalendars: async () => [{ id: 'leave', name: 'Leave' }, { id: 'work', name: 'Work' }, { id: 'own', name: 'Study', owner: OWNER }],
    putEntries: async (owner: string, _label: string, entries: readonly ICalendarEntry[]) => { puts.push({ owner, entries }); },
    onDidChange: (l: () => void) => { listeners.add(l); return { dispose: () => listeners.delete(l) }; },
  };
  return { ...h, S, add, busy, puts, registry, source, fire: () => { for (const l of listeners) l(); } };
}

const allDay = (id: string, title: string, date: string, calendarId: string, owner?: string): ICalendarBusy => ({ id, title, startAt: ms(date), endAt: ms(date, 23, 59), allDay: true, calendarId, ...(owner ? { owner } : {}) });

describe('the calendar read as time off', () => {
  it('takes only all-day events of the chosen calendar that are not Study\'s own, each as a break from the calendar', () => {
    const { S } = setup();
    const busy = [
      allDay('a', 'Trip', '2027-01-12', 'leave'),
      allDay('b', 'Offsite', '2027-01-13', 'work'),
      { id: 'c', title: 'Dentist', startAt: ms('2027-01-14', 10), endAt: ms('2027-01-14', 11), allDay: false, calendarId: 'leave' },
      allDay('d', 'Study: Mack', '2027-01-15', 'leave', OWNER),
      // Two days, ending at the next midnight (as an imported all-day event does).
      { id: 'e', title: 'Ski', startAt: ms('2027-01-20'), endAt: ms('2027-01-22'), allDay: true, calendarId: 'leave' },
    ];
    const breaks = S.stCalBreaksFrom(busy, 'leave', 'Leave', OWNER);
    expect(breaks).toEqual([
      expect.objectContaining({ name: 'Trip', start: '2027-01-12', end: '2027-01-12', source: 'calendar', calendar: 'Leave' }),
      expect.objectContaining({ name: 'Ski', start: '2027-01-20', end: '2027-01-21', source: 'calendar' }),
    ]);
    expect(S.stCalBreaksFrom(busy, '', 'Leave', OWNER)).toEqual([]);
  });

  it('makes the day off on the plan, from the calendar, and moves no task; with no calendar there is none of it', async () => {
    const { S, add, busy, registry, source, all } = setup();
    await add('2027-01-12', 11, 'Read Mack (1994), pages 1 to 10');
    await S.stRecPlanSet(1, { timeoffSource: 'leave' });
    expect((await S.stRecPlan(1)).timeoffSource).toBe('leave');
    busy.push(allDay('a', 'Trip', '2027-01-12', 'leave'));
    const off = registry.registerSource(source);
    S.stCalAttach(registry);
    await S.stCalRead();
    const plan = await S.stRecPlan(1);
    expect(plan.breaks).toEqual([expect.objectContaining({ name: 'Trip', start: '2027-01-12', source: 'calendar', calendar: 'Leave' })]);
    expect(S.__testables).toBeTruthy();
    expect(all('SELECT date FROM st_tasks')).toEqual([{ date: '2027-01-12' }]);
    expect(all('SELECT COUNT(*) AS n FROM st_plan_breaks')).toEqual([{ n: 0 }]);
    expect(S.stCalendarChoices().map((c: any) => c.name)).toEqual(['Leave', 'Work']);
    off.dispose();
    await S.stCalRead();
    expect((await S.stRecPlan(1)).breaks).toEqual([]);
    expect(S.stCalendarChoices()).toBeNull();
    S.stCalReset();
  });

  it('finds a day off near the exam however busy the other calendars are: it asks only for the chosen calendar\'s all-day events', async () => {
    const { S, busy, registry, source } = setup();
    await S.stRecPlanSet(1, { timeoffSource: 'leave' });
    // Like Planner's views, the source shows a few events at most, after the filter it was given.
    const capped = { ...source, listBusy: async (from: number, to: number, f?: { calendarIds?: readonly string[]; allDayOnly?: boolean; exceptOwner?: string }) =>
      busy.filter((b) => b.endAt >= from && b.startAt <= to
        && (!f?.calendarIds || f.calendarIds.includes(b.calendarId)) && (!f?.allDayOnly || b.allDay) && (!f?.exceptOwner || b.owner !== f.exceptOwner)).slice(0, 5) };
    for (let d = 4; d <= 31; d++) {
      const date = `2027-01-${String(d).padStart(2, '0')}`;
      busy.push(allDay(`w${d}`, 'Offsite', date, 'work'), allDay(`s${d}`, 'Study', date, 'own', OWNER));
    }
    busy.push(allDay('t', 'Trip', '2027-01-30', 'leave'));
    busy.sort((a, b) => a.startAt - b.startAt);
    registry.registerSource(capped);
    S.stCalAttach(registry);
    await S.stCalRead();
    expect((await S.stRecPlan(1)).breaks).toEqual([expect.objectContaining({ name: 'Trip', start: '2027-01-30', source: 'calendar' })]);
    S.stCalReset();
  });
});

describe('Move Its Tasks… on days off from the calendar', () => {
  it('moves Study\'s own tasks off them when he asks, keeps his, and Undo puts them back', async () => {
    const { S, add, busy, registry, source, all, sql } = setup();
    await add('2027-01-12', 11, 'Read Mack (1994), pages 1 to 10');
    sql.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, minutes_planned, ord, placed_by, pinned, updated_at) VALUES (1, '2027-01-12', 11, 'read', 'Mine', 30, 9, 'user', 1, 1)").run();
    await S.stRecPlanSet(1, { timeoffSource: 'leave' });
    busy.push(allDay('a', 'Trip', '2027-01-12', 'leave'));
    registry.registerSource(source);
    S.stCalAttach(registry);
    await S.stCalRead();
    const today = '2027-01-06';
    expect(await S.stRecBreakMovesApply(1, 'cal:a', today)).toBe(1);
    const rows = all('SELECT title, date FROM st_tasks ORDER BY id');
    expect(rows[0].date).not.toBe('2027-01-12');
    expect(rows[1]).toEqual({ title: 'Mine', date: '2027-01-12' });
    expect(await S.stRecBreakMovesApply(1, 'cal:gone', today)).toBe(0);
    expect(await S.stRecReplanUndo(1)).toBe(1);
    expect(all('SELECT date FROM st_tasks ORDER BY id')[0].date).toBe('2027-01-12');
    S.stCalReset();
  });
});

describe('study days written as entries', () => {
  it("one a study day, titled with its papers in the subject's order; none on a day off, his or the calendar's", async () => {
    const { S, add, sql } = setup();
    await add('2027-01-11', 11, 'Read Mack (1994), pages 1 to 10');
    await add('2027-01-11', 12, 'Notes on Venter (1998)');
    await add('2027-01-12', 12, 'Read Venter (1998), pages 1 to 7');
    await add('2027-01-13', 11, 'Read Mack (1994), pages 11 to 20');
    sql.prepare("INSERT INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned) VALUES (1, '2027-01-13', NULL, 1, 0, 1)").run();
    const plan = { ...(await S.stRecPlan(1)), breaks: [{ id: 'cal:x', name: 'Trip', start: '2027-01-12', end: '2027-01-12', source: 'calendar' }] };
    const entries = S.stCalStudyEntries([plan], { 1: await S.stRecTasksBetween(1) }, [{ id: 12, name: 'Venter (1998)', ord: 2 }, { id: 11, name: 'Mack (1994)', ord: 1 }]);
    expect(entries).toEqual([{ sourceId: '2027-01-11', title: 'Study: Mack (1994), Venter (1998)', startAt: ms('2027-01-11'), endAt: ms('2027-01-11', 23, 59), allDay: true, description: 'Read Mack (1994), pages 1 to 10\nNotes on Venter (1998)' }]);
  });

  it('puts them as Study\'s, follows a move, and puts nothing again when nothing changed', async () => {
    const { S, add, puts, registry, source, sql } = setup();
    const a = await add('2027-01-11', 11, 'Read Mack (1994), pages 1 to 10');
    await add('2027-01-12', 12, 'Read Venter (1998), pages 1 to 7');
    registry.registerSource(source);
    S.stCalAttach(registry);
    await S.stCalWrite();
    expect(puts.length).toBe(1);
    expect(puts[0].owner).toBe(OWNER);
    expect(puts[0].entries.map((e) => `${e.sourceId} ${e.title}`)).toEqual(['2027-01-11 Study: Mack (1994)', '2027-01-12 Study: Venter (1998)']);
    await S.stCalWrite();
    expect(puts.length).toBe(1);
    sql.prepare("UPDATE st_tasks SET date = '2027-01-12' WHERE id = ?").run(a.id);
    await S.stCalWrite();
    expect(puts.at(-1)!.entries.map((e) => `${e.sourceId} ${e.title}`)).toEqual(['2027-01-12 Study: Mack (1994), Venter (1998)']);
    S.stCalReset();
  });

  it('with no calendar tool on, works nothing out and puts nothing; one that comes is given the days afresh', async () => {
    const { S, add, puts, registry, source, sql } = setup();
    const a = await add('2027-01-11', 11, 'Read Mack (1994), pages 1 to 10');
    const off = registry.registerSource(source);
    S.stCalAttach(registry);
    await S.stCalWrite();
    expect(puts.length).toBe(1);
    off.dispose();
    sql.prepare("UPDATE st_tasks SET date = '2027-01-13' WHERE id = ?").run(a.id);
    expect(await S.stCalWrite()).toBe(false);
    registry.registerSource(source);
    await S.stCalWrite();
    expect(puts.at(-1)!.entries.map((e) => e.sourceId)).toEqual(['2027-01-13']);
    S.stCalReset();
  });
});
