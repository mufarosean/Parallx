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
