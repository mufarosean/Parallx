// workPicks.ts — the problems Worksheets chooses for a plan's task
//
// A plan kept by another tool asks for "12 new problems" or "every starred
// one"; which those are, only the bank knows (IProgressWork.pick,
// src/services/progressProviders.ts). What was opened for a task is kept
// under the plan's own key for it (ws_quiz_work), so opening the task again
// is the same quiz where it was left. The choosing is pure and tested in
// tests/unit/worksheetWorkPicks.test.ts.

import type { IProgressWork } from '../../services/progressProviders.js';
import { computeInsights, isWorkbookProblem, type InsightItem } from './progressInsights.js';
import { normalizeRating, paperKey, paperLabel } from './problemImport.js';
import { itemTags } from './practiceSession.js';
import { getRow, allRows, getQuizSession, run } from './worksheetData.js';

/** A small steady number from words: an order that is the same each time it is asked for. */
export function hash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * `count` of these problems taken round robin across their papers, the paper
 * with the most left first, never-attempted ones ahead of ones seen before,
 * in an order `seed` fixes.
 */
export function spreadOverPapers(pool: readonly InsightItem[], count: number, seed: string): number[] {
  const byPaper = new Map<string, InsightItem[]>();
  for (const it of pool) { if (!byPaper.has(it.paper)) byPaper.set(it.paper, []); byPaper.get(it.paper)!.push(it); }
  const rank = (it: InsightItem) => (it.attemptCount === 0 && !it.attemptState ? 0 : 1);
  const queues = [...byPaper.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([, list]) => list.sort((a, b) => rank(a) - rank(b) || hash(`${seed}:${a.id}`) - hash(`${seed}:${b.id}`)));
  const out: number[] = [];
  const n = Math.max(0, Math.min(count, pool.length));
  while (out.length < n) for (const q of queues) { const next = out.length < n ? q.shift() : undefined; if (next) out.push(next.id); }
  return out;
}

/**
 * The problems a task's `pick` means, `count` at most (all when it names
 * none), only those carrying `tag` when it names one:
 * - new: the workbook's problems never rated and never worked, spread over the papers; `held` (problems already
 *   given to another task's open quiz) are left out, since they are unrated until that quiz is completed;
 * - starred: every starred problem of the papers, whichever bank it came from, essays left out;
 * - due: rated Hard three or more days ago or Medium seven or more, the longest waiting first.
 */
export function pickedIds(items: readonly InsightItem[], work: IProgressWork, held: ReadonlySet<number> = new Set(), now: number = Date.now()): number[] {
  const wanted = work.groups && work.groups.length ? new Set(work.groups) : null;
  const tag = String(work.tag ?? '').trim().toLowerCase();
  const mine = items.filter((it) => !!it.paper && (!wanted || wanted.has(it.paper)) && (!tag || itemTags(it.tags ?? '').some((t) => t.toLowerCase() === tag)));
  const count = work.count && work.count > 0 ? Math.floor(work.count) : mine.length;
  const seed = work.key || work.title || '';
  switch (work.pick) {
    case 'new': return spreadOverPapers(mine.filter((it) => isWorkbookProblem(it) && !normalizeRating(it.attemptState) && !it.worked && !held.has(it.id)), count, seed);
    case 'starred': return spreadOverPapers(mine.filter((it) => !!it.starred && it.kind !== 'essay'), count, seed);
    case 'due': return computeInsights(mine, [], [], now).due.slice(0, count).map((d) => d.item.id);
    default: return [];
  }
}

/** The practice exams the bank holds: each its own paper (pe1, pe2…), named as a person reads it, in order. */
export function examNames(items: readonly InsightItem[]): string[] {
  return [...new Set(items.filter((it) => it.source === 'exam' && it.paper).map((it) => paperLabel(it.paper)))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** An exam's questions in the exam's order: the paper's items by sheet number. */
export function examItems(paper: string, items: readonly InsightItem[]): number[] {
  const qn = (it: InsightItem) => { const m = /Q\s*#?\s*(\d+)/i.exec(it.title); return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER; };
  return items.filter((it) => it.paper === paper && it.source === 'exam').sort((a, b) => qn(a) - qn(b) || a.id - b.id).map((it) => it.id);
}

/** The exam a task names: its paper and its questions in the exam's order; none when the bank has no exam of that name. */
export function examOfWork(items: readonly InsightItem[], title: string): { paper: string; ids: number[] } {
  const want = paperKey(title);
  const paper = want ? items.find((it) => it.source === 'exam' && it.paper && paperKey(paperLabel(it.paper)) === want)?.paper ?? '' : '';
  return { paper, ids: paper ? examItems(paper, items) : [] };
}

// ── The quiz kept for a piece of work ───────────────────────────────────────

/** The quiz made for a piece of work, by the reader's key; '' when none was, or it was deleted since. */
export async function quizOfWork(key: string): Promise<string> {
  const id = String((await getRow('SELECT session_id FROM ws_quiz_work WHERE work_key = ?', [key]))?.['session_id'] ?? '');
  return id && (await getQuizSession(id)) ? id : '';
}

export async function keepQuizOfWork(key: string, sessionId: string): Promise<void> {
  if (key && sessionId) await run('INSERT INTO ws_quiz_work (work_key, session_id) VALUES (?, ?) ON CONFLICT(work_key) DO UPDATE SET session_id = excluded.session_id', [key, sessionId]);
}

/** The problems of the quizzes made for a piece of work and not completed yet. */
export async function heldForWork(): Promise<Set<number>> {
  const rows = await allRows('SELECT q.item_ids AS ids FROM ws_quiz_session q JOIN ws_quiz_work w ON w.session_id = q.id WHERE q.finished_at IS NULL');
  return new Set(rows.flatMap((r) => { try { const v: unknown = JSON.parse(String(r['ids'] ?? '[]')); return Array.isArray(v) ? v.map(Number) : []; } catch { return []; } }));
}
