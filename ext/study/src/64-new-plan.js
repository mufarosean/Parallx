// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 64: NEW PLAN — a plan made in Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// New Plan… asks, in one dialog, what only he knows: the plan's name, the
// exam's date and the day he starts (the kit's date fields), the hours he
// has on each day of the week, his time off as ranges, and the order he
// takes the papers in. Under the form, the plan as it would be made: its
// weeks under their phases as Plan lists them, its spare hours, and the
// kinds of work a short plan has no days for. Study does the rest from what the subject holds: its phases (the papers
// learned, then everything mixed, the hard ones, coverage quizzes, the
// practice exams; 19-lay-model.js), one after another from the start to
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
 * What a subject holds to plan, from the record: { units: [{ id, name,
 * pages, questions, problems, hard, cards }] (its papers in their order: a
 * guide's pages as the paper has them, else as its guide file says, else
 * counted from the PDF; its questions and problems from the bank; its cards
 * from the tool that holds them), loose (problems of no paper), exams (the
 * practice exams' names: the bank's, else its files') }.
 */
async function stNewPlanMaterial(subjectId, order = [], { left = false } = {}) {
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
      id: p.id, name: p.name, pages, questions: n((r) => r.kind === 'question'), problems: n((r) => r.kind === 'problem'), hard: n((r) => r.kind === 'problem' && r.state === 'poor'),
      cards: cards.reduce((a, { provider, groups }) => a + stPaperGroups(p, groups || [], provider.id).reduce((b, g) => b + stProgressCountsOf(g).reduce((x, y) => x + y, 0), 0), 0),
    });
  }
  // For a plan that takes a running one's place: what he has ticked of its papers is learned (stLayLearnUnits).
  if (left) { const done = await stLearnedTasks(subjectId); for (const u of units) { const mine = done.filter((t) => t.paperId === u.id); if (mine.length) u.left = stLayLeft(u, mine); } }
  // An exam he has sat in a plan still running, or put on a day himself, is not laid again.
  const sat = new Set(left ? (await db.all("SELECT t.title FROM st_tasks t JOIN st_plans p ON p.id = t.plan_id WHERE p.subject_id = ? AND p.exam_date >= ? AND t.kind = 'exam' AND (t.done_at > 0 OR t.placed_by = 'user')", [Number(subjectId) || 0, stPlanToday()])).map((t) => stSubjectFold(String(t.title).replace(/^Practice exam:\s*/i, ''))) : []);
  const banked = [...new Set(rows.map((r) => r.exam).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const filed = (files.get(0) || []).filter((f) => f.kind === 'exam').map((f) => stUnitStem(f.label || f.path.split(/[\\/]/).pop() || '')).filter(Boolean);
  return { units, loose: rows.filter((r) => r.kind === 'problem' && !r.paperId && !r.exam).length, exams: (banked.length ? banked : filed).filter((n) => !sat.has(stSubjectFold(n))) };
}

/**
 * Make the plan a form describes ({ subjectId, name, start, exam, studyDays,
 * timeOff, paperOrder }) in the record: its phases and tasks worked out from
 * the subject (what the tools hold is awaited first, so their problems are
 * counted), its time off as breaks of his. Returns its id.
 */
async function stNewPlanMake(form, material = null) {
  let m = material;
  if (!m) { await stProgressReady(5000).catch(() => false); m = await stNewPlanMaterial(Number(form.subjectId) || 0, [], { left: true }); }
  const v = stNewPlanPreview(form, m);
  const plan = { subjectId: v.plan.subjectId, name: v.plan.name, start: v.plan.start, exam: v.plan.exam, studyDays: v.plan.studyDays, breaks: v.plan.breaks, days: new Map() };
  return stRecPlanCreate({ ...plan, paperOrder: stNewPlanOrdered(m, form.paperOrder).units.map((u) => u.id) }, v.phases, v.tasks);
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
 * else his pick). 'confirm' is the dialog's own Create; 'addOff', ['offRemove',
 * i] and ['paperMenu', paperId] are its other buttons. Given the answers ({
 * subject or subjectId, name, start, exam, studyDays, timeOff, paperOrder }:
 * a script), the plan is made without the dialog; with `ask: true` the
 * dialog opens with them filled in instead, for him to check and Create (the
 * assistant asks so). Returns the plan's id once it is made.
 */
async function stCmdNewPlan(arg, more) {
  if (arg === 'confirm') return stNewPlanConfirm();
  if (arg === 'addOff' || arg === 'offRemove' || arg === 'paperMenu') return stNewPlanAskDo(arg, more);
  if (arg && typeof arg === 'object' && arg.start && arg.exam && !arg.ask) {
    const s = arg.subjectId ? null : await stPickSubject(arg.subject, 'A plan for which subject?');
    if (!arg.subjectId && !s) return null;
    const form = { subjectId: arg.subjectId || s.id, name: arg.name || (s ? s.name : 'Plan'), start: arg.start, exam: arg.exam, studyDays: stNewPlanWeekOf(arg), timeOff: arg.timeOff || [], paperOrder: arg.paperOrder || [] };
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

/** The dialog's own buttons besides Create: a range of time off added or taken away, a paper's place in the order. */
function stNewPlanAskDo(what, more) {
  // New Subject's form has the same rows of time off.
  const ask = _stNewPlanAsk || _stSetup;
  if (!ask) return false;
  if (what === 'addOff') { stNewPlanOffRow(ask, { start: '', end: '' }, true); ask.update(); return true; }
  if (what === 'offRemove') {
    const at = ask.off.findIndex((r) => r.n === Number(more));
    if (at < 0) return false;
    const [gone] = ask.off.splice(at, 1);
    gone.dispose();
    stNewPlanOffKeys(ask);
    ask.update();
    // The keys go to the next range, else to Add Time Off: never to the page.
    const next = ask.off[Math.min(at, ask.off.length - 1)];
    (next ? next.startField.element : ask.addOff).focus();
    ask.say('Time off removed.');
    return true;
  }
  const row = ask.paperList.querySelector(`[data-paper-id="${Number(more) || 0}"]`);
  if (!row) return false;
  _api.ui.showContextMenu(row.querySelector('button') || row, ask.reorder.menuItems(row));
  return true;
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
  const entry = { n, row, startField, endField, rm, dispose: () => { startField.dispose(); endField.dispose(); row.remove(); } };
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

/** What of a subject's papers a new plan does not lay: what is ticked in its plans still running, and what he put on a day himself, which comes along (stRecPlanCarry). */
async function stLearnedTasks(subjectId, today = stPlanToday()) {
  const rows = await db.all("SELECT t.* FROM st_tasks t JOIN st_plans p ON p.id = t.plan_id WHERE p.subject_id = ? AND p.exam_date >= ? AND (t.done_at > 0 OR t.placed_by = 'user') AND t.kind IN ('read', 'questions', 'problems', 'cards')", [Number(subjectId) || 0, today]);
  return rows.map(stRecTaskOf);
}

/** The New Plan dialog for a subject; `filled` ({ name, exam, start, studyDays, timeOff }) is what it opens holding, each his to change. */
async function stNewPlanAsk(subject, filled = null) {
  // What the plan he has now says already is not asked again.
  const before = await stRecPlanBefore(subject.id).catch(() => null);
  const had = { ...(before || {}), ...(filled || {}) };
  const hadWeek = before || filled ? stNewPlanWeekOf(had) : {};
  const ui = _api.ui;
  const today = stPlanToday();
  const ask = { subjectId: subject.id, dialog: null, fields: {}, inputs: {}, days: {}, off: [], offSeq: 0, order: [], reorder: null, material: null, why: null, busy: false, update: () => {}, say: () => {} };
  ask.dialog = ui.showDialog({
    id: 'study.newPlan', title: `New Plan for ${subject.name}`, form: true, wide: true,
    primary: { label: 'Create', icon: 'plus', command: 'study.newPlan', args: ['confirm'] },
    onClose: () => { if (_stNewPlanAsk === ask) _stNewPlanAsk = null; if (ask.reorder) ask.reorder.dispose(); for (const r of ask.off) r.dispose(); clearTimeout(ask.timer); },
  });
  _stNewPlanAsk = ask;
  const body = ask.dialog.body;
  const block = (parent, className, more = {}) => ui.createBlock(parent, more.tag || 'div', { className, ...(more.text !== undefined ? { text: more.text } : {}), ...(more.attrs ? { attrs: more.attrs } : {}) });
  const said = block(body, 'st-sr', { attrs: { role: 'status', 'aria-live': 'polite' } });
  ask.say = (w) => { said.textContent = ''; setTimeout(() => { said.textContent = w; }, 30); };
  const form = block(body, 'st-ask__form');
  const name = stAskField(form, { id: 'study.newPlan.name', label: 'Name', placeholder: 'Spring sitting', value: String(had.name || '').trim() || subject.name });
  ask.fields.name = name.field;
  ask.inputs.name = name.input;
  name.input.addEventListener('input', () => ask.update());
  // The week first: its fields are the ones named for the days of the week.
  const week = block(form, 'st-ask__week', { attrs: { role: 'group', 'aria-label': 'Hours on each day of the week' } });
  block(week, 'st-ask__label st-ask__weekh', { text: 'Hours on each day of the week' });
  const grid = block(week, 'st-ask__days');
  ST_PLAN_WEEKDAYS.forEach((d, i) => {
    const cell = block(grid, 'st-ask__dayfield');
    block(cell, 'st-ask__label', { tag: 'span', text: d, attrs: { 'aria-hidden': 'true' } });
    ask.days[d] = ui.createNumberField(cell, { id: `study.newPlan.hours.${d}`, label: `${ST_PLAN_WEEKDAY_NAMES[i]} hours`, min: 0, max: 24, step: 0.5, ...(hadWeek[d] ? { value: hadWeek[d] } : {}), onChange: () => ask.update() });
    ask.days[d].input.addEventListener('input', () => ask.update());
  });
  ask.inputs.week = ask.days.Mon.input;
  const dates = block(form, 'st-ask__dates');
  for (const [key, label, value, placeholder, prefill] of [['exam', 'Exam date', stPlanDateOf(had.exam), 'Choose the exam date', stPlanAddDays(today, 120)], ['start', 'Start date', stPlanDateOf(had.start) || today, 'Choose the day you start', today]]) {
    const box = block(dates, 'st-ask__field');
    block(box, 'st-ask__label', { tag: 'span', text: label, attrs: { 'aria-hidden': 'true' } });
    ask.fields[key] = ui.createDateField(box, { id: `study.newPlan.${key}`, label, value, placeholder, prefill, onChange: () => ask.update() });
    ask.inputs[key] = ask.fields[key].element;
  }
  const off = block(form, 'st-ask__offbox', { attrs: { role: 'group', 'aria-label': 'Time off' } });
  block(off, 'st-ask__label', { text: 'Time off' });
  ask.offList = block(off, 'st-ask__offs');
  ask.offNone = block(off, 'st-ask__none', { text: 'None.' });
  ask.addOff = ui.createButton(off, { id: 'study.newPlan.addOff', label: 'Add Time Off', icon: 'plus', kind: 'ghost', size: 'sm', title: 'A first and a last day with no study.', command: 'study.newPlan', args: ['addOff'] });
  for (const b of stNewPlanTimeOff(had.timeOff)) stNewPlanOffRow(ask, b);
  ask.paperBox = block(form, 'st-ask__paperbox', { attrs: { role: 'group', 'aria-label': 'Order of the papers' } });
  block(ask.paperBox, 'st-ask__label', { text: 'Order of the papers' });
  ask.paperList = block(ask.paperBox, 'st-ask__papers', { attrs: { role: 'list', 'aria-label': 'Papers, in the order the plan takes them' } });
  ask.paperBox.hidden = true;
  ask.why = block(body, 'st-ask__why', { attrs: { role: 'alert' } });
  // The plan as it would be made: its weeks under their phases, as Plan draws them, with its spare hours.
  const preview = block(body, 'st-ask__preview', { attrs: { role: 'region', 'aria-label': 'The plan as it would be made' } });
  block(preview, 'st-ask__previewh', { text: 'The plan as it would be made', attrs: { role: 'heading', 'aria-level': '3' } });
  const previewWords = block(preview, 'st-ask__previewwords', { attrs: { role: 'status' } });
  const previewWeeks = block(preview, 'st-ask__previewweeks');
  stNewPlanOffKeys(ask);
  const paint = () => {
    const f = stNewPlanFormOf(ask);
    const problem = stNewPlanProblem(f);
    previewWeeks.replaceChildren();
    if (problem.words) { previewWords.textContent = problem.field === 'week' && /No day from/.test(problem.words) ? problem.words : 'Fill in the form to see the plan.'; return; }
    if (!ask.material) { previewWords.textContent = 'Reading what the subject holds…'; return; }
    const v = stNewPlanPreview(f, ask.material);
    previewWords.textContent = v.words;
    stPlanWeekRows(previewWeeks, { ui, block }, v.weeks, { fill: true });
  };
  ask.update = () => { clearTimeout(ask.timer); ask.timer = setTimeout(paint, 120); };
  stAskEnter(ask, 'study.newPlan');
  if (!(had.from === 'chat' && stAskKeysOnCancel(ask.dialog, 'study.newPlan'))) { ask.inputs.name.focus(); ask.inputs.name.select(); }
  paint();
  // What the tools hold is counted before a task is laid: their reports are awaited (a few seconds at most).
  await stProgressReady(5000).catch(() => false);
  if (_stNewPlanAsk !== ask) return;
  ask.before = before;
  ask.material = await stNewPlanMaterial(subject.id, had.paperOrder, { left: !!before }).catch(() => ({ units: [], exams: [] }));
  if (_stNewPlanAsk !== ask) return;
  stNewPlanPapers(ask, ask.material.units);
  paint();
}

/**
 * The plan a form would make, from what the subject holds: { plan (with
 * its phases and time off), phases, tasks, weeks (as Plan lists
 * them), spare, dropped (the kinds of work that get no phase), words (the
 * spare hours over the plan, and what gets no days) }.
 */
function stNewPlanPreview(form, material, today = stPlanToday()) {
  const ordered = stNewPlanOrdered(material, form.paperOrder);
  const plan = { subjectId: Number(form.subjectId) || 0, name: String(form.name || '').trim(), start: stPlanDateOf(form.start), exam: stPlanDateOf(form.exam), studyDays: stNewPlanWeek(form.studyDays), breaks: stNewPlanTimeOff(form.timeOff), days: form.days || new Map() };
  const counts = stLayCounts(ordered);
  const short = stNewPlanShort(plan, counts, ordered);
  const even = short || stNewPlanEven(plan, stLayPhases(plan, counts), ordered);
  const { phases, tasks, need } = even; const waiting = tasks.filter((t) => !t.date);
  const named = { ...plan, phases: phases.map((p, i) => ({ ...p, id: i + 1 })).filter((p) => p.start) };
  const laid = tasks.filter((t) => t.date).map((t, i) => ({ id: i + 1, date: t.date, ord: t.ord, paperId: t.paperId, minutesPlanned: t.minutes, status: 'todo', placedBy: 'study' }));
  const spare = stPlanSpare(named, laid, plan.start > today ? plan.start : today);
  const dropped = stNewPlanDropped(counts, phases.filter((p) => p.start));
  const hours = stHoursFigure((Number(spare.hours) || 0) * 60);
  // What the work takes by itself, against the hours there are: a day's tasks are fitted to its hours, so the plan itself never says it.
  const over = need - (Number(spare.hours) || 0) * 60;
  const by = stSpareMinutes(spare);
  const spareWords = short ? `${hours} to study. ${stTightWords(waiting)}` : over >= 60 ? `${hours} to study. At a first guess the work is ${stHoursFigure(over)} more, so each day goes a little faster.`
    : Math.abs(by) < ST_PLAN_SLACK_MIN ? `${hours} to study, and the work fills them.` : `${hours} to study, ${stHoursFigure(by)} of them to spare.`;
  const exams = short ? '' : stTightWords(waiting);
  return { plan: named, phases, tasks, weeks: stPlanWeeks(named, laid, today), spare, dropped, words: [spareWords, exams, stNewPlanDroppedWords(dropped)].filter(Boolean).join(' ') };
}

/** A plan's phases and tasks with no day of learning asked too much (the learning runs on, the work behind it gives a day at a time), and an exam there is no day for waiting: { phases, tasks, need }. */
function stNewPlanEven(plan, phases, material) {
  const days = stNewPlanStudyDays(plan); let list = phases;
  const at = list.findIndex((p) => p.work === 'Learn'); const next = list[at + 1];
  for (let n = 0; at >= 0 && next && n < 60; n++) {
    const learn = days.filter((d) => d.date >= list[at].start && d.date <= list[at].end); const behind = days.filter((d) => d.date >= list[at + 1].start && d.date <= list[at + 1].end);
    if (behind.length < 2 || !stTightHurried(stLayPhaseTasks(list[at], learn, material), learn)) break;
    const from = behind[1].date;
    list = list.map((p, i) => (i === at ? { ...p, end: stPlanAddDays(from, -1) } : i === at + 1 ? { ...p, start: from } : p));
  }
  const laid = stLayTasks(plan, list, material);
  return { phases: list, need: laid.need, tasks: [...laid.tasks, ...stTightExams(stTightUnsat(material.exams || [], laid.tasks)).map((t, i) => ({ ...t, phase: -1, ord: i + 1 }))] };
}

/**
 * The plan when its papers need more time than it has (19-tight-model.js):
 * { phases, tasks (those with no day at the end), need, waiting }, or null
 * when they fit. The repeats there is no time for are phases put away, so a
 * Replan with more time brings them.
 */
function stNewPlanShort(plan, counts, material) {
  const days = stNewPlanStudyDays(plan);
  const units = stLayLearnUnits(material.units || []).map((u) => ({ whole: !u.pages, ...u }));
  const need = units.reduce((a, u) => a + stLayNeed(u), 0);
  if (!days.length || !need) return null;
  const usual = stLayPhases(plan, counts); const learn = usual.find((p) => p.work === 'Learn');
  const room = learn ? stTightMinutes(days.filter((d) => d.date >= learn.start && d.date <= learn.end)) : 0;
  if (need <= room * ST_TIGHT_PACE) return null;
  const r = stTightLay(days, units, material.exams || [], { units: material.units, loose: material.loose, longest: stLayLongest(plan) });
  const name = (work) => ST_LAY_WORKS.find((w) => w.work === work).name;
  const phases = r.runs.map((x, i) => ({ name: name(x.work), work: x.work, items: 0, start: i ? x.start : plan.start, end: r.runs[i + 1] ? stPlanAddDays(r.runs[i + 1].start, -1) : stPlanAddDays(plan.exam, -1) }));
  for (const w of ST_LAY_WORKS) if (w.work !== 'Hard Ones' && !phases.some((p) => p.work === w.work) && (w.work === 'Learn' || (w.work === 'Practice Exams' ? (material.exams || []).length : w.need(counts) > 0))) phases.push({ name: w.name, work: w.work, items: 0, start: '', end: '' });
  return { phases, tasks: [...r.runs.flatMap((x, i) => x.tasks.map((t) => ({ ...t, phase: i }))), ...r.waiting.map((t) => ({ ...t, phase: -1 }))], need, waiting: r.waiting };
}

/** The subject's material with its papers in the order he chose (any he did not place keep theirs, after). */
function stNewPlanOrdered(material, order) {
  const units = (material && material.units) || [];
  const at = (id) => { const i = (order || []).map(Number).indexOf(Number(id)); return i < 0 ? Infinity : i; };
  return { ...material, units: units.map((u, i) => ({ u, i })).sort((a, b) => (at(a.u.id) - at(b.u.id)) || (a.i - b.i)).map((x) => x.u) };
}

/** What the dialog holds now: what is typed in a day's field counts, taken (Tab, Enter) or not. */
function stNewPlanFormOf(ask) {
  const studyDays = {};
  for (const d of ST_PLAN_WEEKDAYS) { const typed = ask.days[d].input.value.trim(); studyDays[d] = typed === '' ? ask.days[d].value : typed; }
  return {
    subjectId: ask.subjectId, name: ask.fields.name.value, exam: ask.fields.exam.value, start: ask.fields.start.value, studyDays,
    timeOff: ask.off.map((r) => ({ name: 'Time off', start: r.startField.value, end: r.endField.value })),
    paperOrder: ask.order.slice(), ...(ask.before ? { days: ask.before.days } : {}),
  };
}

async function stNewPlanConfirm() {
  const ask = _stNewPlanAsk;
  if (!ask || ask.busy) return null;
  const form = stNewPlanFormOf(ask);
  const problem = stNewPlanProblem(form);
  if (problem.words) { stAskRefuse(ask, problem); return null; }
  ask.busy = true;
  try {
    const id = await stNewPlanMake(form, ask.material);
    const carried = ask.before ? await stRecPlanCarry(ask.before.id, id) : null;
    stNewPlanAskClose();
    await stOpenPlan(id);
    if (ask.before) _api.ui.showUndoToast({ message: 'The new plan takes the place of the one before.', undo: async () => { if (await stRecPlanTakeBack(id, carried)) await stOpenPlan(ask.before.id); } });
    return id;
  } catch (err) {
    ask.busy = false;
    if (!stIsStopped(err) && _stNewPlanAsk === ask) ask.why.textContent = stSentence(stErrText(err));
    return null;
  }
}
