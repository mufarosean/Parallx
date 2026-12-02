// studyPlacing.test.ts — the plan places the work (ext/study/src/17-placing-model.js):
// guide pages and problems cut into the days by their hours, units in order,
// practice exams spread one to a day, only on a phase's own study days.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/study/main.js';

const { stPlanSpread, stPlanTasks, stPlanReconcile, stPlanRules } = __testables;

const day = (date: string, planned: number, phase = 'P', type = 'Study') => ({ date, planned, phase, type });
const phase = (work: string, start = '2027-01-01', end = '2027-01-31', name = 'P') => ({ name, kind: 'Study', start, end, work });

describe('cutting a run of items into days', () => {
  it('covers every piece once, each day by its weight', () => {
    const out = stPlanSpread([12, 7], [2, 2, 0, 4]);
    expect(out[2]).toEqual([]);
    const pages = out.flat().reduce((a: number, p: { from: number; to: number }) => a + p.to - p.from + 1, 0);
    expect(pages).toBe(19);
    expect(out[0]).toEqual([{ item: 0, from: 1, to: 5 }]);
  });
});

describe('the tasks of each day', () => {
  const units = [{ name: 'Mack (1994)', pages: 12 }, { name: 'Venter (1998)', pages: 7 }, { name: 'Clark (2003)', pages: 0 }];
  it('places reading in units order by pages, a unit with no count whole', () => {
    const days = [day('2027-01-04', 2), day('2027-01-05', 2), day('2027-01-06', 0, 'P', 'Rest'), day('2027-01-07', 2)];
    const t = stPlanTasks({ phases: [phase('Read')] }, days, { units });
    // Clark has no page count: it takes the average (10) as its share and is named whole.
    expect(t.get('2027-01-04')).toBe('Read Mack (1994), pages 1 to 10');
    expect(t.get('2027-01-05')).toBe('Read Mack (1994), pages 11 to 12; Read Venter (1998), pages 1 to 7');
    expect(t.has('2027-01-06')).toBe(false);
    expect(t.get('2027-01-07')).toBe('Read Clark (2003)');
  });

  it('words notes as notes, and keeps to the phase\'s own days', () => {
    const days = [day('2027-01-04', 2), day('2027-01-05', 2, 'Other')];
    const t = stPlanTasks({ phases: [phase('Notes')] }, days, { units: [{ name: 'Mack (1994)', pages: 4 }] });
    expect(t.get('2027-01-04')).toBe('Notes on Mack (1994), pages 1 to 4');
    expect(t.has('2027-01-05')).toBe(false);
  });

  it('spreads practice exams one to a day, first day to last', () => {
    const days = ['04', '05', '06', '07', '08'].map((d) => day(`2027-01-${d}`, 1));
    const t = stPlanTasks({ phases: [phase('Practice Exams')] }, days, { exams: ['Practice Exam 1', 'Practice Exam 2', 'Practice Exam 3'] });
    expect([...t.entries()]).toEqual([['2027-01-04', 'Practice exam: Practice Exam 1'], ['2027-01-06', 'Practice exam: Practice Exam 2'], ['2027-01-08', 'Practice exam: Practice Exam 3']]);
  });

  it('places problems by count, mixed and the hard ones as a share a day', () => {
    const days = [day('2027-01-04', 1), day('2027-01-05', 3)];
    const u = [{ name: 'Mack (1994)', problems: 8, hard: 2 }, { name: 'Venter (1998)', problems: 4, hard: 2 }];
    expect(stPlanTasks({ phases: [phase('Problems')] }, days, { units: u }).get('2027-01-04')).toBe('Mack (1994), problems 1 to 3');
    expect(stPlanTasks({ phases: [phase('Mixed')] }, days, { units: u }).get('2027-01-05')).toBe('9 mixed problems');
    expect(stPlanTasks({ phases: [phase('Hard Ones')] }, days, { units: u }).get('2027-01-04')).toBe('1 hard problem');
  });

  it('places nothing for a phase without Work or not Study', () => {
    const days = [day('2027-01-04', 2)];
    expect(stPlanTasks({ phases: [{ ...phase('Read'), work: '' }] }, days, { units }).size).toBe(0);
    expect(stPlanTasks({ phases: [{ ...phase('Read'), kind: 'Rest' }] }, days, { units }).size).toBe(0);
  });
});

describe('the tasks written to Days', () => {
  it('writes each study day\'s tasks as text, and only what differs', () => {
    const rules = stPlanRules({
      plan: { 'Start Date': '2027-01-04', 'Exam Date': '2027-01-07', Following: 'Standard' },
      week: [{ pageId: 'w', title: 'Mornings', values: { Days: ['Mon', 'Tue', 'Wed'], Account: 'Personal', Standard: 2 } }],
      phases: [{ pageId: 'p', title: 'Read It', values: { Kind: 'Study', Start: '2027-01-04', End: '2027-01-06', Work: 'Read' } }],
    });
    const placing = { units: [{ name: 'Mack (1994)', pages: 6 }], exams: [] };
    const first = stPlanReconcile({ rules, rows: [], placing });
    expect(first.adds.map((a: { values: { Tasks: string } }) => a.values.Tasks)).toEqual(['Read Mack (1994), pages 1 to 2', 'Read Mack (1994), pages 3 to 4', 'Read Mack (1994), pages 5 to 6']);
    // The same rows with other text in Tasks: the text is written again; with the same text, nothing is.
    const rows = first.adds.map((a: { title: string; values: Record<string, unknown> }, i: number) => ({ pageId: `d${i}`, title: a.title, values: { ...a.values, Tasks: i === 0 ? 'Read something else' : a.values.Tasks } }));
    const again = stPlanReconcile({ rules, rows, written: Object.fromEntries(rows.map((r: { pageId: string; values: Record<string, unknown> }) => [r.pageId, { Type: r.values.Type, Phase: r.values.Phase, Work: r.values.Work, Floor: r.values.Floor, Standard: r.values.Standard, Stretch: r.values.Stretch, Edited: false }])), placing });
    expect(again.updates).toEqual([{ pageId: 'd0', values: { Tasks: 'Read Mack (1994), pages 1 to 2' } }]);
  });
});

describe('days that stand', () => {
  it('count what they hold as placed: the rest is shared by the days from today on', () => {
    const days = [
      { date: '2027-01-04', planned: 2, phase: 'P', type: 'Study', frozen: true },
      { date: '2027-01-05', planned: 2, phase: 'P', type: 'Study', frozen: true },
      { date: '2027-01-06', planned: 2, phase: 'P', type: 'Study' },
      { date: '2027-01-07', planned: 2, phase: 'P', type: 'Study', kept: true },
      { date: '2027-01-08', planned: 2, phase: 'P', type: 'Study' },
    ];
    const fixed = new Map([['2027-01-04', 'Read Mack (1994), pages 1 to 3'], ['2027-01-05', ''], ['2027-01-07', 'Read Mack (1994), p. 9']]);
    const t = stPlanTasks({ phases: [phase('Read')] }, days, { units: [{ name: 'Mack (1994)', pages: 10 }], fixed });
    expect(t.has('2027-01-04')).toBe(false);
    expect(t.has('2027-01-07')).toBe(false);
    // Left: 4 to 8 and 10, shared by the two free days.
    expect(t.get('2027-01-06')).toBe('Read Mack (1994), pages 4 to 6');
    expect(t.get('2027-01-08')).toBe('Read Mack (1994), pages 7 to 8; Read Mack (1994), p. 10');
  });

  it('leaves a practice exam a standing day holds where it is', () => {
    const days = ['04', '05', '06'].map((d, i) => ({ date: `2027-01-${d}`, planned: 1, phase: 'P', type: 'Study', ...(i === 0 ? { frozen: true } : {}) }));
    const t = stPlanTasks({ phases: [phase('Practice Exams')] }, days, { exams: ['Exam 1', 'Exam 2'], fixed: new Map([['2027-01-04', 'Practice exam: Exam 1']]) });
    expect([...t.entries()]).toEqual([['2027-01-05', 'Practice exam: Exam 2']]);
  });
});
