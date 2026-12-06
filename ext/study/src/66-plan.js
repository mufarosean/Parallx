// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 66: PLAN — the plan by its weeks, drawn from Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// One place ('plan'): the plan's name, its exam, its phases and its breaks,
// then every week, "Week 1" to the exam's week. A week says its dates, its
// phase, its hours and how its work compares ("5 h to spare", "1 h over");
// opened, it is a strip of its seven days, each with its hours or off. One
// day is shown at a time, under its week: its hours to set, Day Off, a paper
// to put on it, and its tasks, the same rows Home draws (61-task-rows.js:
// tick, minutes, Start, More Actions, Add Task), so a task is dragged onto a
// day, or sent with Move to…, here as there.
//
// Everything he places is his (placed_by 'user', pinned). Study moves no
// task by itself: Replan… shows, task by task, what it would move (only its
// own tasks, none he placed, pinned or ticked, none in the past) and does it
// only when he says so; Undo puts every one back, and is offered until the
// next replan, the app closed and opened or not. Add Break… takes a name and
// two dates. All of it is read from and written to the record (21-record.js);
// no canvas page or database is touched, and every control runs a command.

/** The Plan pages on screen, by the key of their task rows: { pane, planId(), toggleWeek(n) }. */
const _stPlanPanes = new Map();
/** The dialog Plan has open (Replan's preview, Add Break): { kind, planId, dialog, … }; null when none. */
let _stPlanAsk = null;

/** The Plan page a command is for: the one named, else the one with the focus, else the last on screen. */
function stPlanPane(key) {
  const live = [..._stPlanPanes.entries()].filter(([, v]) => v.pane.isConnected);
  const named = key ? live.find(([k]) => k === Number(key)) : null;
  if (named) return named[1];
  const focused = live.find(([, v]) => v.pane.contains(document.activeElement));
  return focused ? focused[1] : (live.filter(([, v]) => v.pane.getClientRects().length > 0).pop() || live.pop() || [null, null])[1];
}

/** Open Plan on a plan (0: the soonest; with none, Plan says so and offers New Plan…). */
function stOpenPlan(planId) {
  return stOpenPane({ view: 'plan', planId: Number(planId) || 0 });
}

/** Open Plan: a plan ({ planId }); given a subject (its id or name), that subject's plan; given nothing, the only plan, else the one whose exam is soonest, else his pick. */
async function stCmdOpenPlan(arg) {
  if (arg && typeof arg === 'object' && arg.planId) return stOpenPlan(arg.planId);
  const named = arg != null && arg !== '' && typeof arg !== 'object';
  const subject = named ? stSubjectsShown().find((s) => s.id === Number(arg) || stSubjectSameName(s.name, arg)) : null;
  if (named && !subject) { await _api.window.showInformationMessage('That subject is not in Study.'); return null; }
  const today = stPlanToday();
  const all = (await stRecPlans()).filter((p) => !subject || Number(p.subjectId) === subject.id);
  const current = all.filter((p) => p.exam >= today);
  if (subject || current.length <= 1) return stOpenPlan(((current[0] || all[all.length - 1]) || { id: 0 }).id);
  const pick = await _api.window.showQuickPick(current.map((p) => ({ label: p.name, description: `Exam ${stHomeDate(p.exam, { year: true })}`, id: p.id })), { placeholder: 'Open which plan?' });
  return pick && !Array.isArray(pick) ? stOpenPlan(pick.id) : null;
}

/** The plan a command is about: the one named, else the one of the Plan page (or the task list) in front, else the soonest. */
async function stPlanIdFor(arg) {
  const named = arg && typeof arg === 'object' ? Number(arg.planId) || 0 : Number(arg) || 0;
  if (named) return named;
  const pane = stPlanPane();
  if (pane && pane.planId()) return pane.planId();
  const rows = stTaskView();
  if (rows && rows.planId()) return rows.planId();
  const today = stPlanToday();
  const all = await stRecPlans();
  return ((all.find((p) => p.exam >= today) || all[all.length - 1]) || { id: 0 }).id;
}

// ── What the commands do ────────────────────────────────────────────────────

/** Set a day as his: { planId, date, hours } gives it hours, { off: true | false } takes it off or gives it back. */
async function stPlanSetDay(arg) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const date = stPlanDateOf(a.date);
  const planId = await stPlanIdFor(a);
  if (!planId || !date) return false;
  if ('off' in a) {
    const eff = await stRecDay(planId, date);
    if (!eff) return false;
    if (eff.off !== !!a.off) await stRecDayOffToggle(planId, date, a.hours);
    return true;
  }
  const h = a.hours === '' || a.hours == null ? NaN : Number(a.hours);
  if (!Number.isFinite(h) || h < 0 || h > 24) return false;
  return stRecDaySet(planId, date, { hours: h, off: false });
}

/** Put a paper on a day: { planId, date, paperId } (0 takes it off); without a paper, he picks one of the subject's. */
async function stPlanPinPaper(arg) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const date = stPlanDateOf(a.date);
  const plan = await stRecPlan(await stPlanIdFor(a));
  if (!plan || !date) return null;
  let paperId = a.paperId;
  if (paperId === undefined || paperId === null || paperId === '') {
    const on = stDayEffective(plan, date).paperId;
    const papers = await stRecPapers(plan.subjectId);
    const pick = await _api.window.showQuickPick([
      ...papers.map((p) => ({ id: String(p.id), label: p.name, description: p.id === on ? 'On this day' : '' })),
      ...(on ? [{ id: '0', label: 'No paper', description: 'Take the paper off the day' }] : []),
    ], { placeholder: `Which paper on ${stHomeDate(date, { weekday: true })}?` });
    if (!pick || Array.isArray(pick)) return null;
    paperId = pick.id;
  }
  return stRecPinPaper(plan.id, date, Number(paperId) || 0);
}

const stPlanAskClose = () => { const ask = _stPlanAsk; _stPlanAsk = null; if (ask) ask.dialog.close(); };

/** Replan…: the preview (what would move, task by task, from which day to which); 'confirm' is its own button and does it. */
async function stPlanReplan(arg) {
  if (arg === 'confirm') {
    const ask = _stPlanAsk && _stPlanAsk.kind === 'replan' ? _stPlanAsk : null;
    if (!ask || ask.busy) return 0;
    ask.busy = true;
    const moved = await stRecReplanApply(ask.planId).catch(() => 0);
    stPlanAskClose();
    // With no Plan page to offer it, Undo is offered where he is.
    if (moved && ![..._stPlanPanes.values()].some((v) => v.pane.isConnected && v.planId() === ask.planId)) {
      _api.ui.showUndoToast({ message: `${moved} ${moved === 1 ? 'task' : 'tasks'} moved`, undo: async () => { await stRecReplanUndo(ask.planId); } });
    }
    return moved;
  }
  const planId = await stPlanIdFor(arg);
  const p = planId ? await stRecReplanPreview(planId) : null;
  if (!p) return false;
  const ui = _api.ui;
  const lines = stReplanLines(p.moves);
  const n = lines.length;
  const stay = p.left.length ? ` ${p.left.length} ${p.left.length === 1 ? 'task has' : 'tasks have'} no day with room before the exam and ${p.left.length === 1 ? 'stays' : 'stay'} where ${p.left.length === 1 ? 'it is' : 'they are'}.` : '';
  const ask = { kind: 'replan', planId, dialog: null, busy: false };
  ask.dialog = ui.showDialog({
    id: 'study.plan.replan', title: 'Replan',
    description: n
      ? `Study would move ${n} of its own ${n === 1 ? 'task' : 'tasks'} to days that have room. Nothing you placed, pinned or ticked moves, and nothing changes until you press Replan.${stay}`
      : `Nothing to move. Every task Study placed is on a day with room for it; what you placed stays yours.${stay}`,
    ...(n ? { primary: { label: 'Replan', icon: 'refresh-cw', command: 'study.plan.replan', args: ['confirm'] } } : {}),
    onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; },
  });
  _stPlanAsk = ask;
  if (n) {
    const papers = await stRecPapers(p.plan.subjectId, { removed: true });
    const paperOf = new Map(p.moves.map((m) => [m.id, (papers.find((x) => x.id === Number(m.paperId)) || {}).name || '']));
    // A long list scrolls; the keys reach it.
    const list = ui.createBlock(ask.dialog.body, 'div', { className: 'st-plan__moves', attrs: { role: 'list', 'aria-label': 'Tasks that would move', tabindex: '0' } });
    for (const l of lines) {
      const row = ui.createBlock(list, 'div', { className: 'st-plan__move', attrs: { role: 'listitem' } });
      const paper = paperOf.get(l.id);
      ui.createBlock(row, 'div', { className: 'st-plan__movewords', text: paper && !l.title.includes(paper) ? `${l.title} (${paper})` : l.title });
      ui.createBlock(row, 'div', { className: 'st-plan__movedays', text: `From ${l.from} to ${l.to}` });
    }
  }
  return true;
}

/** A labelled text field of a dialog: its words over a kit input. Returns { field, input }. */
function stAskField(body, { id, label, placeholder = '', value = '' }) {
  const ui = _api.ui;
  const box = ui.createBlock(body, 'div', { className: 'st-ask__field' });
  ui.createBlock(box, 'span', { className: 'st-ask__label', text: label, attrs: { 'aria-hidden': 'true' } });
  const field = ui.createInput(box, { id, label, placeholder, value });
  return { field, input: field.element.matches('input') ? field.element : field.element.querySelector('input') };
}

/** Say what is wrong in a dialog's alert line, and mark the field it is about (`fields`: name → input). */
function stAskRefuse(ask, problem) {
  for (const input of Object.values(ask.inputs)) input.removeAttribute('aria-invalid');
  ask.why.textContent = problem.words;
  const input = ask.inputs[problem.field];
  if (input) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
}

/** Enter in a field of a dialog runs its main button's command. */
function stAskEnter(ask, command) {
  ask.dialog.body.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !e.target || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    void _api.commands.executeCommand(command, 'confirm');
  });
}

/**
 * Add Break…: a name and its first and last day. Given { planId, name, start,
 * end }, the break is added without the dialog. 'confirm' is the dialog's own
 * button: a break that cannot be is refused in words, and the dialog stays.
 */
async function stPlanAddBreak(arg) {
  if (arg === 'confirm') {
    const ask = _stPlanAsk && _stPlanAsk.kind === 'break' ? _stPlanAsk : null;
    if (!ask || ask.busy) return 0;
    const draft = { name: ask.fields.name.value, start: ask.fields.start.value, end: ask.fields.end.value };
    const problem = stBreakProblem(draft, await stRecPlan(ask.planId));
    if (problem.words) { stAskRefuse(ask, problem); return 0; }
    ask.busy = true;
    const id = await stRecBreakAdd(ask.planId, draft).catch(() => 0);
    stPlanAskClose();
    return id;
  }
  const planId = await stPlanIdFor(arg);
  const plan = planId ? await stRecPlan(planId) : null;
  if (!plan) return 0;
  if (arg && typeof arg === 'object' && (arg.start || arg.end)) return stBreakProblem(arg, plan).words ? 0 : stRecBreakAdd(plan.id, arg);
  const ui = _api.ui;
  const ask = { kind: 'break', planId: plan.id, dialog: null, busy: false, fields: {}, inputs: {}, why: null };
  ask.dialog = ui.showDialog({
    id: 'study.plan.break', title: 'Add Break',
    description: 'Days you will not study: a trip, a holiday. They have no hours while the break stands, and no task is moved for it. Dates are written year-month-day.',
    primary: { label: 'Add Break', icon: 'plus', command: 'study.plan.addBreak', args: ['confirm'] },
    onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; },
  });
  _stPlanAsk = ask;
  const today = stPlanToday();
  for (const [key, label, placeholder] of [['name', 'Name', 'A trip, a holiday'], ['start', 'First day', today], ['end', 'Last day', today]]) {
    const f = stAskField(ask.dialog.body, { id: `study.plan.break.${key}`, label, placeholder });
    ask.fields[key] = f.field;
    ask.inputs[key] = f.input;
  }
  ask.why = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  stAskEnter(ask, 'study.plan.addBreak');
  ask.inputs.name.focus();
  return true;
}

function registerPlan(context) {
  const cmds = [
    ['study.openPlan', (arg) => stCmdOpenPlan(arg)],
    ['study.plan.showWeek', (n, key) => { const pane = stPlanPane(key); return pane ? pane.toggleWeek(Number(n) || 0) : undefined; }],
    ['study.plan.replan', (arg) => stPlanReplan(arg)],
    ['study.plan.undo', async (arg) => { const id = await stPlanIdFor(arg); return id ? stRecReplanUndo(id) : null; }],
    ['study.plan.setDay', (arg) => stPlanSetDay(arg)],
    ['study.plan.pinPaper', (arg) => stPlanPinPaper(arg)],
    ['study.plan.addBreak', (arg) => stPlanAddBreak(arg)],
    ['study.plan.removeBreak', (id) => (Number(id) ? stRecBreakRemove(Number(id)) : undefined)],
  ];
  for (const [id, handler] of cmds) context.subscriptions.push(_api.commands.registerCommand(id, handler));
  // Study turned off: a dialog of Plan's goes with it.
  context.subscriptions.push({ dispose: () => { stPlanAskClose(); stNewPlanAskClose(); _stPlanPanes.clear(); } });
}

// ── The page ────────────────────────────────────────────────────────────────

/** Everything Plan draws, read now: { state: 'noSubject' | 'noPlan' | 'waiting' | 'plan', … }. */
async function stPlanLoad(today, wantPlanId = 0) {
  const plans = await stRecPlans();
  const plan = plans.find((p) => p.id === Number(wantPlanId)) || plans.find((p) => p.exam >= today) || plans[plans.length - 1] || null;
  if (!plan) {
    const subjects = await db.get('SELECT COUNT(*) AS n FROM st_subjects');
    const made = await db.get('SELECT COUNT(*) AS n FROM st_plans');
    return { state: !(subjects && subjects.n) ? 'noSubject' : made && made.n ? 'waiting' : 'noPlan' };
  }
  const subject = (await db.get('SELECT id, name FROM st_subjects WHERE id = ?', [Number(plan.subjectId) || 0])) || { id: plan.subjectId, name: '' };
  const tasks = await stRecTasksBetween(plan.id);
  const tasksByDate = new Map();
  for (const t of tasks) { if (!tasksByDate.has(t.date)) tasksByDate.set(t.date, []); tasksByDate.get(t.date).push(t); }
  return {
    state: 'plan', plan, subject, tasks, tasksByDate,
    papers: await stRecPapers(plan.subjectId, { removed: true }),
    files: await stRecFilesOfSubject(plan.subjectId),
    undo: await stRecUndoOf(plan.id),
    others: plans.filter((p) => p.id !== plan.id && p.exam >= today),
  };
}

/** The day Plan shows when nothing was pressed: today, or the nearest day of the plan. */
function stPlanFirstShown(plan, today) {
  if (today < plan.start) return plan.start;
  return today >= plan.exam ? stPlanAddDays(plan.exam, -1) : today;
}

/** A week's days for its strip: Home's (18-home-model.js), each named with its number ("Sat 5"), today said in words under its name, the exam's day named. */
function stPlanStrip(plan, today, tasksByDate, paperName, monday) {
  return stHomeStrip(plan, today, tasksByDate, paperName, { of: monday, numbered: true }).map((d) => {
    const isExam = d.value === plan.exam;
    const sub = [d.today ? 'Today' : '', isExam ? 'Exam' : d.sub].filter(Boolean).join(' · ');
    // Which day is shown is what a day's pressed state says here; today is said in its words and its name.
    return { ...d, today: false, sub, label: isExam ? `${d.label}, exam day` : d.label };
  });
}

/** A week's dates in words: "7 to 13 December", "28 December to 3 January". */
const stPlanWeekDates = (w) => stBreakSpanWords(w.monday, w.sunday);

async function renderPlan(host, route, ctx) {
  const ui = _api.ui;
  const block = (parent, className, more = {}) => ui.createBlock(parent, more.tag || 'div', { className, ...(more.text !== undefined ? { text: more.text } : {}), ...(more.attrs ? { attrs: more.attrs } : {}) });
  const wantPlan = route && route.planId ? Number(route.planId) || 0 : 0;

  const page = block(host, 'st-home st-plan');
  const inner = block(page, 'st-home__in');
  const head = block(inner, 'st-home__head');
  ui.createPageHeader(head, { title: 'Plan' });
  const empty = block(inner, 'st-home__empty');
  const main = block(inner, 'st-home__main');
  const undoHost = block(main, 'st-plan__undo');
  const about = block(main, 'st-plan__about');
  const phasesHost = block(about, 'st-plan__group', { attrs: { role: 'group', 'aria-label': 'Phases' } });
  const breaksHost = block(about, 'st-plan__group', { attrs: { role: 'group', 'aria-label': 'Breaks' } });
  const weeksHost = block(main, 'st-plan__weeks', { attrs: { role: 'list', 'aria-label': 'Weeks' } });
  // The day shown: one card, moved under the week it is in.
  const card = block(null, 'st-plan__day', { attrs: { role: 'region' } });
  const dayline = block(card, 'st-plan__dayline');
  const list = block(card, 'st-home__tasks', { attrs: { role: 'list', 'aria-label': 'Tasks' } });
  const none = block(card, 'st-home__none');
  const foot = block(card, 'st-plan__dayfoot');
  const formHost = block(card, 'st-home__formhost');
  const said = block(inner, 'st-sr', { attrs: { role: 'status', 'aria-live': 'polite' } });
  for (const n of [empty, main, undoHost, none, formHost]) n.hidden = true;

  let data = null;
  let today = stPlanToday();
  let shown = '';
  /** The weeks open (by number); this week to begin with. */
  let open = null;
  const secs = new Map();
  const tools = { owned: [], hours: null, off: null, words: null };
  const keys = new Map();
  const part = (name, key, draw) => { const k = JSON.stringify(key); if (keys.get(name) === k) return; keys.set(name, k); draw(); };
  const say = (words) => { said.textContent = ''; said.textContent = words; };
  const run = (command, ...args) => void _api.commands.executeCommand(command, ...args);
  const paperName = (id) => { const p = data && data.papers.find((x) => x.id === Number(id)); return p ? p.name : ''; };
  const weekOf = (date) => stDayWeekOf(data.plan.start, data.plan.exam, date).n;

  let schedule = () => {};
  const rows = stTaskRows(ctx, {
    pane: page, card, list, formHost, drops: weeksHost,
    state: () => (data && data.state === 'plan' && shown ? { plan: data.plan, papers: data.papers, today, shown, tasks: data.tasksByDate.get(shown) || [], has: (task) => stHomeHas(data, task) } : null),
    say, redraw: () => draw(), later: (ms) => schedule(ms),
  });
  const toggleWeek = (n) => {
    if (!open || !secs.has(n)) return false;
    if (open.has(n)) open.delete(n); else open.add(n);
    if (!open.has(n) && data && weekOf(shown) === n) rows.closeForm(false);
    draw();
    say(`Week ${n} ${open.has(n) ? 'shown' : 'hidden'}.`);
    return true;
  };
  _stPlanPanes.set(rows.key, { pane: page, planId: () => (data && data.state === 'plan' ? data.plan.id : 0), toggleWeek });
  ctx.add({ dispose: () => { _stPlanPanes.delete(rows.key); for (const d of tools.owned) d.dispose(); for (const s of secs.values()) if (s.strip) s.strip.dispose(); } });

  // ── The parts ──
  const drawHead = () => stHeadRedraw(head, () => {
    const plan = data.plan;
    const left = stDayDaysToGo(plan.exam, today);
    const toGo = today > plan.exam ? 'the exam has passed' : left === 0 ? 'exam today' : `${left} ${left === 1 ? 'day' : 'days'} to go`;
    ui.createPageHeader(head, {
      title: plan.name,
      subtitle: [data.subject.name, `Exam on ${stHomeDate(plan.exam, { year: true })}`, toGo].filter(Boolean).join(' · '),
      secondary: [
        { id: 'study.plan.replan', label: 'Replan…', icon: 'refresh-cw', title: 'See where Study would move its own tasks, then decide. Nothing you placed is moved.', command: 'study.plan.replan', args: [{ planId: plan.id }] },
        { id: 'study.plan.addBreak', label: 'Add Break…', icon: 'calendar-off', title: 'Days you will not study: a trip, a holiday.', command: 'study.plan.addBreak', args: [{ planId: plan.id }] },
      ],
      more: [
        { label: 'Open Home', icon: 'home', onSelect: () => run('study.openHome', plan.id) },
        { label: 'New Plan…', icon: 'calendar-plus', onSelect: () => run('study.newPlan', data.subject.id) },
        ...data.others.map((p) => ({ label: `Show ${p.name}`, icon: 'calendar', onSelect: () => run('study.openPlan', { planId: p.id }) })),
      ],
    });
  });

  const drawEmpty = (state) => {
    stHeadRedraw(head, () => { ui.createPageHeader(head, { title: 'Plan' }); });
    empty.replaceChildren();
    const words = state === 'noSubject' ? 'No subject yet. A subject holds an exam\'s papers and your work on them.'
      : state === 'waiting' ? 'Reading the plan…'
      : 'No plan yet. A plan gives each day its hours and its tasks, from today to the exam.';
    block(empty, 'st-home__emptywords', { text: words, attrs: { role: 'status' } });
    if (state === 'noSubject') ui.createButton(empty, { id: 'study.plan.newSubject', label: 'New Subject…', icon: 'plus', title: 'A subject: its papers, their files and your notes.', command: 'study.newSubject' });
    else if (state === 'noPlan') ui.createButton(empty, { id: 'study.plan.newPlan', label: 'New Plan…', icon: 'calendar-plus', title: 'A plan: the exam\'s date, when you start and the hours of your week.', command: 'study.newPlan' });
  };

  const drawUndo = (undo) => {
    const held = undoHost.contains(document.activeElement);
    undoHost.replaceChildren();
    undoHost.hidden = !undo;
    if (undo) {
      block(undoHost, 'st-plan__undowords', { tag: 'span', text: `${undo.label} moved ${undo.tasks} ${undo.tasks === 1 ? 'task' : 'tasks'}.`, attrs: { role: 'status' } });
      ui.createButton(undoHost, { id: 'study.plan.undo', label: 'Undo', icon: 'undo-2', kind: 'ghost', size: 'sm', title: 'Put every task the replan moved back where it was.', command: 'study.plan.undo', args: [{ planId: data.plan.id }] });
    } else if (held) { const t = head.querySelector('.px-page-header__title'); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } }
  };

  const drawPhases = (now) => {
    phasesHost.replaceChildren();
    block(phasesHost, 'st-plan__grouph', { text: 'Phases', attrs: { role: 'heading', 'aria-level': '2' } });
    const ul = block(phasesHost, 'st-plan__lines', { attrs: { role: 'list' } });
    if (!data.plan.phases.length) block(ul, 'st-plan__line st-plan__line--none', { text: 'No phases.', attrs: { role: 'listitem' } });
    for (const p of data.plan.phases) {
      const isNow = !!now && now.id === p.id;
      const li = block(ul, `st-plan__line${isNow ? ' st-plan__line--now' : ''}`, { attrs: { role: 'listitem', ...(isNow ? { 'aria-current': 'step' } : {}) } });
      block(li, 'st-plan__linename', { tag: 'span', text: p.name });
      block(li, 'st-plan__linewords', { tag: 'span', text: `${stBreakSpanWords(p.start, p.end)}${isNow ? ' · now' : ''}` });
    }
  };

  const drawBreaks = () => {
    const held = breaksHost.contains(document.activeElement);
    breaksHost.replaceChildren();
    block(breaksHost, 'st-plan__grouph', { text: 'Breaks', attrs: { role: 'heading', 'aria-level': '2' } });
    const ul = block(breaksHost, 'st-plan__lines', { attrs: { role: 'list' } });
    if (!data.plan.breaks.length) block(ul, 'st-plan__line st-plan__line--none', { text: 'None. Add Break… takes days off the plan.', attrs: { role: 'listitem' } });
    for (const b of data.plan.breaks) {
      const li = block(ul, 'st-plan__line', { attrs: { role: 'listitem' } });
      block(li, 'st-plan__linename', { tag: 'span', text: b.name || 'Break' });
      block(li, 'st-plan__linewords', { tag: 'span', text: stBreakSpanWords(b.start, b.end) });
      const rm = ui.createButton(li, { id: `study.plan.removeBreak.${b.id}`, label: 'Remove', icon: 'trash-2', kind: 'ghost', size: 'sm', title: `Take the break ${b.name || ''} off the plan. Its days have their hours again.`.replace(/\s+/g, ' '), command: 'study.plan.removeBreak', args: [b.id] });
      rm.setAttribute('aria-label', `Remove break: ${b.name || stBreakSpanWords(b.start, b.end)}`);
    }
    if (held && !breaksHost.contains(document.activeElement)) { const b = breaksHost.querySelector('button') || head.querySelector('button'); if (b) b.focus(); }
  };

  const buildWeeks = (weeks) => {
    for (const s of secs.values()) if (s.strip) s.strip.dispose();
    secs.clear();
    weeksHost.replaceChildren();
    for (const w of weeks) {
      const section = block(weeksHost, 'st-plan__week', { attrs: { role: 'listitem' } });
      const hd = block(section, 'st-plan__weekhead');
      const bodyId = `st-plan-week-${rows.key}-${w.n}`;
      const btn = ui.createButton(hd, { id: `study.plan.week.${w.n}`, label: `Week ${w.n}`, icon: 'chevron-right', kind: 'ghost', size: 'sm', title: 'Show or hide the days of this week.', command: 'study.plan.showWeek', args: [w.n, rows.key] });
      btn.classList.add('st-plan__weekbtn');
      btn.setAttribute('aria-controls', bodyId);
      const dates = block(hd, 'st-plan__weekdates', { tag: 'span' });
      const phase = block(hd, 'st-plan__weekphase', { tag: 'span' });
      const hours = block(hd, 'st-plan__weekhours', { tag: 'span' });
      const line = block(hd, 'st-plan__weekline', { tag: 'span' });
      const body = block(section, 'st-plan__weekbody', { attrs: { id: bodyId } });
      const stripHost = block(body, 'st-plan__strip');
      secs.set(w.n, { section, btn, dates, phase, hours, line, body, stripHost, strip: null });
    }
  };

  const drawWeek = (w) => {
    const s = secs.get(w.n);
    const isOpen = open.has(w.n);
    const wl = stWeekLine(data.plan, data.tasks, w.monday);
    part(`week:${w.n}`, [w, wl, isOpen, w.n === weekOf(today)], () => {
      s.btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      s.section.classList.toggle('st-plan__week--now', w.n === weekOf(today) && today >= data.plan.start && today <= data.plan.exam);
      s.dates.textContent = stPlanWeekDates(w);
      s.phase.textContent = w.phase;
      s.hours.textContent = stHomeHours(wl.hours);
      s.line.textContent = stWeekLineWords(wl);
      s.line.classList.toggle('st-plan__weekline--over', wl.spare < 0);
      s.line.title = `${stHomeNum(wl.hours)} h in the week, ${stWorkTimeWords(wl.minutes)} of work not ticked.`;
      s.body.hidden = !isOpen;
    });
    if (!isOpen) return;
    const days = stPlanStrip(data.plan, today, data.tasksByDate, paperName, w.monday);
    const value = days.some((d) => d.value === shown) ? shown : '';
    part(`strip:${w.n}`, [days, value], () => {
      if (s.strip) { s.strip.update(days, value); return; }
      s.strip = ui.createDayStrip(s.stripHost, { id: `study.plan.days.${w.n}`, label: `Days of week ${w.n}, Monday to Sunday`, days, value, onChange: (date) => { shown = date; rows.closeForm(false); draw(); } });
    });
  };

  /** The shown day's own line: its name, what it is, and its hours, Day Off and paper to set. Made once a day shown; its figures follow in place. */
  const buildDay = () => {
    for (const d of tools.owned) d.dispose();
    tools.owned = [];
    dayline.replaceChildren();
    const name = stHomeDate(shown, { weekday: true });
    card.setAttribute('aria-label', name);
    block(dayline, 'st-plan__dayname', { tag: 'span', text: name, attrs: { role: 'heading', 'aria-level': '3' } });
    tools.words = block(dayline, 'st-plan__daywords', { tag: 'span' });
    block(dayline, 'st-plan__toollabel', { tag: 'span', text: 'Hours', attrs: { 'aria-hidden': 'true' } });
    tools.hours = ui.createNumberField(dayline, { id: 'study.plan.day.hours', label: 'Hours for this day', min: 0, max: 24, step: 0.5, unit: 'h', hint: 'The hours you have on this day. Enter sets them; the day is then yours and no replan changes it.',
      onChange: (v) => { if (v !== null) run('study.plan.setDay', { planId: data.plan.id, date: shown, hours: v }); } });
    tools.hours.element.setAttribute('data-st-key', 'hours');
    block(dayline, 'st-plan__toollabel', { tag: 'span', text: 'Day Off', attrs: { 'aria-hidden': 'true' } });
    tools.off = ui.createToggle(dayline, { id: 'study.plan.day.off', label: 'Day Off', hint: 'A day without study. Its tasks stay on it until you move them.', onChange: (checked) => run('study.plan.setDay', { planId: data.plan.id, date: shown, off: checked }) });
    tools.off.element.setAttribute('data-st-key', 'off');
    const paper = ui.createButton(dayline, { id: 'study.plan.day.paper', label: 'Choose Paper…', icon: 'file-text', kind: 'ghost', size: 'sm', title: 'Put a paper on this day. Its next work comes to the day, and stays where you put it.', command: 'study.plan.pinPaper', args: [{ planId: data.plan.id, date: shown }] });
    paper.setAttribute('data-st-key', 'paper');
    tools.owned.push(tools.hours, tools.off);
    foot.replaceChildren();
    const add = ui.createButton(foot, { id: 'study.plan.addTask', label: 'Add Task', icon: 'plus', kind: 'ghost', size: 'sm', title: 'Add a task to the day shown.', command: 'study.home.addTask', args: [null, rows.key] });
    add.setAttribute('data-st-key', 'add');
  };

  const drawDay = () => {
    const plan = data.plan;
    const eff = stDayEffective(plan, shown);
    const tasks = data.tasksByDate.get(shown) || [];
    const at = secs.get(weekOf(shown));
    const where = at && open.has(weekOf(shown)) ? at.body : null;
    if (!where) { if (card.parentElement) card.remove(); return; }
    if (card.parentElement !== where) where.appendChild(card);
    part('day', [shown, plan.id], buildDay);
    const phase = stDayPhaseOn(plan.phases, shown);
    const paper = paperName(stHomePaperOfDay(eff, tasks));
    const planned = tasks.filter((t) => !stDayTaskDone(t)).reduce((a, t) => a + stDayMinutesOf(t), 0);
    const words = [shown === today ? 'Today' : '', shown === plan.exam ? 'Exam day' : '', phase ? phase.name : '', eff.breakName ? `Break: ${eff.breakName}` : '', paper ? `Paper: ${paper}` : '', planned ? `${stWorkTimeWords(planned)} of work` : ''].filter(Boolean).join(' · ');
    part('dayvals', [eff.hours, eff.off, words], () => {
      tools.words.textContent = words;
      if (document.activeElement !== tools.hours.input) tools.hours.value = eff.off ? null : eff.hours;
      tools.off.checked = eff.off;
    });
    const offWords = eff.off && !tasks.length ? (eff.breakName ? `A day off: ${eff.breakName}. Nothing is planned.` : 'A day off. Nothing is planned.') : !tasks.length ? 'No tasks on this day yet.' : '';
    part('none', offWords, () => { none.textContent = offWords; none.hidden = !offWords; });
  };

  // ── Drawing ──
  const draw = () => {
    if (!data) return;
    const isPlan = data.state === 'plan';
    main.hidden = !isPlan;
    empty.hidden = isPlan;
    if (!isPlan) { rows.closeForm(false); part('head', ['empty', data.state], () => drawEmpty(data.state)); return; }
    const plan = data.plan;
    if (!shown || shown < stDayMonday(plan.start) || shown > stPlanAddDays(stDayMonday(plan.exam), 6)) shown = stPlanFirstShown(plan, today);
    if (!open) open = new Set([weekOf(shown)]);
    part('head', [plan.id, plan.name, data.subject.name, plan.exam, today, data.others.map((p) => [p.id, p.name])], drawHead);
    part('undo', data.undo, () => drawUndo(data.undo));
    const now = stDayPhaseOn(plan.phases, today);
    part('phases', [plan.phases, now ? now.id : 0], () => drawPhases(now));
    part('breaks', plan.breaks, drawBreaks);
    const weeks = stDayWeeks(plan.start, plan.exam, plan.phases);
    part('weeks', [plan.id, weeks.map((w) => [w.n, w.monday])], () => { for (const k of [...keys.keys()]) if (/^(week|strip):/.test(k) || k === 'day') keys.delete(k); buildWeeks(weeks); });
    for (const w of weeks) drawWeek(w);
    drawDay();
    rows.draw();
  };

  // The tools' reports (a task's Start) are read once something shows them.
  stProgressWant();
  const pageOf = stRecordPage(ctx, () => { today = stPlanToday(); return stPlanLoad(today, wantPlan); }, (next) => {
    // Another plan in the same page: its own weeks and day.
    if (data && data.state === 'plan' && next.state === 'plan' && next.plan.id !== data.plan.id) { shown = ''; open = null; keys.clear(); rows.reset(); }
    data = next;
    draw();
  }, () => { if (shown === today) shown = stPlanToday(); });
  schedule = pageOf.schedule;
  await pageOf.load();
}
