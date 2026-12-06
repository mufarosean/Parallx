// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 13b: PLAN'S RULES — the week's line, Replan, a break, a paper put on
// a day, and New Plan (pure)
// ═══════════════════════════════════════════════════════════════════════════════
//
// What Plan (66-plan.js), Home (61-home.js) and New Plan (64-new-plan.js)
// work out before anything is written, over the record as 21-record.js hands
// it (a plan as stRecPlan gives it, tasks as stRecTasks gives them) and the
// day arithmetic of 18-day-model.js. No database, no DOM, no clock: `today`
// is a local day handed in.
//
// The one rule all of it keeps: what he placed stays placed. Nothing here
// moves a task he added, moved, reordered or pinned, a task he ticked, or a
// task of a day gone by. Replan is the only mover and it moves only what
// Study itself laid down.

// ── The week's line ─────────────────────────────────────────────────────────

/**
 * A week against its work: { hours (of its seven days), minutes (planned, of
 * its tasks not ticked), spare (hours left over, below none when the work is
 * more than the hours) }. `monday` is the week's first day; `tasks` any tasks
 * of the plan (the week's are picked out).
 */
function stWeekLine(plan, tasks, monday) {
  const sunday = stPlanAddDays(monday, 6);
  let hours = 0;
  for (let i = 0; i < 7; i++) hours += stDayEffective(plan, stPlanAddDays(monday, i)).hours;
  let minutes = 0;
  for (const t of tasks || []) if (t.date >= monday && t.date <= sunday && !stDayTaskDone(t)) minutes += Math.max(0, Number(t.minutesPlanned) || 0);
  return { hours: stPlanRound(hours), minutes: Math.round(minutes), spare: stPlanRound(hours - minutes / 60) };
}

/** The line in words: "5 h to spare", "2 h over", under an hour in minutes ("45 min to spare"). */
function stWeekLineWords(line) {
  const spare = Number(line && line.spare) || 0;
  const by = Math.abs(spare);
  const figure = by > 0 && by < 1 ? `${Math.max(1, Math.round(by * 60))} min` : `${stPlanRound(by)} h`;
  return spare < 0 ? `${figure} over` : `${figure} to spare`;
}

// ── Replan ──────────────────────────────────────────────────────────────────

/** May a replan move this task: Study laid it down, he did not pin it, it is not ticked and its day has not gone by. */
function stReplanMovable(task, today) {
  return !!task && task.placedBy === 'study' && !task.pinned && !stDayTaskDone(task) && task.date >= today;
}

/**
 * What a replan would do: { moves: [{ id, title, paperId, minutes, from, to,
 * ord }], left: [tasks it found no day for] }. The tasks it may move
 * (stReplanMovable), in their order (day, then place in the day), each go to
 * the first day from their own on that has hours and room for them, never
 * before the task ahead of them: the order of the work is kept. A task that
 * fits where it is stays. Room is the day's hours less what he placed or
 * pinned on it and less what was put there before. A task longer than any day
 * takes the first day with hours and nothing of Study's on it yet; with no
 * such day, the last day that has hours. Nothing is added, dropped or cut in
 * two, and a day without hours is left with none of Study's tasks.
 */
function stReplan(plan, tasks, today) {
  const all = tasks || [];
  const out = { moves: [], left: [] };
  if (!plan || !plan.exam || !stPlanDateOf(today)) return out;
  const movable = all.filter((t) => stReplanMovable(t, today)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (Number(a.ord) - Number(b.ord)) || (Number(a.id) - Number(b.id))));
  if (!movable.length) return out;
  const moving = new Set(movable.map((t) => t.id));
  const minutesOf = (t) => Math.max(0, Number(t.minutesPlanned) || 0);
  // What each day already holds that stays: his tasks and Study's that may not move, not ticked.
  const used = new Map(); const mine = new Map(); const ords = new Map();
  for (const t of all) {
    if (moving.has(t.id)) continue;
    ords.set(t.date, Math.max(ords.get(t.date) || 0, Number(t.ord) || 0));
    if (!stDayTaskDone(t)) used.set(t.date, (used.get(t.date) || 0) + minutesOf(t));
  }
  const hours = new Map();
  const hoursOn = (d) => { if (!hours.has(d)) hours.set(d, stDayEffective(plan, d).hours); return hours.get(d); };
  let lastWithHours = '';
  for (let d = today; d < plan.exam; d = stPlanAddDays(d, 1)) if (hoursOn(d) > 0) lastWithHours = d;
  let cursor = today;
  for (const t of movable) {
    const from = t.date > cursor ? t.date : cursor;
    const need = minutesOf(t);
    let to = '';
    for (let d = from; d < plan.exam; d = stPlanAddDays(d, 1)) {
      const h = hoursOn(d);
      if (!(h > 0)) continue;
      const taken = (used.get(d) || 0) + (mine.get(d) || 0);
      if (taken + need <= h * 60 + 1e-6 || !(mine.get(d) > 0) && need > h * 60 && !(used.get(d) > 0)) { to = d; break; }
    }
    if (!to) to = lastWithHours && lastWithHours >= from ? lastWithHours : '';
    if (!to) { out.left.push(t); continue; }
    cursor = to;
    mine.set(to, (mine.get(to) || 0) + need);
    if (to === t.date) { ords.set(to, Math.max(ords.get(to) || 0, Number(t.ord) || 0)); continue; }
    const ord = (ords.get(to) || 0) + 1;
    ords.set(to, ord);
    out.moves.push({ id: t.id, title: t.title, paperId: Number(t.paperId) || 0, minutes: need, from: t.date, to, ord });
  }
  return out;
}

/**
 * What Undo needs of a replan: { today, tasks: [{ id, date, ord, placedBy,
 * pinned, carriedFrom, to, toOrd }] }, each moved task as it was and where it
 * went. `tasks` are the plan's tasks before the replan.
 */
function stReplanSnapshot(tasks, moves, today) {
  const by = new Map((tasks || []).map((t) => [t.id, t]));
  return {
    today,
    tasks: (moves || []).filter((m) => by.has(m.id)).map((m) => {
      const t = by.get(m.id);
      return { id: t.id, date: t.date, ord: Number(t.ord) || 0, placedBy: t.placedBy || 'study', pinned: t.pinned ? 1 : 0, carriedFrom: t.carriedFrom || '', to: m.to, toOrd: m.ord };
    }),
  };
}

/**
 * What Undo puts back: [{ id, date, ord, placedBy, pinned, carriedFrom }],
 * the snapshot's tasks that are still where the replan put them and still
 * Study's. A task he moved, pinned or removed since is his now and stays.
 */
function stReplanRestores(snapshot, tasksNow) {
  const now = new Map((tasksNow || []).map((t) => [t.id, t]));
  return ((snapshot && snapshot.tasks) || []).filter((s) => {
    const t = now.get(s.id);
    return !!t && t.date === s.to && t.placedBy === 'study' && !t.pinned;
  }).map((s) => ({ id: s.id, date: s.date, ord: s.ord, placedBy: s.placedBy, pinned: s.pinned ? 1 : 0, carriedFrom: s.carriedFrom || '' }));
}

/** A replan's preview in words, a line a task: "Read Venter (1998), pages 1 to 7: Monday 14 December to Thursday 17 December". */
function stReplanLines(moves) {
  return (moves || []).map((m) => ({ id: m.id, title: m.title, from: stHomeDate(m.from, { weekday: true }), to: stHomeDate(m.to, { weekday: true }) }));
}

// ── A break ─────────────────────────────────────────────────────────────────

/** A break as it is kept: its name on one line ("Break" when none is given), its first and last day. */
function stBreakOf(draft) {
  const d = draft || {};
  return { name: String(d.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Break', start: stPlanDateOf(String(d.start ?? '').trim()), end: stPlanDateOf(String(d.end ?? '').trim()) };
}

/** What is wrong with a break, in words; '' when nothing is. `field` names the field to mark ('start' or 'end'). */
function stBreakProblem(draft, plan) {
  const b = stBreakOf(draft);
  if (!b.start) return { words: 'Give the first day as a date, for example 2027-01-04.', field: 'start' };
  if (!b.end) return { words: 'Give the last day as a date, for example 2027-01-06.', field: 'end' };
  if (b.end < b.start) return { words: 'The break ends before it starts. The last day must be on or after the first day.', field: 'end' };
  if (plan && plan.start && plan.exam && (b.end < plan.start || b.start >= plan.exam)) return { words: `The break is outside the plan, which runs ${stHomeDate(plan.start, { year: true })} to ${stHomeDate(stPlanAddDays(plan.exam, -1), { year: true })}.`, field: 'start' };
  return { words: '', field: '' };
}

/** A break's days in words: "14 to 16 December", "30 December to 2 January", one day "14 December". */
function stBreakSpanWords(start, end) {
  if (!start || !end || start === end) return stHomeDate(start || end);
  return start.slice(0, 7) === end.slice(0, 7) ? `${Number(start.slice(8, 10))} to ${stHomeDate(end)}` : `${stHomeDate(start)} to ${stHomeDate(end)}`;
}

// ── A paper put on a day ────────────────────────────────────────────────────

/**
 * What putting a paper on a day does to the tasks: { pin: [ids already on
 * the day, his from now], move: [ids brought to the day], add (a task to
 * make, or null) }. The paper's tasks on the day not ticked become his. With
 * none there, the paper's next work Study laid down (not ticked, not his,
 * from today on) comes to the day, in its order, until the day's hours are
 * filled (one task at least). With none of that either, a task "Work on
 * <paper>" is made, so the day he gave the paper has work of it.
 */
function stPinPaperPicks(plan, tasks, date, paper, today) {
  const pid = Number(paper && paper.id) || 0;
  const out = { pin: [], move: [], add: null };
  if (!pid) return out;
  const open = (tasks || []).filter((t) => Number(t.paperId) === pid && !stDayTaskDone(t));
  out.pin = open.filter((t) => t.date === date).map((t) => t.id);
  if (out.pin.length) return out;
  const room = stDayEffective(plan, date).hours * 60;
  const next = open.filter((t) => stReplanMovable(t, today)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (Number(a.ord) - Number(b.ord)) || (Number(a.id) - Number(b.id))));
  let sum = 0;
  for (const t of next) {
    const m = Math.max(0, Number(t.minutesPlanned) || 0);
    if (out.move.length && sum + m > room + 1e-6) break;
    out.move.push(t.id); sum += m;
  }
  if (!out.move.length) out.add = { title: `Work on ${paper.name}`, kind: 'other', paperId: pid, minutes: Math.round(room) };
  return out;
}

// ── New Plan ────────────────────────────────────────────────────────────────

/** The week of a form as weekday → hours ({ Mon: 2, … }), only the days that have hours; hours past a day's 24 are 24. */
function stNewPlanWeek(hoursOf) {
  const out = {};
  for (const d of ST_PLAN_WEEKDAYS) { const h = Math.min(24, stPlanHours((hoursOf || {})[d])); if (h > 0) out[d] = h; }
  return out;
}

/** What is wrong with New Plan's answers ({ name, start, exam, studyDays }): { words, field }, words '' when nothing is. */
function stNewPlanProblem(form) {
  const f = form || {};
  if (!String(f.name || '').trim()) return { words: 'Give the plan a name.', field: 'name' };
  if (!stPlanDateOf(String(f.exam || '').trim())) return { words: 'Give the exam date as a date, for example 2027-04-20.', field: 'exam' };
  if (!stPlanDateOf(String(f.start || '').trim())) return { words: 'Give the start date as a date, for example 2027-01-04.', field: 'start' };
  if (String(f.exam).trim() <= String(f.start).trim()) return { words: 'The exam date must be after the start date.', field: 'exam' };
  if (!Object.keys(stNewPlanWeek(f.studyDays)).length) return { words: 'Give at least one day of the week some hours.', field: 'week' };
  return { words: '', field: '' };
}

/**
 * What each kind of work is called as a phase and the minutes an item of it
 * takes to begin with: the guides' pages read, then noted; the problems
 * worked, then all of them again mixed, then the hard ones; the practice
 * exams, one sitting each.
 */
const ST_NEW_PLAN_WORKS = [
  { work: 'Read', name: 'Read the guides', of: 'pages', minutes: 6 },
  { work: 'Notes', name: 'Notes', of: 'pages', minutes: 8 },
  { work: 'Problems', name: 'Problems', of: 'problems', minutes: 15 },
  { work: 'Mixed', name: 'Every problem, mixed', of: 'problems', minutes: 10 },
  { work: 'Hard Ones', name: 'The hard ones', of: 'hard', minutes: 15 },
  { work: 'Practice Exams', name: 'Practice exams', of: 'exams', minutes: 240 },
];

/** What a subject holds to plan: { pages, problems, hard, exams } from its papers ([{ pages, problems, hard }]) and practice exams ([names]). */
function stNewPlanCounts({ units = [], exams = [] } = {}) {
  const sum = (k) => units.reduce((a, u) => a + Math.max(0, Math.floor(Number(u[k]) || 0)), 0);
  const problems = sum('problems');
  // The hard ones are those he rates hard; before he has rated, a quarter of the problems stands for them.
  return { pages: sum('pages'), problems, hard: problems ? Math.max(sum('hard'), Math.ceil(problems / 4)) : 0, exams: exams.length };
}

/** The days of a plan that have hours, in order: [{ date, hours }]. */
function stNewPlanStudyDays(plan) {
  const out = [];
  if (!plan || !plan.start || !plan.exam) return out;
  for (let d = plan.start; d < plan.exam; d = stPlanAddDays(d, 1)) { const h = stDayEffective(plan, d).hours; if (h > 0) out.push({ date: d, hours: h }); }
  return out;
}

/**
 * Cut a run of study days ([{ hours }], in order) among kinds of work that
 * need `needs` hours each: [{ from, to }] (places in `days`), one after
 * another, each a run whose hours are in proportion to what it needs, a day
 * at least while there are days (a kind past the last day gets none).
 */
function stPlanRunsByShare(days, needs) {
  const total = needs.reduce((a, b) => a + b, 0);
  const hours = days.reduce((a, d) => a + d.hours, 0);
  const out = [];
  let at = 0; let cum = 0; let given = 0;
  needs.forEach((need, i) => {
    if (at >= days.length) return;
    given += need;
    const left = needs.length - i - 1;
    const goal = i === needs.length - 1 ? hours : (hours * given) / total;
    let end = at;
    cum += days[at].hours;
    // Take days while the run is short of its share and the kinds after it still have a day each.
    while (end + 1 < days.length - left && cum + days[end + 1].hours / 2 <= goal) { end++; cum += days[end].hours; }
    if (i === needs.length - 1) end = days.length - 1;
    out.push({ from: at, to: end });
    at = end + 1;
  });
  return out;
}

/**
 * The phases a new plan starts with: [{ name, work, items, start, end }], the
 * kinds of work the subject holds in their order, one after another, each
 * given a run of study days whose hours are in proportion to what it needs
 * (a day at least while there are days). The first begins on the plan's
 * start, each ends the day before the next begins and the last the day
 * before the exam, so no day is between two phases. With nothing to count,
 * one phase "Study" for the whole plan. Empty when the plan has no day with
 * hours.
 */
function stNewPlanPhases(plan, counts) {
  const days = stNewPlanStudyDays(plan);
  if (!days.length) return [];
  const last = stPlanAddDays(plan.exam, -1);
  const want = ST_NEW_PLAN_WORKS.filter((p) => ((counts || {})[p.of] || 0) > 0).map((p) => ({ name: p.name, work: p.work, items: counts[p.of], minutes: p.minutes }));
  if (!want.length) return [{ name: 'Study', work: '', items: 0, start: plan.start, end: last }];
  const runs = stPlanRunsByShare(days, want.map((p) => (p.items * p.minutes) / 60)).map((r, i) => ({ name: want[i].name, work: want[i].work, items: want[i].items, first: days[r.from].date }));
  return runs.map((r, i) => ({ name: r.name, work: r.work, items: r.items, start: i === 0 ? plan.start : r.first, end: i === runs.length - 1 ? last : stPlanAddDays(runs[i + 1].first, -1) }));
}

/**
 * The tasks a new plan lays on its days: [{ date, ord, kind, title, paperId,
 * from, to, count, minutes, phase (the index of its phase in `phases`) }], by
 * day and order. The work of each phase is cut over its days with hours by
 * 17-placing-model.js (a paper's pages in ranges, each day a share by its
 * hours); a day's hours are shared among its tasks by their size. `units`
 * are the papers in the plan's order ([{ id, name, pages, problems, hard }]),
 * `exams` the practice exams' names.
 */
function stNewPlanTasks(plan, phases, { units = [], exams = [] } = {}) {
  const list = phases || [];
  const days = [];
  for (let d = plan.start; d < plan.exam; d = stPlanAddDays(d, 1)) {
    const at = list.findIndex((p) => p.start <= d && d <= p.end);
    days.push({ date: d, type: 'Study', planned: stDayEffective(plan, d).hours, phase: at < 0 ? '' : `#${at}`, kept: false, frozen: false });
  }
  // The phases go by their place, not their name: two of one name stay two.
  const rules = { phases: list.map((p, i) => ({ kind: 'Study', work: p.work, name: `#${i}`, start: p.start, end: p.end, items: p.items })) };
  const lines = stPlanTaskLists(rules, days, { units, exams });
  const paperOf = (name) => { const u = name ? units.find((x) => x.name === name) : null; return u ? Number(u.id) || 0 : 0; };
  const out = [];
  for (const day of days) {
    const words = lines.get(day.date) || [];
    if (!words.length) continue;
    const minutes = stTodayMinutes(words, day.planned);
    words.forEach((w, i) => {
      const t = stDayTaskFromWords(w);
      out.push({ date: day.date, ord: i + 1, kind: t.kind, title: t.title, paperId: paperOf(t.paper), from: t.from, to: t.to, count: t.count, minutes: minutes[i] || 0, phase: Number(day.phase.slice(1)) || 0 });
    });
  }
  return out;
}
