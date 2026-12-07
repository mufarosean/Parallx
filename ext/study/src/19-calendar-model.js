// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 19: THE CALENDAR, BOTH WAYS — what is read from it and written to it
// ═══════════════════════════════════════════════════════════════════════════════
//
// Pure: no record, no registry. The calendar is whatever tool registers with
// the core's calendar seam (src/services/calendarSources.ts); Study names
// none. Read: the all-day events of the one calendar he chose for a plan
// (st_plans.timeoff_source) are time off on it, as breaks marked as from that
// calendar; a timed event leaves its day as it is, and Study's own entries
// are never read back. Write: one entry a study day (a day of a plan that is
// not off and holds tasks), all day, titled with the day's papers.

/** The person's date (YYYY-MM-DD) of a moment in ms. */
function stCalDateOf(ms) {
  const t = new Date(Number(ms));
  if (Number.isNaN(t.getTime())) return '';
  const p = (v) => String(v).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
}

/** The local midnight of a date, in ms. */
function stCalMs(date, h = 0, m = 0) {
  return new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), h, m).getTime();
}

/**
 * The breaks a calendar gives (its all-day events, not `owner`'s own), each
 * { id: 'cal:<event>', name, start, end, source: 'calendar', sourceRef,
 * calendar: its name }. An event that ends at a midnight ends the day
 * before. None without a calendar.
 */
function stCalBreaksFrom(busy, calendarId, calendarName, owner) {
  if (!calendarId) return [];
  const out = [];
  for (const e of busy || []) {
    if (!e || !e.allDay || String(e.calendarId || '') !== String(calendarId) || (owner && e.owner === owner)) continue;
    const start = stCalDateOf(e.startAt);
    const end = stCalDateOf(Math.max(Number(e.startAt), Number(e.endAt) - 1));
    if (!start || !end) continue;
    out.push({ id: `cal:${e.id}`, name: String(e.title || ''), start, end: end < start ? start : end, source: 'calendar', sourceRef: String(e.id), calendar: String(calendarName || '') });
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/** Where a break from the calendar comes from, in words: "From Kestrel Leave". */
function stCalBreakWords(b) {
  return `From ${(b && b.calendar) || 'your calendar'}`;
}

/** After a day's break name: ", from Kestrel Leave" when the break on `date` is the calendar's, else ''. */
function stCalBreakOnWords(plan, date) {
  const b = stDayBreakOn(plan && plan.breaks, date);
  return b && b.source === 'calendar' ? `, from ${b.calendar || 'your calendar'}` : '';
}

/**
 * The entries Study puts in the calendar: one a study day of `plans` (a day
 * of a plan, not off, with tasks), keyed by its date, all day, titled
 * "Study: " and the papers of its tasks in the subject's order (the plan's
 * name when none has a paper), its tasks in the notes. `tasksByPlan`: plan
 * id → its tasks; `papers`: [{ id, name, ord }]. Sorted by day.
 */
function stCalStudyEntries(plans, tasksByPlan, papers) {
  const paperOf = new Map((papers || []).map((p) => [Number(p.id), p]));
  const days = new Map();
  for (const plan of plans || []) {
    for (const t of (tasksByPlan && tasksByPlan[plan.id]) || []) {
      const eff = stDayEffective(plan, t.date);
      if (!eff.inPlan || eff.off) continue;
      if (!days.has(t.date)) days.set(t.date, { papers: new Set(), plans: [], tasks: [] });
      const d = days.get(t.date);
      if (paperOf.has(Number(t.paperId))) d.papers.add(Number(t.paperId));
      if (!d.plans.includes(plan.name)) d.plans.push(plan.name);
      d.tasks.push(String(t.title || ''));
    }
  }
  return [...days.keys()].sort().map((date) => {
    const d = days.get(date);
    const names = [...d.papers].map((id) => paperOf.get(id)).sort((a, b) => (Number(a.ord) || 0) - (Number(b.ord) || 0) || a.id - b.id).map((p) => p.name);
    return { sourceId: date, title: `Study: ${(names.length ? names : d.plans).join(', ')}`, startAt: stCalMs(date), endAt: stCalMs(date, 23, 59), allDay: true, description: d.tasks.filter(Boolean).join('\n') };
  });
}
