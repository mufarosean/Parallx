// studyPlanBreaks.test.ts — New Plan's breaks (ext/study/src/19-plan-form-model.js),
// through the generated ext/study/main.js: breaks picked when the plan is made
// take their days' hours out of the totals, once each however they overlap
// each other or the days off before the exam; every day of the plan is listed
// with its kind and name before Create; a wrong break is said in words.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables as T } from '../../ext/study/main.js';

const { stPlanFormTotals, stPlanFormDays, stPlanFormBreakProblem, stPlanFormPhases, stPlanFormSumWords } = T;

const EVERY = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
const base = { start: '2027-01-04', exam: '2027-01-18', personal: EVERY, work: {}, less: 1, more: 1, off: '0', breaks: [] as any[] };

describe("New Plan's breaks", () => {
  it('takes a break\'s days out of the totals', () => {
    expect(stPlanFormTotals(base)).toMatchObject({ Standard: 28, days: 14 });
    const one = { ...base, breaks: [{ name: 'PTO', start: '2027-01-06', end: '2027-01-08' }] };
    expect(stPlanFormTotals(one)).toMatchObject({ Standard: 22, Floor: 11, Stretch: 33, days: 14 });
  });

  it('counts a day once when breaks overlap each other or the days off', () => {
    const f = { ...base, off: '3', breaks: [{ name: 'PTO', start: '2027-01-06', end: '2027-01-08' }, { name: 'Trip', start: '2027-01-08', end: '2027-01-09' }, { name: 'Late', start: '2027-01-14', end: '2027-01-16' }] };
    // Off: 15 to 17. Breaks: 6 to 9 and 14 to 16. Days at no hours: 6,7,8,9,14,15,16,17 = 8, so 6 study days of 2 h.
    expect(stPlanFormTotals(f)).toMatchObject({ Standard: 12, off: 3 });
  });

  it('lists every day with its kind and name, breaks at no hours', () => {
    const days = stPlanFormDays({ ...base, off: '1', breaks: [{ name: 'PTO', start: '2027-01-06', end: '2027-01-07' }] });
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ date: '2027-01-04', kind: 'study', name: '', hours: 2 });
    expect(days[2]).toEqual({ date: '2027-01-06', kind: 'break', name: 'PTO', hours: 0 });
    expect(days[13]).toEqual({ date: '2027-01-17', kind: 'off', name: 'Days off', hours: 0 });
    // A day both in a break and among the days off goes by the break's name.
    const both = stPlanFormDays({ ...base, off: '2', breaks: [{ name: 'Late', start: '2027-01-15', end: '2027-01-16' }] });
    expect(both.slice(11).map((d: any) => d.name)).toEqual(['Late', 'Late', 'Days off']);
    // A weekday the week gives no hours is rest.
    const restful = stPlanFormDays({ ...base, personal: { ...EVERY, Sun: 0 } });
    expect(restful.find((d: any) => d.date === '2027-01-10')).toEqual({ date: '2027-01-10', kind: 'rest', name: '', hours: 0 });
  });

  it('says a wrong break in words, naming it, and leaves it out of the plan', () => {
    const named = (b: any) => stPlanFormBreakProblem({ ...base, breaks: [b] });
    expect(named({ name: 'PTO', start: '2027-01-08', end: '2027-01-06' })).toBe('PTO ends before it starts.');
    expect(named({ name: '', start: '', end: '2027-01-06' })).toBe('Give Break a first and a last day.');
    expect(named({ name: 'Ski', start: '2027-01-15', end: '2027-01-20' })).toMatch(/^Ski \(.*\) is outside the plan, which runs /);
    expect(named({ name: 'Ski', start: '2027-01-01', end: '2027-01-05' })).toMatch(/is outside the plan/);
    expect(named({ name: 'PTO', start: '2027-01-06', end: '2027-01-17' })).toBe('');
    expect(stPlanFormPhases({ ...base, breaks: [{ name: 'Ski', start: '2027-01-15', end: '2027-01-20' }] })).toEqual([]);
    expect(stPlanFormTotals({ ...base, breaks: [{ name: 'Ski', start: '2027-01-15', end: '2027-01-20' }] })).toMatchObject({ Standard: 28 });
  });

  it('makes each good break a dated Rest phase named as he named it', () => {
    expect(stPlanFormPhases({ ...base, off: '2', breaks: [{ name: ' PTO ', start: '2027-01-06', end: '2027-01-08' }] })).toEqual([
      { pageId: 'off', title: 'Days off', values: { Kind: 'Rest', Start: '2027-01-16', End: '2027-01-17' } },
      { pageId: 'break0', title: 'PTO', values: { Kind: 'Rest', Start: '2027-01-06', End: '2027-01-08' } },
    ]);
  });

  it('says each day without study once in the line under the week, a break over the days off counted with the break', () => {
    // Off 15 to 17; "Late" 14 to 17: four days without study, all in the break.
    expect(stPlanFormSumWords({ ...base, off: '3', breaks: [{ name: 'Late', start: '2027-01-14', end: '2027-01-17' }] }))
      .toBe('Over 14 days, 4 days of breaks: Floor 10 h, Standard 20 h, Stretch 30 h. Phases are rows you add after.');
    expect(stPlanFormSumWords({ ...base, off: '3', breaks: [{ name: 'Late', start: '2027-01-14', end: '2027-01-15' }] }))
      .toBe('Over 14 days, 2 days off before the exam, 2 days of breaks: Floor 10 h, Standard 20 h, Stretch 30 h. Phases are rows you add after.');
    expect(stPlanFormSumWords({ ...base, exam: '' })).toBe('Give both dates to see what this week comes to.');
  });
});
