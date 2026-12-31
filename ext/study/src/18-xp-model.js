// ═════════════════════════════════════════════════════════════════════════════
// SECTION 18f: XP — what the work on a subject has earned (pure)
// ═════════════════════════════════════════════════════════════════════════════
//
// One sum of all the work, whatever the subject and the tool, worked out from
// the record each time it is shown: a problem worked (more while it is
// Easy), a card kept, a question turned from wrong to right, a study day on
// which the day's hours were done, the rewards, and a fixed sum of what
// earlier rules paid. Nothing is taken away: a rest day, a break and a missed
// day cost nothing, and there is no streak to lose. What he cashed out comes
// off what is left to cash, never off the level. Nothing here reads a table,
// the clock or the screen.

/** What each thing earns, and the XP of one level. */
const ST_XP = { problem: 10, easy: 5, turned: 10, card: 2, fullDay: 25, level: 300 };

/**
 * How many questions were turned around: answered right at some time after
 * an answer that was not right. `marks` are [{ questionId, result ('right',
 * 'partly', 'wrong'), at }] in any order. A question counts once however
 * many times it turns.
 */
function stXpTurned(marks) {
  const missed = new Set();
  const turned = new Set();
  const list = [...(marks || [])].filter((m) => m && m.questionId && m.result).sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
  for (const m of list) {
    if (m.result === 'right') { if (missed.has(m.questionId)) turned.add(m.questionId); } else missed.add(m.questionId);
  }
  return turned.size;
}

/**
 * The study days on which the minutes studied came to the day's hours or
 * more: the days themselves. `studied` is Map(day -> minutes), `plan` the
 * plan as 18-day-model.js reads it. A day with no hours in the plan (a rest
 * day, a break, a day off, a day outside the plan) is not a full day and is
 * not a failed one either.
 */
function stXpFullDays(studied, plan) {
  return [...(studied || [])].filter(([day, minutes]) => { const hours = stDayEffective(plan, day).hours; return hours > 0 && minutes + 0.001 >= hours * 60; }).map(([day]) => day);
}

/** What one kind of work in the work log came to: the sum of a cell of its rows ({ kind, items, right }). */
function stXpLogged(log, kind, cell) {
  return (log || []).reduce((a, r) => a + (String((r && r.kind) || '').trim().toLowerCase() === kind ? Math.max(0, Math.round(Number(r[cell]) || 0)) : 0), 0);
}

/**
 * The XP: { xp, level, into (XP into this level), toNext (XP to the next),
 * parts (how many of each), cashedXp, left (XP not cashed out) }. `sheet` is
 * the problems' own part (stSheetXpOf). `logged` is how many problems the
 * work log counts: it knows problems of a tool whose record is not here, and
 * the same problem on two days, so the larger of the two counts stands and
 * no problem earns in both.
 */
function stXpOf({ sheet = null, logged = 0, cards = 0, turned = 0, fullDays = 0 } = {}) {
  const s = sheet || { problems: 0, easy: 0, rewards: 0, fixed: 0, cashedXp: 0 };
  const parts = { problems: s.problems, easy: s.easy, cards, turned, fullDays, rewards: s.rewards, fixed: s.fixed };
  const problems = Math.max(s.problems * ST_XP.problem + s.easy * ST_XP.easy, Math.max(0, Number(logged) || 0) * ST_XP.problem);
  const xp = problems + cards * ST_XP.card + turned * ST_XP.turned + fullDays * ST_XP.fullDay + s.rewards + s.fixed;
  const level = Math.floor(xp / ST_XP.level) + 1;
  const into = xp - (level - 1) * ST_XP.level;
  return { xp, level, into, toNext: ST_XP.level - into, parts, cashedXp: s.cashedXp, left: Math.max(0, xp - s.cashedXp) };
}

/** What XP is worth at `rate` dollars per 100, in whole cents. */
const stXpCents = (xp, rate) => Math.max(0, Math.round((Number(xp) || 0) * Math.max(0, Number(rate) || 0)));
const stXpDollars = (cents) => `$${(cents / 100).toFixed(2)}`;

/**
 * The milestones that add XP once each. Their ids are the ones a record
 * taken over uses, so one earned there is not paid again. `earned` reads {
 * done (problems worked), total, papers ([[worked, total]]), comeback (one
 * rated Hard and Easy later), quizzes (finished) }.
 */
const ST_REWARDS = [
  { id: 'first-step', title: 'First Step', xp: 25, earned: (c) => c.done >= 1 },
  { id: 'done-25', title: 'Twenty-Five Down', xp: 100, earned: (c) => c.done >= 25 },
  { id: 'done-50', title: 'Fifty Down', xp: 150, earned: (c) => c.done >= 50 },
  { id: 'done-100', title: 'One Hundred', xp: 300, earned: (c) => c.done >= 100 },
  { id: 'done-200', title: 'Two Hundred', xp: 500, earned: (c) => c.done >= 200 },
  { id: 'done-all', title: 'Every Last One', xp: 1000, earned: (c) => c.total > 0 && c.done >= c.total },
  { id: 'paper-1', title: 'First Paper Cleared', xp: 150, earned: (c) => stPapersCleared(c) >= 1 },
  { id: 'paper-5', title: 'Five Papers Cleared', xp: 400, earned: (c) => stPapersCleared(c) >= 5 },
  { id: 'papers-all', title: 'Every Paper', xp: 800, earned: (c) => c.papers.length > 0 && stPapersCleared(c) === c.papers.length },
  { id: 'turned-around', title: 'Turned It Around', xp: 150, earned: (c) => c.comeback },
  { id: 'quizzes-10', title: 'Ten Quizzes', xp: 200, earned: (c) => c.quizzes >= 10 },
  { id: 'quizzes-25', title: 'Twenty-Five Quizzes', xp: 400, earned: (c) => c.quizzes >= 25 },
];
const stPapersCleared = (c) => c.papers.filter(([done, total]) => total > 0 && done >= total).length;

/** What the rewards are judged by: `problems` [{ id, group, earns }] and `work` as stSheetCredits takes it. */
function stRewardFacts({ problems = [], work = [], from = 0, quizzes = 0 }) {
  const credits = stSheetCredits(work, from);
  const earning = problems.filter((p) => p.earns !== false);
  const papers = new Map();
  for (const p of earning) { const g = papers.get(p.group) || [0, 0]; g[1] += 1; if (credits.has(p.id)) g[0] += 1; papers.set(p.group, g); }
  const hardAt = new Map();
  let comeback = false;
  for (const w of [...work].filter((x) => x.rating && !x.imported).sort((a, b) => a.updatedAt - b.updatedAt)) {
    if (w.rating === 'hard') { if (!hardAt.has(w.questionId)) hardAt.set(w.questionId, w.updatedAt); } else if (w.rating === 'easy' && w.updatedAt > hardAt.get(w.questionId)) comeback = true;
  }
  return { done: earning.filter((p) => credits.has(p.id)).length, total: earning.length, papers: [...papers.values()], comeback, quizzes };
}

/** XP as a row of "So Far": { label, figure ("217 of 300 XP": into this level, of what it takes), part }; null with none earned. */
function stXpRow(x) {
  if (!x || !(x.xp > 0)) return null;
  return { label: `Level ${x.level}`, figure: `${x.into} of ${ST_XP.level} XP`, part: x.into / ST_XP.level };
}
