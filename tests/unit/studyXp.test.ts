// studyXp.test.ts — Study's XP, the pure part (ext/study/src/18-xp-model.js):
// what a problem, a card, a question turned around and a full day earn, on
// the scale he picked (10, 2, 10, 25; 300 a level). Every date is handed in.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/study/main.js';

const { stXpOf, stXpTurned, stXpFullDays, stXpRow, ST_XP, stHomeSoFar } = __testables;

// Monday 2027-01-04 to the exam on Monday 2027-02-01. Two hours Monday to Friday; the weekend is rest.
const plan = (more: Record<string, unknown> = {}) => ({
  id: 1, start: '2027-01-04', exam: '2027-02-01', studyDays: { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2 },
  breaks: [{ name: 'Trip', start: '2027-01-11', end: '2027-01-12' }], days: new Map(), ...more,
});
const row = (day: string, kind: string, minutes: number, items = 0, right: number | null = null) => ({ day, kind, minutes, items, right });

describe('Study XP', () => {
  it('is on the scale he picked', () => {
    expect(ST_XP).toEqual({ problem: 10, turned: 10, card: 2, fullDay: 25, level: 300 });
  });

  it('a question counts as turned once it is answered right after an answer that was not', () => {
    const m = (questionId: number, result: string, at: number) => ({ questionId, result, at });
    expect(stXpTurned([m(1, 'wrong', 1), m(1, 'right', 2)])).toBe(1);
    expect(stXpTurned([m(1, 'partly', 1), m(1, 'right', 2)])).toBe(1);
    // Right from the start, or never right, is not a turn; nor is right before the miss.
    expect(stXpTurned([m(1, 'right', 1), m(1, 'right', 2)])).toBe(0);
    expect(stXpTurned([m(1, 'wrong', 1), m(1, 'wrong', 2)])).toBe(0);
    expect(stXpTurned([m(1, 'right', 1), m(1, 'wrong', 2)])).toBe(0);
    // Once a question, however often it turns; the order handed in does not matter.
    expect(stXpTurned([m(1, 'right', 4), m(1, 'wrong', 3), m(1, 'right', 2), m(1, 'wrong', 1), m(2, 'right', 9), m(2, 'wrong', 5)])).toBe(2);
    expect(stXpTurned([])).toBe(0);
  });

  it('a full day is a study day whose logged minutes reach the day\'s hours; rest days and breaks are neither earned nor missed', () => {
    const log = [
      row('2027-01-04', 'Reading', 70), row('2027-01-04', 'Problems', 50, 5), // Monday: 120 of 120
      row('2027-01-05', 'Reading', 119), // Tuesday: one minute short
      row('2027-01-09', 'Reading', 300), // Saturday: a rest day
      row('2027-01-11', 'Reading', 300), // in the break
      row('2027-03-01', 'Reading', 300), // after the exam
    ];
    expect(stXpFullDays(log, plan())).toBe(1);
    // A day he gave its own hours is judged by those.
    expect(stXpFullDays(log, plan({ days: new Map([['2027-01-05', { hours: 1, off: false }]]) }))).toBe(2);
    expect(stXpFullDays(log, plan({ days: new Map([['2027-01-04', { hours: null, off: true }]]) }))).toBe(0);
  });

  it('adds up problems worked, cards kept, questions turned and full days, and says the level', () => {
    const log = [
      row('2027-01-04', 'Problems', 120, 12), // 120 XP, and a full day: 25
      row('2027-01-05', 'Cards', 30, 40, 31), // 31 kept: 62
      row('2027-01-06', 'Cards', 10, 20), // no count of right ones: nothing is guessed
      row('2027-01-06', 'Reading', 20, 9), // reading earns by the day only
    ];
    const marks = [{ questionId: 7, result: 'wrong', at: 1 }, { questionId: 7, result: 'right', at: 2 }]; // 10
    const x = stXpOf({ log, marks, plan: plan() });
    expect(x.parts).toEqual({ problems: 12, cards: 31, turned: 1, fullDays: 1 });
    expect(x.xp).toBe(120 + 62 + 10 + 25);
    expect(x).toMatchObject({ level: 1, into: 217, toNext: 83 });
    // 300 a level.
    const big = stXpOf({ log: [row('2027-01-04', 'Problems', 10, 65)], plan: null });
    expect(big).toMatchObject({ xp: 650, level: 3, into: 50, toNext: 250 });
    expect(stXpOf()).toMatchObject({ xp: 0, level: 1, toNext: 300 });
  });

  it('is a row of So far once any is earned, with what earned it in words', () => {
    expect(stXpRow(stXpOf())).toBeNull();
    const x = stXpOf({ log: [row('2027-01-04', 'Problems', 120, 1), row('2027-01-05', 'Cards', 5, 3, 2)], marks: [], plan: plan() });
    expect(stXpRow(x)).toEqual({ label: 'Level 1', figure: '39 XP, 261 to Level 2', part: 39 / 300, note: '1 problem worked, 2 cards kept, 1 full day' });
    const soFar = { papers: 2, papersDone: 1, hours: 10, hoursDone: 4, xp: x };
    expect(stHomeSoFar(soFar).map((r: { label: string }) => r.label)).toEqual(['Papers', 'Hours', 'Level 1']);
    expect(stHomeSoFar({ ...soFar, xp: null }).map((r: { label: string }) => r.label)).toEqual(['Papers', 'Hours']);
  });
});
