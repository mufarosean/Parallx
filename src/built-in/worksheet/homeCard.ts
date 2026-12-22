// homeCard.ts — what Worksheets has for Home: the quiz left open, and its
// quizzes among the things last worked on.
//
// One card while a quiz is open: which problem it stands on, its name, and
// Resume, which opens it where it was left. No open quiz: no card, or, with
// no quiz ever made, its first step (New Sheet…). The feed gets every quiz,
// open or completed, by last use. Home asks when it opens and when a quiz
// moved or the data changed. (A sheet file is a file: the Explorer gives
// Home those.)

import type { IDisposable } from '../../platform/lifecycle.js';
import type { ToolHomeCard, ToolHomeCardProvider } from '../../api/homeApi.js';
import { practiceListeners, state } from './state.js';
import type { HomeItem, HomeSource } from '../../services/homeSources.js';
import { getOpenQuizSession, getQuizSession, listQuizSessions, onWorksheetDataChanged, type QuizSessionRow } from './worksheetData.js';
import { OPEN_QUIZ_COMMAND } from './panes/rosterPane.js';

/** The open quiz as Home's card. `position` counts problems from 0; past the last one it is on its summary. */
export function quizHomeCard(quiz: { readonly id: string; readonly name: string; readonly problems: number; readonly position: number } | null): ToolHomeCard | null {
  if (!quiz || quiz.problems <= 0) return null;
  const at = Math.max(1, Math.min(quiz.position + 1, quiz.problems));
  return {
    id: 'quiz', icon: 'calculator', number: `${at} of ${quiz.problems}`,
    line: `${quiz.name || 'Quiz'}, the quiz you left open.`,
    action: { label: 'Resume', icon: 'arrow-right', command: OPEN_QUIZ_COMMAND, args: [quiz.id] },
  };
}

/** Worksheets' first step: a card with no number. */
export const WORKSHEET_FIRST_STEP: ToolHomeCard = {
  id: 'quiz', icon: 'calculator', line: 'A spreadsheet of your own, kept as a file in this workspace.',
  action: { label: 'New Sheet…', icon: 'plus', command: 'worksheet.newSheet' },
};

/** A quiz as a thing for Home's feed. */
export function quizHomeItem(quiz: QuizSessionRow, open: (id: string) => void): HomeItem {
  const problems = quiz.itemIds.length;
  const at = Math.max(1, Math.min(quiz.position + 1, problems));
  return {
    id: quiz.id, title: quiz.name || 'Quiz', kind: 'Quiz', icon: 'calculator',
    where: quiz.paper || undefined,
    summary: quiz.finishedAt != null ? 'Completed.' : `Left open on problem ${at} of ${problems}.`,
    stat: { value: String(problems), unit: problems === 1 ? 'problem' : 'problems' },
    touchedAt: quiz.finishedAt ?? quiz.touchedAt,
    open: () => open(quiz.id),
  };
}

interface HomeApi {
  home?: { registerCardProvider?(provider: ToolHomeCardProvider): IDisposable; registerSource?(source: HomeSource): IDisposable };
}

/** What both the card and the feed listen to: a quiz moved, or the data changed. */
const onQuizzesChanged = (listener: () => void): IDisposable => {
  const heard = (): void => listener();
  practiceListeners.add(heard);
  const data = onWorksheetDataChanged(heard);
  return { dispose: () => { practiceListeners.delete(heard); data.dispose(); } };
};

/** Gives Home the quizzes while Worksheets runs. `open` opens one by id. */
export function registerWorksheetHomeFeed(api: HomeApi, open: (id: string) => void): IDisposable | undefined {
  return api.home?.registerSource?.({
    id: 'quizzes', label: 'Worksheets',
    listRecent: async (limit) => (await listQuizSessions(limit)).map((q) => quizHomeItem(q, open)).sort((a, b) => b.touchedAt - a.touchedAt),
    find: async (ids) => (await Promise.all(ids.map((id) => getQuizSession(id)))).filter((q): q is QuizSessionRow => !!q && q.itemIds.length > 0).map((q) => quizHomeItem(q, open)),
    onDidChange: onQuizzesChanged,
  });
}

/** Gives Home the card while Worksheets runs. */
export function registerWorksheetHomeCard(api: HomeApi): IDisposable | undefined {
  return api.home?.registerCardProvider?.({
    id: 'quiz',
    read: async () => {
      // The quiz in memory is ahead of the stored one by the step just taken.
      // A finished quiz in memory (just completed, or opened to review) says nothing about the ones still open: those are in storage.
      const live = state.practice;
      if (live && !live.finishedAt) return quizHomeCard({ id: live.id, name: live.name, problems: live.ids.length, position: live.index });
      const row = await getOpenQuizSession();
      if (row) return quizHomeCard({ id: row.id, name: row.name, problems: row.itemIds.length, position: row.position });
      return (await listQuizSessions(1)).length === 0 ? WORKSHEET_FIRST_STEP : null;
    },
    onDidChange: onQuizzesChanged,
  });
}
