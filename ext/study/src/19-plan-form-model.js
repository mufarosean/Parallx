// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 19: NEW PLAN'S FORM — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// What the New Plan sheet holds before anything is made: the dates, the usual
// week, the days off before the exam and his breaks (each a named run of
// dates, PTO or a holiday, picked when the plan is made). From it, the same
// rules the plan will have (13-plan-model.js): so the sheet's totals and its
// list of every day are the days Create writes, breaks and days off counted
// once each however they overlap. 64-plan-sheet.js draws it; 29-plans.js
// makes the plan from it.

/** A break with no name is called this. */
const ST_PLAN_BREAK_NAME = 'Break';

/** The breaks of the form as given: [{ name, start, end }], names one line, a blank name the default. */
function stPlanFormBreaks(form) {
  return ((form && form.breaks) || []).filter(Boolean).map((b) => ({
    name: String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || ST_PLAN_BREAK_NAME,
    start: String(b.start ?? '').trim(),
    end: String(b.end ?? '').trim(),
  }));
}

/** What is wrong with the breaks, in words naming the break; '' when nothing is. Said only once the plan's dates make a stretch. */
function stPlanFormBreakProblem(form) {
  const start = String(form.start || ''); const exam = String(form.exam || '');
  const dated = stPlanDateOf(start) && stPlanDateOf(exam) && start < exam;
  for (const b of stPlanFormBreaks(form)) {
    if (!stPlanDateOf(b.start) || !stPlanDateOf(b.end)) return `Give ${b.name} a first and a last day.`;
    if (b.end < b.start) return `${b.name} ends before it starts.`;
    if (!dated) continue;
    const last = stPlanAddDays(exam, -1);
    if (b.start < start || b.end > last) return `${b.name} (${stPlanSpanWords(b.start, b.end)}) is outside the plan, which runs ${stPlanSpanWords(start, last)}.`;
  }
  return '';
}

/** The form's phases, as Phases rows: the whole plan's Study phase, the days off before the exam, each good break. */
function stPlanFormPhases(form) {
  const start = String(form.start || ''); const exam = String(form.exam || '');
  const out = [];
  const dated = stPlanDateOf(start) && stPlanDateOf(exam) && start < exam;
  if (!dated) return out;
  const last = stPlanAddDays(exam, -1);
  const asked = stPlanDaysOff(form.off) || 0;
  const off = asked < stPlanDaysBetween(start, exam) ? asked : 0;
  if (off > 0) out.push({ pageId: 'off', title: 'Days off', values: { Kind: 'Rest', Start: stPlanAddDays(exam, -off), End: last } });
  stPlanFormBreaks(form).forEach((b, i) => {
    if (!stPlanDateOf(b.start) || !stPlanDateOf(b.end) || b.end < b.start || b.start < start || b.end > last) return;
    out.push({ pageId: `break${i}`, title: b.name, values: { Kind: 'Rest', Start: b.start, End: b.end } });
  });
  return out;
}

/** The rules the plan will have, from the form (Standard followed). */
function stPlanFormRules(form) {
  return stPlanRules({
    plan: { 'Start Date': form.start, 'Exam Date': form.exam, Following: 'Standard' },
    week: stPlanWeekRowsOf(form).map((r, i) => ({ pageId: String(i), title: r.title, values: r.values })),
    phases: stPlanFormPhases(form),
  });
}

/** What the week of the form comes to over its dates, its days off and breaks at no hours: { Floor, Standard, Stretch, days, off }, or null while the dates do not make a stretch. */
function stPlanFormTotals(form) {
  const rules = stPlanFormRules(form);
  if (!stPlanHasStretch(rules)) return null;
  const days = stPlanDays(rules);
  const off = stPlanFormPhases(form).some((p) => p.pageId === 'off') ? stPlanDaysOff(form.off) || 0 : 0;
  return { ...stPlanTotals(days), days: days.length, off };
}

/**
 * Every day of the plan as the form makes it: [{ date, kind: 'study' |
 * 'rest' | 'break' | 'off', name, hours }], hours in the Standard plan. A
 * break day is named for its break (the first that holds it, even on a day
 * off before the exam), any other day off "Days off"; a day the week gives no hours is rest. Empty while the dates
 * do not make a stretch.
 */
function stPlanFormDays(form) {
  const rules = stPlanFormRules(form);
  if (!stPlanHasStretch(rules)) return [];
  const spans = stPlanFormPhases(form);
  return stPlanDays(rules).map((d) => {
    // A day in one of his breaks goes by the break's name, even when it is also one of the days off before the exam.
    const holds = (s) => d.date >= s.values.Start && d.date <= s.values.End;
    const span = spans.find((s) => s.pageId !== 'off' && holds(s)) || spans.find(holds);
    if (span) return { date: d.date, kind: span.pageId === 'off' ? 'off' : 'break', name: span.title, hours: 0 };
    return d.planned > 0 ? { date: d.date, kind: 'study', name: '', hours: d.planned } : { date: d.date, kind: 'rest', name: '', hours: 0 };
  });
}

/**
 * The sheet's line under the week: the days, those off before the exam and
 * those in breaks (each day once: a day in a break goes by the break, even
 * among the days off), and what each plan comes to.
 */
function stPlanFormSumWords(form) {
  const t = stPlanFormTotals(form);
  if (!t) return 'Give both dates to see what this week comes to.';
  const every = stPlanFormDays(form);
  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const off = every.filter((d) => d.kind === 'off').length;
  const away = every.filter((d) => d.kind === 'break').length;
  return `Over ${t.days} days${off ? `, ${many(off, 'day', 'days')} off before the exam` : ''}${away ? `, ${many(away, 'day', 'days')} of breaks` : ''}: Floor ${stPlanH(t.Floor)} h, Standard ${stPlanH(t.Standard)} h, Stretch ${stPlanH(t.Stretch)} h. Phases are rows you add after.`;
}
