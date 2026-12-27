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

/** Open Home; with a plan, Home on that plan (the plan rides in the place's address, so each pane keeps its own). */
function stOpenHome(planId) {
  return stOpenPane({ view: 'home', ...(Number(planId) ? { planId: Number(planId) } : {}) });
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
  // The ties first: whether a task's tool holds its work is worked out from them as the page draws.
  await stTiesLoad();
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
    case 'problems': case 'cards': case 'mixed': case 'hard': case 'new': case 'starred': case 'due': case 'quiz': return !!has.tool;
    case 'exam': return !!has.exam;
    default: return false;
  }
}

/** The papers a task's work in a tool is of, as the tools' groups are matched ([{ name, also }]): its own paper (by id, else the one its words name), every paper of the subject for mixed and hard problems, and for the ones a tool chooses when the task names no paper. */
function stHomeUnitsOf(task, papers) {
  if (task.kind === 'mixed' || task.kind === 'hard' || (stIsPick(task.kind) && !Number(task.paperId))) return stLiveUnits(papers);
  const named = stTodayTarget(task.title);
  const paper = (papers || []).find((p) => p.id === Number(task.paperId)) || (named && named.unit ? (papers || []).find((p) => stSubjectSameName(p.name, named.unit)) : null) || null;
  return paper ? [{ id: paper.id, subjectId: paper.subjectId, name: paper.name, also: paper.alsoCalled }] : [];
}

/** The practice exam a task names. */
function stExamNameOf(task) {
  const named = stTodayTarget(task.title);
  return named && named.kind === 'exam' ? named.unit : String(task.title || '');
}

/** Papers as the tools' groups are matched, the removed ones left out. */
const stLiveUnits = (papers) => (papers || []).filter((p) => !p.removed).map((p) => ({ id: p.id, subjectId: p.subjectId, name: p.name, also: p.alsoCalled }));

/** Does a tool ([{ provider, groups }]'s entry) hold problems for these papers: so its practice exams are this subject's too, not another's. */
const stToolIsOfSubject = (entry, units) => stWorkHolders('problems', units, [entry]).length > 0;

/** The tool that holds a practice exam of this name for the subject of these papers, or null. */
function stExamHolder(name, papers, providers = [..._stProgressProviders.values()]) {
  const units = stLiveUnits(papers);
  return providers.find((e) => (e.exams || []).some((x) => stSubjectSameName(x, name)) && stToolIsOfSubject(e, units)) || null;
}

/** What stHomeCanOpen asks of a task, from the day's data: `tool` only when a tool holds work of the task's kind for its paper and can open it. */
function stHomeHas(data, task, providers = [..._stProgressProviders.values()]) {
  const paper = data.papers.find((p) => p.id === Number(task.paperId)) || null;
  const files = data.files.get(Number(task.paperId)) || [];
  const what = ST_WORK_OF_KIND[task.kind] || '';
  return {
    guide: files.some((f) => f.kind === 'guide' && f.path),
    notes: !!(paper && paper.notesPageId) || files.some((f) => f.kind === 'notes' && f.pageId),
    tool: !!what && what !== 'exam' && stWorkCanOpen(what, stWorkHolders(what, stHomeUnitsOf(task, data.papers), providers)),
    exam: (data.files.get(0) || []).some((f) => f.kind === 'exam' && f.path) || (task.kind === 'exam' && !!stExamHolder(stExamNameOf(task), data.papers, providers)),
  };
}

// ── What the commands do ────────────────────────────────────────────────────

/** Open what a task works on: a reading its paper's guide at the page reached within the task's pages, else at its first page (stStartPage), notes the paper's page, a practice exam its file, problems, cards and quizzes the tool that holds that kind of work for its paper. */
async function stHomeOpenTaskNow(task) {
  const plan = await stRecPlan(task.planId);
  if (!plan) return false;
  const named = stTodayTarget(task.title);
  let paper = task.paperId ? await stRecPaper(task.paperId) : null;
  if (!paper && named && named.unit) paper = await stRecPaperByName(plan.subjectId, named.unit);
  // The task's own name for its work: a tool that keeps what it opened for it opens the same again.
  const key = `study:task:${task.id}`;
  switch (task.kind) {
    case 'read': {
      if (!paper) return false;
      const guide = (await stRecPaperFiles(paper.subjectId, paper.id)).find((f) => f.kind === 'guide' && f.path);
      return stPaperOpen(paper.id, 'guide', '', stStartPage(task, guide ? guide.pageReached : 0, named && named.page));
    }
    case 'notes': return paper ? stPaperOpen(paper.id, 'notes') : false;
    case 'exam': {
      // A tool that holds the exam opens it as a sitting with the task's minutes on its clock; else the exam's file.
      const want = stExamNameOf(task);
      const holder = stExamHolder(want, await stRecPapers(plan.subjectId));
      if (holder && (await holder.provider.openWork({ what: 'exam', title: want, minutes: task.minutesPlanned, key }).catch(() => false)) === true) return true;
      const exams = (await stRecPaperFiles(plan.subjectId, 0)).filter((f) => f.kind === 'exam' && f.path);
      return stPaperOpenFile(exams.find((f) => stSubjectSameName(stUnitStem(f.label), want)) || (exams.length === 1 ? exams[0] : null));
    }
    case 'quiz': return stWorkOpen('quiz', [], { index: task.from, of: task.to, title: task.title });
    case 'problems': case 'cards': case 'mixed': case 'hard': case 'new': case 'starred': case 'due': {
      // The problems a tool chooses are a quiz a day of one name: the day tells them apart.
      const pick = stIsPick(task.kind) ? { pick: task.kind, title: `${task.title}, ${stHomeDate(task.date)}`, ...(task.tag ? { tag: task.tag } : {}) } : {};
      const range = { key, title: task.title, ...(task.from ? { from: task.from, to: task.to || task.from } : {}), ...(task.count ? { count: task.count } : {}), ...(task.kind === 'hard' ? { state: 'poor' } : {}), ...pick };
      return stWorkOpen(ST_WORK_OF_KIND[task.kind], stHomeUnitsOf(task, await stRecPapers(plan.subjectId, { removed: true })), range);
    }
    default: return false;
  }
}

/** Start on a task: its work opens with the Study bar over it (74-start.js); with `how` 'open', the work opens alone. */
async function stHomeOpenTask(taskId, how = 'start') {
  const task = await stRecTask(taskId);
  if (!task) return false;
  const opened = await (how === 'open' ? stHomeOpenTaskNow(task) : stBarSession(task.id)).catch(() => false);
  if (!opened) await _api.window.showInformationMessage(`Nothing to open for "${task.title}": its file, page or problems are not in the subject (a guide in the paper's files, its page in Notes, the exam among the files, or problems and quizzes in a tool that is on).`);
  return opened;
}

/** The next task not ticked today, opened where its work is; with none, Home says so. */
async function stHomeStart(planId) {
  const today = stPlanToday();
  const at = stTaskView();
  const plan = (planId ? await stRecPlan(planId) : null) || (at ? await stRecPlan(at.planId()) : null) || (await stRecPlans()).find((p) => p.exam >= today) || null;
  if (!plan) { await stOpenHome(); return false; }
  const next = stHomeRows(await stRecTasks(plan.id, today)).find((r) => r.next);
  if (!next) { await stOpenHome(plan.id); return false; }
  return stHomeOpenTask(next.task.id);
}

/** Move a task to a day: 'today', 'tomorrow', a date, or (nothing given) the day he picks from today to the day before the exam. */
async function stHomeMoveTask(taskId, to) {
  const task = await stRecTask(taskId);
  if (!task) return false;
  const today = stPlanToday();
  let date = to === 'today' ? today : to === 'tomorrow' ? stPlanAddDays(today, 1) : stPlanDateOf(to);
  if (!date) {
    const pick = await _api.window.showQuickPick(stTaskMoveDays(await stRecPlan(task.planId), task, today), { placeholder: `Move "${task.title}" to which day?` });
    date = pick && !Array.isArray(pick) ? pick.id : '';
  }
  if (!date || date === task.date) return false;
  // A day that cannot take work is refused in words, where he is: none is moved there.
  const refused = stDayRefusal(await stRecPlan(task.planId), date, today);
  if (refused) { stSay(refused); void _api.window.showInformationMessage(refused); return false; }
  await stRecTaskMove(task.id, date);
  stSay(`Moved ${task.title} to ${stHomeDate(date, { weekday: true })}.`);
  return true;
}

/** Remove a task, with a way back for a moment: Undo puts it back exactly as it was (stRecTaskRestore). */
async function stHomeRemoveTask(taskId) {
  const kept = await stRecTaskKeep(taskId);
  if (!kept) return false;
  await stRecTaskRemove(kept.task.id);
  stSay(`${kept.task.title} removed.`);
  _api.ui.showUndoToast({ message: 'Task removed', undo: async () => { await stRecTaskRestore(kept); stSay(`${kept.task.title} put back.`); } });
  return true;
}

/** Put a task on a day, or on each study day `repeat` reaches from it, with Undo for the many. Resolves the task's id, how many days it went on, or null. */
async function stHomeAddOn(planId, date, task, repeat = '') {
  if (!repeat) { const made = await stRecTaskAdd(planId, date, task); return made ? made.id : null; }
  const days = stRepeatDays(await stRecPlan(planId), date, repeat);
  const series = await stRecTaskAddSeries(planId, days, task);
  if (!series) return null;
  _api.ui.showUndoToast({ message: `Added to ${days.length} study ${days.length === 1 ? 'day' : 'days'}`, undo: async () => { await stRecTasksTake(await stRecSeriesFrom({ planId, series, date })); stSay(`${task.title} taken off again.`); } });
  return days.length;
}

/** Remove a task and the rest of its series from its day on; the ones ticked stay. Undo puts them back. */
async function stHomeRemoveSeries(taskId) {
  const task = await stRecTask(taskId);
  const kept = await stRecTasksTake(await stRecSeriesFrom(task));
  if (!kept.length) return false;
  stSay(`${task.title} removed from ${kept.length} ${kept.length === 1 ? 'day' : 'days'}.`);
  _api.ui.showUndoToast({ message: `Removed from ${kept.length} ${kept.length === 1 ? 'day' : 'days'}`, undo: async () => { await stRecTasksPutBack(kept); stSay(`${task.title} put back.`); } });
  return true;
}

/**
 * Add Task. With nothing given: the form opens on the day shown, in the pane
 * the command is for (`key`: the list a button belongs to; without one, the
 * pane with the focus, and Home is opened when no list is on screen).
 * 'commit' and 'cancel' are the form's own buttons. A task given ({ title,
 * kind, paperId, minutes, count, tag, date, repeat, planId }) is added without
 * the form, to the day named (today when none is), or from it to each study
 * day `repeat` reaches ('week', 'phase', 'exam').
 */
async function stHomeAddTask(arg, key) {
  if (arg === 'commit' || arg === 'cancel') { const v = stTaskView(key); return v ? v[arg]() : false; }
  if (arg && typeof arg === 'object') {
    const task = stHomeDraftTask(arg);
    const today = stPlanToday();
    const at = stTaskView();
    const planId = Number(arg.planId) || (at ? at.planId() : 0) || ((await stRecPlans()).find((p) => p.exam >= today) || {}).id || 0;
    if (!task || !planId) return null;
    return stHomeAddOn(planId, stPlanDateOf(arg.date) || today, task, ST_REPEATS.includes(arg.repeat) ? arg.repeat : '');
  }
  if (!stTaskView(key)) await stOpenHome();
  for (let i = 0; i < 40 && !(stTaskView(key) && stTaskView(key).ready()); i++) await new Promise((r) => setTimeout(r, 50));
  const v = stTaskView(key);
  return v ? v.openForm() : false;
}

function registerHome(context, token = stActivation()) {
  const id = (v) => (v == null || v === '' ? 0 : Number(v) || 0);
  for (const [name, handler] of [
    ['study.home.tickTask', async (taskId) => (id(taskId) ? !!(await stRecTaskToggle(id(taskId))) : undefined)],
    // With the minutes: they are set. Without: Home shows the field to type them in.
    ['study.home.taskMinutes', async (taskId, minutes, key) => (!id(taskId) ? undefined
      : minutes === undefined || minutes === null || minutes === '' ? (stTaskView(key, id(taskId)) ? stTaskView(key, id(taskId)).editMinutes(id(taskId)) : undefined)
      : Number.isFinite(Number(minutes)) && Number(minutes) >= 0 ? stRecTaskUpdate(id(taskId), { minutes: Number(minutes) }) : undefined)],
    ['study.home.moveTask', (taskId, to) => (id(taskId) ? stHomeMoveTask(id(taskId), to) : undefined)],
    ['study.home.openTask', (taskId, how) => (id(taskId) ? stHomeOpenTask(id(taskId), how === 'open' ? 'open' : 'start') : undefined)],
    ['study.home.start', (planId) => stHomeStart(id(planId))],
    ['study.home.addTask', (arg, key) => stHomeAddTask(arg, key)],
    ['study.home.reorderTask', (taskId, how) => (!id(taskId) ? undefined : how && typeof how === 'object' ? stRecTaskReorder(id(taskId), Number(how.to) || 0) : stRecTaskMoveBy(id(taskId), Number(how) < 0 ? -1 : 1))],
    ['study.home.taskMenu', (taskId, key) => (id(taskId) && stTaskView(key, id(taskId)) ? stTaskView(key, id(taskId)).menu(id(taskId)) : undefined)],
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

/** Every subject with how many papers it holds and the last day work was logged on it. */
const ST_HOME_SUBJECTS_SQL = `
  SELECT s.id, s.name, s.created_at,
    (SELECT COUNT(*) FROM st_papers p WHERE p.subject_id = s.id AND p.removed = 0) AS papers,
    (SELECT MAX(l.day) FROM st_work_log l WHERE l.subject_id = s.id) AS last_day
  FROM st_subjects s`;

/** What Study's card and its subjects on the app's Home listen to. */
const stHomeHeard = (listener) => { const offs = [onRecordChanged(() => listener()), onDataChanged(() => listener())]; return { dispose: () => { for (const off of offs) stOff(off); } }; };

function registerHomeCard(context) {
  if (typeof _api.home?.registerCardProvider !== 'function') return;
  context.subscriptions.push(_api.home.registerCardProvider({
    id: 'today',
    // No card for today and no subject at all: Study's first step.
    read: async () => (await stHomeCardNow()) || ((await db.get('SELECT COUNT(*) AS n FROM st_subjects')).n ? null : ST_HOME_FIRST_STEP),
    onDidChange: stHomeHeard,
  }));
  // Its subjects, among the things last worked on.
  if (typeof _api.home.registerSource !== 'function') return;
  const subjects = async (where = '', params = []) => stHomeSubjectItems(await db.all(`${ST_HOME_SUBJECTS_SQL}${where}`, params), stNow(), (id) => _api.commands.executeCommand('study.openSubject', id));
  context.subscriptions.push(_api.home.registerSource({
    id: 'subjects', label: 'Study',
    listRecent: async (limit) => (await subjects()).slice(0, limit),
    find: async (ids) => { const want = ids.map(Number).filter(Boolean); return want.length ? subjects(` WHERE s.id IN (${want.map(() => '?').join(', ')})`, want) : []; },
    onDidChange: stHomeHeard,
  }));
}

// ── The page ────────────────────────────────────────────────────────────────

async function renderHome(host, route, ctx) {
  /** The plan this pane is on (0: the soonest); its own, so two panes can be on two plans. */
  let wantPlan = route && route.planId ? Number(route.planId) || 0 : 0;
  let data = null;

  const page = _api.ui.createBlock(host, 'div', { className: 'st-home' });
  const inner = _api.ui.createBlock(page, 'div', { className: 'st-home__in' });
  const p = stPageParts(ctx, page, inner, () => data);
  const { ui, block, part, keys, say, run, paperName } = p;
  const head = block(inner, 'st-home__head');
  // Drawn at once, so the tab has its title while the record is read.
  ui.createPageHeader(head, { title: 'Study', front: true });
  const note = block(inner, 'st-home__notes');
  const empty = block(inner, 'st-home__empty');
  const main = block(inner, 'st-home__main');
  const weeks = block(main, 'st-home__weeksbox');
  const stripHost = block(main, 'st-home__striphost');
  const weekline = block(main, 'st-home__weekline');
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
  for (const n of [note, empty, main, closed, none, formHost, carryHost, weekline]) n.hidden = true;
  // The page arrives once: each part settles into place a beat after the one before (the app's settle motion).
  [head, weeks, stripHost, card, sofar].forEach((n, i) => { n.classList.add('px-settle'); n.style.setProperty('--px-i', String(i)); });
  let filled = false;

  let today = stPlanToday();
  let shown = today;
  let strip = null;
  const cards = new Map();

  let schedule = () => {};
  const rows = stTaskRows(ctx, {
    pane: page, card, list, formHost, drops: stripHost,
    state: () => (data && data.state === 'plan' ? { plan: data.plan, papers: data.papers, today, shown, tasks: data.tasksByDate.get(shown) || [], has: (task) => stHomeHas(data, task) } : null),
    say, redraw: () => draw(), later: (ms) => schedule(ms),
  });
  const closeForm = (refocus) => rows.closeForm(refocus);
  const focusKey = () => rows.focusKey();
  const focusOn = (key) => rows.focusOn(key);

  // ── The parts ──
  const drawHead = () => {
    const more = [
      { label: 'New Plan…', icon: 'calendar-plus', onSelect: () => run('study.newPlan', data.subject.id) },
      ...data.others.map((o) => ({ label: `Show ${o.name}`, icon: 'calendar', onSelect: () => { wantPlan = o.id; shown = today; keys.clear(); rows.reset(); schedule(); } })),
    ];
    stStudyHead(head, p, { view: 'home', plan: data.plan, subject: data.subject, hoursWeek: data.hoursWeek, today, more });
  };

  const drawWeeks = (w) => {
    weeks.replaceChildren();
    // One grid for the bar and the names: a column a week, so each name sits under its own weeks.
    const grid = block(weeks, 'st-home__weekgrid');
    grid.style.setProperty('--st-weeks', String(Math.max(1, w.weeks.length)));
    const line = block(grid, 'st-home__weeks', { attrs: { role: 'img', 'aria-label': w.label } });
    for (const wk of w.weeks) block(line, `st-home__week st-home__week--${wk.state}${wk.rest ? ' st-home__week--rest' : ''}`, { tag: 'span' });
    const names = block(grid, 'st-home__phases', { attrs: { role: 'list', 'aria-label': 'Phases of the plan' } });
    const startOf = (name) => { const ph = (data.plan.phases || []).find((x) => x.name === name); return ph ? stDayWeekOf(data.plan.start, data.plan.exam, ph.start).n : 1; };
    for (const c of stHomePhaseSpans(w, startOf)) {
      const cell = block(names, `st-home__phasecell${c.now ? ' st-home__phasecell--now' : ''}`, { tag: 'span', attrs: { role: 'presentation' } });
      cell.style.gridColumn = `${c.from} / span ${c.span}`;
      // A name cut short in a narrow pane is whole in the list's words: each phase is a list item read in full.
      for (const ph of c.phases) block(cell, `st-home__phase${ph.now ? ' st-home__phase--now' : ''}`, { tag: 'span', text: ph.name, attrs: { role: 'listitem', ...(ph.now ? { 'aria-current': 'step' } : {}) } });
    }
  };

  const drawDayline = (eff, tasks) => {
    dayline.replaceChildren();
    block(dayline, 'st-home__dayname', { tag: 'span', text: stHomeDayName(shown, today), attrs: { role: 'heading', 'aria-level': '2' } });
    block(dayline, 'st-home__daywords', { tag: 'span', text: stHomeDayLine(eff, tasks, today) });
    const add = ui.createButton(dayline, { id: 'study.home.addTask', label: 'Add Task', icon: 'plus', kind: 'ghost', size: 'sm', title: `Add a task to ${stHomeDayName(shown, today).toLowerCase()}.`, command: 'study.home.addTask', args: [null, rows.key] });
    add.classList.add('st-home__add');
    add.setAttribute('data-st-key', 'add');
  };

  const drawPapers = (ids) => {
    for (const [id, c] of [...cards]) if (!ids.includes(id)) { c.dispose(); cards.delete(id); }
    ids.forEach((id) => {
      if (!cards.has(id)) cards.set(id, stPaperCard(null, id, { level: 3, open: true }));
      papersHost.appendChild(cards.get(id).element);
    });
    papersHost.hidden = !ids.length;
  };

  /** What is left of the week (today and the days after it) against its work not ticked: the hours to spare, or how far over, with Replan… offered when it is over. */
  const drawWeekline = (w) => {
    weekline.replaceChildren();
    weekline.hidden = false;
    const words = block(weekline, `st-home__weekwords${stPlanOver(w) ? ' st-home__weekwords--over' : ''}`, { tag: 'span', attrs: { role: 'status' } });
    block(words, '', { tag: 'span', text: `${stWeekLineWords(w)} this week` });
    block(words, 'st-home__weekdetail', { tag: 'span', text: ` · ${stWeekLineDetail(w)}` });
    if (stPlanOver(w)) ui.createButton(weekline, { id: 'study.home.replan', label: 'Replan…', icon: 'refresh-cw', kind: 'ghost', size: 'sm', title: 'See where Study would move its own tasks, then decide. Nothing you placed is moved.', command: 'study.plan.replan', args: [{ planId: data.plan.id, from: 'home' }] });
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

  const drawSoFar = (far) => {
    sofar.replaceChildren();
    block(sofar, 'st-home__sofarh', { text: 'So far', attrs: { role: 'heading', 'aria-level': '2' } });
    for (const r of far) {
      const row = block(sofar, 'st-home__sofarrow');
      const words = block(row, 'st-home__sofarwords');
      block(words, 'st-home__sofarlabel', { tag: 'span', text: r.label });
      block(words, 'st-home__sofarfig', { tag: 'span', text: ` ${r.figure}` });
      const bar = block(row, 'st-home__sofarbar', { attrs: { 'aria-hidden': 'true' } });
      // The bars fill from their base the first time the page is drawn, and only then.
      block(bar, filled ? '' : 'px-fill-x', { tag: 'span' }).style.width = `${Math.round(r.part * 100)}%`;
      if (r.note) block(row, 'st-home__sofarnote', { text: r.note }); // what the figure is made of, in words under its bar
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
    for (const n of partial) {
      const line = block(note, 'st-home__note', { attrs: { role: 'status' } });
      block(line, 'st-home__notewords', { tag: 'span', text: `${n.name || 'A plan'} could not be read in full. ${n.note || ''}`.trim() });
      ui.createButton(line, { id: `study.home.importAgain.${n.key}`, label: 'Try Again', icon: 'refresh-cw', kind: 'ghost', size: 'sm', title: 'Read it again from its page and databases.', command: 'study.record.importAgain' });
    }
  };

  // ── Drawing ──
  const draw = () => {
    if (!data) return;
    const isPlan = data.state === 'plan';
    main.hidden = !isPlan;
    empty.hidden = isPlan;
    part('notes', data.partial, () => drawNotes(data.partial));
    if (!isPlan) {
      closeForm(false);
      part('head', ['empty', data.state], () => { stStudyHead(head, p, { view: 'home', plan: null }); stPageEmpty(empty, p, data.state, 'study.home'); });
      return;
    }
    const plan = data.plan;
    const week = stDayWeek(plan, today);
    if (!week.some((d) => d.date === shown)) shown = today;
    const tasks = data.tasksByDate.get(shown) || [];
    const eff = stDayEffective(plan, shown);
    part('head', [data.subject.name, plan.name, plan.exam, plan.start, today, data.hoursWeek, data.others.map((o) => [o.id, o.name])], drawHead);
    const w = stHomeWeeks(plan, today);
    part('weeks', w, () => drawWeeks(w));
    const days = stHomeStrip(plan, today, data.tasksByDate, paperName);
    const wl = stWeekLine(plan, [...data.tasksByDate.values()].flat(), week[0].date, today);
    part('weekline', wl, () => drawWeekline(wl));
    part('strip', [days, shown], () => {
      if (strip) { strip.update(days, shown); return; }
      strip = ui.createDayStrip(stripHost, { id: 'study.home.days', label: 'Days, Monday to Sunday', days, value: shown, onChange: (date) => { shown = date; closeForm(false); draw(); } });
      ctx.add(strip);
    });
    const isToday = shown === today;
    const c = isToday && stDayClosed(tasks) ? stHomeClosed(plan, today, tasks, data.tasksByDate, paperName) : null;
    part('closed', c, () => drawClosed(c));
    part('dayline', [shown, today, eff, stHomeDayLine(eff, tasks, today)], () => drawDayline(eff, tasks));
    const paperIds = stHomePapersOfDay(eff, tasks);
    part('papers', paperIds, () => drawPapers(paperIds));
    rows.draw();
    const noneWords = stHomeNoneWords(eff, tasks, plan);
    part('none', noneWords, () => { none.textContent = noneWords; none.hidden = !noneWords; });
    const carried = isToday ? data.carried : [];
    part('carried', [today, carried.map((t) => [t.id, t.title, t.date])], () => drawCarried(carried));
    const far = stHomeSoFar(data.soFar, stHomeTools(data.papers));
    part('sofar', far, () => drawSoFar(far));
  };

  // The tools' reports ("So far", a task's Start) are read once something shows them.
  stProgressWant();
  const pageOf = stRecordPage(ctx, () => { today = stPlanToday(); return stHomeLoad(today, wantPlan); }, (next) => { data = next; draw(); }, () => { shown = stPlanToday(); });
  schedule = pageOf.schedule;
  ctx.add({ dispose: () => { for (const c of cards.values()) c.dispose(); } });
  await pageOf.load();
}
