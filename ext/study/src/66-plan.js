// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 66: PLAN — the plan by its weeks, drawn from Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// One place ('plan'), under the header Home has too (61-page-parts.js): the
// plan's settings (its exam date, the hours of each day of the week, and
// the hours to spare over the whole plan, with Replan… when there are none),
// its time off, then every week, "Week 1" to the exam's week, under the
// phase it is in (a phase named once, over its weeks). A week says its
// dates, its papers and time off, its hours ("9 of 14 h" this week) and,
// when its work is over its hours, by how much; opened, it is a strip of its
// seven days (today marked) and, under it, the one day shown: its hours to
// set, Day off, a paper to put on it, and its tasks, the same rows Home
// draws (61-task-rows.js).
//
// Everything he places is his (placed_by 'user', pinned), and said so. Study
// moves no task by itself: Replan… and Add Break… (66-plan-ask.js) show what
// they would move first. All of it is read from and written to the record
// (21-record.js); no canvas page or database is touched, and every control
// runs a command.

/** The Plan pages on screen, by the key of their task rows: { pane, planId(), toggleWeek(n) }. */
const _stPlanPanes = new Map();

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
    hoursWeek: await stRecHoursThisWeek(plan.id, today),
    others: plans.filter((p) => p.id !== plan.id && p.exam >= today),
  };
}

/** The day Plan shows when nothing was pressed: today, or the nearest day of the plan. */
function stPlanFirstShown(plan, today) {
  if (today < plan.start) return plan.start;
  return today >= plan.exam ? stPlanAddDays(plan.exam, -1) : today;
}

/** A week's days for its strip: Home's (18-home-model.js), each named with its number ("Sat 5"); today marked by the strip (aria-current="date"), the day shown pressed. */
function stPlanStrip(plan, today, tasksByDate, paperName, monday) {
  return stHomeStrip(plan, today, tasksByDate, paperName, { of: monday, numbered: true });
}

/** A week's dates in words: "7 to 13 December", "28 December to 3 January". */
const stPlanWeekDates = (w) => stBreakSpanWords(w.monday, w.sunday);

/**
 * The weeks of a plan as Plan lists them (stPlanWeekGroups), drawn in
 * `host`: a phase named once, as a heading over its weeks; a week a line of
 * its name, dates, papers and time off, its hours ("9 of 14 h" for this week)
 * and, when its work is over its hours, by how much. `o.weekHead(head, w)`
 * draws the week's name (Plan: its button); `o.fill` fills each line at
 * once. Returns the lines by week number: { section, head, name, dates,
 * papers, figure, line }.
 */
let _stPlanPhaseSeq = 0;
function stPlanWeekRows(host, p, groups, o = {}) {
  const out = new Map();
  host.replaceChildren();
  for (const g of groups) {
    const sec = p.block(host, 'st-plan__phase');
    // The list is named by its heading: the phase is said once.
    const hid = `st-plan-phase-${++_stPlanPhaseSeq}`;
    if (g.heading) p.block(sec, 'st-plan__phaseh', { text: g.heading, attrs: { role: 'heading', 'aria-level': '2', id: hid } });
    const ul = p.block(sec, 'st-plan__weeks', { attrs: { role: 'list', ...(g.heading ? { 'aria-labelledby': hid } : { 'aria-label': 'Weeks' }) } });
    for (const w of g.weeks) {
      const section = p.block(ul, 'st-plan__week', { attrs: { role: 'listitem' } });
      const head = p.block(section, 'st-plan__weekhead');
      const name = o.weekHead ? o.weekHead(head, w) : p.block(head, 'st-plan__weekname', { tag: 'span', text: `Week ${w.n}` });
      const s = { section, head, name, dates: p.block(head, 'st-plan__weekdates', { tag: 'span' }), papers: p.block(head, 'st-plan__weekpapers', { tag: 'span' }), figure: p.block(head, 'st-plan__weekhours', { tag: 'span' }), line: p.block(head, 'st-plan__weekline', { tag: 'span' }) };
      out.set(w.n, s);
      if (o.fill) stPlanWeekFill(s, w);
    }
  }
  return out;
}

/** A week's line, in words: its dates, papers and time off, its hours, and its work against its hours from today on ("5 h to spare", "1 h over: …"); a week gone by says none. */
function stPlanWeekFill(s, w) {
  s.section.classList.toggle('st-plan__week--now', !!w.now);
  s.dates.textContent = stPlanWeekDates(w);
  s.papers.textContent = [w.papers.join(', '), ...w.breaks.map((b) => `off: ${b}`)].filter(Boolean).join(' · ');
  s.figure.textContent = w.figure;
  const over = !!w.line && stPlanOver(w.line);
  s.line.textContent = !w.line ? '' : over ? `${stWeekLineWords(w.line)}: ${stWeekLineDetail(w.line)}` : stWeekLineWords(w.line);
  s.line.hidden = !w.line;
  s.line.classList.toggle('st-plan__weekline--over', over);
}

/** The whole plan's spare hours in words, from today to the exam. */
function stPlanSpareWords(s) {
  const left = stHoursFigure((Number(s.hours) || 0) * 60);
  if (stPlanOver(s)) return `${stWeekLineWords(s)}: the work not ticked is more than the ${left} left to the exam.`;
  return `${stWeekLineWords(s)} of the ${left} left to the exam.`;
}

async function renderPlan(host, route, ctx) {
  const wantPlan = route && route.planId ? Number(route.planId) || 0 : 0;
  let data = null;
  const page = _api.ui.createBlock(host, 'div', { className: 'st-home st-plan' });
  const inner = _api.ui.createBlock(page, 'div', { className: 'st-home__in' });
  const p = stPageParts(ctx, page, inner, () => data);
  const { ui, block, part, keys, say, run, paperName } = p;
  const head = block(inner, 'st-home__head');
  ui.createPageHeader(head, { title: 'Plan', front: true });
  const empty = block(inner, 'st-home__empty');
  const main = block(inner, 'st-home__main');
  const undoHost = block(main, 'st-plan__undo');
  const about = block(main, 'st-plan__about');
  const setHost = block(about, 'st-plan__group', { attrs: { role: 'group', 'aria-label': 'The whole plan' } });
  const breaksHost = block(about, 'st-plan__group', { attrs: { role: 'group', 'aria-label': 'Time off' } });
  const weeksHost = block(main, 'st-plan__phases');
  // The day shown: one card, moved under the week it is in.
  const card = block(null, 'st-plan__day', { attrs: { role: 'region' } });
  const dayline = block(card, 'st-plan__dayline');
  const list = block(card, 'st-home__tasks', { attrs: { role: 'list', 'aria-label': 'Tasks' } });
  const none = block(card, 'st-home__none');
  const foot = block(card, 'st-plan__dayfoot');
  const formHost = block(card, 'st-home__formhost');
  for (const n of [empty, main, undoHost, none, formHost]) n.hidden = true;

  let today = stPlanToday();
  // A day asked for (a study day opened from the calendar), else today.
  let shown = stPlanDateOf(String((route && route.date) || '')) || '';
  /** The weeks open (by number); this week to begin with. */
  let open = null;
  let secs = new Map();
  const tools = { owned: [], hours: null, off: null, words: null, paper: null, labels: [] };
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
    // A week opened low on the page brings its days into view, so what he asked for is where he looks.
    const s = open.has(n) ? secs.get(n) : null;
    if (s && s.body && typeof s.body.scrollIntoView === 'function') s.body.scrollIntoView({ block: 'nearest' });
    say(`Week ${n} ${open.has(n) ? 'shown' : 'hidden'}.`);
    return true;
  };
  /** Show a day of the plan: its week opened, the day under it. For a page already open that is asked for a day again (a study day opened from the calendar after he looked at another). */
  const showDay = (date) => {
    const d = stPlanDateOf(String(date || ''));
    if (!d || !data || data.state !== 'plan' || !open) return false;
    shown = d;
    rows.closeForm(false);
    open.add(weekOf(d));
    draw();
    const s = secs.get(weekOf(d));
    if (s && s.body && typeof s.body.scrollIntoView === 'function') s.body.scrollIntoView({ block: 'nearest' });
    return true;
  };
  _stPlanPanes.set(rows.key, { pane: page, planId: () => (data && data.state === 'plan' ? data.plan.id : 0), toggleWeek, showDay });
  const disposeStrips = () => { for (const s of secs.values()) if (s.strip) s.strip.dispose(); };
  ctx.add({ dispose: () => { _stPlanPanes.delete(rows.key); for (const d of tools.owned) d.dispose(); disposeStrips(); } });

  // ── The parts ──
  const drawHead = () => {
    const plan = data.plan;
    stStudyHead(head, p, {
      view: 'plan', plan, subject: data.subject, hoursWeek: data.hoursWeek, today,
      secondary: [{ id: 'study.plan.replan', label: 'Replan…', icon: 'refresh-cw', title: 'See where Study would move its own tasks, then decide. Nothing you placed is moved.', command: 'study.plan.replan', args: [{ planId: plan.id }] }],
      more: [
        { label: 'New Plan…', icon: 'calendar-plus', onSelect: () => run('study.newPlan', data.subject.id) },
        ...data.others.map((o) => ({ label: `Show ${o.name}`, icon: 'calendar', onSelect: () => run('study.openPlan', { planId: o.id }) })),
      ],
    });
  };

  const drawUndo = (undo) => {
    const held = undoHost.contains(document.activeElement);
    undoHost.replaceChildren();
    undoHost.hidden = !undo;
    if (undo) {
      block(undoHost, 'st-plan__undowords', { tag: 'span', text: `${undo.label} moved ${undo.tasks} ${undo.tasks === 1 ? 'task' : 'tasks'}.` });
      ui.createButton(undoHost, { id: 'study.plan.undo', label: 'Undo', icon: 'undo-2', kind: 'ghost', size: 'sm', title: 'Put every task it moved back where it was.', command: 'study.plan.undo', args: [{ planId: data.plan.id }] });
    } else if (held) { const b = head.querySelector('[aria-current="page"]') || head.querySelector('button'); if (b) b.focus({ preventScroll: true }); }
  };

  /** The whole plan against its work: the hours to spare from today to the exam, with Replan… when there are none, and Plan Settings… (the exam date, the hours of each weekday, the time off). */
  const drawSpare = (spare) => {
    const held = setHost.contains(document.activeElement) ? (document.activeElement.getAttribute('data-px-id') || '') : '';
    setHost.replaceChildren();
    block(setHost, 'st-plan__grouph', { text: 'The whole plan', attrs: { role: 'heading', 'aria-level': '2' } });
    const line = block(setHost, 'st-plan__spare');
    block(line, `st-plan__sparewords${stPlanOver(spare) ? ' st-home__weekwords--over' : ''}`, { tag: 'span', text: stPlanSpareWords(spare), attrs: { role: 'status' } });
    if (stPlanOver(spare)) ui.createButton(line, { id: 'study.plan.spare.replan', label: 'Replan…', icon: 'refresh-cw', kind: 'ghost', size: 'sm', title: 'See where Study would move its own tasks, then decide. Nothing you placed is moved.', command: 'study.plan.replan', args: [{ planId: data.plan.id }] });
    ui.createButton(line, { id: 'study.plan.settings', label: 'Plan Settings…', icon: 'settings', kind: 'ghost', size: 'sm', title: 'The exam date, the hours of each day of the week and your time off. A change moves no task.', command: 'study.plan.settings', args: [{ planId: data.plan.id }] });
    if (held) { const b = setHost.querySelector(`[data-px-id="${held}"]`) || setHost.querySelector('button'); if (b) b.focus(); }
  };

  /** Time off: his breaks (Remove), and the days off his calendar gives (from it, removed there; Move Its Tasks… when Study's tasks are on them). `moving`: break id → how many of Study's tasks would move. */
  const drawBreaks = (moving) => {
    const held = breaksHost.contains(document.activeElement) ? (document.activeElement.getAttribute('data-px-id') || '') : '';
    breaksHost.replaceChildren();
    block(breaksHost, 'st-plan__grouph', { text: 'Time off', attrs: { role: 'heading', 'aria-level': '2' } });
    const ul = block(breaksHost, 'st-plan__lines', { attrs: { role: 'list' } });
    if (!data.plan.breaks.length) block(ul, 'st-plan__line st-plan__line--none', { text: 'None.', attrs: { role: 'listitem' } });
    for (const b of data.plan.breaks) {
      const li = block(ul, b.source === 'calendar' ? 'st-plan__line st-plan__line--from' : 'st-plan__line', { attrs: { role: 'listitem' } });
      block(li, 'st-plan__linename', { tag: 'span', text: b.name || 'Break' });
      block(li, 'st-plan__linewords', { tag: 'span', text: stBreakSpanWords(b.start, b.end) });
      if (b.source === 'calendar') {
        block(li, 'st-plan__linefrom', { tag: 'span', text: stCalBreakWords(b) });
        const n = moving.get(b.id) || 0;
        if (n) {
          const mv = ui.createButton(li, { id: `study.plan.moveBreakTasks.${b.sourceRef}`, label: 'Move Its Tasks…', icon: 'calendar-check', kind: 'ghost', size: 'sm', title: `Show where Study's ${n === 1 ? 'task' : `${n} tasks`} on these days would go, then decide. Yours stay.`, command: 'study.plan.moveBreakTasks', args: [{ planId: data.plan.id, breakId: b.id }] });
          mv.setAttribute('aria-label', `Move the tasks of ${b.name || 'the days off'}…`);
        }
        continue;
      }
      const rm = ui.createButton(li, { id: `study.plan.removeBreak.${b.id}`, label: 'Remove', icon: 'trash-2', kind: 'ghost', size: 'sm', title: `Take the break ${b.name || ''} off the plan. Its days have their hours again.`.replace(/\s+/g, ' '), command: 'study.plan.removeBreak', args: [b.id] });
      rm.setAttribute('aria-label', `Remove break: ${b.name || stBreakSpanWords(b.start, b.end)}`);
    }
    ui.createButton(breaksHost, { id: 'study.plan.addBreak', label: 'Add Break…', icon: 'calendar-off', kind: 'ghost', size: 'sm', title: 'Days you will not study: a trip, a holiday. Shows what it would move before anything is saved.', command: 'study.plan.addBreak', args: [{ planId: data.plan.id, date: shown }] });
    if (held && !breaksHost.contains(document.activeElement)) { const b = breaksHost.querySelector(`[data-px-id="${held}"]`) || breaksHost.querySelector('button'); if (b) b.focus(); }
  };

  const buildWeeks = (groups) => {
    disposeStrips();
    secs = stPlanWeekRows(weeksHost, p, groups, {
      weekHead: (hd, w) => {
        const btn = ui.createButton(hd, { id: `study.plan.week.${w.n}`, label: `Week ${w.n}`, icon: 'chevron-right', kind: 'ghost', size: 'sm', title: 'Show or hide the days of this week.', command: 'study.plan.showWeek', args: [w.n, rows.key] });
        btn.classList.add('st-plan__weekbtn');
        btn.setAttribute('aria-controls', `st-plan-week-${rows.key}-${w.n}`);
        return btn;
      },
    });
    for (const [n, s] of secs) {
      s.body = block(s.section, 'st-plan__weekbody', { attrs: { id: `st-plan-week-${rows.key}-${n}` } });
      s.stripHost = block(s.body, 'st-plan__strip');
      s.strip = null;
    }
  };

  const drawWeek = (w) => {
    const s = secs.get(w.n);
    const isOpen = open.has(w.n);
    part(`week:${w.n}`, [w, isOpen], () => {
      stPlanWeekFill(s, w);
      s.name.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      // This week is said to be this week, not only drawn so.
      s.name.setAttribute('aria-label', w.now ? `Week ${w.n}, this week` : `Week ${w.n}`);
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

  /** The shown day's own line: its name, what it is, and (on a day of the plan) its hours, Day off and paper to set. Made once a day shown; its figures follow in place. */
  const buildDay = (usable) => {
    for (const d of tools.owned) d.dispose();
    tools.owned = [];
    dayline.replaceChildren();
    const name = stHomeDate(shown, { weekday: true });
    card.setAttribute('aria-label', name);
    block(dayline, 'st-plan__dayname', { tag: 'span', text: name, attrs: { role: 'heading', 'aria-level': '3' } });
    tools.words = block(dayline, 'st-plan__daywords', { tag: 'span' });
    foot.replaceChildren();
    if (!usable) return;
    // Each label with its control, so a narrow pane wraps between them, never inside one.
    const hoursTool = block(dayline, 'st-plan__tool');
    block(hoursTool, 'st-plan__toollabel', { tag: 'span', text: 'Hours', attrs: { 'aria-hidden': 'true' } });
    tools.hours = ui.createNumberField(hoursTool, { id: 'study.plan.day.hours', label: 'Hours for this day', min: 0, max: 24, step: 0.5, unit: 'h', hint: 'The hours you have on this day. Enter sets them; the day is then yours and no replan changes it.',
      onChange: (v) => { if (v !== null) run('study.plan.setDay', { planId: data.plan.id, date: shown, hours: v }); } });
    tools.hours.element.setAttribute('data-st-key', 'hours');
    const offTool = block(dayline, 'st-plan__tool');
    block(offTool, 'st-plan__toollabel', { tag: 'span', text: 'Day off', attrs: { 'aria-hidden': 'true' } });
    tools.off = ui.createToggle(offTool, { id: 'study.plan.day.off', label: 'Day off', hint: 'A day without study. Its tasks stay on it until you move them.', onChange: (checked) => run('study.plan.setDay', { planId: data.plan.id, date: shown, off: checked }) });
    tools.off.element.setAttribute('data-st-key', 'off');
    const paper = ui.createButton(dayline, { id: 'study.plan.day.paper', label: 'Choose Paper…', icon: 'file-text', kind: 'ghost', size: 'sm', title: 'Put a paper on this day. Its next work comes to the day, and stays where you put it.', command: 'study.plan.pinPaper', args: [{ planId: data.plan.id, date: shown }] });
    paper.setAttribute('data-st-key', 'paper');
    tools.owned.push(tools.hours, tools.off);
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
    const refusal = stDayRefusal(plan, shown, '', { past: false });
    part('day', [shown, plan.id, !refusal], () => buildDay(!refusal));
    const own = plan.days && plan.days.get ? plan.days.get(shown) : null;
    const paperId = stHomePaperOfDay(eff, tasks);
    const paper = paperName(paperId);
    const planned = tasks.filter((t) => !stDayTaskDone(t)).reduce((a, t) => a + stDayMinutesOf(t), 0);
    const mine = !refusal && own ? [own.off ? 'Off by you' : own.hours !== null && own.hours !== undefined ? 'Hours set by you' : ''] : [];
    const words = refusal ? [shown === today ? 'Today' : '', shown === plan.exam ? 'The exam' : 'Not a day of the plan'].filter(Boolean).join(' · ')
      : [shown === today ? 'Today' : '', eff.breakName ? `Break: ${eff.breakName}${stCalBreakOnWords(plan, shown)}` : '', ...mine, paper ? `Paper: ${paper}${eff.paperId && Number(eff.paperId) === paperId ? ', put there by you' : ''}` : '', planned ? `${stWorkTimeWords(planned)} of work` : ''].filter(Boolean).join(' · ');
    // The day shown is in the key: buildDay makes its fields afresh for each day, empty until filled here.
    part('dayvals', [shown, eff.hours, eff.off, words, !refusal], () => {
      tools.words.textContent = words;
      if (refusal) return;
      if (document.activeElement !== tools.hours.input) tools.hours.value = eff.off ? null : eff.hours;
      tools.off.checked = eff.off;
    });
    const noneWords = stHomeNoneWords(eff, tasks, plan);
    part('none', noneWords, () => { none.textContent = noneWords; none.hidden = !noneWords; });
  };

  // ── Drawing ──
  const draw = () => {
    if (!data) return;
    const isPlan = data.state === 'plan';
    main.hidden = !isPlan;
    empty.hidden = isPlan;
    if (!isPlan) {
      rows.closeForm(false);
      part('head', ['empty', data.state], () => { stStudyHead(head, p, { view: 'plan', plan: null }); stPageEmpty(empty, p, data.state, 'study.plan'); });
      return;
    }
    const plan = data.plan;
    if (!shown || shown < stDayMonday(plan.start) || shown > stPlanAddDays(stDayMonday(plan.exam), 6)) shown = stPlanFirstShown(plan, today);
    if (!open) open = new Set([weekOf(shown)]);
    part('head', [plan.id, plan.name, data.subject.name, plan.exam, plan.start, today, data.hoursWeek, data.others.map((o) => [o.id, o.name])], drawHead);
    part('undo', data.undo, () => drawUndo(data.undo));
    const spare = stPlanSpare(plan, data.tasks, today);
    part('spare', [plan.id, spare], () => drawSpare(spare));
    // A day off from the calendar moves nothing by itself: what would move is counted, and shown when he asks.
    const moving = new Map(plan.breaks.filter((b) => b.source === 'calendar').map((b) => [b.id, stBreakMoves(plan, data.tasks, b, today).moves.length]));
    part('breaks', [plan.breaks, shown, [...moving]], () => drawBreaks(moving));
    const groups = stPlanWeekGroups(plan, data.tasks, today, paperName);
    part('weeks', [plan.id, groups.map((g) => [g.heading, g.weeks.map((w) => [w.n, w.monday])])], () => { for (const k of [...keys.keys()]) if (/^(week|strip):/.test(k) || k === 'day') keys.delete(k); buildWeeks(groups); });
    for (const g of groups) for (const w of g.weeks) drawWeek(w);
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
