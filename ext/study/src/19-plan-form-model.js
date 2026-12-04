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
  // His study phases, as the sheet holds them (proposed, then his to change): dated, inside the plan.
  ((form && form.phases) || []).forEach((p, i) => {
    if (!stPlanDateOf(p.start) || !stPlanDateOf(p.end) || p.end < p.start || p.end < start || p.start > last) return;
    out.push({ pageId: `phase${i}`, title: String(p.name || '').trim() || p.work || 'Study', values: { Kind: 'Study', Start: p.start, End: p.end, Work: p.work || '', Items: Number(p.items) || 0, 'Minutes per Item': Number(p.minutes) || 0 } });
  });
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
    const rest = spans.filter((s) => s.values.Kind === 'Rest');
    const span = rest.find((s) => s.pageId !== 'off' && holds(s)) || rest.find(holds);
    if (span) return { date: d.date, kind: span.pageId === 'off' ? 'off' : 'break', name: span.title, hours: 0 };
    return d.planned > 0 ? { date: d.date, kind: 'study', name: d.phase || '', hours: d.planned } : { date: d.date, kind: 'rest', name: '', hours: 0 };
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
  return `Over ${t.days} days${off ? `, ${many(off, 'day', 'days')} off before the exam` : ''}${away ? `, ${many(away, 'day', 'days')} of breaks` : ''}: Floor ${stPlanH(t.Floor)} h, Standard ${stPlanH(t.Standard)} h, Stretch ${stPlanH(t.Stretch)} h.`;
}

// ── The phases, proposed from the material ─────────────────────────────────

/**
 * What each Work holds and the minutes an item takes to begin with (his to
 * change on the sheet): the guides' pages read, then noted; the problems
 * worked, then all of them again mixed, then the hard ones; the coverage
 * quizzes; the practice exams, one sitting each.
 */
const ST_PLAN_PROPOSE = [
  { work: 'Read', name: 'Read the guides', of: 'pages', minutes: 6 },
  { work: 'Notes', name: 'Notes', of: 'pages', minutes: 8 },
  { work: 'Problems', name: 'Problems', of: 'problems', minutes: 15 },
  { work: 'Mixed', name: 'Every problem, mixed', of: 'problems', minutes: 10 },
  { work: 'Hard Ones', name: 'The hard ones', of: 'hard', minutes: 15 },
  { work: 'Quizzes', name: 'Coverage quizzes', of: 'quizzes', minutes: 60 },
  { work: 'Practice Exams', name: 'Practice exams', of: 'exams', minutes: 240 },
];

/** What the subject holds, from its units and files: { pages, problems, hard, exams, quizzes }. `quizzes` only when they can be made (`canQuiz`). */
function stPlanMaterialCounts({ units = [], exams = [] } = {}, { canQuiz = false } = {}) {
  const sum = (k) => units.reduce((a, u) => a + Math.max(0, Math.floor(Number(u[k]) || 0)), 0);
  const problems = sum('problems');
  // The hard ones are those he rates hard; before he has rated, a quarter of the problems stands for them.
  const hard = problems ? Math.max(sum('hard'), Math.ceil(problems / 4)) : 0;
  return { pages: sum('pages'), problems, hard, exams: exams.length, quizzes: canQuiz && problems ? ST_PLAN_QUIZZES : 0 };
}

/** The study days of the form, in order: [{ date, hours }] (Standard hours; breaks, days off and rest left out). */
function stPlanFormStudyDays(form) {
  return stPlanFormDays({ ...form, phases: [] }).filter((d) => d.kind === 'study');
}

/**
 * The phases proposed for the form: [{ name, work, items, minutes, start,
 * end }], the works the material holds in their order, one after another
 * over the study days, each taking a run of days whose hours are in
 * proportion to what it needs. A phase gets at least one day while there are
 * days for it. Empty when the material holds nothing or the dates make no
 * study days.
 */
function stPlanProposePhases(form, counts) {
  const want = ST_PLAN_PROPOSE.filter((p) => (counts[p.of] || 0) > 0).map((p) => ({ name: p.name, work: p.work, items: counts[p.of], minutes: p.minutes }));
  const days = stPlanFormStudyDays(form);
  if (!want.length || !days.length) return [];
  const needs = want.map((p) => (p.items * p.minutes) / 60);
  const total = needs.reduce((a, b) => a + b, 0);
  const hours = days.reduce((a, d) => a + d.hours, 0);
  const out = [];
  let at = 0; let cum = 0; let given = 0;
  want.forEach((p, i) => {
    if (at >= days.length) return;
    given += needs[i];
    const left = want.length - i - 1;
    const goal = i === want.length - 1 ? hours : (hours * given) / total;
    let end = at;
    cum += days[at].hours;
    // Take days while the run is short of its share and the phases after it still have a day each.
    while (end + 1 < days.length - left && cum + days[end + 1].hours / 2 <= goal) { end++; cum += days[end].hours; }
    if (i === want.length - 1) end = days.length - 1;
    out.push({ ...p, start: days[at].date, end: days[end].date });
    at = end + 1;
  });
  return out;
}

/** A phase's fit on the form: { needs, has, short } in hours (Standard), short 0 when it fits. */
function stPlanFormPhaseFit(form, phase) {
  const needs = stPlanRound((Math.max(0, Number(phase.items) || 0) * Math.max(0, Number(phase.minutes) || 0)) / 60);
  // A day two phases share is the one that starts first's (as the plan's days give it, 13-plan-model.js).
  const all = ((form && form.phases) || []).includes(phase) ? form.phases : [phase];
  const by = all.filter((p) => stPlanDateOf(p.start) && stPlanDateOf(p.end)).map((p, i) => [p, i]).sort((a, b) => (a[0].start < b[0].start ? -1 : a[0].start > b[0].start ? 1 : a[1] - b[1])).map(([p]) => p);
  const owns = (date) => by.find((p) => date >= p.start && date <= p.end) === phase;
  const has = stPlanRound(stPlanFormStudyDays(form).filter((d) => d.date >= phase.start && d.date <= phase.end && owns(d.date)).reduce((a, d) => a + d.hours, 0));
  return { needs, has, short: needs > has + 1e-9 ? stPlanRound(needs - has) : 0 };
}

/** "Fits" or "12 h short". */
const stPlanFitShort = (fit) => (fit.short ? `${stPlanH(fit.short)} h short` : 'Fits');

/** What is wrong with the form's phases, in words naming the phase; '' when nothing is. */
function stPlanFormPhaseProblem(form) {
  const start = String(form.start || ''); const exam = String(form.exam || '');
  if (!(stPlanDateOf(start) && stPlanDateOf(exam) && start < exam)) return '';
  const last = stPlanAddDays(exam, -1);
  for (const p of (form && form.phases) || []) {
    const name = String(p.name || '').trim() || p.work || 'A phase';
    if (!stPlanDateOf(p.start) || !stPlanDateOf(p.end)) return `Give ${name} a first and a last day.`;
    if (p.end < p.start) return `${name} ends before it starts.`;
    if (p.start < start || p.end > last) return `${name} (${stPlanSpanWords(p.start, p.end)}) is outside the plan, which runs ${stPlanSpanWords(start, last)}.`;
  }
  return '';
}
