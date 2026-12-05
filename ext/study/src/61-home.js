// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 61: HOME — what Study opens on, drawn from Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// One tab ('home'): the exam and how far off it is, the weeks to it with
// the plan's phases, this week as a strip of seven days (press one to see
// it in place of today), the day's paper with its doors (61-paper-card.js),
// the day's tasks to tick, time, reorder, move and remove in place, Add
// Task, the tasks left from the days before, how far he has come, and the
// day closing once every task of it is ticked.
//
// Everything shown is read from the record (21-record.js: st_plans,
// st_plan_days, st_tasks, st_papers, st_paper_files, st_work_log) and
// everything he does is written there; no canvas page or database is read
// or written from here. What the page says is worked out in
// 18-home-model.js. Every button runs a command, so the assistant and the
// keyboard reach what the mouse does.

/** What Home keeps between drawings: the plan asked for, and the page on screen (null while none is drawn). */
const _stHome = { planId: 0, view: null };

function stOpenHome(planId) {
  if (planId) _stHome.planId = Number(planId) || 0;
  return stOpenPane({ view: 'home' });
}

/** What a tool reports of the subject's papers, for "So far": [{ name, good, tried }]. */
function stHomeTools(papers) {
  const units = (papers || []).filter((p) => !p.removed).map((p) => ({ name: p.name, also: p.alsoCalled }));
  return [..._stProgressProviders.values()].map(({ provider, groups }) => {
    const c = stProgressMatch(units, groups || []).matched.flat().reduce((a, g) => stProgressAdd(a, stProgressCountsOf(g)), stProgressZero());
    return { name: String(provider.displayName || provider.id), good: c[0], tried: c[0] + c[1] + c[2] };
  });
}

/**
 * Everything Home draws, read now. { state: 'noSubject' | 'noPlan' |
 * 'waiting' | 'plan', partial: [what could not be carried over], … } and,
 * with a plan: the plan, its subject, the subject's papers and files, the
 * tasks of this week and of the days the closed day names (by date), the
 * tasks carried, the hours this week and "So far".
 */
async function stHomeLoad(today, wantPlanId = 0) {
  const subjects = await db.all('SELECT id, name, bank_id FROM st_subjects ORDER BY created_at, id');
  const notes = (await stRecImportStates()).filter((s) => s.state === 'partial');
  const plans = await stRecPlans();
  if (!plans.length) {
    const made = await db.all('SELECT id, name FROM st_plans ORDER BY created_at, id');
    const partial = notes.filter((n) => made.some((p) => n.key === `plan:${p.id}`)).map((n) => ({ ...n, name: (made.find((p) => n.key === `plan:${p.id}`) || {}).name || '' }));
    return { state: !subjects.length ? 'noSubject' : !made.length ? 'noPlan' : partial.length ? 'partial' : 'waiting', partial, subjects };
  }
  const current = plans.filter((p) => p.exam >= today);
  const plan = plans.find((p) => p.id === Number(wantPlanId)) || current[0] || plans[plans.length - 1];
  const subject = subjects.find((s) => s.id === Number(plan.subjectId)) || { id: plan.subjectId, name: plan.name, bank_id: 0 };
  const papers = await stRecPapers(plan.subjectId, { removed: true });
  const week = stDayWeek(plan, today);
  const tomorrow = stPlanAddDays(today, 1);
  const upTo = [week[6].date, tomorrow, stDayNextStudyDay(plan, tomorrow)].sort().pop();
  const tasksByDate = new Map();
  for (const t of await stRecTasksBetween(plan.id, week[0].date, upTo)) { if (!tasksByDate.has(t.date)) tasksByDate.set(t.date, []); tasksByDate.get(t.date).push(t); }
  return {
    state: 'plan', plan, subject, papers, subjects,
    others: current.filter((p) => p.id !== plan.id),
    files: await stRecFilesOfSubject(plan.subjectId),
    tasksByDate,
    carried: await stRecCarried(plan.id, today),
    hoursWeek: await stRecHoursThisWeek(plan.id, today),
    soFar: await stRecSoFar(plan.id),
    partial: notes.filter((n) => n.key === `plan:${plan.id}` || n.key === `subject:${plan.subjectId}`).map((n) => ({ ...n, name: n.key.startsWith('plan:') ? plan.name : subject.name })),
  };
}

/** Can a task's work be opened, from what its paper and the tools have: { guide, notes, tool, exam }. */
function stHomeCanOpen(task, has) {
  switch (task && task.kind) {
    case 'read': return !!has.guide;
    case 'notes': return !!has.notes;
    case 'problems': case 'cards': case 'mixed': case 'hard': case 'quiz': return !!has.tool;
    case 'exam': return !!has.exam;
    default: return false;
  }
}

/** What stHomeCanOpen asks of a task, from the day's data. */
function stHomeHas(data, task) {
  const paper = data.papers.find((p) => p.id === Number(task.paperId)) || null;
  const files = data.files.get(Number(task.paperId)) || [];
  return {
    guide: files.some((f) => f.kind === 'guide' && f.path),
    notes: !!(paper && paper.notesPageId) || files.some((f) => f.kind === 'notes' && f.pageId),
    tool: [..._stProgressProviders.values()].some(({ provider }) => typeof provider.openWork === 'function'),
    exam: (data.files.get(0) || []).some((f) => f.kind === 'exam' && f.path),
  };
}

// ── What the commands do ────────────────────────────────────────────────────

/** A tool that opens planned work of this kind: each progress provider with openWork is asked in turn. */
async function stHomeOpenWork(work) {
  for (const { provider } of _stProgressProviders.values()) {
    if (typeof provider.openWork !== 'function') continue;
    try { if ((await provider.openWork(work)) === true) return true; } catch (err) { console.warn('[Study] a tool could not open the work:', err && err.message); }
  }
  return false;
}

/** Open what a task works on: a reading its paper's guide at the task's first page, notes the paper's page, a practice exam its file, problems and the like the tool that holds them. */
async function stHomeOpenTaskNow(task) {
  const plan = await stRecPlan(task.planId);
  if (!plan) return false;
  const named = stTodayTarget(task.title);
  let paper = task.paperId ? await stRecPaper(task.paperId) : null;
  if (!paper && named && named.unit) paper = await stRecPaperByName(plan.subjectId, named.unit);
  const range = { title: task.title, ...(task.from ? { from: task.from, to: task.to || task.from } : {}), ...(task.count ? { count: task.count } : {}) };
  switch (task.kind) {
    case 'read': return paper ? stPaperOpen(paper.id, 'guide', '', task.from || (named && named.page) || 1) : false;
    case 'notes': return paper ? stPaperOpen(paper.id, 'notes') : false;
    case 'exam': {
      const want = named && named.kind === 'exam' ? named.unit : task.title;
      const exams = (await stRecPaperFiles(plan.subjectId, 0)).filter((f) => f.kind === 'exam' && f.path);
      return stPaperOpenFile(exams.find((f) => stSubjectSameName(stUnitStem(f.label), want)) || (exams.length === 1 ? exams[0] : null));
    }
    case 'quiz': return stHomeOpenWork({ what: 'quiz', index: task.from, of: task.to, title: task.title });
    case 'problems': case 'cards': return paper ? stPaperOpenTool(paper, '', range) : false;
    case 'mixed': case 'hard': {
      // Of every paper of the subject, in whichever tool holds them.
      const units = (await stRecPapers(plan.subjectId)).map((p) => ({ name: p.name, also: p.alsoCalled }));
      for (const { provider, groups } of _stProgressProviders.values()) {
        if (typeof provider.openWork !== 'function') continue;
        const mine = [...new Set(stProgressMatch(units, groups || []).matched.flat().map((g) => String(g.group ?? '')).filter(Boolean))];
        if (!mine.length) continue;
        try { if ((await provider.openWork({ what: 'problems', groups: mine, ...range, ...(task.kind === 'hard' ? { state: 'poor' } : {}) })) === true) return true; } catch (err) { console.warn('[Study] a tool could not open the work:', err && err.message); }
      }
      return false;
    }
    default: return false;
  }
}

async function stHomeOpenTask(taskId) {
  const task = await stRecTask(taskId);
  if (!task) return false;
  const opened = await stHomeOpenTaskNow(task).catch(() => false);
  if (!opened) await _api.window.showInformationMessage(`Nothing to open for "${task.title}": its file, page or problems are not in the subject (a guide in the paper's files, its page in Notes, the exam among the files, or problems and quizzes in a tool that is on).`);
  return opened;
}

/** The next task not ticked today, opened where its work is; with none, Home says so. */
async function stHomeStart(planId) {
  const today = stPlanToday();
  const plan = (planId ? await stRecPlan(planId) : null) || (_stHome.view ? await stRecPlan(_stHome.view.planId()) : null) || (await stRecPlans()).find((p) => p.exam >= today) || null;
  if (!plan) { await stOpenHome(); return false; }
  const next = stHomeRows(await stRecTasks(plan.id, today)).find((r) => r.next);
  if (!next) { await stOpenHome(plan.id); return false; }
  return stHomeOpenTask(next.task.id);
}

/** Move a task to a day: 'today', 'tomorrow', a date, or (nothing given) the day he picks from the two weeks ahead. */
async function stHomeMoveTask(taskId, to) {
  const task = await stRecTask(taskId);
  if (!task) return false;
  const today = stPlanToday();
  let date = to === 'today' ? today : to === 'tomorrow' ? stPlanAddDays(today, 1) : stPlanDateOf(to);
  if (!date) {
    const plan = await stRecPlan(task.planId);
    const days = [];
    for (let i = 0; i < 14; i++) { const d = stPlanAddDays(today, i); if (d !== task.date && (!plan || d < plan.exam)) days.push(d); }
    const pick = await _api.window.showQuickPick(days.map((d) => {
      const eff = plan ? stDayEffective(plan, d) : null;
      const name = stHomeDayName(d, today);
      return { label: name === stHomeDate(d) ? stHomeDate(d, { weekday: true }) : `${name}, ${stHomeDate(d)}`, description: eff ? (eff.off ? 'Day off' : `${stHomeHours(eff.hours)} planned`) : '', id: d };
    }), { placeholder: `Move "${task.title}" to which day?` });
    date = pick && !Array.isArray(pick) ? pick.id : '';
  }
  if (!date || date === task.date) return false;
  await stRecTaskMove(task.id, date);
  return true;
}

/** Remove a task, with a way back for a moment. */
async function stHomeRemoveTask(taskId) {
  const task = await stRecTask(taskId);
  if (!task) return false;
  const at = stDayOrdered(await stRecTasks(task.planId, task.date)).findIndex((t) => t.id === task.id);
  await stRecTaskRemove(task.id);
  _api.ui.showUndoToast({
    message: 'Task removed',
    undo: async () => {
      const back = await stRecTaskAdd(task.planId, task.date, { title: task.title, kind: task.kind, paperId: task.paperId, minutes: task.minutesPlanned, from: task.from, to: task.to, count: task.count }, { by: task.placedBy === 'user' ? 'user' : 'study' });
      if (!back) return;
      if (at >= 0) await stRecTaskReorder(back.id, at);
      if (task.doneAt) await stRecTaskTick(back.id, { today: task.doneOn || task.date, minutes: task.minutesDone });
    },
  });
  return true;
}

/**
 * Add Task. With nothing given: Home's form opens on the day shown.
 * 'commit' and 'cancel' are the form's own buttons. A task given ({ title,
 * kind, paperId, minutes, date, planId }) is added without the form, to the
 * day named (today when none is).
 */
async function stHomeAddTask(arg) {
  if (arg === 'commit') return _stHome.view ? _stHome.view.commit() : false;
  if (arg === 'cancel') return _stHome.view ? _stHome.view.cancel() : false;
  if (arg && typeof arg === 'object') {
    const task = stHomeDraftTask(arg);
    const today = stPlanToday();
    const planId = Number(arg.planId) || (_stHome.view ? _stHome.view.planId() : 0) || ((await stRecPlans()).find((p) => p.exam >= today) || {}).id || 0;
    if (!task || !planId) return null;
    const made = await stRecTaskAdd(planId, stPlanDateOf(arg.date) || today, task);
    return made ? made.id : null;
  }
  if (!_stHome.view) await stOpenHome();
  for (let i = 0; i < 40 && !(_stHome.view && _stHome.view.ready()); i++) await new Promise((r) => setTimeout(r, 50));
  return _stHome.view ? _stHome.view.openForm() : false;
}

function registerHome(context, token = stActivation()) {
  const id = (v) => (v == null || v === '' ? 0 : Number(v) || 0);
  for (const [name, handler] of [
    ['study.home.tickTask', async (taskId) => (id(taskId) ? !!(await stRecTaskToggle(id(taskId))) : undefined)],
    ['study.home.taskMinutes', async (taskId, minutes) => (id(taskId) && Number.isFinite(Number(minutes)) && Number(minutes) >= 0 ? stRecTaskUpdate(id(taskId), { minutes: Number(minutes) }) : undefined)],
    ['study.home.moveTask', (taskId, to) => (id(taskId) ? stHomeMoveTask(id(taskId), to) : undefined)],
    ['study.home.openTask', (taskId) => (id(taskId) ? stHomeOpenTask(id(taskId)) : undefined)],
    ['study.home.start', (planId) => stHomeStart(id(planId))],
    ['study.home.addTask', (arg) => stHomeAddTask(arg)],
    ['study.home.reorderTask', (taskId, how) => (!id(taskId) ? undefined : how && typeof how === 'object' ? stRecTaskReorder(id(taskId), Number(how.to) || 0) : stRecTaskMoveBy(id(taskId), Number(how) < 0 ? -1 : 1))],
    ['study.home.taskMenu', (taskId) => (_stHome.view && id(taskId) ? _stHome.view.menu(id(taskId)) : undefined)],
    ['study.record.importAgain', () => { stRecordImportSoon(token, 0); return true; }],
  ]) context.subscriptions.push(_api.commands.registerCommand(name, handler));
}

// ── The app's Home ──────────────────────────────────────────────────────────

/** Study's card for the app's Home, from the record: today's hours, phase and tasks of each subject's plan. */
async function stHomeCardNow(today = stPlanToday()) {
  const subjects = await db.all('SELECT id, name, bank_id FROM st_subjects ORDER BY created_at, id');
  const plans = [];
  for (const s of subjects) {
    const plan = await stRecPlanOfSubject(s.id, today);
    if (!plan) continue;
    const tasks = await stRecTasks(plan.id, today);
    const doneToday = (await stRecTasksBetween(plan.id)).filter((t) => stDayTaskDone(t) && (t.doneOn || t.date) === today).reduce((a, t) => a + stDayMinutesOf(t), 0);
    const phase = stDayPhaseOn(plan.phases, today);
    plans.push({ subject: { id: s.id, name: s.name, bankId: s.bank_id || 0 }, eff: stDayEffective(plan, today), phase: phase ? phase.name : '', tasks, carried: await stRecCarried(plan.id, today), doneHours: stPlanRound(doneToday / 60) });
  }
  return stHomeCard(stHomeCardModel(plans));
}

function registerHomeCard(context) {
  if (typeof _api.home?.registerCardProvider !== 'function') return;
  context.subscriptions.push(_api.home.registerCardProvider({
    id: 'today',
    read: () => stHomeCardNow(),
    onDidChange: (listener) => { const offs = [onRecordChanged(() => listener()), onDataChanged(() => listener())]; return { dispose: () => { for (const off of offs) stOff(off); } }; },
  }));
}

// ── The page ────────────────────────────────────────────────────────────────

async function renderHome(host, route, ctx) {
  const ui = _api.ui;
  const block = (parent, className, more = {}) => ui.createBlock(parent, more.tag || 'div', { className, ...(more.text !== undefined ? { text: more.text } : {}), ...(more.attrs ? { attrs: more.attrs } : {}) });
  if (route && route.planId) _stHome.planId = Number(route.planId) || _stHome.planId;

  const page = block(host, 'st-home');
  const inner = block(page, 'st-home__in');
  const head = block(inner, 'st-home__head');
  // Drawn at once, so the tab has its title while the record is read.
  ui.createPageHeader(head, { title: 'Study', front: true });
  const note = block(inner, 'st-home__notes');
  const empty = block(inner, 'st-home__empty');
  const main = block(inner, 'st-home__main');
  const weeks = block(main, 'st-home__weeksbox');
  const stripHost = block(main, 'st-home__striphost');
  const cols = block(main, 'st-home__cols');
  const card = block(cols, 'st-home__day', { attrs: { role: 'region', 'aria-label': 'The day' } });
  const closed = block(card, 'st-home__closed');
  const dayline = block(card, 'st-home__dayline');
  const papersHost = block(card, 'st-home__papers');
  const list = block(card, 'st-home__tasks', { attrs: { role: 'list', 'aria-label': 'Tasks' } });
  const none = block(card, 'st-home__none');
  const formHost = block(card, 'st-home__formhost');
  const carryHost = block(card, 'st-home__carried', { attrs: { role: 'group', 'aria-label': 'Left from the days before' } });
  const sofar = block(cols, 'st-home__sofar', { attrs: { role: 'region', 'aria-label': 'So far' } });
  const said = block(inner, 'st-sr', { attrs: { role: 'status', 'aria-live': 'polite' } });
  for (const n of [note, empty, main, closed, none, formHost, carryHost]) n.hidden = true;
  // The page arrives once: each part settles into place a beat after the one before (the app's settle motion).
  [head, weeks, stripHost, card, sofar].forEach((n, i) => { n.classList.add('px-settle'); n.style.setProperty('--px-i', String(i)); });
  let filled = false;

  let data = null;
  let today = stPlanToday();
  let shown = today;
  let strip = null;
  let form = null;
  let fields = new Map();
  let listOwned = [];
  const cards = new Map();
  const keys = new Map();
  /** Draw a part only when what it shows changed: the focus and the scroll stay where they are. */
  const part = (name, key, draw) => { const k = JSON.stringify(key); if (keys.get(name) === k) return; keys.set(name, k); draw(); };
  const say = (words) => { said.textContent = ''; said.textContent = words; };
  const run = (command, ...args) => void _api.commands.executeCommand(command, ...args);
  const paperName = (id) => { const p = data && data.papers.find((x) => x.id === Number(id)); return p ? p.name : ''; };
  const rowsOf = () => Array.from(list.children).filter((n) => n.classList.contains('st-home__task'));

  const reorder = ui.makeReorderable(list, {
    rows: rowsOf,
    handle: (row) => row.querySelector('.st-home__grip'),
    nameOf: (row) => row.getAttribute('data-name') || 'Task',
    onMove: (from, to) => { const row = rowsOf()[from]; if (row) run('study.home.reorderTask', Number(row.getAttribute('data-task-id')), { to }); },
  });
  ctx.add(reorder);

  // ── The parts ──
  const drawHead = (line) => {
    head.replaceChildren();
    const more = [
      { label: 'New Plan…', icon: 'calendar-plus', onSelect: () => run('study.newPlan', data.subject.id) },
      ...data.others.map((p) => ({ label: `Show ${p.name}`, icon: 'calendar', onSelect: () => { _stHome.planId = p.id; shown = today; keys.clear(); schedule(); } })),
    ];
    ui.createPageHeader(head, { title: data.subject.name, subtitle: `${data.plan.name} · Exam on ${line.date}`, front: true, more });
    const stats = block(head, 'st-home__stats');
    const stat = (figure, label) => { const s = block(stats, 'st-home__stat'); block(s, 'st-home__statn', { text: figure }); block(s, 'st-home__statw', { text: label }); };
    if (line.over) stat('Exam day', 'has come');
    else {
      if (line.before) stat(`${line.week.of} ${line.week.of === 1 ? 'week' : 'weeks'}`, `from ${stHomeDate(data.plan.start)}`);
      else stat(`Week ${line.week.n} of ${line.week.of}`, line.phase || 'no phase');
      stat(String(line.daysToGo), line.daysToGo === 1 ? 'day to go' : 'days to go');
    }
    stat(`${line.done} of ${line.planned} h`, 'this week');
  };

  const drawWeeks = (w) => {
    weeks.replaceChildren();
    const line = block(weeks, 'st-home__weeks', { attrs: { role: 'img', 'aria-label': w.label } });
    for (const wk of w.weeks) block(line, `st-home__week st-home__week--${wk.state}${wk.rest ? ' st-home__week--rest' : ''}`, { tag: 'span' });
    const names = block(weeks, 'st-home__phases', { attrs: { role: 'list', 'aria-label': 'Phases of the plan' } });
    for (const p of w.phases) {
      const item = block(names, `st-home__phase${p.now ? ' st-home__phase--now' : ''}`, { tag: 'span', text: p.name, attrs: { role: 'listitem', ...(p.now ? { 'aria-current': 'step' } : {}) } });
      item.style.flexGrow = String(p.weeks);
    }
  };

  const drawDayline = (eff, tasks) => {
    dayline.replaceChildren();
    block(dayline, 'st-home__dayname', { tag: 'span', text: stHomeDayName(shown, today), attrs: { role: 'heading', 'aria-level': '2' } });
    block(dayline, 'st-home__daywords', { tag: 'span', text: stHomeDayLine(eff, tasks, today) });
    const add = ui.createButton(dayline, { id: 'study.home.addTask', label: 'Add Task', icon: 'plus', kind: 'ghost', size: 'sm', title: `Add a task to ${stHomeDayName(shown, today).toLowerCase()}.`, command: 'study.home.addTask' });
    add.classList.add('st-home__add');
    add.setAttribute('data-st-key', 'add');
  };

  const drawPapers = (ids) => {
    for (const [id, c] of [...cards]) if (!ids.includes(id)) { c.dispose(); cards.delete(id); }
    ids.forEach((id) => {
      if (!cards.has(id)) cards.set(id, stPaperCard(null, id, { level: 3 }));
      papersHost.appendChild(cards.get(id).element);
    });
    papersHost.hidden = !ids.length;
  };

  const focusKey = () => { const a = document.activeElement; const k = a && card.contains(a) ? a.closest('[data-st-key]') : null; return k ? k.getAttribute('data-st-key') : ''; };
  const focusOn = (key) => {
    const n = key ? card.querySelector(`[data-st-key="${key}"]`) : null;
    if (!n) return false;
    (n.matches('button, input') ? n : n.querySelector('input, button') || n).focus();
    return true;
  };

  const drawList = (rows) => {
    const held = focusKey();
    for (const d of listOwned) { try { d.dispose(); } catch { /* gone */ } }
    listOwned = [];
    fields = new Map();
    list.replaceChildren();
    for (const r of rows) {
      const t = r.task;
      const start = r.next && stHomeCanOpen(t, stHomeHas(data, t));
      const row = block(list, `st-home__task${r.done ? ' st-home__task--done' : ''}${start ? ' st-home__task--next' : ''}`, { attrs: { role: 'listitem', 'data-task-id': String(t.id), 'data-name': t.title } });
      block(row, 'st-home__grip', { tag: 'span', attrs: { 'aria-hidden': 'true', title: 'Drag to reorder' } });
      const tick = ui.createIconButton(row, { id: `study.home.tick.${t.id}`, icon: r.done ? 'circle-check' : 'circle', title: t.title, size: 'sm', command: 'study.home.tickTask', args: [t.id] });
      tick.setAttribute('aria-pressed', r.done ? 'true' : 'false');
      tick.classList.add('st-home__tick');
      tick.setAttribute('data-st-key', `tick:${t.id}`);
      block(row, 'st-home__words', { tag: 'span', text: t.title });
      const mins = ui.createNumberField(row, {
        id: `study.home.minutes.${t.id}`, label: `Minutes for ${t.title}`, value: r.minutes, min: 0, max: 1440, step: 5, unit: 'min',
        hint: r.done ? 'The minutes it took.' : 'The minutes it is planned at.',
        onChange: (n) => run('study.home.taskMinutes', t.id, n === null ? 0 : n),
      });
      mins.element.classList.add('st-home__mins');
      mins.element.setAttribute('data-st-key', `min:${t.id}`);
      fields.set(t.id, mins);
      listOwned.push(mins);
      if (start) {
        const go = ui.createButton(row, { id: `study.home.start.${t.id}`, label: 'Start', icon: 'play', kind: 'primary', size: 'sm', title: `Open what "${t.title}" works on.`, command: 'study.home.openTask', args: [t.id] });
        go.setAttribute('aria-label', `Start: ${t.title}`);
        go.setAttribute('data-st-key', `start:${t.id}`);
      }
      const more = ui.createIconButton(row, { id: `study.home.more.${t.id}`, icon: 'ellipsis', title: `More Actions: ${t.title}`, size: 'sm', command: 'study.home.taskMenu', args: [t.id] });
      more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('data-st-key', `more:${t.id}`);
    }
    list.hidden = !rows.length;
    reorder.refresh();
    if (held && !card.contains(document.activeElement)) { if (!focusOn(held)) focusOn('add'); }
  };

  const drawCarried = (tasks) => {
    const held = focusKey();
    carryHost.replaceChildren();
    carryHost.hidden = !tasks.length;
    for (const t of tasks) {
      const row = block(carryHost, 'st-home__carry');
      block(row, 'st-home__carryfrom', { tag: 'span', text: stHomeFrom(t.date, today) });
      block(row, 'st-home__carrywords', { tag: 'span', text: t.title });
      const to = ui.createButton(row, { id: `study.home.carry.today.${t.id}`, label: 'Move to Today', icon: 'calendar-check', size: 'sm', title: `Put "${t.title}" among today's tasks.`, command: 'study.home.moveTask', args: [t.id, 'today'] });
      to.setAttribute('aria-label', `Move to Today: ${t.title}`);
      to.setAttribute('data-st-key', `carry:${t.id}`);
      const tm = ui.createButton(row, { id: `study.home.carry.tomorrow.${t.id}`, label: 'Tomorrow', icon: 'arrow-right', kind: 'ghost', size: 'sm', title: `Put "${t.title}" on tomorrow.`, command: 'study.home.moveTask', args: [t.id, 'tomorrow'] });
      tm.setAttribute('aria-label', `Tomorrow: ${t.title}`);
      tm.setAttribute('data-st-key', `carrytm:${t.id}`);
    }
    if (held && held.startsWith('carry') && !card.contains(document.activeElement)) { if (!focusOn(held)) focusOn('add'); }
  };

  const drawSoFar = (rows) => {
    sofar.replaceChildren();
    block(sofar, 'st-home__sofarh', { text: 'So far', attrs: { role: 'heading', 'aria-level': '2' } });
    for (const r of rows) {
      const row = block(sofar, 'st-home__sofarrow');
      const words = block(row, 'st-home__sofarwords');
      block(words, 'st-home__sofarlabel', { tag: 'span', text: r.label });
      block(words, 'st-home__sofarfig', { tag: 'span', text: ` ${r.figure}` });
      const bar = block(row, 'st-home__sofarbar', { attrs: { 'aria-hidden': 'true' } });
      // The bars fill from their base the first time the page is drawn, and only then.
      block(bar, filled ? '' : 'px-fill-x', { tag: 'span' }).style.width = `${Math.round(r.part * 100)}%`;
    }
    filled = true;
  };

  const drawClosed = (c) => {
    closed.replaceChildren();
    closed.hidden = !c;
    if (!c) return;
    block(closed, 'st-home__closedh', { text: 'Done for today', attrs: { role: 'heading', 'aria-level': '2' } });
    block(closed, 'st-home__closedline', { text: c.done });
    if (c.tomorrow) block(closed, 'st-home__closedtm', { text: c.tomorrow });
  };

  const drawNotes = (partial) => {
    note.replaceChildren();
    note.hidden = !partial.length;
    for (const p of partial) {
      const line = block(note, 'st-home__note', { attrs: { role: 'status' } });
      block(line, 'st-home__notewords', { tag: 'span', text: `${p.name || 'A plan'} could not be read in full. ${p.note || ''}`.trim() });
      ui.createButton(line, { id: `study.home.importAgain.${p.key}`, label: 'Try Again', icon: 'refresh-cw', kind: 'ghost', size: 'sm', title: 'Read it again from its page and databases.', command: 'study.record.importAgain' });
    }
  };

  const drawEmpty = (state) => {
    head.replaceChildren();
    ui.createPageHeader(head, { title: 'Study', front: true });
    empty.replaceChildren();
    const words = state === 'noSubject' ? 'No subject yet. A subject holds an exam\'s papers and your work on them.'
      : state === 'waiting' ? 'Reading the plan…'
      : state === 'partial' ? 'The plan is not on Home yet.'
      : 'No plan yet. A plan gives each day its paper and its tasks.';
    block(empty, 'st-home__emptywords', { text: words, attrs: { role: 'status' } });
    if (state === 'noSubject') ui.createButton(empty, { id: 'study.home.newSubject', label: 'New Subject…', icon: 'plus', title: 'A subject: its papers, their files and your notes.', command: 'study.newSubject' });
    else if (state === 'noPlan') ui.createButton(empty, { id: 'study.home.newPlan', label: 'New Plan…', icon: 'calendar-plus', title: 'A plan: the exam\'s date, your week and the phases.', command: 'study.newPlan' });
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
    if (!data || data.state !== 'plan') return false;
    if (form) { form.titleInput.focus(); return true; }
    formHost.hidden = false;
    const box = block(formHost, 'st-home__form', { attrs: { role: 'group', 'aria-label': `New task, ${stHomeDayName(shown, today).toLowerCase()}` } });
    const title = ui.createInput(box, { id: 'study.home.add.title', label: 'Task title', placeholder: 'What to do' });
    title.element.classList.add('st-home__formtitle');
    const titleInput = title.element.querySelector('input');
    const eff = stDayEffective(data.plan, shown);
    const paper = ui.createDropdown(box, { id: 'study.home.add.paper', ariaLabel: 'Paper', selected: String(stHomePaperOfDay(eff, data.tasksByDate.get(shown) || []) || 0), items: [{ value: '0', label: 'No paper' }, ...data.papers.filter((p) => !p.removed).map((p) => ({ value: String(p.id), label: p.name }))] });
    const kind = ui.createDropdown(box, { id: 'study.home.add.kind', ariaLabel: 'Kind of task', selected: 'other', items: ST_TASK_KINDS.map((k) => ({ value: k, label: ST_HOME_KIND_WORDS[k] || k })) });
    const minutes = ui.createNumberField(box, { id: 'study.home.add.minutes', label: 'Minutes', min: 0, max: 1440, step: 5, unit: 'min', onSubmit: () => void commit() });
    const acts = block(box, 'st-home__formacts');
    ui.createButton(acts, { id: 'study.home.add.commit', label: 'Add', icon: 'check', size: 'sm', title: 'Add the task to the day.', command: 'study.home.addTask', args: ['commit'] });
    ui.createButton(acts, { id: 'study.home.add.cancel', label: 'Cancel', icon: 'x', kind: 'ghost', size: 'sm', command: 'study.home.addTask', args: ['cancel'] });
    const why = block(box, 'st-home__formwhy', { attrs: { role: 'alert' } });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeForm(true); }
      else if (e.key === 'Enter' && e.target === titleInput) { e.preventDefault(); void commit(); }
    };
    box.addEventListener('keydown', onKey);
    form = { box, title, titleInput, paper, kind, minutes, why, date: shown, owned: [title, minutes, paper, kind, { dispose: () => box.removeEventListener('keydown', onKey) }] };
    titleInput.focus();
    return true;
  };
  const commit = async () => {
    if (!form || form.busy) return false;
    const task = stHomeDraftTask({ title: form.title.value, kind: form.kind.value, paperId: form.paper.value, minutes: form.minutes.value });
    if (!task) {
      form.why.textContent = 'A task needs a title.';
      form.titleInput.setAttribute('aria-invalid', 'true');
      form.titleInput.focus();
      return false;
    }
    form.busy = true;
    const made = await stRecTaskAdd(data.plan.id, form.date, task).catch(() => null);
    if (ctx.disposed()) return false;
    if (!made) { form.busy = false; form.why.textContent = 'The task could not be added.'; return false; }
    closeForm(true);
    say(`${task.title} added.`);
    return true;
  };

  // ── The task menu ──
  const menu = (taskId) => {
    const row = rowsOf().find((n) => n.getAttribute('data-task-id') === String(taskId));
    const task = data && data.state === 'plan' ? (data.tasksByDate.get(shown) || []).find((t) => t.id === taskId) : null;
    if (!row || !task) return false;
    const tomorrow = stPlanAddDays(today, 1);
    const items = [
      ...(stHomeCanOpen(task, stHomeHas(data, task)) ? [{ label: 'Open', icon: 'arrow-up-right', onSelect: () => run('study.home.openTask', task.id) }] : []),
      { label: 'Change Minutes', icon: 'clock', onSelect: () => { setTimeout(() => { const f = fields.get(task.id); if (f && !ctx.disposed()) f.focus(); }, 60); } },
      { separator: true },
      ...reorder.menuItems(row),
      { separator: true },
      ...(task.date !== today ? [{ label: 'Move to Today', icon: 'calendar-check', onSelect: () => run('study.home.moveTask', task.id, 'today') }] : []),
      ...(task.date !== tomorrow ? [{ label: 'Move to Tomorrow', icon: 'arrow-right', onSelect: () => run('study.home.moveTask', task.id, 'tomorrow') }] : []),
      { label: 'Move to…', icon: 'calendar', onSelect: () => run('study.home.moveTask', task.id) },
      { separator: true },
      { label: 'Remove', icon: 'trash-2', danger: true, onSelect: () => void stHomeRemoveTask(task.id) },
    ];
    ui.showContextMenu(row.querySelector(`[data-st-key="more:${taskId}"]`) || row, items);
    return true;
  };

  // ── Drawing ──
  const draw = () => {
    if (!data) return;
    const isPlan = data.state === 'plan';
    main.hidden = !isPlan;
    empty.hidden = isPlan;
    part('notes', data.partial, () => drawNotes(data.partial));
    if (!isPlan) { closeForm(false); part('head', ['empty', data.state], () => drawEmpty(data.state)); return; }
    const plan = data.plan;
    const week = stDayWeek(plan, today);
    if (!week.some((d) => d.date === shown)) shown = today;
    const tasks = data.tasksByDate.get(shown) || [];
    const eff = stDayEffective(plan, shown);
    const line = stHomeExamLine(plan, today, data.hoursWeek);
    part('head', [data.subject.name, plan.name, line, data.others.map((p) => [p.id, p.name])], () => drawHead(line));
    const w = stHomeWeeks(plan, today);
    part('weeks', w, () => drawWeeks(w));
    const days = stHomeStrip(plan, today, data.tasksByDate, paperName);
    part('strip', [days, shown], () => {
      if (strip) { strip.update(days, shown); return; }
      strip = ui.createDayStrip(stripHost, { id: 'study.home.days', label: 'Days, Monday to Sunday', days, value: shown, onChange: (date) => { shown = date; closeForm(false); draw(); } });
      ctx.add(strip);
    });
    const rows = stHomeRows(tasks);
    const isToday = shown === today;
    const c = isToday && stDayClosed(tasks) ? stHomeClosed(plan, today, tasks, data.tasksByDate, paperName) : null;
    part('closed', c, () => drawClosed(c));
    part('dayline', [shown, today, eff, stHomeDayLine(eff, tasks, today)], () => drawDayline(eff, tasks));
    const paperIds = stHomePapersOfDay(eff, tasks);
    part('papers', paperIds, () => drawPapers(paperIds));
    // A field he is typing in is not drawn over: the rows wait for it.
    const a = document.activeElement;
    const typing = [...fields.values()].some((f) => f.input === a && a.value.trim() !== (f.value === null ? '' : String(f.value)));
    if (typing) schedule(600);
    else part('list', [shown, rows.map((r) => [r.task.id, r.task.title, r.done, r.minutes, r.next && stHomeCanOpen(r.task, stHomeHas(data, r.task))])], () => drawList(rows));
    const offWords = eff.off && !tasks.length ? (eff.breakName ? `A day off: ${eff.breakName}. Nothing is planned.` : 'A day off. Nothing is planned.') : !tasks.length ? 'No tasks on this day yet.' : '';
    part('none', offWords, () => { none.textContent = offWords; none.hidden = !offWords; });
    const carried = isToday ? data.carried : [];
    part('carried', [today, carried.map((t) => [t.id, t.title, t.date])], () => drawCarried(carried));
    const far = stHomeSoFar(data.soFar, stHomeTools(data.papers));
    part('sofar', far, () => drawSoFar(far));
  };

  let timer = 0;
  let loading = false;
  let again = false;
  const load = async () => {
    if (loading) { again = true; return; }
    loading = true;
    try {
      do {
        again = false;
        today = stPlanToday();
        const next = await stHomeLoad(today, _stHome.planId).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] Home could not be read:', err && err.message); return null; });
        if (ctx.disposed()) return;
        if (next) { data = next; draw(); }
      } while (again && !ctx.disposed());
    } finally { loading = false; }
  };
  function schedule(delay = 40) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!ctx.disposed()) void load(); }, delay);
  }

  const view = { openForm, commit, cancel: () => { closeForm(true); return true; }, menu, planId: () => (data && data.plan ? data.plan.id : 0), ready: () => !!data };
  _stHome.view = view;
  // The tools' reports ("So far", a task's Start) are read once something shows them.
  stProgressWant();
  const offs = [onRecordChanged(() => schedule()), onDataChanged(() => schedule()), bus.on('progress', () => schedule()), stAtEachNewDay(() => { shown = stPlanToday(); schedule(0); })];
  ctx.add({
    dispose: () => {
      clearTimeout(timer);
      for (const off of offs) stOff(off);
      for (const d of listOwned) { try { d.dispose(); } catch { /* gone */ } }
      for (const c of cards.values()) c.dispose();
      closeForm(false);
      if (_stHome.view === view) _stHome.view = null;
    },
  });
  await load();
}
