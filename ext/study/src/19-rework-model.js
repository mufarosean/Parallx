// ═══════════════════════════════════════════════════════════════════════════
// SECTION 19d: A MOVE, AND THE PLAN ROUND IT — as little changed as will do (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// He puts a task on another day and has the plan reworked. Three cases, the
// smallest that holds is taken:
//
//   1  within the learning of the papers: the stretch from the earlier of the
//      two days to where the papers it disturbs end is laid again
//      (stRelayLearn); the work and the hours of it are the same as before,
//      so the days after it, and every phase, stay as they are;
//   2  within another phase: what Study has on the day it goes to comes to the
//      day it leaves, when it fits there;
//   3  across phases, or when a stretch cannot hold it: the whole plan is laid
//      again (stRelay), learning running on into the practice behind it.
//
// The practice exams keep their days in all three, unless one is what he moves.

const ST_LEARN_KINDS = ['read', 'questions', 'problems', 'cards'];

/** One reading where two of a paper's on a day follow on, one quiz where two of a kind are. `tasks` of one day. */
function stRelayJoin(tasks) {
  const out = [];
  for (const t of tasks) {
    const had = out.find((x) => x.kind === t.kind && x.paperId === t.paperId && (t.kind === 'read' ? x.from && x.to + 1 === t.from : ['questions', 'problems'].includes(t.kind)));
    if (!had) { out.push({ ...t }); continue; }
    had.minutes += t.minutes;
    const name = stLayNameOf(had);
    if (t.kind === 'read') { had.to = t.to; had.title = stPlanTaskWords('Read', name, had, false); } else { had.count += t.count; had.title = `${stLayN(had.count, t.kind.slice(0, -1))} on ${name}`; }
  }
  return out;
}

/** Tasks as they are laid, day by day: joined, fitted to the day's hours, in order. */
function stRelaySettle(tasks, hoursOn, phaseId) {
  const byDay = new Map();
  for (const t of tasks) byDay.set(t.date, [...(byDay.get(t.date) || []), t]);
  return [...byDay].sort((a, b) => (a[0] < b[0] ? -1 : 1)).flatMap(([date, l]) => stLayFit(stRelayJoin(l), hoursOn(date)).map((t, k) => ({ ...t, ord: k + 1, phaseId })));
}

/** Case 1. `tasks` with the move in them, `task` as it was, `to` its new day. Null when the stretch cannot hold it. */
function stReworkLearn(plan, tasks, task, to, today, material) {
  const learn = plan.phases.find((p) => p.work === 'Learn' && !p.pick && p.end >= today);
  if (!learn || to > learn.end || to < today || (task.date >= today && task.date > learn.end)) return null;
  const begun = new Set(material.begun || []);
  const free = tasks.filter((t) => t.phaseId === learn.id && t.placedBy === 'study' && !t.pinned && !stDayTaskDone(t) && !begun.has(t.id) && ST_LEARN_KINDS.includes(t.kind));
  const from = task.date >= today && task.date < to ? task.date : to < task.date ? to : today > to ? to : today;
  const lastOf = (paperId) => free.filter((t) => t.paperId === paperId).reduce((a, t) => (t.date > a ? t.date : a), '');
  // The end of the papers that are on the days up to `day`.
  const close = (day) => { let end = day; for (let i = 0; i < 40; i++) { const next = free.filter((t) => t.date >= from && t.date <= end).reduce((a, t) => { const l = lastOf(t.paperId); return l > a ? l : a; }, end); if (next === end) break; end = next; } return end; };
  const pins = tasks.filter((t) => t.kind === 'read' && t.paperId && !stDayTaskDone(t) && !free.includes(t) && t.date >= today).map((t) => ({ paperId: Number(t.paperId), date: t.date, from: Number(t.from) || 0, to: Number(t.to) || 0 }));
  let end = close([to, lastOf(task.paperId), task.date].sort().pop());
  for (let guard = 0; guard < 200; guard++) {
    if (end > learn.end) return null;
    const mine = free.filter((t) => t.date >= from && t.date <= end);
    const ids = new Set(mine.map((t) => t.id));
    const days = [];
    for (let d = from; d <= end; d = stPlanAddDays(d, 1)) {
      const taken = tasks.filter((t) => t.date === d && !ids.has(t.id)).reduce((a, t) => a + (stDayTaskDone(t) ? Number(t.minutesDone) || 0 : Number(t.minutesPlanned) || 0), 0);
      const hours = stDayEffective(plan, d).hours - taken / 60;
      if (hours >= 0.25) days.push({ date: d, hours });
    }
    const parts = stRelayParts(stRelayUnits(mine, material.units), pins, material.units);
    const room = (list) => list.reduce((a, d) => a + d.hours * 60, 0);
    // What waits for a day must have its time from that day on; more of the papers behind give the days ahead of it their work.
    const holds = room(days) * 1.15 >= parts.reduce((a, u) => a + stLayNeed(u), 0)
      && parts.filter((u) => u.after).every((u) => room(days.filter((d) => d.date >= u.after)) * 1.1 >= parts.filter((x) => (x.after || '') >= u.after).reduce((a, x) => a + stLayNeed(x), 0));
    if (holds) {
      const hoursOn = (d) => (days.find((x) => x.date === d) || { hours: 0 }).hours;
      return { drop: [...ids], tasks: stRelaySettle(stRelayLearn(parts, days), hoursOn, learn.id), phases: [], campaigns: [], moved: [], missed: 0, over: 0, until: end };
    }
    const next = free.filter((t) => t.date > end).reduce((a, t) => (!a || t.date < a ? t.date : a), '');
    if (!next) return null;
    end = close(next);
  }
  return null;
}

/** Case 2. Null when the two days are not of one phase, or what would come back does not fit. */
function stReworkSwap(plan, tasks, task, to, today) {
  const phase = plan.phases.find((p) => p.id === task.phaseId);
  if (!phase || phase.work === 'Learn' || to < phase.start || to > phase.end || to < today) return null;
  const there = tasks.filter((t) => t.date === to && t.id !== task.id && t.placedBy === 'study' && !t.pinned && !stDayTaskDone(t));
  const minutes = (list) => list.reduce((a, t) => a + (Number(t.minutesPlanned) || 0), 0);
  const on = (d, but) => minutes(tasks.filter((t) => t.date === d && !but.includes(t) && !stDayTaskDone(t)));
  const over = on(to, []) - stDayEffective(plan, to).hours * 60;
  if (over <= 5) return { drop: [], tasks: [], phases: [], campaigns: [], moved: [], missed: 0, over: 0, until: to };
  if (task.date < today || !there.length || on(task.date, []) + minutes(there) > stDayEffective(plan, task.date).hours * 60 + 5) return null;
  return { drop: [], tasks: [], phases: [], campaigns: [], moved: there.map((t) => ({ id: t.id, to: task.date })), missed: 0, over: 0, until: to > task.date ? to : task.date };
}

/** The plan round a task moved from `task.date` to `to`: what stRelay returns, with `until` the last day that changes ('' the whole plan is laid again). */
function stRework(plan, tasks, task, to, today, material) {
  const now = today < plan.start ? plan.start : today;
  const his = { date: to, placedBy: 'user', pinned: true };
  // One that had no day (Did Not Fit) takes time on the day he gives it: the rest is laid again round it.
  if (!task.date) return { ...stRelay(plan, [...tasks, { ...task, ...his }], now, { ...material, waiting: (material.waiting || []).filter((t) => t.id !== task.id) }), until: '' };
  const moved = tasks.map((t) => (t.id === task.id ? { ...t, ...his } : t));
  const small = (ST_LEARN_KINDS.includes(task.kind) && stReworkLearn(plan, moved, task, to, now, material)) || stReworkSwap(plan, moved, task, to, now);
  return small || { ...stRelay(plan, moved, now, material), until: '' };
}
