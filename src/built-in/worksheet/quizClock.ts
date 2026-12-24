// quizClock.ts — a time limit a quiz carries
//
// A quiz may be timed: so many minutes from its start, counted down in its
// bar. A Campaign exam block gives its quiz a clock (planPane.ts,
// examClockFor); a quiz made in the builder carries its own, kept here
// (ws_quiz_clock, a row only for a timed quiz). The clock says "Time" when
// it runs out and stops nothing: finishing the line and completing the quiz
// are his.

import { getRow, run } from './worksheetData.js';

/** The longest time limit a quiz takes, in minutes (a day). */
export const QUIZ_MINUTES_MAX = 24 * 60;

/** A time limit as typed: whole minutes from 1 to the most allowed, else 0 (no limit). */
export function quizMinutesOf(value: unknown): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(QUIZ_MINUTES_MAX, n) : 0;
}

/** Give a quiz its time limit; 0 takes it away. */
export async function setQuizMinutes(sessionId: string, minutes: number): Promise<void> {
  const m = quizMinutesOf(minutes);
  if (!sessionId) return;
  if (m) await run('INSERT INTO ws_quiz_clock (session_id, minutes) VALUES (?, ?) ON CONFLICT(session_id) DO UPDATE SET minutes = excluded.minutes', [sessionId, m]);
  else await run('DELETE FROM ws_quiz_clock WHERE session_id = ?', [sessionId]);
}

/** A quiz's own time limit in minutes; 0 when it has none. */
export async function getQuizMinutes(sessionId: string): Promise<number> {
  const row = await getRow('SELECT minutes FROM ws_quiz_clock WHERE session_id = ?', [sessionId]).catch(() => null);
  return quizMinutesOf(row?.['minutes']);
}

/** What is left of a limit that began at `startedAt`, as the bar shows it: "1:29:59", and "Time" once it is up. */
export function quizClockWords(startedAt: number, minutes: number, now: number): { left: number; words: string } {
  const left = startedAt + minutes * 60_000 - now;
  const s = Math.max(0, Math.floor(left / 1000));
  return { left, words: left > 0 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : 'Time' };
}
