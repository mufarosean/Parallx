// ═══════════════════════════════════════════════════════════════════════════
// SECTION 18h: THE HOURS STUDIED — one count of the time, a day at a time (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// The hours done of a subject are the minutes of its work log, on the day
// they were worked, whatever measured them: a ticked task, a quiz, a tool,
// reading, a chat. The rule that no minute counts twice:
//
//   1  A ticked task and what a source measured of the same work on that day
//      count the larger of the two. For the tools and Study's own clocks the
//      log is written so already (stWorkTicksLeft).
//   2  A quiz a task opened and that task are one piece of work: the quiz's
//      minutes count only beyond the task's.
//   3  Everything else adds up.
//
// A plan counts the days from its start to its exam. Work before the start
// counts only when it is a task of the plan. Nothing here reads a table.

/**
 * The minutes studied by day: Map('YYYY-MM-DD' -> minutes). `log` the
 * subject's rows ({ day, source, slot, minutes }); `start` and `exam` bound
 * the days ('' none); `taskIds` the plan's own tasks (counted before the
 * start too); `taskOfQuiz` Map(session id -> the task it was opened for).
 */
function stStudiedByDay(log, { start = '', exam = '', taskIds = new Set(), taskOfQuiz = new Map() } = {}) {
  const minutesOf = (r) => Math.max(0, Number(r && r.minutes) || 0);
  const idIn = (slot) => Number(/^(?:task|session):(\d+)$/.exec(String(slot || ''))?.[1]) || 0;
  const told = new Map();
  for (const r of log || []) if (r.source === ST_WORK_TASKS) { const id = idIn(r.slot); told.set(id, (told.get(id) || 0) + minutesOf(r)); }
  const out = new Map();
  for (const r of log || []) {
    let minutes = minutesOf(r);
    const task = r.source === 'study:session' ? taskOfQuiz.get(idIn(r.slot)) || 0 : 0;
    if (task && told.has(task)) {
      const same = Math.min(told.get(task), minutes);
      told.set(task, told.get(task) - same);
      minutes -= same;
    }
    if (!minutes || !r.day || (exam && r.day > exam)) continue;
    if (start && r.day < start && !(r.source === ST_WORK_TASKS && taskIds.has(idIn(r.slot)))) continue;
    out.set(r.day, (out.get(r.day) || 0) + minutes);
  }
  return out;
}

/** The minutes of a Map by day from `from` to `to`, both in ('' no bound). */
function stStudiedIn(studied, from = '', to = '') {
  let minutes = 0;
  for (const [day, m] of studied || []) if ((!from || day >= from) && (!to || day <= to)) minutes += m;
  return minutes;
}
