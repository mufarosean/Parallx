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
 * studyDays, paperOrder, breaks ([{ name, start, end }]: his time off) },
 * `phases` [{ name, work, items, start, end }] in order, `tasks` what
 * stLayTasks gives. No canvas page or database is made. The tasks are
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
    'INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [sid, name, at, start, exam, stPlanRound(Object.values(week).reduce((a, b) => a + b, 0)), stJsonCol(week, '{}'), stJsonCol((plan.paperOrder || []).map(Number).filter(Boolean), '[]'), at],
  );
  const id = Number(res.lastInsertRowid);
  const ops = [
    ...(plan.breaks || []).map(stBreakOf).filter((b) => b.start && b.end && b.start <= b.end).map((b) => ({ sql: "INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date, source, source_ref) VALUES (?, ?, ?, ?, 'user', '')", params: [id, b.name, b.start, b.end] })),
    ...phases.map((p, i) => ({ sql: 'INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, ?, ?, ?, ?, ?, ?)', params: [id, String(p.name || 'Study'), String(p.work || ''), p.start, p.end, Math.max(0, Math.floor(stRecNum(p.items))), i] })),
    ...tasks.map((t) => ({
      sql: "INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'study', 0, COALESCE((SELECT id FROM st_plan_phases WHERE plan_id = ? AND ord = ?), 0), ?)",
      params: [id, t.date, Number(t.paperId) || 0, stRecKind(t.kind), String(t.title || ''), Math.floor(stRecNum(t.from)), Math.floor(stRecNum(t.to)), Math.floor(stRecNum(t.count)), stRecMinutes(t.minutes), stRecNum(t.ord), id, Number(t.phase) || 0, at],
    })),
    { sql: "INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)", params: [`plan:${id}`, at] },
  ];
  try { await db.runAll(ops); } catch (err) {
    // Half a plan is no plan: what was written of it goes.
    await db.runAll([...['st_tasks', 'st_plan_phases', 'st_plan_breaks'].map((t) => ({ sql: `DELETE FROM ${t} WHERE plan_id = ?`, params: [id] })), { sql: 'DELETE FROM st_plans WHERE id = ?', params: [id] }]).catch(() => {});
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

/** What a plan is laid by, as it is kept: its exam date and its week (stRecSettingsLay). */
async function stRecSettingsKeep(planId) {
  const r = await db.get('SELECT exam_date, study_days_json, hours_week FROM st_plans WHERE id = ?', [Number(planId) || 0]);
  return r ? { exam: r.exam_date, studyDays: r.study_days_json, hoursWeek: r.hours_week } : null;
}

/**
 * The plan laid again after its exam date or its week changed from `was`
 * (stRecSettingsKeep); Undo puts the settings back with it. Resolves { exam
 * (true when the date is another), relay, tasks, plan }, or null when nothing
 * changed or Study did not lay the plan.
 */
async function stRecSettingsLay(planId, was, today = stPlanToday()) {
  const now = await stRecSettingsKeep(planId);
  if (!now || !was || (now.exam === was.exam && now.studyDays === was.studyDays)) return null;
  const plan = await stRecPlan(planId);
  if (!stCanRelay(plan, today) || today >= plan.exam) return null;
  const tasks = await stRecTasksBetween(plan.id);
  const relay = stRelay(plan, tasks, today, await stRelayMaterial(plan));
  const exam = now.exam !== was.exam;
  await stRecRelayApply(plan, relay, today, { label: exam ? 'Exam Date' : 'Hours', was });
  return { exam, relay, tasks, plan };
}

/** The plan laid again around a break (`b`: one to add, or one it has), when it can be and Study has work on those days; null else, and its tasks are moved (stBreakMoves). */
async function stBreakRelay(plan, tasks, b, today) {
  // Study's own work on those days, or a campaign's.
  const on = tasks.some((t) => t.kind === 'campaign' && !stDayTaskDone(t) && t.date >= b.start && t.date <= b.end && t.date >= today);
  if (!stCanRelay(plan, today) || (!on && !stBreakMoves(plan, tasks, b, today).moves.length)) return null;
  const at = plan.breaks.some((x) => String(x.id) === String(b.id)) ? plan : { ...plan, breaks: [...plan.breaks, b] };
  return stRelay(at, tasks, today, await stRelayMaterial(plan));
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
  // The calendar whose all-day events are his time off ('' for none).
  if ('timeoffSource' in change) { set.push('timeoff_source = ?'); params.push(String(change.timeoffSource || '')); }
  if ('name' in change && String(change.name || '').trim()) { set.push('name = ?'); params.push(String(change.name).replace(/\s+/g, ' ').trim()); }
  if (!set.length) return '';
  if ('studyDays' in change) {
    // The days gone by had the hours they had: the new week is for the days to come.
    const today = stPlanToday(); const old = [];
    for (let d = plan.start; d < today && d < plan.exam; d = stPlanAddDays(d, 1)) if (!plan.days.has(d)) old.push({ sql: 'INSERT OR IGNORE INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned) VALUES (?, ?, ?, 0, 0, 0)', params: [plan.id, d, stDayEffective(plan, d).hours] });
    if (old.length) await db.runAll(old);
  }
  await db.run(`UPDATE st_plans SET ${set.join(', ')} WHERE id = ?`, [...params, plan.id]);
  await stRecKeptRead();
  stRecordChanged('plan');
  return '';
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
  return { id: p.id, name: p.name, exam: p.exam, studyDays: p.studyDays, paperOrder: p.paperOrder, timeoffSource: p.timeoffSource, days: p.days, start: today, timeOff: (p.breaks || []).filter((b) => b.end >= today && !b.calendar).map((b) => ({ name: b.name, start: b.start < today ? today : b.start, end: b.end })) };
}

/**
 * What is his in the plan before goes on in the new one: the tasks he placed
 * (their quizzes with them), the hours he set on single days, his campaigns
 * still ahead, and the calendar read as time off. Returns what taking the new
 * plan back needs (stRecPlanTakeBack).
 */
async function stRecPlanCarry(fromId, toId) {
  const to = await stRecPlan(toId); const from = await stRecPlan(fromId);
  if (!to || !from) return null;
  const mine = await db.all("SELECT * FROM st_tasks WHERE plan_id = ? AND done_at = 0 AND placed_by = 'user' AND kind <> 'campaign'", [from.id]);
  const days = (await db.all('SELECT * FROM st_plan_days WHERE plan_id = ? AND date >= ? AND date < ?', [from.id, to.start, to.exam])).map((r) => { const c = { ...r, plan_id: to.id }; delete c.id; return c; });
  await db.runAll([
    { sql: 'UPDATE st_plans SET timeoff_source = ? WHERE id = ?', params: [from.timeoffSource || '', to.id] },
    ...mine.map((r) => ({ sql: 'UPDATE st_tasks SET plan_id = ?, phase_id = 0 WHERE id = ?', params: [to.id, r.id] })),
    // One on a day past the new exam has no day any more; a paper's work is Study's to lay again.
    { sql: "UPDATE st_tasks SET placed_by = 'study', pinned = 0 WHERE plan_id = ? AND done_at = 0 AND date >= ? AND paper_id > 0 AND kind IN ('read', 'questions', 'problems', 'cards')", params: [to.id, to.exam] },
    { sql: "UPDATE st_tasks SET date = '' WHERE plan_id = ? AND done_at = 0 AND date >= ?", params: [to.id, to.exam] },
    ...days.map((r) => { const k = Object.keys(r); return { sql: `INSERT OR REPLACE INTO st_plan_days (${k.join(', ')}) VALUES (${stPlaceholders(k)})`, params: k.map((x) => r[x]) }; }),
  ]);
  const last = stPlanAddDays(to.exam, -1);
  for (const p of from.phases.filter((x) => x.pick && x.end >= to.start && x.start <= last)) {
    await stRecCampaignSave(to.id, { name: p.name, start: p.start < to.start ? to.start : p.start, end: p.end > last ? last : p.end, pick: p.pick, perDay: p.perDay, gone: stRecNum((await db.get("SELECT SUM(target_count) AS n FROM st_tasks WHERE phase_id = ? AND kind = 'campaign' AND done_at > 0", [p.id])).n) }, to.start);
  }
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

/** What stRelay lays a plan from: its papers and problems as they are now, and its tasks whose quiz is going on. */
async function stRelayMaterial(plan) {
  return { ...(await stNewPlanMaterial(plan.subjectId, plan.paperOrder)), begun: await stBegunTasks(), waiting: await stRecWaiting(plan.id) };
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
  // The whole plan, when it learns its papers by amounts: what is left is laid again (19-relay-model.js).
  if (!scope && stCanRelay(plan, today)) return { plan, tasks, moves: [], left: [], relay: stRelay(plan, tasks, today, await stRelayMaterial(plan)) };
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

/** A plan laid again (stRelay), written together with the whole of what it was, for Undo. Returns how many tasks were laid. */
async function stRecRelayApply(plan, r, today, { label = `Replan of ${stHomeDate(today)}`, breakId = 0, was = null } = {}) {
  const at = stNow() || 1;
  const rowsOf = async (table, ids) => (ids.length ? db.all(`SELECT * FROM ${table} WHERE id IN (${stPlaceholders(ids)})`, ids) : []);
  const before = { drop: await rowsOf('st_tasks', r.drop), moved: await rowsOf('st_tasks', r.moved.map((m) => m.id)), campaigns: await rowsOf('st_tasks', r.campaigns.map((c) => c.id)), phases: await rowsOf('st_plan_phases', r.phases.filter((p) => p.id).map((p) => p.id)) };
  const last = Number((await db.get('SELECT COALESCE(MAX(id), 0) AS n FROM st_tasks')).n) || 0;
  const from = r.drop.length ? [{ sql: `DELETE FROM st_tasks WHERE done_at = 0 AND id IN (${stPlaceholders(r.drop)})`, params: r.drop }] : [];
  const lastPhase = Number((await db.get('SELECT COALESCE(MAX(id), 0) AS n FROM st_plan_phases')).n) || 0;
  // A new part of a phase: its tasks name it by a number of their own until it is written.
  const parts = r.phases.filter((p) => p.key); const key = new Map(parts.map((p, i) => [p.key, -1 - i]));
  // All of it at once, with what Undo needs: the app gone in the middle leaves the plan as it was.
  await db.runAll([
    ...from,
    ...r.phases.filter((p) => p.id).map((p) => (p.gone ? { sql: 'DELETE FROM st_plan_phases WHERE id = ?', params: [p.id] } : { sql: 'UPDATE st_plan_phases SET start_date = ?, end_date = ? WHERE id = ?', params: [p.start, p.end, p.id] })),
    ...r.campaigns.map((c) => ({ sql: 'UPDATE st_tasks SET target_count = ?, title = ?, minutes_planned = ?, updated_at = ? WHERE id = ?', params: [c.count, c.title, c.minutes, at, c.id] })),
    ...r.moved.map((m) => ({ sql: 'UPDATE st_tasks SET date = ?, updated_at = ? WHERE id = ?', params: [m.to, at, m.id] })),
    ...r.tasks.map((t) => stRecTaskInsert(plan.id, t.date, { ...t, phaseId: key.get(t.phaseId) || t.phaseId }, t.by || 'study')),
    // A reading comes before the practice on its paper that he had put on the day.
    { sql: "UPDATE st_tasks SET ord = (SELECT MIN(x.ord) - 1 FROM st_tasks x WHERE x.plan_id = st_tasks.plan_id AND x.date = st_tasks.date) WHERE plan_id = ? AND id > ? AND kind = 'read' AND date > '' AND EXISTS (SELECT 1 FROM st_tasks x WHERE x.plan_id = st_tasks.plan_id AND x.date = st_tasks.date AND x.id <= ? AND x.done_at = 0 AND x.paper_id = st_tasks.paper_id AND x.kind IN ('problems', 'questions') AND x.ord < st_tasks.ord)", params: [plan.id, last, last] },
    ...parts.flatMap((p) => [
      { sql: 'INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, ?, ?, ?, ?, 0, (SELECT COALESCE(MAX(ord), 0) + 1 FROM st_plan_phases WHERE plan_id = ?))', params: [plan.id, p.name, p.work, p.start, p.end, plan.id] },
      { sql: 'UPDATE st_tasks SET phase_id = (SELECT MAX(id) FROM st_plan_phases) WHERE plan_id = ? AND phase_id = ?', params: [plan.id, key.get(p.key)] },
    ]),
    {
      sql: `INSERT OR REPLACE INTO st_plan_undo (plan_id, label, snapshot_json, at) VALUES (?, ?, json_set(?,
        '$.laid', json((SELECT json_group_array(id) FROM st_tasks WHERE plan_id = ? AND id > ?)), '$.added', json((SELECT json_group_array(id) FROM st_plan_phases WHERE plan_id = ? AND id > ?))), ?)`,
      params: [plan.id, label, JSON.stringify({ relay: before, ...(breakId ? { breakId } : {}), ...(was ? { was } : {}) }), plan.id, last, plan.id, lastPhase, at],
    },
  ]);
  await stRecKeptRead();
  stRecordChanged('plan');
  return r.tasks.length;
}

/**
 * What moving a task to `date` and laying the rest again round it would do:
 * { plan, moves (how many other tasks change day or size), until (the last
 * day that changes, '' when the whole plan is laid again), learned (then, the
 * last day a paper is learned on), over (minutes more than the hours) }; null when nothing else has to change, or the plan cannot be laid
 * again. Nothing is written.
 */
async function stRecMovePreview(task, date, today = stPlanToday()) {
  const plan = await stRecPlan(task.planId);
  if (!plan) return null;
  const now = await stRecTasksBetween(plan.id);
  const tasks = now.map((t) => (t.id === task.id ? { ...t, date, placedBy: 'user', pinned: true } : t));
  if (!stCanRelay(plan, today)) {
    const r = stReplanScoped(plan, tasks, today);
    return r.moves.length ? { plan, moves: r.moves.length, until: '', learned: '', over: 0 } : null;
  }
  const r = stRework(plan, now, task, date, today, await stRelayMaterial(plan));
  // Tasks that come back just as they were are no change.
  const key = (t) => [t.date, t.kind, Number(t.paperId) || 0, Number(t.from) || 0, Number(t.to) || 0, Number(t.count) || 0].join('|');
  const was = new Map();
  for (const t of [...now, ...(await stRecWaiting(plan.id))]) if (r.drop.includes(t.id)) was.set(key(t), (was.get(key(t)) || 0) + 1);
  let moves = r.moved.length;
  for (const t of r.tasks) { const n = was.get(key(t)) || 0; if (n) was.set(key(t), n - 1); else moves += 1; }
  const learn = r.tasks.filter((t) => t.date && Number(t.paperId) > 0 && ['read', 'questions', 'problems', 'cards'].includes(t.kind)).map((t) => t.date).sort().pop() || '';
  return moves ? { plan, moves, until: r.until, learned: r.until ? '' : learn, over: r.over, waiting: (r.waiting || []).length } : null;
}

/** Move a task and lay the rest again round it. One Undo takes back both. Returns how many tasks were laid. */
async function stRecMoveRework(task, date, today = stPlanToday()) {
  const plan = await stRecPlan(task.planId);
  const relay = stCanRelay(plan, today) ? stRework(plan, await stRecTasksBetween(plan.id), task, date, today, await stRelayMaterial(plan)) : null;
  const { task: was } = await stRecTaskKeep(task.id);
  const older = await db.get('SELECT snapshot_json FROM st_plan_undo WHERE plan_id = ?', [task.planId]);
  await stRecTaskMove(task.id, date);
  let n = 0;
  try { n = relay ? await stRecRelayApply(plan, relay, today) : await stRecReplanApply(task.planId, today); } catch (err) { await stRecTaskMoveBack(was); throw err; }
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
  const rows = await db.all(`SELECT id FROM st_tasks WHERE id IN (${stPlaceholders(ids)}) AND done_at = 0 AND ((placed_by = 'study' AND pinned = 0) OR kind = 'campaign')`, ids);
  return rows.length === ids.length && !rows.some((r) => begun.has(r.id));
}

/** Undo of a plan laid again: what was laid goes, what it replaced comes back as it was, and all he added or unticked since stays. Null when he has gone on with it. */
async function stRecRelayUndo(id, snap) {
  if (!(await stRelayUntouched(snap))) return null;
  const { drop, moved, campaigns, phases } = snap.relay;
  const put = (table, r) => { const k = Object.keys(r); return { sql: `INSERT OR IGNORE INTO ${table} (${k.join(', ')}) VALUES (${stPlaceholders(k)})`, params: k.map((x) => r[x]) }; };
  await db.runAll([
    ...(snap.laid.length ? [{ sql: `DELETE FROM st_tasks WHERE id IN (${stPlaceholders(snap.laid)})`, params: snap.laid }] : []),
    ...((snap.added || []).length ? [{ sql: `DELETE FROM st_plan_phases WHERE id IN (${stPlaceholders(snap.added)})`, params: snap.added }] : []),
    ...phases.flatMap((r) => [put('st_plan_phases', r), { sql: 'UPDATE st_plan_phases SET start_date = ?, end_date = ? WHERE id = ?', params: [r.start_date, r.end_date, r.id] }]),
    ...drop.map((r) => put('st_tasks', r)),
    ...moved.map((r) => ({ sql: 'UPDATE st_tasks SET date = ? WHERE id = ? AND done_at = 0', params: [r.date, r.id] })),
    ...campaigns.map((r) => ({ sql: 'UPDATE st_tasks SET target_count = ?, title = ?, minutes_planned = ? WHERE id = ? AND done_at = 0', params: [r.target_count, r.title, r.minutes_planned, r.id] })),
    ...(Number(snap.breakId) ? [{ sql: 'DELETE FROM st_plan_breaks WHERE id = ? AND plan_id = ?', params: [Number(snap.breakId), id] }] : []),
    // The settings it was laid for go back with it.
    ...(snap.was ? [{ sql: 'UPDATE st_plans SET exam_date = ?, study_days_json = ?, hours_week = ? WHERE id = ?', params: [snap.was.exam, snap.was.studyDays, snap.was.hoursWeek, id] }] : []),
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
  if (snap && snap.relay && !(await stRelayUntouched(snap))) return null;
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
  if (snap && snap.whole) { await stCampaignPutBack(snap.whole); if (Number(snap.breakId)) { await db.run('DELETE FROM st_plan_breaks WHERE id = ? AND plan_id = ?', [Number(snap.breakId), id]); stRecordChanged('breaks'); } await db.run('DELETE FROM st_plan_undo WHERE plan_id = ?', [id]); return snap.laid || 0; }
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
