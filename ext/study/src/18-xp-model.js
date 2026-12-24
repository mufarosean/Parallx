// ═════════════════════════════════════════════════════════════════════════════
// SECTION 18f: XP — what the work on a subject has earned (pure)
// ═════════════════════════════════════════════════════════════════════════════
//
// One measure of the work done on a subject, across the tools he works in,
// worked out from the record each time it is shown and kept nowhere: a
// problem worked, a card kept, a question turned from wrong to right, and a
// study day on which the day's hours were done. Nothing is taken away: a
// rest day, a break and a missed day cost nothing, and there is no streak
// to lose. Nothing here reads a table, the clock or the screen.

/** What each thing earns, and the XP of one level. */
const ST_XP = { problem: 10, turned: 10, card: 2, fullDay: 25, level: 300 };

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
 * The study days on which the work logged came to the day's hours or more.
 * `log` are the subject's work-log rows ({ day, minutes }), `plan` the plan
 * as 18-day-model.js reads it. A day with no hours in the plan (a rest day,
 * a break, a day off, a day outside the plan) is not a full day and is not
 * a failed one either.
 */
function stXpFullDays(log, plan) {
  const by = new Map();
  for (const r of log || []) { const m = Number(r && r.minutes) || 0; if (r && r.day && m > 0) by.set(r.day, (by.get(r.day) || 0) + m); }
  let n = 0;
  for (const [day, minutes] of by) { const hours = stDayEffective(plan, day).hours; if (hours > 0 && minutes + 0.001 >= hours * 60) n += 1; }
  return n;
}

/**
 * The XP of a subject: { xp, level, into (XP into this level), toNext (XP
 * to the next), parts: { problems, cards, turned, fullDays } (how many of
 * each) }. `log`: the work-log rows ({ day, kind, minutes, items, right });
 * a row of kind Problems counts its items, of kind Cards the cards answered
 * right. `marks`: see stXpTurned.
 */
function stXpOf({ log = [], marks = [], plan = null } = {}) {
  const kindOf = (r) => String((r && r.kind) || '').trim().toLowerCase();
  const sum = (kind, cell) => (log || []).reduce((a, r) => a + (kindOf(r) === kind ? Math.max(0, Math.round(Number(r[cell]) || 0)) : 0), 0);
  const parts = { problems: sum('problems', 'items'), cards: sum('cards', 'right'), turned: stXpTurned(marks), fullDays: plan ? stXpFullDays(log, plan) : 0 };
  const xp = parts.problems * ST_XP.problem + parts.cards * ST_XP.card + parts.turned * ST_XP.turned + parts.fullDays * ST_XP.fullDay;
  const level = Math.floor(xp / ST_XP.level) + 1;
  const into = xp - (level - 1) * ST_XP.level;
  return { xp, level, into, toNext: ST_XP.level - into, parts };
}

/** XP as a row of "So far": { label, figure, part, note (what earned it, in words) }; null with none earned. */
function stXpRow(x) {
  if (!x || !(x.xp > 0)) return null;
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  const from = [
    x.parts.problems ? n(x.parts.problems, 'problem worked', 'problems worked') : '',
    x.parts.turned ? n(x.parts.turned, 'question turned from wrong to right', 'questions turned from wrong to right') : '',
    x.parts.cards ? n(x.parts.cards, 'card kept', 'cards kept') : '',
    x.parts.fullDays ? n(x.parts.fullDays, 'full day', 'full days') : '',
  ].filter(Boolean).join(', ');
  return { label: `Level ${x.level}`, figure: `${x.xp} XP, ${x.toNext} to Level ${x.level + 1}`, part: x.into / ST_XP.level, note: from };
}
