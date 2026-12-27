// worksheetWorkPicks.test.ts — the problems Worksheets chooses for a plan's task.
import { describe, it, expect, vi } from 'vitest';
import { examNames, examOfWork, pickedIds, spreadOverPapers } from '../../src/built-in/worksheet/workPicks.js';
import { worksheetProgressProvider } from '../../src/built-in/worksheet/progressProvider.js';

const NOW = Date.UTC(2027, 0, 10, 12);
const ago = (days: number) => NOW - days * 86400000;
const item = (id: number, paper: string, more: Record<string, unknown> = {}) => ({
  id, title: `P${id}`, paper, source: 'rf', kind: 'quant', quadrant: 0, attemptState: '', attemptCount: 0, seconds: 0, lastAttemptAt: 0, tags: '', ...more,
}) as Parameters<typeof pickedIds>[0][number];
const rated = (state: string, days: number) => ({ attemptState: state, attemptCount: 1, lastAttemptAt: ago(days) });

const bank = [
  item(1, 'clark'), item(2, 'clark'), item(3, 'clark'), item(4, 'clark'), item(5, 'clark', rated('hard', 5)), item(6, 'clark', { worked: true }),
  item(10, 'mack1994'), item(11, 'mack1994', { ...rated('medium', 9), starred: true, tags: 'final' }), item(12, 'mack1994', { ...rated('medium', 2), starred: true }),
  item(20, 'friedland'), item(21, 'friedland', { ...rated('hard', 1), starred: true, tags: 'x, final' }),
  item(30, 'clark', { source: 'custom', starred: true }), item(31, 'clark', { kind: 'essay', starred: true }), item(32, 'clark', { source: 'custom' }),
  item(41, 'pe1', { source: 'exam', title: 'PE1 Q2' }), item(42, 'pe1', { source: 'exam', title: 'PE1 Q10' }), item(43, 'pe1', { source: 'exam', title: 'PE1 Q1' }),
];
const papers = ['clark', 'mack1994', 'friedland'];
const ask = (more: object) => pickedIds(bank, { what: 'problems', groups: papers, ...more }, new Set(), NOW);

describe('new problems', () => {
  it('are the workbook\'s never rated and never worked, spread over the papers', () => {
    expect(ask({ pick: 'new' }).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 10, 20]);
    const three = ask({ pick: 'new', count: 3, key: 'k' });
    expect(new Set(three.map((id) => bank.find((b) => b.id === id)!.paper)).size).toBe(3);
  });
  it('are the same ones for the same task, and leave out what another task\'s open quiz holds', () => {
    expect(ask({ pick: 'new', count: 4, key: 'a' })).toEqual(ask({ pick: 'new', count: 4, key: 'a' }));
    expect(pickedIds(bank, { what: 'problems', groups: papers, pick: 'new' }, new Set([1, 2, 10]), NOW).sort((a, b) => a - b)).toEqual([3, 4, 20]);
  });
  it('stay in the papers named, and none left is none', () => {
    expect(ask({ groups: ['mack1994'], pick: 'new' })).toEqual([10]);
    expect(pickedIds(bank.filter((b) => b.attemptState), { what: 'problems', pick: 'new' }, new Set(), NOW)).toEqual([]);
  });
});

describe('starred problems, and the ones due again', () => {
  it('takes every starred problem but an essay, from any bank; a tag narrows them', () => {
    expect(ask({ pick: 'starred' }).sort((a, b) => a - b)).toEqual([11, 12, 21, 30]);
    expect(ask({ pick: 'starred', tag: 'Final' }).sort((a, b) => a - b)).toEqual([11, 21]);
    expect(ask({ pick: 'starred', count: 2 })).toHaveLength(2);
  });
  it('takes Hard after three days and Medium after seven, the longest waiting first', () => {
    expect(ask({ pick: 'due' })).toEqual([11, 5]);
  });
  it('spreads evenly: no paper gives a second before each gave one', () => {
    const got = spreadOverPapers(bank.filter((b) => b.source === 'rf' && b.kind === 'quant'), 3, 's').map((id) => bank.find((b) => b.id === id)!.paper);
    expect(new Set(got).size).toBe(3);
  });
});

describe('a practice exam', () => {
  it('is found by the name a person reads, its questions in the exam\'s order', () => {
    expect(examNames(bank)).toEqual(['Practice Exam 1']);
    expect(examOfWork(bank, 'practice exam 1')).toEqual({ paper: 'pe1', ids: [43, 41, 42] });
    expect(examOfWork(bank, 'Practice Exam 7')).toEqual({ paper: '', ids: [] });
    expect(examOfWork(bank, '')).toEqual({ paper: '', ids: [] });
  });
});

describe('openWork with a key', () => {
  const provider = (kept: string) => {
    const deps = { listItems: async () => bank, onDidChange: () => ({ dispose() {} }), openQuiz: vi.fn(), startQuiz: vi.fn(), openSavedQuiz: vi.fn(), quizOfWork: vi.fn(async () => kept), heldForWork: async () => new Set<number>() };
    return { deps, p: worksheetProgressProvider(deps) };
  };
  it('makes the quiz kept under the key the first time, with an exam\'s minutes', async () => {
    const { deps, p } = provider('');
    expect(await p.openWork!({ what: 'exam', title: 'Practice Exam 1', minutes: 240, key: 't:9' })).toBe(true);
    expect(deps.startQuiz).toHaveBeenCalledWith([43, 41, 42], 'Practice Exam 1', 'pe1', { minutes: 240, key: 't:9' });
    expect(await p.openWork!({ what: 'exam', title: 'Practice Exam 2', key: 't:10' })).toBe(false);
  });
  it('opens that quiz again the next time, drawing nothing', async () => {
    const { deps, p } = provider('quiz-1');
    expect(await p.openWork!({ what: 'problems', groups: papers, pick: 'new', count: 3, key: 't:9' })).toBe(true);
    expect(deps.openSavedQuiz).toHaveBeenCalledWith('quiz-1');
    expect(deps.startQuiz).not.toHaveBeenCalled();
  });
  it('opens one at a time: Start pressed twice makes one quiz, and two tasks started together keep their own', async () => {
    const made: { name: string; key: string }[] = []; const opened: string[] = [];
    const tick = () => new Promise((r) => setTimeout(r, 2));
    const p = worksheetProgressProvider({
      listItems: async () => { await tick(); return bank; }, onDidChange: () => ({ dispose() {} }), openQuiz: vi.fn(),
      quizOfWork: async (key) => { await tick(); return made.find((m) => m.key === key)?.name ?? ''; },
      openSavedQuiz: (id) => { opened.push(id); }, startQuiz: async (_ids, name, _paper, more) => { await tick(); made.push({ name, key: more?.key ?? '' }); },
    });
    const work = (key: string) => ({ what: 'problems' as const, groups: papers, pick: 'new' as const, count: 2, title: key, key });
    expect(await Promise.all([p.openWork!(work('mon')), p.openWork!(work('mon')), p.openWork!(work('tue'))])).toEqual([true, true, true]);
    expect(made).toEqual([{ name: 'mon', key: 'mon' }, { name: 'tue', key: 'tue' }]);
    expect(opened).toEqual(['mon']);
  });
  it('says the exams it holds', async () => { expect(await provider('').p.exams!()).toEqual(['Practice Exam 1']); });
});
