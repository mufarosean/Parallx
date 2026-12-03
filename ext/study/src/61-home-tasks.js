// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 61a: TODAY'S TASKS — ticks kept, and what a task opens
// ═══════════════════════════════════════════════════════════════════════════════
//
// The tasks Home shows are the plan's (Days' Tasks, 17-placing-model.js).
// Ticking one is kept here, in st_task_marks, by plan, date and the task's
// id (what it is, stTodayIdsOf: a moved range or count keeps the tick); the ticks are read once at activation and kept in memory. A task
// opens its tool where the work is: a reading the unit's guide at its first
// page, notes the unit's page in the Notes database, a practice exam its
// file, problems the unit's place in Study. The pure part is 18-today-model.js.

/** The ticked tasks, by stTodayMarkKey. */
const _stTaskMarks = new Set();

async function stTaskMarksLoad(token = stActivation()) {
  const rows = await db.all('SELECT plan_id, date, task FROM st_task_marks').catch(() => []);
  if (!stIsCurrent(token)) return;
  _stTaskMarks.clear();
  for (const r of rows) _stTaskMarks.add(stTodayMarkKey(r.plan_id, r.date, r.task));
  _emitDataChanged();
}

/** Tick a task, or untick it, by its id (stTodayIdsOf). */
async function stTaskToggle(planId, date, id) {
  const key = stTodayMarkKey(Number(planId), String(date), String(id));
  if (_stTaskMarks.has(key)) {
    _stTaskMarks.delete(key);
    await db.run('DELETE FROM st_task_marks WHERE plan_id = ? AND date = ? AND task = ?', [Number(planId), String(date), String(id)]);
  } else {
    _stTaskMarks.add(key);
    await db.run('INSERT OR REPLACE INTO st_task_marks (plan_id, date, task, done_at) VALUES (?, ?, ?, ?)', [Number(planId), String(date), String(id), stNow()]);
  }
  _emitDataChanged();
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
  await _api.commands.executeCommand('study.openUnit', subject.id, unit.pageId);
  return true;
}

function registerTodayTasks(context, token) {
  void stTaskMarksLoad(token);
  for (const [id, handler] of [
    ['study.home.tickTask', (planId, date, id) => (planId != null && date && id ? stTaskToggle(planId, date, id) : undefined)],
    ['study.home.openTask', async (planId, task) => {
      if (planId == null || !task) return undefined;
      const opened = await stTaskOpen(planId, task).catch(() => false);
      if (!opened) await _api.window.showInformationMessage(`Nothing to open for "${task}": its file or page is not in the subject (a guide in the unit's Material, its page in Notes, or the exam in Materials).`);
      return opened;
    }],
  ]) context.subscriptions.push(_api.commands.registerCommand(id, handler));
}

/**
 * A subject's tasks on Home: "Week N, Day M" and the phase, the tasks left
 * from the days before (marked with their day), then today's, each with its
 * tick and, where it names something to open, Open; and how many are done.
 */
function stHomeTaskList(ui, card, s, today) {
  const p = s.plan;
  const box = ui.createBlock(card, 'div', { className: 'st-today', attrs: { role: 'group', 'aria-label': `Tasks, ${s.name}` } });
  if (p.where.study) {
    const head = ui.createBlock(box, 'div', { className: 'st-today__head' });
    ui.createBlock(head, 'span', { className: 'st-today__where', text: `Week ${p.where.week}, Day ${p.where.day}`, attrs: { role: 'heading', 'aria-level': '3' } });
    if (p.today && p.today.phase) ui.createBlock(head, 'span', { className: 'st-today__phase', text: p.today.phase });
  }
  const line = (date, task, id, done, n, from) => {
    const row = ui.createBlock(box, 'div', { className: `st-today__task${done ? ' st-today__task--done' : ''}` });
    const tick = ui.createIconButton(row, { id: `study.home.task.${s.id}.${date}.${n}`, icon: done ? 'circle-check' : 'circle', title: task, size: 'sm', command: 'study.home.tickTask', args: [p.id, date, id] });
    tick.setAttribute('aria-pressed', done ? 'true' : 'false');
    tick.classList.add('st-today__tick');
    ui.createBlock(row, 'span', { className: 'st-today__words', text: task });
    // Spaced inside its span (flex trims them on screen), so the line reads as words, not "…3from yesterdayOpen".
    if (from) ui.createBlock(row, 'span', { className: 'st-today__from', text: ` from ${from} ` });
    if (stTodayTarget(task)) {
      const open = ui.createButton(row, { id: `study.home.taskOpen.${s.id}.${date}.${n}`, label: 'Open', icon: 'arrow-up-right', kind: 'ghost', size: 'sm', title: `Open: ${task}`, command: 'study.home.openTask', args: [p.id, task] });
      open.setAttribute('aria-label', `Open: ${task}`);
    }
  };
  const dayOf = (date) => (date === stPlanAddDays(today, -1) ? 'yesterday' : ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(date)]);
  p.carry.forEach((c, n) => line(c.date, c.task, c.id, false, `c${n}`, dayOf(c.date)));
  p.tasks.forEach((t, n) => line(today, t.task, t.id, t.done, n, ''));
  if (p.tasks.length) {
    const k = p.tasks.filter((t) => t.done).length;
    ui.createBlock(box, 'div', { className: 'st-today__count', text: `${k} of ${p.tasks.length} done`, attrs: { 'aria-live': 'polite' } });
  }
}
