// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 64: NEW PLAN — a plan made in Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// New Plan… asks, in one dialog, what only he knows: the plan's name, the
// exam's date, the day he starts, and the hours he has on each day of the
// week. Study does the rest from what the subject holds: its phases (the
// guides read, then noted, the problems, then mixed, then the hard ones, the
// practice exams; 13-replan-model.js), one after another from the start to
// the day before the exam, and the tasks of each laid on the days that have
// hours. The plan, its phases and its tasks are written to the record
// together (stRecPlanCreate); no canvas page or database is made. Then Plan
// shows it. An exam on or before the start is refused in words, and nothing
// is made. Every task laid is Study's, so Replan… may move it; whatever he
// then places is his.

/** The New Plan dialog on screen: { subjectId, dialog, fields, inputs, days, why, busy }; null when none. */
let _stNewPlanAsk = null;
const stNewPlanAskClose = () => { const ask = _stNewPlanAsk; _stNewPlanAsk = null; if (ask) ask.dialog.close(); };

/**
 * What a subject holds to plan, from the record and the tools that are on: {
 * units: [{ id, name, pages, problems, hard }] (its papers in their order: a
 * guide's pages as the paper has them, else as its guide file says, else
 * counted from the PDF; the problems a tool holds for the paper and the ones
 * rated poor), exams: [the practice exams' names] }.
 */
async function stNewPlanMaterial(subjectId) {
  const papers = await stRecPapers(subjectId);
  const files = await stRecFilesOfSubject(subjectId);
  stProgressWant();
  const providers = [..._stProgressProviders.values()];
  const poor = ST_PROGRESS_STATES.indexOf('poor');
  const units = [];
  for (const p of papers) {
    const guide = (files.get(p.id) || []).find((f) => f.kind === 'guide' && f.path) || null;
    let pages = Math.floor(p.guidePages) || (guide ? Math.floor(guide.pages) : 0) || 0;
    if (!pages && guide) pages = await stGuidePagesOf(stSubjectFolderPath(guide.path)).catch(() => 0);
    const mine = [{ name: p.name, also: p.alsoCalled }];
    let problems = 0; let hard = 0;
    for (const h of stWorkHolders('problems', mine, providers)) {
      const entry = providers.find((x) => x.provider === h.provider);
      for (const g of stProgressMatch(mine, (entry && entry.groups) || []).matched.flat()) { const c = stProgressCountsOf(g); problems += c.reduce((a, n) => a + n, 0); hard += c[poor] || 0; }
    }
    units.push({ id: p.id, name: p.name, pages, problems, hard });
  }
  const exams = (files.get(0) || []).filter((f) => f.kind === 'exam').map((f) => stUnitStem(f.label || f.path.split(/[\\/]/).pop() || '')).filter(Boolean);
  return { units, exams };
}

/** Make the plan a form describes ({ subjectId, name, start, exam, studyDays }) in the record: its phases and tasks worked out from the subject. Returns its id. */
async function stNewPlanMake(form) {
  const plan = { subjectId: Number(form.subjectId) || 0, name: String(form.name || '').trim(), start: stPlanDateOf(form.start), exam: stPlanDateOf(form.exam), studyDays: stNewPlanWeek(form.studyDays), breaks: [], days: new Map() };
  const material = await stNewPlanMaterial(plan.subjectId);
  const phases = stNewPlanPhases(plan, stNewPlanCounts(material));
  const tasks = stNewPlanTasks(plan, phases, material);
  return stRecPlanCreate({ ...plan, paperOrder: material.units.map((u) => u.id) }, phases, tasks);
}

/** The week a caller hands in: hours by weekday (`studyDays` or `hours`), or the older personal and work hours of each day added up. */
function stNewPlanWeekOf(arg) {
  const a = arg || {};
  if (a.studyDays || a.hours) return stNewPlanWeek(a.studyDays || a.hours);
  const out = {};
  for (const d of ST_PLAN_WEEKDAYS) out[d] = stPlanHours((a.personal || {})[d]) + stPlanHours((a.work || {})[d]);
  return stNewPlanWeek(out);
}

/**
 * New Plan…: the dialog for a subject (its id or name, else the only one,
 * else his pick). 'confirm' is the dialog's own Create. Given the answers ({
 * subject or subjectId, name, start, exam, studyDays }: a script, the
 * assistant), the plan is made without the dialog. Returns the plan's id once
 * it is made.
 */
async function stCmdNewPlan(arg) {
  if (arg === 'confirm') return stNewPlanConfirm();
  if (arg && typeof arg === 'object' && arg.start && arg.exam) {
    const s = arg.subjectId ? null : await stPickSubject(arg.subject, 'A plan for which subject?');
    if (!arg.subjectId && !s) return null;
    const form = { subjectId: arg.subjectId || s.id, name: arg.name || (s ? s.name : 'Plan'), start: arg.start, exam: arg.exam, studyDays: stNewPlanWeekOf(arg) };
    if (stNewPlanProblem(form).words) return null;
    const id = await stNewPlanMake(form);
    await stOpenPlan(id);
    return id;
  }
  const s = await stPickSubject(arg && typeof arg === 'object' ? arg.subject : arg, 'A plan for which subject?');
  if (!s) return null;
  stNewPlanAsk(s);
  return true;
}

function stNewPlanAsk(subject) {
  const ui = _api.ui;
  const ask = { subjectId: subject.id, dialog: null, fields: {}, inputs: {}, days: {}, why: null, busy: false };
  ask.dialog = ui.showDialog({
    id: 'study.newPlan', title: 'New Plan',
    description: `For ${subject.name}. Study lays its guides, problems and practice exams on your days, from the start to the day before the exam. Dates are written year-month-day.`,
    primary: { label: 'Create', icon: 'plus', command: 'study.newPlan', args: ['confirm'] },
    onClose: () => { if (_stNewPlanAsk === ask) _stNewPlanAsk = null; },
  });
  _stNewPlanAsk = ask;
  const body = ask.dialog.body;
  const today = stPlanToday();
  for (const [key, label, placeholder, value] of [['name', 'Name', 'Spring sitting', subject.name], ['exam', 'Exam date', stPlanAddDays(today, 120), ''], ['start', 'Start date', today, today]]) {
    const f = stAskField(body, { id: `study.newPlan.${key}`, label, placeholder, value });
    ask.fields[key] = f.field;
    ask.inputs[key] = f.input;
  }
  const week = ui.createBlock(body, 'div', { className: 'st-ask__week', attrs: { role: 'group', 'aria-label': 'Hours on each day of the week' } });
  ui.createBlock(week, 'div', { className: 'st-ask__label st-ask__weekh', text: 'Hours on each day of the week' });
  const grid = ui.createBlock(week, 'div', { className: 'st-ask__days' });
  ST_PLAN_WEEKDAYS.forEach((d, i) => {
    const cell = ui.createBlock(grid, 'div', { className: 'st-ask__dayfield' });
    ui.createBlock(cell, 'span', { className: 'st-ask__label', text: d, attrs: { 'aria-hidden': 'true' } });
    ask.days[d] = ui.createNumberField(cell, { id: `study.newPlan.hours.${d}`, label: `${ST_PLAN_WEEKDAY_NAMES[i]} hours`, min: 0, max: 24, step: 0.5 });
  });
  ask.inputs.week = ask.days.Mon.input;
  ask.why = ui.createBlock(body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  stAskEnter(ask, 'study.newPlan');
  ask.inputs.name.focus();
  ask.inputs.name.select();
}

/** What the dialog holds now: what is typed in a day's field counts, taken (Tab, Enter) or not. */
function stNewPlanFormOf(ask) {
  const studyDays = {};
  for (const d of ST_PLAN_WEEKDAYS) { const typed = ask.days[d].input.value.trim(); studyDays[d] = typed === '' ? ask.days[d].value : typed; }
  return { subjectId: ask.subjectId, name: ask.fields.name.value, exam: ask.fields.exam.value.trim(), start: ask.fields.start.value.trim(), studyDays };
}

async function stNewPlanConfirm() {
  const ask = _stNewPlanAsk;
  if (!ask || ask.busy) return null;
  const form = stNewPlanFormOf(ask);
  const problem = stNewPlanProblem(form);
  if (problem.words) { stAskRefuse(ask, problem); return null; }
  ask.busy = true;
  try {
    const id = await stNewPlanMake(form);
    stNewPlanAskClose();
    await stOpenPlan(id);
    return id;
  } catch (err) {
    ask.busy = false;
    if (!stIsStopped(err) && _stNewPlanAsk === ask) ask.why.textContent = stSentence(stErrText(err));
    return null;
  }
}
