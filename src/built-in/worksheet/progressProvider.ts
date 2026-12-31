// progressProvider.ts — Worksheets' problems as progress any tool can show
//
// The dashboard's "Progress by paper", offered through the core's
// progress-provider seam (src/services/progressProviders.ts): one group per
// paper, Easy good, Medium middling, Hard poor, not rated the rest. The
// counts are progressByPaper's, the same function the dashboard draws from,
// so the two can never disagree. The mapping is pure and tested in
// tests/unit/worksheetProgressProvider.test.ts.

import type { IProgressGroup, IProgressProvider, IProgressSaved, IProgressSeries, IProgressWork, ProgressState, ProgressWords } from '../../services/progressProviders.js';
import { isWorkbookProblem, progressByPaper, type InsightItem } from './progressInsights.js';
import { normalizeRating, paperLabel } from './problemImport.js';
import { recipeKey } from './recipes.js';
import { examNames, examOfWork, pickedIds } from './workPicks.js';

/** A saved quiz as the provider reads it: its paper ('' none), its problems, finished or not, where it was left and when it began. */
export interface WorksheetQuizRow {
  readonly id: string;
  readonly name: string;
  readonly finishedAt?: number | null;
  readonly paper?: string;
  readonly itemIds?: readonly number[];
  /** The problem it is at, from 0. */
  readonly position?: number;
  readonly startedAt?: number;
}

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
  /** Start a quiz of exactly these problems, in this order, under this name; on `paper` when it is one paper's, with a clock and kept for a piece of work when `more` says so. */
  startQuiz?(ids: number[], name: string, paper?: string, more?: { readonly minutes?: number; readonly key?: string }): void | Promise<void>;
  /** The quiz already made for a piece of work, '' when none. */
  quizOfWork?(key: string): Promise<string>;
  /** Problems in quizzes made for a piece of work and still open. */
  heldForWork?(): Promise<ReadonlySet<number>>;
  /** The saved quizzes: id, name, whether finished, the paper it is on and its problems. */
  listQuizzes?(): Promise<readonly WorksheetQuizRow[]>;
  /** Open a saved quiz where it was left. */
  openSavedQuiz?(id: string): void;
  /** Offer to make a series of quizzes, `count` of them to begin with. */
  makeSeries?(count?: number): void;
}): IProgressProvider {
  // One piece of work is opened at a time: Start pressed twice finds the quiz the first press made.
  let opening: Promise<unknown> = Promise.resolve();
  return {
    id: 'worksheets.problems',
    displayName: 'Problems',
    toolId: 'parallx.worksheet',
    words: WORKSHEET_PROGRESS_WORDS,
    workKinds: ['problems', 'quiz', 'exam'],
    newLabel: 'New Quiz',
    savedLabel: 'Quiz',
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
    async figure(groups) {
      const wanted = new Set(groups);
      const mine = worksheetProgressGroups(await deps.listItems()).filter((g) => wanted.has(g.group));
      const total = mine.reduce((t, g) => t + g.total, 0);
      const rated = mine.reduce((t, g) => t + g.good + g.middling + g.poor, 0);
      return total ? `${rated} of ${total} rated` : '';
    },
    async saved(groups) {
      if (!deps.listQuizzes) return [];
      return worksheetSavedQuizzes(await deps.listQuizzes(), await deps.listItems(), groups);
    },
    async exams() { return examNames(await deps.listItems()); },
    async series() { return deps.listQuizzes ? worksheetSeriesOf(await deps.listQuizzes()) : null; },
    openWork(work) {
      const next = opening.then(() => open(work));
      opening = next.catch(() => {});
      return next;
    },
  };

  async function open(work: IProgressWork): Promise<boolean> {
    if (work.what === 'saved') {
      if (!deps.listQuizzes || !deps.openSavedQuiz || !work.id) return false;
      if (!(await deps.listQuizzes()).some((q) => q.id === work.id)) return false;
      deps.openSavedQuiz(work.id);
      return true;
    }
    if (work.what === 'new') {
      // A new quiz on these papers: all their problems, kept as the paper's when it is one.
      if (!deps.startQuiz || !work.groups || !work.groups.length) return false;
      const ids = worksheetWorkIds(await deps.listItems(), { what: 'problems', groups: work.groups });
      if (!ids.length) return false;
      const one = new Set(work.groups).size === 1 ? work.groups[0] : '';
      deps.startQuiz(ids, work.title || work.groups.map(paperLabel).join(', '), one);
      return true;
    }
    if (work.what === 'quiz') {
      if (!deps.listQuizzes || !deps.openSavedQuiz) return false;
      const quizzes = await deps.listQuizzes();
      const id = worksheetSeriesQuiz(quizzes, work);
      // No series made yet: the making of one is offered, of the size the plan counts on.
      if (!id && deps.makeSeries && !worksheetSeriesOf(quizzes)) { deps.makeSeries(Math.floor(Number(work.of) || 0) || undefined); return true; }
      if (!id) return false;
      deps.openSavedQuiz(id);
      return true;
    }
    if ((work.what !== 'problems' && work.what !== 'exam') || !deps.startQuiz) return false;
    // Opened before: the same quiz, where it was left.
    const kept = work.key && deps.quizOfWork && deps.openSavedQuiz ? await deps.quizOfWork(work.key) : '';
    if (kept) { deps.openSavedQuiz!(kept); return true; }
    const items = await deps.listItems();
    const more = { ...(work.minutes && work.minutes > 0 ? { minutes: work.minutes } : {}), ...(work.key ? { key: work.key } : {}) };
    if (work.what === 'exam') {
      const exam = examOfWork(items, work.title ?? '');
      if (!exam.ids.length) return false;
      await deps.startQuiz(exam.ids, work.title || paperLabel(exam.paper), exam.paper, more);
      return true;
    }
    const ids = work.pick ? pickedIds(items, work, await deps.heldForWork?.()) : worksheetWorkIds(items, work);
    if (!ids.length) return false;
    await deps.startQuiz(ids, work.title || 'Problems', work.groups && new Set(work.groups).size === 1 ? work.groups[0] : '', ...(Object.keys(more).length ? [more] : []));
    return true;
  }
}

/** When a quiz began, as a person reads it: "7 Dec, 14:05". */
const quizStartedLabel = (t: number): string => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * The quizzes saved to these papers: a quiz made on a paper is that paper's;
 * one of no paper (made on several papers together, or anywhere in
 * Worksheets) is theirs when every one of its problems is of a paper asked,
 * so a quiz on a paper and the group tied to it is listed when both are
 * asked, and under neither alone. Open ones first, as the list gives them.
 * Each says where it was left ("2 of 4"), and when it began where two share
 * a name (`started` says a time). Pure but for the default `started`.
 */
export function worksheetSavedQuizzes(quizzes: readonly WorksheetQuizRow[], items: readonly Pick<InsightItem, 'id' | 'paper'>[], groups: readonly string[], started: (t: number) => string = quizStartedLabel): IProgressSaved[] {
  const wanted = new Set(groups);
  const paperOf = new Map(items.map((it) => [it.id, it.paper]));
  const mine = quizzes.filter((q) => {
    if (q.paper) return wanted.has(q.paper);
    const papers = (q.itemIds ?? []).map((id) => paperOf.get(id) ?? '');
    return papers.length > 0 && papers.every((paper) => !!paper && wanted.has(paper));
  });
  const named = new Map<string, number>();
  for (const q of mine) if (q.finishedAt == null) named.set(q.name || 'Quiz', (named.get(q.name || 'Quiz') ?? 0) + 1);
  return mine.map((q) => {
    const label = q.name || 'Quiz';
    const n = q.itemIds?.length ?? 0;
    const bits = [n && q.position != null ? `${Math.min(n, Math.max(0, q.position) + 1)} of ${n}` : '', q.finishedAt == null && (named.get(label) ?? 0) > 1 && q.startedAt ? `started ${started(q.startedAt)}` : ''].filter(Boolean);
    return { id: q.id, label, ...(bits.length ? { detail: bits.join(', ') } : {}), done: q.finishedAt != null };
  });
}

// ── Recipes: the worked methods the solutions name, by the paper they belong to ──

/** An item as the recipes provider reads it. */
export type RecipeItem = Pick<InsightItem, 'id' | 'attemptState'> & { readonly recipe?: string; readonly recipePaper?: string };

const STATE_RANK: Record<string, number> = { hard: 3, medium: 2, easy: 1 };

/**
 * One group per paper the recipes belong to (ws_items.recipe_paper): its
 * recipes, each counted once, in the state of the weakest rating among the
 * problems that follow it (Hard poor, Medium middling, all Easy good; none
 * rated, the rest). Pure.
 */
export function worksheetRecipeGroups(items: readonly RecipeItem[]): IProgressGroup[] {
  const byPaper = new Map<string, Map<string, number>>();
  for (const it of items) {
    const name = it.recipe ?? '';
    const paper = it.recipePaper ?? '';
    if (!name || !paper) continue;
    if (!byPaper.has(paper)) byPaper.set(paper, new Map());
    const recipes = byPaper.get(paper)!;
    const rank = STATE_RANK[normalizeRating(it.attemptState)] ?? 0;
    recipes.set(name, Math.max(recipes.get(name) ?? 0, rank));
  }
  return [...byPaper.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([paper, recipes]) => {
    const ranks = [...recipes.values()];
    return { group: paper, label: paperLabel(paper), total: ranks.length, good: ranks.filter((r) => r === 1).length, middling: ranks.filter((r) => r === 2).length, poor: ranks.filter((r) => r === 3).length };
  });
}

/** The bank's recipe filter for these papers: every recipe of theirs, as recipeKey gives it. Pure. */
export function worksheetRecipeKeys(items: readonly RecipeItem[], papers: readonly string[]): string[] {
  const wanted = new Set(papers);
  return [...new Set(items.filter((it) => it.recipe && it.recipePaper && wanted.has(it.recipePaper)).map((it) => recipeKey(it.recipePaper!, it.recipe!)))].sort();
}

/**
 * A second provider, "Recipes": a paper's recipes as progress, and its door
 * shows them in the Problem Bank, filtered to them. It holds no planned work.
 */
export function worksheetRecipesProvider(deps: {
  listItems(): Promise<readonly RecipeItem[]>;
  onDidChange(listener: () => void): { dispose(): void };
  /** The Problem Bank on these papers, filtered to these recipes (recipeKey values). */
  openBank(papers: readonly string[], recipes: readonly string[]): void;
}): IProgressProvider {
  return {
    id: 'worksheets.recipes',
    displayName: 'Recipes',
    toolId: 'parallx.worksheet',
    words: WORKSHEET_PROGRESS_WORDS,
    async groups() { return worksheetRecipeGroups(await deps.listItems()); },
    onDidChange: (listener) => deps.onDidChange(listener),
    async figure(groups) {
      const wanted = new Set(groups);
      const n = worksheetRecipeGroups(await deps.listItems()).filter((g) => wanted.has(g.group)).reduce((t, g) => t + g.total, 0);
      return n ? `${n} ${n === 1 ? 'recipe' : 'recipes'}` : '';
    },
    async openWork(work) {
      if (work.what !== 'items' || !work.groups || !work.groups.length) return false;
      const keys = worksheetRecipeKeys(await deps.listItems(), work.groups);
      if (!keys.length) return false;
      deps.openBank(work.groups, keys);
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

/** The series of coverage quizzes saved ("Coverage k of N"): the latest made (a series' quizzes begin together; the fuller, then the first listed, when two are as late), its N and the most problems one of its quizzes holds; null when there is none. Begun quizzes of an older series stay saved and do not count. Pure. */
export function worksheetSeriesOf(quizzes: readonly { name: string; itemIds?: readonly number[]; id?: string; startedAt?: number }[]): IProgressSeries | null {
  const by = new Map<number, { n: number; items: number; at: number }>();
  for (const q of quizzes) {
    const m = /^Coverage (\d+) of (\d+)$/.exec(q.name);
    if (!m) continue;
    const s = by.get(Number(m[2])) ?? { n: 0, items: 0, at: 0 };
    by.set(Number(m[2]), { n: s.n + 1, items: Math.max(s.items, q.itemIds?.length ?? 0), at: Math.max(s.at, Number(q.startedAt) || 0) });
  }
  let best: IProgressSeries | null = null; let at = -1; let most = 0;
  for (const [of, s] of by) if (s.at > at || (s.at === at && s.n > most)) { at = s.at; most = s.n; best = { of, items: s.items }; }
  return best;
}

/** The saved quiz that is the index-th of a series ("Coverage k of N"): that k of a series of N first, else that k of the latest series made. Pure. */
export function worksheetSeriesQuiz(quizzes: readonly { id: string; name: string }[], work: IProgressWork): string {
  const k = Math.floor(Number(work.index) || 0);
  if (k < 1) return '';
  const series = quizzes.map((q) => ({ q, m: /^Coverage (\d+) of (\d+)$/.exec(q.name) })).filter((x) => x.m && Number(x.m[1]) === k);
  const exact = series.find((x) => Number(x.m![2]) === Math.floor(Number(work.of) || 0));
  return (exact || series[0])?.q.id ?? '';
}
