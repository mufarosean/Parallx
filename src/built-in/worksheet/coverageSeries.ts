// coverageSeries.ts — Worksheets: New Coverage Quizzes…, the series made and saved.
//
// Asks how many quizzes (15 to begin with) and how many problems each (the
// bank divided by that, rounded up), draws them with buildCoverageQuizzes,
// and saves each as a quiz of its own, "Coverage k of N", open in Quizzes like
// any quiz, listed in its order. A new series takes the place of the coverage
// quizzes of an earlier one not yet started (none of their problems rated);
// those he has started (or has open) stay. Nothing is made without problems in the bank, or
// when the asking is left.

import { buildCoverageQuizzes } from './coverageQuizzes.js';
import { listItems, saveQuizSession, notifyWorksheetViewsChanged, run } from './worksheetData.js';
import { state } from './state.js';
import { openWorksheet } from './actions.js';

const ASK_WHOLE = (s: string): string | undefined => (whole(s) >= 1 ? undefined : 'Enter a whole number of 1 or more.');
const whole = (s: string | undefined): number => { const n = Math.floor(Number(String(s ?? '').trim())); return Number.isFinite(n) ? n : 0; };

/** `suggest`: the count the first box opens with (a plan's, when it asks for a series that is not made). */
export async function newCoverageQuizzes(suggest?: number): Promise<number> {
  const win = state.api?.window;
  const bank = await listItems().catch(() => []);
  if (!bank.length) { await win?.showInformationMessage?.('The Problem Bank has no problems yet. Import a workbook first.'); return 0; }
  const count = whole(await win?.showInputBox?.({ prompt: 'How many quizzes? Together they go through the whole bank.', value: String(suggest && suggest >= 1 ? Math.floor(suggest) : 15), validateInput: ASK_WHOLE }));
  if (count < 1) return 0;
  const size = whole(await win?.showInputBox?.({ prompt: `How many problems in each of the ${count} quizzes?`, value: String(Math.ceil(bank.length / count)), validateInput: ASK_WHOLE }));
  if (size < 1) return 0;
  const quizzes = buildCoverageQuizzes(bank.map((it) => ({ id: it.id, paper: String(it.paper ?? '') })), count, size);
  // An earlier series' quizzes he has not begun go: still at their first problem, nothing rated, skipped,
  // or marked in them, and not the quiz open now. One series of a name shows; anything begun stays.
  await run(`DELETE FROM ws_quiz_session WHERE finished_at IS NULL AND position = 0 AND name GLOB 'Coverage [0-9]* of [0-9]*'
    AND COALESCE(skipped, '[]') = '[]' AND COALESCE(marked, '[]') = '[]' AND id <> ?
    AND NOT EXISTS (SELECT 1 FROM ws_attempts a WHERE a.session_id = ws_quiz_session.id)`, [state.practice?.id ?? '']);
  const now = Date.now();
  for (let k = 0; k < quizzes.length; k++) {
    const id = crypto.randomUUID();
    await saveQuizSession({ id, name: `Coverage ${k + 1} of ${quizzes.length}`, itemIds: quizzes[k], position: 0, skipped: [], marked: [], startedAt: now, finishedAt: null });
    // Quizzes lists open quizzes by last use: Coverage 1 the latest, so the series reads 1 to N.
    await run('UPDATE ws_quiz_session SET touched_at = ? WHERE id = ?', [now - k, id]);
  }
  notifyWorksheetViewsChanged();
  // Said, not awaited: Quizzes opens now, and a screen reader hears what was made.
  void win?.showInformationMessage?.(`Made ${quizzes.length} coverage ${quizzes.length === 1 ? 'quiz' : 'quizzes'} of ${Math.min(size, bank.length)} problems each.`);
  await openWorksheet('quizzes', 'Quizzes');
  return quizzes.length;
}
