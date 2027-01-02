// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 66a: PLAN'S COMMANDS — a day, a paper on it, the plan's settings,
// Replan… and Add Break… with what each would do shown before it is done
// ═══════════════════════════════════════════════════════════════════════════════
//
// What Plan (66-plan.js) and Home do to a plan, as commands, so the keys,
// the assistant and the mouse reach the same things. A day that cannot take
// work (before the plan, gone by, the exam's day or after) is refused in
// words where he is; a write that fails is said in words in the dialog that
// asked for it, which stays open; what is done is said to a screen reader.
// Replan… and Add Break… show, task by task, where Study's own tasks would
// go before anything is saved; Undo puts them back: offered as
// a notice, and in Plan's menu while there is one to undo.

/** The dialog Plan has open (Replan's preview, Add Break): { kind, planId, dialog, … }; null when none. */
let _stPlanAsk = null;
const stPlanAskClose = () => { const ask = _stPlanAsk; _stPlanAsk = null; if (ask) ask.dialog.close(); };

/**
 * A dialog the assistant opened takes the keys on its Cancel, not on the
 * button that does the thing or a field whose Enter does it: he may be
 * typing in the chat when it opens, and a key meant for the chat must
 * change nothing.
 */
function stAskKeysOnCancel(dialog, id) {
  const cancel = dialog.element.querySelector(`[data-px-id="${id}.cancel"]`);
  if (cancel) cancel.focus();
  return !!cancel;
}

/** Say why a command did nothing, where he is: in the page's words and in a message. */
function stPlanRefuse(words) {
  stSay(words);
  void _api.window.showInformationMessage(words);
  return false;
}

/** Set a day as his: { planId, date, hours } gives it hours, { off: true | false } takes it off or gives it back. A day outside the plan is refused in words. */
async function stPlanSetDay(arg) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const date = stPlanDateOf(a.date);
  const planId = await stPlanIdFor(a);
  if (!planId || !date) return false;
  const refused = stDayRefusal(await stRecPlan(planId), date, '', { past: false });
  if (refused) return stPlanRefuse(refused);
  if ('off' in a) {
    const eff = await stRecDay(planId, date);
    if (!eff) return false;
    if (eff.off !== !!a.off) await stRecDayOffToggle(planId, date, a.hours);
    stSay(`${stHomeDate(date, { weekday: true })} ${a.off ? 'is a day off' : 'has its hours again'}.`);
    return true;
  }
  const h = a.hours === '' || a.hours == null ? NaN : Number(a.hours);
  if (!Number.isFinite(h) || h < 0 || h > 24) return false;
  const done = await stRecDaySet(planId, date, { hours: h, off: false });
  if (done) stSay(`${stHomeDate(date, { weekday: true })} has ${stHomeHours(h)}, set by you.`);
  return done;
}

/** Change Hours…: the hours of one day ({ planId, date }) in a small dialog; Save (or Enter) makes them his. 'confirm' is its own button. */
async function stPlanChangeHours(arg) {
  if (arg === 'confirm') {
    const ask = _stPlanAsk && _stPlanAsk.kind === 'hours' ? _stPlanAsk : null;
    if (!ask) return false;
    // What is typed counts, taken by the field or not.
    const typed = ask.field.input.value.trim();
    const hours = typed === '' ? NaN : Number(typed);
    if (!Number.isFinite(hours) || hours < 0 || hours > 24) { ask.why.textContent = 'Give the hours of the day, from 0 to 24.'; ask.field.input.focus(); return false; }
    stPlanAskClose();
    return stPlanSetDay({ planId: ask.planId, date: ask.date, hours });
  }
  const a = arg && typeof arg === 'object' ? arg : {};
  const date = stPlanDateOf(a.date);
  const plan = await stRecPlan(await stPlanIdFor(a));
  if (!plan || !date) return false;
  const refused = stDayRefusal(plan, date, '', { past: false });
  if (refused) return stPlanRefuse(refused);
  stPlanAskClose();
  const ui = _api.ui;
  const ask = { kind: 'hours', planId: plan.id, date, dialog: null, field: null, why: null };
  ask.dialog = ui.showDialog({
    id: 'study.plan.hours', title: `Hours on ${stHomeDate(date, { weekday: true })}`,
    primary: { label: 'Save', command: 'study.plan.changeHours', args: ['confirm'] },
    onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; if (ask.field) ask.field.dispose(); },
  });
  _stPlanAsk = ask;
  const box = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__hours' });
  ask.field = ui.createNumberField(box, { id: 'study.plan.day.hours', label: 'Hours for this day', value: stDayEffective(plan, date).hours, min: 0, max: 24, step: 0.5, unit: 'h' });
  ask.why = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  ask.field.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void _api.commands.executeCommand('study.plan.changeHours', 'confirm'); } });
  ask.field.input.focus();
  ask.field.input.select();
  return true;
}

/** Put a paper on a day: { planId, date, paperId } (0 takes it off); without a paper, he picks one of the subject's. A day that cannot take work is refused in words. */
async function stPlanPinPaper(arg) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const date = stPlanDateOf(a.date);
  const plan = await stRecPlan(await stPlanIdFor(a));
  if (!plan || !date) return null;
  let paperId = a.paperId;
  if (paperId === undefined || paperId === null || paperId === '') {
    const refused = stDayRefusal(plan, date, stPlanToday());
    if (refused) { stPlanRefuse(refused); return null; }
    const on = stDayEffective(plan, date).paperId;
    const papers = await stRecPapers(plan.subjectId);
    const pick = await _api.window.showQuickPick([
      ...papers.map((p) => ({ id: String(p.id), label: p.name, description: p.id === on ? 'On this day' : '' })),
      ...(on ? [{ id: '0', label: 'No paper', description: 'Take the paper off the day' }] : []),
    ], { placeholder: `Which paper on ${stHomeDate(date, { weekday: true })}?` });
    if (!pick || Array.isArray(pick)) return null;
    paperId = pick.id;
  }
  const r = await stRecPinPaper(plan.id, date, Number(paperId) || 0);
  if (r && r.refused) stPlanRefuse(r.refused);
  else if (r) stSay(Number(paperId) ? `The paper is on ${stHomeDate(date, { weekday: true })}, put there by you.` : `${stHomeDate(date, { weekday: true })} has no paper of yours.`);
  return r;
}

/** Lay the plan again for the exam date or hours he changed from `was`, and say so with Undo. Resolves whether it was. */
async function stPlanLayAgain(planId, was) {
  try {
    const r = await stRecSettingsLay(planId, was);
    if (!r) return false;
    const words = [`${r.exam ? `The exam is on ${stHomeDate(r.plan.exam, { weekday: true })}` : 'Your hours are changed'}, and the plan is laid again to ${r.exam ? 'it' : 'them'}.`, stPhaseWaitWords(r.relay.waiting)].filter(Boolean).join(' ');
    stSay(words);
    _api.ui.showUndoToast({ message: words, undo: async () => { await stPlanUndo({ planId }); } });
    return true;
  } catch (err) {
    if (stIsStopped(err)) return false;
    console.warn('[Study] the plan could not be laid again:', err && err.message);
    void _api.window.showInformationMessage('The change is saved, but the plan could not be laid again. Press Replan… to try again.');
    return false;
  }
}

/** Change a setting of the plan ({ planId, exam } or { planId, day: 'Mon', hours }): the plan is laid again for it. What cannot be is refused in words. Resolves false, true, or 'laid' (the plan was laid again, Undo on screen). */
async function stPlanSetting(arg, what) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const plan = await stRecPlan(await stPlanIdFor(a));
  if (!plan) return false;
  let change;
  let said;
  if (what === 'exam') {
    change = { exam: String(a.exam || '') };
    said = `The exam is on ${stHomeDate(stPlanDateOf(change.exam) || plan.exam, { weekday: true, year: true })}.`;
  } else if (what === 'timeoff') {
    // The calendar whose all-day events are time off ('' for none): one of those the calendar offers now.
    const id = String(a.calendarId || '');
    const cal = id ? (stCalendarChoices() || []).find((c) => c.id === id) : null;
    if (id && !cal) return stPlanRefuse('That calendar is not there. Turn on a calendar tool, or choose another.');
    change = { timeoffSource: id };
    said = cal ? `All-day events of ${cal.name} are time off. No task moved.` : 'No calendar is read as time off. No task moved.';
  } else {
    const i = ST_PLAN_WEEKDAYS.findIndex((d) => d.toLowerCase() === String(a.day || '').slice(0, 3).toLowerCase());
    const h = a.hours === '' || a.hours == null ? 0 : Number(a.hours);
    if (i < 0 || !Number.isFinite(h) || h < 0 || h > 24) return stPlanRefuse('Give a day of the week and its hours, from 0 to 24.');
    change = { studyDays: { ...plan.studyDays, [ST_PLAN_WEEKDAYS[i]]: h } };
    said = `${ST_PLAN_WEEKDAY_NAMES[i]}s have ${stHomeHours(h)}.`;
  }
  const was = what === 'timeoff' ? null : await stRecSettingsKeep(plan.id);
  const problem = await stRecPlanSet(plan.id, change).catch((err) => stSentence(stErrText(err)));
  if (problem) return stPlanRefuse(problem);
  stSay(said);
  return was && (await stPlanLayAgain(plan.id, was)) ? 'laid' : true;
}

/** The part of a plan a replan was asked for ({ from } or { day, to }, stReplanScoped), from a command's argument; null for all of it. */
function stPlanScopeOf(arg) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const day = stPlanDateOf(a.day); const to = stPlanDateOf(a.to); const from = stPlanDateOf(a.fromDate);
  return day && to ? { day, to } : from ? { from } : null;
}

/**
 * Replan…: the preview (what would move, task by task, from which day to
 * which); 'confirm' is its own button and does it. Asked for part of the
 * plan ({ fromDate }: that day and after; { day, to }: one day's tasks to
 * another day), the preview is of that part, and so is what its button does.
 */
async function stPlanReplan(arg) {
  if (arg === 'confirm') {
    const ask = _stPlanAsk && _stPlanAsk.kind === 'replan' ? _stPlanAsk : null;
    if (!ask || ask.busy) return 0;
    ask.busy = true;
    let moved = 0;
    try { moved = await stRecReplanApply(ask.planId, stPlanToday(), ask.scope); } catch (err) {
      ask.busy = false;
      if (_stPlanAsk === ask) ask.why.textContent = `The tasks could not be moved: ${stSentence(stErrText(err))} Nothing changed.`;
      return 0;
    }
    stPlanAskClose();
    const words = ask.relay ? 'The plan is laid again.' : `${moved} ${moved === 1 ? 'task' : 'tasks'} moved.`;
    stSay(`${words} Undo puts ${ask.relay || moved === 1 ? 'it' : 'them'} back.`);
    // Undo is offered where he is: on the Plan page he asked from, else as a toast.
    if (moved) _api.ui.showUndoToast({ message: words, undo: async () => { await stPlanUndo({ planId: ask.planId }); } });
    return moved;
  }
  const planId = await stPlanIdFor(arg);
  const scope = stPlanScopeOf(arg);
  const p = planId ? await stRecReplanPreview(planId, stPlanToday(), scope) : null;
  if (p) p.plan.studied = await stRecStudied(p.plan);
  if (!p) return false;
  if (p.relay) return stPlanRelayAsk(p, arg);
  const ui = _api.ui;
  const one = !!(scope && scope.day);
  const lines = stReplanLines(p.moves);
  const n = lines.length;
  const left = p.noHours ? ` ${stReplanLeftWords(p)}` : '';
  // A week still over after it, and why (everything there his, or no room elsewhere), in words.
  const stays = p.noHours || one ? '' : stReplanOverWords(p.plan, p.tasks, p.moves, stPlanToday()).map((w) => ` ${w}`).join('');
  stPlanAskClose();
  const ask = { kind: 'replan', planId, scope, dialog: null, busy: false, why: null };
  ask.dialog = ui.showDialog({
    id: 'study.plan.replan', title: one ? 'Move Tasks' : 'Replan',
    description: stPlanReplanWords(p, scope, n) + left + stays,
    ...(n ? { primary: { label: one ? 'Move Tasks' : 'Replan', icon: one ? 'calendar-check' : 'refresh-cw', command: 'study.plan.replan', args: ['confirm'] } } : {}),
    onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; },
  });
  _stPlanAsk = ask;
  if (n) {
    const papers = await stRecPapers(p.plan.subjectId, { removed: true });
    stPlanMovesList(ask.dialog.body, lines, p.moves, papers, 'Tasks that would move');
  }
  ask.why = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  if (arg && typeof arg === 'object' && arg.from === 'chat') stAskKeysOnCancel(ask.dialog, 'study.plan.replan');
  return true;
}

/** Replan…'s preview of a plan laid again: what came back, whether the hours hold it, and the weeks as they would be. */
function stPlanRelayAsk(p, arg) {
  const ui = _api.ui;
  const r = p.relay; const today = stPlanToday();
  stPlanAskClose();
  const ask = { kind: 'replan', relay: true, planId: p.plan.id, scope: null, dialog: null, busy: false, why: null };
  const words = [r.missed ? `${stLayN(r.missed, 'task')} you missed ${r.missed === 1 ? 'is' : 'are'} back on the days ahead.` : 'What is left is laid again on the days ahead.',
    stPhaseWaitWords(r.waiting)].filter(Boolean).join(' ');
  ask.dialog = ui.showDialog({ id: 'study.plan.replan', title: 'Replan', wide: true, description: words, primary: { label: 'Replan', icon: 'refresh-cw', command: 'study.plan.replan', args: ['confirm'] }, onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; } });
  _stPlanAsk = ask;
  const drop = new Set(r.drop);
  const to = new Map(r.moved.map((m) => [m.id, m.to]));
  const tasks = [...p.tasks.filter((t) => t.date && !drop.has(t.id)).map((t) => ({ ...t, date: to.get(t.id) || t.date })), ...r.tasks.map((t, i) => ({ ...t, id: -1 - i, minutesPlanned: t.minutes, status: 'todo', placedBy: 'study' }))];
  const block = (parent, className, m = {}) => ui.createBlock(parent, m.tag || 'div', { className, ...(m.text !== undefined ? { text: m.text } : {}), ...(m.attrs ? { attrs: m.attrs } : {}) });
  const host = block(ask.dialog.body, 'st-ask__previewweeks', { attrs: { role: 'region', 'aria-label': 'The plan as it would be', tabindex: '0' } });
  stPlanWeekRows(host, { ui, block }, stPlanWeeks(p.plan, tasks, today).filter((w) => w.sunday >= today), { fill: true });
  ask.why = block(ask.dialog.body, 'st-ask__why', { attrs: { role: 'alert' } });
  if (arg && typeof arg === 'object' && arg.from === 'chat') stAskKeysOnCancel(ask.dialog, 'study.plan.replan');
  return true;
}

/** What a replan's preview says over its list: how many of Study's tasks would move and where, and that nothing has changed yet. */
function stPlanReplanWords(p, scope, n) {
  const some = n === 1 ? 'one of its own tasks' : `${n} of its own tasks`;
  const yours = 'Nothing you placed, pinned or ticked moves, and nothing changes until you press';
  if (scope && scope.day) {
    const from = stHomeDate(scope.day, { weekday: true }); const to = stHomeDate(scope.to, { weekday: true });
    if (!n) return `Nothing to move. No task Study placed on ${from} is still to do; what you placed stays yours.`;
    const over = p.over > 0 ? ` ${to} would then hold ${stHoursFigure(p.over)} more than its hours.` : '';
    return `Study would move ${some} from ${from} to ${to}. ${yours} Move Tasks.${over}`;
  }
  if (scope && scope.from) {
    const from = stHomeDate(scope.from, { weekday: true });
    return n ? `Study would move ${some}, of ${from} and after, to days of the plan that have room, in plan order. Tasks before that day stay. ${yours} Replan.`
      : `Nothing to move. Every task Study placed on ${from} or after is on a day with room for it; what you placed stays yours.`;
  }
  if (!n && p.plan && stPlanToday() >= p.plan.exam) return `The exam was on ${stHomeDate(p.plan.exam)}, so there is no day left to plan. Change its date in Plan Settings to go on.`;
  return n ? `Study would move ${some} to days of the plan that have room, in plan order. ${yours} Replan.`
    : 'Nothing to move. Every task Study placed is on a day with room for it; what you placed stays yours.';
}

/** The tasks a change would move, one a line: its words (and paper) and from which day to which. A long list scrolls; the keys reach it. */
function stPlanMovesList(body, lines, moves, papers, label) {
  const ui = _api.ui;
  const paperOf = new Map(moves.map((m) => [m.id, ((papers || []).find((x) => x.id === Number(m.paperId)) || {}).name || '']));
  const list = ui.createBlock(body, 'div', { className: 'st-plan__moves', attrs: { role: 'list', 'aria-label': label, tabindex: '0' } });
  for (const l of lines) {
    const row = ui.createBlock(list, 'div', { className: 'st-plan__move', attrs: { role: 'listitem' } });
    const paper = paperOf.get(l.id);
    ui.createBlock(row, 'div', { className: 'st-plan__movewords', text: paper && !l.title.includes(paper) ? `${l.title} (${paper})` : l.title });
    ui.createBlock(row, 'div', { className: 'st-plan__movedays', text: `From ${l.from} to ${l.to}` });
  }
  return list;
}

/** Undo the last Replan (or break that moved tasks): every task back where it was; said where he is. */
async function stPlanUndo(arg) {
  const id = await stPlanIdFor(arg);
  if (!id) return null;
  const what = await stRecUndoOf(id);
  const n = await stRecReplanUndo(id);
  // Said where he looks, by what it was: an Undo can take time off with it.
  void _api.window.showInformationMessage(n ? `Undone: ${what ? what.label : 'the last change'}. The plan is as it was before it.` : 'Nothing to undo.');
  stSay(n ? `${n} ${n === 1 ? 'task' : 'tasks'} put back where ${n === 1 ? 'it was' : 'they were'}.` : 'Nothing to undo.');
  return n;
}

/** A labelled text field of a dialog: its words over a kit input. Returns { field, input }. */
function stAskField(body, { id, label, placeholder = '', value = '' }) {
  const ui = _api.ui;
  const box = ui.createBlock(body, 'div', { className: 'st-ask__field' });
  ui.createBlock(box, 'span', { className: 'st-ask__label', text: label, attrs: { 'aria-hidden': 'true' } });
  const field = ui.createInput(box, { id, label, placeholder, value });
  return { field, input: field.element.matches('input') ? field.element : field.element.querySelector('input') };
}

/** A labelled date field of a dialog (the kit's): its words over it. */
function stAskDate(body, o) {
  const box = _api.ui.createBlock(body, 'div', { className: 'st-ask__field' });
  _api.ui.createBlock(box, 'span', { className: 'st-ask__label', text: o.label, attrs: { 'aria-hidden': 'true' } });
  return _api.ui.createDateField(box, o);
}

/** Say what is wrong in a dialog's alert line, and mark the field it is about (`fields`: name → input). */
function stAskRefuse(ask, problem) {
  for (const input of Object.values(ask.inputs)) input.removeAttribute('aria-invalid');
  ask.why.textContent = problem.words;
  const input = ask.inputs[problem.field];
  if (input) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
}

/**
 * Enter in a text field of a dialog (its name) runs its main button's
 * command, as a one-line form does. Enter in a number field only takes the
 * number (the kit's number field, as Plan's hours teach): the form is not
 * sent from half its week.
 */
function stAskEnter(ask, command) {
  ask.dialog.body.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !e.target || e.target.tagName !== 'INPUT') return;
    if (e.target.type === 'number' || e.target.closest('.px-number-field')) return;
    e.preventDefault();
    void _api.commands.executeCommand(command, 'confirm');
  });
}

/**
 * Add Break…: a name and its first and last day (the kit's date fields, on
 * the day shown to begin with), and under them where Study's own tasks on
 * those days would go, before anything is saved. Given { planId, name,
 * start, end } (and `moves: true` to move them), the break is added without
 * the dialog; with `ask: true` too, the dialog opens with them filled in,
 * for him to check (the assistant asks so). 'confirm' is the dialog's own button: a break that cannot be is
 * refused in words and the dialog stays; a write that fails is said there.
 */
async function stPlanAddBreak(arg) {
  if (arg === 'confirm') {
    const ask = _stPlanAsk && _stPlanAsk.kind === 'break' ? _stPlanAsk : null;
    if (!ask || ask.busy) return 0;
    ask.busy = true;
    const draft = stPlanBreakDraft(ask);
    const plan = await stRecPlan(ask.planId);
    const problem = stBreakProblem(draft, plan);
    if (problem.words) { ask.busy = false; stAskRefuse(ask, problem); return 0; }
    let id = 0;
    try { id = await stRecBreakAdd(ask.planId, draft, { moves: true }); } catch (err) {
      ask.busy = false;
      if (_stPlanAsk === ask) ask.why.textContent = `The time off could not be saved: ${stSentence(stErrText(err))} Nothing changed.`;
      return 0;
    }
    if (!id) { ask.busy = false; ask.why.textContent = 'The time off could not be saved. Nothing changed.'; return 0; }
    stPlanAskClose();
    const words = `${stBreakOf(draft).name}: ${stBreakSpanWords(stBreakOf(draft).start, stBreakOf(draft).end)} off${ask.relay ? ', and the plan laid again around it' : ask.moving ? `; ${ask.moving} ${ask.moving === 1 ? 'task' : 'tasks'} moved` : ''}.`;
    stSay(words);
    if (ask.moving) _api.ui.showUndoToast({ message: words, undo: async () => { await stPlanUndo({ planId: ask.planId }); } });
    return id;
  }
  const planId = await stPlanIdFor(arg);
  const plan = planId ? await stRecPlan(planId) : null;
  if (!plan) return 0;
  const filled = arg && typeof arg === 'object' && arg.ask ? stBreakOf(arg) : null;
  if (arg && typeof arg === 'object' && (arg.start || arg.end) && !arg.ask) {
    const problem = stBreakProblem(arg, plan).words;
    if (problem) { stPlanRefuse(problem); return 0; }
    return stRecBreakAdd(plan.id, arg, { moves: !!arg.moves });
  }
  const ui = _api.ui;
  const today = stPlanToday();
  const first = (filled && filled.start) || stPlanDateOf(arg && typeof arg === 'object' ? arg.date : '') || (today > plan.start ? today : plan.start);
  const last = (filled && filled.end) || first;
  stPlanAskClose();
  const ask = { kind: 'break', planId: plan.id, dialog: null, busy: false, fields: {}, inputs: {}, why: null, moving: 0, tasks: await stRecTasksBetween(plan.id), papers: await stRecPapers(plan.subjectId, { removed: true }) };
  ask.dialog = ui.showDialog({
    id: 'study.plan.break', title: 'Add Time Off', form: true,
    description: 'Days you will not study: a trip, a holiday.',
    primary: { label: 'Add', icon: 'plus', command: 'study.plan.addBreak', args: ['confirm'] },
    onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; clearTimeout(ask.timer); },
  });
  _stPlanAsk = ask;
  const body = ask.dialog.body; ask.lastTouched = !!(filled && filled.end);
  const name = stAskField(body, { id: 'study.plan.break.name', label: 'Name', placeholder: 'A trip, a holiday', value: filled && arg.name ? filled.name : '' });
  ask.fields.name = name.field;
  ask.inputs.name = name.input;
  const update = () => { clearTimeout(ask.timer); ask.timer = setTimeout(() => stPlanBreakPreview(ask, plan, today), 80); };
  name.input.addEventListener('input', update);
  for (const [key, label] of [['start', 'First day'], ['end', 'Last day']]) {
    ask.fields[key] = stAskDate(body, { id: `study.plan.break.${key}`, label, value: key === 'end' ? last : first, prefill: first, onChange: () => { if (key === 'start') stDatesFollow(ask.fields, ask.lastTouched); else ask.lastTouched = true; ask.why.textContent = ''; update(); } });
    ask.inputs[key] = ask.fields[key].element;
  }
  ask.why = ui.createBlock(body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  ask.preview = ui.createBlock(body, 'div', { className: 'st-ask__preview', attrs: { role: 'region', 'aria-label': 'What the break would move' } });
  stAskEnter(ask, 'study.plan.addBreak');
  stPlanBreakPreview(ask, plan, today);
  if (!(arg && typeof arg === 'object' && arg.from === 'chat' && stAskKeysOnCancel(ask.dialog, 'study.plan.break'))) ask.inputs.name.focus();
  return true;
}

/** A first day put after the last takes the last with it: one day until he says more. */
function stDatesFollow(fields, touched = true) {
  const a = fields.start && fields.start.value; const b = fields.end && fields.end.value;
  if (a && b && (b < a || !touched)) fields.end.value = a;
}

const stPlanBreakDraft = (ask) => ({ name: ask.fields.name.value, start: ask.fields.start.value, end: ask.fields.end.value });

/** Under Add Break's fields: where Study's own tasks on its days would go, what stays, and what has no day to go to. Nothing is saved. */
async function stPlanBreakPreview(ask, plan, today) {
  if (_stPlanAsk !== ask) return;
  const ui = _api.ui;
  ask.preview.replaceChildren();
  const draft = stPlanBreakDraft(ask);
  const problem = stBreakProblem(draft, plan);
  if (problem.words) { ask.moving = 0; ui.createBlock(ask.preview, 'div', { className: 'st-ask__previewwords', text: problem.field === 'end' || problem.field === 'start' ? problem.words : 'Choose the first and last day off.' }); return; }
  const r = stBreakMoves(plan, ask.tasks, draft, today);
  const turn = (ask.turn = (ask.turn || 0) + 1);
  const relay = await stBreakRelay(plan, ask.tasks, stBreakOf(draft), today);
  if (_stPlanAsk !== ask || turn !== ask.turn) return;
  ask.preview.replaceChildren();
  ask.moving = r.moves.length;
  ask.relay = !!relay;
  if (relay) {
    ui.createBlock(ask.preview, 'div', { className: 'st-ask__previewwords', text: ['The plan is laid again around those days.', stPhaseWaitWords(relay.waiting), stBreakStayWords(r.stay.filter((t) => t.kind !== 'campaign'))].filter(Boolean).join(' '), attrs: { role: 'status' } });
    return;
  }
  const words = [r.moves.length ? (r.moves.length === 1 ? 'One of Study\'s tasks goes to another day:' : `${r.moves.length} of Study's tasks go to other days:`) : 'No task of Study\'s is on those days; nothing moves.', stBreakStayWords(r.stay), r.noHours ? stReplanLeftWords(r) : ''].filter(Boolean).join(' ');
  ui.createBlock(ask.preview, 'div', { className: 'st-ask__previewwords', text: words, attrs: { role: 'status' } });
  if (r.moves.length) stPlanMovesList(ask.preview, stReplanLines(r.moves), r.moves, ask.papers, 'Tasks the break would move');
}

/**
 * Move Its Tasks…: days off his calendar gives move nothing by themselves;
 * this shows where Study's own tasks on them would go (his stay), and
 * 'confirm' (its own button) moves them, with Undo. { planId, breakId }.
 */
async function stPlanMoveBreakTasks(arg) {
  if (arg === 'confirm') {
    const ask = _stPlanAsk && _stPlanAsk.kind === 'breakMoves' ? _stPlanAsk : null;
    if (!ask || ask.busy) return 0;
    ask.busy = true;
    let moved = 0;
    try { moved = await stRecBreakMovesApply(ask.planId, ask.breakId); } catch (err) {
      ask.busy = false;
      if (_stPlanAsk === ask) ask.why.textContent = `The tasks could not be moved: ${stSentence(stErrText(err))} Nothing changed.`;
      return 0;
    }
    stPlanAskClose();
    const words = ask.relay ? 'The plan is laid again.' : `${moved} ${moved === 1 ? 'task' : 'tasks'} moved.`;
    stSay(`${words} Undo puts ${ask.relay || moved === 1 ? 'it' : 'them'} back.`);
    if (moved) _api.ui.showUndoToast({ message: words, undo: async () => { await stPlanUndo({ planId: ask.planId }); } });
    return moved;
  }
  const a = arg && typeof arg === 'object' ? arg : {};
  const planId = await stPlanIdFor(a);
  const plan = planId ? await stRecPlan(planId) : null;
  const b = plan ? plan.breaks.find((x) => String(x.id) === String(a.breakId)) : null;
  if (!b) return stPlanRefuse('Those days off are no longer in the calendar.');
  const today = stPlanToday();
  const tasks = await stRecTasksBetween(plan.id);
  const r = stBreakMoves(plan, tasks, b, today);
  const relay = await stBreakRelay(plan, tasks, b, today);
  const n = r.moves.length;
  const ui = _api.ui;
  stPlanAskClose();
  const ask = { kind: 'breakMoves', relay: !!relay, planId: plan.id, breakId: b.id, dialog: null, busy: false, why: null };
  const off = `${b.name || 'Time off'} (${stBreakSpanWords(b.start, b.end)}) is time off in ${b.calendar || 'your calendar'}.`;
  ask.dialog = ui.showDialog({
    id: 'study.plan.breakMoves', title: 'Move Its Tasks',
    description: relay ? [off, 'The plan is laid again around those days when you press Move Tasks.', stPhaseWaitWords(relay.waiting), stBreakStayWords(r.stay)].filter(Boolean).join(' ') : n
      ? `${off} Study would move ${n === 1 ? 'one of its own tasks' : `${n} of its own tasks`} on those days to days of the plan that have room, as shown. Nothing changes until you press Move Tasks. ${stBreakStayWords(r.stay)}${r.noHours ? ` ${stReplanLeftWords(r)}` : ''}`.trim()
      : `${off} No task of Study's on those days can move. ${stBreakStayWords(r.stay)}`.trim(),
    ...(n ? { primary: { label: 'Move Tasks', icon: 'calendar-check', command: 'study.plan.moveBreakTasks', args: ['confirm'] } } : {}),
    onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; },
  });
  _stPlanAsk = ask;
  if (n && !relay) stPlanMovesList(ask.dialog.body, stReplanLines(r.moves), r.moves, await stRecPapers(plan.subjectId, { removed: true }), 'Tasks that would move');
  ask.why = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  return true;
}

/** Remove a break: its days have their hours again (no task moves). Said, with Undo for a moment. */
async function stPlanRemoveBreak(id) {
  const kept = await stRecBreakKeep(id);
  if (!kept) return false;
  if (!(await stRecBreakRemove(kept.id))) return false;
  const name = kept.name || 'Time off';
  stSay(`${name} removed. Its days have their hours again.`);
  _api.ui.showUndoToast({ message: `${name} removed`, undo: async () => { if (await stRecBreakRestore(kept)) stSay(`${name} is back.`); } });
  return true;
}

function registerPlan(context) {
  const cmds = [
    ['study.openPlan', (arg) => stCmdOpenPlan(arg)],
    ['study.plan.showWeek', (n, key) => { const pane = stPlanPane(key); return pane ? pane.toggleWeek(Number(n) || 0) : undefined; }],
    ['study.plan.showPast', (key) => { const pane = stPlanPane(key); return pane ? pane.togglePast() : undefined; }],
    ['study.plan.replan', (arg) => stPlanReplan(arg)],
    ['study.plan.undo', (arg) => stPlanUndo(arg)],
    ['study.plan.setDay', (arg) => stPlanSetDay(arg)],
    ['study.plan.pinPaper', (arg) => stPlanPinPaper(arg)],
    ['study.plan.changeHours', (arg) => stPlanChangeHours(arg)],
    ['study.plan.dayMenu', (key) => { const pane = stPlanPane(key); return pane ? pane.dayMenu() : undefined; }],
    ['study.plan.breakMenu', (id, key) => { const pane = stPlanPane(key); return pane ? pane.breakMenu(id) : undefined; }],
    ['study.plan.addBreak', (arg) => stPlanAddBreak(arg)],
    ['study.plan.removeBreak', (id) => (Number(id) ? stPlanRemoveBreak(Number(id)) : undefined)],
    ['study.plan.setExam', async (arg) => !!(await stPlanSetting(arg, 'exam'))],
    ['study.plan.setWeekday', async (arg) => !!(await stPlanSetting(arg, 'weekday'))],
    ['study.plan.setTimeOff', (arg) => stPlanSetting(arg, 'timeoff')],
    ['study.plan.moveBreakTasks', (arg) => stPlanMoveBreakTasks(arg)],
    ['study.plan.settings', (arg) => stPlanSettings(arg)],
  ];
  for (const [id, handler] of cmds) context.subscriptions.push(_api.commands.registerCommand(id, handler));
  // Study turned off: a dialog of Plan's goes with it.
  context.subscriptions.push({ dispose: () => { stPlanAskClose(); stNewPlanAskClose(); _stPlanPanes.clear(); } });
}
