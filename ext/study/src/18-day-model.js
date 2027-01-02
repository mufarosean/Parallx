// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 18a: THE DAY — the pure part of Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// The arithmetic of a plan kept in Study's own tables (21-record.js reads and
// writes them): which week of how many today is, the phase on a date, the
// days to go, what a day comes to (the week rule, less the breaks, unless he
// set the day), the hours of a week planned and done, a day's tasks in a new
// order, the tasks left from the days before, whether a day is closed, and
// the figures of "so far". No database, no DOM, no clock: every date is a
// local day 'YYYY-MM-DD' handed in, so nothing here depends on the machine's
// time zone or speed.
//
// A plan here is { start, exam, studyDays: { Mon: hours, ... }, breaks:
// [{ start, end, name }], phases: [{ name, start, end, ... }], days: Map
// date → { hours (null: the rule's), off, paperId, pinned } }, as
// stRecPlan gives it. A task is a row of st_tasks as stRecTasks gives it.

/** The kinds a task can be. */
const ST_TASK_KINDS = ['read', 'notes', 'questions', 'problems', 'mixed', 'hard', 'new', 'starred', 'due', 'cards', 'quiz', 'exam', 'campaign', 'other'];

/** The Monday of a date's week (weeks run Monday to Sunday). */
const stDayMonday = (iso) => stPlanAddDays(iso, -stPlanWeekdayIndex(iso));

/**
 * "Week N of M": { n, of }. Weeks are Monday to Sunday; the first is the week
 * of the plan's start, the last the week of the exam. `n` is 0 before the
 * plan starts and stays at `of` once the exam's week is past.
 */
function stDayWeekOf(start, exam, today) {
  if (!stPlanDateOf(start) || !stPlanDateOf(exam) || exam < start) return { n: 0, of: 0 };
  const first = stDayMonday(start);
  const of = Math.floor(stPlanDaysBetween(first, stDayMonday(exam)) / 7) + 1;
  if (!stPlanDateOf(today) || today < first) return { n: 0, of };
  return { n: Math.min(of, Math.floor(stPlanDaysBetween(first, stDayMonday(today)) / 7) + 1), of };
}

/** The weeks of a plan in order: [{ n, monday, sunday, phase }] (`phase`: the name of the phase on the week's first day inside the plan, '' for none). */
function stDayWeeks(start, exam, phases = []) {
  const { of } = stDayWeekOf(start, exam, start);
  const out = [];
  for (let i = 0; i < of; i++) {
    const monday = stPlanAddDays(stDayMonday(start), i * 7);
    const sunday = stPlanAddDays(monday, 6);
    const at = monday < start ? start : monday;
    const phase = stDayPhaseOn(phases, at) || (phases || []).filter((p) => p.start <= sunday && p.end >= monday).sort((a, b) => (a.start < b.start ? -1 : 1))[0] || null;
    out.push({ n: i + 1, monday, sunday, phase: phase ? String(phase.name || '') : '' });
  }
  return out;
}

/** The phase a date is in (the earliest starting one that holds it), or null. */
function stDayPhaseOn(phases, date) {
  const inside = (phases || []).filter((p) => p && p.start && p.end && p.start <= date && date <= p.end);
  // The shorter of two is what the day is for: one he put inside a longer one.
  inside.sort((a, b) => (stPlanDaysBetween(a.start, a.end) - stPlanDaysBetween(b.start, b.end)) || (a.start < b.start ? -1 : a.start > b.start ? 1 : (Number(a.ord) || 0) - (Number(b.ord) || 0)));
  return inside[0] || null;
}

/** Days from today to the exam, never below none. */
function stDayDaysToGo(exam, today) {
  if (!stPlanDateOf(exam) || !stPlanDateOf(today)) return 0;
  return Math.max(0, stPlanDaysBetween(today, exam));
}

/** The break a date falls in, or null. */
function stDayBreakOn(breaks, date) {
  return (breaks || []).find((b) => b && b.start && b.end && b.start <= date && date <= b.end) || null;
}

/** Hours that change from a day on, as they are kept: [{ from, week }] in order, one a day. */
function stHoursFromOf(raw) {
  const by = new Map();
  for (const h of Array.isArray(raw) ? raw : []) { const from = stPlanDateOf(h && h.from); if (from) by.set(from, { from, week: stNewPlanWeek((h && (h.week || h)) || {}) }); }
  return [...by.values()].sort((a, b) => (a.from < b.from ? -1 : 1));
}
/** Versions of a plan's hours, as they are kept: [{ name, studyDays, hoursFrom }], each name once. */
function stVersionsOf(raw) {
  const out = [];
  for (const v of Array.isArray(raw) ? raw : []) { const name = String((v && v.name) || '').replace(/\s+/g, ' ').trim(); if (name && !out.some((x) => x.name === name)) out.push({ name, studyDays: stNewPlanWeek(v.studyDays || {}), hoursFrom: stHoursFromOf(v.hoursFrom) }); }
  return out;
}
/** His pace: the minutes a page, a problem and a question take him; what he has not said is left out. */
function stPaceOf(raw) {
  const out = {};
  for (const k of ['page', 'problem', 'question']) { const n = Number(raw && raw[k]); if (n > 0 && n <= 240) out[k] = Math.round(n * 10) / 10; }
  return out;
}

/** The week rule's hours for a date: what its weekday is given. */
function stDayRuleHours(studyDays, date, hoursFrom = []) {
  // The week he changed to last before this day; its first one until then.
  const from = (hoursFrom || []).filter((h) => h.from && h.from <= date).sort((a, b) => (a.from < b.from ? 1 : -1))[0];
  return stPlanHours(((from ? from.week : studyDays) || {})[stPlanWeekday(date)]);
}

/**
 * What a day comes to: { date, hours, off, paperId, pinned, set, breakName,
 * inPlan }. The week rule's hours for its weekday, none inside a break, none
 * outside the plan's dates (the start to the day before the exam); a day he
 * set (a row of st_plan_days) stands over all of that inside the plan: its
 * hours when it has them, off when he took it off. A day outside the plan
 * (the exam's day among them) has no hours whatever is set on it. `set` says
 * such a row is there, `pinned` that it is his and no replan may change it.
 */
function stDayEffective(plan, date) {
  const p = plan || {};
  const inPlan = !!(p.start && p.exam && p.start <= date && date < p.exam);
  const brk = inPlan ? stDayBreakOn(p.breaks, date) : null;
  const own = p.days && typeof p.days.get === 'function' ? p.days.get(date) || null : null;
  let hours = inPlan && !brk ? stDayRuleHours(p.studyDays, date, p.hoursFrom) : 0;
  if (own && inPlan) hours = own.off ? 0 : own.hours === null || own.hours === undefined ? hours : stPlanHours(own.hours);
  return { date, hours, off: !(hours > 0), paperId: own ? Number(own.paperId) || 0 : 0, pinned: !!(own && own.pinned), set: !!own && !(own.catchUp && !own.off && !own.paperId && (own.hours === null || own.hours === undefined)), breakName: brk && !(own && hours > 0) ? String(brk.name || '') : '', inPlan, catchUp: !!(own && own.catchUp && hours > 0) };
}

/** The seven days, Monday to Sunday, of the week a date is in. */
function stDayWeek(plan, date) {
  const monday = stDayMonday(date);
  return [0, 1, 2, 3, 4, 5, 6].map((i) => stDayEffective(plan, stPlanAddDays(monday, i)));
}

/** A task's minutes as they count: what it took once ticked, else what it is planned at. */
function stDayMinutesOf(task) {
  const done = task && task.minutesDone;
  return Math.max(0, Number(done === null || done === undefined ? task && task.minutesPlanned : done) || 0);
}

/** Is the task ticked? */
const stDayTaskDone = (task) => !!task && Number(task.doneAt) > 0;

/**
 * "X of Y h this week": { planned, done, minutes }. Planned is the hours of
 * the seven days of today's week; done the minutes studied on them
 * (stDayDoneMinutesIn), in hours to two places.
 */
function stDayHoursThisWeek(plan, tasks, today) {
  const week = stDayWeek(plan, today);
  const planned = stPlanRound(week.reduce((a, d) => a + d.hours, 0));
  const minutes = stDayDoneMinutesIn(tasks, week[0].date, week[6].date, plan && plan.studied);
  return { planned, done: stPlanRound(minutes / 60), minutes: Math.round(minutes) };
}

/**
 * The minutes done from `from` to `to`: the one rule for what a week has
 * done, in So Far, on each week's row of Plan and on Progress. With `studied`
 * (Map of day to minutes, stStudiedByDay) it is the time really studied on
 * those days, whatever it was spent on: a task left over from last week and
 * done today counts today. Without it (a plan not made yet), the ticked
 * tasks of those days.
 */
function stDayDoneMinutesIn(tasks, from, to, studied = null) {
  if (studied) return stStudiedIn(studied, from, to);
  let minutes = 0;
  for (const t of tasks || []) if (stDayTaskDone(t) && t.date >= from && t.date <= to) minutes += stDayMinutesOf(t);
  return minutes;
}

/** A day's tasks in their order (ord, then the order they were made in). */
function stDayOrdered(tasks) {
  return (tasks || []).slice().sort((a, b) => (Number(a.ord) - Number(b.ord)) || (Number(a.id) - Number(b.id)));
}

/**
 * A day's tasks after one is put at place `to` (0 first): [{ id, ord }] for
 * the tasks whose ord changes, numbered 1, 2, 3 in the new order. A place
 * outside the list is its nearest end; a task not in the list changes
 * nothing.
 */
function stDayReorder(tasks, id, to) {
  const list = stDayOrdered(tasks);
  const from = list.findIndex((t) => Number(t.id) === Number(id));
  if (from < 0) return [];
  const at = Math.max(0, Math.min(list.length - 1, Math.round(Number(to) || 0)));
  const [moved] = list.splice(from, 1);
  list.splice(at, 0, moved);
  return list.map((t, i) => ({ id: t.id, ord: i + 1 })).filter((x, i) => Number(list[i].ord) !== x.ord);
}

/** The ord of a task put after every task of `tasks`. */
function stDayOrdAfter(tasks) {
  return (tasks || []).reduce((m, t) => Math.max(m, Number(t.ord) || 0), 0) + 1;
}

/**
 * The tasks left from the days before `today`: not ticked, oldest day first,
 * each day in its order. Nothing is dropped and nothing is moved: they stay
 * until he ticks them or sends them somewhere.
 */
function stDayCarried(tasks, today) {
  return (tasks || []).filter((t) => t.date < today && !stDayTaskDone(t))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (Number(a.ord) - Number(b.ord)) || (Number(a.id) - Number(b.id))));
}

/** The day is closed: it has tasks and every one is ticked. */
function stDayClosed(tasks) {
  const list = tasks || [];
  return list.length > 0 && list.every(stDayTaskDone);
}

/** The next day after `after` with hours, before the exam; '' when there is none. */
function stDayNextStudyDay(plan, after) {
  if (!plan || !plan.exam || !stPlanDateOf(after)) return '';
  for (let d = stPlanAddDays(after, 1); d < plan.exam; d = stPlanAddDays(d, 1)) if (stDayEffective(plan, d).hours > 0) return d;
  return '';
}

/** The plan's hours in all: every day from the start to the day before the exam. */
function stDayPlanHours(plan) {
  if (!plan || !plan.start || !plan.exam || !(plan.start < plan.exam)) return 0;
  let sum = 0;
  for (let d = plan.start; d < plan.exam; d = stPlanAddDays(d, 1)) sum += stDayEffective(plan, d).hours;
  return stPlanRound(sum);
}

/**
 * "So far": { papers, papersDone, hours, hoursDone, tasks, tasksDone }. A
 * paper is done when the plan gives it tasks and every one is ticked; the
 * hours done are the time studied (`plan.studied`; without it, the ticked
 * tasks' minutes); the hours are the plan's own. While a phase that goes
 * paper by paper is on (`today`), its own tasks say which are done: a plan
 * goes over the papers many times, and each pass counts from none.
 * `papers` are the subject's papers ([{ id }]), `tasks` every task of the
 * plan.
 */
function stDaySoFar(plan, papers, tasks, today = '') {
  const list = tasks || []; const on = today ? stDayPhaseOn(plan && plan.phases, today) : null; const pass = on && on.rule && on.rule.how === 'paper' && list.some((t) => t.phaseId === on.id && Number(t.paperId)) ? on.id : 0;
  const by = new Map();
  for (const t of list) {
    const id = Number(t.paperId) || 0;
    if (!id || (pass && t.phaseId !== pass)) continue;
    const c = by.get(id) || { n: 0, done: 0 };
    c.n += 1; if (stDayTaskDone(t)) c.done += 1;
    by.set(id, c);
  }
  const all = (papers || []).filter((p) => !p.removed);
  const minutes = plan && plan.studied ? stStudiedIn(plan.studied) : list.filter(stDayTaskDone).reduce((a, t) => a + stDayMinutesOf(t), 0);
  return {
    papers: all.length,
    papersDone: all.filter((p) => { const c = by.get(Number(p.id)); return !!c && c.n > 0 && c.done === c.n; }).length,
    hours: stDayPlanHours(plan),
    hoursDone: stPlanRound(minutes / 60),
    tasks: list.length,
    tasksDone: list.filter(stDayTaskDone).length,
  };
}

/**
 * A task from the words a plan wrote for it ("Read Mack (1994), pages 4 to
 * 7"): { kind, title, paper (the paper's name, '' for none), from, to, count
 * }. Words that say nothing Study knows are kind 'other' with the words as
 * they are: nothing is dropped.
 */
function stDayTaskFromWords(words) {
  const title = String(words ?? '').trim();
  const t = stTodayTarget(title);
  if (!t) return { kind: 'other', title, paper: '', from: 0, to: 0, count: 0 };
  let from = Number(t.from) || 0; let to = Number(t.to) || 0;
  if (t.kind === 'read' || t.kind === 'notes') {
    const m = /, (?:pages (\d+) to (\d+)|p\. (\d+))(?:, continued)?$/.exec(title);
    if (m) { from = Number(m[1] || m[3]); to = Number(m[2] || m[3]); }
  }
  if (t.kind === 'quiz') { from = Number(t.index) || 0; to = Number(t.of) || 0; }
  return { kind: t.kind, title, paper: t.kind === 'exam' ? '' : String(t.unit || ''), from, to, count: Number(t.count) || 0 };
}

/**
 * The words of a task known only by what it was (the id of an old tick or
 * move: "read|Mack (1994)", "mixed", "exam|Practice Exam 1#2"), for when the
 * plan that held its words cannot be read.
 */
function stDayWordsOfId(id) {
  const s = String(id ?? '').replace(/#\d+$/, '');
  const i = s.indexOf('|');
  const kind = i < 0 ? s : s.slice(0, i); const name = i < 0 ? '' : s.slice(i + 1);
  if (kind === 'read' && name) return `Read ${name}`;
  if (kind === 'notes' && name) return `Notes on ${name}`;
  if (kind === 'problems' && name) return `Problems on ${name}`;
  if (kind === 'exam' && name) return `Practice exam: ${name}`;
  if (s === 'mixed') return 'Problems, mixed';
  if (s === 'hard') return 'The hard ones';
  if (stIsPick(s)) return stPickWords(s);
  return s;
}

/**
 * The week rule of an old plan's Week rows as weekday → hours: each weekday's
 * hours in the plan he follows, from the blocks that hold on `on` (a block
 * with dates counts only while `on` is inside them).
 */
function stDayRuleFromBlocks(blocks, following, on) {
  const key = String(following || 'Standard').toLowerCase();
  const out = {};
  for (const wd of ST_PLAN_WEEKDAYS) {
    let h = 0;
    for (const w of blocks || []) {
      if (!w || !Array.isArray(w.days) || !w.days.includes(wd)) continue;
      if ((w.from && on && on < w.from) || (w.until && on && on > w.until)) continue;
      h += stPlanHours(w[key]);
    }
    if (h > 0) out[wd] = stPlanRound(h);
  }
  return out;
}
