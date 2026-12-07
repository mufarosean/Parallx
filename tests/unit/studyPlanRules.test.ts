// studyPlanRules.test.ts — Plan's rules of the second round, the pure part
// (ext/study/src/13-replan-model.js, 18-day-model.js): a moved task's place
// in plan order, Replan never leaving Study's work on a day without hours
// while one with hours remains, the week's line from today, the whole plan's
// spare hours, where work may go, a break's preview, New Plan's refusals and
// the kinds of work a short plan cannot hold, and the weeks under their
// phases. Every date is handed in: nothing reads the clock or the zone.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/study/main.js';

const T = __testables;

// Monday 2027-01-04 to the exam on Monday 2027-02-01. Two hours Monday to Friday, three on Saturday.
const plan = (more: Record<string, unknown> = {}) => ({
  id: 1, start: '2027-01-04', exam: '2027-02-01',
  studyDays: { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 3 },
  breaks: [] as any[], phases: [] as any[], days: new Map<string, any>(), ...more,
});
const task = (id: number, date: string, more: Record<string, unknown> = {}) => ({ id, date, ord: 1, title: `Task ${id}`, paperId: 0, minutesPlanned: 120, minutesDone: null, doneAt: 0, doneOn: '', placedBy: 'study', pinned: false, carriedFrom: '', ...more });
const TODAY = '2027-01-06';

describe('a task a replan moves', () => {
  it('goes in its place in plan order: after earlier work, before Study\'s later work on that day', () => {
    // Today holds two hours: task 2 cannot stay. Thursday holds Study's own work of Thursday (ord 1 and 2).
    const tasks = [task(1, TODAY, { ord: 1 }), task(2, TODAY, { ord: 2, minutesPlanned: 30 }), task(3, '2027-01-07', { ord: 1, minutesPlanned: 30 }), task(4, '2027-01-07', { ord: 2, minutesPlanned: 30 })];
    const r = T.stReplan(plan(), tasks, TODAY);
    expect(r.moves.map((m: any) => [m.id, m.to])).toEqual([[2, '2027-01-07']]);
    // Before Thursday's own first task, not behind its last.
    expect(r.moves[0].ord).toBeLessThan(1);
  });

  it('goes after his task that heads the day and before Study\'s later work, and two moved there keep their order', () => {
    const list = [{ ord: 1, key: { date: '2027-01-07', ord: 1, id: 9 }, study: false }, { ord: 2, key: { date: '2027-01-07', ord: 2, id: 3 }, study: true }];
    const first = T.stReplanPlace(list, { date: TODAY, ord: 2, id: 2 });
    expect(first).toEqual({ ord: 1.5, at: 1 });
    list.splice(first.at, 0, { ord: first.ord, key: { date: TODAY, ord: 2, id: 2 }, study: true });
    const second = T.stReplanPlace(list, { date: TODAY, ord: 3, id: 5 });
    expect(second.at).toBe(2);
    expect(second.ord > 1.5 && second.ord < 2).toBe(true);
    // Nothing of Study's later there: last.
    expect(T.stReplanPlace([{ ord: 4, key: { date: '2027-01-07', ord: 4, id: 7 }, study: false }], { date: TODAY, ord: 1, id: 1 })).toEqual({ ord: 5, at: 1 });
    expect(T.stReplanPlace([], { date: TODAY, ord: 1, id: 1 })).toEqual({ ord: 1, at: 0 });
  });
});

describe('a replan leaves no work of Study\'s on a day without hours while a day with hours remains', () => {
  it('takes work off the exam day and after it, searching back from there', () => {
    const tasks = [task(1, '2027-02-01'), task(2, '2027-02-03')];
    const r = T.stReplan(plan(), tasks, TODAY);
    expect(r.left).toEqual([]);
    for (const m of r.moves) expect(T.stDayEffective(plan(), m.to).hours).toBeGreaterThan(0);
    expect(r.moves.map((m: any) => m.id).sort()).toEqual([1, 2]);
    // The nearest day with room before the exam, Saturday 30 January, takes the first; the second may not go
    // before it in plan order (fix round, C4), so Saturday takes it too, over its hours.
    expect(r.moves.map((m: any) => m.to)).toEqual(['2027-01-30', '2027-01-30']);
  });

  it('searches back when every day ahead is full or without hours', () => {
    // A break from Monday 25 to the exam: the task on 26 January has nothing ahead, so it goes back, but no
    // further than the day of the task ahead of it in plan order (Saturday 23, full): there, over its hours
    // (fix round, C4: never before the task ahead).
    const p = plan({ breaks: [{ name: 'Trip', start: '2027-01-25', end: '2027-01-31' }] });
    const tasks = [task(1, '2027-01-26'), task(2, '2027-01-23', { minutesPlanned: 180 })];
    const r = T.stReplan(p, tasks, TODAY);
    expect(r.moves).toEqual([expect.objectContaining({ id: 1, from: '2027-01-26', to: '2027-01-23' })]);
    // With nothing of Study's ahead of it, it goes back to the nearest day with room.
    const alone = T.stReplan(p, [task(1, '2027-01-26')], TODAY);
    expect(alone.moves).toEqual([expect.objectContaining({ id: 1, from: '2027-01-26', to: '2027-01-23' })]);
    // Saturday filled by a task of his, the task ahead of it on Wednesday: back past Saturday to Friday 22.
    const behind = T.stReplan(p, [task(1, '2027-01-26'), task(2, '2027-01-20'), task(3, '2027-01-23', { placedBy: 'user', pinned: true, minutesPlanned: 180 })], TODAY);
    expect(behind.moves).toEqual([expect.objectContaining({ id: 1, from: '2027-01-26', to: '2027-01-22' })]);
  });

  it('puts work on the last day with hours when no day has room, never on a day without', () => {
    const p = plan({ exam: '2027-01-08' });
    const tasks = [task(1, TODAY), task(2, '2027-01-07'), task(3, '2027-01-10'), task(4, '2027-01-08')];
    const r = T.stReplan(p, tasks, TODAY);
    expect(r.left).toEqual([]);
    for (const m of r.moves) expect(['2027-01-06', '2027-01-07']).toContain(m.to);
  });

  it('says in words when no day before the exam has hours, and leaves the work where it is', () => {
    const r = T.stReplan(plan({ studyDays: {} }), [task(1, TODAY), task(2, '2027-01-07')], TODAY);
    expect([r.noHours, r.moves.length, r.left.length]).toEqual([true, 0, 2]);
    expect(T.stReplanLeftWords(r)).toBe('No day from today to the exam has hours, so 2 tasks stay where they are. Give a day hours, or move them yourself.');
    expect(T.stReplanLeftWords({ left: [] })).toBe('');
  });
});

describe('the week\'s line', () => {
  it('counts the hours left in the week (today and later) against the work not ticked on those days', () => {
    // Wednesday 6 January: Wednesday to Saturday give 2 + 2 + 2 + 3 = 9 h; Monday's and Tuesday's work is not this line's.
    const tasks = [task(1, '2027-01-04', { minutesPlanned: 600 }), task(2, TODAY, { minutesPlanned: 120 }), task(3, '2027-01-08', { minutesPlanned: 60, doneAt: 3 })];
    expect(T.stWeekLine(plan(), tasks, '2027-01-04', TODAY)).toEqual({ hours: 9, minutes: 120, spare: 7 });
    expect(T.stWeekLineDetail({ hours: 9, minutes: 120 })).toBe('9 h left, 2 h of work not ticked');
  });

  it('says over on a late day of the week when the work left is more than the hours left', () => {
    // Saturday 9 January: 3 h left, 5 h of work on it.
    const line = T.stWeekLine(plan(), [task(1, '2027-01-09', { minutesPlanned: 300 })], '2027-01-04', '2027-01-09');
    expect(line).toEqual({ hours: 3, minutes: 300, spare: -2 });
    expect(T.stWeekLineWords(line)).toBe('2 h over');
    // Sunday, nothing left: no hours.
    expect(T.stWeekLine(plan(), [], '2027-01-04', '2027-01-10').hours).toBe(0);
    expect(T.stWeekLineDetail({ hours: 0, minutes: 0 })).toBe('no hours left, no work not ticked');
  });

  it('the whole plan\'s spare hours: the days left against every task not ticked', () => {
    // From Wednesday 6 to Sunday 31 January: 4 weeks of 13 h less Monday and Tuesday of the first = 48 h.
    const s = T.stPlanSpare(plan(), [task(1, '2027-01-05', { minutesPlanned: 60 }), task(2, '2027-01-20', { minutesPlanned: 120 }), task(3, '2027-01-21', { doneAt: 1 })], TODAY);
    expect(s).toEqual({ hours: 48, minutes: 180, spare: 45 });
  });
});

describe('where work may go', () => {
  it('is refused in words before the start, on a day gone by, on the exam day and after', () => {
    const p = plan({ start: '2027-01-05' });
    expect(T.stDayRefusal(p, '2027-01-07', TODAY)).toBe('');
    expect(T.stDayRefusal(p, TODAY, TODAY)).toBe('');
    expect(T.stDayRefusal(p, '2027-01-05', TODAY)).toBe('Tuesday 5 January has gone by. Work goes on today or a day to come.');
    expect(T.stDayRefusal(p, '2027-01-05', TODAY, { past: false })).toBe('');
    expect(T.stDayRefusal(p, '2027-01-04', TODAY, { past: false })).toBe('Monday 4 January is before the plan starts on 5 January.');
    expect(T.stDayRefusal(p, '2027-02-01', TODAY)).toBe('Monday 1 February is the exam day. Work goes on the days before it.');
    expect(T.stDayRefusal(p, '2027-02-03', TODAY)).toBe('Wednesday 3 February is after the exam on 1 February. Work goes on the days before it.');
    expect(T.stDayRefusal(p, 'soon', TODAY)).toBe('That is not a day of the plan.');
  });

  it('a day outside the plan has no hours, whatever was set on it', () => {
    const p = plan({ days: new Map([['2027-02-01', { hours: 2, off: false, paperId: 0, pinned: true }], ['2027-01-07', { hours: 5, off: false, paperId: 0, pinned: true }]]) });
    expect(T.stDayEffective(p, '2027-02-01').hours).toBe(0);
    expect(T.stDayEffective(p, '2027-01-07').hours).toBe(5);
  });

  it('a task he placed or pinned is his', () => {
    expect([T.stTaskMine(task(1, TODAY)), T.stTaskMine(task(1, TODAY, { placedBy: 'user', pinned: true })), T.stTaskMine(task(1, TODAY, { pinned: true }))]).toEqual([false, true, true]);
  });
});

describe('a break, before it is added', () => {
  it('shows where Study\'s tasks on its days would go, and which stay', () => {
    const tasks = [task(1, '2027-01-11'), task(2, '2027-01-12', { placedBy: 'user', pinned: true }), task(3, '2027-01-13'), task(4, '2027-01-14', { minutesPlanned: 60 }), task(5, '2027-01-19')];
    const r = T.stBreakMoves(plan(), tasks, { name: 'Trip', start: '2027-01-11', end: '2027-01-12' }, TODAY);
    // Only task 1 is Study's on the break's days; Wednesday is full with task 3 and Thursday with task 4, which are not touched.
    expect(r.moves.map((m: any) => [m.id, m.to])).toEqual([[1, '2027-01-15']]);
    expect(r.stay.map((t: any) => t.id)).toEqual([2]);
    expect(T.stBreakStayWords(r.stay)).toBe('1 task on those days is yours or of a day gone by, and stays where it is.');
    expect(T.stBreakMoves(plan(), tasks, { start: '2027-01-12', end: '2027-01-11' }, TODAY).moves).toEqual([]);
  });
});

describe('New Plan', () => {
  const good = { name: 'Spring', start: '2027-01-04', exam: '2027-02-01', studyDays: { Mon: 2 } };
  it('refuses a plan with no day of study inside its dates, in words', () => {
    // Tuesday 5 to Saturday 9 January: no Monday.
    const p = T.stNewPlanProblem({ ...good, start: '2027-01-05', exam: '2027-01-10' });
    expect(p.field).toBe('week');
    expect(p.words).toMatch(/^No day from 5 January 2027 to the day before the exam has hours to study/);
    // Time off over every Monday.
    expect(T.stNewPlanProblem({ ...good, timeOff: [{ start: '2027-01-04', end: '2027-01-31' }] }).field).toBe('week');
    expect(T.stNewPlanProblem({ ...good, timeOff: [{ start: '2027-01-04', end: '2027-01-10' }] })).toEqual({ words: '', field: '' });
  });

  it('refuses time off that ends before it starts or lacks a day, and marks that range', () => {
    expect(T.stNewPlanProblem({ ...good, timeOff: [{}, { start: '2027-01-12', end: '2027-01-11' }] })).toEqual({ words: 'Time off ends before it starts. The last day must be on or after the first day.', field: 'timeoff:1' });
    expect(T.stNewPlanProblem({ ...good, timeOff: [{ start: '2027-01-12' }] }).field).toBe('timeoff:0');
    expect(T.stNewPlanTimeOff([{ start: '2027-01-12', end: '2027-01-13' }, { start: '' }])).toEqual([{ name: 'Time off', start: '2027-01-12', end: '2027-01-13' }]);
  });

  it('says which kinds of work a short plan gives no days', () => {
    const short = plan({ exam: '2027-01-07' });
    const counts = { pages: 100, problems: 20, hard: 5, exams: 2 };
    const phases = T.stNewPlanPhases(short, counts);
    const dropped = T.stNewPlanDropped(counts, phases);
    expect(dropped.length).toBeGreaterThan(0);
    expect(phases.length + dropped.length).toBe(6);
    expect(T.stNewPlanDroppedWords(['Every problem, mixed', 'Practice exams'])).toBe('The plan is too short for all the work: Every problem, mixed and Practice exams get no days. Give it more days, or more hours on the days it has.');
    expect(T.stNewPlanDropped(counts, T.stNewPlanPhases(plan(), counts))).toEqual([]);
    expect(T.stNewPlanDroppedWords([])).toBe('');
  });
});

describe('Plan\'s weeks', () => {
  it('names a phase once, over its weeks, and each week its papers, breaks and hours; this week done of planned', () => {
    const p = plan({
      phases: [{ id: 1, name: 'First Pass', start: '2027-01-04', end: '2027-01-17' }, { id: 2, name: 'Drill', start: '2027-01-18', end: '2027-01-31' }],
      breaks: [{ name: 'Trip', start: '2027-01-13', end: '2027-01-14' }],
    });
    const tasks = [task(1, '2027-01-04', { paperId: 7, doneAt: 1, doneOn: '2027-01-04', minutesDone: 90 }), task(2, TODAY, { paperId: 8 }), task(3, '2027-01-12', { paperId: 8 }), task(4, '2027-01-12', { paperId: 7, ord: 2 })];
    const names: Record<number, string> = { 7: 'Mack (1994)', 8: 'Clark (2003)' };
    const g = T.stPlanWeekGroups(p, tasks, TODAY, (id: number) => names[id] || '');
    expect(g.map((x: any) => [x.heading, x.weeks.map((w: any) => w.n)])).toEqual([['First Pass, to 17 January', [1, 2]], ['Drill, to 31 January', [3, 4]], ['', [5]]]);
    const [w1, w2] = g[0].weeks;
    expect([w1.papers, w1.figure, w1.now, w1.past]).toEqual([['Mack (1994)', 'Clark (2003)'], '1.5 of 13 h', true, false]);
    expect([w2.papers, w2.breaks, w2.figure, w2.now]).toEqual([['Clark (2003)', 'Mack (1994)'], ['Trip, 13 to 14 January'], '9 h', false]);
    expect(w1.line).toEqual(T.stWeekLine(p, tasks, '2027-01-04', TODAY));
  });

  it('counts what a week has done by one rule, on its row and in the header alike: its own tasks ticked, whenever ticked', () => {
    const today = '2027-01-13';
    // Tuesday's task of week 1, ticked on Tuesday of week 2 after an hour of work; one of week 2, ticked on its day.
    const tasks = [task(1, '2027-01-05', { doneAt: 1, doneOn: '2027-01-12', minutesDone: 60 }), task(2, '2027-01-12', { doneAt: 1, doneOn: '2027-01-12', minutesDone: 30 })];
    const [w1, w2] = T.stPlanWeekGroups(plan(), tasks, today).flatMap((g: any) => g.weeks);
    expect([w1.figure, w2.figure]).toEqual(['1 of 13 h', '0.5 of 13 h']);
    expect(T.stDayHoursThisWeek(plan(), tasks, today).done).toBe(w2.done);
  });

  it('a week a minute over its hours, by the rounding of its tasks\' minutes, is not over; five minutes is', () => {
    expect(T.stPlanOver({ spare: -1 / 60 })).toBe(false);
    expect(T.stPlanOver({ spare: -5 / 60 })).toBe(true);
  });
});

describe('what a replan leaves over', () => {
  it('a week over because his own work fills a day past its hours says so; a week that fits says nothing', () => {
    // His 6 h on Monday the 11th (2 h): Replan moves none of his, so the week stays over, and says why.
    const tasks = [task(1, '2027-01-11', { minutesPlanned: 360, placedBy: 'user', pinned: true }), task(2, '2027-01-12', { minutesPlanned: 480, placedBy: 'user', pinned: true })];
    const r = T.stReplan(plan(), tasks, TODAY);
    expect(r.moves).toEqual([]);
    expect(T.stReplanOverWords(plan(), tasks, r.moves, TODAY)).toEqual([
      'Week 2 (11 to 17 January) stays 1 h over: the days over their hours hold your own work (added, moved or pinned), which Replan never moves. Move some of it yourself, or give those days more hours.',
    ]);
    expect(T.stReplanOverWords(plan(), [task(3, '2027-01-11')], [], TODAY)).toEqual([]);
  });
});

describe('a day his: the strip says what he set, and the day with nothing on it says why', () => {
  it('a day whose hours he set, a day he took off and a paper he put on a day are marked pinned and named so; the exam day is named', () => {
    const days = new Map<string, any>([
      ['2027-01-05', { hours: 4, off: false, paperId: 0, pinned: true }],
      ['2027-01-07', { hours: null, off: true, paperId: 0, pinned: true }],
      ['2027-01-06', { hours: null, off: false, paperId: 7, pinned: true }],
    ]);
    const p = plan({ days });
    const name = (id: number) => (id === 7 ? 'Mack (1994)' : '');
    const strip = T.stHomeStrip(p, TODAY, new Map(), name);
    const of = (d: string) => strip.find((x: any) => x.value === d);
    expect([of('2027-01-04').pinned, of('2027-01-05').pinned, of('2027-01-06').pinned, of('2027-01-07').pinned]).toEqual([false, true, true, true]);
    expect(of('2027-01-05').label).toContain('hours set by you');
    expect(of('2027-01-07').label).toContain('off by you');
    expect(of('2027-01-06').label).toContain('Mack (1994), put there by you');
    expect(of('2027-01-04').label).not.toContain('by you');
    const exam = T.stHomeStrip(p, TODAY, new Map(), name, { of: '2027-02-01' })[0];
    expect([exam.sub, exam.label]).toEqual(['Exam', expect.stringContaining('exam day')]);
  });

  it('a day with nothing on it says whether it is the exam, outside the plan, a day off or simply empty', () => {
    const p = plan({ breaks: [{ name: 'Okapi trip', start: '2027-01-11', end: '2027-01-12' }] });
    const words = (d: string) => T.stHomeNoneWords(T.stDayEffective(p, d), [], p);
    expect(words('2027-02-01')).toBe('The exam. Nothing else is planned.');
    expect(words('2027-02-03')).toBe('Not a day of the plan. Nothing is planned.');
    expect(words('2027-01-11')).toBe('A day off: Okapi trip. Nothing is planned.');
    expect(words('2027-01-10')).toBe('A day off. Nothing is planned.');
    expect(words('2027-01-06')).toBe('No tasks on this day yet.');
    expect(T.stHomeNoneWords(T.stDayEffective(p, TODAY), [task(1, TODAY)], p)).toBe('');
  });
});

describe('New Plan\'s preview', () => {
  const material = { units: [{ id: 7, name: 'Mack (1994)', pages: 30, problems: 0, hard: 0 }, { id: 8, name: 'Clark (2003)', pages: 20, problems: 0, hard: 0 }], exams: [] };
  const form = (more: Record<string, unknown> = {}) => ({ subjectId: 1, name: 'Spring', start: '2027-01-04', exam: '2027-02-01', studyDays: { Mon: 2, Thu: 2 }, timeOff: [], paperOrder: [], ...more });

  it('takes the papers in the order he chose, the rest after in their own', () => {
    expect(T.stNewPlanOrdered(material, [8]).units.map((u: any) => u.id)).toEqual([8, 7]);
    expect(T.stNewPlanOrdered(material, []).units.map((u: any) => u.id)).toEqual([7, 8]);
    const first = T.stNewPlanPreview(form({ paperOrder: [8, 7] }), material, TODAY).tasks[0];
    expect(first.paperId).toBe(8);
  });

  it('is the plan as Plan would list it: its weeks under their phases, its spare hours, and no task on his time off', () => {
    const v = T.stNewPlanPreview(form({ timeOff: [{ start: '2027-01-11', end: '2027-01-14' }] }), material, TODAY);
    expect(v.plan.breaks).toEqual([{ name: 'Time off', start: '2027-01-11', end: '2027-01-14' }]);
    expect(v.tasks.some((t: any) => t.date >= '2027-01-11' && t.date <= '2027-01-14')).toBe(false);
    expect(v.groups.flatMap((g: any) => g.weeks).map((w: any) => w.n)).toEqual([1, 2, 3, 4, 5]);
    expect(v.groups[0].heading).toMatch(/, to \d+ \w+$/);
    expect(v.words).toMatch(/^\d+(\.\d+)? h to study, \d+(\.\d+)? h of them to spare\.|^The work is/);
  });

  it('says its hours in hours and minutes, never in decimals, and lists every week to the exam\'s, the last part-week too', () => {
    const v = T.stNewPlanPreview(form({ start: '2026-12-07', exam: '2027-01-22', studyDays: { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 } }), { units: [{ id: 7, name: 'Mack (1994)', pages: 37, problems: 0, hard: 0 }], exams: [] }, '2026-12-07');
    expect(v.words).toMatch(/^\d+(\.\d\d?)? h to study(, (\d+(\.\d\d?)? h|\d+ min) of them to spare|, and the work fills them)\.$/);
    expect(T.stHoursFigure(35.98 * 60)).toBe('36 h');
    expect(T.stHoursFigure(90)).toBe('1.5 h');
    const weeks = v.groups.flatMap((g: any) => g.weeks);
    expect(weeks.map((w: any) => w.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(weeks[6].monday).toBe('2027-01-18');
  });
});
