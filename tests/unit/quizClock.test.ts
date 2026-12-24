// quizClock.test.ts — a time limit a quiz carries (src/built-in/worksheet/quizClock.ts): what is
// taken for a limit, and what the clock in the quiz's bar says. Every time is handed in.

import { describe, it, expect, vi } from 'vitest';

vi.mock('../../src/built-in/worksheet/worksheetData', () => ({ getRow: vi.fn(async () => null), run: vi.fn(async () => ({})) }));

import { quizMinutesOf, quizClockWords, QUIZ_MINUTES_MAX, setQuizMinutes, getQuizMinutes } from '../../src/built-in/worksheet/quizClock';
import { getRow, run } from '../../src/built-in/worksheet/worksheetData';

describe('a quiz\'s time limit', () => {
  it('is whole minutes from 1 to a day; anything else is no limit', () => {
    expect(quizMinutesOf(45)).toBe(45);
    expect(quizMinutesOf('90')).toBe(90);
    expect(quizMinutesOf(12.9)).toBe(12);
    expect(quizMinutesOf(QUIZ_MINUTES_MAX + 500)).toBe(QUIZ_MINUTES_MAX);
    for (const v of [0, -5, '', null, undefined, 'soon', NaN, 0.4]) expect(quizMinutesOf(v)).toBe(0);
  });

  it('counts down from the quiz\'s start as h:mm:ss, and says Time once it is up', () => {
    const start = 1_800_000_000_000;
    expect(quizClockWords(start, 90, start)).toEqual({ left: 90 * 60_000, words: '1:30:00' });
    expect(quizClockWords(start, 90, start + 1_000).words).toBe('1:29:59');
    expect(quizClockWords(start, 45, start + 44 * 60_000 + 55_000).words).toBe('0:00:05');
    expect(quizClockWords(start, 45, start + 45 * 60_000).words).toBe('Time');
    expect(quizClockWords(start, 45, start + 3 * 3_600_000)).toEqual({ left: -135 * 60_000, words: 'Time' });
  });

  it('is kept with the quiz: a limit writes its row, none takes it away, and what is read back is a limit or 0', async () => {
    await setQuizMinutes('quiz-1', 45);
    expect(vi.mocked(run).mock.calls.at(-1)).toEqual([expect.stringMatching(/^INSERT INTO ws_quiz_clock/), ['quiz-1', 45]]);
    await setQuizMinutes('quiz-1', 0);
    expect(vi.mocked(run).mock.calls.at(-1)).toEqual(['DELETE FROM ws_quiz_clock WHERE session_id = ?', ['quiz-1']]);
    const calls = vi.mocked(run).mock.calls.length;
    await setQuizMinutes('', 45);
    expect(vi.mocked(run).mock.calls.length).toBe(calls);
    vi.mocked(getRow).mockResolvedValueOnce({ minutes: 30 });
    expect(await getQuizMinutes('quiz-1')).toBe(30);
    expect(await getQuizMinutes('quiz-2')).toBe(0);
    vi.mocked(getRow).mockRejectedValueOnce(new Error('no table'));
    expect(await getQuizMinutes('quiz-3')).toBe(0);
  });
});
