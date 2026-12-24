// @vitest-environment jsdom
// Worksheets' exam conditions (src/built-in/worksheet/examConditions.ts): a problem of a quiz that is
// still open is under them; one opened on its own, or one of a completed quiz, is not.
import { afterEach, describe, expect, it } from 'vitest';
import { examConditionsChip, underExamConditions } from '../../src/built-in/worksheet/examConditions';
import { state } from '../../src/built-in/worksheet/state';

const quiz = (ids: number[], finishedAt: number | null) => ({ id: 'q1', name: 'Quiz', ids, index: 0, startedAt: 1, skipped: new Set<number>(), marked: new Set<number>(), finishedAt }) as unknown as typeof state.practice;

describe('exam conditions', () => {
  afterEach(() => { state.practice = null; });

  it('hold for a problem of the open quiz, and for no other', () => {
    state.practice = quiz([4, 7], null);
    expect(underExamConditions(4)).toBe(true);
    expect(underExamConditions(7)).toBe(true);
    expect(underExamConditions(9)).toBe(false);
  });

  it('end when the quiz is completed, and never hold with no quiz', () => {
    state.practice = quiz([4, 7], 1700000000000);
    expect(underExamConditions(4)).toBe(false);
    state.practice = null;
    expect(underExamConditions(4)).toBe(false);
  });

  it('says in words where the solution and the rating went', () => {
    const chip = examConditionsChip();
    expect(chip.textContent).toBe('Solution and rating after Complete Quiz');
    expect(chip.title).toMatch(/Complete Quiz/);
  });
});
