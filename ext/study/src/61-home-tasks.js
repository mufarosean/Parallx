// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 61a: TODAY'S TASKS — ticks kept, and what a task opens
// ═══════════════════════════════════════════════════════════════════════════════
//
// The tasks Home shows are the plan's (Days' Tasks, 17-placing-model.js).
// Ticking one is kept here, in st_task_marks, by plan, date and the task's
// id (what it is, stTodayIdsOf: a moved range or count keeps the tick), with
// the minutes it took: the task's share of its day's planned hours
// (stTodayMinutes), his to change on the task. The Work Log has a row for
// each tick (32-work.js), so the plan's Done and Progress follow. A task
// left undone stays on Today, marked with its day, until it is ticked or
// moved (st_task_moves). Ticks and moves are read once at activation and
// kept in memory. A task opens its tool where the work is: a reading the
// unit's guide at its first page, notes the unit's page in the Notes
// database, a practice exam its file, problems and quizzes whichever tool
// opens planned work (a progress provider's openWork). The pure part is
// 18-today-model.js.

/** The ticked tasks, by stTodayMarkKey, each with the minutes it holds (null for a tick older than minutes). */
const _stTaskMarks = new Map();
/** The tasks moved to another day: stTodayMoveKey → that day. */
const _stTaskMoves = new Map();

async function stTaskMarksLoad(token = stActivation()) {
  const rows = await db.all('SELECT plan_id, date, task, minutes FROM st_task_marks').catch(() => []);
  const moves = await db.all('SELECT plan_id, date, task, to_date FROM st_task_moves').catch(() => []);
  if (!stIsCurrent(token)) return;
  _stTaskMarks.clear();
  for (const r of rows) _stTaskMarks.set(stTodayMarkKey(r.plan_id, r.date, r.task), r.minutes === null || r.minutes === undefined ? null : Number(r.minutes));
  _stTaskMoves.clear();
  for (const r of moves) _stTaskMoves.set(stTodayMoveKey(r.plan_id, r.date, r.task), String(r.to_date));
  _emitDataChanged();
}

/** A task of a plan's day as the plan has it now: its words and its minutes (its share of the day's hours), or null. */
function stTaskOfDay(planId, date, id) {
  const pst = _stPlans.get(Number(planId));
  if (!pst) return null;
  const parts = stTodayParts(pst.tasks && pst.tasks.get(date));
  const i = stTodayIdsOf(parts).indexOf(id);
  if (i < 0) return null;
  const d = (pst.days || []).find((x) => x.date === date);
  return { words: parts[i], minutes: stTodayMinutes(parts, d ? d.planned : 0)[i], subjectId: Number(pst.plan.subjectId) || 0 };
}

/** Tick a task, or untick it, by its id (stTodayIdsOf). A tick holds the task's minutes and the day it was ticked on. */
async function stTaskToggle(planId, date, id) {
  const at = [Number(planId), String(date), String(id)];
  const key = stTodayMarkKey(...at);
  if (_stTaskMarks.has(key)) {
    _stTaskMarks.delete(key);
    await db.run('DELETE FROM st_task_marks WHERE plan_id = ? AND date = ? AND task = ?', at);
  } else {
    const t = stTaskOfDay(...at);
    const minutes = t ? t.minutes : null;
    _stTaskMarks.set(key, minutes);
    await db.run('INSERT OR REPLACE INTO st_task_marks (plan_id, date, task, done_at, minutes, on_day, words, subject_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [...at, stNow(), minutes, stPlanToday(), t ? t.words : '', t ? t.subjectId : 0]);
  }
  _emitDataChanged();
}

/** The minutes a ticked task took, as he says them on the task: its Work Log row follows. */
async function stTaskSetMinutes(planId, date, id, value) {
  const at = [Number(planId), String(date), String(id)];
  const key = stTodayMarkKey(...at);
  const minutes = Math.round(Number(value));
  if (!_stTaskMarks.has(key) || !Number.isFinite(minutes) || minutes < 0 || minutes === _stTaskMarks.get(key)) return;
  _stTaskMarks.set(key, minutes);
  const t = stTaskOfDay(...at);
  // A tick older than minutes learns its words and subject now, so its row can be written.
  await db.run('UPDATE st_task_marks SET minutes = ?, words = CASE WHEN words = \'\' THEN ? ELSE words END, subject_id = CASE WHEN subject_id = 0 THEN ? ELSE subject_id END, on_day = CASE WHEN on_day = \'\' THEN date ELSE on_day END WHERE plan_id = ? AND date = ? AND task = ?', [minutes, t ? t.words : '', t ? t.subjectId : 0, ...at]);
  _emitDataChanged();
}

/** Move a task left undone on its day to another day (today): it shows there without its old day's mark. */
async function stTaskMove(planId, date, id, to) {
  const at = [Number(planId), String(date), String(id)];
  const day = String(to || stPlanToday());
  if (day === at[1]) { _stTaskMoves.delete(stTodayMoveKey(...at)); await db.run('DELETE FROM st_task_moves WHERE plan_id = ? AND date = ? AND task = ?', at); } else {
    _stTaskMoves.set(stTodayMoveKey(...at), day);
    await db.run('INSERT OR REPLACE INTO st_task_moves (plan_id, date, task, to_date) VALUES (?, ?, ?, ?)', [...at, day]);
  }
  _emitDataChanged();
}

/** The tool that opens planned work of this kind: each progress provider with openWork is asked in turn. */
async function stTaskOpenWork(work) {
  for (const { provider } of _stProgressProviders.values()) {
    if (typeof provider.openWork !== 'function') continue;
    try { if ((await provider.openWork(work)) === true) return true; } catch (err) { console.warn('[Study] a tool could not open the work:', err && err.message); }
  }
  return false;
}

/** The groups of a tool's items that are this unit's (as Progress matches them), or of every unit when `unit` is empty. */
function stTaskGroupsOf(subjectId, unitName, providerGroups) {
  const st = _stSubjects.get(Number(subjectId));
  if (!st) return [];
  const units = stProgressUnitsOf(st);
  const { matched } = stProgressMatch(units, providerGroups || []);
  const i = unitName ? units.findIndex((u) => stSubjectSameName(u.name, unitName)) : -1;
  if (unitName && i < 0) return [];
  return [...new Set((i >= 0 ? matched[i] : matched.flat()).map((g) => String(g.group ?? '')).filter(Boolean))];
}

/** Problems, mixed or hard ones, a coverage quiz: the tool that holds them, on just those. */
async function stTaskOpenInTool(subjectId, target, task) {
  if (target.kind === 'quiz') return stTaskOpenWork({ what: 'quiz', index: target.index, of: target.of, title: task });
  for (const { provider, groups } of _stProgressProviders.values()) {
    if (typeof provider.openWork !== 'function') continue;
    const mine = stTaskGroupsOf(subjectId, target.kind === 'problems' ? target.unit : '', groups);
    if (!mine.length) continue;
    const work = { what: 'problems', groups: mine, title: task,
      ...(target.from ? { from: target.from, to: target.to } : {}),
      ...(target.count ? { count: target.count } : {}),
      ...(target.kind === 'hard' ? { state: 'poor' } : {}) };
    try { if ((await provider.openWork(work)) === true) return true; } catch (err) { console.warn('[Study] a tool could not open the work:', err && err.message); }
  }
  return false;
}

/** Open what a task names. Resolves false when there is nothing to open. */
async function stTaskOpen(planId, task) {
  const target = stTodayTarget(task);
  const pst = _stPlans.get(Number(planId));
  const door = stSubjectDoor();
  if (!target || !pst || !door) return false;
  const row = await db.get('SELECT * FROM st_subjects WHERE id = ?', [pst.plan.subjectId]);
  if (!row) return false;
  const subject = stRowToSubject(row);
  if (target.kind === 'exam') {
    const f = (await stSubjectWholeFiles(subject)).find((x) => x.kind === 'exam' && stSubjectSameName(stUnitStem(x.name), target.unit));
    if (!f) return false;
    await _api.editors.openFileEditor(stUriOf(f.path), {});
    return true;
  }
  if (target.kind === 'notes') {
    const rows = subject.notesDb ? await door.listRows(subject.notesDb).catch(() => []) : [];
    const page = rows.find((r) => stSubjectSameName(String(r.title || ''), target.unit));
    if (!page) return false;
    await _api.commands.executeCommand('canvas.openPage', page.pageId);
    return true;
  }
  if (target.kind === 'mixed' || target.kind === 'hard' || target.kind === 'quiz') return stTaskOpenInTool(subject.id, target, task);
  const units = await door.listRows(subject.unitsDb).catch(() => []);
  const unit = units.find((r) => stSubjectSameName(String(r.title || ''), target.unit));
  if (!unit) return false;
  if (target.kind === 'read') {
    const guide = stUnitGuideOf((unit.values || {})[ST_UNIT_MATERIAL], stWorkspaceRoot());
    const path = guide ? (guide.abs || stSubjectFolderPath(guide.rel)) : '';
    if (!path) return false;
    await _api.editors.openFileEditor(stUriOf(path), { reveal: { page: target.page } });
    return true;
  }
  // Problems: where they are worked, on just this range; the unit's place in Study when no tool holds them.
  if (await stTaskOpenInTool(subject.id, target, task)) return true;
  await _api.commands.executeCommand('study.openUnit', subject.id, unit.pageId);
  return true;
}

function registerTodayTasks(context, token) {
  void stTaskMarksLoad(token);
  for (const [id, handler] of [
    ['study.home.tickTask', (planId, date, id) => (planId != null && date && id ? stTaskToggle(planId, date, id) : undefined)],
    ['study.home.start', (subjectId) => (subjectId != null ? stHomeStart(subjectId) : undefined)],
    ['study.home.moveTask', (planId, date, id, to) => (planId != null && date && id ? stTaskMove(planId, date, id, to) : undefined)],
    ['study.home.taskMinutes', (planId, date, id, minutes) => (planId != null && date && id ? stTaskSetMinutes(planId, date, id, minutes) : undefined)],
    ['study.home.openTask', async (planId, task) => {
      if (planId == null || !task) return undefined;
      const opened = await stTaskOpen(planId, task).catch(() => false);
      if (!opened) await _api.window.showInformationMessage(`Nothing to open for "${task}": its file, page or problems are not in the subject (a guide in the paper's files, its page in Notes, the exam among the files, or problems and quizzes in a tool that is on).`);
      return opened;
    }],
  ]) context.subscriptions.push(_api.commands.registerCommand(id, handler));
}

/**
 * A subject's tasks on Home: "Week N, Day M" and the phase, the tasks left
 * from the days before (marked with their day, each with Move to Today),
 * then today's (with those moved to today), each with its tick, its minutes
 * (a field once ticked: what the Work Log has, his to change) and, where it
 * names something to open, Open; and how many are done. `own` takes what
 * must be disposed with the drawing.
 */
function stHomeTaskList(ui, card, s, today, own = () => {}) {
  const p = s.plan;
  const box = ui.createBlock(card, 'div', { className: 'st-today', attrs: { role: 'group', 'aria-label': `Tasks, ${s.name}` } });
  if (p.where.study) {
    const head = ui.createBlock(box, 'div', { className: 'st-today__head' });
    ui.createBlock(head, 'span', { className: 'st-today__where', text: `Week ${p.where.week}, Day ${p.where.day}`, attrs: { role: 'heading', 'aria-level': '3' } });
    if (p.today && p.today.phase) ui.createBlock(head, 'span', { className: 'st-today__phase', text: p.today.phase });
  }
  const line = (t, n, from) => {
    const row = ui.createBlock(box, 'div', { className: `st-today__task${t.done ? ' st-today__task--done' : ''}` });
    const tick = ui.createIconButton(row, { id: `study.home.task.${s.id}.${t.date}.${n}`, icon: t.done ? 'circle-check' : 'circle', title: t.task, size: 'sm', command: 'study.home.tickTask', args: [p.id, t.date, t.id] });
    tick.setAttribute('aria-pressed', t.done ? 'true' : 'false');
    tick.classList.add('st-today__tick');
    ui.createBlock(row, 'span', { className: 'st-today__words', text: t.task });
    // Spaced inside its span (flex trims them on screen), so the line reads as words, not "…3from yesterdayOpen".
    if (from) ui.createBlock(row, 'span', { className: 'st-today__from', text: ` from ${from} ` });
    // Move first, so every line's time stands in one column beside Open.
    if (from) {
      const move = ui.createButton(row, { id: `study.home.taskMove.${s.id}.${t.date}.${n}`, label: 'Move to Today', icon: 'calendar-check', kind: 'ghost', size: 'sm', title: `Move "${t.task}" to today's tasks.`, command: 'study.home.moveTask', args: [p.id, t.date, t.id] });
      move.setAttribute('aria-label', `Move to Today: ${t.task}`);
    }
    if (t.done) {
      // What the Work Log has for it: his to change, the row follows.
      const field = ui.createBlock(row, 'span', { className: 'st-today__mins' });
      const mins = ui.createInput(field, { id: `study.home.taskMinutes.${s.id}.${t.date}.${n}`, label: `Minutes for ${t.task}`, value: String(t.minutes) });
      own(mins);
      const el = mins.element.querySelector('input');
      if (el) {
        el.setAttribute('inputmode', 'numeric');
        el.classList.add('st-today__minsin');
        // Taken when he leaves the field or presses Enter: the Work Log row follows.
        el.addEventListener('change', () => { if (/^\s*\d+\s*$/.test(mins.value)) void _api.commands.executeCommand('study.home.taskMinutes', p.id, t.date, t.id, Number(mins.value)); else mins.value = String(t.minutes); });
      }
      ui.createBlock(field, 'span', { className: 'st-today__minsw', text: ' min', attrs: { 'aria-hidden': 'true' } });
    } else if (t.minutes > 0) ui.createBlock(row, 'span', { className: 'st-today__time', text: ` ${stWorkTimeWords(t.minutes)} ` });
    if (stTodayTarget(t.task)) {
      const open = ui.createButton(row, { id: `study.home.taskOpen.${s.id}.${t.date}.${n}`, label: 'Open', icon: 'arrow-up-right', kind: 'ghost', size: 'sm', title: `Open: ${t.task}`, command: 'study.home.openTask', args: [p.id, t.task] });
      open.setAttribute('aria-label', `Open: ${t.task}`);
    }
  };
  const dayOf = (date) => (date === stPlanAddDays(today, -1) ? 'yesterday' : stPlanDaysBetween(date, today) < 7 ? ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(date)] : stPlanDateWords(date));
  p.carry.forEach((c, n) => line(c, `c${n}`, dayOf(c.shown || c.date)));
  p.tasks.forEach((t, n) => line(t, n, ''));
  if (p.tasks.length) {
    const k = p.tasks.filter((t) => t.done).length;
    ui.createBlock(box, 'div', { className: 'st-today__count', text: `${k} of ${p.tasks.length} done`, attrs: { 'aria-live': 'polite' } });
  }
}

/** Study's main button on a subject: the first task not done (the oldest left first) opened in its tool, or why it cannot be; with none, a session as before. */
async function stHomeStart(subjectId) {
  const s = stHomeModel(stPlanToday()).subjects.find((x) => x.id === Number(subjectId));
  if (!s) return false;
  const next = s.plan ? [...s.plan.carry, ...s.plan.tasks].find((t) => !t.done && stTodayTarget(t.task)) : null;
  // Where it cannot open (its file is missing, its tool is off), he is told why, as Open tells him.
  if (next) return (await _api.commands.executeCommand('study.home.openTask', s.plan.id, next.task)) === true;
  await _api.commands.executeCommand('study.open', { bankIds: [s.bankId] });
  return true;
}
