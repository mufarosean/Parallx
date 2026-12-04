// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 18: TODAY — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// What Home says of a plan today: where today is in it ("Week 5, Day 2":
// the week counted from the week of the plan's start, Monday first, every
// week counted; the day as today's place among that week's study days), the
// tasks the plan placed on today (Days' Tasks, one task a part), the tasks of
// the days before left undone (they stay until ticked, or moved to another
// day), each task's minutes (its share of the day's planned hours), and what
// each task opens: a Read task the unit's guide at its first page, a Notes
// task the unit's notes page, a practice exam its file, problems, mixed or
// hard ones and a coverage quiz the tool that holds them. The ticks and the
// moves are Study's own record (st_task_marks, st_task_moves); this part
// reads them.

/** The parts of a day's Tasks, in order. */
function stTodayParts(text) {
  return String(text ?? '').split('; ').map((x) => x.trim()).filter(Boolean);
}

/**
 * Where today is in the plan: { week, day, study }. `week` counts from the
 * week (Monday to Sunday) of the plan's start, 1 first; `day` is today's place
 * among that week's study days (days with hours, Type Study), 0 when today is
 * not one of them (`study` false).
 */
function stTodayWhere(start, days, today) {
  if (!start || !today || today < start) return { week: 0, day: 0, study: false };
  const monday = (iso) => stPlanAddDays(iso, -stPlanWeekdayIndex(iso));
  const week = Math.floor(stPlanDaysBetween(monday(start), monday(today)) / 7) + 1;
  const from = monday(today); const to = stPlanAddDays(from, 6);
  const study = (days || []).filter((d) => d.type === 'Study' && d.planned > 0 && d.date >= from && d.date <= to).map((d) => d.date).sort();
  const day = study.indexOf(today) + 1;
  return { week, day, study: day > 0 };
}

/**
 * What a task is, apart from its range or its count: "read|Mack (1994)",
 * "notes|…", "problems|…", "exam|Practice Exam 1", "mixed", "hard". A tick is
 * kept by it, so it outlives the plan placing the work again (a range or a
 * count that moves) but not a change of the work itself.
 */
function stTodayTaskId(task) {
  const t = String(task || '').trim();
  const target = stTodayTarget(t);
  if (target && target.unit) return `${target.kind}|${target.unit}`;
  if (/^\d+ mixed problems?$|^Problems, mixed$/.test(t)) return 'mixed';
  if (/^\d+ hard problems?$|^The hard ones$/.test(t)) return 'hard';
  return t;
}

/**
 * The ids of a day's tasks, in order: each its stTodayTaskId, and a second
 * part of the same work on that day (two runs of one unit's pages) "#2",
 * so each part has its own tick.
 */
function stTodayIdsOf(parts) {
  const seen = new Map();
  return parts.map((task) => { const id = stTodayTaskId(task); const n = (seen.get(id) || 0) + 1; seen.set(id, n); return n > 1 ? `${id}#${n}` : id; });
}

/** The key of one tick: the plan, the day and the task's id (stTodayIdsOf), not its exact words. */
const stTodayMarkKey = (planId, date, id) => `${planId}|${date}|${id}`;

/** The key of a move: the task's own day and id, as a tick's. */
const stTodayMoveKey = stTodayMarkKey;

/**
 * The tasks of the days before today that are not ticked, whenever they were
 * (they stay until ticked or moved): [{ date, task, id, shown }], oldest
 * first (by the day each is marked with), in each day's order. `moves` (Map stTodayMoveKey → the day it was
 * moved to) takes a task to that day: it is carried only when that day too
 * is gone, marked with it (`shown`); moved to today or later it is not
 * carried (stTodayMovedTo lists it there).
 */
function stTodayCarry(planId, days, tasks, marks, today, moves = new Map()) {
  const out = [];
  for (const d of (days || []).filter((x) => x.date < today).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const parts = stTodayParts(tasks && tasks.get(d.date));
    stTodayIdsOf(parts).forEach((id, i) => {
      const key = stTodayMarkKey(planId, d.date, id);
      if (marks.has(key)) return;
      const to = moves.get(key) || '';
      if (to && to >= today) return;
      out.push(to && to > d.date ? { date: d.date, task: parts[i], id, shown: to } : { date: d.date, task: parts[i], id });
    });
  }
  const at = (c) => c.shown || c.date;
  return out.map((c, i) => ({ c, i })).sort((a, b) => (at(a.c) < at(b.c) ? -1 : at(a.c) > at(b.c) ? 1 : a.i - b.i)).map((x) => x.c);
}

/**
 * The tasks of other days moved to `day`, ticked or not: [{ date, task, id }]
 * in their own days' order. A task whose day no longer holds it (the plan
 * placed the work again) is not listed.
 */
function stTodayMovedTo(planId, days, tasks, moves, day) {
  const out = [];
  for (const d of (days || []).filter((x) => x.date !== day).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const parts = stTodayParts(tasks && tasks.get(d.date));
    stTodayIdsOf(parts).forEach((id, i) => { if (moves.get(stTodayMoveKey(planId, d.date, id)) === day) out.push({ date: d.date, task: parts[i], id }); });
  }
  return out;
}

/** How much of the day's work a task is: its pages or problems, its count, else one (an exam, a quiz, a part named whole takes the average of the rest). */
function stTodaySize(task) {
  const t = String(task || '');
  let m = /, (?:pages|problems) (\d+) to (\d+)$/.exec(t);
  if (m) return Math.max(1, Number(m[2]) - Number(m[1]) + 1);
  if (/, (?:p\.|problem) \d+$/.test(t)) return 1;
  m = /^(\d+) (?:mixed|hard) problems?$/.exec(t);
  if (m) return Math.max(1, Number(m[1]));
  return 0;
}

/**
 * Each task's minutes: the day's planned hours shared among its tasks by how
 * much of the work each is, so the day's tasks ticked come to the day's
 * planned time. A task with no size of its own (an exam, a quiz, a unit named
 * whole) counts as the average of the day's sized ones, or as one when none
 * is sized. Whole minutes, at least one when the day has hours.
 */
function stTodayMinutes(parts, plannedHours) {
  const list = Array.isArray(parts) ? parts : [];
  const total = Math.max(0, Number(plannedHours) || 0) * 60;
  if (!list.length || !total) return list.map(() => 0);
  const sizes = list.map(stTodaySize);
  const known = sizes.filter((n) => n > 0);
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const w = sizes.map((n) => n || avg);
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => Math.max(1, Math.round((total * x) / sum)));
}

/**
 * What a task opens: { kind, unit, page, ... } or null. 'read' | 'notes' |
 * 'exam' | 'problems' name a unit (or an exam) in `unit`, a reading its first
 * `page`; 'problems' of a range carries it (`from`, `to`); 'mixed' and 'hard'
 * a `count` when the task gives one; 'quiz' the `index`-th of `of`.
 */
function stTodayTarget(task) {
  const t = String(task || '');
  const at = (kind, unit, more = {}) => ({ kind, unit, page: 0, ...more });
  let m = /^Read (.+?)(?:, (?:pages (\d+) to \d+|p\. (\d+)))?(?:, continued)?$/.exec(t);
  if (m) return at('read', m[1], { page: Number(m[2] || m[3]) || 1 });
  m = /^Notes on (.+?)(?:, (?:pages \d+ to \d+|p\. \d+))?(?:, continued)?$/.exec(t);
  if (m) return at('notes', m[1]);
  m = /^Practice exam: (.+)$/.exec(t);
  if (m) return at('exam', m[1]);
  m = /^(.+?), (?:problems (\d+) to (\d+)|problem (\d+))$/.exec(t);
  if (m) return at('problems', m[1], { from: Number(m[2] || m[4]), to: Number(m[3] || m[4]) });
  m = /^Problems on (.+?)(?:, continued)?$/.exec(t);
  if (m) return at('problems', m[1]);
  m = /^(\d+) (mixed|hard) problems?$/.exec(t);
  if (m) return at(m[2], '', { count: Number(m[1]) });
  if (t === 'Problems, mixed') return at('mixed', '');
  if (t === 'The hard ones') return at('hard', '');
  m = /^Coverage quiz (\d+) of (\d+)$/.exec(t);
  if (m) return at('quiz', '', { index: Number(m[1]), of: Number(m[2]) });
  return null;
}
