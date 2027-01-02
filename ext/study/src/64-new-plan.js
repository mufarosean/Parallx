// ═══════════════════════════════════════════════════════════════════════════
// SECTION 64: THE PLAN'S FORM — a plan made, or changed, in one place
// ═══════════════════════════════════════════════════════════════════════════
//
// New Plan… and Plan Settings… are one form, and everything of a plan is in
// it: its dates; the hours of each day of the week, as often as they change
// along the way, in as many versions as he wants to weigh; the days off and
// the days kept for catching up; what a page, a problem and a question take
// him; his phases, each with its days, its work and how; the order of the
// papers. Study sets none of it: a plan begins with no phase, and he adds
// them, loads them from a plan file (19-plan-file-model.js), or has Study
// suggest some to change. Beside each phase stands what its work needs and
// what its days have, and under it all the plan as it would be. Nothing is
// written until he presses the button, and one Undo takes all of it back.

/** The plan's form on screen; null when none. */
let _stNewPlanAsk = null;
const stNewPlanAskClose = () => { const ask = _stNewPlanAsk; _stNewPlanAsk = null; if (ask) ask.dialog.close(); };

/**
 * What a subject holds to plan, from the record: { units: [{ id, name,
 * pages, questions, problems, hard, cards }] (its papers in their order: a
 * guide's pages as the paper has them, else as its guide file says, else
 * counted from the PDF; its questions and problems from the bank; its cards
 * from the tool that holds them), loose (problems of no paper), exams (the
 * practice exams' names: the bank's, else its files'), rows (the bank, which the
 * phases draw from) }.
 */
async function stNewPlanMaterial(subjectId, order = []) {
  const at = (p) => { const i = (order || []).map(Number).indexOf(Number(p.id)); return i < 0 ? 1e6 : i; };
  const papers = (await stRecPapers(subjectId)).sort((a, b) => at(a) - at(b));
  const files = await stRecFilesOfSubject(subjectId);
  const rows = await stBankRows(subjectId);
  await stTiesLoad();
  stProgressWant();
  const cards = [..._stProgressProviders.values()].filter(({ provider }) => stProgressHolds(provider, 'cards'));
  const units = [];
  for (const p of papers) {
    const guide = (files.get(p.id) || []).find((f) => f.kind === 'guide' && f.path) || null;
    let pages = Math.floor(p.guidePages) || (guide ? Math.floor(guide.pages) : 0) || 0;
    if (!pages && guide) pages = await stGuidePagesOf(stSubjectFolderPath(guide.path)).catch(() => 0);
    const mine = rows.filter((r) => r.paperId === p.id && !r.exam);
    const n = (f) => mine.filter(f).length;
    units.push({
      id: p.id, name: p.name, pages, questions: n((r) => r.kind === 'question'), problems: n((r) => r.kind === 'problem'), source: (files.get(p.id) || []).some((f) => f.kind === 'source' && f.path),
      cards: cards.reduce((a, { provider, groups }) => a + stPaperGroups(p, groups || [], provider.id).reduce((b, g) => b + stProgressCountsOf(g).reduce((x, y) => x + y, 0), 0), 0),
    });
  }
  const banked = [...new Set(rows.map((r) => r.exam).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const filed = (files.get(0) || []).filter((f) => f.kind === 'exam').map((f) => stUnitStem(f.label || f.path.split(/[\\/]/).pop() || '')).filter(Boolean);
  return { units, rows, exams: banked.length ? banked : filed };
}

/** A plan as the phase model takes it, from a form. */
function stFormPlan(form) {
  const days = new Map([...(form.days || new Map())].map(([d, x]) => [d, { ...x, catchUp: false }]));
  for (const d of form.catchUp || []) days.set(d, { hours: null, off: false, paperId: 0, pinned: false, ...(days.get(d) || {}), catchUp: true });
  return { subjectId: Number(form.subjectId) || 0, name: String(form.name || '').trim(), start: stPlanDateOf(form.start), exam: stPlanDateOf(form.exam), studyDays: stNewPlanWeek(form.studyDays), hoursFrom: stHoursFromOf(form.hoursFrom), breaks: [...stNewPlanTimeOff(form.timeOff), ...(form.away || [])], days, pace: stPaceOf(form.pace) };
}

/**
 * The plan a form would make, from what the subject holds: { plan, phases
 * (those with work and dates, `at` their place in the form), tasks, waiting,
 * weeks (as Plan lists them), fit (Map: place in the form -> { need, have }),
 * words }. `running`: { plan, tasks } when the form changes a plan there is;
 * `skips`: what a phase of the same name has behind it already.
 */
function stNewPlanPreview(form, material, today = stPlanToday(), { running = null, skips = new Map() } = {}) {
  const m = stNewPlanOrdered(material, form.paperOrder); const base = stFormPlan(form);
  const phases = (form.phases || []).map((p, at) => ({ ...p, at, rule: stPhaseRuleOf(p.rule) })).filter((p) => p.rule && !stPhaseProblem(base, { ...p, name: p.name || 'Phase' }).words)
    .map((p, i) => ({ ...p, id: Number(p.id) || -1 - i, skips: p.skips || skips.get(stSubjectFold(p.name)) || (running ? (running.plan.phases.find((x) => x.id === Number(p.id) && JSON.stringify((x.rule || {}).do) === JSON.stringify((p.rule || {}).do)) || {}).skips : null) || [] }));
  const plan = { ...base, phases };
  // The tasks of a phase with no work of its own stay as they are: no phase lays them.
  const bare = new Set((form.phases || []).filter((p) => Number(p.id) && !stPhaseRuleOf(p.rule)).map((p) => Number(p.id)));
  const laid = running ? stPhaseRelay({ ...running.plan, ...plan }, running.tasks.map((t) => (bare.has(t.phaseId) ? { ...t, phaseId: 0 } : !t.phaseId || phases.some((p) => p.id === t.phaseId) || stDayTaskDone(t) || t.placedBy === 'user' ? t : { ...t, date: '' })), today, { ...m, begun: running.begun }) : stPhaseLay(plan, phases, m, { gone: new Map(phases.map((p) => [p.id, p.skips])) });
  const drop = new Set(running ? laid.drop : []);
  const shown = [...(running ? running.tasks.filter((t) => t.date && !drop.has(t.id)) : []), ...laid.tasks.map((t, i) => ({ ...t, id: -1 - i, minutesPlanned: t.minutes, status: 'todo', placedBy: 'study' }))];
  const from = plan.start > today ? plan.start : today; const spare = stPlanSpare({ ...plan, studied: running ? running.plan.studied : null }, shown, from);
  const hours = stHoursFigure((Number(spare.hours) || 0) * 60); const by = stSpareMinutes(spare);
  const over = laid.waiting.length ? stPhaseWaitWords(laid.waiting) : '';
  const words = !phases.length && !running ? `${hours} to study.` : over ? `${hours} to study. ${over}` : Math.abs(by) < ST_PLAN_SLACK_MIN ? `${hours} to study, and the work fills them.` : by < 0 ? `${hours} to study, ${stHoursFigure(-by)} over.` : `${hours} to study, ${stHoursFigure(by)} to spare.`;
  return { plan, phases, tasks: laid.tasks, waiting: laid.waiting, weeks: stPlanWeeks({ ...plan, studied: running ? running.plan.studied : null }, shown, today), spare, fit: new Map(phases.map((p, i) => [p.at, laid.fit[i]])), words };
}

/**
 * Make the plan a form describes ({ subjectId, name, start, exam, studyDays,
 * hoursFrom, versions, version, pace, timeOff, catchUp, phases, paperOrder })
 * in the record: what its phases ask for laid on its days (what the tools
 * hold is awaited first, so their problems are counted). Returns its id.
 */
async function stNewPlanMake(form, material = null) {
  let m = material;
  if (!m) { await stProgressReady(5000).catch(() => false); m = await stNewPlanMaterial(Number(form.subjectId) || 0); }
  const v = stNewPlanPreview(form, m, stPlanToday(), { skips: await stCarrySkips(Number(form.subjectId) || 0) });
  const at = new Map(v.phases.map((p, i) => [i, i]));
  return stRecPlanCreate({ ...v.plan, versions: form.versions, version: form.version, catchUp: form.catchUp || [], paperOrder: stNewPlanOrdered(m, form.paperOrder).units.map((u) => u.id) }, v.phases, [...v.tasks, ...v.waiting].map((t) => ({ ...t, phase: at.get(t.phase) })));
}

/** The week a caller hands in: hours by weekday (`studyDays` or `hours`), or the older personal and work hours of each day added up. */
function stNewPlanWeekOf(arg) {
  const a = arg || {};
  if (a.studyDays || a.hours) return stNewPlanWeek(a.studyDays || a.hours);
  const out = {};
  for (const d of ST_PLAN_WEEKDAYS) out[d] = stPlanHours((a.personal || {})[d]) + stPlanHours((a.work || {})[d]);
  return stNewPlanWeek(out);
}

/** Phases to begin from, for a subject with this material, on dates that share the plan by the work: his to change, one by one. */
function stSuggestPhases(plan, material) {
  const books = stPhaseBooks(material.rows); const has = (f) => (material.rows || []).some(f); const list = [];
  const cook = books.find((b) => /cook|recipe/i.test(b)); const rest = books.filter((b) => b !== cook);
  const add = (name, rule) => { const r = stPhaseRuleOf(rule); if (r) list.push({ id: 0, name, start: '', end: '', rule: r }); };
  add('Read', { do: [{ what: 'read' }], how: 'paper' });
  add('Read and practise', { do: [{ what: 'notes' }, ...(has((r) => r.kind === 'question') ? [{ what: 'questions' }] : []), ...(cook ? [{ what: 'problems', from: `book:${cook}` }] : [])], how: 'paper' });
  if (has((r) => r.kind === 'problem' && !r.exam)) { add('Every problem', { do: cook && rest.length ? rest.map((b) => ({ what: 'problems', from: `book:${b}` })) : [{ what: 'problems' }], how: 'mixed' }); add('Hard ones', { do: [{ what: 'problems', from: 'result:poor' }, { what: 'due' }], how: 'mixed' }); }
  if ((material.exams || []).length) add('Practice exams', { do: [{ what: 'exams' }, { what: 'due' }], how: 'mixed' });
  const dates = stPhaseDates(plan, list, material, plan.pace);
  // Too few days to give each its own: all of it in one.
  if (!dates) return [{ id: 0, name: 'Everything', start: plan.start, end: stPlanAddDays(plan.exam, -1), rule: stPhaseRuleOf({ do: [{ what: 'read' }, { what: 'questions' }, { what: 'problems' }, { what: 'exams' }], how: 'paper' }) }];
  return list.map((p, i) => ({ ...p, ...dates[i] }));
}

/** The workbooks the problems of a bank came from, by name. */
const stPhaseBooks = (rows) => [...new Set((rows || []).filter((r) => r.kind === 'problem' && !r.exam && r.book).map((r) => r.book))].sort((a, b) => a.localeCompare(b));

/** What a phase can work on here: [{ id: 'what|from', label }]. */
function stPhaseChoices(rows) {
  // A tag only one paper has says no more than the paper, which a phase is given by its papers.
  const tags = (kind) => { const on = new Map(); for (const r of rows || []) if (r.kind === kind && !r.exam) for (const t of r.tags || []) on.set(t, (on.get(t) || new Set()).add(Number(r.paperId) || 0)); const many = new Set((rows || []).map((r) => Number(r.paperId) || 0).filter(Boolean)).size > 1; return [...on].filter(([, papers]) => !many || papers.size > 1).map(([t]) => t).sort(); }; const books = stPhaseBooks(rows);
  const of = (what, label, kind, more) => [{ id: `${what}|`, label }, ...more, ...ST_BANK_FROM.filter((f) => f.value && f.value !== 'result:due').map((f) => ({ id: `${what}|${f.value}`, label: `${label}: ${f.label.toLowerCase()}` })), ...tags(kind).map((t) => ({ id: `${what}|tag:${t}`, label: `${label}: tag ${t}` }))];
  return ST_PHASE_WORK.flatMap((w) => (w.what === 'problems' ? of('problems', w.label, 'problem', books.length > 1 ? books.map((b) => ({ id: `problems|book:${b}`, label: `Problems: ${b}` })) : []) : w.what === 'questions' ? of('questions', w.label, 'question', []) : [{ id: `${w.what}|`, label: w.label }]));
}

/** What a phase works on, in words: "Guides, problems (cookbook)". */
function stPhaseDoWords(rule) {
  const short = { read: 'guides', notes: 'guides with notes', source: 'source papers', questions: 'questions', problems: 'problems', cards: 'flashcards', quizzes: 'coverage quizzes', exams: 'practice exams', due: 'what is due again' };
  const words = rule ? rule.do.map((d) => `${short[d.what]}${d.from ? ` (${stPhaseFromWords(d.from)})` : ''}`).join(', ') : '';
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

/**
 * New Plan… and Plan Settings…: the form for a subject (its id or name, else
 * the only one, else his pick). 'confirm' is the form's own button, and what
 * is asked of its other buttons comes as [what, which]. Given a whole plan ({
 * subject or subjectId, name, start, exam, studyDays, phases, … }: a script),
 * it is made without the form; with `ask: true` the form opens with it filled
 * in instead (the assistant asks so). Returns the plan's id once it is made.
 */
async function stCmdNewPlan(arg, more) {
  if (arg === 'confirm') return stNewPlanConfirm();
  if (typeof arg === 'string' && ST_FORM_ACTS[arg]) return stNewPlanAskDo(arg, more);
  if (arg && typeof arg === 'object' && arg.start && arg.exam && !arg.ask) {
    const s = arg.subjectId ? null : await stPickSubject(arg.subject, 'A plan for which subject?');
    if (!arg.subjectId && !s) return null;
    const form = { ...arg, subjectId: arg.subjectId || s.id, name: arg.name || (s ? s.name : 'Plan'), studyDays: stNewPlanWeekOf(arg), timeOff: arg.timeOff || [], paperOrder: arg.paperOrder || [], phases: arg.phases || [] };
    const problem = stNewPlanProblem(form);
    if (problem.words) { await _api.window.showInformationMessage(problem.words); return null; }
    const id = await stNewPlanMake(form);
    await stOpenPlan(id);
    return id;
  }
  const s = await stPickSubject(arg && typeof arg === 'object' ? arg.subject : arg, 'A plan for which subject?');
  if (!s) return null;
  await stNewPlanAsk(s, arg && typeof arg === 'object' && arg.ask ? arg : null);
  return true;
}

/** Plan Settings…: the form on a plan there is. */
async function stPlanSettings(arg) {
  const plan = await stRecPlan(await stPlanIdFor(arg));
  const s = plan ? await db.get('SELECT * FROM st_subjects WHERE id = ?', [plan.subjectId]) : null;
  if (!s) return false;
  await stNewPlanAsk(s, null, plan);
  const ask = _stNewPlanAsk; const a = arg && typeof arg === 'object' ? arg : {};
  if (ask && a.addPhase) { stFormPhaseAdd(ask); ask.update(); }
  const at = ask && a.phaseId ? ask.phases.find((p) => p.id === Number(a.phaseId)) : null;
  if (at) { const r = ask.phaseRows.get(at.n); r.name.focus(); if (r.row.scrollIntoView) r.row.scrollIntoView({ block: 'center' }); }
  return true;
}

/** The form's buttons besides its own: each changes the form's answers, then it is drawn again. */
const ST_FORM_ACTS = {
  addOff: (ask) => { stNewPlanOffRow(ask, { start: '', end: '' }, true); },
  offRemove: (ask, n) => stFormRowGone(ask, ask.off, n, 'Time off removed.'),
  addCatch: (ask) => { stFormCatchRow(ask, '', true); },
  catchRemove: (ask, n) => stFormRowGone(ask, ask.catches, n, 'Catch-up day removed.'),
  addHours: (ask) => { const f = stNewPlanFormOf(ask); stFormHoursRow(ask, { from: '', week: (f.hoursFrom[f.hoursFrom.length - 1] || { week: f.studyDays }).week }, true); },
  hoursRemove: (ask, n) => stFormRowGone(ask, ask.hours, n, 'Change of hours removed.'),
  paperMenu: (ask, id) => { const row = ask.paperList.querySelector(`[data-paper-id="${Number(id) || 0}"]`); if (row) _api.ui.showContextMenu(row.querySelector('button') || row, ask.reorder.menuItems(row)); },
  addVersion: (ask) => stFormVersionAdd(ask),
  versionMenu: (ask) => stFormVersionMenu(ask),
  addPhase: (ask) => stFormPhaseAdd(ask),
  suggest: (ask) => stFormSuggest(ask),
  fitDates: (ask) => stFormFitDates(ask),
  phaseWork: (ask, n) => stFormPhaseWork(ask, n),
  phaseMenu: (ask, n) => stFormPhaseMenu(ask, n),
};
async function stNewPlanAskDo(what, more) {
  const ask = _stNewPlanAsk;
  if (!ask || ask.busy) return false;
  await ST_FORM_ACTS[what](ask, more);
  if (_stNewPlanAsk === ask) ask.update();
  return true;
}

/** A row of the form taken away: the keys go to the next one, else to the button that adds one, never to the page. */
function stFormRowGone(ask, list, n, said) {
  const at = list.findIndex((r) => r.n === Number(n));
  if (at < 0) return;
  const [gone] = list.splice(at, 1); const add = gone.add; gone.dispose();
  stNewPlanOffKeys(ask);
  const next = list[Math.min(at, list.length - 1)];
  (next ? next.startField.element : add).focus();
  ask.say(said);
}

/** A range of time off in the dialog: its first and last day (the kit's date fields) and Remove. */
function stNewPlanOffRow(ask, value, focus = false) {
  const ui = _api.ui;
  const n = ++ask.offSeq;
  const row = ui.createBlock(ask.offList, 'div', { className: 'st-ask__off', attrs: { role: 'group', 'aria-label': `Time off ${ask.off.length + 1}` } });
  const startField = ui.createDateField(row, { id: `study.newPlan.off.${n}.start`, label: 'First day off', value: value.start || '', placeholder: 'First day', prefill: ask.fields.start.value || stPlanToday(), onChange: () => ask.update() });
  ui.createBlock(row, 'span', { className: 'st-ask__to', text: 'to', attrs: { 'aria-hidden': 'true' } });
  const endField = ui.createDateField(row, { id: `study.newPlan.off.${n}.end`, label: 'Last day off', value: value.end || '', placeholder: 'Last day', prefill: value.start || ask.fields.start.value || stPlanToday(), onChange: () => ask.update() });
  const rm = ui.createButton(row, { id: `study.newPlan.off.${n}.remove`, label: 'Remove', icon: 'trash-2', kind: 'ghost', size: 'sm', title: 'Take this time off away.', command: 'study.newPlan', args: ['offRemove', n] });
  const entry = { n, row, startField, endField, rm, add: ask.addOff, name: value.name || '', dispose: () => { startField.dispose(); endField.dispose(); row.remove(); } };
  ask.off.push(entry);
  stNewPlanOffKeys(ask);
  if (focus) startField.element.focus();
  return entry;
}

/** Each range's names and the field a refusal marks, after one is added or removed. */
function stNewPlanOffKeys(ask) {
  for (const k of Object.keys(ask.inputs)) if (k.startsWith('timeoff:')) delete ask.inputs[k];
  ask.off.forEach((r, i) => {
    r.row.setAttribute('aria-label', `Time off ${i + 1}`);
    r.rm.setAttribute('aria-label', `Remove time off ${i + 1}`);
    ask.inputs[`timeoff:${i}`] = r.startField.element;
  });
  ask.offNone.hidden = ask.off.length > 0;
}

/** A day kept for catching up. */
function stFormCatchRow(ask, date, focus = false) {
  const ui = _api.ui; const n = ++ask.offSeq;
  const row = ui.createBlock(ask.catchList, 'div', { className: 'st-ask__off', attrs: { role: 'group', 'aria-label': 'Catch-up day' } });
  const startField = ui.createDateField(row, { id: `study.newPlan.catch.${n}`, label: 'Catch-up day', value: date, placeholder: 'Catch-up day', prefill: ask.fields.start.value || stPlanToday(), onChange: () => ask.update() });
  ui.createButton(row, { id: `study.newPlan.catch.${n}.remove`, label: 'Remove', icon: 'trash-2', kind: 'ghost', size: 'sm', title: 'Give this day back to its phase.', command: 'study.newPlan', args: ['catchRemove', n] });
  ask.catches.push({ n, row, startField, add: ask.addCatch, dispose: () => { startField.dispose(); row.remove(); } });
  if (focus) startField.element.focus();
}

/** A week's hours as one line of the table: what `lead` puts first, then its seven number fields. */
function stFormWeek(ask, host, id, week, label, lead) {
  const ui = _api.ui; const days = {}; const set = Object.values(week || {}).some(Number);
  const grid = ui.createBlock(host, 'div', { className: 'st-form__week', attrs: { role: 'group', 'aria-label': label } });
  lead(ui.createBlock(grid, 'div', { className: 'st-form__weeklead' }));
  ST_PLAN_WEEKDAYS.forEach((d, i) => {
    const cell = ui.createBlock(grid, 'div', { className: 'st-ask__dayfield' });
    days[d] = ui.createNumberField(cell, { id: `${id}.${d}`, label: `${ST_PLAN_WEEKDAY_NAMES[i]} hours`, min: 0, max: 24, step: 0.5, ...(set ? { value: week[d] || 0 } : {}), onChange: () => ask.update() });
    days[d].input.addEventListener('input', () => ask.update());
  });
  return { grid, days };
}
/** What a week's fields hold: what is typed counts, taken (Tab, Enter) or not. */
function stFormWeekOf(days) {
  const out = {};
  for (const d of ST_PLAN_WEEKDAYS) { const typed = days[d].input.value.trim(); out[d] = typed === '' ? days[d].value : typed; }
  return out;
}

/** Hours that change from a day on. */
function stFormHoursRow(ask, value, focus = false) {
  const ui = _api.ui; const n = ++ask.offSeq;
  let startField = null;
  const { grid, days } = stFormWeek(ask, ask.hoursList, `study.newPlan.hoursFrom.${n}`, value.week, 'Hours on each day of the week, from a day on', (lead) => {
    startField = ui.createDateField(lead, { id: `study.newPlan.hoursFrom.${n}`, label: 'From this day on', value: value.from || '', placeholder: 'From a day', prefill: ask.fields.start.value || stPlanToday(), onChange: () => ask.update() });
  });
  ui.createIconButton(grid, { id: `study.newPlan.hoursFrom.${n}.remove`, icon: 'trash-2', title: 'Remove These Hours', size: 'sm', command: 'study.newPlan', args: ['hoursRemove', n] });
  ask.hours.push({ n, startField, days, add: ask.addHours, dispose: () => { startField.dispose(); for (const d of Object.values(days)) d.dispose(); grid.remove(); } });
  if (focus) startField.element.focus();
}

/** The subject's papers in the order the plan takes them: each row dragged by its grip, moved with Alt+Up and Alt+Down, or by its menu. */
function stNewPlanPapers(ask, units) {
  const ui = _api.ui;
  ask.paperList.replaceChildren();
  ask.order = units.map((u) => u.id);
  for (const u of units) {
    const row = ui.createBlock(ask.paperList, 'div', { className: 'st-ask__paper', attrs: { role: 'listitem', 'data-paper-id': String(u.id), 'data-name': u.name } });
    // The grip and the name are one thing to drag by.
    const drag = ui.createBlock(row, 'span', { className: 'st-ask__paperdrag' });
    ui.createBlock(drag, 'span', { className: 'st-home__grip', attrs: { 'aria-hidden': 'true' } });
    ui.createBlock(drag, 'span', { className: 'st-ask__papername', text: u.name });
    const more = ui.createIconButton(row, { id: `study.newPlan.paper.${u.id}`, icon: 'ellipsis', title: `More Actions: ${u.name}`, size: 'sm', command: 'study.newPlan', args: ['paperMenu', u.id] });
    more.setAttribute('aria-label', `More Actions: ${u.name}`);
  }
  const rowsOf = () => [...ask.paperList.querySelectorAll('.st-ask__paper')];
  if (ask.reorder) ask.reorder.dispose();
  ask.reorder = ui.makeReorderable(ask.paperList, {
    rows: rowsOf,
    handle: (row) => row.querySelector('.st-ask__paperdrag'),
    nameOf: (row) => row.getAttribute('data-name') || 'Paper',
    onMove: (from, to) => {
      const rows = rowsOf();
      const row = rows[from];
      if (!row) return;
      const at = rows[to];
      if (to > from) at.after(row); else at.before(row);
      ask.order = rowsOf().map((r) => Number(r.getAttribute('data-paper-id')));
      ask.reorder.refresh();
      ask.update();
    },
  });
  ask.paperBox.hidden = units.length < 2;
}

/** Put answers into the form, in place of what it holds: a plan file's, or a version's hours (`only`: 'hours'). */
function stFormFill(ask, f, only = '') {
  const set = Object.values(f.studyDays || {}).some(Number);
  for (const d of ST_PLAN_WEEKDAYS) ask.days[d].value = (f.studyDays || {})[d] || (set ? 0 : null);
  for (const r of ask.hours.splice(0)) r.dispose();
  for (const h of f.hoursFrom || []) stFormHoursRow(ask, h);
  if (only === 'hours') return;
  if (f.name) ask.fields.name.value = f.name;
  for (const k of ['start', 'exam']) if (f[k]) ask.fields[k].value = f[k];
  for (const r of ask.off.splice(0)) r.dispose(); for (const b of stNewPlanTimeOff(f.timeOff)) stNewPlanOffRow(ask, b);
  for (const r of ask.catches.splice(0)) r.dispose(); for (const d of f.catchUp || []) stFormCatchRow(ask, d);
  for (const k of ['page', 'problem', 'question']) ask.pace[k].value = (f.pace || {})[k] || ST_LAY_MIN[k];
  ask.examWas = stPlanDateOf(ask.fields.exam.value);
  ask.versions = stVersionsOf(f.versions); ask.version = ask.versions.some((v) => v.name === f.version) ? f.version : (ask.versions[0] || { name: '' }).name;
  ask.phases = (f.phases || []).map((p) => ({ id: Number(p.id) || 0, name: p.name, start: p.start, end: p.end, rule: p.rule, bare: Number(p.id) > 0 && !p.rule, n: ++ask.offSeq }));
  if ((f.paperOrder || []).length && ask.material) { ask.material = stNewPlanOrdered(ask.material, f.paperOrder); stNewPlanPapers(ask, ask.material.units); }
  stNewPlanOffKeys(ask); stFormPhases(ask); stFormVersions(ask);
}

/** The hours on screen kept under the version they are of. */
function stFormKeepVersion(ask) {
  if (!ask.version) return;
  const f = stFormHoursOf(ask); ask.versions = ask.versions.map((v) => (v.name === ask.version ? { name: v.name, ...f } : v));
}
const stFormHoursOf = (ask) => ({ studyDays: stNewPlanWeek(stFormWeekOf(ask.days)), hoursFrom: stHoursFromOf(ask.hours.map((r) => ({ from: r.startField.value, week: stFormWeekOf(r.days) }))) });

/** Does the work fit, in a word or two: some with no day, some only after its phase's last day, or all of it. */
function stFormFitWords(w, phases) {
  const hours = (list) => stPlanH(Math.max(1, Math.round(list.reduce((a, t) => a + t.minutes, 0) / 60))); const late = w.tasks.filter((t) => phases[t.phase] && t.date > phases[t.phase].end);
  return w.waiting.length ? `${hours(w.waiting)} h over` : late.length ? `${hours(late)} h late` : 'Fits';
}

/** The versions of his hours as cards: each with its hours and whether the work fits them. */
function stFormVersions(ask, totals = null) {
  const box = ask.versionBox; box.hidden = ask.versions.length < 2; ask.versionMenu.hidden = !ask.versions.length;
  const key = JSON.stringify([ask.versions.map((v) => v.name), ask.version, totals]);
  if (ask.versionKey === key) return; ask.versionKey = key;
  const had = ask.versionHost.contains(document.activeElement);
  if (ask.segments) { ask.segments.dispose(); ask.segments = null; } ask.versionHost.replaceChildren();
  if (ask.versions.length < 2) return;
  ask.segments = _api.ui.createSegmented(ask.versionHost, { id: 'study.newPlan.version', ariaLabel: 'Version of your hours', value: ask.version, items: ask.versions.map((v, i) => ({ value: v.name, label: v.name, detail: totals ? totals[i] : ['…'] })),
    onChange: (name) => { stFormKeepVersion(ask); ask.version = name; stFormFill(ask, ask.versions.find((v) => v.name === name), 'hours'); ask.update(); } });
  if (had) { const on = ask.versionHost.querySelector('[aria-checked="true"]'); if (on) on.focus(); }
}
async function stFormVersionAdd(ask) {
  const first = !ask.versions.length;
  const name = String((await _api.window.showInputBox({ title: 'New Version', prompt: first ? 'A name for other hours to weigh beside these' : 'Its name', placeholder: 'Stretch' })) || '').replace(/\s+/g, ' ').trim();
  if (!name || _stNewPlanAsk !== ask) return;
  if (ask.versions.some((v) => v.name.toLowerCase() === name.toLowerCase())) { ask.why.textContent = `There is a version named ${name}.`; return; }
  if (first) { ask.versions = [{ name: 'Standard', ...stFormHoursOf(ask) }]; ask.version = 'Standard'; if (name.toLowerCase() === 'standard') { stFormVersions(ask); return; } }
  stFormKeepVersion(ask);
  // It begins with the hours on screen, to be changed from there.
  ask.versions.push({ name, ...stFormHoursOf(ask) }); ask.version = name;
  stFormVersions(ask); ask.days.Mon.input.focus(); ask.days.Mon.input.select();
}
function stFormVersionMenu(ask) {
  const at = ask.versionMenu.querySelector('button') || ask.versionMenu;
  _api.ui.showContextMenu(at, [
    { label: 'Rename…', icon: 'pencil', onSelect: () => void (async () => { const name = String((await _api.window.showInputBox({ title: 'Rename', prompt: 'Name', value: ask.version })) || '').trim(); if (!name || _stNewPlanAsk !== ask || ask.versions.some((v) => v.name === name)) return; ask.versions = ask.versions.map((v) => (v.name === ask.version ? { ...v, name } : v)); ask.version = name; stFormVersions(ask); ask.update(); })() },
    { label: 'Remove', icon: 'trash-2', danger: true, onSelect: () => { ask.versions = ask.versions.filter((v) => v.name !== ask.version); ask.version = (ask.versions[0] || { name: '' }).name; if (ask.version) stFormFill(ask, ask.versions[0], 'hours'); stFormVersions(ask); ask.update(); } },
  ]);
}

// ── The phases of the form ──────────────────────────────────────────────────

function stFormPhaseAdd(ask) {
  const last = ask.phases[ask.phases.length - 1]; const exam = stPlanDateOf(ask.fields.exam.value);
  const start = last && last.end ? stPlanAddDays(last.end, 1) : stPlanDateOf(ask.fields.start.value) || stPlanToday();
  const end = [stPlanAddDays(start, 13), exam ? stPlanAddDays(exam, -1) : ''].filter(Boolean).sort()[0];
  const p = { id: 0, name: '', start: exam && start >= exam ? '' : start, end: end >= start ? end : '', rule: null, n: ++ask.offSeq };
  ask.phases.push(p); stFormPhases(ask);
  ask.phaseRows.get(p.n).name.focus();
}
function stFormSuggest(ask) {
  const f = stNewPlanFormOf(ask); const problem = stNewPlanProblem(f);
  if (problem.words) { stAskRefuse(ask, problem); return; }
  if (!ask.material) return;
  ask.phases = stSuggestPhases(stFormPlan(f), stNewPlanOrdered(ask.material, f.paperOrder)).map((p) => ({ ...p, n: ++ask.offSeq }));
  stFormPhases(ask); ask.say(`${stLayN(ask.phases.length, 'phase')} suggested.`);
}
/** Dates from the work: every phase gets its part of the time by what it needs, in his order. */
function stFormFitDates(ask) {
  const f = stNewPlanFormOf(ask); const problem = stNewPlanProblem(f);
  if (problem.words) { stAskRefuse(ask, problem); return; }
  const dates = ask.material ? stPhaseDates(stFormPlan(f), ask.phases.map((p) => ({ ...p, rule: stPhaseRuleOf(p.rule) })), stNewPlanOrdered(ask.material, f.paperOrder), f.pace) : null;
  if (!dates) { ask.why.textContent = 'There are fewer study days than phases.'; return; }
  ask.phases = ask.phases.map((p, i) => ({ ...p, ...dates[i] }));
  stFormPhases(ask); ask.say('The phases have new dates.');
}
async function stFormPhaseWork(ask, n) {
  const p = ask.phases.find((x) => x.n === Number(n));
  if (!p) return;
  const rows = (ask.material || { rows: [] }).rows; const have = new Map(((p.rule || {}).do || []).map((d) => [`${d.what}|${d.from || ''}`, d]));
  const items = stPhaseChoices(rows); for (const [id, d] of have) if (!items.some((i) => i.id === id)) items.push({ id, label: `${ST_PHASE_WHAT.get(d.what).label}: ${stPhaseFromWords(d.from)}` });
  const picked = await _api.window.showQuickPick(items.map((i) => ({ ...i, picked: have.has(i.id) })), { placeholder: p.name ? `Work in ${p.name}` : 'What you work on', canPickMany: true, confirmLabel: 'Use These' });
  if (!picked || _stNewPlanAsk !== ask) return;
  const list = (Array.isArray(picked) ? picked : [picked]).map((i) => { const [what, ...from] = i.id.split('|'); return have.get(i.id) || { what, from: from.join('|') }; });
  p.rule = stPhaseRuleOf({ ...(p.rule || { how: p.how || 'paper' }), do: list });
  stFormPhases(ask); const r = ask.phaseRows.get(p.n); if (r) r.work.focus();
}
function stFormPhaseMenu(ask, n) {
  const p = ask.phases.find((x) => x.n === Number(n)); const r = p ? ask.phaseRows.get(p.n) : null;
  if (!r) return;
  const again = () => { stFormPhases(ask); ask.update(); }; const papers = (ask.material || { units: [] }).units; const rule = p.rule;
  _api.ui.showContextMenu(r.more, [
    ...(rule ? rule.do.filter((d) => d.what !== 'due').map((d) => ({ label: `Minutes a ${ST_PHASE_WHAT.get(d.what).each}: ${stPhaseFromWords(d.from) || ST_PHASE_WHAT.get(d.what).label.toLowerCase()}…`, icon: 'clock', onSelect: () => void (async () => {
      const said = await _api.window.showInputBox({ title: 'Minutes', prompt: `Minutes a ${ST_PHASE_WHAT.get(d.what).each} in this phase`, value: String(stPhaseMinutes(d, stNewPlanFormOf(ask).pace)) }); const m = Number(said);
      if (said === undefined || _stNewPlanAsk !== ask || !(m > 0)) return; p.rule = stPhaseRuleOf({ ...rule, do: rule.do.map((x) => (x === d ? { ...x, minutes: m } : x)) }); again(); })() })) : []),
    ...(rule && papers.length > 1 ? [{ label: rule.papers ? `Papers: ${rule.papers.length} of ${papers.length}…` : 'Papers: all…', icon: 'files', onSelect: () => void (async () => {
      const picked = await _api.window.showQuickPick(papers.map((u) => ({ id: String(u.id), label: u.name, picked: !rule.papers || rule.papers.includes(Number(u.id)) })), { placeholder: 'Papers in this phase', canPickMany: true, confirmLabel: 'Use These' });
      if (!picked || _stNewPlanAsk !== ask) return; const ids = (Array.isArray(picked) ? picked : [picked]).map((x) => Number(x.id)); p.rule = stPhaseRuleOf({ ...rule, papers: ids.length === papers.length ? [] : ids }); again(); })() }] : []),
    ...ask.phaseOrder.menuItems(r.row),
    { label: 'Remove', icon: 'trash-2', danger: true, onSelect: () => { const at = ask.phases.indexOf(p); ask.phases.splice(at, 1); again(); const next = ask.phases[Math.min(at, ask.phases.length - 1)]; (next ? ask.phaseRows.get(next.n).name : ask.addPhase).focus(); ask.say(`${p.name || 'The phase'} removed.`); } },
  ]);
}

/** The phases drawn from `ask.phases`: a row each, in his order. */
function stFormPhases(ask) {
  const ui = _api.ui; const block = (parent, className, more = {}) => ui.createBlock(parent, more.tag || 'div', { className, ...(more.text !== undefined ? { text: more.text } : {}), ...(more.attrs ? { attrs: more.attrs } : {}) });
  for (const r of ask.phaseRows.values()) r.dispose(); ask.phaseRows.clear(); ask.phaseList.replaceChildren();
  ask.suggest.hidden = ask.phases.length > 0; ask.fitDates.hidden = ask.phases.length < 2;
  ask.phases.forEach((p, i) => {
    // Its controls go by its number, which holds while he names it; the row says the name.
    const label = () => `Phase ${i + 1}`;
    const row = block(ask.phaseList, 'st-form__phase', { attrs: { role: 'listitem', 'data-phase': String(p.n), 'aria-label': p.name || label() } });
    const top = block(row, 'st-form__phaseline');
    block(top, 'st-home__grip', { tag: 'span', attrs: { 'aria-hidden': 'true' } });
    const name = ui.createInput(top, { id: `study.newPlan.phase.${p.n}.name`, label: `Phase ${i + 1}`, placeholder: `Phase ${i + 1}`, value: p.name });
    const input = name.element.matches('input') ? name.element : name.element.querySelector('input'); input.addEventListener('input', () => { p.name = input.value; row.setAttribute('aria-label', p.name || label()); ask.update(); });
    const first = ui.createDateField(top, { id: `study.newPlan.phase.${p.n}.start`, label: `${label()}: first day`, value: p.start || '', placeholder: 'First day', prefill: p.start || ask.fields.start.value || stPlanToday(), onChange: (v) => { p.start = v; if (p.end && p.end < v) { p.end = v; last.value = v; } ask.update(); } });
    block(top, 'st-ask__to', { tag: 'span', text: 'to', attrs: { 'aria-hidden': 'true' } });
    const last = ui.createDateField(top, { id: `study.newPlan.phase.${p.n}.end`, label: `${label()}: last day`, value: p.end || '', placeholder: 'Last day', prefill: p.end || p.start || stPlanToday(), onChange: (v) => { p.end = v; ask.update(); } });
    const more = ui.createIconButton(top, { id: `study.newPlan.phase.${p.n}.more`, icon: 'ellipsis', title: `More Actions: ${label()}`, size: 'sm', command: 'study.newPlan', args: ['phaseMenu', p.n] });
    const low = block(row, 'st-form__phaseline st-form__phaselow');
    const words = stPhaseDoWords(p.rule);
    const work = ui.createButton(low, { id: `study.newPlan.phase.${p.n}.work`, label: words || 'Choose Work…', icon: 'list-checks', kind: 'secondary', size: 'sm', title: 'What you work on in this phase.', command: 'study.newPlan', args: ['phaseWork', p.n] });
    work.classList.add('st-form__work'); work.setAttribute('aria-label', `Work in ${label()}: ${words || 'none yet'}`);
    const how = ui.createDropdown(low, { id: `study.newPlan.phase.${p.n}.how`, ariaLabel: `${label()}: order`, selected: (p.rule || {}).how || p.how || 'paper', items: ST_PHASE_HOW, onChange: (v) => { p.how = v; if (p.rule) p.rule = { ...p.rule, how: v }; ask.update(); } });
    const fit = block(low, 'st-form__fit', { tag: 'span', attrs: { role: 'status' } });
    ask.phaseRows.set(p.n, { row, name: input, first, last, work, more, fit, dispose: () => { first.dispose(); last.dispose(); how.dispose(); if (name.dispose) name.dispose(); } });
  });
  if (ask.phaseOrder) ask.phaseOrder.dispose();
  ask.phaseOrder = ui.makeReorderable(ask.phaseList, {
    rows: () => [...ask.phaseList.querySelectorAll('.st-form__phase')], handle: (r) => r.querySelector('.st-home__grip'), nameOf: (r) => (ask.phases.find((p) => String(p.n) === r.dataset.phase) || {}).name || 'Phase',
    // The phase goes to the place, and the place keeps its days: the dates stay in order.
    onMove: (from, to) => { const spans = ask.phases.map((p) => ({ start: p.start, end: p.end })); const [moved] = ask.phases.splice(from, 1); ask.phases.splice(to, 0, moved); ask.phases.forEach((p, k) => Object.assign(p, spans[k])); stFormPhases(ask); ask.phaseOrder.refresh(); ask.update(); },
  });
}

// ── The form ────────────────────────────────────────────────────────────────

/**
 * Another exam date in the form: the phase that runs up to the exam, and time
 * off that ends on its eve, move with it; a phase that would run past a nearer
 * exam ends the day before it. All of it stays his to change.
 */
function stFormExamMoved(ask) {
  const was = ask.examWas; const exam = stPlanDateOf(ask.fields.exam.value); ask.examWas = exam || was;
  if (!was || !exam || was === exam) return;
  const by = stPlanDaysBetween(was, exam); const eve = stPlanAddDays(exam, -1);
  ask.phases = stPhaseTails(ask.phases.map((p) => ({ ...p, rule: stPhaseRuleOf(p.rule) || p.rule })), was).map((p) => {
    const to = p.rule && p.rule.tail ? stPlanAddDays(exam, -p.rule.tail) : p.end; const end = to > eve ? eve : to;
    return p.start && p.end && end !== p.end && end >= p.start ? { ...p, end } : p;
  });
  for (const r of ask.off) if (r.endField.value === stPlanAddDays(was, -1) && r.startField.value) { const start = stPlanAddDays(r.startField.value, by); r.endField.value = eve; r.startField.value = start; }
  stFormPhases(ask);
}

/** A form closed with answers in it that went nowhere is offered back as it was: one Escape must not cost an hour of planning. */
function stFormOfferBack(ask, subject) {
  if (ask.done || !ask.opened) return;
  const form = stNewPlanFormOf(ask);
  if (JSON.stringify(form) === ask.opened) return;
  _api.ui.showUndoToast({ message: ask.plan ? 'Plan Settings closed, nothing saved.' : 'New Plan closed, no plan made.', undo: async () => { await stNewPlanAsk(subject, form, ask.plan); } });
}

/** The form for a subject: a new plan (`filled`: what it opens holding, each his to change), or `plan`, one there is. */
async function stNewPlanAsk(subject, filled = null, plan = null) {
  stPlanAskClose(); stNewPlanAskClose();
  // What the plan he has now says already is not asked again.
  const before = plan ? null : await stRecPlanBefore(subject.id).catch(() => null);
  const had = plan ? { ...plan, timeOff: plan.breaks.filter((b) => b.source !== 'calendar'), catchUp: [...plan.days].filter(([, d]) => d.catchUp).map(([d]) => d).sort(), ...(filled || {}) } : { ...(before || {}), ...(filled || {}) };
  const ui = _api.ui; const today = stPlanToday();
  const ask = { subjectId: subject.id, plan, dialog: null, fields: {}, inputs: {}, days: {}, off: [], hours: [], catches: [], pace: {}, offSeq: 0, order: [], reorder: null, phases: [], phaseRows: new Map(), phaseOrder: null, versions: [], version: '', segments: null, material: null, why: null, busy: false, update: () => {}, say: () => {}, own: [] };
  ask.dialog = ui.showDialog({
    id: 'study.newPlan', title: plan ? 'Plan Settings' : `New Plan for ${subject.name}`, form: true, wide: true,
    primary: { label: plan ? 'Save' : 'Create', icon: plan ? 'check' : 'plus', command: 'study.newPlan', args: ['confirm'] },
    onClose: () => { if (_stNewPlanAsk === ask) _stNewPlanAsk = null; stFormOfferBack(ask, subject); for (const d of [ask.reorder, ask.phaseOrder, ask.segments, ...ask.off, ...ask.hours, ...ask.catches, ...ask.phaseRows.values(), ...ask.own]) if (d) d.dispose(); clearTimeout(ask.timer); },
  });
  _stNewPlanAsk = ask; ask.ready = new Promise((done) => { ask.isReady = done; });
  const body = ask.dialog.body;
  const block = (parent, className, more = {}) => ui.createBlock(parent, more.tag || 'div', { className, ...(more.text !== undefined ? { text: more.text } : {}), ...(more.attrs ? { attrs: more.attrs } : {}) });
  const said = block(body, 'st-sr', { attrs: { role: 'status', 'aria-live': 'polite' } });
  ask.say = (w) => { said.textContent = ''; setTimeout(() => { said.textContent = w; }, 30); };
  const form = block(body, 'st-ask__form st-form');
  const row = (label, top = false) => { const r = block(form, `st-camp__row${top ? ' st-camp__row--top' : ''}`); block(r, 'st-ask__label', { tag: 'span', text: label, attrs: { 'aria-hidden': 'true' } }); return block(r, `st-camp__cell${top ? ' st-camp__cell--list' : ''}`); };
  const add = (host, id, label, title, icon = 'plus') => ui.createButton(host, { id: `study.newPlan.${id}`, label, icon, kind: 'ghost', size: 'sm', title, command: 'study.newPlan', args: [id] });
  const fileCell = row('Plan file'); fileCell.parentElement.hidden = true;
  const name = ui.createInput(row('Name'), { id: 'study.newPlan.name', label: 'Name', placeholder: 'Spring sitting', value: String(had.name || '').trim() || subject.name });
  ask.fields.name = name; ask.inputs.name = name.element.matches('input') ? name.element : name.element.querySelector('input');
  ask.inputs.name.addEventListener('input', () => ask.update());
  const dates = row('Dates');
  for (const [key, label, value, placeholder, prefill] of [['start', 'First day', stPlanDateOf(had.start) || today, 'First day', today], ['exam', 'Exam date', stPlanDateOf(had.exam), 'Exam date', stPlanAddDays(today, 120)]]) {
    if (key === 'exam') block(dates, 'st-ask__to', { tag: 'span', text: 'to', attrs: { 'aria-hidden': 'true' } });
    ask.fields[key] = ui.createDateField(dates, { id: `study.newPlan.${key}`, label, value, placeholder, prefill, onChange: () => { if (key === 'exam') stFormExamMoved(ask); ask.update(); } });
    ask.inputs[key] = ask.fields[key].element;
  }
  const phases = row('Phases', true); ask.phaseList = block(phases, 'st-form__phases', { attrs: { role: 'list', 'aria-label': 'Phases, in order' } });
  const foot = block(phases, 'st-form__foot'); ask.addPhase = add(foot, 'addPhase', 'Phase', 'A phase of your own: its days and its work.'); ask.suggest = add(foot, 'suggest', 'Suggest', 'Phases to begin from, every one yours to change.', 'sparkles'); ask.fitDates = add(foot, 'fitDates', 'Fit Dates', 'Give each phase its share of the time by the work in it.', 'scale');
  ask.inputs.phases = ask.addPhase;
  ask.versionBox = block(form, 'st-camp__row'); block(ask.versionBox, 'st-ask__label', { tag: 'span', text: 'Version', attrs: { 'aria-hidden': 'true' } });
  const versionCell = block(ask.versionBox, 'st-camp__cell'); ask.versionHost = block(versionCell, 'st-form__versions'); ask.versionMenu = block(versionCell, '');
  ui.createIconButton(ask.versionMenu, { id: 'study.newPlan.versionMenu', icon: 'ellipsis', title: 'More Actions: this version', size: 'sm', command: 'study.newPlan', args: ['versionMenu'] });
  const hours = row('Hours', true);
  const weeks = block(hours, 'st-form__weeks'); const names = block(weeks, 'st-form__week st-form__week--names', { attrs: { 'aria-hidden': 'true' } });
  for (const d of ['', ...ST_PLAN_WEEKDAYS]) block(names, d ? 'st-ask__label' : 'st-form__weeklead', { tag: 'span', text: d });
  ask.days = stFormWeek(ask, weeks, 'study.newPlan.hours', stNewPlanWeekOf(had), 'Hours on each day of the week', (lead) => block(lead, 'st-ask__to', { tag: 'span', text: 'Each week', attrs: { 'aria-hidden': 'true' } })).days; ask.inputs.week = ask.days.Mon.input;
  ask.hoursList = block(weeks, 'st-form__weeklist'); const hoursFoot = block(hours, 'st-form__foot');
  ask.addHours = add(hoursFoot, 'addHours', 'New Hours', 'Other hours from a day on.', 'calendar-clock'); ask.addVersion = add(hoursFoot, 'addVersion', 'Version…', 'Other hours to weigh beside these: a floor, a stretch.', 'copy-plus');
  const off = row('Days off', true); ask.offList = block(off, 'st-ask__offs'); ask.offNone = block(off, 'st-ask__none'); ask.addOff = add(off, 'addOff', 'Time Off', 'A first and a last day with no study.');
  const catchUp = row('Catch-up', true); ask.catchList = block(catchUp, 'st-ask__offs st-form__catches'); ask.addCatch = add(catchUp, 'addCatch', 'Day', 'A study day left empty until something missed needs it.');
  if (plan) {
    const choices = stCalendarChoices();
    if (choices) { ask.timeoff = plan.timeoffSource; ask.own.push(ui.createDropdown(row('Calendar'), { id: 'study.newPlan.timeoff', ariaLabel: 'Time off from calendar', selected: choices.some((c) => c.id === plan.timeoffSource) ? plan.timeoffSource : '', items: [{ value: '', label: 'None' }, ...choices.map((c) => ({ value: c.id, label: c.name }))], onChange: (v) => { ask.timeoff = v; ask.update(); } })); }
  }
  const pace = row('Minutes'); const paceOf = { page: 'a page', problem: 'a problem', question: 'a question' };
  for (const k of ['page', 'problem', 'question']) {
    const box = block(pace, 'st-form__pace'); ask.pace[k] = ui.createNumberField(box, { id: `study.newPlan.pace.${k}`, label: `Minutes ${paceOf[k]}`, min: 1, max: 240, step: 1, value: (had.pace || {})[k] || ST_LAY_MIN[k], onChange: () => ask.update() });
    ask.pace[k].input.addEventListener('input', () => ask.update()); block(box, 'st-ask__to', { tag: 'span', text: paceOf[k], attrs: { 'aria-hidden': 'true' } });
  }
  ask.paperBox = row('Papers', true); ask.paperList = block(ask.paperBox, 'st-ask__papers', { attrs: { role: 'list', 'aria-label': 'Papers, in the order the plan takes them' } }); ask.paperBox = ask.paperBox.parentElement; ask.paperBox.hidden = true;
  ask.why = block(body, 'st-ask__why', { attrs: { role: 'alert' } });
  const preview = block(body, 'st-ask__preview', { attrs: { role: 'region', 'aria-label': 'The plan as it would be' } });
  const previewWords = block(preview, 'st-ask__previewwords', { attrs: { role: 'status' } }); const previewWeeks = block(preview, 'st-ask__previewweeks');
  stFormFill(ask, { ...had, name: '', start: '', exam: '', studyDays: stNewPlanWeekOf(had) });
  const paint = () => {
    if (_stNewPlanAsk !== ask) return;
    const f = stNewPlanFormOf(ask); const problem = stNewPlanProblem(f);
    previewWeeks.replaceChildren(); for (const r of ask.phaseRows.values()) r.fit.textContent = '';
    if (problem.words) { previewWords.textContent = problem.field === 'week' && /No day from/.test(problem.words) ? problem.words : ''; return; }
    if (!ask.material) { previewWords.textContent = 'Reading what the subject holds…'; return; }
    const o = { running: ask.running, skips: ask.skips }; const v = stNewPlanPreview(f, ask.material, today, o);
    previewWords.textContent = v.words;
    ask.phases.forEach((p, i) => {
      const r = ask.phaseRows.get(p.n); const x = v.fit.get(i); if (!r || !x || (p.end && p.end < today)) return; // a phase gone by has no hours to weigh
      const h = (m) => stPlanH(Math.round(m / 60)); r.fit.textContent = x.need ? `${h(x.need)} of ${h(x.have)} h` : `${h(x.have)} h`;
      r.fit.classList.toggle('st-form__fit--over', x.need > x.have * ST_PHASE_PACE); r.fit.setAttribute('aria-label', x.need ? `Its work needs ${h(x.need)} hours of the ${h(x.have)} its days have` : `Its days have ${h(x.have)} hours`);
    });
    if (v.phases.length) stPlanWeekRows(previewWeeks, { ui, block }, v.weeks, { fill: true });
    if (ask.versions.length > 1) stFormVersions(ask, f.versions.map((x) => { const w = x.name === f.version ? v : stNewPlanPreview({ ...f, studyDays: x.studyDays, hoursFrom: x.hoursFrom }, ask.material, today, o); return [`${stPlanH(Math.round(Number(w.spare.hours) || 0))} h`, stFormFitWords(w, f.phases)]; }));
  };
  // What was refused stays said until the form is another.
  ask.update = () => { if (!ask.refused || JSON.stringify(stNewPlanFormOf(ask)) !== ask.refused) { ask.why.textContent = ''; ask.refused = ''; } clearTimeout(ask.timer); ask.timer = setTimeout(paint, 150); };
  stAskEnter(ask, 'study.newPlan');
  if (!(had.from === 'chat' && stAskKeysOnCancel(ask.dialog, 'study.newPlan'))) { ask.inputs.name.focus(); ask.inputs.name.select(); }
  paint();
  const files = await stPlanFilesOf(subject).catch(() => []);
  if (_stNewPlanAsk !== ask) return;
  if (files.length) {
    ask.filePick = ui.createDropdown(fileCell, { id: 'study.newPlan.file', ariaLabel: 'Plan file', selected: '', items: [{ value: '', label: 'None' }, ...files.map((f) => ({ value: f.rel, label: f.name }))], onChange: (v) => { if (v) void stFormLoadFile(ask, v); } });
    ask.own.push(ask.filePick); fileCell.parentElement.hidden = false;
  }
  // What the tools hold is counted before a task is laid: their reports are awaited (a few seconds at most).
  await stProgressReady(5000).catch(() => false);
  if (_stNewPlanAsk !== ask) return;
  ask.before = before; ask.skips = plan ? new Map() : await stCarrySkips(subject.id);
  const material = await stNewPlanMaterial(subject.id, had.paperOrder).catch(() => ({ units: [], rows: [], exams: [] }));
  if (plan) { const tasks = await stRecAllTasks(plan.id); ask.running = { plan: { ...plan, studied: await stRecStudied(plan) }, tasks, begun: await stBegunTasks() }; }
  if (_stNewPlanAsk !== ask) return;
  ask.material = stNewPlanOrdered(material, ask.wantOrder || had.paperOrder); ask.isReady();
  stNewPlanPapers(ask, ask.material.units);
  paint(); ask.opened = filled ? 'given' : JSON.stringify(stNewPlanFormOf(ask));
  // The one plan file there is, for a plan begun from nothing, is what he put there to use.
  if (!plan && !before && !filled && files.length === 1) { ask.filePick.value = files[0].rel; await stFormLoadFile(ask, files[0].rel); }
}

/** The plan files in a subject's folder, and beside it: [{ name, rel }]. */
async function stPlanFilesOf(subject) {
  const folder = String(subject.folder || ''); const above = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '';
  const all = await stWorkspaceFilesUnder([folder || '', above], 4, 3000, (name) => stIsPlanFile(name)); const seen = new Set();
  return all.filter((f) => stIsPlanFile(f.name) && !seen.has(f.rel) && seen.add(f.rel)).map((f) => ({ name: f.name.slice(0, -ST_PLAN_FILE.length), rel: f.rel }));
}
/** A plan file put into the form. */
async function stFormLoadFile(ask, rel) {
  // Its papers are the subject's by name: those are read first.
  await ask.ready;
  if (_stNewPlanAsk !== ask) return;
  let read; try { read = stPlanFileRead(await stReadWorkspaceFile(stSubjectFolderPath(rel)), (ask.material || { units: [] }).units); } catch (err) { read = { form: null, problem: stSentence(stErrText(err)), notes: [] }; }
  if (_stNewPlanAsk !== ask) return;
  if (!read.form) { ask.why.textContent = read.problem; return; }
  stFormFill(ask, ask.plan ? { ...read.form, phases: stPhasesKnown(read.form.phases, ask.plan.phases) } : read.form); ask.update();
  ask.why.textContent = read.notes.join(' '); ask.say('The plan file is in the form.');
}
/** Save Plan File…: the plan written beside the exam's files, to load here again or for another sitting. */
async function stPlanFileSave(arg) {
  const plan = await stRecPlan(await stPlanIdFor(arg)); const s = plan ? await db.get('SELECT * FROM st_subjects WHERE id = ?', [plan.subjectId]) : null; const fs = _api.workspace && _api.workspace.fs;
  if (!s || !fs || typeof fs.writeFile !== 'function') return false;
  const name = String((await _api.window.showInputBox({ title: 'Save Plan File', prompt: 'Name', value: plan.name })) || '').replace(/[\\/:*?"<>|]/g, ' ').trim();
  if (!name) return false;
  const rel = `${s.folder ? `${s.folder}/` : ''}${name}${ST_PLAN_FILE}`;
  if ((await stPlanFilesOf(s)).some((f) => f.rel === rel) && !(await _api.window.showWarningMessage(`${name}${ST_PLAN_FILE} is there already.`, { title: 'Replace' }))) return false;
  await fs.writeFile(stUriOf(stSubjectFolderPath(rel)), stPlanFileWrite(plan, await stRecPapers(plan.subjectId)));
  void _api.window.showInformationMessage(`Saved as ${rel}.`);
  return true;
}

/** The subject's material with its papers in the order he chose (any he did not place keep theirs, after). */
function stNewPlanOrdered(material, order) {
  const units = (material && material.units) || [];
  const at = (id) => { const i = (order || []).map(Number).indexOf(Number(id)); return i < 0 ? Infinity : i; };
  return { ...material, units: units.map((u, i) => ({ u, i })).sort((a, b) => (at(a.u.id) - at(b.u.id)) || (a.i - b.i)).map((x) => x.u) };
}

/** What the form holds now. */
function stNewPlanFormOf(ask) {
  const hours = stFormHoursOf(ask); const pace = {}; for (const k of ['page', 'problem', 'question']) { const typed = ask.pace[k].input.value.trim(); pace[k] = Number(typed === '' ? ask.pace[k].value : typed); }
  return {
    subjectId: ask.subjectId, name: ask.fields.name.value, exam: ask.fields.exam.value, start: ask.fields.start.value, ...hours,
    versions: ask.versions.map((v) => (v.name === ask.version ? { name: v.name, ...hours } : v)), version: ask.version, pace,
    timeOff: ask.off.map((r) => ({ name: r.name || 'Time off', start: r.startField.value, end: r.endField.value })), catchUp: ask.catches.map((r) => r.startField.value).filter((d) => stPlanDateOf(d)),
    phases: ask.phases.map((p, i) => ({ id: p.id, name: p.name.trim() || `Phase ${i + 1}`, start: p.start, end: p.end, rule: p.rule, ...(p.bare ? { bare: true } : {}) })), paperOrder: ask.order.slice(),
    // The days off his calendar gives the plan stand while that calendar is the one read.
    away: ask.plan ? (ask.timeoff === undefined || ask.timeoff === ask.plan.timeoffSource ? ask.plan.breaks.filter((b) => b.source === 'calendar') : []) : (ask.before || {}).away || [],
    ...(ask.timeoff !== undefined ? { timeoffSource: ask.timeoff } : {}), ...(ask.before ? { days: ask.before.days } : ask.plan ? { days: ask.plan.days } : {}),
  };
}

/** A problem of the form said where it is. */
function stFormRefuse(ask, p) {
  const r = p.at >= 0 && ask.phases[p.at] ? ask.phaseRows.get(ask.phases[p.at].n) : null;
  ask.why.textContent = p.words; const at = r ? { name: r.name, start: r.first.element, end: r.last.element, work: r.work }[p.field] : ask.inputs[p.field];
  if (at) at.focus();
}

async function stNewPlanConfirm() {
  const ask = _stNewPlanAsk;
  if (!ask || ask.busy) return null;
  const form = stNewPlanFormOf(ask); const problem = stNewPlanProblem(form);
  ask.refused = JSON.stringify(form);
  if (problem.words) { stAskRefuse(ask, problem); return null; }
  if (!form.phases.length) { stFormRefuse(ask, { words: 'Add a phase, load a plan file, or have Study suggest some.', field: 'phases', at: -1 }); return null; }
  const base = stFormPlan(form);
  for (const [i, d] of form.phases.entries()) { const p = stPhaseProblem(base, d); if (p.words) { stFormRefuse(ask, { ...p, at: i }); return null; } }
  ask.busy = true;
  try {
    ask.done = true;
    if (ask.plan) {
      const r = await stRecPlanEdit(ask.plan.id, form);
      if (r.problem) { ask.busy = false; ask.done = false; stFormRefuse(ask, r.problem); return null; }
      const planId = ask.plan.id; stNewPlanAskClose();
      const words = ['The plan is laid again.', stPhaseWaitWords(r.waiting)].filter(Boolean).join(' '); stSay(words);
      _api.ui.showUndoToast({ message: words, undo: async () => { await stPlanUndo({ planId }); } });
      return planId;
    }
    const id = await stNewPlanMake(form, ask.material);
    const carried = ask.before ? await stRecPlanCarry(ask.before.id, id) : null;
    stNewPlanAskClose();
    await stOpenPlan(id);
    if (ask.before) _api.ui.showUndoToast({ message: 'The new plan takes the place of the one before.', undo: async () => { if (await stRecPlanTakeBack(id, carried)) await stOpenPlan(ask.before.id); } });
    return id;
  } catch (err) {
    ask.busy = false; ask.done = false;
    if (!stIsStopped(err) && _stNewPlanAsk === ask) ask.why.textContent = stSentence(stErrText(err));
    return null;
  }
}
