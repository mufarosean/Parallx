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

/** What the bank and the tools hold of the subject's papers, for "So Far": [{ name, good, tried }]. */
function stHomeTools(papers, bank) {
  const units = (papers || []).filter((p) => !p.removed).map((p) => ({ name: p.name, also: p.alsoCalled }));
  const ofBank = ['problem', 'question'].map((kind) => { const c = stBankCounts((bank || []).filter((r) => r.kind === kind)).all; return { name: kind === 'problem' ? 'Problems' : 'Questions', good: c[0], tried: c[0] + c[1] + c[2] }; });
  return [...ofBank, ...stProgressOthers().map(({ provider, groups }) => {
    const c = stProgressMatch(units, groups || []).matched.flat().reduce((a, g) => stProgressAdd(a, stProgressCountsOf(g)), stProgressZero());
    return { name: String(provider.displayName || provider.id), good: c[0], tried: c[0] + c[1] + c[2] };
  })];
}

/** The day Home is about: today, or the plan's first day while it has not begun. */
const stHomeFrom = (plan, today) => (today < plan.start ? plan.start : today);

/**
 * Everything Home draws, read now. { state: 'noSubject' | 'noPlan' |
 * 'waiting' | 'plan', partial: [what could not be carried over], … } and,
 * with a plan: the plan, its subject, the subject's papers and files, the
 * tasks of this week and of the days the closed day names (by date), the
 * tasks carried, the hours this week and "So Far".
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
  plan.studied = await stRecStudied(plan);
  const papers = await stRecPapers(plan.subjectId, { removed: true });
  const week = stDayWeek(plan, stHomeFrom(plan, today));
  const tomorrow = stPlanAddDays(today, 1);
  const upTo = [week[6].date, tomorrow, stDayNextStudyDay(plan, tomorrow)].sort().pop();
  const tasksByDate = new Map();
  for (const t of await stRecTasksBetween(plan.id, week[0].date, upTo)) { if (!tasksByDate.has(t.date)) tasksByDate.set(t.date, []); tasksByDate.get(t.date).push(t); }
  return {
    state: 'plan', plan, subject, papers, subjects,
    others: current.filter((p) => p.id !== plan.id),
    files: await stRecFilesOfSubject(plan.subjectId),
    bank: await stBankRows(plan.subjectId),
    quizzes: await stQuizzesLeft(plan.subjectId),
    tasksByDate,
    carried: await stRecCarried(plan.id, today),
    hoursWeek: await stRecHoursThisWeek(plan.id, stHomeFrom(plan, today)),
    soFar: await stRecSoFar(plan.id),
    partial: notes.filter((n) => n.key === `plan:${plan.id}` || n.key === `subject:${plan.subjectId}`).map((n) => ({ ...n, name: n.key.startsWith('plan:') ? plan.name : subject.name })),
  };
}

/** The quizzes of a subject he made himself and stopped before the end, the last three: [{ id, name, answered, all }]. */
async function stQuizzesLeft(subjectId) {
  return (await db.all(`SELECT s.id, s.name, (SELECT COUNT(*) FROM st_session_items i WHERE i.session_id = s.id) AS n, (SELECT COUNT(*) FROM st_session_items i WHERE i.session_id = s.id AND i.answered_at > 0) AS done
    FROM st_sessions s WHERE s.finished_at = 0 AND s.work_key = '' AND json_extract(s.scope_json, '$.kind') = 'quiz' AND json_extract(s.scope_json, '$.subjectId') = ? ORDER BY s.started_at DESC LIMIT 3`, [Number(subjectId) || 0])).filter((r) => r.n > 0).map((r) => ({ id: r.id, name: r.name || 'Quiz', answered: r.done, all: r.n }));
}

/** Can a task's work be opened, from what its paper and the tools have: { guide, notes, tool, exam }. */
function stHomeCanOpen(task, has) {
  switch (task && task.kind) {
    case 'read': return task.tag === 'source' ? !!has.source : !!has.guide;
    case 'notes': return !!has.notes;
    case 'cards': return !!has.tool;
    case 'exam': return !!has.quiz || !!has.exam;
    case 'questions': case 'problems': case 'mixed': case 'hard': case 'new': case 'starred': case 'due': case 'quiz': case 'campaign': return !!has.quiz;
    default: return false;
  }
}

/** The papers a task's work in a tool is of, as the tools' groups are matched ([{ name, also }]): its own paper (by id, else the one its words name), every paper of the subject for mixed and hard problems, and for the ones a tool chooses when the task names no paper. */
function stHomeUnitsOf(task, papers) {
  if (task.kind === 'mixed' || task.kind === 'hard' || (stIsPick(task.kind) && !Number(task.paperId))) return stLiveUnits(papers);
  const named = stTodayTarget(task.title);
  const paper = (papers || []).find((p) => p.id === Number(task.paperId)) || (named && named.unit ? (papers || []).find((p) => stSubjectSameName(p.name, named.unit)) : null) || null;
  if (!paper && task.kind === 'cards') return stLiveUnits(papers);
  return paper ? [{ id: paper.id, subjectId: paper.subjectId, name: paper.name, also: paper.alsoCalled }] : [];
}

/** The practice exam a task names. */
function stExamNameOf(task) {
  const named = stTodayTarget(task.title);
  return named && named.kind === 'exam' ? named.unit : String(task.title || '');
}

/** Papers as the tools' groups are matched, the removed ones left out. */
const stLiveUnits = (papers) => (papers || []).filter((p) => !p.removed).map((p) => ({ id: p.id, subjectId: p.subjectId, name: p.name, also: p.alsoCalled }));

/** What stHomeCanOpen asks of a task, from the day's data: `tool` only when a tool holds work of the task's kind for its paper and can open it. */
function stHomeHas(data, task, providers = [..._stProgressProviders.values()]) {
  const paper = data.papers.find((p) => p.id === Number(task.paperId)) || null;
  const files = data.files.get(Number(task.paperId)) || [];
  const what = ST_WORK_OF_KIND[task.kind] || '';
  return {
    guide: files.some((f) => f.kind === 'guide' && f.path), source: files.some((f) => f.kind === 'source' && f.path),
    quiz: stTaskQuizHas(task, data.bank, data.plan),
    notes: !!(paper && paper.notesPageId) || files.some((f) => f.kind === 'notes' && f.pageId),
    tool: !!what && what !== 'exam' && stWorkCanOpen(what, stWorkHolders(what, stHomeUnitsOf(task, data.papers), providers)),
    exam: (data.files.get(0) || []).some((f) => f.kind === 'exam' && f.path),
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
  // A task that is a quiz: in Study, or (a practice exam not in the bank) its file.
  if (stIsQuizTask(task.kind) && ((await stTaskQuizOpen(paper && !task.paperId && (task.kind === 'problems' || task.kind === 'questions') ? { ...task, paperId: paper.id } : task, plan)) || task.kind !== 'exam')) return !!(await stQuizOfKey(stTaskKey(task.id)));
  switch (task.kind) {
    case 'read': {
      if (!paper) return false;
      if (task.tag === 'source') return stPaperOpen(paper.id, 'source');
      const guide = (await stRecPaperFiles(paper.subjectId, paper.id)).find((f) => f.kind === 'guide' && f.path);
      return stPaperOpen(paper.id, 'guide', '', stStartPage(task, guide ? guide.pageReached : 0, named && named.page));
    }
    case 'notes': return paper ? stPaperOpen(paper.id, 'notes') : false;
    case 'exam': {
      const want = stExamNameOf(task);
      const exams = (await stRecPaperFiles(plan.subjectId, 0)).filter((f) => f.kind === 'exam' && f.path);
      return stPaperOpenFile(exams.find((f) => stSubjectSameName(stUnitStem(f.label), want)) || (exams.length === 1 ? exams[0] : null));
    }
    case 'cards': return stWorkOpen('cards', stHomeUnitsOf(task, await stRecPapers(plan.subjectId, { removed: true })), { key: `study:${stTaskKey(task.id)}`, title: task.title, ...(task.count ? { count: task.count } : {}) });
    default: return false;
  }
}

/** Start on a task: its work opens with the Study bar over it (74-start.js); with `how` 'open', the work opens alone. */
async function stHomeOpenTask(taskId, how = 'start') {
  const task = await stRecTask(taskId);
  if (!task) return false;
  const opened = await (how === 'open' ? stHomeOpenTaskNow(task) : stBarSession(task.id)).catch(() => false);
  const gone = !opened && _stFileGone && Date.now() - _stFileGone.at < 5000 ? _stFileGone.name : '';
  if (gone) { _stFileGone = null; await _api.window.showInformationMessage(`${gone} is not where it was. Put it back, or give the paper another file in Papers.`); return false; }
  if (!opened) await _api.window.showInformationMessage(`Nothing to open for "${task.title}": its file, page or problems are not in the subject (a guide in the paper's files, its page in Notes, the exam among the files, or problems and quizzes in a tool that is on).`);
  return opened;
}

/** The next task not ticked today, opened where its work is; with none, Home says so. */
async function stHomeStart(planId) {
  const today = stPlanToday();
  const at = stTaskView();
  const plan = (planId ? await stRecPlan(planId) : null) || (at ? await stRecPlan(at.planId()) : null) || (await stRecPlans()).find((p) => p.exam >= today) || null;
  if (!plan) { await stOpenHome(); return false; }
  // Today's work first; then what was left on the days before.
  const next = stHomeRows(await stRecTasks(plan.id, today)).find((r) => r.next) || stHomeRows((await stRecTasksBetween(plan.id)).filter((t) => t.date < today && !stDayTaskDone(t)))[0];
  if (!next) { await stOpenHome(plan.id); return false; }
  return stHomeOpenTask(next.task.id);
}

/**
 * How a task is to be moved, asked each time it matters: 'only' this task,
 * or 'rework' the plan round it; '' when he lets the question go. With
 * nothing else to change there is no question.
 */
async function stHomeMoveHow(task, date, today) {
  const r = await stRecMovePreview(task, date, today).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the plan round a move could not be worked out:', err && err.message); return null; });
  if (!r) return 'only';
  const tasks = (await stRecTasks(r.plan.id, date)).filter((t) => t.id !== task.id && !stDayTaskDone(t));
  const held = tasks.reduce((a, t) => a + (Number(t.minutesPlanned) || 0), 0) + (Number(task.minutesPlanned) || 0);
  const hours = stDayEffective(r.plan, date).hours;
  const day = stHomeDate(date, { weekday: true });
  const pick = await _api.window.showQuickPick([
    { id: 'only', label: 'Only This Task', description: !hours ? `${day} is a day off` : held > hours * 60 + 5 ? `${day} then holds ${Math.round(held / 6) / 10} h of its ${stHomeHours(hours)}` : 'Nothing else changes' },
    { id: 'rework', label: 'Rework the Plan', description: [`${stLayN(r.moves, 'task')} change`, r.until ? `none after ${stHomeDate(r.until)}` : '', r.waiting ? `${stLayN(r.waiting, 'task')} no longer ${r.waiting === 1 ? 'fits' : 'fit'}` : r.over >= 60 ? `${Math.round(r.over / 60)} h more than the hours left` : ''].filter(Boolean).join(', ') },
  ], { placeholder: `Move "${task.title}" to ${day}` });
  return pick && !Array.isArray(pick) ? pick.id : '';
}

/** Move a task to a day, with Undo for a moment: 'today', 'tomorrow', a date, or (nothing given) the day he picks from today to the day before the exam. */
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
  const how = await stHomeMoveHow(task, date, today);
  // Let go, the task is where it was: said, as the drag had looked done.
  if (!how) { void _api.window.showInformationMessage(`Not moved: ${task.title}.`); return false; }
  if (how === 'rework') {
    await stRecMoveRework(task, date, today);
    const words = `Moved to ${stHomeDayName(date, today)}, and the plan laid again round it`;
    stSay(`${words}.`);
    _api.ui.showUndoToast({ message: words, undo: async () => { if (await stRecReplanUndo(task.planId)) stSay(`${task.title} moved back, and the plan as it was.`); } });
    return true;
  }
  const { task: was } = await stRecTaskKeep(task.id);
  await stRecTaskMove(task.id, date);
  stSay(`Moved ${task.title} to ${stHomeDate(date, { weekday: true })}.`);
  _api.ui.showUndoToast({ message: `Moved to ${stHomeDayName(date, today)}`, undo: async () => { await stRecTaskMoveBack(was); stSay(`${task.title} moved back.`); } });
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
    ['study.home.tickTask', async (taskId) => {
      if (!id(taskId)) return undefined;
      const was = await stRecTask(id(taskId)); const t = await stRecTaskToggle(id(taskId));
      if (t && stDayTaskDone(t)) _api.ui.showUndoToast({ message: `${t.title}: done, ${stHoursFigure(stDayMinutesOf(t))}.`, undo: async () => { await stRecTaskUntick(t.id); if (was && !was.date) await db.run("UPDATE st_tasks SET date = '' WHERE id = ?", [t.id]); stRecordChanged('tasks'); stSay(`${t.title} not done.`); } });
      return !!t;
    }],
    // With the minutes: they are set. Without: Home shows the field to type them in.
    ['study.home.taskMinutes', async (taskId, minutes, key) => (!id(taskId) ? undefined
      : minutes === undefined || minutes === null || minutes === '' ? (stTaskView(key, id(taskId)) ? stTaskView(key, id(taskId)).editMinutes(id(taskId)) : undefined)
      : Number.isFinite(Number(minutes)) && Number(minutes) >= 0 ? stRecTaskUpdate(id(taskId), { minutes: Number(minutes) }) : undefined)],
    ['study.home.moveTask', (taskId, to) => (id(taskId) ? stHomeMoveTask(id(taskId), to) : undefined)],
    ['study.home.openTask', (taskId, how) => (id(taskId) ? stHomeOpenTask(id(taskId), how === 'open' ? 'open' : 'start') : undefined)],
    ['study.home.start', (planId) => stHomeStart(id(planId))],
    ['study.home.addTask', (arg, key) => stHomeAddTask(arg, key)],
    ['study.home.reorderTask', (taskId, how) => (!id(taskId) ? undefined : how && typeof how === 'object' ? stRecTaskReorder(id(taskId), Number(how.to) || 0) : stRecTaskMoveBy(id(taskId), Number(how) < 0 ? -1 : 1))],
    ['study.home.showLeft', (key) => { const v = stTaskView(key); return v ? v.showLeft() : false; }],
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
  const cols = block(main, 'st-home__cols');
  const card = block(cols, 'st-home__day', { attrs: { role: 'region', 'aria-label': 'The day' } });
  const dayline = block(card, 'st-home__dayline');
  const papersHost = block(card, 'st-home__papers');
  const list = block(card, 'st-home__tasks', { attrs: { role: 'list', 'aria-label': 'Tasks' } });
  const none = block(card, 'st-home__none');
  const formHost = block(card, 'st-home__formhost');
  const carryHost = block(card, 'st-home__carried');
  const carryHead = block(carryHost, 'st-home__carriedline');
  block(carryHead, 'st-home__carriedh', { text: 'Not Finished', attrs: { role: 'heading', 'aria-level': '3' } });
  const carryList = block(carryHost, 'st-home__tasks', { attrs: { role: 'list', 'aria-label': 'Not finished on the days before' } });
  // Quizzes he made and stopped: no task of the plan brings them back.
  const quizList = block(carryHost, 'st-home__tasks', { attrs: { role: 'list', 'aria-label': 'Quizzes not finished' } });
  const sofar = block(cols, 'st-home__sofar', { attrs: { role: 'region', 'aria-label': 'So Far' } });
  for (const n of [note, empty, main, none, formHost, carryHost]) n.hidden = true;
  // The page arrives once: each part settles into place a beat after the one before (the app's settle motion).
  [head, weeks, stripHost, card, sofar].forEach((n, i) => { n.classList.add('px-settle'); n.style.setProperty('--px-i', String(i)); });
  let filled = false;

  let today = stPlanToday();
  let shown = today;
  let strip = null;
  const cards = new Map();

  let schedule = () => {};
  const rows = stTaskRows(ctx, {
    pane: page, card, list, formHost, carryList, drops: stripHost,
    state: () => (data && data.state === 'plan' ? { plan: data.plan, papers: data.papers, today, shown, tasks: data.tasksByDate.get(shown) || [], carried: shown === today ? data.carried : [], has: (task) => stHomeHas(data, task) } : null),
    say, redraw: () => draw(), later: (ms) => schedule(ms),
  });
  const closeForm = (refocus) => rows.closeForm(refocus);
  const focusKey = () => rows.focusKey();
  const focusOn = (key) => rows.focusOn(key);

  // ── The parts ──
  const drawHead = () => {
    const more = [
      { label: 'Replan…', icon: 'refresh-cw', onSelect: () => run('study.plan.replan', { planId: data.plan.id, from: 'home' }) },
      { label: 'Plan Settings…', icon: 'settings', onSelect: () => run('study.plan.settings', { planId: data.plan.id }) },
      { label: 'New Plan…', icon: 'calendar-plus', onSelect: () => run('study.newPlan', data.subject.id) },
      ...data.others.map((o) => ({ label: `Show ${o.name}`, icon: 'calendar', onSelect: () => { wantPlan = o.id; shown = today; keys.clear(); rows.reset(); schedule(); } })),
    ];
    stStudyHead(head, p, { view: 'home', plan: data.plan, subject: data.subject, today, more });
  };

  const drawWeeks = (w) => {
    weeks.replaceChildren();
    const grid = block(weeks, 'st-home__weekgrid');
    grid.style.setProperty('--st-weeks', String(Math.max(1, w.weeks.length)));
    const line = block(grid, 'st-home__weeks', { attrs: { role: 'img', 'aria-label': w.label } });
    for (const wk of w.weeks) block(line, `st-home__week st-home__week--${wk.state}${wk.rest ? ' st-home__week--rest' : ''}`, { tag: 'span' });
  };

  const drawDayline = (name) => {
    dayline.replaceChildren();
    block(dayline, 'st-home__dayname', { tag: 'span', text: name, attrs: { role: 'heading', 'aria-level': '2' } });
    const add = ui.createButton(dayline, { id: 'study.home.addTask', label: 'Add Task', icon: 'plus', kind: 'ghost', size: 'sm', title: `Add a task to ${stHomeDayName(shown, today).toLowerCase()}.`, command: 'study.home.addTask', args: [null, rows.key] });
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

  const drawSoFar = (far) => {
    sofar.replaceChildren();
    block(sofar, 'st-home__sofarh', { text: 'So Far', attrs: { role: 'heading', 'aria-level': '2' } });
    for (const r of far) {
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
    const from = stHomeFrom(plan, today);
    const week = stDayWeek(plan, from);
    if (!week.some((d) => d.date === shown) || shown < plan.start) shown = from;
    const tasks = data.tasksByDate.get(shown) || [];
    const eff = stDayEffective(plan, shown);
    part('head', [data.subject.name, plan.name, plan.exam, plan.start, plan.phases, today, data.others.map((o) => [o.id, o.name])], drawHead);
    const w = stHomeWeeks(plan, today);
    part('weeks', w, () => drawWeeks(w));
    const days = stHomeStrip(plan, today, data.tasksByDate, paperName, from === today ? undefined : { of: week[0].date });
    part('strip', [days, shown], () => {
      if (strip) { strip.update(days, shown); return; }
      strip = ui.createDayStrip(stripHost, { id: 'study.home.days', label: 'Days, Monday to Sunday', days, value: shown, onChange: (date) => { shown = date; closeForm(false); draw(); } });
      ctx.add(strip);
    });
    const isToday = shown === today;
    // A day with every task ticked says so in its own name.
    const name = isToday && stDayClosed(tasks) ? 'Done for Today' : stHomeDayName(shown, today);
    part('dayline', [shown, today, name], () => drawDayline(name));
    const paperIds = stHomePapersOfDay(eff, tasks);
    part('papers', paperIds, () => drawPapers(paperIds));
    rows.draw();
    const noneWords = stHomeNoneWords(eff, tasks, plan);
    part('none', noneWords, () => { none.textContent = noneWords; none.hidden = !noneWords; });
    carryHost.hidden = !isToday || !(data.carried.length || data.quizzes.length);
    part('quizzes', data.quizzes, () => {
      quizList.replaceChildren();
      for (const q of data.quizzes) {
        const row = block(quizList, 'st-home__task st-home__task--quiz', { attrs: { role: 'listitem' } });
        block(row, 'st-home__words', { tag: 'span', text: q.name });
        block(row, 'st-home__from', { tag: 'span', text: `${q.answered} of ${q.all}` });
        ui.createButton(row, { id: `study.home.quiz.${q.id}`, label: 'Start', icon: 'play', size: 'sm', title: `Go on with "${q.name}" where you stopped.`, command: 'study.openQuiz', args: [q.id] }).setAttribute('aria-label', `Start: ${q.name}`);
      }
    });
    part('carryline', [plan.id, data.carried.length > 0], () => {
      const was = carryHead.querySelector('button'); if (was) was.remove();
      if (data.carried.length) ui.createButton(carryHead, { id: 'study.home.replan', label: 'Replan', icon: 'refresh-cw', size: 'sm', title: 'Put what is not finished on the days ahead, with the rest of the plan round it. You see it first.', command: 'study.plan.replan', args: [{ planId: plan.id, from: 'home' }] });
    });
    const far = stHomeSoFar(data.soFar, stHomeTools(data.papers, data.bank), data.hoursWeek);
    part('sofar', far, () => drawSoFar(far));
  };

  // The tools' reports ("So Far", a task's Start) are read once something shows them.
  stProgressWant();
  const pageOf = stRecordPage(ctx, () => { const was = today; today = stPlanToday(); if (shown === was) shown = today; return stHomeLoad(today, wantPlan); }, (next) => { data = next; draw(); }, () => { shown = stPlanToday(); });
  schedule = pageOf.schedule;
  ctx.add({ dispose: () => { for (const c of cards.values()) c.dispose(); } });
  await pageOf.load();
}
