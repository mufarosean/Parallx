// ═════════════════════════════════════════════════════════════════════════════
// SECTION 21c: THE RECORD OF A TASK ON MANY DAYS — added together, taken away
// ═════════════════════════════════════════════════════════════════════════════
//
// A task he puts on every study day is one row a day, each ticked, timed and
// moved as any other, and all of them carry the same series, so the rest of
// them can be taken away at once. They are his (pinned): Replan leaves them.

let _stSeriesSeq = 0;

/** One task on each of `dates`, as stRecTaskAdd makes it, all of one series and written together. Returns the series, '' when nothing was made. */
async function stRecTaskAddSeries(planId, dates, task) {
  if (!Number(planId) || !dates.length || !String((task && task.title) || '').trim()) return '';
  const series = `${stNow()}-${(_stSeriesSeq += 1)}`;
  await db.runAll(dates.map((date) => stRecTaskInsert(planId, date, { ...task, series }, 'user')));
  stRecordChanged('tasks');
  return series;
}

/** The tasks of a task's series from its day on that are not ticked, itself among them. */
async function stRecSeriesFrom(task) {
  if (!task || !task.series) return [];
  // Those with no day are later than every one that has a day.
  return (await db.all("SELECT * FROM st_tasks WHERE plan_id = ? AND series = ? AND (date = '' OR (? <> '' AND date >= ?)) AND done_at = 0 ORDER BY date, ord, id", [task.planId, task.series, task.date, task.date])).map(stRecTaskOf);
}

/** Take away tasks not ticked, all together. Returns what stRecTasksPutBack needs to put them back. */
async function stRecTasksTake(tasks) {
  const kept = [];
  for (const t of tasks) { const k = await stRecTaskKeep(t.id); if (k) kept.push(k); }
  if (kept.length) await db.runAll(kept.map((k) => ({ sql: 'DELETE FROM st_tasks WHERE id = ? AND done_at = 0', params: [k.task.id] })));
  stRecordChanged('tasks');
  return kept;
}

async function stRecTasksPutBack(kept) {
  for (const k of kept) await stRecTaskRestore(k);
}

/** A reading read up to `page`: the task is those pages, and the rest of them a task of its own after it, on the same day. Returns what stRecReadJoin takes, or null when there is nothing to part. */
async function stRecReadPart(taskId, page) {
  const was = await db.get('SELECT * FROM st_tasks WHERE id = ?', [Number(taskId) || 0]);
  if (!was || was.kind !== 'read' || !(was.target_from > 0) || page < was.target_from || page >= was.target_to) return null;
  const words = stPhaseNameOf({ kind: 'read', title: was.title }); const what = was.target_tag || 'read'; const each = (Number(was.minutes_planned) || 0) / (was.target_to - was.target_from + 1);
  const title = (from, to) => stPhaseReadWords(what, words, { from, to }); const at = stNow();
  await db.runAll([
    { sql: 'UPDATE st_tasks SET target_to = ?, title = ?, minutes_planned = ?, updated_at = ? WHERE id = ?', params: [page, title(was.target_from, page), stLayMinutes(each * (page - was.target_from + 1)), at, was.id] },
    { sql: 'INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, ord, placed_by, pinned, phase_id, target_tag, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)', params: [was.plan_id, was.date, was.paper_id, 'read', title(page + 1, was.target_to), page + 1, was.target_to, stLayMinutes(each * (was.target_to - page)), was.ord, was.placed_by, was.pinned, was.phase_id, was.target_tag || '', at] },
  ]);
  const rest = Number((await db.get('SELECT MAX(id) AS n FROM st_tasks WHERE plan_id = ? AND target_from = ? AND paper_id = ?', [was.plan_id, page + 1, was.paper_id])).n);
  stRecordChanged('tasks');
  return { was, rest };
}
/** The reading whole again, unless he has gone on with the rest. */
async function stRecReadJoin({ was, rest }) {
  const r = await db.run('DELETE FROM st_tasks WHERE id = ? AND done_at = 0', [rest]);
  if (r.changes) await db.run('UPDATE st_tasks SET target_to = ?, title = ?, minutes_planned = ? WHERE id = ?', [was.target_to, was.title, was.minutes_planned, was.id]);
  stRecordChanged('tasks');
}
