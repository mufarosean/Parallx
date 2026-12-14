// studyPapers.test.ts — Papers' pure part (ext/study/src/18-papers-model.js),
// through the generated ext/study/main.js: where a paper stands (counted as
// Home's "So far" counts it), when it is planned, its section, a move in its
// section's order, and what an export to a database still lacks.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables as T } from '../../ext/study/main.js';

const task = (paperId: number, date: string, done = false) => ({ paperId, date, doneAt: done ? 1 : 0, doneOn: done ? date : '' });

describe('where a paper stands', () => {
  const tasks = [task(1, '2026-12-01', true), task(1, '2026-12-02', true), task(2, '2026-12-01', true), task(2, '2026-12-09'), task(3, '2026-12-10')];
  it('is done when the plan gives it tasks and every one is ticked, in progress with some, not started with none', () => {
    expect(T.stPaperStanding(1, tasks)).toMatchObject({ state: 'done', n: 2, done: 2, words: 'Done' });
    expect(T.stPaperStanding(2, tasks)).toMatchObject({ state: 'some', n: 2, done: 1, words: 'In progress' });
    expect(T.stPaperStanding(3, tasks)).toMatchObject({ state: 'none', words: 'Not started' });
    expect(T.stPaperStanding(4, tasks)).toMatchObject({ state: 'none', n: 0, words: 'Not started' });
  });
  it('counts as Home\'s "k of n papers" counts', () => {
    const papers = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
    const done = papers.filter((p) => T.stPaperStanding(p.id, tasks).state === 'done').length;
    const plan = { start: '2026-11-30', exam: '2027-01-30', hoursWeek: 10, studyDays: {}, phases: [], breaks: [], days: new Map() };
    expect(T.stDaySoFar(plan, papers, tasks).papersDone).toBe(done);
  });
});

describe('when a paper is planned', () => {
  const today = '2026-12-07'; // a Monday
  it('is the first day from today with a task of it not ticked, else the first left behind', () => {
    const tasks = [task(1, '2026-12-03'), task(1, '2026-12-08'), task(1, '2026-12-07', true), task(2, '2026-12-01'), task(3, '2026-12-01', true)];
    expect(T.stPaperNext(1, tasks, today)).toEqual({ date: '2026-12-08', behind: false });
    expect(T.stPaperNext(2, tasks, today)).toEqual({ date: '2026-12-01', behind: true });
    expect(T.stPaperNext(3, tasks, today)).toBeNull();
  });
  it('says today, tomorrow, a weekday within six days, else the date with its weekday', () => {
    expect(T.stPaperDayWords('2026-12-07', today)).toBe('today');
    expect(T.stPaperDayWords('2026-12-08', today)).toBe('tomorrow');
    expect(T.stPaperDayWords('2026-12-13', today)).toBe('Sunday');
    expect(T.stPaperDayWords('2026-12-14', today)).toBe('Monday 14 December');
    expect(T.stPaperDayWords('2026-12-01', today)).toBe('Tuesday 1 December');
    expect(T.stPaperDayWords('', today)).toBe('');
  });
  it('is said after where it stands on the paper\'s row', () => {
    expect(T.stPaperLine({ words: 'Not started' }, { date: '2026-12-07', behind: false }, today)).toBe('Not started · today');
    expect(T.stPaperLine({ words: 'In progress' }, { date: '2026-12-01', behind: true }, today)).toBe('In progress · behind since Tuesday 1 December');
    expect(T.stPaperLine({ words: 'Done' }, null, today)).toBe('Done');
  });
});

describe('sections and the order', () => {
  const papers = [
    { id: 1, name: 'Mack (1994)', section: 'Reserving', ord: 1 },
    { id: 2, name: 'Venter (1998)', section: 'Reserving', ord: 2 },
    { id: 3, name: 'Goldfarb (2010)', section: 'Valuation', ord: 3 },
    { id: 4, name: 'Clark (2003)', section: 'reserving', ord: 4 },
    { id: 5, name: 'Loose', section: '', ord: 5 },
  ];
  it('puts each paper under its section, a section where its first paper is', () => {
    const s = T.stPaperSections(papers);
    expect(s.map((g: { section: string }) => g.section)).toEqual(['Reserving', 'Valuation', '']);
    expect(s[0].papers.map((p: { id: number }) => p.id)).toEqual([1, 2, 4]);
  });
  it('moves a paper in its section on the order values the section had', () => {
    const sec = [papers[0], papers[1], papers[3]];
    expect(T.stPaperReorder(sec, 2, 0)).toEqual([{ id: 4, ord: 1 }, { id: 1, ord: 2 }, { id: 2, ord: 4 }]);
    expect(T.stPaperReorder(sec, 0, 1)).toEqual([{ id: 2, ord: 1 }, { id: 1, ord: 2 }]);
    expect(T.stPaperReorder(sec, 0, 0)).toEqual([]);
    expect(T.stPaperReorder(sec, 0, 3)).toEqual([]);
  });
  it('spreads papers that share one order value before moving one', () => {
    const same = [{ id: 1, ord: 0 }, { id: 2, ord: 0 }, { id: 3, ord: 0 }];
    expect(T.stPaperReorder(same, 2, 0)).toEqual([{ id: 1, ord: 1 }, { id: 2, ord: 2 }]);
  });
  it('adds a paper after every other', () => {
    expect(T.stPaperOrdAfter(papers)).toBe(6);
    expect(T.stPaperOrdAfter([])).toBe(1);
  });
});

describe('what an export still lacks', () => {
  const papers = [{ id: 1, name: 'Mack (1994)', section: 'A' }, { id: 2, name: 'Venter (1998)', section: 'A' }, { id: 3, name: 'Quokka (2015)', section: '' }];
  it('adds a row for each paper with none, gives a row of an earlier export (no id yet, matched once by name) its paper\'s id, and puts the others in order', () => {
    const rows = [{ pageId: 'r1', title: 'Venter (1998)', values: { Section: 'A', Order: 2, 'Paper ID': 2 } }, { pageId: 'r2', title: 'mack (1994)', values: { Section: 'A', Order: 5 } }];
    expect(T.stPaperExportPlan(papers, rows)).toEqual({ add: [{ title: 'Quokka (2015)', values: { Section: '', Order: 3, 'Paper ID': 3 } }], update: [{ pageId: 'r2', values: { Order: 1, 'Paper ID': 1 } }] });
  });
  it('knows a row by its paper\'s id: a paper renamed renames its row and adds none', () => {
    const rows = [{ pageId: 'r1', title: 'Mack (1994)', values: { Section: 'A', Order: 1, 'Paper ID': 1 } }, { pageId: 'r2', title: 'Venter (1998)', values: { Section: 'A', Order: 2, 'Paper ID': 2 } }, { pageId: 'r3', title: 'Quokka (2015)', values: { Order: 3, 'Paper ID': 3 } }];
    const renamed = [papers[0], { ...papers[1], name: 'Venter, Correlation (1998)' }, papers[2]];
    expect(T.stPaperExportPlan(renamed, rows)).toEqual({ add: [], update: [{ pageId: 'r2', title: 'Venter, Correlation (1998)', values: {} }] });
    // A row he gave another paper's name is still its own paper's.
    const his = [rows[0], { ...rows[1], title: 'Quokka (2015)' }, { ...rows[2], title: 'Venter (1998)' }];
    expect(T.stPaperExportPlan(papers, his).update.map((u: { pageId: string; title?: string }) => [u.pageId, u.title])).toEqual([['r2', 'Venter (1998)'], ['r3', 'Quokka (2015)']]);
  });
  it('marks a removed paper\'s row Removed, never deletes it, and unmarks it when the paper is back', () => {
    const rows = [{ pageId: 'r1', title: 'Mack (1994)', values: { Section: 'A', Order: 1, 'Paper ID': 1 } }, { pageId: 'r2', title: 'Venter (1998)', values: { Section: 'A', Order: 2, 'Paper ID': 2 } }];
    const live = [papers[0], papers[2]];
    const plan = T.stPaperExportPlan(live, rows, [papers[1]]);
    expect(plan.update).toContainEqual({ pageId: 'r2', values: { Removed: true } });
    expect(plan.add.map((a: { title: string }) => a.title)).toEqual(['Quokka (2015)']);
    const marked = [rows[0], { ...rows[1], values: { ...rows[1].values, Removed: true } }];
    expect(T.stPaperExportPlan(live, marked, [papers[1]]).update.filter((u: { pageId: string }) => u.pageId === 'r2')).toEqual([]);
    expect(T.stPaperExportPlan(papers, marked).update).toEqual([{ pageId: 'r2', values: { Removed: false } }]);
  });
  it('makes nothing twice: run again over its own rows, it has nothing to do', () => {
    const first = T.stPaperExportPlan(papers, []);
    expect(first.add.length).toBe(3);
    const rows = first.add.map((r: { title: string; values: object }, i: number) => ({ pageId: `p${i}`, ...r }));
    expect(T.stPaperExportPlan(papers, rows)).toEqual({ add: [], update: [] });
  });
});

describe('what an export of a plan still lacks', () => {
  const tasks = [
    { id: 7, title: 'Read Mack (1994)', date: '2027-03-01', paperId: 1, kind: 'read', minutesPlanned: 120, doneAt: 5 },
    { id: 8, title: '', date: '2027-03-02', paperId: 0, kind: 'exam', minutesPlanned: 180, doneAt: 0 },
  ];
  const name = (id: number) => (id === 1 ? 'Mack (1994)' : '');
  it('adds a row a task: its day, paper, kind, minutes and done; a task with no title is named by its kind', () => {
    expect(T.stTaskExportPlan(tasks, [], name)).toEqual({ add: [
      { title: 'Read Mack (1994)', values: { Day: '2027-03-01', Paper: 'Mack (1994)', Kind: 'Reading', Minutes: 120, Done: true, 'Task ID': 7 } },
      { title: 'Practice exam', values: { Day: '2027-03-02', Paper: '', Kind: 'Practice exam', Minutes: 180, Done: false, 'Task ID': 8 } },
    ], update: [] });
  });
  it('run again over its own rows it has nothing to do; a tick and a move change only those cells', () => {
    const rows = T.stTaskExportPlan(tasks, [], name).add.map((r: { title: string; values: object }, i: number) => ({ pageId: `p${i}`, ...r }));
    expect(T.stTaskExportPlan(tasks, rows, name)).toEqual({ add: [], update: [] });
    const later = [{ ...tasks[0], date: '2027-03-04' }, { ...tasks[1], doneAt: 9 }];
    expect(T.stTaskExportPlan(later, rows, name).update).toEqual([{ pageId: 'p0', values: { Day: '2027-03-04' } }, { pageId: 'p1', values: { Done: true } }]);
  });
  it('a task gone from the plan has its row marked Removed, once; back again it is unmarked; a row of his own (no Task ID) is left alone', () => {
    const rows = [...T.stTaskExportPlan(tasks, [], name).add.map((r: { title: string; values: object }, i: number) => ({ pageId: `p${i}`, ...r })), { pageId: 'his', title: 'My own note', values: { Day: '2027-03-09' } }];
    expect(T.stTaskExportPlan([tasks[0]], rows, name)).toEqual({ add: [], update: [{ pageId: 'p1', values: { Removed: true } }] });
    const marked = rows.map((r) => (r.pageId === 'p1' ? { ...r, values: { ...r.values, Removed: true } } : r));
    expect(T.stTaskExportPlan([tasks[0]], marked, name)).toEqual({ add: [], update: [] });
    expect(T.stTaskExportPlan(tasks, marked, name).update).toEqual([{ pageId: 'p1', values: { Removed: false } }]);
  });
});
