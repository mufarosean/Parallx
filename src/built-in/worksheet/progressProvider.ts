// progressProvider.ts — Worksheets' problems as progress any tool can show
//
// The dashboard's "Progress by paper", offered through the core's
// progress-provider seam (src/services/progressProviders.ts): one group per
// paper, Easy good, Medium middling, Hard poor, not rated the rest. The
// counts are progressByPaper's, the same function the dashboard draws from,
// so the two can never disagree. The mapping is pure and tested in
// tests/unit/worksheetProgressProvider.test.ts.

import type { IProgressGroup, IProgressProvider, IProgressWork, ProgressState, ProgressWords } from '../../services/progressProviders.js';
import { isWorkbookProblem, progressByPaper, type InsightItem } from './progressInsights.js';
import { normalizeRating, paperLabel } from './problemImport.js';

/** Worksheets' words for the four states, as its dashboard's legend has them. */
export const WORKSHEET_PROGRESS_WORDS: ProgressWords = { good: 'Easy', middling: 'Medium', poor: 'Hard', rest: 'Not rated' };

const RATING_OF: Record<ProgressState, string> = { good: 'easy', middling: 'medium', poor: 'hard', rest: '' };

/** One group per paper of the dashboard, with the dashboard's counts. Pure. */
export function worksheetProgressGroups(items: readonly InsightItem[]): IProgressGroup[] {
  return progressByPaper(items).map((p) => ({ group: p.paper, label: paperLabel(p.paper), total: p.total, good: p.easy, middling: p.medium, poor: p.hard }));
}

/** The workbook's problems of these papers (one, or several together) whose last rating is that state (rest: never rated). Pure. */
export function worksheetProgressIds(items: readonly InsightItem[], papers: string | readonly string[], state: ProgressState): number[] {
  if (!(state in RATING_OF)) return [];
  const wanted = new Set(typeof papers === 'string' ? [papers] : papers);
  return items.filter((it) => isWorkbookProblem(it) && wanted.has(it.paper) && normalizeRating(it.attemptState) === RATING_OF[state]).map((it) => it.id);
}

export function worksheetProgressProvider(deps: {
  listItems(): Promise<readonly InsightItem[]>;
  onDidChange(listener: () => void): { dispose(): void };
  /** Open the quiz builder with exactly these problems chosen, under this name. */
  openQuiz(ids: number[], name: string): void;
  /** Start a quiz of exactly these problems, in this order, under this name. */
  startQuiz?(ids: number[], name: string): void;
  /** The saved quizzes: id, name, and whether finished. */
  listQuizzes?(): Promise<readonly { id: string; name: string }[]>;
  /** Open a saved quiz where it was left. */
  openSavedQuiz?(id: string): void;
}): IProgressProvider {
  return {
    id: 'worksheets.problems',
    displayName: 'Problems',
    toolId: 'parallx.worksheet',
    words: WORKSHEET_PROGRESS_WORDS,
    workKinds: ['problems', 'quiz'],
    async groups() {
      return worksheetProgressGroups(await deps.listItems());
    },
    onDidChange: (listener) => deps.onDidChange(listener),
    // A paper's problems are in no other paper, so there is no `count`: a reader adds the papers.
    async open(groups, state) {
      const papers = [...new Set(groups)];
      const ids = worksheetProgressIds(await deps.listItems(), papers, state);
      if (!ids.length) return false;
      deps.openQuiz(ids, `${papers.map(paperLabel).join(', ')} ${WORKSHEET_PROGRESS_WORDS[state]}`);
      return true;
    },
    async openWork(work) {
      if (work.what === 'quiz') {
        if (!deps.listQuizzes || !deps.openSavedQuiz) return false;
        const id = worksheetSeriesQuiz(await deps.listQuizzes(), work);
        if (!id) return false;
        deps.openSavedQuiz(id);
        return true;
      }
      if (work.what !== 'problems' || !deps.startQuiz) return false;
      const ids = worksheetWorkIds(await deps.listItems(), work);
      if (!ids.length) return false;
      deps.startQuiz(ids, work.title || 'Problems');
      return true;
    },
  };
}

/** The workbook's problems a plan's task names, in the workbook's order (by id): a range from 1, a random draw, a state, or all. Pure but for the draw. */
export function worksheetWorkIds(items: readonly InsightItem[], work: IProgressWork, random: () => number = Math.random): number[] {
  const wanted = work.groups && work.groups.length ? new Set(work.groups) : null;
  let list = items.filter((it) => isWorkbookProblem(it) && (!wanted || wanted.has(it.paper))).sort((a, b) => a.id - b.id);
  if (work.state) list = list.filter((it) => normalizeRating(it.attemptState) === RATING_OF[work.state as ProgressState]);
  const ids = list.map((it) => it.id);
  if (work.from && work.to) return ids.slice(Math.max(0, work.from - 1), Math.max(0, work.to));
  if (work.count && work.count > 0) {
    const pool = ids.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, work.count);
  }
  return ids;
}

/** The saved quiz that is the index-th of a series ("Coverage k of N"): that k of a series of N first, else that k of the latest series made. Pure. */
export function worksheetSeriesQuiz(quizzes: readonly { id: string; name: string }[], work: IProgressWork): string {
  const k = Math.floor(Number(work.index) || 0);
  if (k < 1) return '';
  const series = quizzes.map((q) => ({ q, m: /^Coverage (\d+) of (\d+)$/.exec(q.name) })).filter((x) => x.m && Number(x.m[1]) === k);
  const exact = series.find((x) => Number(x.m![2]) === Math.floor(Number(work.of) || 0));
  return (exact || series[0])?.q.id ?? '';
}
