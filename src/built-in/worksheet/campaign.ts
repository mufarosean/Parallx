// campaign.ts — what a practice campaign's work earned, by the rules it was earned under.
//
// PURE. The record of practice kept here (practiceRecord.ts) says what each
// problem, each Easy one and each full day was worth; the campaign itself is
// over. Rest days are weekdays (0 Sunday to 6) with no quota.
import { normalizeRating } from './problemImport.js';
import { dayKey, isWorkbookProblem, type InsightAttempt, type InsightItem } from './recordFacts.js';

export interface Campaign {
  readonly startDay: string;
  readonly days: number;
  /** The quota as planned at the start; progress recomputes it from the bank. */
  readonly dailyTarget: number;
  readonly startedAt: number;
  /** Weekdays with no quota, 0 = Sunday .. 6 = Saturday. */
  readonly restDays: readonly number[];
}

export interface CampaignProgress {
  /** Problems done since the campaign began, each once, of the bank's. */
  readonly done: number;
  readonly total: number;
  readonly streak: number;
  readonly fullDays: number;
  /** Today's quota, and how far the work is ahead of the plan. */
  readonly target: number;
  readonly delta: number;
  readonly xp: number;
  readonly level: number;
  readonly papers: number;
  readonly clearedPapers: number;
  readonly finished: boolean;
}

/** Levels stopped here. */
const TOP_LEVEL = 10;

const XP_PER_PROBLEM = 10;

const XP_EASY_BONUS = 5;

export const XP_FULL_DAY = 50;

const XP_PER_LEVEL = 300;

/** A workbook problem the campaign counts, draws and clears: a Rising Fellow or CAS problem with a paper that is not an essay sheet. */
export function isCampaignProblem(item: Pick<InsightItem, 'paper' | 'kind' | 'source'>): boolean {
  return isWorkbookProblem(item);
}

// Day keys are calendar dates: their arithmetic is done on the calendar
// (UTC, which has no clock changes), never through any zone's clock.
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

function weekdayOf(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isRestDay(restDays: readonly number[], day: string): boolean {
  return restDays.includes(weekdayOf(day));
}

/** Planned days that carry a quota. */
export function workingDays(startDay: string, days: number, restDays: readonly number[]): number {
  let n = 0;
  for (let i = 0; i < days; i++) if (!isRestDay(restDays, addDays(startDay, i))) n++;
  return n;
}

/**
 * Problems the campaign credits, each with the day it first counted and its
 * latest rating ('' when it was worked but never rated).
 *
 * Work counts, not only the rating. A problem imported with its workbook
 * rating already on it looks rated everywhere it appears, so asking for a
 * rating as the only proof of work meant a day could close one short after
 * every problem in it had been done (Mufaro, 2026-09-20). Changing a cell
 * on the sheet is proof enough; the rating still decides the score, the
 * Easy bonus and when a problem comes back.
 */
function campaignCredits(campaign: Campaign, items: readonly InsightItem[], attempts: readonly InsightAttempt[]): Map<number, { day: string; latest: string }> {
  const known = new Set(items.filter(isCampaignProblem).map((i) => i.id));
  const out = new Map<number, { day: string; latest: string; at: number }>();
  // Each attempt carries up to two fixed moments: when it was rated and when
  // its first cell was changed. Either credits the problem on that day, and
  // neither moves afterwards, so a day that read full stays full.
  const credit = (itemId: number, at: number, rating: string) => {
    const day = dayKey(at);
    const cur = out.get(itemId);
    if (!cur) { out.set(itemId, { day, latest: rating, at: rating ? at : 0 }); return; }
    if (day < cur.day) cur.day = day;
    // Only a rating replaces a rating: working a problem again after rating
    // it never drops it back to unrated.
    if (rating && at >= cur.at) { cur.latest = rating; cur.at = at; }
  };
  for (const a of attempts) {
    if (a.imported || !known.has(a.itemId)) continue;
    const rating = normalizeRating(a.selfGrade);
    if (rating && a.at >= campaign.startedAt) credit(a.itemId, a.at, rating);
    if (a.workedAt && a.workedAt >= campaign.startedAt) credit(a.itemId, a.workedAt, '');
  }
  return out;
}

/**
 * The quota a given day carried: the daily target, or what was still left
 * when the day began if that was less. The last day of a campaign asks for
 * the remainder, not a full day, so finishing everything closes it as full.
 */
function dayTargetFn(target: number, total: number, credits: ReadonlyMap<number, { day: string }>): (day: string) => number {
  const firstDays = [...credits.values()].map((r) => r.day).sort();
  return (day: string) => {
    let before = 0;
    for (const d of firstDays) { if (d < day) before++; else break; }
    const left = total - before;
    return left > 0 ? Math.max(1, Math.min(target, left)) : target;
  };
}

export function campaignProgress(campaign: Campaign, items: readonly InsightItem[], attempts: readonly InsightAttempt[], now: number = Date.now(), bonusXp = 0): CampaignProgress {
  const problems = items.filter(isCampaignProblem);
  const total = problems.length;
  const credits = campaignCredits(campaign, items, attempts);
  const today = dayKey(now);

  const doneByDay = new Map<string, number>();
  let easy = 0;
  for (const r of credits.values()) {
    doneByDay.set(r.day, (doneByDay.get(r.day) ?? 0) + 1);
    if (r.latest === 'easy') easy++;
  }
  const done = credits.size;
  const rest = (day: string) => isRestDay(campaign.restDays ?? [], day);
  // The quota follows the bank: what it holds over the working days planned.
  const working = Math.max(1, workingDays(campaign.startDay, campaign.days, campaign.restDays ?? []));
  const target = Math.max(1, Math.ceil(total / working));
  const targetFor = dayTargetFn(target, total, credits);
  const fullOn = (day: string) => !rest(day) && (doneByDay.get(day) ?? 0) >= targetFor(day);
  // Days past the planned end still count; rest days never do.
  const endDay = addDays(campaign.startDay, campaign.days - 1);
  let fullDays = 0;
  let workingThroughToday = 0;
  for (let i = 0; i < campaign.days; i++) {
    const day = addDays(campaign.startDay, i);
    if (day > today) break;
    if (!rest(day)) workingThroughToday++;
    if (fullOn(day)) fullDays++;
  }
  for (const day of doneByDay.keys()) if (day > endDay && day <= today && fullOn(day)) fullDays++;
  // Streak: consecutive full working days ending today (if full) or the last
  // working day before it. Rest days are stepped over, never broken on.
  let streak = 0;
  let cursor = fullOn(today) ? today : addDays(today, -1);
  while (cursor >= campaign.startDay) {
    if (!rest(cursor)) { if (!fullOn(cursor)) break; streak++; }
    cursor = addDays(cursor, -1);
  }
  const xp = done * XP_PER_PROBLEM + easy * XP_EASY_BONUS + fullDays * XP_FULL_DAY + Math.max(0, bonusXp);

  const byPaper = new Map<string, { total: number; done: number }>();
  for (const it of problems) {
    const e = byPaper.get(it.paper) ?? { total: 0, done: 0 };
    e.total++;
    if (credits.has(it.id)) e.done++;
    byPaper.set(it.paper, e);
  }
  return {
    done, total, streak, fullDays, target: targetFor(today), delta: done - Math.min(total, target * workingThroughToday), xp,
    level: Math.min(TOP_LEVEL, Math.floor(xp / XP_PER_LEVEL) + 1), papers: byPaper.size,
    clearedPapers: [...byPaper.values()].filter((p) => p.done >= p.total).length, finished: total > 0 && done >= total,
  };
}
