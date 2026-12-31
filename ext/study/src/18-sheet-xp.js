// ═════════════════════════════════════════════════════════════════════════════
// SECTION 18g: WHAT PROBLEMS HAVE EARNED (pure)
// ═════════════════════════════════════════════════════════════════════════════
//
// The XP of problems, the rewards and what was cashed out: 10 a problem,
// once, on the day it was first worked or rated; 5 more while its latest
// rating is Easy; the rewards earned; and a fixed sum for what earlier rules
// paid (the full days of a campaign). Nothing here reads a table or the clock.

const ST_SHEET_XP = { problem: 10, easy: 5, level: 300, levels: 10 };
const ST_SHEET_RATINGS = ['easy', 'medium', 'hard'];

/**
 * The problems that earn, each with the moment it first counted and its
 * latest rating: Map(questionId -> { at, rating }). `work` are attempts
 * ([{ questionId, rating, updatedAt, workedAt, imported, earns }]); one
 * worked or rated before `from`, or whose rating came with its file, does
 * not count. Working a problem again never drops its rating.
 */
function stSheetCredits(work, from = 0) {
  const out = new Map();
  const credit = (id, at, rating) => {
    const cur = out.get(id);
    if (!cur) { out.set(id, { at, rating, ratedAt: rating ? at : 0 }); return; }
    if (at < cur.at) cur.at = at;
    if (rating && at >= cur.ratedAt) { cur.rating = rating; cur.ratedAt = at; }
  };
  for (const w of work || []) {
    if (!w || w.imported || w.earns === false) continue;
    if (w.rating && w.updatedAt >= from) credit(w.questionId, w.updatedAt, w.rating);
    if (w.workedAt && w.workedAt >= from) credit(w.questionId, w.workedAt, '');
  }
  return out;
}

/** { xp, level, into, toNext, problems, easy, rewards (their XP), fixed, cashedXp, left (XP not cashed out) }. */
function stSheetXpOf({ work = [], from = 0, fixed = 0, rewards = [], cashOuts = [] } = {}) {
  const credits = [...stSheetCredits(work, from).values()];
  const easy = credits.filter((c) => c.rating === 'easy').length;
  const rewardXp = rewards.reduce((a, r) => a + (Number(r.xp) || 0), 0);
  const kept = Math.max(0, Number(fixed) || 0);
  const xp = credits.length * ST_SHEET_XP.problem + easy * ST_SHEET_XP.easy + rewardXp + kept;
  const level = Math.min(ST_SHEET_XP.levels, Math.floor(xp / ST_SHEET_XP.level) + 1);
  const cashedXp = cashOuts.filter((c) => c.at >= from).reduce((a, c) => a + (Number(c.xp) || 0), 0);
  return { xp, level, into: xp - (level - 1) * ST_SHEET_XP.level, toNext: Math.max(0, level * ST_SHEET_XP.level - xp), problems: credits.length, easy, rewards: rewardXp, fixed: kept, cashedXp, left: Math.max(0, xp - cashedXp) };
}
