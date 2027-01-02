// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 61c: A DAY'S TASKS — the rows Home and Plan both draw
// ═══════════════════════════════════════════════════════════════════════════════
//
// One task a row: its tick, its words, its minutes (said as text, a field
// only while he changes them), Start when its work can be opened, and More
// Actions, by its button or a right-click (Open, Change Minutes, Move Up, Move Down, Move to Today, Move to
// Tomorrow, Move to…, Remove). He puts the rows in his own order by the grip,
// Alt+Arrow or the menu, and a task on another day by dragging its words onto
// a day of a strip (any `.px-day-strip__day` inside `drops`), or by Move to….
// Add Task's form opens under the rows. Home (61-home.js) and Plan
// (66-plan.js) each make one of these for the day they show, so a task is
// the same row and does the same things wherever it is listed.
//
// Everything is written through the record (21-record.js); what he places is
// his. A view belongs to its pane: its buttons name it (the view's key rides
// in their command's arguments), and a command run without one (the keys, the
// assistant) goes to the pane that has the focus, else to the one on screen
// that lists the task.

/** The task lists drawn now, in the order they were made. */
const _stTaskViews = [];
let _stTaskViewSeq = 0;

/** The list a command is for: the one named by `key`, else the one in the pane with the focus, else the last one on screen (that lists `taskId`, when one is given). */
function stTaskView(key, taskId) {
  const live = _stTaskViews.filter((v) => v.pane.isConnected);
  const named = key ? live.find((v) => v.key === Number(key)) : null;
  if (named) return named;
  const holds = (v) => !taskId || v.holds(Number(taskId));
  const focused = live.find((v) => v.pane.contains(document.activeElement));
  if (focused && holds(focused)) return focused;
  const fit = live.filter(holds);
  return fit.filter((v) => v.pane.getClientRects().length > 0).pop() || fit.pop() || null;
}

/** The days a task can be sent to: from today to the day before the exam, its own day left out; each named with its weekday. */
function stTaskMoveDays(plan, task, today) {
  const out = [];
  const end = plan && plan.exam ? plan.exam : stPlanAddDays(today, 14);
  for (let d = today; d < end && out.length < 400; d = stPlanAddDays(d, 1)) {
    if (d === task.date) continue;
    const eff = plan ? stDayEffective(plan, d) : null;
    const near = stPlanDaysBetween(today, d);
    const name = stHomeDate(d, { weekday: true });
    out.push({ id: d, label: near === 0 ? `Today, ${name}` : near === 1 ? `Tomorrow, ${name}` : name, description: eff ? (eff.off ? (eff.breakName ? `Day off, ${eff.breakName}` : 'Day off') : `${stHomeHours(eff.hours)} planned`) : '' });
  }
  return out;
}

// ── What Home and Plan share as pages of the record ─────────────────────────

/**
 * A page drawn from the record: `read` now, and again whenever the record,
 * Study's data or a tool's report changes (one read at a time; a change that
 * comes during a read is read after it), and at each new day (`newDay` first).
 * What `read` gives goes to `drawn`; nothing when it gives null. Returns {
 * load, schedule(ms) }.
 */
function stRecordPage(ctx, read, drawn, newDay) {
  let timer = 0;
  let loading = false;
  let again = false;
  const load = async () => {
    if (loading) { again = true; return; }
    loading = true;
    try {
      do {
        again = false;
        const next = await read().catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the record could not be read:', err && err.message); return null; });
        if (ctx.disposed()) return;
        if (next) drawn(next);
      } while (again && !ctx.disposed());
    } finally { loading = false; }
  };
  const schedule = (delay = 40) => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!ctx.disposed()) void load(); }, delay);
  };
  const offs = [onRecordChanged(() => schedule()), onDataChanged(() => schedule()), bus.on('progress', () => schedule()), stAtEachNewDay(() => { if (newDay) newDay(); schedule(0); })];
  ctx.add({ dispose: () => { clearTimeout(timer); for (const off of offs) stOff(off); } });
  return { load, schedule };
}

/** A page header drawn again in `head` by `draw`: the keys stay on its title when they were there. */
function stHeadRedraw(head, draw) {
  const a = document.activeElement;
  const onTitle = !!a && a.classList.contains('px-page-header__title') && head.contains(a);
  head.replaceChildren();
  draw();
  const t = onTitle ? head.querySelector('.px-page-header__title') : null;
  if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); }
}

/** The reading left from a day before that today's first reading goes on from: it comes first. Null when there is none. */
function stHomeBefore(st) {
  const next = stHomeRows(st.tasks || []).find((r) => !r.done);
  return next && st.shown === st.today ? stReadBefore(next.task, st.carried || []) : null;
}
/** The reading of a task's paper, of `tasks` not ticked and of days before, with pages ahead of its own. */
function stReadBefore(task, tasks) {
  if (!task || !Number(task.paperId)) return null;
  return tasks.filter((t) => t.kind === 'read' && t.date && t.date < task.date && !stDayTaskDone(t) && Number(t.paperId) === Number(task.paperId) && (task.kind !== 'read' || Number(t.from) < Number(task.from)))
    .sort((a, b) => a.from - b.from)[0] || null;
}

/** How many of the tasks left from the days before are listed until he asks for all. */
const ST_CARRIED_FEW = 4;

/**
 * The rows of one day. `o`: { pane (the page's root), card (the region the
 * rows are in: the focus is kept inside it), list, formHost, drops (where the
 * day strips are), state: () => ({ plan, papers, today, shown, tasks, has:
 * (task) => what stHomeCanOpen asks }) or null while nothing is read, say
 * (words for a screen reader), redraw (ask the page to draw again), later
 * (ms: ask it again after a while), carryList (where the tasks left from
 * the days before are listed, when the page has them; then `state` gives them
 * as `carried`), carriedWords ((task, state) => what stands at the end of such
 * a row; the day it was left on when not given) }.
 */
function stTaskRows(ctx, o) {
  const ui = _api.ui;
  const block = (parent, className, more = {}) => ui.createBlock(parent, more.tag || 'div', { className, ...(more.text !== undefined ? { text: more.text } : {}), ...(more.attrs ? { attrs: more.attrs } : {}) });
  const { card, list, formHost, carryList = null } = o;
  const key = ++_stTaskViewSeq;
  const run = (command, ...args) => void _api.commands.executeCommand(command, ...args);
  const rowsOf = () => Array.from(list.children).filter((n) => n.classList.contains('st-home__task'));
  const keys = new Map();
  const part = (name, k, draw) => { const s = JSON.stringify(k); if (keys.get(name) === s) return; keys.set(name, s); draw(); };
  let form = null;
  /** The minutes field while he types in one row's: { id, field, button, was, off }; null when none is open. */
  let editing = null;
  /** A pointer is down on the card: its rows are not drawn over until it is let go, so the press lands on what it began on. */
  let held = false;
  /** All of the tasks left from the days before are listed, not the first few. */
  let allCarried = false;

  const reorder = ui.makeReorderable(list, {
    rows: rowsOf,
    handle: (row) => row.querySelector('.st-home__grip'),
    nameOf: (row) => row.getAttribute('data-name') || 'Task',
    onMove: (from, to) => { const row = rowsOf()[from]; if (row) run('study.home.reorderTask', Number(row.getAttribute('data-task-id')), { to }); },
    // By its grip a row goes to a day as well as up and down its list.
    elsewhere: (row, e, drop) => { const d = e ? dayAt(e.clientX, e.clientY) : null; markDay(drop ? null : d); if (d && drop) dropOn(row, d); return !!d; },
  });

  const focusKey = () => { const a = document.activeElement; const k = a && card.contains(a) ? a.closest('[data-st-key]') : null; return k ? k.getAttribute('data-st-key') : ''; };
  const focusOn = (k) => {
    const n = k ? card.querySelector(`[data-st-key="${k}"]`) : null;
    if (!n) return false;
    (n.matches('button, input') ? n : n.querySelector('input, button') || n).focus();
    return true;
  };

  // ── A row's minutes: said as text, a field only while he changes them ──
  const minutesButton = (taskId) => list.querySelector(`[data-st-key="min:${taskId}"]`);
  const sayMinutes = (button, minutes) => {
    const w = stHomeMinutesWords(minutes);
    const words = button.firstElementChild;
    if (words && words.textContent !== w.text) words.textContent = w.text;
    button.setAttribute('aria-label', w.label);
  };
  /** Take the field away without reading it: its row is about to be drawn again. */
  const dropMinutes = () => { const e = editing; if (!e) return; editing = null; e.off(); e.field.dispose(); };
  /** Close the field: 'commit' takes what was typed, 'cancel' leaves the minutes; `refocus` puts the keys back on the minutes. */
  const closeMinutes = (how, refocus) => {
    const e = editing;
    if (!e) return;
    editing = null;
    e.off();
    const typed = e.field.input.value.trim();
    const n = typed === '' ? 0 : Number(typed);
    const take = how === 'commit' && Number.isFinite(n) && n >= 0 && n <= 1440 && Math.round(n) !== e.was;
    e.field.dispose();
    e.button.hidden = false;
    if (take) {
      // Said at once, in place: the row is not drawn again for it, so a press that follows lands where it was aimed.
      sayMinutes(e.button, n);
      keys.set('mins', '');
      run('study.home.taskMinutes', e.id, Math.round(n));
    }
    if (refocus && e.button.isConnected) e.button.focus();
  };
  const editMinutes = (taskId, { focus = true } = {}) => {
    const st = o.state();
    const button = minutesButton(taskId);
    const row = button ? button.closest('.st-home__task') : null;
    const r = st ? stHomeRows(st.tasks).find((x) => x.task.id === taskId) : null;
    if (!button || !row || !r) return false;
    if (editing && editing.id === taskId) { if (focus) editing.field.focus(); return true; }
    closeMinutes('commit', false);
    const field = ui.createNumberField(null, {
      id: `study.home.minutes.${taskId}`, label: `Minutes for ${r.task.title}`, value: r.minutes, min: 0, max: 1440, step: 5, unit: 'min',
      hint: r.done ? 'The minutes it took. Enter sets them, Escape leaves them.' : 'The minutes it is planned at. Enter sets them, Escape leaves them.',
      onSubmit: () => closeMinutes('commit', true),
    });
    field.element.classList.add('st-home__mins');
    row.insertBefore(field.element, button);
    button.hidden = true;
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMinutes('cancel', true); } };
    const onBlur = () => { if (editing && editing.field === field) closeMinutes('commit', false); };
    field.input.addEventListener('keydown', onKey);
    field.input.addEventListener('blur', onBlur);
    editing = { id: taskId, field, button, was: r.minutes, off: () => { field.input.removeEventListener('keydown', onKey); field.input.removeEventListener('blur', onBlur); } };
    if (focus) field.focus();
    return true;
  };

  /** The row the focus was in when the rows are drawn again, and its place: when it is gone, the focus goes to its neighbour. */
  const heldRow = () => { const a = document.activeElement; const r = a && list.contains(a) ? a.closest('.st-home__task') : null; return r ? rowsOf().indexOf(r) : -1; };
  const focusNeighbour = (at) => {
    const rows = rowsOf();
    const row = rows[Math.min(at, rows.length - 1)];
    const to = row ? row.querySelector('.st-home__tick') : null;
    if (to) { to.focus(); return true; }
    return focusOn('add');
  };

  /** One task's row in `host`. `from`: the day it was left on, for one from the days before: it stands where the minutes and Start would. */
  const drawRow = (host, r, st, from = '') => {
    const t = r.task;
    // A task that goes from one list to the other is in both for a moment, and no two controls may share an id.
    const ids = from ? 'study.home.left' : 'study.home';
    // One left from before has its Start too; it is the main one when today's reading goes on from it.
    const startKind = from ? (r.done || !stHomeCanOpen(t, st.has(t)) ? '' : stHomeBefore(st) === t ? 'primary' : 'secondary') : stHomeStartKind(stHomeBefore(st) ? { ...r, next: false } : r, stHomeCanOpen(t, st.has(t)));
    const row = block(host, `st-home__task${r.done ? ' st-home__task--done' : ''}`, { attrs: { role: 'listitem', 'data-task-id': String(t.id), 'data-name': t.title } });
    block(row, 'st-home__grip', { tag: 'span', attrs: { 'aria-hidden': 'true' } });
    const tick = ui.createIconButton(row, { id: `${ids}.tick.${t.id}`, icon: r.done ? 'circle-check' : 'circle', title: t.title, size: 'sm', command: 'study.home.tickTask', args: [t.id] });
    tick.setAttribute('aria-pressed', r.done ? 'true' : 'false');
    tick.classList.add('st-home__tick');
    tick.setAttribute('data-st-key', `tick:${t.id}`);
    block(row, 'st-home__words', { tag: 'span', text: t.title });
    if (from) block(row, 'st-home__from', { tag: 'span', text: from });
    else {
      // The minutes as text; pressing them (or Change Minutes in the row's menu) shows the field.
      const mins = ui.createRecord(row, { id: `study.home.minutes.show.${t.id}`, label: stHomeMinutesWords(r.minutes).text, title: r.done ? `The minutes "${t.title}" took. Press to change them.` : `The minutes "${t.title}" is planned at. Press to change them.`, className: 'st-home__minsbtn', command: 'study.home.taskMinutes', args: [t.id, null, key] });
      block(mins, '', { tag: 'span' });
      mins.setAttribute('data-st-key', `min:${t.id}`);
      sayMinutes(mins, r.minutes);
    }
    if (startKind) {
      const go = ui.createButton(row, { id: `${ids}.start.${t.id}`, label: 'Start', icon: 'play', kind: startKind, size: 'sm', title: `Start a session on "${t.title}": its material opens with the timer over it.`, command: 'study.home.openTask', args: [t.id] });
      go.setAttribute('aria-label', `Start: ${t.title}`);
      go.setAttribute('data-st-key', `start:${t.id}`);
    }
    const more = ui.createIconButton(row, { id: `${ids}.more.${t.id}`, icon: 'ellipsis', title: `More Actions: ${t.title}`, size: 'sm', command: 'study.home.taskMenu', args: [t.id, key] });
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('data-st-key', `more:${t.id}`);
  };

  /** The tasks left from the days before, each with its day. */
  const drawCarried = (st) => {
    const heldKey = carryList.contains(document.activeElement) ? focusKey() : '';
    const at = heldKey ? [...carryList.children].findIndex((n) => n.contains(document.activeElement)) : -1;
    carryList.replaceChildren();
    // The oldest first, in the order it was to be done.
    const left = [...st.carried].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (Number(a.ord) || 0) - (Number(b.ord) || 0) || a.id - b.id)).map((task) => ({ task, done: false, minutes: Math.round(stDayMinutesOf(task)), next: false })); const few = allCarried || left.length <= ST_CARRIED_FEW + 2 ? left : left.slice(0, ST_CARRIED_FEW);
    for (const r of few) drawRow(carryList, r, st, o.carriedWords ? o.carriedWords(r.task, st) : r.task.date === stPlanAddDays(st.today, -1) ? 'Yesterday' : stHomeDate(r.task.date));
    if (few.length < left.length) {
      const row = block(carryList, 'st-home__carriedall', { attrs: { role: 'listitem' } });
      ui.createButton(row, { id: `study.home.left.all.${key}`, label: `All ${left.length}`, title: 'Show all of them.', icon: 'chevron-down', kind: 'ghost', size: 'sm', command: 'study.home.showLeft', args: [key] }).setAttribute('data-st-key', 'leftall');
    }
    if (!heldKey || focusOn(heldKey)) return;
    const next = carryList.children[Math.min(at, carryList.children.length - 1)];
    const to = next ? next.querySelector('.st-home__tick') : null;
    if (to) to.focus(); else focusOn('add');
  };

  const drawList = (st, rows) => {
    const heldKey = focusKey();
    const heldAt = heldRow();
    // A minutes field open and untouched when the rows are drawn again is opened again on its row (the keys with it when they were in it).
    const open = editing ? { id: editing.id, focused: document.activeElement === editing.field.input } : null;
    dropMinutes();
    list.replaceChildren();
    for (const r of rows) drawRow(list, r, st);
    list.hidden = !rows.length;
    reorder.refresh();
    // The keys were on a row that went (moved to another day, removed): they go to its neighbour, never to the page.
    const back = () => focusOn(heldKey) || (heldAt >= 0 ? focusNeighbour(heldAt) : focusOn('add'));
    if (open && minutesButton(open.id)) editMinutes(open.id, { focus: open.focused });
    else if (open && open.focused) back();
    if (heldKey && !card.contains(document.activeElement)) back();
  };

  /** The minutes alone changed: each row's are said again where they are, nothing is drawn over. */
  const drawMinutes = (rows) => {
    for (const r of rows) {
      const button = minutesButton(r.task.id);
      if (button && !(editing && editing.id === r.task.id)) sayMinutes(button, r.minutes);
    }
  };

  /** Draw the day's rows when what they show changed. They are not drawn over while he types minutes in one, nor while a press on the card is still down: they wait, and are drawn when it ends. */
  const draw = () => {
    const st = o.state();
    if (!st) return;
    const rows = stHomeRows(st.tasks);
    const typing = !!editing && document.activeElement === editing.field.input && editing.field.input.value.trim() !== String(editing.was);
    if (typing) { o.later(600); return; }
    if (held) return;
    part('list', [st.shown, rows.map((r) => [r.task.id, r.task.title, r.done, stHomeStartKind(r, stHomeCanOpen(r.task, st.has(r.task)))]), (stHomeBefore(st) || {}).id], () => { keys.delete('mins'); drawList(st, rows); });
    part('mins', rows.map((r) => [r.task.id, r.minutes]), () => drawMinutes(rows));
    if (carryList) part('carried', [st.today, st.carried.map((t) => [t.id, t.title, t.date, stHomeCanOpen(t, st.has(t))]), (stHomeBefore(st) || {}).id], () => drawCarried(st));
  };

  // ── The form of Add Task ──
  const closeForm = (refocus) => {
    if (!form) return;
    for (const d of form.owned) { try { d.dispose(); } catch { /* gone */ } }
    form = null;
    formHost.replaceChildren();
    formHost.hidden = true;
    if (refocus) focusOn('add');
  };
  const openForm = () => {
    const st = o.state();
    if (!st) return false;
    if (form) { form.titleInput.focus(); return true; }
    formHost.hidden = false;
    const box = block(formHost, 'st-home__form', { attrs: { role: 'group', 'aria-label': `New task, ${stHomeDayName(st.shown, st.today).toLowerCase()}` } });
    const title = ui.createInput(box, { id: 'study.home.add.title', label: 'Task title', placeholder: 'What to do' });
    title.element.classList.add('st-home__formtitle');
    const titleInput = title.element.querySelector('input');
    const eff = stDayEffective(st.plan, st.shown);
    const paper = ui.createDropdown(box, { id: 'study.home.add.paper', ariaLabel: 'Paper', selected: String(stHomePaperOfDay(eff, st.tasks) || 0), items: [{ value: '0', label: 'No paper' }, ...st.papers.filter((p) => !p.removed).map((p) => ({ value: String(p.id), label: p.name }))] });
    const kind = ui.createDropdown(box, { id: 'study.home.add.kind', ariaLabel: 'Kind of task', selected: 'other', items: ST_TASK_KINDS.filter((k) => k !== 'campaign' && k !== 'quiz').map((k) => ({ value: k, label: ST_HOME_KIND_WORDS[k] || k })) });
    // Questions and problems: how many, and a tag they carry.
    const picks = block(box, 'st-home__formpick');
    const count = ui.createNumberField(picks, { id: 'study.home.add.count', label: 'How many', min: 0, max: 500, step: 1, onSubmit: () => void commit() });
    const tag = ui.createInput(picks, { id: 'study.home.add.tag', label: 'Tag', placeholder: 'Any tag' });
    const minutes = ui.createNumberField(box, { id: 'study.home.add.minutes', label: 'Minutes', min: 0, max: 1440, step: 5, unit: 'min', onSubmit: () => void commit() });
    const repeat = ui.createDropdown(box, { id: 'study.home.add.repeat', ariaLabel: 'Repeat', selected: '', items: stRepeatChoices(st.plan, st.shown) });
    const onKind = () => {
      picks.hidden = !stIsCounted(kind.value);
      const id = Number(paper.value) || 0;
      titleInput.placeholder = stTaskAutoTitle(kind.value, { paper: (st.papers.find((x) => x.id === id) || {}).name || '' }) || 'What to do';
    };
    kind.onDidChange(onKind);
    paper.onDidChange(onKind);
    onKind();
    const acts = block(box, 'st-home__formacts px-btn-row');
    ui.createButton(acts, { id: 'study.home.add.commit', label: 'Add', icon: 'check', size: 'sm', title: 'Add the task.', command: 'study.home.addTask', args: ['commit', key] });
    ui.createButton(acts, { id: 'study.home.add.cancel', label: 'Cancel', icon: 'x', kind: 'ghost', size: 'sm', command: 'study.home.addTask', args: ['cancel', key] });
    const why = block(box, 'st-home__formwhy', { attrs: { role: 'alert' } });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeForm(true); }
      else if (e.key === 'Enter' && e.target === titleInput) { e.preventDefault(); void commit(); }
    };
    box.addEventListener('keydown', onKey);
    form = { box, title, titleInput, paper, kind, count, tag, repeat, minutes, why, nameOf: (id) => (st.papers.find((p) => p.id === Number(id)) || {}).name || '', planId: st.plan.id, date: st.shown, owned: [title, minutes, paper, kind, count, tag, repeat, { dispose: () => box.removeEventListener('keydown', onKey) }] };
    titleInput.focus();
    return true;
  };
  const commit = async () => {
    if (!form || form.busy) return false;
    // What is typed in the minutes counts, Enter pressed in the title or not.
    const typedIn = (f) => { const typed = f.input.value.trim(); return typed === '' ? f.value : typed; };
    const task = stHomeDraftTask({ title: form.title.value, kind: form.kind.value, paperId: form.paper.value, paperName: form.nameOf(form.paper.value), count: typedIn(form.count), tag: form.tag.value, minutes: typedIn(form.minutes) });
    if (!task) {
      form.why.textContent = 'A task needs a title.';
      form.titleInput.setAttribute('aria-invalid', 'true');
      form.titleInput.focus();
      return false;
    }
    form.busy = true;
    const repeats = !!form.repeat.value;
    const made = await stHomeAddOn(form.planId, form.date, task, form.repeat.value).catch(() => null);
    if (ctx.disposed()) return false;
    if (!made) { form.busy = false; form.why.textContent = repeats ? 'No day from here on has hours for it.' : 'The task could not be added.'; return false; }
    closeForm(true);
    o.say(`${task.title} added.`);
    return true;
  };

  // ── The task menu ──
  const menu = (taskId, at = null) => {
    const st = o.state();
    const row = [...rowsOf(), ...(carryList ? carryList.children : [])].find((n) => n.getAttribute('data-task-id') === String(taskId));
    const left = !!st && (st.carried || []).some((t) => t.id === taskId);
    const task = st ? [...st.tasks, ...(st.carried || [])].find((t) => t.id === taskId) : null;
    if (!row || !task) return false;
    const tomorrow = stPlanAddDays(st.today, 1);
    const items = [
      ...(stHomeCanOpen(task, st.has(task)) ? [{ label: 'Open', icon: 'arrow-up-right', onSelect: () => run('study.home.openTask', task.id, 'open') }] : []),
      // One left from another day is not in this day's order, nor are its minutes shown. The minutes wait until the menu has closed and given the keys back.
      ...(left ? [] : [{ label: 'Change Minutes', icon: 'clock', onSelect: () => { setTimeout(() => { if (!ctx.disposed()) run('study.home.taskMinutes', task.id, null, key); }, 60); } }, { separator: true }, ...reorder.menuItems(row), { separator: true }]),
      ...(task.date !== st.today ? [{ label: 'Move to Today', icon: 'calendar-check', onSelect: () => run('study.home.moveTask', task.id, 'today') }] : []),
      ...(task.date !== tomorrow && tomorrow < st.plan.exam ? [{ label: 'Move to Tomorrow', icon: 'arrow-right', onSelect: () => run('study.home.moveTask', task.id, 'tomorrow') }] : []),
      { label: 'Move to…', icon: 'calendar', onSelect: () => run('study.home.moveTask', task.id) },
      ...(task.kind === 'campaign' && task.phaseId ? [{ label: 'Change Campaign…', icon: 'flag', onSelect: () => run('study.plan.campaign', { planId: st.plan.id, phaseId: task.phaseId }) }, { label: 'Remove Campaign', icon: 'trash-2', danger: true, onSelect: () => run('study.plan.phase', task.phaseId, 'remove') }] : []),
      { separator: true },
      { label: 'Remove', icon: 'trash-2', danger: true, onSelect: () => void stHomeRemoveTask(task.id) },
      ...(task.series ? [{ label: 'Remove This and Later Ones', icon: 'trash-2', danger: true, onSelect: () => void stHomeRemoveSeries(task.id) }] : []),
    ];
    ui.showContextMenu(at || row.querySelector(`[data-st-key="more:${taskId}"]`) || row, items);
    return true;
  };

  // ── A task dragged onto a day ──
  // A press on a row's words (not its grip, which reorders, nor a button or a field), then a move: the day of a strip
  // under the pointer is marked, and letting go there puts the task on it. By the keys and by touch: Move to… in the menu
  // (a finger holds a moment first, so the list still scrolls).
  const dayAt = (x, y) => { const n = document.elementFromPoint(x, y); const d = n && n.closest ? n.closest('.px-day-strip__day') : null; return d && o.drops.contains(d) ? d : null; };
  let dayMarked = null;
  const markDay = (d) => { if (dayMarked === d) return; if (dayMarked) dayMarked.classList.remove('st-drop'); dayMarked = d; if (d) d.classList.add('st-drop'); };
  /** A row let go on a day. A day that cannot take work (gone by, before the plan, the exam's day or after) is refused in words where he is. */
  const dropOn = (row, d) => {
    const date = d.getAttribute('data-value'); const st = o.state();
    const refused = st ? stDayRefusal(st.plan, date, st.today) : '';
    if (refused) { o.say(refused); void _api.window.showInformationMessage(refused); return; }
    run('study.home.moveTask', Number(row.getAttribute('data-task-id')), date);
  };
  const dragFrom = (host) => ui.onDragPress(host, (down) => {
    if (down.button) return;
    const row = down.target && down.target.closest ? down.target.closest('.st-home__task') : null;
    // The grip of a row left from another day moves it too: that list has no order of its own.
    if (!row || !host.contains(row) || down.target.closest(host === list ? 'button, input, .st-home__grip, .px-number-field' : 'button, input')) return;
    const x0 = down.clientX; const y0 = down.clientY;
    let moving = false;
    const onMove = (e) => {
      if (!moving && Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return;
      if (!moving) { moving = true; row.classList.add('st-home__task--lifted'); o.pane.classList.add('st-dragging'); const sel = window.getSelection && window.getSelection(); if (sel) sel.removeAllRanges(); }
      e.preventDefault();
      markDay(dayAt(e.clientX, e.clientY));
    };
    const end = (e) => {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', end, true);
      const to = moving && e ? dayAt(e.clientX, e.clientY) : null;
      markDay(null);
      row.classList.remove('st-home__task--lifted');
      o.pane.classList.remove('st-dragging');
      if (to) dropOn(row, to);
    };
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup', end, true);
  }, { hold: true });
  const offPress = [list, carryList].filter(Boolean).map(dragFrom);
  // A right-click on a row opens the menu of its button where it was pressed (from the keys, at the button).
  const onMenu = (e) => {
    const row = e.target.closest ? e.target.closest('.st-home__task') : null;
    if (row && !e.target.closest('input') && menu(Number(row.getAttribute('data-task-id')), e.button === 2 ? { x: e.clientX, y: e.clientY } : null)) e.preventDefault();
  };
  card.addEventListener('contextmenu', onMenu);

  // A press on the card: its rows stay as they are until it is let go, then what waited is drawn.
  const onDown = () => { held = true; };
  const onUp = () => { if (!held) return; held = false; setTimeout(() => { if (!ctx.disposed()) o.redraw(); }, 0); };
  card.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointerup', onUp, true);
  document.addEventListener('pointercancel', onUp, true);

  const view = {
    key, pane: o.pane, draw, openForm, commit, menu, editMinutes, focusKey, focusOn, say: (words) => o.say(words),
    cancel: () => { closeForm(true); return true; },
    closeForm,
    /** Everything is drawn again from nothing next time (another day, another plan). */
    reset: () => { keys.clear(); },
    holds: (taskId) => { const st = o.state(); return !!st && [...st.tasks, ...(st.carried || [])].some((t) => t.id === Number(taskId)); },
    planId: () => { const st = o.state(); return st ? st.plan.id : 0; },
    shown: () => { const st = o.state(); return st ? st.shown : ''; },
    ready: () => !!o.state(),
    showLeft: () => { allCarried = true; keys.delete('carried'); draw(); const t = carryList && carryList.children[ST_CARRIED_FEW] ? carryList.children[ST_CARRIED_FEW].querySelector('.st-home__tick') : null; if (t) t.focus(); return !!t; },
    dispose: () => {
      const at = _stTaskViews.indexOf(view);
      if (at >= 0) _stTaskViews.splice(at, 1);
      dropMinutes();
      closeForm(false);
      reorder.dispose();
      for (const d of offPress) d.dispose();
      card.removeEventListener('contextmenu', onMenu);
      card.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('pointercancel', onUp, true);
    },
  };
  _stTaskViews.push(view);
  ctx.add(view);
  return view;
}
