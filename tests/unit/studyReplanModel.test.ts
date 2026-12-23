// studyReplanModel.test.ts — Plan's rules, the pure part
// (ext/study/src/13-replan-model.js): the week's line, what a replan moves
// and what it never does, what Undo puts back, a break's rules, a paper put
// on a day, and New Plan's phases and tasks. Every date is handed in:
// nothing here reads the clock or the machine's zone.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/study/main.js';

const { stReplanScoped, stPlanDayOfWords, stPlanChangeOf, stWeekLine, stWeekLineWords, stReplanMovable, stReplan, stReplanSnapshot, stReplanRestores, stReplanLines, stBreakOf, stBreakProblem, stBreakSpanWords, stPinPaperPicks, stNewPlanWeek, stNewPlanProblem, stNewPlanCounts, stNewPlanPhases, stNewPlanTasks, stDayEffective } = __testables;

// Monday 2027-01-04 to the exam on Monday 2027-02-01. Two hours Monday to Friday, three on Saturday.
const plan = (more: Record<string, unknown> = {}) => ({
  id: 1, start: '2027-01-04', exam: '2027-02-01',
  studyDays: { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 3 },
  breaks: [] as any[], phases: [] as any[], days: new Map<string, any>(), ...more,
});
const task = (id: number, date: string, more: Record<string, unknown> = {}) => ({ id, date, ord: 1, title: `Task ${id}`, paperId: 0, minutesPlanned: 120, minutesDone: null, doneAt: 0, doneOn: '', placedBy: 'study', pinned: false, carriedFrom: '', ...more });
const TODAY = '2027-01-06';

describe('the line of a week', () => {
  it('is the hours of its seven days less the planned minutes of its tasks not ticked', () => {
    const tasks = [task(1, '2027-01-11'), task(2, '2027-01-12'), task(3, '2027-01-13', { minutesPlanned: 240 }), task(4, '2027-01-14', { doneAt: 5, minutesDone: 200 }), task(5, '2027-01-18')];
    expect(stWeekLine(plan(), tasks, '2027-01-11')).toEqual({ hours: 13, minutes: 480, spare: 5 });
    expect(stWeekLineWords(stWeekLine(plan(), tasks, '2027-01-11'))).toBe('5 h to spare');
  });

  it('follows a break, a day he set and a day off, and says over when the work is more than the hours', () => {
    const tasks = [task(1, '2027-01-11', { minutesPlanned: 600 })];
    const p = plan({ breaks: [{ name: 'Trip', start: '2027-01-11', end: '2027-01-13' }], days: new Map([['2027-01-15', { hours: 5, off: false, paperId: 0, pinned: true }], ['2027-01-16', { hours: null, off: true, paperId: 0, pinned: true }]]) });
    // Thursday 2, Friday set to 5; Monday to Wednesday in the break, Saturday off.
    expect(stWeekLine(p, tasks, '2027-01-11')).toEqual({ hours: 7, minutes: 600, spare: -3 });
    expect(stWeekLineWords({ spare: -3 })).toBe('3 h over');
    expect(stWeekLineWords({ spare: 0 })).toBe('0 h to spare');
    // Within five minutes of its hours a week is full, not over (a minute is the rounding of its tasks' minutes).
    expect(stWeekLineWords({ spare: -1 / 60 })).toBe('0 h to spare');
    expect(stWeekLineWords({ spare: 0.75 })).toBe('45 min to spare');
    expect(stWeekLineWords({ spare: -0.5 })).toBe('30 min over');
    expect(stWeekLineWords({ spare: 2.5 })).toBe('2.5 h to spare');
    // A whole hour within the slack of one, never "35.98 h".
    expect(stWeekLineWords({ spare: 35.98 })).toBe('36 h to spare');
  });

  it('counts no hours outside the plan (before its start, from the exam on)', () => {
    expect(stWeekLine(plan({ start: '2027-01-07' }), [], '2027-01-04').hours).toBe(7);
    expect(stWeekLine(plan(), [], '2027-02-01').hours).toBe(0);
  });
});

describe('a replan', () => {
  it('may move only what Study laid down, not pinned, not ticked, not of a day gone by', () => {
    expect(stReplanMovable(task(1, TODAY), TODAY)).toBe(true);
    expect(stReplanMovable(task(1, TODAY, { placedBy: 'user', pinned: true }), TODAY)).toBe(false);
    expect(stReplanMovable(task(1, TODAY, { pinned: true }), TODAY)).toBe(false);
    expect(stReplanMovable(task(1, TODAY, { doneAt: 9 }), TODAY)).toBe(false);
    expect(stReplanMovable(task(1, '2027-01-05'), TODAY)).toBe(false);
  });

  it('takes Study\'s tasks off the days of a break onto the next days with hours and room, in their order', () => {
    const p = plan({ breaks: [{ name: 'Trip', start: '2027-01-11', end: '2027-01-13' }] });
    const tasks = [task(1, '2027-01-11'), task(2, '2027-01-12'), task(3, '2027-01-13'), task(4, '2027-01-14'), task(5, '2027-01-19')];
    const r = stReplan(p, tasks, TODAY);
    // Thursday and Friday hold one two-hour task each, Saturday three hours (one), then Monday; the task of the 19th fits where it is and stays.
    expect(r.moves.map((m: any) => [m.id, m.from, m.to])).toEqual([[1, '2027-01-11', '2027-01-14'], [2, '2027-01-12', '2027-01-15'], [3, '2027-01-13', '2027-01-16'], [4, '2027-01-14', '2027-01-18']]);
    expect(r.left).toEqual([]);
    for (const m of r.moves) expect(stDayEffective(p, m.to).hours).toBeGreaterThan(0);
  });

  it('moves nothing he placed, pinned or ticked, nothing of a day gone by, and counts his tasks against a day\'s room', () => {
    const p = plan({ breaks: [{ name: 'Trip', start: '2027-01-11', end: '2027-01-12' }] });
    const tasks = [
      task(1, '2027-01-04'),                                              // gone by, left where it is
      task(2, '2027-01-11', { placedBy: 'user', pinned: true }),         // his, on a break day: stays
      task(3, '2027-01-11', { doneAt: 3 }),                               // ticked
      task(4, '2027-01-11', { pinned: true }),                            // pinned
      task(5, '2027-01-12'),                                              // Study's, on a break day: moves
      task(6, '2027-01-13', { placedBy: 'user', pinned: true, minutesPlanned: 120 }), // his, fills Wednesday
    ];
    const r = stReplan(p, tasks, TODAY);
    expect(r.moves.map((m: any) => [m.id, m.to])).toEqual([[5, '2027-01-14']]);
  });

  it('leaves a task that fits where it is, keeps its place after what stays on the day it goes to, and never adds, drops or splits', () => {
    const tasks = [task(1, TODAY, { ord: 1 }), task(2, TODAY, { ord: 2, minutesPlanned: 90 }), task(3, '2027-01-07', { ord: 4, placedBy: 'user', pinned: true, minutesPlanned: 30 }), task(4, '2027-01-08')];
    const r = stReplan(plan(), tasks, TODAY);
    // Today holds two hours: the second task goes to Thursday, after his task there (ord 4), and Friday's stays.
    expect(r.moves).toEqual([{ id: 2, title: 'Task 2', paperId: 0, minutes: 90, from: TODAY, to: '2027-01-07', ord: 5 }]);
    expect(stReplan(plan(), [task(1, TODAY), task(2, '2027-01-07')], TODAY).moves).toEqual([]);
  });

  it('gives a task longer than any day a day of its own, and with no day with hours left says which it could not place', () => {
    const r = stReplan(plan(), [task(1, TODAY, { minutesPlanned: 600 }), task(2, TODAY, { ord: 2 })], TODAY);
    expect(r.moves.map((m: any) => [m.id, m.to])).toEqual([[2, '2027-01-07']]);
    const none = stReplan(plan({ studyDays: {} }), [task(1, TODAY)], TODAY);
    expect([none.moves.length, none.left.map((t: any) => t.id)]).toEqual([0, [1]]);
    // Past the room of every day: the last day with hours takes what is left, none on a day without hours.
    const tight = plan({ exam: '2027-01-09' });
    const many = [1, 2, 3, 4, 5].map((i) => task(i, TODAY, { ord: i }));
    const t = stReplan(tight, many, TODAY);
    expect(t.moves.map((m: any) => [m.id, m.to])).toEqual([[2, '2027-01-07'], [3, '2027-01-08'], [4, '2027-01-08'], [5, '2027-01-08']]);
  });

  it('is undone exactly: every moved task as it was, except one he has moved, pinned or removed since', () => {
    const p = plan({ breaks: [{ name: 'Trip', start: '2027-01-11', end: '2027-01-12' }] });
    const tasks = [task(1, '2027-01-11', { ord: 3, carriedFrom: '2027-01-08' }), task(2, '2027-01-12', { ord: 7 }), task(3, '2027-01-12', { ord: 8 })];
    const r = stReplan(p, tasks, TODAY);
    const snap = stReplanSnapshot(tasks, r.moves, TODAY);
    expect(snap.tasks.map((t: any) => [t.id, t.date, t.ord, t.placedBy, t.pinned, t.carriedFrom, t.to])).toEqual([[1, '2027-01-11', 3, 'study', 0, '2027-01-08', '2027-01-13'], [2, '2027-01-12', 7, 'study', 0, '', '2027-01-14'], [3, '2027-01-12', 8, 'study', 0, '', '2027-01-15']]);
    const after = [task(1, '2027-01-13'), task(2, '2027-01-20', { placedBy: 'user', pinned: true })];
    // Task 2 he moved on: it stays his. Task 3 he removed. Task 1 goes back.
    expect(stReplanRestores(snap, after)).toEqual([{ id: 1, date: '2027-01-11', ord: 3, placedBy: 'study', pinned: 0, carriedFrom: '2027-01-08' }]);
    expect(stReplanRestores(null, after)).toEqual([]);
  });

  it('names each move with the day it is on and the day it goes to', () => {
    expect(stReplanLines([{ id: 4, title: 'Read Venter (1998), pages 1 to 7', from: '2027-01-11', to: '2027-01-14' }])).toEqual([{ id: 4, title: 'Read Venter (1998), pages 1 to 7', from: 'Monday 11 January', to: 'Thursday 14 January' }]);
  });
});

describe('a break', () => {
  it('is refused in words when it ends before it starts, has no dates, or is outside the plan', () => {
    expect(stBreakOf({ name: '  Okapi   trip ', start: '2027-01-11', end: '2027-01-13' })).toEqual({ name: 'Okapi trip', start: '2027-01-11', end: '2027-01-13' });
    expect(stBreakOf({ start: '2027-01-11', end: 'soon' })).toEqual({ name: 'Break', start: '2027-01-11', end: '' });
    expect(stBreakProblem({ start: '2027-01-11', end: '2027-01-13' }, plan())).toEqual({ words: '', field: '' });
    expect(stBreakProblem({ start: '2027-01-13', end: '2027-01-11' }, plan())).toEqual({ words: 'The break ends before it starts. The last day must be on or after the first day.', field: 'end' });
    expect(stBreakProblem({ start: '', end: '2027-01-11' }, plan()).field).toBe('start');
    expect(stBreakProblem({ start: '2027-01-11', end: '11 Jan' }, plan()).field).toBe('end');
    expect(stBreakProblem({ start: '2027-03-01', end: '2027-03-02' }, plan()).words).toBe('The break is outside the plan, which runs 4 January 2027 to 31 January 2027.');
    // One day, and a break that runs past the plan's end, are good.
    expect(stBreakProblem({ start: '2027-01-30', end: '2027-02-03' }, plan()).words).toBe('');
  });

  it('says its days', () => {
    expect([stBreakSpanWords('2027-01-11', '2027-01-13'), stBreakSpanWords('2026-12-30', '2027-01-02'), stBreakSpanWords('2027-01-11', '2027-01-11')]).toEqual(['11 to 13 January', '30 December to 2 January', '11 January']);
  });
});

describe('a paper put on a day', () => {
  const paper = { id: 7, name: 'Goldfarb (2010)' };
  it('makes its tasks on the day his', () => {
    const tasks = [task(1, '2027-01-14', { paperId: 7 }), task(2, '2027-01-14', { paperId: 7, doneAt: 4 }), task(3, '2027-01-14', { paperId: 2 }), task(4, '2027-01-18', { paperId: 7 })];
    expect(stPinPaperPicks(plan(), tasks, '2027-01-14', paper, TODAY)).toEqual({ pin: [1], move: [], add: null });
  });

  it('with none there brings the paper\'s next work Study laid down, in its order, to fill the day\'s hours', () => {
    const tasks = [task(1, '2027-01-18', { paperId: 7, minutesPlanned: 60 }), task(2, '2027-01-19', { paperId: 7, minutesPlanned: 60 }), task(3, '2027-01-20', { paperId: 7, minutesPlanned: 60 }), task(4, '2027-01-12', { paperId: 7, placedBy: 'user', pinned: true }), task(5, '2027-01-05', { paperId: 7 })];
    expect(stPinPaperPicks(plan(), tasks, '2027-01-14', paper, TODAY)).toEqual({ pin: [], move: [1, 2], add: null });
    // One task at least, however long.
    expect(stPinPaperPicks(plan(), [task(1, '2027-01-18', { paperId: 7, minutesPlanned: 500 })], '2027-01-14', paper, TODAY).move).toEqual([1]);
  });

  it('with no work of the paper to bring makes a task for it', () => {
    expect(stPinPaperPicks(plan(), [task(1, '2027-01-18', { paperId: 2 })], '2027-01-14', paper, TODAY)).toEqual({ pin: [], move: [], add: { title: 'Work on Goldfarb (2010)', kind: 'other', paperId: 7, minutes: 120 } });
    expect(stPinPaperPicks(plan(), [], '2027-01-14', null, TODAY)).toEqual({ pin: [], move: [], add: null });
  });
});

describe('New Plan', () => {
  it('refuses an exam on or before the start, a date that is none, no name and a week with no hours', () => {
    const good = { name: 'Spring', start: '2027-01-04', exam: '2027-02-01', studyDays: { Mon: 2 } };
    expect(stNewPlanProblem(good)).toEqual({ words: '', field: '' });
    expect(stNewPlanProblem({ ...good, exam: '2027-01-04' })).toEqual({ words: 'The exam date must be after the start date.', field: 'exam' });
    expect(stNewPlanProblem({ ...good, exam: '2027-01-03' }).field).toBe('exam');
    expect(stNewPlanProblem({ ...good, exam: 'April' }).field).toBe('exam');
    expect(stNewPlanProblem({ ...good, start: '' }).field).toBe('start');
    expect(stNewPlanProblem({ ...good, name: ' ' }).field).toBe('name');
    expect(stNewPlanProblem({ ...good, studyDays: { Mon: 0, Tue: '' } }).field).toBe('week');
    expect(stNewPlanWeek({ Mon: '2', Tue: 1.5, Wed: 0, Thu: -1, Fri: 'x', Sat: 30 })).toEqual({ Mon: 2, Tue: 1.5, Sat: 24 });
  });

  it('counts what the subject holds', () => {
    expect(stNewPlanCounts({ units: [{ pages: 30, problems: 8, hard: 1 }, { pages: 7.9, problems: 0 }], exams: ['Fall 2019'] })).toEqual({ pages: 37, problems: 8, hard: 2, exams: 1 });
    expect(stNewPlanCounts()).toEqual({ pages: 0, problems: 0, hard: 0, exams: 0 });
  });

  it('gives the kinds of work the subject holds a run of days each, in order, with no day between two phases', () => {
    const phases = stNewPlanPhases(plan(), { pages: 100, problems: 20, hard: 5, exams: 2 });
    expect(phases.map((p: any) => p.work)).toEqual(['Read', 'Notes', 'Problems', 'Mixed', 'Hard Ones', 'Practice Exams']);
    expect(phases[0].start).toBe('2027-01-04');
    expect(phases[phases.length - 1].end).toBe('2027-01-31');
    for (let i = 1; i < phases.length; i++) expect(phases[i].start > phases[i - 1].end).toBe(true);
    for (const p of phases) expect(p.start <= p.end).toBe(true);
    // More to do, more days: reading 100 pages at 6 minutes outlasts 5 hard problems at 15.
    const len = (p: any) => (new Date(p.end).getTime() - new Date(p.start).getTime());
    expect(len(phases[0])).toBeGreaterThan(len(phases[4]));
    expect(stNewPlanPhases(plan(), { pages: 0, problems: 0, hard: 0, exams: 0 })).toEqual([{ name: 'Study', work: '', items: 0, start: '2027-01-04', end: '2027-01-31' }]);
    expect(stNewPlanPhases(plan({ studyDays: {} }), { pages: 10 })).toEqual([]);
  });

  it('gives a series of quizzes a tool holds its own phase, second to last, one quiz to a day', () => {
    const units = [{ id: 11, name: 'Mack (1994)', pages: 30, problems: 12, hard: 2 }];
    // No tool holds quizzes: nothing of them in the counts or the plan.
    expect(stNewPlanCounts({ units, exams: ['Fall 2019'], quizzes: null }).quizzes).toBeUndefined();
    // Quizzes are made of problems: a subject with none gets no quizzes.
    expect(stNewPlanCounts({ units: [{ pages: 10 }], exams: [], quizzes: { of: 15, items: 0 } }).quizzes).toBeUndefined();
    const counts = stNewPlanCounts({ units, exams: ['Fall 2019'], quizzes: { of: 4, items: 6 } });
    expect(counts.quizzes).toBe(4);
    const p = plan();
    const phases = stNewPlanPhases(p, counts);
    expect(phases.map((x: any) => x.work)).toEqual(['Read', 'Notes', 'Problems', 'Mixed', 'Hard Ones', 'Quizzes', 'Practice Exams']);
    expect(phases[5]).toMatchObject({ name: 'Coverage quizzes', items: 4 });
    const tasks = stNewPlanTasks(p, phases, { units, exams: ['Fall 2019'] });
    const quizzes = tasks.filter((t: any) => t.kind === 'quiz');
    expect(quizzes.map((t: any) => t.title)).toEqual(['Coverage quiz 1 of 4', 'Coverage quiz 2 of 4', 'Coverage quiz 3 of 4', 'Coverage quiz 4 of 4']);
    expect(quizzes.every((t: any) => t.phase === 5 && t.date >= phases[5].start && t.date <= phases[5].end)).toBe(true);
    // A bigger quiz is given more of the plan: six problems at ten minutes against sixty.
    const len = (x: any) => new Date(x.end).getTime() - new Date(x.start).getTime();
    const big = stNewPlanPhases(p, stNewPlanCounts({ units, exams: ['Fall 2019'], quizzes: { of: 4, items: 30 } }));
    expect(len(big[5])).toBeGreaterThan(len(phases[5]));
  });

  it('lays each paper\'s pages on the days with hours once, in order, and shares a day\'s hours among its tasks', () => {
    const p = plan({ exam: '2027-01-18' });
    const units = [{ id: 11, name: 'Mack (1994)', pages: 30 }, { id: 12, name: 'Venter (1998)', pages: 7 }];
    const phases = stNewPlanPhases(p, stNewPlanCounts({ units, exams: [] }));
    const tasks = stNewPlanTasks(p, phases, { units, exams: [] });
    const reads = tasks.filter((t: any) => t.kind === 'read' && t.paperId === 11);
    let next = 1;
    for (const t of reads) { expect(t.from).toBe(next); expect(t.to >= t.from).toBe(true); next = t.to + 1; }
    expect(next).toBe(31);
    for (const t of tasks) expect(stDayEffective(p, t.date).hours).toBeGreaterThan(0);
    // No Sunday (no hours), and each day's tasks come to the day's hours.
    const by = new Map<string, number>();
    for (const t of tasks) by.set(t.date, (by.get(t.date) || 0) + t.minutes);
    for (const [date, m] of by) expect(Math.abs(m - stDayEffective(p, date).hours * 60)).toBeLessThanOrEqual(tasks.filter((t: any) => t.date === date).length);
    expect(tasks.filter((t: any) => t.kind === 'notes').length).toBeGreaterThan(0);
    expect(tasks.map((t: any) => t.phase).every((i: number) => i >= 0 && i < phases.length)).toBe(true);
    expect(tasks[0]).toMatchObject({ date: '2027-01-04', ord: 1, kind: 'read', paperId: 11, from: 1 });
  });
});

describe('a replan keeps plan order to the last day', () => {
  it('never puts a task before one ahead of it: with no room ahead, the last day with hours takes it over its hours', () => {
    // Saturday 30 January, the last day with hours (3 h), holds A then B, two hours each: A fits, B does not.
    const r = stReplan(plan(), [task(1, '2027-01-30', { ord: 1 }), task(2, '2027-01-30', { ord: 2 })], '2027-01-28');
    expect(r.moves).toEqual([]);
    // From the exam day, A goes back to Saturday, and B after it there, not before it on Friday.
    const r2 = stReplan(plan(), [task(1, '2027-02-01', { ord: 1 }), task(2, '2027-02-01', { ord: 2 })], '2027-01-28');
    expect(r2.moves.map((m: any) => [m.id, m.to])).toEqual([[1, '2027-01-30'], [2, '2027-01-30']]);
    expect(r2.moves[0].ord).toBeLessThan(r2.moves[1].ord);
  });
});

describe('a replan asked for part of the plan (the assistant)', () => {
  it('from a day on: tasks before that day stay where they are, even over their hours', () => {
    // Thursday 7 holds four hours on a two-hour day, and so does Monday 11.
    const tasks = [task(1, '2027-01-07'), task(2, '2027-01-07', { ord: 2 }), task(3, '2027-01-11'), task(4, '2027-01-11', { ord: 2 })];
    expect(stReplan(plan(), tasks, TODAY).moves.map((m: any) => m.id)).toContain(2);
    const r = stReplanScoped(plan(), tasks, TODAY, { from: '2027-01-11' });
    expect(r.moves.map((m: any) => [m.id, m.from, m.to])).toEqual([[4, '2027-01-11', '2027-01-12']]);
    // Asked from a day on, none of them goes before that day, even with room there.
    const early = [task(1, '2027-01-11'), task(2, '2027-01-11', { ord: 2 }), task(3, '2027-01-11', { ord: 3 })];
    const full = plan({ days: new Map(['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-25', '2027-01-26', '2027-01-27', '2027-01-28', '2027-01-29', '2027-01-30'].map((d) => [d, { hours: null, off: true, paperId: 0, pinned: true }])) });
    expect(stReplanScoped(full, early, TODAY, { from: '2027-01-11' }).moves.every((m: any) => m.to >= '2027-01-11')).toBe(true);
    // No scope is the replan as it is.
    expect(stReplanScoped(plan(), tasks, TODAY).moves).toEqual(stReplan(plan(), tasks, TODAY).moves);
  });

  it('one day to another: only Study\'s own tasks not ticked go, in plan order, before the later tasks of Study there', () => {
    const tasks = [
      task(1, '2027-01-07'), task(2, '2027-01-07', { ord: 2, placedBy: 'user' }), task(3, '2027-01-07', { ord: 3, pinned: true }),
      task(4, '2027-01-07', { ord: 4, doneAt: 9 }), task(5, '2027-01-07', { ord: 5, minutesPlanned: 30 }),
      task(6, '2027-01-09', { ord: 1, placedBy: 'user' }), task(7, '2027-01-09', { ord: 2 }),
    ];
    const r = stReplanScoped(plan(), tasks, TODAY, { day: '2027-01-07', to: '2027-01-09' });
    expect(r.moves.map((m: any) => [m.id, m.to])).toEqual([[1, '2027-01-09'], [5, '2027-01-09']]);
    // After his task (ord 1), before Study's task 7 (ord 2), and in their own order.
    expect(r.moves[0].ord).toBeGreaterThan(1);
    expect(r.moves[1].ord).toBeGreaterThan(r.moves[0].ord);
    expect(r.moves[1].ord).toBeLessThan(2);
    // Saturday has 3 h; it would hold 2 + 2 + 2 + 0.5 h: 3.5 h over.
    expect(r.over).toBe(210);
    // Undo's snapshot is the replan's own: each goes back to its day and place.
    const snap = stReplanSnapshot(tasks, r.moves, TODAY);
    const after = tasks.map((t) => { const m = r.moves.find((x: any) => x.id === t.id); return m ? { ...t, date: m.to, ord: m.ord } : t; });
    expect(stReplanRestores(snap, after).map((t: any) => [t.id, t.date, t.ord])).toEqual([[1, '2027-01-07', 1], [5, '2027-01-07', 5]]);
  });

  it('one day to another moves nothing from a day gone by, to the same day, or without both days', () => {
    const tasks = [task(1, '2027-01-05'), task(2, '2027-01-07')];
    expect(stReplanScoped(plan(), tasks, TODAY, { day: '2027-01-05', to: '2027-01-08' }).moves).toEqual([]);
    expect(stReplanScoped(plan(), tasks, TODAY, { day: '2027-01-07', to: '2027-01-07' }).moves).toEqual([]);
    expect(stReplanScoped(plan(), tasks, TODAY, { day: '2027-01-07', to: '2027-01-08' }).over).toBe(0);
  });
});

describe('a day as the assistant names it', () => {
  // TODAY is Wednesday 6 January 2027.
  it('takes a date, today, tomorrow and a weekday (the coming one, today among them)', () => {
    expect(stPlanDayOfWords('2027-01-14', TODAY)).toBe('2027-01-14');
    expect(stPlanDayOfWords(' Today ', TODAY)).toBe('2027-01-06');
    expect(stPlanDayOfWords('tomorrow', TODAY)).toBe('2027-01-07');
    expect(stPlanDayOfWords('Thursday', TODAY)).toBe('2027-01-07');
    expect(stPlanDayOfWords('wed', TODAY)).toBe('2027-01-06');
    expect(stPlanDayOfWords('Monday', TODAY)).toBe('2027-01-11');
    expect(stPlanDayOfWords('next monday', TODAY)).toBe('2027-01-18');
  });

  it('is nothing for what is not a day', () => {
    expect(stPlanDayOfWords('thurs', TODAY)).toBe('2027-01-07');
    for (const w of ['', 'soon', '2027-02-30', 'the weekend', 'mo', null, 14, '2027-01-14 to 2027-01-20']) expect(stPlanDayOfWords(w as any, TODAY)).toBe('');
  });
});

describe('a setting the assistant asks to change, said before it is saved', () => {
  const tasks = [task(1, '2027-01-07'), task(2, '2027-01-08')];

  it('a day\'s hours: what it would be, what it is, its tasks staying, and the hours to spare before and after', () => {
    const v = stPlanChangeOf(plan(), tasks, { kind: 'day', date: '2027-01-07', hours: 1 }, TODAY);
    expect(v.problem).toBe('');
    expect(v.button).toBe('Set Hours');
    expect(v.same).toBe(false);
    expect(v.words).toContain('Thursday 7 January would have 1 h, set by you; it has 2 h now.');
    expect(v.words).toContain('Its task not ticked stays on it until you move it.');
    // 6 January to 31 January: 18 weekdays at 2 h and 4 Saturdays at 3 h is 48 h; 4 h of work.
    expect(v.words).toContain('No task moves. Now: 44 h to spare of the 48 h left to the exam. After: 43 h to spare of the 47 h left to the exam.');
  });

  it('no hours is a day off; the same hours change nothing; a day outside the plan is refused', () => {
    const off = stPlanChangeOf(plan(), tasks, { kind: 'day', date: '2027-01-07', hours: 0 }, TODAY);
    expect(off.button).toBe('Take Day Off');
    expect(off.words).toContain('Thursday 7 January would be a day off');
    expect(stPlanChangeOf(plan(), tasks, { kind: 'day', date: '2027-01-07', hours: 2 }, TODAY).same).toBe(true);
    // A Sunday has no hours in this plan: a day off there changes nothing, and is not said to.
    expect(stPlanChangeOf(plan(), tasks, { kind: 'day', date: '2027-01-10', hours: 0 }, TODAY).same).toBe(true);
    expect(stPlanChangeOf(plan(), tasks, { kind: 'day', date: '2027-02-01', hours: 2 }, TODAY).problem).not.toBe('');
    expect(stPlanChangeOf(plan(), tasks, { kind: 'day', date: '2027-01-07', hours: 30 }, TODAY).problem).toBe('Give the hours as a number from 0 to 24.');
  });

  it('a weekday\'s hours and the exam date, each with its problem in words', () => {
    const w = stPlanChangeOf(plan(), tasks, { kind: 'weekday', day: 'Sun', hours: 4 }, TODAY);
    expect(w.words).toContain('Sundays would have 4 h; they have none now.');
    expect(w.words).toContain('After: 60 h to spare of the 64 h left to the exam.');
    expect(stPlanChangeOf(plan(), tasks, { kind: 'weekday', day: '', hours: 4 }, TODAY).problem).toBe('Give a day of the week, for example Thursday.');
    const e = stPlanChangeOf(plan(), tasks, { kind: 'exam', exam: '2027-01-08' }, TODAY);
    expect(e.button).toBe('Set Exam Date');
    expect(e.words).toContain('The exam would be on Friday 8 January 2027; it is on Monday 1 February 2027 now. 1 task would then be on the exam\'s day or after it');
    expect(stPlanChangeOf(plan(), tasks, { kind: 'exam', exam: '2027-01-04' }, TODAY).problem).toContain('must be after the plan starts');
    expect(stPlanChangeOf(plan(), tasks, { kind: 'exam', exam: '2027-02-01' }, TODAY).same).toBe(true);
  });
});
