// worksheetDoors.test.ts — Worksheets through a paper's doors (piece 4 of
// the Study rebuild): a quiz belongs to one paper and is offered as saved
// from it, a new quiz is made on a paper, and a second provider, Recipes,
// counts a paper's recipes and shows them in the Problem Bank.

import { describe, it, expect, vi } from 'vitest';
import { worksheetProgressProvider, worksheetSavedQuizzes, worksheetRecipeGroups, worksheetRecipeKeys, worksheetRecipesProvider } from '../../src/built-in/worksheet/progressProvider.js';
import { recipeKey } from '../../src/built-in/worksheet/recipes.js';
import { registerProgressProvider, listProgressProviders } from '../../src/services/progressProviders.js';

const item = (id: number, paper: string, attemptState: string, recipe = '', recipePaper = recipe ? paper : '') => ({
  id, title: `P${id}`, paper, source: 'rf', kind: 'quant', quadrant: 0, attemptState, attemptCount: 0, seconds: 0, lastAttemptAt: 0, recipe, recipePaper,
});
const bank = [
  item(1, 'mack1994', 'easy', 'MSE Calculation'), item(2, 'mack1994', 'hard', 'MSE Calculation'), item(3, 'mack1994', '', 'Variance of Reserves'), item(4, 'mack1994', ''),
  item(5, 'clark', 'medium', 'LDF Curve Fit'), item(6, 'clark', ''), item(7, 'clark', 'easy'),
];
const quizzes = [
  { id: 'q1', name: 'Chain Ladder Drill', paper: 'mack1994', itemIds: [1, 2, 3, 4], finishedAt: null },
  { id: 'q2', name: 'Mixed Review', paper: '', itemIds: [1, 5], finishedAt: null },
  // From before a quiz kept its paper: all of one paper's problems, so that paper's.
  { id: 'q3', name: 'Old Mack', paper: '', itemIds: [2, 3], finishedAt: 123 },
  // Made on Clark though it holds a Mack problem: the paper it was made on wins.
  { id: 'q4', name: 'Clark Set', paper: 'clark', itemIds: [5, 1], finishedAt: null },
];

describe('a quiz saved to one paper', () => {
  it('is the paper\'s it was made on, else the one paper of all its problems; a quiz of two papers is on neither', () => {
    expect(worksheetSavedQuizzes(quizzes, bank, ['mack1994'])).toEqual([{ id: 'q1', label: 'Chain Ladder Drill', done: false }, { id: 'q3', label: 'Old Mack', done: true }]);
    expect(worksheetSavedQuizzes(quizzes, bank, ['clark'])).toEqual([{ id: 'q4', label: 'Clark Set', done: false }]);
    expect(worksheetSavedQuizzes(quizzes, bank, ['venter'])).toEqual([]);
  });

  it('is offered by the Problems provider, and opened where it was left; one it does not have is refused', async () => {
    const opened: string[] = [];
    const p = worksheetProgressProvider({ listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {}, listQuizzes: async () => quizzes, openSavedQuiz: (id) => { opened.push(id); } });
    expect((await p.saved!(['mack1994'])).map((s) => s.label)).toEqual(['Chain Ladder Drill', 'Old Mack']);
    expect(await p.openWork!({ what: 'saved', id: 'q1' })).toBe(true);
    expect(opened).toEqual(['q1']);
    expect(await p.openWork!({ what: 'saved', id: 'gone' })).toBe(false);
    expect(await p.openWork!({ what: 'saved' })).toBe(false);
  });

  it('a new quiz on a paper is all its problems, kept as the paper\'s; on several papers, no one paper\'s', async () => {
    const started: Array<[number[], string, string | undefined]> = [];
    const p = worksheetProgressProvider({ listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {}, startQuiz: (ids, name, paper) => { started.push([ids, name, paper]); } });
    expect(await p.openWork!({ what: 'new', groups: ['mack1994'], title: 'Mack (1994)' })).toBe(true);
    expect(started.at(-1)).toEqual([[1, 2, 3, 4], 'Mack (1994)', 'mack1994']);
    expect(await p.openWork!({ what: 'new', groups: ['mack1994', 'clark'] })).toBe(true);
    expect(started.at(-1)![2]).toBe('');
    expect(await p.openWork!({ what: 'new', groups: ['venter'] })).toBe(false);
    // A plan's task of one paper's problems is that paper's quiz too.
    expect(await p.openWork!({ what: 'problems', groups: ['clark'], title: 'Clark' })).toBe(true);
    expect(started.at(-1)).toEqual([[5, 6, 7], 'Clark', 'clark']);
    // It has no view of its own of a paper's items.
    expect(await p.openWork!({ what: 'items', groups: ['clark'] })).toBe(false);
  });

  it('a quiz asked for several papers together (a paper and a group tied to it) is listed under them together, and under neither alone', async () => {
    const made: any[] = [];
    const p = worksheetProgressProvider({
      listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {},
      startQuiz: (ids, name, paper) => { made.unshift({ id: `n${made.length + 1}`, name, paper: paper ?? '', itemIds: ids, finishedAt: null, position: 0 }); },
      listQuizzes: async () => made,
    });
    expect(await p.openWork!({ what: 'new', groups: ['mack1994', 'clark'], title: 'Mack (1994)' })).toBe(true);
    expect((await p.saved!(['mack1994', 'clark'])).map((s) => s.label)).toEqual(['Mack (1994)']);
    expect(await p.saved!(['mack1994'])).toEqual([]);
    expect(await p.saved!(['clark'])).toEqual([]);
    // The same rule for a quiz of no paper made anywhere: all its problems within the papers asked.
    expect(worksheetSavedQuizzes(quizzes, bank, ['mack1994', 'clark']).map((s) => s.id)).toEqual(['q1', 'q2', 'q3', 'q4']);
    expect(worksheetSavedQuizzes(quizzes, bank, ['mack1994']).map((s) => s.id)).not.toContain('q2');
  });

  it('says where each saved quiz was left, and when it was started where two share a name; it offers New Quiz', async () => {
    const rows = [
      { id: 'a', name: 'Mack (1994)', paper: 'mack1994', itemIds: [1, 2, 3, 4], finishedAt: null, position: 1, startedAt: 1000 },
      { id: 'b', name: 'Mack (1994)', paper: 'mack1994', itemIds: [1, 2, 3, 4], finishedAt: null, position: 0, startedAt: 2000 },
      { id: 'c', name: 'Chain Ladder Drill', paper: 'mack1994', itemIds: [1, 2], finishedAt: null, position: 9, startedAt: 3000 },
    ];
    const when = (t: number) => `day ${t / 1000}`;
    expect(worksheetSavedQuizzes(rows, bank, ['mack1994'], when)).toEqual([
      { id: 'a', label: 'Mack (1994)', detail: '2 of 4, started day 1', done: false },
      { id: 'b', label: 'Mack (1994)', detail: '1 of 4, started day 2', done: false },
      { id: 'c', label: 'Chain Ladder Drill', detail: '2 of 2', done: false },
    ]);
    const p = worksheetProgressProvider({ listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {} });
    expect(p.newLabel).toBe('New Quiz');
  });

  it('adds no start time to an open quiz whose only namesake is finished', () => {
    const rows = [
      { id: 'a', name: 'Mack (1994)', paper: 'mack1994', itemIds: [1, 2, 3, 4], finishedAt: 5000, position: 3, startedAt: 1000 },
      { id: 'b', name: 'Mack (1994)', paper: 'mack1994', itemIds: [1, 2, 3, 4], finishedAt: null, position: 0, startedAt: 2000 },
    ];
    const open = worksheetSavedQuizzes(rows, bank, ['mack1994'], (t: number) => `day ${t / 1000}`).find((q) => q.id === 'b');
    expect(open).toEqual({ id: 'b', label: 'Mack (1994)', detail: '1 of 4', done: false });
  });

  it('says how many of a paper\'s problems are rated, in its own words', async () => {
    const p = worksheetProgressProvider({ listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: () => {} });
    expect(await p.figure!(['mack1994'])).toBe('2 of 4 rated');
    expect(await p.figure!(['mack1994', 'clark'])).toBe('4 of 7 rated');
    expect(await p.figure!(['venter'])).toBe('');
  });
});

describe('Recipes', () => {
  it('counts a paper\'s recipes once each, in the state of the weakest rating among their problems', () => {
    expect(worksheetRecipeGroups(bank)).toEqual([
      { group: 'clark', label: 'Clark', total: 1, good: 0, middling: 1, poor: 0 },
      { group: 'mack1994', label: 'Mack (1994)', total: 2, good: 0, middling: 0, poor: 1 },
    ]);
  });

  it('is a provider named Recipes whose door shows the paper\'s recipes in the Problem Bank', async () => {
    const openBank = vi.fn();
    const p = worksheetRecipesProvider({ listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openBank });
    expect(p.displayName).toBe('Recipes');
    expect(p.workKinds).toBeUndefined();
    expect(await p.figure!(['mack1994'])).toBe('2 recipes');
    expect(await p.figure!(['clark'])).toBe('1 recipe');
    expect(await p.openWork!({ what: 'items', groups: ['mack1994'] })).toBe(true);
    expect(openBank).toHaveBeenCalledWith(['mack1994'], [recipeKey('mack1994', 'MSE Calculation'), recipeKey('mack1994', 'Variance of Reserves')].sort());
    expect(worksheetRecipeKeys(bank, ['mack1994'])).not.toContain(recipeKey('clark', 'LDF Curve Fit'));
    expect(await p.openWork!({ what: 'items', groups: ['venter'] })).toBe(false);
    expect(await p.openWork!({ what: 'new', groups: ['mack1994'] })).toBe(false);
    const reg = registerProgressProvider(p);
    expect(listProgressProviders().some((x) => x.id === 'worksheets.recipes')).toBe(true);
    reg.dispose();
    expect(listProgressProviders().some((x) => x.id === 'worksheets.recipes')).toBe(false);
  });
});
