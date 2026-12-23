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
 * A week against its work from `today` on: { hours (of its days from today
 * on), minutes (planned, of its tasks not ticked on those days), spare (hours
 * left over, below none when the work is more than the hours) }. A week wholly
 * to come counts its seven days, a week gone by none; without `today`, all
 * seven. `monday` is the week's first day; `tasks` any tasks of the plan (the
 * week's are picked out).
 */
function stWeekLine(plan, tasks, monday, today = '') {
  const sunday = stPlanAddDays(monday, 6);
  const from = today && today > monday ? today : monday;
  let hours = 0;
  for (let d = from; d <= sunday; d = stPlanAddDays(d, 1)) hours += stDayEffective(plan, d).hours;
  let minutes = 0;
  for (const t of tasks || []) if (t.date >= from && t.date <= sunday && !stDayTaskDone(t)) minutes += Math.max(0, Number(t.minutesPlanned) || 0);
  return { hours: stPlanRound(hours), minutes: Math.round(minutes), spare: stPlanRound(hours - minutes / 60) };
}

/**
 * Within this many minutes of its hours a week, or the plan, is full: neither
 * over nor with time to spare. A day's hours are shared among its tasks in
 * whole minutes, so a minute or two either way is that rounding, not a week
 * over (New Plan said "1 min over" of a week it had just filled).
 */
const ST_PLAN_SLACK_MIN = 5;

/** The minutes to spare of a line ({ spare } in hours), below none when over. */
const stSpareMinutes = (line) => Math.round((Number(line && line.spare) || 0) * 60);

/** Is a line ({ spare } in hours) over: by ST_PLAN_SLACK_MIN minutes or more. */
const stPlanOver = (line) => stSpareMinutes(line) <= -ST_PLAN_SLACK_MIN;

/**
 * Minutes as Plan says a figure of hours: under an hour in minutes ("45
 * min"), else in hours ("5 h", "1.5 h"), a whole hour when within the slack
 * of one ("36 h" for 35 h 59 min, never "35.98 h").
 */
function stHoursFigure(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m < 60) return `${m} min`;
  const off = m % 60;
  return off < ST_PLAN_SLACK_MIN || 60 - off < ST_PLAN_SLACK_MIN ? `${Math.round(m / 60)} h` : `${stPlanRound(m / 60)} h`;
}

/** The line in words: "5 h to spare", "1.5 h over", "45 min to spare"; within a few minutes of its hours, "0 h to spare". */
function stWeekLineWords(line) {
  const m = stSpareMinutes(line);
  if (Math.abs(m) < ST_PLAN_SLACK_MIN) return '0 h to spare';
  return m < 0 ? `${stHoursFigure(-m)} over` : `${stHoursFigure(m)} to spare`;
}

/** What the line is made of, shown beside it: "9 h left, 4 h of work not ticked". */
function stWeekLineDetail(line) {
  const h = Number(line && line.hours) || 0;
  const m = Math.round(Number(line && line.minutes) || 0);
  return `${h > 0 ? `${stHoursFigure(h * 60)} left` : 'no hours left'}, ${m > 0 ? `${stHoursFigure(m)} of work` : 'no work'} not ticked`;
}

/**
 * The whole plan against its work, from `today` to the exam: { hours (of
 * the days left), minutes (planned, of every task not ticked, the days gone
 * by included: that work is still to do), spare }.
 */
function stPlanSpare(plan, tasks, today) {
  let hours = 0;
  if (plan && plan.start && plan.exam) for (let d = today > plan.start ? today : plan.start; d < plan.exam; d = stPlanAddDays(d, 1)) hours += stDayEffective(plan, d).hours;
  let minutes = 0;
  for (const t of tasks || []) if (!stDayTaskDone(t)) minutes += Math.max(0, Number(t.minutesPlanned) || 0);
  return { hours: stPlanRound(hours), minutes: Math.round(minutes), spare: stPlanRound(hours - minutes / 60) };
}

/**
 * Plan's weeks as it lists them, under their phases: [{ phase (its name, ''
 * for weeks with none), heading ("First Pass, to 17 January"; '' for none),
 * weeks: [{ n, monday, sunday, papers (the names of the papers its tasks
 * are of, in plan order), breaks (["Okapi trip, 11 to 13 January"]), hours
 * (of its seven days), done (hours of its own tasks ticked, stDayDoneMinutesIn), figure ("9 of 14 h" for
 * this week and the weeks gone by, "14 h" for a week to come), now, past,
 * line (stWeekLine from today; null for a week gone by) }] }]. Consecutive
 * weeks of one phase are one group, so a phase is named once, over its
 * weeks.
 */
function stPlanWeekGroups(plan, tasks, today, paperName = () => '') {
  const all = (tasks || []).slice().sort(stReplanOrder);
  const groups = [];
  for (const w of stDayWeeks(plan.start, plan.exam, plan.phases)) {
    const ids = [];
    for (const t of all) { const id = Number(t.paperId) || 0; if (id && t.date >= w.monday && t.date <= w.sunday && !ids.includes(id)) ids.push(id); }
    let hours = 0;
    for (let d = w.monday; d <= w.sunday; d = stPlanAddDays(d, 1)) hours += stDayEffective(plan, d).hours;
    // Done of planned: the week's own tasks ticked, as the header counts them (stDayDoneMinutesIn).
    const doneMinutes = stDayDoneMinutesIn(all, w.monday, w.sunday);
    const past = w.sunday < today;
    const now = !past && today >= w.monday;
    const done = stPlanRound(doneMinutes / 60);
    const breaks = (plan.breaks || []).filter((b) => b.start <= w.sunday && b.end >= w.monday)
      .map((b) => `${b.name || 'Break'}, ${stBreakSpanWords(b.start > w.monday ? b.start : w.monday, b.end < w.sunday ? b.end : w.sunday)}`);
    const week = {
      n: w.n, monday: w.monday, sunday: w.sunday, papers: ids.map((id) => paperName(id)).filter(Boolean), breaks,
      hours: stPlanRound(hours), done, figure: past || now ? `${stHomeNum(done)} of ${stHomeNum(hours)} h` : stHomeHours(hours),
      now, past, line: past ? null : stWeekLine(plan, all, w.monday, today),
    };
    const last = groups[groups.length - 1];
    if (last && last.phase === w.phase) { last.weeks.push(week); continue; }
    const phase = w.phase ? (plan.phases || []).find((p) => p.name === w.phase && p.end >= w.monday) || null : null;
    groups.push({ phase: w.phase, heading: phase ? `${phase.name}, to ${stHomeDate(phase.end)}` : '', weeks: [week] });
  }
  return groups;
}

// ── Where work may go ───────────────────────────────────────────────────────

/**
 * Why work cannot be put on `date`, in words; '' when it can. Work goes on
 * the plan's days: from its start to the day before the exam, and (unless
 * `past` is false) not on a day gone by.
 */
function stDayRefusal(plan, date, today, { past = true } = {}) {
  if (!stPlanDateOf(date)) return 'That is not a day of the plan.';
  const name = stHomeDate(date, { weekday: true });
  if (plan && plan.exam && date === plan.exam) return `${name} is the exam day. Work goes on the days before it.`;
  if (plan && plan.exam && date > plan.exam) return `${name} is after the exam on ${stHomeDate(plan.exam)}. Work goes on the days before it.`;
  if (plan && plan.start && date < plan.start) return `${name} is before the plan starts on ${stHomeDate(plan.start)}.`;
  if (past && today && date < today) return `${name} has gone by. Work goes on today or a day to come.`;
  return '';
}

/** Is the task his: he added, moved, reordered or pinned it. */
const stTaskMine = (task) => !!task && (task.placedBy === 'user' || !!task.pinned);

// ── Replan ──────────────────────────────────────────────────────────────────

/** May a replan move this task: Study laid it down, he did not pin it, it is not ticked and its day has not gone by. */
function stReplanMovable(task, today) {
  return !!task && task.placedBy === 'study' && !task.pinned && !stDayTaskDone(task) && task.date >= today;
}

/** Plan order: by day, then place in the day, then the order made. */
const stReplanOrder = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (Number(a.ord) - Number(b.ord)) || (Number(a.id) - Number(b.id)));

/**
 * The place (ord) a task takes among a day's tasks (`list`: [{ ord, key,
 * study }] in their order, `key` a task's place in the plan as
 * stReplanOrder reads it): after the work that comes before it, before the
 * first of Study's tasks that comes after it in the plan; last when none
 * does. Returns { ord, at } (at: where it goes in the list).
 */
function stReplanPlace(list, key) {
  const at = list.findIndex((x) => x.study && stReplanOrder(x.key, key) > 0);
  if (at < 0) return { ord: list.length ? Number(list[list.length - 1].ord) + 1 : 1, at: list.length };
  const next = Number(list[at].ord);
  return { ord: at === 0 ? next - 1 : (Number(list[at - 1].ord) + next) / 2, at };
}

/**
 * What a replan would do: { moves: [{ id, title, paperId, minutes, from,
 * to, ord }], left: [tasks it found no day for], noHours (no day from today
 * to the exam has hours) }. The tasks it may move (stReplanMovable; with
 * `only`, those of them `only` takes), in plan order, each go to the first
 * day from their own on that has hours and room for them, never before the
 * task ahead of them; with no such day ahead, the nearest day before that has
 * room and is not before the day the task ahead of it went to; with none, the
 * last day with hours, over its hours. So while a day before the exam
 * has hours, none of them is left on a break, a day without hours, the exam
 * day or after it. A task that fits where it is stays. Room is the day's
 * hours less what stays on it and what was put there before; a day with
 * nothing on it yet takes a task longer than its hours. A task moved goes in
 * its place in plan order on its new day (stReplanPlace). Nothing is added,
 * dropped or cut in two.
 */
function stReplan(plan, tasks, today, { only = null, from = '' } = {}) {
  const all = tasks || [];
  const out = { moves: [], left: [], noHours: false };
  if (!plan || !plan.exam || !stPlanDateOf(today)) return out;
  const movable = all.filter((t) => stReplanMovable(t, today) && (!only || only(t))).sort(stReplanOrder);
  if (!movable.length) return out;
  const moving = new Set(movable.map((t) => t.id));
  const minutesOf = (t) => Math.max(0, Number(t.minutesPlanned) || 0);
  const keyOf = (t) => ({ date: t.date, ord: Number(t.ord) || 0, id: Number(t.id) || 0 });
  // Each day's tasks in their order (what moves leaves its day as it goes), and the minutes not ticked of what stays.
  const lists = new Map(); const used = new Map(); const mine = new Map();
  const listOf = (d) => { if (!lists.has(d)) lists.set(d, []); return lists.get(d); };
  for (const t of all.slice().sort(stReplanOrder)) {
    listOf(t.date).push({ id: t.id, ord: Number(t.ord) || 0, key: keyOf(t), study: t.placedBy === 'study' });
    if (!moving.has(t.id) && !stDayTaskDone(t)) used.set(t.date, (used.get(t.date) || 0) + minutesOf(t));
  }
  const hours = new Map();
  const hoursOn = (d) => { if (!hours.has(d)) hours.set(d, stDayEffective(plan, d).hours); return hours.get(d); };
  const open = [];
  for (let d = today; d < plan.exam; d = stPlanAddDays(d, 1)) if (hoursOn(d) > 0) open.push(d);
  if (!open.length) { out.left = movable; out.noHours = true; return out; }
  const fits = (d, need) => {
    const h = hoursOn(d) * 60;
    const taken = (used.get(d) || 0) + (mine.get(d) || 0);
    return taken + need <= h + 1e-6 || (!(taken > 0) && need > h);
  };
  // Asked from a later day on, none of them goes before that day.
  let cursor = from && from > today ? from : today;
  for (const t of movable) {
    const from = t.date > cursor ? t.date : cursor;
    const need = minutesOf(t);
    // Back from its own day only as far as the task ahead of it went; else the last day, over its hours.
    const to = open.find((d) => d >= from && fits(d, need)) || open.filter((d) => d < from && d >= cursor).reverse().find((d) => fits(d, need)) || open[open.length - 1];
    if (to > cursor) cursor = to;
    mine.set(to, (mine.get(to) || 0) + need);
    if (to === t.date) continue;
    const key = keyOf(t);
    const left = listOf(t.date);
    left.splice(left.findIndex((x) => x.id === t.id), 1);
    const list = listOf(to);
    const place = stReplanPlace(list, key);
    list.splice(place.at, 0, { id: t.id, ord: place.ord, key, study: true });
    out.moves.push({ id: t.id, title: t.title, paperId: Number(t.paperId) || 0, minutes: need, from: t.date, to, ord: place.ord });
  }
  return out;
}

/**
 * A replan asked for part of a plan (the assistant asks so; Replan… itself
 * asks for all of it): `scope` { from } takes only the tasks on that day or
 * after, as stReplan lays them; { day, to } takes Study's own tasks of one
 * day (stReplanMovable) to another day he named, each in its place in plan
 * order there, whatever room the day has (`over`: the minutes that day then
 * holds past its hours, 0 when it has room). No scope is stReplan as it is.
 */
function stReplanScoped(plan, tasks, today, scope = null) {
  const s = scope || {};
  const day = stPlanDateOf(s.day); const to = stPlanDateOf(s.to); const from = stPlanDateOf(s.from);
  if (!day || !to) return { ...stReplan(plan, tasks, today, from ? { only: (t) => t.date >= from, from } : {}), over: 0 };
  const out = { moves: [], left: [], noHours: false, over: 0 };
  if (!plan || day === to || !stPlanDateOf(today)) return out;
  const all = (tasks || []).slice().sort(stReplanOrder);
  const keyOf = (t) => ({ date: t.date, ord: Number(t.ord) || 0, id: Number(t.id) || 0 });
  const list = all.filter((t) => t.date === to).map((t) => ({ id: t.id, ord: Number(t.ord) || 0, key: keyOf(t), study: t.placedBy === 'study' }));
  let minutes = 0;
  for (const t of all) if (t.date === to && !stDayTaskDone(t)) minutes += Math.max(0, Number(t.minutesPlanned) || 0);
  for (const t of all) {
    if (t.date !== day || !stReplanMovable(t, today)) continue;
    const key = keyOf(t);
    const place = stReplanPlace(list, key);
    list.splice(place.at, 0, { id: t.id, ord: place.ord, key, study: true });
    const need = Math.max(0, Number(t.minutesPlanned) || 0);
    minutes += need;
    out.moves.push({ id: t.id, title: t.title, paperId: Number(t.paperId) || 0, minutes: need, from: t.date, to, ord: place.ord });
  }
  out.over = out.moves.length ? Math.max(0, Math.round(minutes - stDayEffective(plan, to).hours * 60)) : 0;
  return out;
}

/**
 * A day as the assistant may name it, from `today`: a date (year, month, day),
 * 'today', 'tomorrow', or a day of the week ('Thursday', 'thu': the first
 * such day from today on, today among them; 'next Thursday' the one a week
 * after that). '' when it is none of these: a date with more words after it
 * is not taken for its first date.
 */
function stPlanDayOfWords(words, today) {
  const w = String(words ?? '').trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}(t[\d:.]*z?)?$/.test(w)) return stPlanDateOf(w);
  if (!stPlanDateOf(today) || !w) return '';
  if (w === 'today') return today;
  if (w === 'tomorrow') return stPlanAddDays(today, 1);
  const m = /^(next\s+)?([a-z]{3,9})$/.exec(w);
  const i = m ? ST_PLAN_WEEKDAY_NAMES.findIndex((n) => n.toLowerCase() === m[2] || (m[2].length >= 3 && n.toLowerCase().startsWith(m[2]))) : -1;
  if (i < 0) return '';
  return stPlanAddDays(today, ((i - stPlanWeekdayIndex(today) + 7) % 7) + (m[1] ? 7 : 0));
}

/**
 * The weeks from today's on that would still be over after a replan's
 * `moves`, and why, in words (one sentence a week; [] when none is). A week
 * is over because some of its days hold more than their hours. Replan moves
 * Study's own tasks off such a day; what it leaves there is his (added,
 * moved or pinned), ticked, or a task of Study's with no day before the exam
 * that has room for it (a task is not cut in two). Moving Study's tasks off
 * the week's other days, which have room, would not take one minute off the
 * day that is over, so Replan does not.
 */
function stReplanOverWords(plan, tasks, moves, today) {
  if (!plan || !plan.start || !plan.exam || !stPlanDateOf(today)) return [];
  const to = new Map((moves || []).map((m) => [m.id, m.to]));
  const after = (tasks || []).map((t) => (to.has(t.id) ? { ...t, date: to.get(t.id) } : t));
  const out = [];
  for (const w of stDayWeeks(plan.start, plan.exam, plan.phases)) {
    if (w.sunday < today) continue;
    const line = stWeekLine(plan, after, w.monday, today);
    if (!stPlanOver(line)) continue;
    const from = today > w.monday ? today : w.monday;
    // The days over their hours, and what is on them not ticked.
    const onOver = [];
    for (let d = from; d <= w.sunday; d = stPlanAddDays(d, 1)) {
      const open = after.filter((t) => t.date === d && !stDayTaskDone(t));
      const minutes = open.reduce((a, t) => a + Math.max(0, Number(t.minutesPlanned) || 0), 0);
      if (minutes - stDayEffective(plan, d).hours * 60 >= ST_PLAN_SLACK_MIN) onOver.push(...open);
    }
    const name = `Week ${w.n} (${stBreakSpanWords(w.monday, w.sunday)})`;
    const over = stWeekLineWords(line);
    out.push(onOver.some((t) => stReplanMovable(t, today))
      ? `${name} stays ${over}: a task of Study's there has no day before the exam with room for it, and a task is not cut in two. Give its days more hours, or move it yourself.`
      : `${name} stays ${over}: the days over their hours hold your own work (added, moved or pinned), which Replan never moves. Move some of it yourself, or give those days more hours.`);
  }
  return out;
}

/** The tasks a replan leaves where they are, in words ('' when none): only when no day before the exam has hours. */
function stReplanLeftWords(r) {
  const n = ((r && r.left) || []).length;
  if (!n) return '';
  return `No day from today to the exam has hours, so ${n} ${n === 1 ? 'task stays where it is' : 'tasks stay where they are'}. Give a day hours, or move ${n === 1 ? 'it' : 'them'} yourself.`;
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

/**
 * What adding a break would do, shown before anything is saved: { moves,
 * left, noHours } as stReplan gives them for Study's tasks on the break's
 * days (onto days with hours and room, the break counted), and `stay`: the
 * tasks on those days not ticked that do not move (his, or of a day gone
 * by). Tasks on other days are not touched.
 */
function stBreakMoves(plan, tasks, draft, today) {
  const b = stBreakOf(draft);
  if (!plan || !b.start || !b.end || b.end < b.start) return { moves: [], left: [], noHours: false, stay: [] };
  const on = (t) => t.date >= b.start && t.date <= b.end;
  const r = stReplan({ ...plan, breaks: [...(plan.breaks || []), b] }, tasks, today, { only: on });
  return { ...r, stay: (tasks || []).filter((t) => on(t) && !stDayTaskDone(t) && !stReplanMovable(t, today)) };
}

/** The tasks a break leaves on its days, in words ('' when none). */
function stBreakStayWords(stay) {
  const n = (stay || []).length;
  if (!n) return '';
  return `${n} ${n === 1 ? 'task' : 'tasks'} on those days ${n === 1 ? 'is yours or of a day gone by, and stays' : 'are yours or of a day gone by, and stay'} where ${n === 1 ? 'it is' : 'they are'}.`;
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

/** New Plan's time off as breaks ([{ name, start, end }]): the ranges with both days, each its own name or "Time off". */
function stNewPlanTimeOff(ranges) {
  return (ranges || []).map((r) => stBreakOf({ name: (r && r.name) || 'Time off', start: r && r.start, end: r && r.end })).filter((b) => b.start && b.end);
}

/**
 * What is wrong with New Plan's answers ({ name, start, exam, studyDays,
 * timeOff: [{ start, end }] }): { words, field }, words '' when nothing is.
 * `field` names what to mark: 'name', 'exam', 'start', 'week', or
 * 'timeoff:<n>' (the range, 0 first). A plan with no day of study inside its
 * dates, its time off taken away, is refused: it would have nowhere to put
 * any work.
 */
function stNewPlanProblem(form) {
  const f = form || {};
  if (!String(f.name || '').trim()) return { words: 'Give the plan a name.', field: 'name' };
  if (!stPlanDateOf(String(f.exam || '').trim())) return { words: 'Choose the exam date, for example 2027-04-20.', field: 'exam' };
  if (!stPlanDateOf(String(f.start || '').trim())) return { words: 'Choose the day you start, for example 2027-01-04.', field: 'start' };
  const start = String(f.start).trim(); const exam = String(f.exam).trim();
  if (exam <= start) return { words: 'The exam date must be after the start date.', field: 'exam' };
  const week = stNewPlanWeek(f.studyDays);
  if (!Object.keys(week).length) return { words: 'Give at least one day of the week some hours.', field: 'week' };
  const ranges = f.timeOff || [];
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i] || {};
    if (!r.start && !r.end) continue;
    if (!stPlanDateOf(String(r.start || '')) || !stPlanDateOf(String(r.end || ''))) return { words: 'Time off needs its first and last day.', field: `timeoff:${i}` };
    if (r.end < r.start) return { words: 'Time off ends before it starts. The last day must be on or after the first day.', field: `timeoff:${i}` };
  }
  if (!stNewPlanStudyDays({ start, exam, studyDays: week, breaks: stNewPlanTimeOff(ranges), days: new Map() }).length) {
    return { words: `No day from ${stHomeDate(start, { year: true })} to the day before the exam has hours to study: the days of the week you gave hours fall outside these dates, or in your time off.`, field: 'week' };
  }
  return { words: '', field: '' };
}

/**
 * The kinds of work the subject holds that a plan gives no phase (its days
 * ran out before them): their names as phases, in order ([] when every kind
 * has days).
 */
function stNewPlanDropped(counts, phases) {
  const have = new Set((phases || []).map((p) => p.work));
  if ((phases || []).length === 1 && !phases[0].work) return [];
  return ST_NEW_PLAN_WORKS.filter((p) => ((counts || {})[p.of] || 0) > 0 && !have.has(p.work)).map((p) => p.name);
}

/** The kinds of work a short plan gives no days, in words ('' when none). */
function stNewPlanDroppedWords(names) {
  const n = (names || []).length;
  if (!n) return '';
  const list = n === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[n - 1]}`;
  return `The plan is too short for all the work: ${list} ${n === 1 ? 'gets' : 'get'} no days. Give it more days, or more hours on the days it has.`;
}

/**
 * What each kind of work is called as a phase and the minutes an item of it
 * takes to begin with: the guides' pages read, then noted; the problems
 * worked, then all of them again mixed, then the hard ones; the quizzes of a
 * series a tool holds (a quiz of known size takes its problems' minutes);
 * the practice exams, one sitting each.
 */
const ST_NEW_PLAN_WORKS = [
  { work: 'Read', name: 'Read the guides', of: 'pages', minutes: 6 },
  { work: 'Notes', name: 'Notes', of: 'pages', minutes: 8 },
  { work: 'Problems', name: 'Problems', of: 'problems', minutes: 15 },
  { work: 'Mixed', name: 'Every problem, mixed', of: 'problems', minutes: 10 },
  { work: 'Hard Ones', name: 'The hard ones', of: 'hard', minutes: 15 },
  { work: 'Quizzes', name: 'Coverage quizzes', of: 'quizzes', minutes: 60 },
  { work: 'Practice Exams', name: 'Practice exams', of: 'exams', minutes: 240 },
];
/** The minutes a problem in a quiz takes to begin with (as one worked again, mixed). */
const ST_NEW_PLAN_QUIZ_ITEM_MIN = 10;

/**
 * What a subject holds to plan: { pages, problems, hard, exams } from its
 * papers ([{ pages, problems, hard }]) and practice exams ([names]); and,
 * when a tool holds a series of quizzes ({ of, items }) and there are
 * problems to make them of, { quizzes (how many), quizItems (in each) }.
 */
function stNewPlanCounts({ units = [], exams = [], quizzes = null } = {}) {
  const sum = (k) => units.reduce((a, u) => a + Math.max(0, Math.floor(Number(u[k]) || 0)), 0);
  const problems = sum('problems');
  // The hard ones are those he rates hard; before he has rated, a quarter of the problems stands for them.
  const n = quizzes && problems ? Math.max(0, Math.floor(Number(quizzes.of) || 0)) : 0;
  return { pages: sum('pages'), problems, hard: problems ? Math.max(sum('hard'), Math.ceil(problems / 4)) : 0, exams: exams.length, ...(n ? { quizzes: n, quizItems: Math.max(0, Math.floor(Number(quizzes.items) || 0)) } : {}) };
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
  const want = ST_NEW_PLAN_WORKS.filter((p) => ((counts || {})[p.of] || 0) > 0).map((p) => ({ name: p.name, work: p.work, items: counts[p.of], minutes: p.of === 'quizzes' && counts.quizItems ? counts.quizItems * ST_NEW_PLAN_QUIZ_ITEM_MIN : p.minutes }));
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
