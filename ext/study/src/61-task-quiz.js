// ═══════════════════════════════════════════════════════════════════════════
// SECTION 61d: A TASK THAT IS A QUIZ — started, gone on with, ticked by itself
// ═══════════════════════════════════════════════════════════════════════════
//
// A task of questions or problems is a quiz in Study: Start makes it from the
// bank as it is now (stTaskQuizOf) and opens it, and opens the same one again
// where it was left (its key). The quiz keeps its own time, so no Study bar
// goes over it; finished, it ticks its task with the minutes it took.

const stTaskKey = (taskId) => `task:${Number(taskId) || 0}`;

/** Open a task's quiz, made now when it has none. Resolves false when nothing in the bank matches it. */
async function stTaskQuizOpen(task, plan) {
  const key = stTaskKey(task.id);
  const was = await stQuizOfKey(key);
  // Finished, and the task not ticked (he ended it with nothing answered, or took the tick back): it is begun again.
  if (was && was.finishedAt && !stDayTaskDone(task)) await db.run("UPDATE st_sessions SET work_key = '' WHERE id = ?", [was.id]);
  else if (was) { await stStartQuiz({ key }); return true; }
  const [rows, held] = await Promise.all([stBankRows(plan.subjectId), stHeldByQuizzes()]);
  const phase = task.phaseId ? plan.phases.find((p) => p.id === task.phaseId) || null : null;
  const q = stTaskQuizOf(task, { rows, phase, held, now: stNow() });
  if (!q.ids.length) return false;
  return !!(await stStartQuiz({ subjectId: plan.subjectId, questionIds: q.ids, name: String(task.title || '').replace(/^Practice exam:\s*/i, ''), exam: !!q.exam, minutes: q.minutes || 0, paperId: task.paperId, key }));
}

/** Can a task's quiz be opened from this bank: it holds something of its kind (a campaign's own, an exam of its name). */
function stTaskQuizHas(task, rows, plan) {
  if (!rows || !stIsQuizTask(task.kind)) return false;
  const phase = task.phaseId && plan ? plan.phases.find((p) => p.id === task.phaseId) || null : null;
  return stTaskQuizOf(task, { rows, phase, now: stNow() }).ids.length > 0;
}

/** A quiz made for a task is finished: the task is ticked with the minutes the quiz took (at least one). One ticked already keeps its own. */
async function stTaskQuizDone(e) {
  const m = /^task:(\d+)$/.exec(String((e && e.key) || ''));
  const task = m ? await stRecTask(Number(m[1])) : null;
  if (!task || stDayTaskDone(task) || e.items === 0) return false;
  await stRecTaskTick(task.id, { minutes: Math.max(1, Math.round((Number(e.seconds) || 0) / 60)) });
  return true;
}

/** After a task's quiz: { planId, task (the next one of today not ticked, null when the day is done) }; null for a quiz of no task. */
async function stTaskAfter(session) {
  const m = /^task:(\d+)$/.exec(String(stProp(session, 'workKey', '') || ''));
  const task = m ? await stRecTask(Number(m[1])) : null;
  if (!task) return null;
  const next = stHomeRows((await stRecTasks(task.planId, stPlanToday())).filter((t) => t.id !== task.id)).find((r) => !r.done);
  // Pages of its paper left from a day before come before what goes on from them.
  const before = next ? stReadBefore(next.task, await stRecCarried(task.planId, stPlanToday())) : null;
  return { planId: task.planId, task: before || (next ? next.task : null) };
}

function registerTaskQuizzes(context) {
  const off = bus.on('quiz-done', (e) => { void stTaskQuizDone(e && e.detail ? e.detail : e).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the task of a quiz was not ticked:', err && err.message); }); });
  context.subscriptions.push({ dispose: () => stOff(off) });
}

/** The subject's own doors on a paper: its conceptual questions and its problems, each opening Questions narrowed to it. */
function stPaperBankDoors(paper, rows) {
  const out = [];
  for (const [kind, label, icon] of [['question', 'Questions', 'circle-help'], ['problem', 'Problems', 'square-pen']]) {
    const mine = (rows || []).filter((r) => r.kind === kind && r.paperId === paper.id && !r.exam);
    if (!mine.length) continue;
    const tried = mine.filter((r) => r.state !== 'rest').length;
    out.push({ door: kind, ref: '', label, icon, figure: `${tried} of ${mine.length}`, figureLabel: `${tried} tried of ${mine.length}`, hint: `The ${label.toLowerCase()} on ${paper.name}.`, item: '' });
  }
  return out;
}
