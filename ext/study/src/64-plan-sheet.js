// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 64: NEW PLAN — the sheet that makes a plan
// ═══════════════════════════════════════════════════════════════════════════════
//
// The New Subject sheet's frame (stSheetFrame: a dialog, Tab kept inside,
// Escape closes, the focus back to what opened it): Name, Exam date, Start
// date, Hours goal, Days off before the exam (a Rest phase that moves with the
// exam), his breaks (PTO, a holiday: each named, its days picked on the app's
// calendar, a dated Rest phase that keeps its dates), and the usual week of the Standard plan, a personal and a work field
// for each weekday, then how many hours less a study day is on the Floor and
// how many more on the Stretch, each term said in a line of words. Under the week, as he types, what
// that week comes to in each plan over the stretch, worked out by the same
// arithmetic as the plan's days (19-plan-form-model.js), breaks and days off
// at no hours; Check Every Day lists every day before anything is made. Create makes the plan
// (29-plans.js) and opens its tab; an exam on or before the start is refused
// in words, and nothing is made.

/** The New Plan sheet on screen: its form, and what its Create does. */
let _stPlanSheet = null;

/**
 * New Plan…: the sheet for a subject (its id or name, else the only one, else
 * his pick). Given the sheet's own form, its Create; given what the sheet asks
 * ({ subject or subjectId, name, start, exam, goal, personal, work, less,
 * more, off }: a script or the audits), the plan is made without it.
 */
async function stCmdNewPlan(arg) {
  if (_stPlanSheet && arg === _stPlanSheet.form) return _stPlanSheet.create();
  if (arg && typeof arg === 'object' && arg.start && arg.exam) {
    const s = arg.subjectId ? null : await stPickSubject(arg.subject, 'A plan for which subject?');
    if (!arg.subjectId && !s) return null;
    const plan = await stCreatePlan({ ...arg, subjectId: arg.subjectId || s.id });
    // Home shows it once the record has taken it.
    await stOpenHome(plan.id);
    return plan.id;
  }
  const s = await stPickSubject(arg, 'A plan for which subject?');
  if (!s) return null;
  stNoteSheetOpener();
  return stOpenPane({ view: 'newPlan', subjectId: s.id });
}

async function renderNewPlan(host, route, ctx) {
  const ui = _api.ui;
  const subjectId = Number(route.subjectId) || 0;
  const subject = await db.get('SELECT id, name FROM st_subjects WHERE id = ?', [subjectId]).catch(() => null);
  if (ctx.disposed()) return;
  if (!subject || !stSubjectDoor()) {
    ui.createEmptyState(host, { icon: 'calendar', headline: !subject ? 'This subject is no longer in Study.' : 'Plans need canvas databases.', hint: !subject ? 'Choose New Plan… on a subject that is.' : 'This version of Parallx does not offer them to Study.', action: { label: 'Close', command: ST_CLOSE_TAB } });
    return;
  }
  const form = { subjectId, name: '', exam: '', start: stPlanToday(), goal: '', off: '0', personal: {}, work: {}, less: 1, more: 1, breaks: [], busy: false };
  const actions = { form, create: () => create(), addBreak: () => addBreak(), removeBreak: (key) => removeBreak(key), checkDays: () => checkDays(), addPhase: () => phasesBox.addPhase(), removePhase: (key) => phasesBox.removePhase(key) };
  _stPlanSheet = actions;
  ctx.add({ dispose: () => { if (_stPlanSheet === actions) _stPlanSheet = null; if (form.made) _stSubjectOpener = null; } });

  const { sheet, bd } = stSheetFrame(host, ctx, `For ${subject.name}: the dates, the goal and the week you usually have.`, { title: 'New Plan' });
  sheet.classList.add('st-psheet');
  bd.classList.add('st-subj');
  const field = (label, { hint = '' } = {}) => {
    const row = ui.createBlock(bd, 'div', { className: 'st-subj__row' });
    ui.createBlock(row, 'span', { className: 'st-row__lab', text: label });
    const cell = ui.createBlock(row, 'div', { className: 'st-subj__cell' });
    const said = ui.createBlock(row, 'div', { className: 'st-subj__hint', text: hint });
    return { cell, said };
  };
  // A named field that refreshes the sheet as he types; `own` takes it to be disposed (with the sheet, or with a row that is redrawn).
  const input = (into, options, onInput, own = (d) => ctx.add(d)) => {
    const box = ui.createInput(into, options);
    own(box);
    const el = box.element.querySelector('input');
    if (el) el.addEventListener('input', () => { onInput(box.value); refresh(); });
    return box;
  };

  const name = input(field('Name').cell, { id: 'study.plan.name', label: 'Name', placeholder: 'For example, Spring 2027' }, (v) => { form.name = v; });
  const dateField = (label, key, id, example) => {
    const f = field(label);
    input(f.cell, { id, label, placeholder: `YYYY-MM-DD, for example ${example}`, value: form[key] }, (v) => { form[key] = String(v).trim(); });
    return f.said;
  };
  const examSaid = dateField('Exam date', 'exam', 'study.plan.exam', '2027-04-20');
  const startSaid = dateField('Start date', 'start', 'study.plan.start', '2026-12-07');
  input(field('Hours goal', { hint: 'The hours you want in all. Each plan says how far it is from them.' }).cell, { id: 'study.plan.goal', label: 'Hours goal', placeholder: 'For example, 500' }, (v) => { form.goal = v; });

  input(field('Days off before the exam', { hint: 'Rest days that end the day before the exam, 0 for none. They move with the exam date.' }).cell, { id: 'study.plan.off', label: 'Days off before the exam', value: '0' }, (v) => { form.off = v; });

  // Breaks: PTO, a holiday, a trip. Each a name and its first and last day, picked on the calendar; the plan is built around them.
  const breaksBox = ui.createBlock(bd, 'div', { className: 'st-psheet__week', attrs: { role: 'group', 'aria-label': 'Breaks' } });
  ui.createBlock(breaksBox, 'div', { className: 'st-psheet__weekhd', text: 'Breaks' });
  ui.createBlock(breaksBox, 'div', { className: 'st-psheet__words', text: 'Days with no study: PTO, a holiday, a trip. They keep their dates if the exam moves.' });
  const breakList = ui.createBlock(breaksBox, 'div', { className: 'st-psheet__breaks' });
  const addBreakBtn = ui.createButton(breaksBox, { id: 'study.plan.addBreak', label: 'Add a Break', icon: 'plus', kind: 'ghost', command: 'study.plan.addBreak' });
  let breakKey = 0;
  const breakRows = new Map();
  function addBreak() {
    const key = ++breakKey;
    const day = stPlanDateOf(form.start) ? form.start : stPlanToday();
    const b = { key, name: '', start: day, end: day };
    form.breaks.push(b);
    const row = ui.createBlock(breakList, 'div', { className: 'st-psheet__break' });
    // Numbered by when it was added, never reused: two breaks never share a name, whichever are removed.
    const n = key;
    const nameBox = stPlanLabelled(ui, row, 'Name', (cell) => input(cell, { id: `study.plan.break.${key}.name`, label: `Break ${n}, its name`, placeholder: 'For example, PTO' }, (v) => { b.name = v; }), 'st-psheet__fcell--name');
    const pick = (label, words, k) => stPlanLabelled(ui, row, words, (cell) => {
      const f = ui.createDateField(cell, { id: `study.plan.break.${key}.${k}`, label: `Break ${n}, ${label}`, value: day, onChange: (v) => { b[k] = v; refresh(); } });
      ctx.add(f);
      return f;
    }, `st-psheet__fcell--${k}`);
    pick('first day', 'First day', 'start');
    pick('last day', 'Last day', 'end');
    ui.createIconButton(ui.createBlock(row, 'div', { className: 'st-psheet__fcell--remove' }), { id: `study.plan.break.${key}.remove`, icon: 'trash-2', title: `Remove Break ${n}`, command: 'study.plan.removeBreak', args: [key] });
    breakRows.set(key, row);
    refresh();
    const el = nameBox.element.querySelector('input');
    if (el) el.focus();
    return key;
  }
  function removeBreak(key) {
    const at = form.breaks.findIndex((b) => b.key === Number(key));
    if (at < 0) return false;
    form.breaks.splice(at, 1);
    const row = breakRows.get(Number(key));
    breakRows.delete(Number(key));
    if (row) row.remove();
    refresh();
    addBreakBtn.focus();
    return true;
  }

  // The usual week: a column per weekday, the personal hours over the work hours, each field named for both.
  const weekBox = ui.createBlock(bd, 'div', { className: 'st-psheet__week', attrs: { role: 'group', 'aria-label': 'The usual week, in hours of the Standard plan' } });
  ui.createBlock(weekBox, 'div', { className: 'st-psheet__weekhd', text: 'The usual week, in hours of the Standard plan' });
  const grid = ui.createBlock(weekBox, 'div', { className: 'st-psheet__grid' });
  ui.createBlock(grid, 'span', { className: 'st-psheet__corner', attrs: { 'aria-hidden': 'true' } });
  for (const d of ST_PLAN_WEEKDAYS) ui.createBlock(grid, 'span', { className: 'st-psheet__day', text: d, attrs: { 'aria-hidden': 'true' } });
  for (const [account, key] of [['Personal', 'personal'], ['Work', 'work']]) {
    ui.createBlock(grid, 'span', { className: 'st-psheet__acct', text: account, attrs: { 'aria-hidden': 'true' } });
    ST_PLAN_WEEKDAYS.forEach((d, i) => {
      const cell = ui.createBlock(grid, 'div', { className: 'st-psheet__h' });
      input(cell, { id: `study.plan.${key}.${d.toLowerCase()}`, label: `${ST_PLAN_WEEKDAY_NAMES[i]}, ${account.toLowerCase()} hours`, placeholder: '0' }, (v) => { form[key][d] = v; });
    });
  }
  // What the two rows of the week are, in words.
  const hourWords = ui.createBlock(weekBox, 'div', { className: 'st-psheet__words' });
  for (const line of ST_PLAN_WORDS.accounts) ui.createBlock(hourWords, 'div', { text: line });
  const spread = ui.createBlock(weekBox, 'div', { className: 'st-psheet__spread' });
  const lessBox = ui.createBlock(spread, 'div', { className: 'st-psheet__pair' });
  ui.createBlock(lessBox, 'span', { className: 'st-row__lab', text: 'Floor', attrs: { 'aria-hidden': 'true' } });
  input(lessBox, { id: 'study.plan.less', label: 'Floor: hours less on a study day', value: '1' }, (v) => { form.less = v; });
  ui.createBlock(lessBox, 'span', { className: 'st-subj__hint', text: 'hours less on a study day', attrs: { 'aria-hidden': 'true' } });
  const moreBox = ui.createBlock(spread, 'div', { className: 'st-psheet__pair' });
  ui.createBlock(moreBox, 'span', { className: 'st-row__lab', text: 'Stretch', attrs: { 'aria-hidden': 'true' } });
  input(moreBox, { id: 'study.plan.more', label: 'Stretch: hours more on a study day', value: '1' }, (v) => { form.more = v; });
  ui.createBlock(moreBox, 'span', { className: 'st-subj__hint', text: 'hours more on a study day', attrs: { 'aria-hidden': 'true' } });
  // What the three plans are, and that the two numbers above fill Week's columns once.
  const planWords = ui.createBlock(weekBox, 'div', { className: 'st-psheet__words' });
  for (const line of [...ST_PLAN_WORDS.plans, ST_PLAN_WORDS.once]) ui.createBlock(planWords, 'div', { text: line });
  const sums = ui.createBlock(weekBox, 'div', { className: 'st-psheet__sums', attrs: { 'aria-live': 'polite' } });

  // The phases, proposed from the subject's material over the days the week and the breaks above give (64-plan-phases.js).
  const phasesBox = stPlanPhasesBox(ui, bd, ctx, form, { input, changed: () => refresh() });

  // Every day, before anything is made: its date, whether it is study, a break, a day off or rest, and its hours.
  const daysBox = ui.createBlock(bd, 'div', { className: 'st-psheet__everyday' });
  const checkBtn = ui.createButton(daysBox, { id: 'study.plan.checkDays', label: 'Check Every Day', icon: 'list-checks', kind: 'ghost', title: 'Show every day of the plan, its hours and its breaks, before anything is made.', command: 'study.plan.checkDays' });
  checkBtn.setAttribute('aria-expanded', 'false');
  const dayList = ui.createBlock(daysBox, 'div', { className: 'st-psheet__days', attrs: { role: 'list', 'aria-label': 'Every day of the plan' } });
  dayList.hidden = true;
  function checkDays() {
    dayList.hidden = !dayList.hidden;
    checkBtn.setAttribute('aria-expanded', String(!dayList.hidden));
    drawDays();
    return !dayList.hidden;
  }
  function drawDays() {
    if (dayList.hidden) return;
    dayList.replaceChildren();
    const days = stPlanFormDays(form);
    if (!days.length) { ui.createBlock(dayList, 'div', { className: 'st-psheet__day-none', text: 'Give both dates to see every day.', attrs: { role: 'listitem' } }); return; }
    for (const d of days) {
      const row = ui.createBlock(dayList, 'div', { className: `st-psheet__dayrow st-psheet__dayrow--${d.kind}`, attrs: { role: 'listitem' } });
      ui.createBlock(row, 'span', { className: 'st-psheet__daydate', text: stPlanDateWords(d.date, { year: true }) });
      ui.createBlock(row, 'span', { className: 'st-psheet__daywhat', text: d.kind === 'study' ? (d.name || 'Study') : d.kind === 'rest' ? 'Rest' : d.name });
      ui.createBlock(row, 'span', { className: 'st-psheet__dayh', text: `${stPlanH(d.hours)} h` });
    }
  }

  // Footer: what is wrong (when something is), Cancel, Create.
  const ft = ui.createBlock(sheet, 'div', { className: 'st-sheet__ft' });
  const problem = ui.createBlock(ft, 'div', { className: 'st-subj__problem', attrs: { role: 'alert' } });
  const say = (text) => { problem.textContent = text; };
  const acts = ui.createBlock(ft, 'span', { className: 'st-sheet__acts' });
  ui.createButton(acts, { id: 'study.plan.cancel', label: 'Cancel', kind: 'ghost', command: ST_CLOSE_TAB });
  const createBtn = ui.createButton(acts, { id: 'study.plan.create', label: 'Create', icon: 'plus', kind: 'primary', title: 'Make the plan\'s page and its four databases, and work out every day.', command: 'study.newPlan', args: [form] });

  /** The dates in words as they are typed, and what the week comes to. */
  function refresh() {
    const words = (iso) => (stPlanDateOf(iso) ? stPlanDateWords(iso, { year: true, long: true }) : '');
    examSaid.textContent = words(form.exam);
    startSaid.textContent = words(form.start);
    phasesBox.redraw();
    sums.textContent = stPlanFormSumWords(form);
    drawDays();
    // A break that cannot be is said as soon as it is picked; it is left out of the sums until it is put right.
    const wrongBreak = stPlanFormBreakProblem(form) || stPlanFormPhaseProblem(form);
    if (wrongBreak) say(wrongBreak);
    else if (/^Give .* a first and a last day\.$| ends before it starts\.$| is outside the plan, which runs /.test(problem.textContent)) say('');
    // Only the dates' problem is said as he types; the rest waits for Create.
    if (stPlanDateOf(form.exam) && stPlanDateOf(form.start) && form.exam <= form.start) say('The exam date must be after the start date.');
    else if (/exam date must be after/.test(problem.textContent)) say('');
  }

  async function create() {
    if (form.busy) return;
    const wrong = stPlanFormProblem(form);
    if (wrong) { say(wrong); return; }
    form.busy = true;
    createBtn.disabled = true;
    say('');
    try {
      const plan = await stCreatePlan(form);
      form.made = true;
      await ctx.closeTab();
      await stOpenHome(plan.id);
    } catch (err) {
      form.busy = false;
      createBtn.disabled = false;
      if (!stIsStopped(err) && !ctx.disposed()) say(stSentence(stErrText(err)));
    }
  }

  // Enter in a field creates; Escape in one closes the sheet (the field takes both keys, so the sheet's own Escape never hears it).
  sheet.addEventListener('keydown', (e) => {
    if (e.isComposing || !e.target || e.target.tagName !== 'INPUT') return;
    if (e.key === 'Enter') { e.preventDefault(); void create(); }
    else if (e.key === 'Escape') { e.stopPropagation(); void ctx.closeTab(); }
  });
  refresh();
  const first = name.element.querySelector('input');
  setTimeout(() => { if (!ctx.disposed() && first && first.isConnected) first.focus(); }, 0);
}
