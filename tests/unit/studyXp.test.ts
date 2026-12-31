// studyXp.test.ts — Study's XP, the pure part (ext/study/src/18-xp-model.js):
// what a problem, a card, a question turned around and a full day earn, on
// the scale he picked (10 and 5 more when Easy, 2, 10, 25; 300 a level). Every date is handed in.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/study/main.js';

const { stXpOf, stXpTurned, stXpFullDays, stXpRow, stXpLogged, stXpCents, stRewardFacts, ST_REWARDS, stSheetXpOf, stStudiedByDay, ST_XP, stHomeSoFar } = __testables;

// Monday 2027-01-04 to the exam on Monday 2027-02-01. Two hours Monday to Friday; the weekend is rest.
const plan = (more: Record<string, unknown> = {}) => ({
  id: 1, start: '2027-01-04', exam: '2027-02-01', studyDays: { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2 },
  breaks: [{ name: 'Trip', start: '2027-01-11', end: '2027-01-12' }], days: new Map(), ...more,
});
const row = (day: string, kind: string, minutes: number, items = 0, right: number | null = null) => ({ day, kind, minutes, items, right });

describe('Study XP', () => {
  it('is on the scale he picked', () => {
    expect(ST_XP).toEqual({ problem: 10, easy: 5, turned: 10, card: 2, fullDay: 25, level: 300 });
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
    const studied = stStudiedByDay(log);
    expect(stXpFullDays(studied, plan())).toEqual(['2027-01-04']);
    // A day he gave its own hours is judged by those.
    expect(stXpFullDays(studied, plan({ days: new Map([['2027-01-05', { hours: 1, off: false }]]) }))).toHaveLength(2);
    expect(stXpFullDays(studied, plan({ days: new Map([['2027-01-04', { hours: null, off: true }]]) }))).toEqual([]);
  });

  it('is one sum: problems with their Easy ones, cards kept, questions turned, full days, rewards and the earlier sum; 300 a level, no cap', () => {
    const work = [1, 2, 3].map((id) => ({ questionId: id, rating: id === 1 ? 'easy' : 'hard', updatedAt: 10, workedAt: 5 }));
    const sheet = stSheetXpOf({ work, fixed: 50, rewards: [{ xp: 25 }], cashOuts: [{ at: 1, xp: 40 }] });
    const x = stXpOf({ sheet, logged: 3, cards: 31, turned: 1, fullDays: 1 });
    expect(x.parts).toEqual({ problems: 3, easy: 1, cards: 31, turned: 1, fullDays: 1, rewards: 25, fixed: 50 });
    // The three problems the log counts too are the same three: they earn once.
    expect(x.xp).toBe(35 + 62 + 10 + 25 + 25 + 50);
    expect(x).toMatchObject({ level: 1, into: 207, toNext: 93, cashedXp: 40, left: 167 });
    expect(stXpOf({ logged: 1200 })).toMatchObject({ xp: 12000, level: 41, into: 0 });
    expect(stXpOf()).toMatchObject({ xp: 0, level: 1, toNext: 300, left: 0 });
  });

  it('is never less than what either sum gave before', () => {
    // Problems only the work log knows (a tool whose record is not here) earn as they did.
    const sheet = stSheetXpOf({ work: [{ questionId: 1, rating: 'easy', updatedAt: 1 }] });
    expect(stXpOf({ sheet, logged: 5 }).xp).toBe(50);
    expect(stXpOf({ sheet, logged: 1 }).xp).toBe(15);
    expect(stXpLogged([{ kind: 'Problems', items: 4 }, { kind: 'cards', items: 9, right: 7 }, { kind: 'Cards', items: 3, right: null }], 'cards', 'right')).toBe(7);
  });

  it('is worth what he set, in whole cents', () => {
    expect(stXpCents(167, 5)).toBe(835);
    expect(stXpCents(167, 0)).toBe(0);
  });

  it('pays a milestone when it is reached, judged by the problems that earn', () => {
    const problems = [1, 2, 3].map((id) => ({ id, group: id < 3 ? 'a' : 'b' }));
    const earned = (work: object[], quizzes = 0) => { const f = stRewardFacts({ problems, work, quizzes }); return ST_REWARDS.filter((r: { earned(f: object): boolean }) => r.earned(f)).map((r: { id: string }) => r.id); };
    expect(earned([])).toEqual([]);
    expect(earned([{ questionId: 1, rating: 'hard', updatedAt: 1, imported: true }])).toEqual([]); // a rating that came with the file
    expect(earned([{ questionId: 1, rating: 'hard', updatedAt: 1 }, { questionId: 2, rating: 'easy', updatedAt: 2 }], 10)).toEqual(['first-step', 'paper-1', 'quizzes-10']);
    expect(earned([{ questionId: 3, rating: 'hard', updatedAt: 1 }, { questionId: 3, rating: 'easy', updatedAt: 2 }])).toEqual(['first-step', 'paper-1', 'turned-around']);
    expect(earned([1, 2, 3].map((id) => ({ questionId: id, rating: 'easy', updatedAt: 1 })))).toContain('done-all');
  });

  it('is a row of So Far once any is earned: the XP into this level of what it takes', () => {
    expect(stXpRow(stXpOf())).toBeNull();
    const x = stXpOf({ logged: 1, cards: 2, fullDays: 1 });
    expect(stXpRow(x)).toEqual({ label: 'Level 1', figure: '39 of 300 XP', part: 39 / 300 });
    const soFar = { papers: 2, papersDone: 1, hours: 10, hoursDone: 4, xp: x };
    expect(stHomeSoFar(soFar).map((r: { label: string }) => r.label)).toEqual(['Papers', 'Hours', 'Level 1']);
    expect(stHomeSoFar({ ...soFar, xp: null }).map((r: { label: string }) => r.label)).toEqual(['Papers', 'Hours']);
  });
});
