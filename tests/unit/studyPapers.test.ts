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
  const papers = [{ name: 'Mack (1994)', section: 'A' }, { name: 'Venter (1998)', section: 'A' }, { name: 'Quokka (2015)', section: '' }];
  it('adds a row for each paper with none of its name and puts the others in order', () => {
    const rows = [{ pageId: 'r1', title: 'Venter (1998)', values: { Section: 'A', Order: 2 } }, { pageId: 'r2', title: 'mack (1994)', values: { Section: 'A', Order: 5 } }];
    expect(T.stPaperExportPlan(papers, rows)).toEqual({ add: [{ title: 'Quokka (2015)', values: { Section: '', Order: 3 } }], update: [{ pageId: 'r2', values: { Section: 'A', Order: 1 } }] });
  });
  it('makes nothing twice: run again over its own rows, it has nothing to do', () => {
    const first = T.stPaperExportPlan(papers, []);
    expect(first.add.length).toBe(3);
    const rows = first.add.map((r: { title: string; values: object }, i: number) => ({ pageId: `p${i}`, ...r }));
    expect(T.stPaperExportPlan(papers, rows)).toEqual({ add: [], update: [] });
  });
});
