// studyToday.test.ts — Today (ext/study/src/18-today-model.js): where today is
// in the plan, the tasks left from the days before, what a task opens.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/study/main.js';

const { stTodayWhere, stTodayCarry, stTodayMovedTo, stTodayMinutes, stTodayTarget, stTodayParts, stTodayMarkKey, stTodayIdsOf } = __testables;
const day = (date: string, planned = 3, type = 'Study') => ({ date, planned, type });

describe('where today is in the plan', () => {
  it('counts weeks from the start\'s week and the day among this week\'s study days', () => {
    // Start Wednesday Dec 23 2026; today Thursday Jan 7 2027 (week 3); Tuesday Jan 5 is a rest day.
    const days = [day('2027-01-04'), day('2027-01-05', 0, 'Rest'), day('2027-01-06'), day('2027-01-07')];
    expect(stTodayWhere('2026-12-23', days, '2027-01-07')).toEqual({ week: 3, day: 3, study: true });
    expect(stTodayWhere('2026-12-23', days, '2027-01-05')).toEqual({ week: 3, day: 0, study: false });
    expect(stTodayWhere('2027-02-01', days, '2027-01-07')).toEqual({ week: 0, day: 0, study: false });
  });
});

describe('tasks left from the days before', () => {
  it('lists the unticked tasks of every day before, oldest first, however long ago (they stay until ticked or moved)', () => {
    const days = [day('2026-12-30'), day('2027-01-05'), day('2027-01-06'), day('2027-01-07')];
    const tasks = new Map([['2026-12-30', 'Read A, p. 1'], ['2027-01-05', 'Read A, pages 2 to 3; Read B, p. 1'], ['2027-01-06', 'Notes on A'], ['2027-01-07', 'Read C']]);
    const marks = new Set([stTodayMarkKey(9, '2027-01-05', 'read|A')]);
    expect(stTodayCarry(9, days, tasks, marks, '2027-01-07')).toEqual([{ date: '2026-12-30', task: 'Read A, p. 1', id: 'read|A' }, { date: '2027-01-05', task: 'Read B, p. 1', id: 'read|B' }, { date: '2027-01-06', task: 'Notes on A', id: 'notes|A' }]);
  });
});

describe('what a task opens', () => {
  it('reads the plan\'s own words', () => {
    expect(stTodayParts('Read A, p. 1; Notes on B')).toEqual(['Read A, p. 1', 'Notes on B']);
    expect(stTodayTarget('Read Venter (1998), pages 4 to 7')).toEqual({ kind: 'read', unit: 'Venter (1998)', page: 4 });
    expect(stTodayTarget('Read Mack (1994), p. 8')).toEqual({ kind: 'read', unit: 'Mack (1994)', page: 8 });
    expect(stTodayTarget('Read Clark (2003), continued')).toEqual({ kind: 'read', unit: 'Clark (2003)', page: 1 });
    expect(stTodayTarget('Notes on Mack (1994), pages 1 to 9')).toEqual({ kind: 'notes', unit: 'Mack (1994)', page: 0 });
    expect(stTodayTarget('Practice exam: Practice Exam 1')).toEqual({ kind: 'exam', unit: 'Practice Exam 1', page: 0 });
    expect(stTodayTarget('Mack (1994), problems 1 to 12')).toEqual({ kind: 'problems', unit: 'Mack (1994)', page: 0, from: 1, to: 12 });
    expect(stTodayTarget('Mack (1994), problem 5')).toEqual({ kind: 'problems', unit: 'Mack (1994)', page: 0, from: 5, to: 5 });
    expect(stTodayTarget('Problems on Goldfarb (2010), continued')).toEqual({ kind: 'problems', unit: 'Goldfarb (2010)', page: 0 });
    expect(stTodayTarget('12 mixed problems')).toEqual({ kind: 'mixed', unit: '', page: 0, count: 12 });
    expect(stTodayTarget('The hard ones')).toEqual({ kind: 'hard', unit: '', page: 0 });
    expect(stTodayTarget('Coverage quiz 3 of 15')).toEqual({ kind: 'quiz', unit: '', page: 0, index: 3, of: 15 });
    expect(stTodayTarget('Something else')).toBe(null);
  });
});

describe('a task moved to another day', () => {
  it('is not carried while its new day is today or later, is listed on that day, and is carried with that day\'s mark once it too is gone', () => {
    const days = [day('2027-01-05'), day('2027-01-06'), day('2027-01-07')];
    const tasks = new Map([['2027-01-05', 'Read A, p. 1; Read B, p. 1'], ['2027-01-06', 'Read C']]);
    const moves = new Map([[stTodayMarkKey(9, '2027-01-05', 'read|B'), '2027-01-07']]);
    expect(stTodayCarry(9, days, tasks, new Set(), '2027-01-07', moves)).toEqual([{ date: '2027-01-05', task: 'Read A, p. 1', id: 'read|A' }, { date: '2027-01-06', task: 'Read C', id: 'read|C' }]);
    expect(stTodayMovedTo(9, days, tasks, moves, '2027-01-07')).toEqual([{ date: '2027-01-05', task: 'Read B, p. 1', id: 'read|B' }]);
    expect(stTodayCarry(9, days, tasks, new Set(), '2027-01-08', moves)).toEqual([{ date: '2027-01-05', task: 'Read A, p. 1', id: 'read|A' }, { date: '2027-01-06', task: 'Read C', id: 'read|C' }, { date: '2027-01-05', task: 'Read B, p. 1', id: 'read|B', shown: '2027-01-07' }]);
  });
});

describe('a task\'s minutes', () => {
  it('shares the day\'s planned hours by the size of each task, so the day\'s tasks come to its hours', () => {
    expect(stTodayMinutes(['Read A, pages 1 to 6', 'Read B, pages 1 to 3'], 1.5)).toEqual([60, 30]);
    expect(stTodayMinutes(['Practice exam: PE 1'], 3)).toEqual([180]);
    // A part named whole counts as the average of the sized ones.
    expect(stTodayMinutes(['Read A, pages 1 to 4', 'Read B', 'Read C, p. 9'], 2)).toEqual([64, 40, 16]);
    expect(stTodayMinutes(['12 mixed problems'], 0)).toEqual([0]);
    expect(stTodayMinutes([], 3)).toEqual([]);
  });
});

describe('a tick', () => {
  it('outlives a range or a count the plan moves, not a change of the work, and two parts of one day are two ticks', () => {
    const ids = (t: string) => stTodayIdsOf(stTodayParts(t));
    expect(ids('8 hard problems')).toEqual(ids('6 hard problems'));
    expect(ids('Read Mack (1994), pages 1 to 12')).toEqual(ids('Read Mack (1994), pages 1 to 9'));
    expect(ids('Read Mack (1994), pages 1 to 9')).not.toEqual(ids('Notes on Mack (1994), pages 1 to 9'));
    expect(ids('Read Mack (1994), pages 1 to 3; Read Mack (1994), pages 7 to 12')).toEqual(['read|Mack (1994)', 'read|Mack (1994)#2']);
    expect(stTodayMarkKey(1, '2027-01-04', 'read|A')).not.toBe(stTodayMarkKey(1, '2027-01-05', 'read|A'));
  });
});
