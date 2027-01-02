// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 66: PLAN — the plan by its weeks, drawn from Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// One place ('plan'), under the header Home and Papers have too
// (61-page-parts.js): every week, "Week 1" to the exam's week, one row each:
// its dates, the phases in it and its hours ("9 of 14 h" this week); a break
// is a row of its own at its dates. A week opened is a strip of its seven
// days (today marked) and, under it, the one day shown with its tasks, the
// same rows Home draws (61-task-rows.js). What changes the plan is in menus:
// the page's (Replan…, Add Break…, Plan Settings…), the day's (its hours, its
// paper, a day off; a right-click on a day too) and a break's.
//
// Everything he places is his (placed_by 'user', pinned). Study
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
  const tasks = await stRecTasksBetween(plan.id); const waiting = await stRecWaiting(plan.id);
  plan.studied = await stRecStudied(plan);
  const tasksByDate = new Map();
  for (const t of tasks) { if (!tasksByDate.has(t.date)) tasksByDate.set(t.date, []); tasksByDate.get(t.date).push(t); }
  return {
    state: 'plan', plan, subject, tasks, tasksByDate, waiting,
    papers: await stRecPapers(plan.subjectId, { removed: true }),
    files: await stRecFilesOfSubject(plan.subjectId),
    bank: await stBankRows(plan.subjectId),
    undo: await stRecUndoOf(plan.id),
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
 * The weeks of a plan (stPlanWeeks), a row each in `host` (Plan's page, New
 * Plan's preview): its name, dates, phases and hours. `o.weekHead(head, w)`
 * draws the name (Plan: its button); `o.fill` fills each row at once.
 * Returns the rows by week number: { section, head, name, dates, phases,
 * figure }.
 */
function stPlanWeekRows(host, p, weeks, o = {}) {
  const out = new Map();
  host.replaceChildren();
  const ul = p.block(host, 'st-plan__weeks', { attrs: { role: 'list', 'aria-label': 'Weeks' } });
  for (const w of weeks) {
    const section = p.block(ul, 'st-plan__week', { attrs: { role: 'listitem' } });
    const head = p.block(section, 'st-plan__weekhead');
    const name = o.weekHead ? o.weekHead(head, w) : p.block(head, 'st-plan__weekname', { tag: 'span', text: `Week ${w.n}` });
    const s = { section, head, name, dates: p.block(head, 'st-plan__weekdates', { tag: 'span' }), phases: p.block(head, 'st-plan__weekphases', { tag: 'span' }), figure: p.block(head, 'st-plan__weekhours', { tag: 'span' }) };
    out.set(w.n, s);
    if (o.fill) stPlanWeekFill(s, w);
  }
  return out;
}

/** A week's row, in words: its dates, its phases and its hours. */
function stPlanWeekFill(s, w) {
  s.dates.textContent = stPlanWeekDates(w);
  s.figure.textContent = w.figure;
  if (!s.phaseNames) { s.phases.textContent = w.phases.join(' · '); return; }
  s.phaseNames(s.phases, w);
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
  const weeksHost = block(main, 'st-plan__list');
  // What there is no time for before the exam: the tasks with no day (19-tight-model.js).
  const waitHost = block(main, 'st-plan__waiting', { attrs: { role: 'region', 'aria-label': 'Did Not Fit' } });
  block(waitHost, 'st-plan__waitingname', { text: 'Did Not Fit', attrs: { role: 'heading', 'aria-level': '2' } });
  const waitList = block(waitHost, 'st-home__tasks', { attrs: { role: 'list', 'aria-label': 'Tasks with no day' } });
  waitHost.hidden = true;
  // The day shown: one card, moved under the week it is in.
  const card = block(null, 'st-plan__day', { attrs: { role: 'region' } });
  const dayline = block(card, 'st-home__dayline');
  const list = block(card, 'st-home__tasks', { attrs: { role: 'list', 'aria-label': 'Tasks' } });
  const none = block(card, 'st-home__none');
  const formHost = block(card, 'st-home__formhost');
  for (const n of [empty, main, none, formHost]) n.hidden = true;

  let today = stPlanToday();
  // A day asked for (a study day opened from the calendar), else today.
  let shown = stPlanDateOf(String((route && route.date) || '')) || '';
  /** The weeks open (by number); this week to begin with. */
  let open = null;
  let secs = new Map();
  /** The rows of the breaks, by the break's id. */
  const breakRows = new Map();
  const weekOf = (date) => stDayWeekOf(data.plan.start, data.plan.exam, date).n;

  let schedule = () => {};
  const rows = stTaskRows(ctx, {
    pane: page, card, list, formHost, drops: weeksHost, carryList: waitList, carriedWords: (t) => stHomeMinutesWords(t.minutesPlanned).text,
    state: () => (data && data.state === 'plan' && shown ? { plan: data.plan, papers: data.papers, today, shown, tasks: data.tasksByDate.get(shown) || [], carried: data.waiting, has: (task) => stHomeHas(data, task) } : null),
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
  /** The menu of a day (the one shown, or the one right-clicked: the page stays as it is): its hours, its paper, a day off. At `at`, else at the shown day's button. */
  const dayMenu = (at = null, date = shown) => {
    if (!data || data.state !== 'plan' || stDayRefusal(data.plan, date, '', { past: false })) return false;
    const about = { planId: data.plan.id, date };
    const { off } = stDayEffective(data.plan, date);
    ui.showContextMenu(at || card.querySelector('[data-st-key="daymore"]') || card, [
      { label: 'Change Hours…', icon: 'clock', onSelect: () => run('study.plan.changeHours', about) },
      { label: 'Choose Paper…', icon: 'file-text', onSelect: () => run('study.plan.pinPaper', about) },
      // Its tasks stay on it until he moves them; chosen again, the day has its hours back.
      ...(!off && date >= today ? [{ label: 'Catch-Up Day', icon: 'life-buoy', ...(stDayEffective(data.plan, date).catchUp ? { checked: true } : {}), onSelect: () => run('study.plan.catchUp', { ...about, on: !stDayEffective(data.plan, date).catchUp }) }] : []),
      { label: 'Day Off', icon: 'calendar-off', ...(off ? { checked: true } : {}), onSelect: () => run('study.plan.setDay', { ...about, off: !off }) },
    ]);
    return true;
  };
  /** The menu of a break: his (Remove), or a day off his calendar gives (removed there), with Study's tasks on it to move. */
  const breakMenu = (id, at = null) => {
    const b = data && data.state === 'plan' ? data.plan.breaks.find((x) => String(x.id) === String(id)) : null;
    const items = b ? breakItems(b) : [];
    if (!items.length) return false;
    ui.showContextMenu(at || breakRows.get(String(b.id))?.querySelector('button') || weeksHost, items);
    return true;
  };
  // A right-click on a day or a break opens its menu where it was pressed (from the keys, at it).
  const onDayMenu = (e) => {
    const on = e.target.closest ? e.target.closest('.px-day-strip__day, [data-break-id]') : null;
    if (!on) return;
    const at = e.button === 2 ? { x: e.clientX, y: e.clientY } : on;
    if (on.dataset.breakId ? breakMenu(on.dataset.breakId, at) : dayMenu(at, on.dataset.value)) e.preventDefault();
  };
  weeksHost.addEventListener('contextmenu', onDayMenu);
  _stPlanPanes.set(rows.key, { pane: page, planId: () => (data && data.state === 'plan' ? data.plan.id : 0), toggleWeek, togglePast: () => togglePast(), showDay, dayMenu, breakMenu });
  const disposeStrips = () => { for (const s of secs.values()) if (s.strip) s.strip.dispose(); };
  ctx.add({ dispose: () => { _stPlanPanes.delete(rows.key); disposeStrips(); weeksHost.removeEventListener('contextmenu', onDayMenu); } });

  // ── The parts ──
  const drawHead = () => {
    const about = { planId: data.plan.id };
    stStudyHead(head, p, {
      view: 'plan', plan: data.plan, subject: data.subject, today,
      more: [
        { label: 'Replan…', icon: 'refresh-cw', tooltip: 'See where Study would move its own tasks, then decide. Nothing you placed is moved.', onSelect: () => run('study.plan.replan', about) },
        { label: 'Add Phase…', icon: 'flag', onSelect: () => run('study.plan.settings', { ...about, addPhase: true }) },
        { label: 'Add Time Off…', icon: 'calendar-off', onSelect: () => run('study.plan.addBreak', { ...about, date: shown }) },
        { label: 'Plan Settings…', icon: 'settings', onSelect: () => run('study.plan.settings', about) },
        ...(data.undo ? [{ label: /^Replan/.test(data.undo.label) ? 'Undo Last Replan' : `Undo ${data.undo.label}`, icon: 'undo-2', tooltip: `${data.undo.label} moved ${data.undo.tasks} ${data.undo.tasks === 1 ? 'task' : 'tasks'}.`, onSelect: () => run('study.plan.undo', about) }] : []),
        { separator: true },
        { label: 'Save Plan File…', icon: 'file-down', onSelect: () => run('study.plan.saveFile', about) },
        { label: 'New Plan…', icon: 'calendar-plus', onSelect: () => run('study.newPlan', data.subject.id) },
        ...data.others.map((o) => ({ label: `Show ${o.name}`, icon: 'calendar', onSelect: () => run('study.openPlan', { planId: o.id }) })),
      ],
    });
  };

  /** What a break's menu holds now. A day off from the calendar moves nothing by itself: Move Its Tasks… is there while Study has tasks on it. */
  const breakItems = (b) => {
    if (b.source !== 'calendar') return [{ label: 'Remove', icon: 'trash-2', danger: true, onSelect: () => run('study.plan.removeBreak', b.id) }];
    return stBreakMoves(data.plan, data.tasks, b, today).moves.length ? [{ label: 'Move Its Tasks…', icon: 'calendar-check', onSelect: () => run('study.plan.moveBreakTasks', { planId: data.plan.id, breakId: b.id }) }] : [];
  };
  /** The breaks as rows, each after the week it starts in. */
  const drawBreaks = (weeks) => {
    const held = [...breakRows.values()].some((r) => r.contains(document.activeElement)) ? (document.activeElement.getAttribute('data-px-id') || '') : '';
    for (const r of breakRows.values()) r.remove();
    breakRows.clear();
    for (const b of [...data.plan.breaks].sort((x, y) => (x.start < y.start ? 1 : -1))) {
      const w = [...weeks].reverse().find((x) => x.monday <= b.start) || weeks[0];
      if (!w) continue;
      const name = b.name || 'Time off';
      const row = block(null, 'st-plan__week st-plan__break', { attrs: { role: 'listitem', 'data-break-id': String(b.id) } });
      const hd = block(row, 'st-plan__weekhead');
      const words = block(hd, 'st-plan__breakname', { tag: 'span' });
      stIconEl(words, 'svg-icon', 'calendar-off', 14);
      block(words, 'st-plan__breakwords', { tag: 'span', text: name });
      block(hd, 'st-plan__weekdates', { tag: 'span', text: stBreakSpanWords(b.start, b.end) });
      block(hd, 'st-plan__weekphases', { tag: 'span', text: b.source === 'calendar' ? `Time off · ${stCalBreakWords(b)}` : 'Time off' });
      if (breakItems(b).length) {
        const more = ui.createIconButton(hd, { id: `study.plan.break.more.${b.id}`, icon: 'ellipsis', title: `More Actions: ${name}`, size: 'sm', command: 'study.plan.breakMenu', args: [b.id, rows.key] });
        more.setAttribute('aria-haspopup', 'menu');
      }
      secs.get(w.n).section.after(row);
      breakRows.set(String(b.id), row);
    }
    // The break he was on is gone: the keys go to this week's button.
    if (held) { const b = weeksHost.querySelector(`[data-px-id="${held}"]`) || (secs.get(weekOf(today)) || secs.values().next().value).name; b.focus({ preventScroll: true }); }
  };

  /** A week's phases, each by its name: a press opens its menu (Change…, Remove). */
  const drawPhases = (hostEl, w) => {
    const held = hostEl.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : '';
    hostEl.replaceChildren();
    for (const ph of w.phaseList || []) {
      if (!ph.id) { block(hostEl, 'st-plan__phaseword', { tag: 'span', text: ph.name }); continue; }
      const b = ui.createButton(hostEl, { id: `study.plan.phase.${ph.id}.${w.n}`, label: ph.name, kind: 'ghost', size: 'sm', title: `More Actions: ${ph.name}`, command: 'study.plan.phase', args: [ph.id] });
      b.classList.add('st-plan__phase');
      b.setAttribute('aria-haspopup', 'menu');
      if (held && held === b.getAttribute('data-px-id')) b.focus();
    }
  };

  const buildWeeks = (weeks) => {
    disposeStrips();
    breakRows.clear();
    secs = stPlanWeekRows(weeksHost, p, weeks, {
      weekHead: (hd, w) => {
        const btn = ui.createButton(hd, { id: `study.plan.week.${w.n}`, label: `Week ${w.n}`, icon: 'chevron-right', kind: 'ghost', size: 'sm', title: 'Show or hide the days of this week.', command: 'study.plan.showWeek', args: [w.n, rows.key] });
        btn.classList.add('st-plan__weekbtn');
        btn.setAttribute('aria-controls', `st-plan-week-${rows.key}-${w.n}`);
        return btn;
      },
    });
    for (const [n, s] of secs) {
      s.body = block(s.section, 'st-plan__weekbody', { attrs: { id: `st-plan-week-${rows.key}-${n}` } });
      s.phaseNames = drawPhases;
      s.stripHost = block(s.body, 'st-plan__strip');
      s.strip = null;
    }
  };

  /** The weeks gone by fold into one row while there are several: he looks at this week, not through twelve done ones. */
  let pastShown = false; let pastRow = null;
  const drawPast = (weeks) => {
    const gone = weeks.filter((w) => w.past); const fold = gone.length > 2;
    for (const w of gone) { const el = secs.get(w.n).section; el.hidden = fold && !pastShown && !open.has(w.n); }
    for (const [id, el] of breakRows) { const b = data.plan.breaks.find((x) => String(x.id) === id); const w = b && ([...weeks].reverse().find((x) => x.monday <= b.start) || weeks[0]); el.hidden = !!w && secs.get(w.n).section.hidden; }
    if (!fold) { if (pastRow) pastRow.remove(); pastRow = null; return; }
    const ul = secs.get(weeks[0].n).section.parentElement;
    if (!pastRow || !ul.contains(pastRow)) {
      pastRow = block(null, 'st-plan__week st-plan__past', { attrs: { role: 'listitem' } });
      const b = ui.createButton(pastRow, { id: 'study.plan.past', label: 'Earlier', icon: 'chevron-right', kind: 'ghost', size: 'sm', title: 'Show or hide the weeks gone by.', command: 'study.plan.showPast', args: [rows.key] });
      b.classList.add('st-plan__weekbtn');
      ul.prepend(pastRow);
    }
    const b = pastRow.querySelector('button');
    b.setAttribute('aria-expanded', pastShown ? 'true' : 'false');
    const words = b.querySelector('.px-btn__label'); if (words) words.textContent = `Weeks ${gone[0].n} to ${gone[gone.length - 1].n}`;
  };
  const togglePast = () => { pastShown = !pastShown; draw(); return true; };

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

  /** The day shown: its name and, on a day of the plan, Add Task and its menu. */
  const drawDay = () => {
    const plan = data.plan;
    const eff = stDayEffective(plan, shown);
    const tasks = data.tasksByDate.get(shown) || [];
    const at = secs.get(weekOf(shown));
    const where = at && open.has(weekOf(shown)) ? at.body : null;
    if (!where) { if (card.parentElement) card.remove(); return; }
    if (card.parentElement !== where) where.appendChild(card);
    const usable = !stDayRefusal(plan, shown, '', { past: false });
    const name = stHomeDayName(shown, today);
    part('day', [shown, name, plan.id, usable], () => {
      dayline.replaceChildren();
      card.setAttribute('aria-label', stHomeDate(shown, { weekday: true }));
      block(dayline, 'st-home__dayname', { tag: 'span', text: name, attrs: { role: 'heading', 'aria-level': '2' } });
      if (!usable) return;
      const add = ui.createButton(dayline, { id: 'study.plan.addTask', label: 'Add Task', icon: 'plus', kind: 'ghost', size: 'sm', title: 'Add a task to the day shown.', command: 'study.home.addTask', args: [null, rows.key] });
      add.classList.add('st-home__add');
      add.setAttribute('data-st-key', 'add');
      const more = ui.createIconButton(dayline, { id: 'study.plan.day.more', icon: 'ellipsis', title: `More Actions: ${name}`, size: 'sm', command: 'study.plan.dayMenu', args: [rows.key] });
      more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('data-st-key', 'daymore');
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
    part('head', [plan.id, plan.name, data.subject.name, plan.exam, plan.start, today, data.undo, data.others.map((o) => [o.id, o.name])], drawHead);
    const weeks = stPlanWeeks(plan, data.tasks, today);
    part('weeks', [plan.id, weeks.map((w) => [w.n, w.monday])], () => { for (const k of [...keys.keys()]) if (/^(week|strip):/.test(k) || k === 'day' || k === 'breaks') keys.delete(k); buildWeeks(weeks); });
    for (const w of weeks) drawWeek(w);
    part('breaks', [plan.breaks, plan.breaks.map((b) => breakItems(b).length)], () => drawBreaks(weeks));
    drawPast(weeks);
    waitHost.hidden = !data.waiting.length;
    drawDay();
    rows.draw();
  };

  // The tools' reports (a task's Start) are read once something shows them.
  stProgressWant();
  const pageOf = stRecordPage(ctx, () => { const was = today; today = stPlanToday(); if (shown === was) shown = today; return stPlanLoad(today, wantPlan); }, (next) => {
    // Another plan in the same page: its own weeks and day.
    if (data && data.state === 'plan' && next.state === 'plan' && next.plan.id !== data.plan.id) { shown = ''; open = null; keys.clear(); rows.reset(); }
    data = next;
    draw();
  }, () => { if (shown === today) shown = stPlanToday(); });
  schedule = pageOf.schedule;
  await pageOf.load();
}
