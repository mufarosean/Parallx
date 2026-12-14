// worksheetProgressProvider.test.ts — Worksheets' problems as progress any tool can show.
//
// The provider must say exactly what Worksheets' own dashboard says: the same
// problems (a Rising Fellow or CAS problem with a paper; no essay, no custom
// problem, none without a paper), the same counts per paper. So every count
// is compared with computeInsights().byPaper, the dashboard's source.

import { describe, it, expect, vi } from 'vitest';
import { computeInsights, progressByPaper } from '../../src/built-in/worksheet/progressInsights.js';
import { worksheetProgressGroups, worksheetProgressIds, worksheetProgressProvider, worksheetWorkIds, worksheetSeriesQuiz, worksheetSeriesOf } from '../../src/built-in/worksheet/progressProvider.js';
import { registerProgressProvider, listProgressProviders, progressCounts } from '../../src/services/progressProviders.js';

const item = (id: number, paper: string, attemptState: string, extra: Partial<{ source: string; kind: string }> = {}) => ({
  id, title: `P${id}`, paper, source: extra.source ?? 'rf', kind: extra.kind ?? 'quant', quadrant: 0,
  attemptState, attemptCount: attemptState && attemptState !== 'open' ? 1 : 0, seconds: 0, lastAttemptAt: 0,
});

const bank = [
  item(1, 'clark', 'easy'), item(2, 'clark', 'nailed'), item(3, 'clark', 'medium'), item(4, 'clark', 'hard'), item(5, 'clark', 'missed'),
  item(6, 'clark', ''), item(7, 'clark', 'open'),
  item(8, 'mack1994', 'easy', { source: 'cas' }), item(9, 'mack1994', ''),
  item(10, 'hurlimann', 'hard'),
  item(11, 'friedland', ''),
  // What the dashboard's "Progress by paper" leaves out.
  item(20, 'clark', 'easy', { kind: 'essay' }), item(21, 'clark', 'hard', { source: 'custom' }), item(22, '', 'easy'), item(23, 'pe1', 'easy', { source: 'exam' }),
];

describe('worksheetProgressGroups', () => {
  const groups = worksheetProgressGroups(bank);
  const dashboard = computeInsights(bank, []).byPaper;

  it('has one group per paper of the dashboard, with the dashboard\'s counts', () => {
    expect(groups.map((g) => g.group).sort()).toEqual(dashboard.map((p) => p.paper).sort());
    for (const p of dashboard) {
      const g = groups.find((x) => x.group === p.paper)!;
      expect({ total: g.total, good: g.good, middling: g.middling, poor: g.poor }, p.paper).toEqual({ total: p.total, good: p.easy, middling: p.medium, poor: p.hard });
      expect(progressCounts(g)[3], `${p.paper} not rated`).toBe(p.total - p.rated);
    }
  });

  it('counts the paper as seeded: legacy words are ratings, open is not rated', () => {
    expect(groups.find((g) => g.group === 'clark')).toEqual({ group: 'clark', label: 'Clark', total: 7, good: 2, middling: 1, poor: 2 });
    expect(groups.find((g) => g.group === 'friedland')).toEqual({ group: 'friedland', label: 'Friedland', total: 1, good: 0, middling: 0, poor: 0 });
  });

  it('labels a group as the dashboard names the paper', () => {
    expect(groups.find((g) => g.group === 'mack1994')!.label).toBe('Mack (1994)');
    expect(groups.find((g) => g.group === 'hurlimann')!.label).toBe('Hürlimann');
  });

  it('is the same list progressByPaper gives the dashboard', () => {
    expect(progressByPaper(bank)).toEqual(dashboard);
    expect(groups.reduce((t, g) => t + g.total, 0)).toBe(computeInsights(bank, []).totalProblems);
  });
});

describe('worksheetProgressIds', () => {
  it('names the problems of a paper in a state, and only the workbook\'s', () => {
    expect(worksheetProgressIds(bank, 'clark', 'good')).toEqual([1, 2]);
    expect(worksheetProgressIds(bank, 'clark', 'middling')).toEqual([3]);
    expect(worksheetProgressIds(bank, 'clark', 'poor')).toEqual([4, 5]);
    expect(worksheetProgressIds(bank, 'clark', 'rest')).toEqual([6, 7]);
    expect(worksheetProgressIds(bank, 'nobody', 'good')).toEqual([]);
  });
  it('takes several papers together', () => {
    expect(worksheetProgressIds(bank, ['clark', 'mack1994'], 'good')).toEqual([1, 2, 8]);
    expect(worksheetProgressIds(bank, ['clark', 'mack1994', 'friedland'], 'rest')).toEqual([6, 7, 9, 11]);
    expect(worksheetProgressIds(bank, [], 'good')).toEqual([]);
  });
});

describe('worksheetProgressProvider', () => {
  const deps = () => {
    const listeners = new Set<() => void>();
    return {
      listeners,
      listItems: vi.fn(async () => bank),
      onDidChange: (listener: () => void) => { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
      openQuiz: vi.fn(),
    };
  };

  it('is a provider of Problems in Worksheets\' own words', async () => {
    const p = worksheetProgressProvider(deps());
    expect(p.id).toBe('worksheets.problems');
    expect(p.displayName).toBe('Problems');
    expect(p.toolId).toBe('parallx.worksheet');
    expect(p.words).toEqual({ good: 'Easy', middling: 'Medium', poor: 'Hard', rest: 'Not rated' });
    expect(await p.groups()).toEqual(worksheetProgressGroups(bank));
  });

  it('passes on Worksheets\' data change, and stops when disposed', () => {
    const d = deps();
    const p = worksheetProgressProvider(d);
    const heard = vi.fn();
    const sub = p.onDidChange(heard);
    for (const l of d.listeners) l();
    expect(heard).toHaveBeenCalledOnce();
    sub.dispose();
    expect(d.listeners.size).toBe(0);
  });

  it('opens the quiz builder on a paper\'s problems in a state, and says false when there are none', async () => {
    const d = deps();
    const p = worksheetProgressProvider(d);
    expect(await p.open!(['clark'], 'poor')).toBe(true);
    expect(d.openQuiz).toHaveBeenCalledWith([4, 5], 'Clark Hard');
    expect(await p.open!(['friedland'], 'good')).toBe(false);
    expect(await p.open!(['clark'], 'sideways' as never)).toBe(false);
    expect(d.openQuiz).toHaveBeenCalledOnce();
  });

  it('opens every paper it is given, so what opens is what the part of a bar counts; it has no count of its own (papers share no problem)', async () => {
    const d = deps();
    const p = worksheetProgressProvider(d);
    expect(await p.open!(['clark', 'mack1994'], 'good')).toBe(true);
    expect(d.openQuiz).toHaveBeenCalledWith([1, 2, 8], `${worksheetProgressGroups(bank).find((g) => g.group === 'clark')!.label}, ${worksheetProgressGroups(bank).find((g) => g.group === 'mack1994')!.label} Easy`);
    expect(p.count).toBeUndefined();
  });

  it('registers in the core registry and leaves it when disposed', () => {
    const reg = registerProgressProvider(worksheetProgressProvider(deps()));
    expect(listProgressProviders().some((x) => x.id === 'worksheets.problems')).toBe(true);
    reg.dispose();
    expect(listProgressProviders().some((x) => x.id === 'worksheets.problems')).toBe(false);
  });
});

describe('openWork: a study plan\'s task opened in Worksheets', () => {
  it('takes a range of a paper\'s workbook problems in the workbook\'s order, and nothing of another paper', () => {
    expect(worksheetWorkIds(bank, { what: 'problems', groups: ['clark'], from: 2, to: 4 })).toEqual([2, 3, 4]);
    expect(worksheetWorkIds(bank, { what: 'problems', groups: ['clark'] })).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(worksheetWorkIds(bank, { what: 'problems', groups: ['mack1994'], from: 2, to: 2 })).toEqual([9]);
    // An essay, a custom problem or an exam's question is not the workbook's.
    expect(worksheetWorkIds(bank, { what: 'problems', groups: ['clark'] })).not.toContain(20);
  });
  it('draws a count at random from the groups, and the hard ones are the problems rated hard', () => {
    const drawn = worksheetWorkIds(bank, { what: 'problems', groups: ['clark', 'mack1994'], count: 3 }, () => 0.5);
    expect(drawn).toHaveLength(3);
    expect(drawn.every((id) => [1, 2, 3, 4, 5, 6, 7, 8, 9].includes(id))).toBe(true);
    expect(worksheetWorkIds(bank, { what: 'problems', groups: ['clark', 'hurlimann'], state: 'poor' })).toEqual(worksheetProgressIds(bank, ['clark', 'hurlimann'], 'poor').sort((a, b) => a - b));
  });
  it('finds the coverage quiz of a series: the exact series first, else that quiz of any series', () => {
    const quizzes = [{ id: 'a', name: 'Coverage 3 of 10' }, { id: 'b', name: 'Coverage 3 of 15' }, { id: 'c', name: 'My quiz' }];
    expect(worksheetSeriesQuiz(quizzes, { what: 'quiz', index: 3, of: 15 })).toBe('b');
    expect(worksheetSeriesQuiz(quizzes, { what: 'quiz', index: 3, of: 12 })).toBe('a');
    expect(worksheetSeriesQuiz(quizzes, { what: 'quiz', index: 4, of: 15 })).toBe('');
    expect(worksheetSeriesQuiz(quizzes, { what: 'quiz' })).toBe('');
  });
  it('says how big the series it made is: the fullest one, and how many problems a quiz of it holds', async () => {
    expect(worksheetSeriesOf([])).toBeNull();
    expect(worksheetSeriesOf([{ id: 'c', name: 'My quiz', itemIds: [1, 2] }])).toBeNull();
    const quizzes = [
      { id: 'a', name: 'Coverage 3 of 10', itemIds: [1, 2, 3] },
      { id: 'b', name: 'Coverage 1 of 4', itemIds: [1, 2, 3, 4, 5, 6] }, { id: 'd', name: 'Coverage 2 of 4', itemIds: [7, 8, 9, 10, 11, 12] },
      { id: 'e', name: 'Coverage 3 of 4', itemIds: [1, 7] }, { id: 'f', name: 'Coverage 4 of 4', itemIds: [2, 8, 3, 9, 4, 10] },
    ];
    expect(worksheetSeriesOf(quizzes)).toEqual({ of: 4, items: 6 });
    const p = worksheetProgressProvider({ listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {}, listQuizzes: async () => quizzes });
    expect(await p.series!()).toEqual({ of: 4, items: 6 });
    const none = worksheetProgressProvider({ listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {} });
    expect(await none.series!()).toBeNull();
  });
  it('the series is the latest made, not the fullest: begun quizzes of an older, bigger one stay but do not count', () => {
    const old = [1, 2, 3, 4, 5].map((k) => ({ id: `o${k}`, name: `Coverage ${k} of 15`, itemIds: [1, 2, 3], startedAt: 1000 }));
    const now = [1, 2, 3, 4].map((k) => ({ id: `n${k}`, name: `Coverage ${k} of 4`, itemIds: [1, 2, 3, 4, 5, 6, 7], startedAt: 2000 }));
    expect(worksheetSeriesOf([...old, ...now])).toEqual({ of: 4, items: 7 });
    expect(worksheetSeriesOf([...now, ...old])).toEqual({ of: 4, items: 7 });
  });
  it('a quiz of a series asked for when no series is made: the making of one is offered, with the size asked for', async () => {
    const offered: Array<number | undefined> = [];
    const opened: string[] = [];
    const deps = { listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {}, openSavedQuiz: (id: string) => { opened.push(id); }, makeSeries: (n?: number) => { offered.push(n); } };
    const none = worksheetProgressProvider({ ...deps, listQuizzes: async () => [{ id: 'x', name: 'My quiz', itemIds: [1] }] });
    expect(await none.openWork!({ what: 'quiz', index: 3, of: 15 })).toBe(true);
    expect(offered).toEqual([15]);
    // A series is there but not this quiz of it: nothing to open, and nothing offered over what he made.
    const some = worksheetProgressProvider({ ...deps, listQuizzes: async () => [{ id: 'a', name: 'Coverage 1 of 4', itemIds: [1] }] });
    expect(await some.openWork!({ what: 'quiz', index: 9, of: 15 })).toBe(false);
    expect(offered).toEqual([15]);
    expect(opened).toEqual([]);
  });
  it('starts the problems as a quiz under the task\'s words, and says no to work that is not its own', async () => {
    const started: Array<[number[], string]> = [];
    const opened: string[] = [];
    const p = worksheetProgressProvider({ listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {}, startQuiz: (ids, name) => { started.push([ids, name]); }, listQuizzes: async () => [{ id: 'q7', name: 'Coverage 7 of 15' }], openSavedQuiz: (id) => { opened.push(id); } });
    expect(await p.openWork!({ what: 'problems', groups: ['clark'], from: 1, to: 2, title: 'Clark, problems 1 to 2' })).toBe(true);
    expect(started).toEqual([[[1, 2], 'Clark, problems 1 to 2']]);
    expect(await p.openWork!({ what: 'problems', groups: ['nobody'] })).toBe(false);
    expect(await p.openWork!({ what: 'quiz', index: 7, of: 15 })).toBe(true);
    expect(opened).toEqual(['q7']);
    expect(await p.openWork!({ what: 'quiz', index: 8, of: 15 })).toBe(false);
  });
});
