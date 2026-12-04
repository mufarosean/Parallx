// studyPlanPhases.test.ts — New Plan proposes the phases from the material
// (ext/study/src/19-plan-form-model.js), through the generated ext/study/main.js:
// the works the subject holds, in order, one after another over the study
// days in proportion to what each needs; each phase's fit; the phases as the
// plan's Study phases (Check Every Day names them); a wrong phase said.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables as T } from '../../ext/study/main.js';

const { stPlanMaterialCounts, stPlanProposePhases, stPlanFormPhaseFit, stPlanFormPhaseProblem, stPlanFormDays, stPlanFormPhases, stPlanFormStudyDays, stPlanPhaseNameFor, stPlanWorksFor } = T;

const EVERY = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
// 2027-01-04 to 2027-02-28: 56 days of 2 h.
const base = { start: '2027-01-04', exam: '2027-03-01', personal: EVERY, work: {}, less: 1, more: 1, off: '0', breaks: [] as any[], phases: [] as any[] };
const units = [{ name: 'Mack', pages: 40, problems: 20, hard: 0 }, { name: 'Venter', pages: 20, problems: 12, hard: 2 }];

describe('the material a plan is sized from', () => {
  it('counts pages, problems, the hard ones (a quarter until rated), exams, and quizzes only when they can be made', () => {
    expect(stPlanMaterialCounts({ units, exams: ['Exam 1', 'Exam 2'] })).toEqual({ pages: 60, problems: 32, hard: 8, exams: 2, quizzes: 0 });
    expect(stPlanMaterialCounts({ units, exams: [] }, { canQuiz: true }).quizzes).toBe(15);
    expect(stPlanMaterialCounts({ units: [{ name: 'A', pages: 0, problems: 0 }], exams: [] })).toEqual({ pages: 0, problems: 0, hard: 0, exams: 0, quizzes: 0 });
  });
});

describe("New Plan's proposed phases", () => {
  const counts = { pages: 60, problems: 32, hard: 8, exams: 2, quizzes: 0 };

  it('proposes the works the material holds, in order, back to back over every study day', () => {
    const ph = stPlanProposePhases(base, counts);
    expect(ph.map((p: any) => p.work)).toEqual(['Read', 'Notes', 'Problems', 'Mixed', 'Hard Ones', 'Practice Exams']);
    expect(ph[0].start).toBe('2027-01-04');
    expect(ph[ph.length - 1].end).toBe('2027-02-28');
    const days = stPlanFormStudyDays(base).map((d: any) => d.date);
    for (let i = 1; i < ph.length; i++) expect(days.indexOf(ph[i].start)).toBe(days.indexOf(ph[i - 1].end) + 1);
    expect(ph.map((p: any) => p.items)).toEqual([60, 60, 32, 32, 8, 2]);
  });

  it("sizes each phase's days in proportion to what it needs, so the whole fits when the plan has the hours", () => {
    const ph = stPlanProposePhases(base, counts);
    const fits = ph.map((p: any) => stPlanFormPhaseFit(base, p));
    const need = fits.reduce((a: number, f: any) => a + f.needs, 0);
    const has = fits.reduce((a: number, f: any) => a + f.has, 0);
    expect(has).toBe(112);
    expect(need).toBeLessThan(has);
    // Each phase's share of the days is within a day (2 h) of its share of the need.
    for (const f of fits) expect(Math.abs(f.has - (f.needs / need) * has)).toBeLessThanOrEqual(2.0001);
  });

  it('leaves out days in breaks and the days off, and gives every phase a day while there are days', () => {
    const f = { ...base, off: '7', breaks: [{ name: 'PTO', start: '2027-01-10', end: '2027-01-20' }] };
    const ph = stPlanProposePhases(f, counts);
    expect(ph[ph.length - 1].end).toBe('2027-02-21');
    expect(ph.every((p: any) => stPlanFormPhaseFit(f, p).has >= 2)).toBe(true);
    const short = { ...base, exam: '2027-01-08' };
    expect(stPlanProposePhases(short, counts).length).toBe(4);
    expect(stPlanProposePhases(base, { pages: 0, problems: 0, hard: 0, exams: 0, quizzes: 0 })).toEqual([]);
  });

  it("says a phase's fit: what it needs and has in hours, and how short", () => {
    const p = { name: 'Read the guides', work: 'Read', items: 60, minutes: 6, start: '2027-01-04', end: '2027-01-05' };
    expect(stPlanFormPhaseFit(base, p)).toEqual({ needs: 6, has: 4, short: 2 });
    expect(stPlanFormPhaseFit(base, { ...p, end: '2027-01-06' })).toEqual({ needs: 6, has: 6, short: 0 });
  });

  it('gives a day two phases share to the one that starts first, as the plan does, so the later one is said short', () => {
    const a = { name: 'Read the guides', work: 'Read', items: 60, minutes: 6, start: '2027-01-04', end: '2027-01-31' };
    const b = { name: 'Problems', work: 'Problems', items: 280, minutes: 15, start: '2027-01-11', end: '2027-02-28' };
    const f = { ...base, phases: [a, b] };
    expect(stPlanFormPhaseFit(f, b)).toEqual({ needs: 70, has: 56, short: 14 });
    expect(stPlanFormPhaseFit(f, a)).toEqual({ needs: 6, has: 56, short: 0 });
    expect(stPlanFormDays(f).filter((d: any) => d.name === 'Problems').reduce((n: number, d: any) => n + d.hours, 0)).toBe(56);
  });

  it('makes the phases the plan\'s Study phases, with their Work, Items and minutes, and Check Every Day names them', () => {
    const phases = [{ name: 'Read the guides', work: 'Read', items: 60, minutes: 6, start: '2027-01-04', end: '2027-01-31' }, { name: 'Problems', work: 'Problems', items: 32, minutes: 15, start: '2027-02-01', end: '2027-02-28' }];
    const f = { ...base, phases };
    expect(stPlanFormPhases(f)[0]).toEqual({ pageId: 'phase0', title: 'Read the guides', values: { Kind: 'Study', Start: '2027-01-04', End: '2027-01-31', Work: 'Read', Items: 60, 'Minutes per Item': 6 } });
    const days = stPlanFormDays(f);
    expect(days[0].name).toBe('Read the guides');
    expect(days.find((d: any) => d.date === '2027-02-01').name).toBe('Problems');
  });

  it('says a wrong phase in words naming it', () => {
    const one = (p: any) => stPlanFormPhaseProblem({ ...base, phases: [p] });
    expect(one({ name: 'Notes', start: '2027-02-10', end: '2027-02-01' })).toBe('Notes ends before it starts.');
    expect(one({ name: 'Notes', start: '2027-02-10', end: '2027-03-05' })).toMatch(/^Notes \(.*\) is outside the plan/);
    expect(one({ name: 'Notes', start: '2027-02-01', end: '2027-02-10' })).toBe('');
  });

  it("names a phase he adds by its Work, numbered when another phase has that name", () => {
    expect(stPlanPhaseNameFor('Problems', [], null)).toBe('Problems');
    const mine = { name: 'Problems' };
    expect(stPlanPhaseNameFor('Problems', [mine], mine)).toBe('Problems');
    expect(stPlanPhaseNameFor('Problems', [{ name: 'problems' }, mine], mine)).toBe('Problems 2');
    expect(stPlanPhaseNameFor('Mixed', [{ name: 'Every problem, mixed' }, { name: 'Every problem, mixed 2' }], null)).toBe('Every problem, mixed 3');
  });

  it('offers a phase the works the subject holds, the one it has, and every work while it holds nothing', () => {
    const none = { pages: 0, problems: 0, hard: 0, exams: 0, quizzes: 0 };
    expect(stPlanWorksFor({ ...none, pages: 30, exams: 2 }, 'Read')).toEqual(['Read', 'Notes', 'Practice Exams']);
    expect(stPlanWorksFor({ ...none, pages: 30 }, 'Problems')).toEqual(['Read', 'Notes', 'Problems']);
    expect(stPlanWorksFor(none, 'Read')).not.toContain('Quizzes');
    expect(stPlanWorksFor(none, 'Read').length).toBeGreaterThan(4);
    expect(stPlanWorksFor({ ...none, problems: 12, hard: 3, quizzes: 4 }, 'Mixed')).toEqual(expect.arrayContaining(['Problems', 'Mixed', 'Hard Ones', 'Quizzes']));
  });
});
