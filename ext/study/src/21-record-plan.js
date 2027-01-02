// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 21b: THE RECORD OF A PLAN — making one, its settings, its breaks, a
// paper put on a day, Replan and its Undo
// ═══════════════════════════════════════════════════════════════════════════════
//
// The writes of 21-record.js that change a plan as a whole (kept apart so each
// file reads in one sitting). What he places stays placed: a break, a day or
// a paper he puts down is his; Replan moves only Study's own tasks, only when
// he says so, with Undo kept in st_plan_undo.

/**
 * New Plan: a plan made in the record, with its phases, its time off and the
 * tasks laid on its days. `plan` is { subjectId, name, start, exam,
 * studyDays, hoursFrom, versions, version, pace, catchUp (days), paperOrder,
 * breaks ([{ name, start, end }]: his time off) },
 * `phases` [{ name, start, end, rule, skips }] in order, `tasks` what
 * stPhaseLay gives. No canvas page or database is made. The tasks are
 * Study's (not pinned), so Replan may move them. The plan and all of it are
 * written together; returns the plan's id.
 */
async function stRecPlanCreate(plan, phases = [], tasks = []) {
  const sid = Number(plan.subjectId) || 0;
  const name = String(plan.name || '').replace(/\s+/g, ' ').trim();
  const start = stPlanDateOf(plan.start); const exam = stPlanDateOf(plan.exam);
  if (!sid || !name || !start || !exam || !(start < exam)) throw new Error('A plan needs a subject, a name, and an exam date after its start.');
  const week = {};
  for (const d of ST_PLAN_WEEKDAYS) { const h = stPlanHours((plan.studyDays || {})[d]); if (h > 0) week[d] = h; }
  const at = stNow() || 1;
  const res = await db.run(
    'INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at, hours_from_json, versions_json, version, pace_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [sid, name, at, start, exam, stPlanRound(Object.values(week).reduce((a, b) => a + b, 0)), stJsonCol(week, '{}'), stJsonCol((plan.paperOrder || []).map(Number).filter(Boolean), '[]'), at, ...stPlanHoursCols(plan)],
  );
  const id = Number(res.lastInsertRowid);
  const ops = [
    ...(plan.breaks || []).filter((b) => b.source !== 'calendar').map(stBreakOf).filter((b) => b.start && b.end && b.start <= b.end).map((b) => ({ sql: "INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date, source, source_ref) VALUES (?, ?, ?, ?, 'user', '')", params: [id, b.name, b.start, b.end] })),
    ...(plan.catchUp || []).filter((d) => d >= start && d < exam).map((d) => ({ sql: 'INSERT OR IGNORE INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned, catch_up) VALUES (?, ?, NULL, 0, 0, 0, 1)', params: [id, d] })),
    ...stPhaseTails(phases, exam).map((p, i) => ({ sql: 'INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord, rule_json, skips_json) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)', params: [id, String(p.name || 'Study'), String(p.work || ''), p.start, p.end, i, p.rule ? stJsonCol(stPhaseRuleOf(p.rule), '') : '', (p.skips || []).length ? JSON.stringify(p.skips) : ''] })),
    ...tasks.map((t) => ({
      sql: "INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, ord, placed_by, pinned, phase_id, updated_at, target_tag) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'study', 0, COALESCE((SELECT id FROM st_plan_phases WHERE plan_id = ? AND ord = ?), 0), ?, ?)",
      params: [id, t.date, Number(t.paperId) || 0, stRecKind(t.kind), String(t.title || ''), Math.floor(stRecNum(t.from)), Math.floor(stRecNum(t.to)), Math.floor(stRecNum(t.count)), stRecMinutes(t.minutes), stRecNum(t.ord), id, Number(t.phase) || 0, at, String(t.tag || '')],
    })),
    { sql: "INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)", params: [`plan:${id}`, at] },
  ];
  try { await db.runAll(ops); } catch (err) {
    // Half a plan is no plan: what was written of it goes.
    await db.runAll([...['st_tasks', 'st_plan_phases', 'st_plan_breaks', 'st_plan_days'].map((t) => ({ sql: `DELETE FROM ${t} WHERE plan_id = ?`, params: [id] })), { sql: 'DELETE FROM st_plans WHERE id = ?', params: [id] }]).catch(() => {});
    throw err;
  }
  await stRecKeptRead();
  stRecordChanged('plan');
  return id;
}

/**
 * Add a break to a plan ({ name, start, end }, good as stBreakProblem reads
 * it): his, so source 'user'. With `moves` (what stBreakMoves showed him),
 * Study's tasks on its days go where the preview said, worked out again from
 * the record as it is now, and written with the break and what Undo needs
 * (st_plan_undo: the tasks as they were, and the break, so Undo takes both
 * back). Without, no task is moved. Returns its id, 0 when it is not a good
 * break.
 */
async function stRecBreakAdd(planId, draft, { moves = false, today = stPlanToday() } = {}) {
  const id = Number(planId) || 0;
  const b = stBreakOf(draft);
  if (!id || !b.start || !b.end || b.end < b.start) return 0;
  const plan = moves ? await stRecPlan(id) : null;
  const tasks = plan ? await stRecTasksBetween(id) : [];
  const relay = plan ? await stBreakRelay(plan, tasks, b, today) : null;
  const r = plan && !relay ? stBreakMoves(plan, tasks, b, today) : { moves: [] };
  const res = await db.run("INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date, source, source_ref) VALUES (?, ?, ?, ?, 'user', '')", [id, b.name, b.start, b.end]);
  const breakId = Number(res.lastInsertRowid);
  if (relay) {
    try { await stRecRelayApply(plan, relay, today, { label: b.name, breakId }); } catch (err) {
      await db.run('DELETE FROM st_plan_breaks WHERE id = ?', [breakId]).catch(() => {});
      throw err;
    }
  } else if (r.moves.length) {
    const at = stNow() || 1;
    try {
      await db.runAll([
        { sql: 'INSERT OR REPLACE INTO st_plan_undo (plan_id, label, snapshot_json, at) VALUES (?, ?, ?, ?)', params: [id, b.name, JSON.stringify({ ...stReplanSnapshot(tasks, r.moves, today), breakId }), at] },
        ...r.moves.map((m) => ({ sql: 'UPDATE st_tasks SET date = ?, ord = ?, updated_at = ? WHERE id = ?', params: [m.to, m.ord, at, m.id] })),
      ]);
    } catch (err) {
      // A break without the moves he was shown is not what he asked for: it goes too.
      await db.run('DELETE FROM st_plan_breaks WHERE id = ?', [breakId]).catch(() => {});
      throw err;
    }
  }
  stRecordChanged('breaks');
  return breakId;
}

/** What a plan is laid by, before its exam date or hours are changed (stRecSettingsLay): all of it, for Undo. */
const ST_SETTING_COLS = ['exam_date', 'study_days_json', 'hours_from_json', 'versions_json', 'version'];
const stRecSettingsKeep = (planId) => stPlanKeep(Number(planId) || 0, true);

/**
 * The plan laid again after its exam date or its hours changed from `was`
 * (stRecSettingsKeep); Undo puts all of it back. Resolves { exam (true when
 * the date is another), relay, tasks, plan }, or null when nothing changed or
 * there are no phases to lay.
 */
async function stRecSettingsLay(planId, was, today = stPlanToday()) {
  const now = await db.get('SELECT * FROM st_plans WHERE id = ?', [Number(planId) || 0]); const old = was && was.plan && was.plan[0];
  if (!now || !old || ST_SETTING_COLS.every((k) => now[k] === old[k])) return null;
  const plan = await stRecPlan(planId);
  if (!stPhasesCan(plan, today)) return null;
  const tasks = await stRecTasksBetween(plan.id);
  const relay = stPhaseRelay(plan, tasks, today, await stRelayMaterial(plan));
  const exam = now.exam_date !== old.exam_date;
  await stRecRelayApply(plan, relay, today);
  await stPlanUndoKeep(plan.id, exam ? 'Exam Date' : 'Hours', was);
  return { exam, relay, tasks, plan };
}

/**
 * Another exam date: the phase that runs up to the exam (its rule's `tail`)
 * still does, so the days an exam put off gives are not left empty, and so
 * does time off that ends the day before it. What is before them stays. The
 * statements.
 */
function stExamMoveOps(plan, exam) {
  const by = stPlanDaysBetween(plan.exam, exam); const out = [];
  if (!by) return out;
  for (const p of plan.phases) if (p.rule && p.rule.tail) { const end = stPlanAddDays(exam, -p.rule.tail); out.push({ sql: 'UPDATE st_plan_phases SET end_date = ? WHERE id = ?', params: [end > p.start ? end : p.start, p.id] }); }
  for (const b of plan.breaks) if (b.source === 'user' && b.end === stPlanAddDays(plan.exam, -1) && stPlanAddDays(b.start, by) >= plan.start) out.push({ sql: 'UPDATE st_plan_breaks SET start_date = ?, end_date = ? WHERE id = ?', params: [stPlanAddDays(b.start, by), stPlanAddDays(b.end, by), b.id] });
  return out;
}

/** The plan laid again around a break (`b`: one to add, or one it has), when it has phases and Study has work on those days; null else, and its tasks are moved (stBreakMoves). */
async function stBreakRelay(plan, tasks, b, today) {
  if (!stPhasesCan(plan, today) || !stBreakMoves(plan, tasks, b, today).moves.length) return null;
  const at = plan.breaks.some((x) => String(x.id) === String(b.id)) ? plan : { ...plan, breaks: [...plan.breaks, b] };
  return stPhaseRelay(at, tasks, today, await stRelayMaterial(plan));
}

/** A break as it is kept, to put back after Remove (stRecBreakRestore); null when there is none. */
async function stRecBreakKeep(breakId) {
  return (await db.get('SELECT * FROM st_plan_breaks WHERE id = ?', [Number(breakId) || 0])) || null;
}

/** Put a removed break back as it was (its own id unless one made since has it). Returns its id, 0 when its plan is gone. */
async function stRecBreakRestore(row) {
  if (!row || !(await db.get('SELECT id FROM st_plans WHERE id = ?', [row.plan_id]))) return 0;
  const taken = await db.get('SELECT id FROM st_plan_breaks WHERE id = ?', [row.id]);
  const res = await db.run(`INSERT INTO st_plan_breaks (${taken ? '' : 'id, '}plan_id, name, start_date, end_date, source, source_ref) VALUES (${taken ? '' : '?, '}?, ?, ?, ?, ?, ?)`, [...(taken ? [] : [row.id]), row.plan_id, row.name, row.start_date, row.end_date, row.source || 'user', row.source_ref || '']);
  stRecordChanged('breaks');
  return taken ? Number(res.lastInsertRowid) : row.id;
}

/** Remove a break: its days have their hours again. No task is moved. An Undo kept for adding it goes too: it would put back a break that is not there. */
async function stRecBreakRemove(breakId) {
  const id = Number(breakId) || 0;
  const row = await db.get('SELECT plan_id FROM st_plan_breaks WHERE id = ?', [id]);
  const undo = row ? await db.get('SELECT snapshot_json FROM st_plan_undo WHERE plan_id = ?', [row.plan_id]) : null;
  let snap = null; try { snap = undo ? JSON.parse(undo.snapshot_json || 'null') : null; } catch { snap = null; }
  if (snap && Number(snap.breakId) === id) await db.run('DELETE FROM st_plan_undo WHERE plan_id = ?', [row.plan_id]);
  const res = await db.run('DELETE FROM st_plan_breaks WHERE id = ?', [id]);
  if (res.changes) stRecordChanged('breaks');
  return Number(res.changes) > 0;
}

/**
 * Move Study's tasks off a break already on the plan (days off his calendar
 * gives, 71-calendar.js): where stBreakMoves says, worked out again from the
 * record as it is now, written with what Undo needs. His tasks stay. Returns
 * how many moved (0 when the break is not there, or nothing would).
 */
async function stRecBreakMovesApply(planId, breakId, today = stPlanToday()) {
  const plan = await stRecPlan(planId);
  const b = plan ? plan.breaks.find((x) => String(x.id) === String(breakId)) : null;
  if (!b) return 0;
  const tasks = await stRecTasksBetween(plan.id);
  const relay = await stBreakRelay(plan, tasks, b, today);
  if (relay) return stRecRelayApply(plan, relay, today, { label: `The days off ${b.name || ''}`.trim() });
  const r = stBreakMoves(plan, tasks, b, today);
  if (!r.moves.length) return 0;
  const at = stNow() || 1;
  await db.runAll([
    { sql: 'INSERT OR REPLACE INTO st_plan_undo (plan_id, label, snapshot_json, at) VALUES (?, ?, ?, ?)', params: [plan.id, `The days off ${b.name || ''}`.trim(), JSON.stringify(stReplanSnapshot(tasks, r.moves, today)), at] },
    ...r.moves.map((m) => ({ sql: 'UPDATE st_tasks SET date = ?, ord = ?, updated_at = ? WHERE id = ?', params: [m.to, m.ord, at, m.id] })),
  ]);
  stRecordChanged('tasks');
  return r.moves.length;
}

/**
 * What is wrong with a change to a plan's settings ({ exam, studyDays }),
 * in words; '' when nothing is. The exam must be after the start.
 */
function stPlanSettingsProblem(plan, change) {
  if ('exam' in change) {
    const exam = stPlanDateOf(String(change.exam || ''));
    if (!exam) return 'Choose the exam date.';
    if (plan && exam <= plan.start) return `The exam date must be after the plan starts on ${stHomeDate(plan.start, { year: true })}.`;
  }
  return '';
}

/**
 * Change a plan's settings after it is made: its exam date (`exam`), the
 * hours of each day of the week (`studyDays`: weekday → hours, a day left
 * out has none), its name, the calendar read as time off (`timeoffSource`). No task moves: the spare hours follow, and
 * Replan… moves what no longer fits when he asks. Returns '' when done, else
 * what is wrong in words.
 */
async function stRecPlanSet(planId, change = {}) {
  const plan = await stRecPlan(planId);
  if (!plan) return 'That plan is not in Study.';
  const problem = stPlanSettingsProblem(plan, change);
  if (problem) return problem;
  const set = []; const params = [];
  if ('exam' in change) { set.push('exam_date = ?'); params.push(stPlanDateOf(String(change.exam))); }
  if ('studyDays' in change) {
    const week = stNewPlanWeek(change.studyDays);
    set.push('study_days_json = ?', 'hours_week = ?');
    params.push(stJsonCol(week, '{}'), stPlanRound(Object.values(week).reduce((a, b) => a + b, 0)));
  }
  if ('hoursFrom' in change) { const c = stPlanHoursCols({ ...plan, ...change }); set.push('hours_from_json = ?', 'versions_json = ?'); params.push(c[0], c[1]); }
  // The calendar whose all-day events are his time off ('' for none).
  if ('timeoffSource' in change) { set.push('timeoff_source = ?'); params.push(String(change.timeoffSource || '')); }
  if ('name' in change && String(change.name || '').trim()) { set.push('name = ?'); params.push(String(change.name).replace(/\s+/g, ' ').trim()); }
  if (!set.length) return '';
  if ('studyDays' in change) {
    // The days gone by had the hours they had: the new week is for the days to come.
    const today = stPlanToday(); const old = [];
    old.push(...stPastHoursOps(plan, today));
    if (old.length) await db.runAll(old);
  }
  await db.runAll([...('exam' in change ? stExamMoveOps(plan, stPlanDateOf(String(change.exam))) : []), { sql: `UPDATE st_plans SET ${set.join(', ')} WHERE id = ?`, params: [...params, plan.id] }]);
  await stRecKeptRead();
  stRecordChanged('plan');
  return '';
}

/** The hours a day of the week (Mon…) has now: in the week of hours in force today. */
const stPlanWeekdayHours = (plan, day, today = stPlanToday()) => { const now = (plan.hoursFrom || []).filter((h) => h.from <= today).sort((a, b) => (a.from < b.from ? 1 : -1))[0]; return stPlanHours(((now ? now.week : plan.studyDays) || {})[day]); };
/** Every `day` of the week (Mon…) given `hours` from today on, in each week of hours still to be lived, and in the version the plan is on: { studyDays, hoursFrom, versions }. */
function stPlanWeekdaySet(plan, day, hours, today = stPlanToday()) {
  const now = (plan.hoursFrom || []).filter((h) => h.from <= today).map((h) => h.from).sort().pop() || ''; const week = (w) => ({ ...w, [day]: hours });
  const studyDays = now ? { ...plan.studyDays } : week(plan.studyDays); const hoursFrom = (plan.hoursFrom || []).map((h) => (h.from >= now ? { from: h.from, week: week(h.week) } : h));
  return { studyDays, hoursFrom, versions: (plan.versions || []).map((v) => (v.name === plan.version ? { ...v, studyDays, hoursFrom } : v)) };
}

/** The days gone by keep the hours they had, whatever the week is from now on: the statements. */
function stPastHoursOps(plan, today) {
  const out = [];
  for (let d = plan.start; d < today && d < plan.exam; d = stPlanAddDays(d, 1)) { const own = plan.days.get(d); if (!own || (own.hours === null && !own.off)) out.push({ sql: 'INSERT INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned) VALUES (?, ?, ?, 0, 0, 0) ON CONFLICT(plan_id, date) DO UPDATE SET hours = excluded.hours', params: [plan.id, d, stDayEffective(plan, d).hours] }); }
  return out;
}

/** A plan's hours that change, its versions and his pace as their columns take them: [hours_from_json, versions_json, version, pace_json]. */
function stPlanHoursCols(p) {
  const from = stHoursFromOf(p.hoursFrom); const versions = stVersionsOf(p.versions); const pace = stPaceOf(p.pace);
  return [from.length ? JSON.stringify(from) : '', versions.length ? JSON.stringify(versions) : '', versions.some((v) => v.name === p.version) ? p.version : '', Object.keys(pace).length ? JSON.stringify(pace) : ''];
}

/**
 * A whole plan as his form has it, in place of what it was: { name, exam,
 * start (until it has begun), studyDays, hoursFrom, versions, version, pace,
 * timeOff, catchUp, paperOrder, timeoffSource, phases }. It is laid again,
 * and one Undo puts all of it back. Returns { tasks, waiting }, or { problem }.
 */
async function stRecPlanEdit(planId, f, today = stPlanToday()) {
  const plan = await stRecPlan(planId);
  if (!plan) return { problem: { words: 'That plan is not in Study.', field: '', at: -1 } };
  const start = today < plan.start || !(await db.get('SELECT id FROM st_tasks WHERE plan_id = ? AND done_at > 0 LIMIT 1', [plan.id])) ? f.start || plan.start : plan.start;
  const next = { ...plan, start, exam: f.exam };
  for (const [i, d] of f.phases.entries()) { const p = stPhaseProblem(next, { ...d, bare: plan.phases.some((x) => x.id === Number(d.id) && !x.rule) }); if (p.words) return { problem: { ...p, at: i } }; }
  const kept = await stPlanKeep(plan.id, true); const week = stNewPlanWeek(f.studyDays); const hours = stPlanHoursCols(f);
  const changed = JSON.stringify([week, hours[0]]) !== JSON.stringify([stNewPlanWeek(plan.studyDays), stPlanHoursCols(plan)[0]]);
  await db.runAll([
    ...(changed ? stPastHoursOps(plan, today) : []),
    { sql: 'UPDATE st_plans SET name = ?, start_date = ?, exam_date = ?, hours_week = ?, study_days_json = ?, paper_order_json = ?, timeoff_source = ?, hours_from_json = ?, versions_json = ?, version = ?, pace_json = ? WHERE id = ?',
      params: [String(f.name || plan.name).replace(/\s+/g, ' ').trim(), start, f.exam, stPlanRound(Object.values(week).reduce((a, b) => a + b, 0)), stJsonCol(week, '{}'), stJsonCol((f.paperOrder || plan.paperOrder).map(Number).filter(Boolean), '[]'), f.timeoffSource ?? plan.timeoffSource, ...hours, plan.id] },
    { sql: "DELETE FROM st_plan_breaks WHERE plan_id = ? AND source = 'user'", params: [plan.id] },
    ...(f.timeOff || []).map(stBreakOf).filter((b) => b.start && b.end && b.start <= b.end).map((b) => ({ sql: "INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date, source, source_ref) VALUES (?, ?, ?, ?, 'user', '')", params: [plan.id, b.name, b.start, b.end] })),
    { sql: 'UPDATE st_plan_days SET catch_up = 0 WHERE plan_id = ? AND date >= ?', params: [plan.id, today] },
    ...(f.catchUp || []).filter((d) => d >= start && d < f.exam).map((d) => ({ sql: 'INSERT INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned, catch_up) VALUES (?, ?, NULL, 0, 0, 0, 1) ON CONFLICT(plan_id, date) DO UPDATE SET catch_up = 1', params: [plan.id, d] })),
    { sql: 'DELETE FROM st_plan_days WHERE plan_id = ? AND hours IS NULL AND off = 0 AND paper_id = 0 AND pinned = 0 AND catch_up = 0', params: [plan.id] },
  ]);
  const r = await stRecPhasesSet(plan.id, f.phases, { today });
  await stPlanUndoKeep(plan.id, 'Plan Settings', kept);
  stRecordChanged('breaks');
  return r;
}

/**
 * Put a paper on a day (`paperId` 0: take it off). The day is his (pinned)
 * and names the paper; the paper's work comes to the day as stPinPaperPicks
 * says, every task of it his from then on (placed_by 'user', pinned). Returns
 * { pinned, moved, added } (how many tasks each), with `refused` (in words)
 * when the day cannot take it, or null when the plan or the paper is gone.
 */
async function stRecPinPaper(planId, date, paperId, today = stPlanToday()) {
  const plan = await stRecPlan(planId);
  if (!plan || !stPlanDateOf(date)) return null;
  const pid = Number(paperId) || 0;
  if (!pid) { await stRecDaySet(plan.id, date, { paperId: 0 }); return { pinned: 0, moved: 0, added: 0 }; }
  // A paper goes on a day of the plan from today on, never on the exam's day or one gone by.
  const refused = stDayRefusal(plan, date, today);
  if (refused) return { refused, pinned: 0, moved: 0, added: 0 };
  const paper = await stRecPaper(pid);
  if (!paper) return null;
  const picks = stPinPaperPicks(plan, await stRecAllTasks(plan.id), date, paper, today);
  await stRecDaySet(plan.id, date, { paperId: pid });
  const at = stNow();
  if (picks.pin.length) await db.runAll(picks.pin.map((id) => ({ sql: "UPDATE st_tasks SET placed_by = 'user', pinned = 1, updated_at = ? WHERE id = ?", params: [at, id] })));
  for (const id of picks.move) await stRecTaskMove(id, date);
  if (picks.add) await stRecTaskAdd(plan.id, date, picks.add);
  stRecordChanged('tasks');
  return { pinned: picks.pin.length, moved: picks.move.length, added: picks.add ? 1 : 0 };
}

// ── Replan and its Undo ─────────────────────────────────────────────────────

/** What a subject's plan still running gives the next one: his hours, exam date, time off ahead and order of papers; null with none. */
async function stRecPlanBefore(subjectId, today = stPlanToday()) {
  const p = await stRecPlanOfSubject(subjectId, today);
  if (!p || p.exam <= today) return null;
  return { id: p.id, name: p.name, exam: p.exam, studyDays: p.studyDays, hoursFrom: p.hoursFrom, versions: p.versions, version: p.version, pace: p.pace, phases: p.phases.filter((x) => x.rule && x.end >= today).map((x) => ({ name: x.name, start: x.start < today ? today : x.start, end: x.end, rule: x.rule })), catchUp: [...p.days].filter(([d, x]) => x.catchUp && d >= today).map(([d]) => d), paperOrder: p.paperOrder, timeoffSource: p.timeoffSource, away: (p.breaks || []).filter((b) => b.source === 'calendar'), days: p.days, start: today, timeOff: (p.breaks || []).filter((b) => b.end >= today && !b.calendar).map((b) => ({ name: b.name, start: b.start < today ? today : b.start, end: b.end })) };
}

/**
 * What is his in the plan before goes on in the new one: the tasks he placed
 * (their quizzes with them), the hours he set on single days, and the calendar
 * read as time off. What he has done of a phase of the same name is not asked
 * for again (stCarrySkips). Returns what taking the new
 * plan back needs (stRecPlanTakeBack).
 */
async function stRecPlanCarry(fromId, toId) {
  const to = await stRecPlan(toId); const from = await stRecPlan(fromId);
  if (!to || !from) return null;
  const mine = await db.all("SELECT * FROM st_tasks WHERE plan_id = ? AND done_at = 0 AND placed_by = 'user'", [from.id]);
  const days = (await db.all('SELECT * FROM st_plan_days WHERE plan_id = ? AND date >= ? AND date < ?', [from.id, to.start, to.exam])).map((r) => { const c = { ...r, plan_id: to.id }; delete c.id; return c; });
  await db.runAll([
    { sql: 'UPDATE st_plans SET timeoff_source = ? WHERE id = ?', params: [from.timeoffSource || '', to.id] },
    ...mine.map((r) => ({ sql: 'UPDATE st_tasks SET plan_id = ?, phase_id = 0 WHERE id = ?', params: [to.id, r.id] })),
    // One on a day past the new exam has no day any more.
    { sql: "UPDATE st_tasks SET date = '' WHERE plan_id = ? AND done_at = 0 AND date >= ?", params: [to.id, to.exam] },
    // The days for catching up are the new plan's own; what he set on a day comes along.
    ...days.filter((r) => r.hours !== null || r.off || r.paper_id || r.pinned).map((r) => ({ sql: 'INSERT INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned, catch_up) VALUES (?, ?, ?, ?, ?, ?, 0) ON CONFLICT(plan_id, date) DO UPDATE SET hours = excluded.hours, off = excluded.off, paper_id = excluded.paper_id, pinned = excluded.pinned', params: [to.id, r.date, r.hours, r.off, r.paper_id, r.pinned] })),
  ]);
  await stRecKeptRead();
  stRecordChanged('plan');
  return { from: from.id, tasks: mine };
}

/** Take back a plan just made (its Undo), unless he has ticked something of it; `carried` is what stRecPlanCarry brought along. */
async function stRecPlanTakeBack(planId, carried = null) {
  const id = Number(planId) || 0;
  if (await db.get('SELECT id FROM st_tasks WHERE plan_id = ? AND done_at > 0 LIMIT 1', [id])) return false;
  await db.runAll([
    ...['st_tasks', 'st_plan_phases', 'st_plan_breaks', 'st_plan_days', 'st_plan_undo'].map((t) => ({ sql: `DELETE FROM ${t} WHERE plan_id = ?`, params: [id] })), { sql: 'DELETE FROM st_plans WHERE id = ?', params: [id] },
    // What came along goes back as it was, whatever the new plan has made of it since.
    ...((carried && carried.tasks) || []).map((r) => { const k = Object.keys(r); return { sql: `INSERT OR REPLACE INTO st_tasks (${k.join(', ')}) VALUES (${stPlaceholders(k)})`, params: k.map((x) => r[x]) }; })]);
  await stRecKeptRead();
  stRecordChanged('plan');
  return true;
}

/** What he has ticked of a subject's running plan, by the name of its phase: what a new plan's phase of that name does not ask for again. */
async function stCarrySkips(subjectId, today = stPlanToday()) {
  const p = await stRecPlanOfSubject(subjectId, today); const out = new Map();
  if (!p || p.exam <= today) return out;
  const names = new Map(p.phases.map((x) => [x.id, stSubjectFold(x.name)]));
  for (const t of await stRecTasksBetween(p.id)) { const n = names.get(t.phaseId); if (n && (stDayTaskDone(t) || t.placedBy === 'user')) out.set(n, [...(out.get(n) || []), { kind: t.kind, paperId: t.paperId, from: t.from, to: t.to, count: t.count, tag: t.tag, title: t.title, ...(stDayTaskDone(t) ? { doneAt: 1 } : {}) }]); }
  for (const x of p.phases) if (x.skips.length) { const n = stSubjectFold(x.name); out.set(n, [...(out.get(n) || []), ...x.skips]); }
  return out;
}

/** What a plan's phases are laid from: its papers, problems and questions as they are now, and its tasks whose quiz is going on. */
async function stRelayMaterial(plan) {
  return { ...(await stNewPlanMaterial(plan.subjectId, plan.paperOrder)), begun: await stBegunTasks() };
}

/** The tasks whose quiz is going on: something answered in it, or work on one of its sheets. */
async function stBegunTasks() {
  return (await db.all("SELECT s.work_key FROM st_sessions s WHERE s.finished_at = 0 AND s.work_key LIKE 'task:%' AND (EXISTS (SELECT 1 FROM st_session_items i WHERE i.session_id = s.id AND i.answered_at > 0) OR EXISTS (SELECT 1 FROM st_sheet_work w WHERE w.session_id = s.id AND w.worked_at > 0))")).map((r) => Number(r.work_key.slice(5)));
}

/** What a replan of a plan would do now (stReplan; with a `scope`, the part of it asked for, stReplanScoped), with the plan and its tasks: { plan, tasks, moves, left }, or null with no plan. */
async function stRecReplanPreview(planId, today = stPlanToday(), scope = null) {
  const plan = await stRecPlan(planId);
  if (!plan) return null;
  const tasks = await stRecTasksBetween(plan.id);
  // The whole plan, when it has phases: each is worked out again from what is left of it (19-phase-model.js).
  if (!scope && stPhasesCan(plan, today)) return { plan, tasks, moves: [], left: [], relay: stPhaseRelay(plan, [...tasks, ...(await stRecWaiting(plan.id))], today, await stRelayMaterial(plan)) };
  return { plan, tasks, ...stReplanScoped(plan, tasks, today, scope) };
}

/**
 * Replan, confirmed: the moves worked out again from the record as it is now
 * (of the same `scope` he was shown) and written together with what Undo
 * needs (st_plan_undo, one row a plan: each moved task as it was). Only
 * Study's own tasks move, and they stay Study's. Returns how many moved.
 */
async function stRecReplanApply(planId, today = stPlanToday(), scope = null) {
  const p = await stRecReplanPreview(planId, today, scope);
  if (p && p.relay) return stRecRelayApply(p.plan, p.relay, today);
  if (!p || !p.moves.length) return 0;
  const at = stNow() || 1;
  const snapshot = stReplanSnapshot(p.tasks, p.moves, today);
  const label = scope && scope.day && scope.to ? `Move of ${stHomeDate(scope.day)}` : `Replan of ${stHomeDate(today)}`;
  await db.runAll([
    { sql: 'INSERT OR REPLACE INTO st_plan_undo (plan_id, label, snapshot_json, at) VALUES (?, ?, ?, ?)', params: [p.plan.id, label, JSON.stringify(snapshot), at] },
    ...p.moves.map((m) => ({ sql: 'UPDATE st_tasks SET date = ?, ord = ?, updated_at = ? WHERE id = ?', params: [m.to, m.ord, at, m.id] })),
  ]);
  stRecordChanged('tasks');
  return p.moves.length;
}

/** A plan laid again (stPhaseRelay), written together with the whole of what it was, for Undo. Returns how many tasks were laid. */
async function stRecRelayApply(plan, r, today, { label = `Replan of ${stHomeDate(today)}`, breakId = 0 } = {}) {
  const at = stNow() || 1;
  const waits = r.near ? [] : (await stRecWaiting(plan.id)).filter((t) => t.placedBy === 'study').map((t) => t.id); const gone = [...new Set([...r.drop, ...waits])];
  const rowsOf = async (ids) => (ids.length ? db.all(`SELECT * FROM st_tasks WHERE id IN (${stPlaceholders(ids)})`, ids) : []);
  const before = { drop: await rowsOf(gone), moved: await rowsOf(r.moved.map((m) => m.id)) };
  const last = Number((await db.get('SELECT COALESCE(MAX(id), 0) AS n FROM st_tasks')).n) || 0;
  // All of it at once, with what Undo needs: the app gone in the middle leaves the plan as it was.
  await db.runAll([
    ...(gone.length ? [{ sql: `DELETE FROM st_tasks WHERE done_at = 0 AND id IN (${stPlaceholders(gone)})`, params: gone }] : []),
    ...r.moved.map((m) => ({ sql: 'UPDATE st_tasks SET date = ?, updated_at = ? WHERE id = ?', params: [m.to, at, m.id] })),
    ...[...r.tasks, ...r.waiting].map((t) => stRecTaskInsert(plan.id, t.date, t, 'study')),
    // A reading comes before the practice on its paper that he had put on the day.
    { sql: "UPDATE st_tasks SET ord = (SELECT MIN(x.ord) - 1 FROM st_tasks x WHERE x.plan_id = st_tasks.plan_id AND x.date = st_tasks.date) WHERE plan_id = ? AND id > ? AND kind = 'read' AND date > '' AND EXISTS (SELECT 1 FROM st_tasks x WHERE x.plan_id = st_tasks.plan_id AND x.date = st_tasks.date AND x.id <= ? AND x.done_at = 0 AND x.paper_id = st_tasks.paper_id AND x.kind IN ('questions', 'problems') AND x.ord < st_tasks.ord)", params: [plan.id, last, last] },
    {
      sql: `INSERT OR REPLACE INTO st_plan_undo (plan_id, label, snapshot_json, at) VALUES (?, ?, json_set(?, '$.laid', json((SELECT json_group_array(id) FROM st_tasks WHERE plan_id = ? AND id > ?))), ?)`,
      params: [plan.id, label, JSON.stringify({ relay: before, ...(breakId ? { breakId } : {}) }), plan.id, last, at],
    },
  ]);
  await stRecKeptRead();
  stRecordChanged('plan');
  return r.tasks.length;
}

/**
 * What moving a task to `date` and laying the rest again round it would do:
 * { plan, moves (how many other tasks change day or size), until (the last
 * day that changes), waiting (how many have no day) }; null when nothing else
 * has to change. Nothing is written.
 */
async function stRecMovePreview(task, date, today = stPlanToday()) {
  const plan = await stRecPlan(task.planId);
  if (!plan) return null;
  const now = await stRecTasksBetween(plan.id); const waits = await stRecWaiting(plan.id);
  const [part, rest] = stRecSplitOf(plan, task, date);
  const mine = { ...task, ...(part && rest ? { ...part, minutesPlanned: stLayMinutes(part.minutes) } : {}), date, placedBy: 'user', pinned: true };
  const tasks = now.some((t) => t.id === task.id) ? now.map((t) => (t.id === task.id ? mine : t)) : [...now, mine];
  if (!stPhasesCan(plan, today)) {
    const r = stReplanScoped(plan, tasks, today);
    return r.moves.length ? { plan, moves: r.moves.length, until: '', waiting: 0 } : null;
  }
  const r = stPhaseRelayNear(plan, [...tasks, ...waits.filter((t) => t.id !== task.id), ...(part && rest ? [{ ...task, ...rest, id: 0, minutesPlanned: rest.minutes }] : [])], today, await stRelayMaterial(plan), [task.date, date]);
  // Tasks that come back just as they were are no change.
  const key = (t) => [t.date, t.kind, Number(t.paperId) || 0, Number(t.from) || 0, Number(t.to) || 0, Number(t.count) || 0].join('|');
  const was = new Map();
  for (const t of [...now, ...waits]) if (r.drop.includes(t.id)) was.set(key(t), (was.get(key(t)) || 0) + 1);
  let moves = r.moved.length; const changed = [];
  for (const t of r.tasks) { const n = was.get(key(t)) || 0; if (n) was.set(key(t), n - 1); else { moves += 1; changed.push(t.date); } }
  for (const [k, n] of was) if (n) changed.push(k.split('|')[0]);
  return moves ? { plan, moves, until: changed.sort().pop() || '', waiting: r.waiting.length } : null;
}

/** Move a task and lay the rest again round it. One Undo takes back both. Returns how many tasks were laid. */
async function stRecMoveRework(task, date, today = stPlanToday()) {
  const plan = await stRecPlan(task.planId);
  const { task: was } = await stRecTaskKeep(task.id);
  const older = await db.get('SELECT snapshot_json FROM st_plan_undo WHERE plan_id = ?', [task.planId]);
  await stRecTaskMove(task.id, date);
  let n = 0;
  try { n = stPhasesCan(plan, today) ? await stRecRelayApply(plan, stPhaseRelayNear(plan, await stRecAllTasks(plan.id), today, await stRelayMaterial(plan), [task.date, date]), today) : await stRecReplanApply(task.planId, today); } catch (err) { await stRecTaskMoveBack(was); throw err; }
  const row = await db.get('SELECT snapshot_json FROM st_plan_undo WHERE plan_id = ?', [task.planId]);
  const snap = row && (!older || older.snapshot_json !== row.snapshot_json) ? stParseJson(row.snapshot_json, null) : null;
  if (snap) await db.run('UPDATE st_plan_undo SET label = ?, snapshot_json = ? WHERE plan_id = ?', [`Move of ${task.title}`, JSON.stringify({ ...snap, task: was, to: date }), task.planId]);
  return n;
}

/** Can a plan laid again still be put back: he has ticked, moved or begun nothing of what was laid. */
async function stRelayUntouched(snap) {
  const ids = snap.laid || [];
  if (!ids.length) return true;
  const begun = new Set(await stBegunTasks());
  const rows = await db.all(`SELECT id FROM st_tasks WHERE id IN (${stPlaceholders(ids)}) AND done_at = 0 AND placed_by = 'study' AND pinned = 0`, ids);
  return rows.length === ids.length && !rows.some((r) => begun.has(r.id));
}

/** Undo of a plan laid again: what was laid goes, what it replaced comes back as it was, and all he added or unticked since stays. Null when he has gone on with it. */
async function stRecRelayUndo(id, snap) {
  if (!(await stRelayUntouched(snap))) return null;
  const { drop, moved } = snap.relay;
  const put = (table, r) => { const k = Object.keys(r); return { sql: `INSERT OR IGNORE INTO ${table} (${k.join(', ')}) VALUES (${stPlaceholders(k)})`, params: k.map((x) => r[x]) }; };
  await db.runAll([
    ...(snap.laid.length ? [{ sql: `DELETE FROM st_tasks WHERE id IN (${stPlaceholders(snap.laid)})`, params: snap.laid }] : []),
    ...drop.map((r) => put('st_tasks', r)),
    ...moved.map((r) => ({ sql: 'UPDATE st_tasks SET date = ? WHERE id = ? AND done_at = 0', params: [r.date, r.id] })),
    ...(Number(snap.breakId) ? [{ sql: 'DELETE FROM st_plan_breaks WHERE id = ? AND plan_id = ?', params: [Number(snap.breakId), id] }] : []),
    { sql: 'DELETE FROM st_plan_undo WHERE plan_id = ?', params: [id] },
  ]);
  await stRecKeptRead();
  stRecordChanged('plan');
  if (Number(snap.breakId)) stRecordChanged('breaks');
  return drop.length || 1;
}

/** The replan a plan can still undo: { label, at, tasks (how many it moved) }, or null. */
async function stRecUndoOf(planId) {
  const r = await db.get('SELECT label, snapshot_json, at FROM st_plan_undo WHERE plan_id = ?', [Number(planId) || 0]);
  if (!r) return null;
  const snap = stParseJson(r.snapshot_json, null);
  if (snap && (snap.relay || snap.whole) && !(await stRelayUntouched(snap))) return null;
  return { label: r.label || 'Replan', at: stRecNum(r.at), tasks: snap && Array.isArray(snap.tasks) ? snap.tasks.length : (snap && snap.laid && snap.laid.length) || 0 };
}

/**
 * Undo the last replan: every task it moved goes back exactly as it was (its
 * day, place, who placed it, its pin, where it was carried from), except one
 * he has moved, pinned or removed since, which is his now. The replan is then
 * no longer kept. Returns how many went back, or null when none is kept.
 */
async function stRecReplanUndo(planId) {
  const r = await db.get('SELECT snapshot_json FROM st_plan_undo WHERE plan_id = ?', [Number(planId) || 0]);
  const snap = r ? stParseJson(r.snapshot_json, null) : null;
  const n = await stRecReplanUndoNow(planId);
  // The task whose move began it goes back too, unless he has ticked it or put it elsewhere since.
  if (n && snap && snap.task && snap.to) {
    const t = await stRecTask(snap.task.id);
    if (t && !stDayTaskDone(t) && t.date === snap.to) await stRecTaskMoveBack(snap.task);
  }
  return n;
}

async function stRecReplanUndoNow(planId) {
  const id = Number(planId) || 0;
  const r = await db.get('SELECT snapshot_json FROM st_plan_undo WHERE plan_id = ?', [id]);
  if (!r) return null;
  const snap = stParseJson(r.snapshot_json, null);
  if (snap && snap.relay) return stRecRelayUndo(id, snap);
  if (snap && snap.whole) { if (!(await stRelayUntouched(snap))) return null; await stPlanPutBack(snap.whole, snap.open, snap.after); await db.run('DELETE FROM st_plan_undo WHERE plan_id = ?', [id]); return snap.whole.tasks.length || 1; }
  const back = stReplanRestores(snap, await stRecTasksBetween(id));
  const at = stNow();
  await db.runAll([
    ...back.map((t) => ({ sql: 'UPDATE st_tasks SET date = ?, ord = ?, placed_by = ?, pinned = ?, carried_from = ?, updated_at = ? WHERE id = ?', params: [t.date, t.ord, t.placedBy, t.pinned, t.carriedFrom, at, t.id] })),
    // A break that moved them goes with them.
    ...(snap && Number(snap.breakId) ? [{ sql: 'DELETE FROM st_plan_breaks WHERE id = ? AND plan_id = ?', params: [Number(snap.breakId), id] }] : []),
    { sql: 'DELETE FROM st_plan_undo WHERE plan_id = ?', params: [id] },
  ]);
  stRecordChanged('tasks');
  return back.length;
}
