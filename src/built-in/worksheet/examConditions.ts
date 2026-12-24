// Worksheets: exam conditions. A problem in a quiz that is still open is
// worked as in the exam: its solution cannot be shown and it cannot be rated
// until the quiz is completed. One rule for every quiz, timed or not, with no
// setting. A problem opened on its own, or one of a completed quiz, is as it
// always was.
import { createBlock } from '../../ui/kit.js';
import { state } from './state.js';

/** True while this problem is in the quiz that is open (not yet completed). */
export function underExamConditions(itemId: number): boolean {
  const quiz = state.practice;
  return !!quiz && quiz.finishedAt == null && quiz.ids.includes(itemId);
}

/** What stands where Reveal Solution and the rating would be, saying when they come. */
export function examConditionsChip(): HTMLElement {
  const chip = createBlock(null, 'span', { className: 'ws-chip ws-chip--muted ws-exam-chip', text: 'Solution and rating after Complete Quiz' });
  chip.title = 'Exam conditions: while a quiz is open its problems are worked without their solutions. Complete Quiz (on the quiz summary) brings Reveal Solution and the rating to every problem in it.';
  return chip;
}
