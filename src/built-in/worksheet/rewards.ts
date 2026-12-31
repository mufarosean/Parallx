// rewards.ts — the milestones a practice campaign paid XP for.
//
// PURE. Whether one was earned is read from the campaign's sums, the attempts
// and the quizzes finished; when it was first earned is in the record
// (ws_reward), so it stays earned and dated.
import type { CampaignProgress } from './campaign.js';
import type { InsightAttempt } from './recordFacts.js';
import { normalizeRating } from './problemImport.js';

export interface RewardContext {
  /** The running campaign's progress, without the reward bonus; null when none runs. */
  readonly progress: CampaignProgress | null;
  readonly attempts: readonly InsightAttempt[];
  readonly quizzesFinished: number;
}
export interface RewardDef {
  readonly id: string;
  readonly title: string;
  readonly xp: number;
  readonly earned: (ctx: RewardContext) => boolean;
}

/** A problem rated Hard and, later, rated Easy: the comeback. Imported ratings never count. */
export function turnedAround(attempts: readonly InsightAttempt[]): boolean {
  const firstHard = new Map<number, number>();
  const sorted = attempts.filter((a) => !a.imported).sort((a, b) => a.at - b.at);
  for (const a of sorted) {
    const r = normalizeRating(a.selfGrade);
    if (r === 'hard') { if (!firstHard.has(a.itemId)) firstHard.set(a.itemId, a.at); }
    else if (r === 'easy') { const hardAt = firstHard.get(a.itemId); if (hardAt !== undefined && a.at > hardAt) return true; }
  }
  return false;
}

const p = (c: RewardContext) => c.progress;

export const REWARDS: readonly RewardDef[] = [
  { id: 'first-step', title: 'First Step', xp: 25, earned: (c) => (p(c)?.done ?? 0) >= 1 },
  { id: 'full-day', title: 'Full Day', xp: 50, earned: (c) => (p(c)?.fullDays ?? 0) >= 1 },
  { id: 'streak-3', title: 'Three Straight', xp: 100, earned: (c) => (p(c)?.streak ?? 0) >= 3 },
  { id: 'streak-7', title: 'Seven Straight', xp: 250, earned: (c) => (p(c)?.streak ?? 0) >= 7 },
  { id: 'streak-14', title: 'Fortnight', xp: 500, earned: (c) => (p(c)?.streak ?? 0) >= 14 },
  { id: 'done-25', title: 'Twenty-Five Down', xp: 100, earned: (c) => (p(c)?.done ?? 0) >= 25 },
  { id: 'done-50', title: 'Fifty Down', xp: 150, earned: (c) => (p(c)?.done ?? 0) >= 50 },
  { id: 'done-100', title: 'One Hundred', xp: 300, earned: (c) => (p(c)?.done ?? 0) >= 100 },
  { id: 'done-200', title: 'Two Hundred', xp: 500, earned: (c) => (p(c)?.done ?? 0) >= 200 },
  { id: 'done-all', title: 'Every Last One', xp: 1000, earned: (c) => !!p(c)?.finished },
  { id: 'paper-1', title: 'First Paper Cleared', xp: 150, earned: (c) => (p(c)?.clearedPapers ?? 0) >= 1 },
  { id: 'paper-5', title: 'Five Papers Cleared', xp: 400, earned: (c) => (p(c)?.clearedPapers ?? 0) >= 5 },
  { id: 'papers-all', title: 'Every Paper', xp: 800, earned: (c) => { const q = p(c); return !!q && q.papers > 0 && q.clearedPapers === q.papers; } },
  { id: 'ahead', title: 'Ahead Of Pace', xp: 200, earned: (c) => { const q = p(c); return !!q && q.target > 0 && q.delta >= q.target; } },
  { id: 'turned-around', title: 'Turned It Around', xp: 150, earned: (c) => turnedAround(c.attempts) },
  { id: 'quizzes-10', title: 'Ten Quizzes', xp: 200, earned: (c) => c.quizzesFinished >= 10 },
  { id: 'quizzes-25', title: 'Twenty-Five Quizzes', xp: 400, earned: (c) => c.quizzesFinished >= 25 },
];

export function earnedRewards(ctx: RewardContext): RewardDef[] {
  return REWARDS.filter((r) => { try { return r.earned(ctx); } catch { return false; } });
}
