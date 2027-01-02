// studyDayModel.test.ts — the pure part of Study's own record
// (ext/study/src/18-day-model.js): week N of M, the phase on a date, the days
// to go, what a day comes to, the hours of a week, a day's tasks in a new
// order, the tasks carried, the day closing, "so far". Every date is handed
// in: nothing here reads the clock or the machine's zone.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/study/main.js';

const { stDayMonday, stDayWeekOf, stDayWeeks, stDayPhaseOn, stDayDaysToGo, stDayEffective, stDayWeek, stDayHoursThisWeek, stDayReorder, stDayOrdAfter, stDayCarried, stDayClosed, stDayNextStudyDay, stDayPlanHours, stDaySoFar, stDayTaskFromWords, stDayWordsOfId, stDayRuleFromBlocks, stDayMinutesOf } = __testables;

// Start Wednesday 2027-01-06, exam Monday 2027-02-01. Three hours Monday to Thursday, four on Saturday.
const plan = (days: [string, any][] = []) => ({
  start: '2027-01-06', exam: '2027-02-01',
  studyDays: { Mon: 3, Tue: 3, Wed: 3, Thu: 3, Sat: 4 },
  breaks: [{ name: 'Trip', start: '2027-01-14', end: '2027-01-16' }],
  phases: [{ id: 1, name: 'Reading', start: '2027-01-06', end: '2027-01-20', ord: 1 }, { id: 2, name: 'Problems', start: '2027-01-21', end: '2027-01-31', ord: 2 }],
  days: new Map(days),
});
const task = (id: number, date: string, more: Record<string, unknown> = {}) => ({ id, date, ord: id, paperId: 0, minutesPlanned: 30, minutesDone: null, doneAt: 0, doneOn: '', ...more });

describe('where a date is in the plan', () => {
  it('says week N of M by Monday weeks, from the week of the start to the week of the exam', () => {
    expect(stDayMonday('2027-01-06')).toBe('2027-01-04');
    expect(stDayWeekOf('2027-01-06', '2027-02-01', '2027-01-06')).toEqual({ n: 1, of: 5 });
    expect(stDayWeekOf('2027-01-06', '2027-02-01', '2027-01-10')).toEqual({ n: 1, of: 5 });
    expect(stDayWeekOf('2027-01-06', '2027-02-01', '2027-01-11')).toEqual({ n: 2, of: 5 });
    expect(stDayWeekOf('2027-01-06', '2027-02-01', '2027-02-01')).toEqual({ n: 5, of: 5 });
    // Before the plan's first week there is no week; after the exam's it stays the last.
    expect(stDayWeekOf('2027-01-06', '2027-02-01', '2027-01-03')).toEqual({ n: 0, of: 5 });
    expect(stDayWeekOf('2027-01-06', '2027-02-01', '2027-03-01')).toEqual({ n: 5, of: 5 });
    expect(stDayWeekOf('', '2027-02-01', '2027-01-06')).toEqual({ n: 0, of: 0 });
  });

  it('lists the weeks with the phase each begins in', () => {
    const w = stDayWeeks('2027-01-06', '2027-02-01', plan().phases);
    expect(w.map((x: any) => [x.n, x.monday, x.phase])).toEqual([[1, '2027-01-04', 'Reading'], [2, '2027-01-11', 'Reading'], [3, '2027-01-18', 'Reading'], [4, '2027-01-25', 'Problems'], [5, '2027-02-01', '']]);
  });

  it('names the phase on a date and counts the days to go', () => {
    expect(stDayPhaseOn(plan().phases, '2027-01-20').name).toBe('Reading');
    expect(stDayPhaseOn(plan().phases, '2027-01-21').name).toBe('Problems');
    expect(stDayPhaseOn(plan().phases, '2027-02-01')).toBe(null);
    expect(stDayDaysToGo('2027-02-01', '2027-01-07')).toBe(25);
    expect(stDayDaysToGo('2027-02-01', '2027-02-01')).toBe(0);
    expect(stDayDaysToGo('2027-02-01', '2027-02-09')).toBe(0);
  });
});

describe('what a day comes to', () => {
  it('is the week rule, none in a break, none outside the plan', () => {
    expect(stDayEffective(plan(), '2027-01-07')).toEqual({ date: '2027-01-07', hours: 3, off: false, paperId: 0, pinned: false, set: false, breakName: '', inPlan: true, catchUp: false });
    expect(stDayEffective(plan(), '2027-01-08').off).toBe(true); // a Friday
    expect(stDayEffective(plan(), '2027-01-14')).toMatchObject({ hours: 0, off: true, breakName: 'Trip' });
    expect(stDayEffective(plan(), '2027-01-05')).toMatchObject({ hours: 0, inPlan: false }); // the day before the start
    expect(stDayEffective(plan(), '2027-02-01')).toMatchObject({ hours: 0, inPlan: false }); // the exam's day
  });

  it('is what he set when he set it: hours, a day off, a paper, even inside a break', () => {
    const p = plan([['2027-01-07', { hours: 5, off: false, paperId: 4, pinned: true }], ['2027-01-09', { hours: null, off: true, paperId: 0, pinned: true }], ['2027-01-15', { hours: 2, off: false, paperId: 0, pinned: true }], ['2027-01-11', { hours: null, off: false, paperId: 7, pinned: true }]]);
    expect(stDayEffective(p, '2027-01-07')).toMatchObject({ hours: 5, paperId: 4, pinned: true, set: true });
    expect(stDayEffective(p, '2027-01-09')).toMatchObject({ hours: 0, off: true });
    expect(stDayEffective(p, '2027-01-15')).toMatchObject({ hours: 2, off: false, breakName: '' });
    expect(stDayEffective(p, '2027-01-11')).toMatchObject({ hours: 3, paperId: 7 });
  });

  it('gives the week Monday to Sunday, the next study day, and the plan\'s hours', () => {
    expect(stDayWeek(plan(), '2027-01-07').map((d: any) => [d.date.slice(8), d.hours])).toEqual([['04', 0], ['05', 0], ['06', 3], ['07', 3], ['08', 0], ['09', 4], ['10', 0]]);
    expect(stDayNextStudyDay(plan(), '2027-01-13')).toBe('2027-01-18'); // over the break and the Sunday
    expect(stDayNextStudyDay(plan(), '2027-01-30')).toBe('');
    // Jan 6, 7, 9 (10) + 11, 12, 13 (9, the break takes Thu and Sat) + two whole weeks (32).
    expect(stDayPlanHours(plan())).toBe(51);
  });

  it('reads the week rule of an old plan from its blocks, in the plan he follows', () => {
    const blocks = [{ days: ['Mon', 'Tue'], standard: 2, floor: 1, stretch: 3 }, { days: ['Mon'], standard: 1, floor: 1, stretch: 1 }, { days: ['Sat'], standard: 4, floor: 4, stretch: 4, from: '2027-02-01', until: '2027-02-28' }];
    expect(stDayRuleFromBlocks(blocks, 'Standard', '2027-01-06')).toEqual({ Mon: 3, Tue: 2 });
    expect(stDayRuleFromBlocks(blocks, 'Floor', '2027-02-06')).toEqual({ Mon: 2, Tue: 1, Sat: 4 });
  });
});

describe('the hours of a week', () => {
  it('are the planned hours of its seven days and the minutes of the tasks ticked in it', () => {
    const tasks = [
      task(1, '2027-01-06', { doneAt: 5, doneOn: '2027-01-07', minutesDone: 45 }),
      task(2, '2027-01-07', { doneAt: 5, doneOn: '', minutesDone: null, minutesPlanned: 30 }),
      task(3, '2027-01-07'),
      task(4, '2027-01-02', { doneAt: 5, doneOn: '2027-01-03', minutesDone: 600 }),
      // A task of last week ticked this week counts in last week, where Plan's row of the week counts it too.
      task(5, '2027-01-02', { doneAt: 5, doneOn: '2027-01-04', minutesDone: 15 }),
    ];
    expect(stDayHoursThisWeek(plan(), tasks, '2027-01-07')).toEqual({ planned: 10, done: 1.25, minutes: 75 });
    expect(stDayMinutesOf(tasks[0])).toBe(45);
    expect(stDayMinutesOf(tasks[2])).toBe(30);
  });
});

describe('a day\'s tasks', () => {
  const day = [task(1, '2027-01-07'), task(2, '2027-01-07'), task(3, '2027-01-07')];
  it('take a new order, only the tasks whose place changed being written', () => {
    expect(stDayReorder(day, 3, 0)).toEqual([{ id: 3, ord: 1 }, { id: 1, ord: 2 }, { id: 2, ord: 3 }]);
    expect(stDayReorder(day, 2, 2)).toEqual([{ id: 3, ord: 2 }, { id: 2, ord: 3 }]);
    expect(stDayReorder(day, 1, 0)).toEqual([]);
    expect(stDayReorder(day, 1, 99)).toEqual([{ id: 2, ord: 1 }, { id: 3, ord: 2 }, { id: 1, ord: 3 }]);
    expect(stDayReorder(day, 9, 0)).toEqual([]);
    expect(stDayOrdAfter(day)).toBe(4);
    expect(stDayOrdAfter([])).toBe(1);
  });

  it('are carried while undone and dated before today, oldest first, none dropped', () => {
    const all = [task(4, '2027-01-07'), task(1, '2027-01-05'), task(2, '2027-01-06', { doneAt: 9 }), task(3, '2027-01-06'), task(5, '2027-01-08')];
    expect(stDayCarried(all, '2027-01-08').map((t: any) => t.id)).toEqual([1, 3, 4]);
    expect(stDayCarried(all, '2027-01-05')).toEqual([]);
  });

  it('close the day when every one is ticked, and never a day without tasks', () => {
    expect(stDayClosed([])).toBe(false);
    expect(stDayClosed([task(1, 'd', { doneAt: 1 }), task(2, 'd')])).toBe(false);
    expect(stDayClosed([task(1, 'd', { doneAt: 1 }), task(2, 'd', { doneAt: 2 })])).toBe(true);
  });
});

describe('so far', () => {
  it('counts a paper done when all its tasks are ticked, and the hours ticked of the plan\'s', () => {
    const papers = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, removed: true }];
    const tasks = [
      task(1, 'a', { paperId: 1, doneAt: 1, minutesDone: 60 }), task(2, 'a', { paperId: 1, doneAt: 1, minutesDone: 30 }),
      task(3, 'a', { paperId: 2, doneAt: 1, minutesDone: 30 }), task(4, 'a', { paperId: 2 }),
      task(5, 'a', { paperId: 0, doneAt: 1, minutesDone: 15 }),
    ];
    expect(stDaySoFar(plan(), papers, tasks)).toEqual({ papers: 3, papersDone: 1, hours: 51, hoursDone: 2.25, tasks: 5, tasksDone: 4 });
  });
});

describe('a task from the plan\'s words', () => {
  it('is its kind, its paper and its range; words Study does not know are kind other, kept as they are', () => {
    expect(stDayTaskFromWords('Read Mack (1994), pages 4 to 7')).toEqual({ kind: 'read', title: 'Read Mack (1994), pages 4 to 7', paper: 'Mack (1994)', from: 4, to: 7, count: 0 });
    expect(stDayTaskFromWords('Notes on Mack (1994), p. 3')).toMatchObject({ kind: 'notes', paper: 'Mack (1994)', from: 3, to: 3 });
    expect(stDayTaskFromWords('Mack (1994), problems 1 to 12')).toMatchObject({ kind: 'problems', paper: 'Mack (1994)', from: 1, to: 12 });
    expect(stDayTaskFromWords('12 mixed problems')).toMatchObject({ kind: 'mixed', paper: '', count: 12 });
    expect(stDayTaskFromWords('Practice exam: Practice Exam 1')).toMatchObject({ kind: 'exam', paper: '' });
    expect(stDayTaskFromWords('Coverage quiz 3 of 15')).toMatchObject({ kind: 'quiz', from: 3, to: 15 });
    expect(stDayTaskFromWords('  Call the tutor ')).toEqual({ kind: 'other', title: 'Call the tutor', paper: '', from: 0, to: 0, count: 0 });
  });

  it('has words again from the id of an old tick', () => {
    expect(stDayWordsOfId('read|Mack (1994)')).toBe('Read Mack (1994)');
    expect(stDayWordsOfId('notes|Mack (1994)#2')).toBe('Notes on Mack (1994)');
    expect(stDayWordsOfId('mixed')).toBe('Problems, mixed');
    expect(stDayWordsOfId('Call the tutor')).toBe('Call the tutor');
    expect(stDayTaskFromWords(stDayWordsOfId('exam|Practice Exam 1')).kind).toBe('exam');
  });
});
