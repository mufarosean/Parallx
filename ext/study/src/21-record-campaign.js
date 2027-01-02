// ═══════════════════════════════════════════════════════════════════════════
// SECTION 21e: THE RECORD OF A CAMPAIGN — a phase he adds, changes, removes
// ═══════════════════════════════════════════════════════════════════════════
//
// A campaign is a phase of the plan (st_plan_phases) with what it draws from
// the bank and how many a study day, and one task on each of its days, his
// (pinned: Replan leaves them). It takes the time it needs: the mixed practice
// Study laid on its days keeps what is left of them, and Study's other tasks
// there move to days with room, as Replan moves them. A phase left with
// nothing on those days gives them up (stCampaignCuts).
// All of it is one change, and what stCampaignKeep keeps puts all of it back.

/** The laid phases whose tasks are so much practice, and give a campaign its time. */
const ST_CAMPAIGN_OVER = ['Mixed', 'Hard Ones'];

/** What is wrong with a campaign's form ({ name, start, end, perDay }) for this plan: { words, field }, '' when nothing. */
function stCampaignProblem(plan, d) {
  if (!String(d.name || '').trim()) return { words: 'Give it a name.', field: 'name' };
  if (!stPlanDateOf(d.start)) return { words: 'Choose the first day.', field: 'start' };
  if (!stPlanDateOf(d.end)) return { words: 'Choose the last day.', field: 'end' };
  if (d.end < d.start) return { words: 'The last day is before the first.', field: 'end' };
  if (d.start < plan.start || d.end >= plan.exam) return { words: `It has to be between ${stHomeDate(plan.start)} and the day before the exam.`, field: d.start < plan.start ? 'start' : 'end' };
  if (!(Math.floor(Number(d.perDay)) >= 1)) return { words: 'Give at least one a day.', field: 'perDay' };
  if (!stLayDaysOf(plan, d).length) return { words: 'No day between these dates has study hours.', field: 'start' };
  return { words: '', field: '' };
}

/** How phases with nothing left on a campaign's days give them up (`ids`: those phases): { cuts: [{ id, start, end } (what is left of it) | { id, gone: true } | { id, split } (its second part)], names }. */
function stCampaignCuts(phases, d, ids) {
  const cuts = []; const names = [];
  for (const p of phases || []) {
    if (!ids.has(p.id) || p.start > d.end || p.end < d.start) continue;
    names.push(p.name);
    const before = p.start < d.start ? { start: p.start, end: stPlanAddDays(d.start, -1) } : null;
    const after = p.end > d.end ? { start: stPlanAddDays(d.end, 1), end: p.end } : null;
    if (!before && !after) cuts.push({ id: p.id, gone: true });
    else { cuts.push({ id: p.id, ...(before || after) }); if (before && after) cuts.push({ id: p.id, split: after }); }
  }
  return { cuts, names };
}

/** The phases, tasks and undo of a plan as rows, to put back exactly. */
async function stCampaignKeep(planId) {
  return { planId, phases: await db.all('SELECT * FROM st_plan_phases WHERE plan_id = ?', [planId]), tasks: await db.all('SELECT * FROM st_tasks WHERE plan_id = ? AND done_at = 0', [planId]) };
}
async function stCampaignPutBack(kept) {
  const put = (table, r) => { const k = Object.keys(r); return { sql: `INSERT OR REPLACE INTO ${table} (${k.join(', ')}) VALUES (${stPlaceholders(k)})`, params: k.map((x) => r[x]) }; };
  const done = new Set((await db.all('SELECT id FROM st_tasks WHERE plan_id = ? AND done_at > 0', [kept.planId])).map((r) => r.id));
  await db.runAll([
    { sql: 'DELETE FROM st_plan_phases WHERE plan_id = ?', params: [kept.planId] },
    { sql: 'DELETE FROM st_tasks WHERE plan_id = ? AND done_at = 0', params: [kept.planId] },
    ...kept.phases.map((r) => put('st_plan_phases', r)),
    ...kept.tasks.filter((r) => !done.has(r.id)).map((r) => put('st_tasks', r)),
  ]);
  await stRecKeptRead();
  stRecordChanged('plan');
}

/**
 * Add a campaign, or change one (`d.id`): { id, name, start, end, pick:
 * { kind, from, paperId }, perDay }. Its days not yet ticked, from today on,
 * are laid anew from what is left of its pool. Returns { id, tasks, moved,
 * undo } or { problem }.
 */
async function stRecCampaignSave(planId, d, today = stPlanToday()) {
  let plan = await stRecPlan(planId);
  if (!plan) return { problem: { words: 'That plan is not in Study.', field: '' } };
  const problem = stCampaignProblem(plan, d);
  if (problem.words) return { problem };
  const kept = await stCampaignKeep(plan.id);
  const from = today > d.start ? today : d.start;
  const rows = stBankFilter(await stBankRows(plan.subjectId), stCampaignFilter(d.pick), stNow());
  const gone = d.id ? stRecNum((await db.get("SELECT SUM(target_count) AS n FROM st_tasks WHERE phase_id = ? AND kind = 'campaign' AND done_at > 0", [d.id])).n) : Number(d.gone) || 0;
  const total = stCampaignLeft(rows, d.pick, gone);
  const begun = new Set(await stBegunTasks());
  const at = stNow();
  const pick = stJsonCol({ kind: d.pick.kind || '', from: d.pick.from || '', paperId: Number(d.pick.paperId) || 0 }, '{}');
  const name = String(d.name).replace(/\s+/g, ' ').trim();
  const per = Math.floor(Number(d.perDay));
  const ops = [];
  if (d.id) ops.push(
    { sql: 'UPDATE st_plan_phases SET name = ?, start_date = ?, end_date = ?, pick_json = ?, per_day = ? WHERE id = ?', params: [name, d.start, d.end, pick, per, d.id] },
    { sql: "DELETE FROM st_tasks WHERE plan_id = ? AND phase_id = ? AND kind = 'campaign' AND done_at = 0", params: [plan.id, d.id] });
  if (ops.length) await db.runAll(ops);
  const id = d.id || Number((await db.run("INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord, pick_json, per_day) VALUES (?, ?, 'Campaign', ?, ?, ?, (SELECT COALESCE(MAX(ord), 0) + 1 FROM st_plan_phases WHERE plan_id = ?), ?, ?)", [plan.id, name, d.start, d.end, total, plan.id, pick, per])).lastInsertRowid);
  plan = await stRecPlan(plan.id);
  // A day with a practice exam on it is the exam's.
  // So is one whose part of this campaign is ticked: he has done it.
  const exams = new Set((await db.all("SELECT date FROM st_tasks WHERE plan_id = ? AND (kind = 'exam' OR (phase_id = ? AND kind = 'campaign' AND done_at > 0))", [plan.id, id])).map((r) => r.date));
  const free = { ...plan, days: new Map([...plan.days, ...[...exams].map((x) => [x, { ...(plan.days.get(x) || { paperId: 0 }), hours: 0, off: true }])]) };
  const phase = { name, start: d.start, end: d.end, pick: d.pick, perDay: per };
  const tasks = stLayCampaign(free, phase, total, from).map((t) => ({ ...t, phaseId: id }));
  if (tasks.length) await db.runAll(tasks.map((t) => stRecTaskInsert(plan.id, t.date, t, 'user')));
  // The mixed practice on these days keeps the time that is left.
  const days = new Set(tasks.map((t) => t.date));
  const works = new Map(plan.phases.map((p) => [p.id, p]));
  const gives = (t) => !begun.has(t.id) && days.has(t.date) && t.placedBy === 'study' && !t.pinned && !stDayTaskDone(t) && !!works.get(t.phaseId) && ST_CAMPAIGN_OVER.includes(works.get(t.phaseId).work);
  const before = await stRecTasksBetween(plan.id, from, d.end);
  const trims = []; const emptied = new Set();
  for (const date of days) {
    const mine = before.filter((t) => t.date === date && !stDayTaskDone(t));
    let room = stDayEffective(plan, date).hours * 60 - mine.filter((t) => !gives(t)).reduce((a, t) => a + (Number(t.minutesPlanned) || 0), 0);
    for (const t of mine.filter(gives)) {
      const fit = stLayTrim(t, room);
      if (fit) { room -= fit.minutes; if (fit.count !== t.count) trims.push({ sql: 'UPDATE st_tasks SET target_from = ?, target_to = ?, target_count = ?, title = ?, minutes_planned = ?, updated_at = ? WHERE id = ?', params: [fit.from, fit.to, fit.count, fit.title, fit.minutes, at, t.id] }); }
      else { trims.push({ sql: 'DELETE FROM st_tasks WHERE id = ?', params: [t.id] }); emptied.add(t.phaseId); }
    }
  }
  if (trims.length) await db.runAll(trims);
  // A phase with nothing left between these dates gives them up.
  const still = new Set((await stRecTasksBetween(plan.id, d.start, d.end)).map((t) => t.phaseId));
  for (const c of stCampaignCuts(plan.phases, d, new Set([...emptied].filter((x) => !still.has(x)))).cuts) {
    if (c.gone) await db.run('DELETE FROM st_plan_phases WHERE id = ?', [c.id]);
    else if (c.split) {
      // The part after it is a phase of its own, with its tasks.
      const part = Number((await db.run('INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) SELECT plan_id, name, work, ?, ?, items, ord FROM st_plan_phases WHERE id = ?', [c.split.start, c.split.end, c.id])).lastInsertRowid);
      await db.run('UPDATE st_tasks SET phase_id = ? WHERE phase_id = ? AND date >= ?', [part, c.id, c.split.start]);
    } else await db.run('UPDATE st_plan_phases SET start_date = ?, end_date = ? WHERE id = ?', [c.start, c.end, c.id]);
  }
  // Study's other work there goes where there is room.
  const now = await stRecTasksBetween(plan.id);
  const over = (date) => now.filter((t) => t.date === date && !stDayTaskDone(t)).reduce((a, t) => a + (Number(t.minutesPlanned) || 0), 0) > stDayEffective(plan, date).hours * 60 + 5;
  const full = new Set([...days].filter(over));
  const fresh = full.size ? await stRecPlan(plan.id) : null;
  if (fresh && stCanRelay(fresh, today)) {
    // Moved one by one they would crowd the days after: what is left is laid again round the campaign. Its Undo is the campaign's own.
    const relay = stRelay(fresh, now, today, await stRelayMaterial(fresh));
    await stRecRelayApply(fresh, relay, today);
    await db.run('DELETE FROM st_plan_undo WHERE plan_id = ?', [plan.id]);
    return { id, tasks: tasks.length, moved: relay.tasks.length, over: relay.over, undo: () => stCampaignPutBack(kept) };
  }
  const { moves } = stReplan(plan, now, today, { only: (t) => full.has(t.date) });
  if (moves.length) await db.runAll(moves.map((m) => ({ sql: 'UPDATE st_tasks SET date = ?, ord = ?, updated_at = ? WHERE id = ?', params: [m.to, m.ord, at, m.id] })));
  await stRecKeptRead();
  stRecordChanged('plan');
  return { id, tasks: tasks.length, moved: moves.length, undo: () => stCampaignPutBack(kept) };
}

/** How much of a pool a campaign still has to go through: all of it, less what its ticked days went through (`gone`). One that fills again (what is hard, what is due) is always whole. */
function stCampaignLeft(rows, pick, gone = 0) {
  return stCampaignRefills(pick) ? rows.length : Math.max(0, rows.length - gone);
}

/** Remove a phase: its tasks not ticked go with it. Returns { name, undo }, or null when it is gone. */
async function stRecPhaseRemove(phaseId) {
  const p = await db.get('SELECT id, plan_id, name, work FROM st_plan_phases WHERE id = ?', [Number(phaseId) || 0]);
  if (!p) return null;
  const kept = await stCampaignKeep(p.plan_id);
  await db.runAll([
    { sql: "DELETE FROM st_tasks WHERE plan_id = ? AND phase_id = ? AND done_at = 0 AND (placed_by = 'study' OR kind = 'campaign')", params: [p.plan_id, p.id] },
    { sql: 'DELETE FROM st_plan_phases WHERE id = ?', params: [p.id] },
  ]);
  // Its days are the plan's again: what is left is laid over them, or they would stand empty. The one Undo takes back both.
  const plan = p.work === 'Campaign' ? await stRecPlan(p.plan_id) : null; const today = stPlanToday();
  if (plan && stCanRelay(plan, today)) { await stRecRelayApply(plan, stRelay(plan, await stRecTasksBetween(plan.id), today, await stRelayMaterial(plan)), today); await db.run('DELETE FROM st_plan_undo WHERE plan_id = ?', [p.plan_id]); }
  await stRecKeptRead();
  stRecordChanged('plan');
  return { name: p.name, undo: () => stCampaignPutBack(kept) };
}

/** Give a phase another name; a campaign's tasks to come carry it. */
async function stRecPhaseRename(phaseId, name) {
  const words = String(name || '').replace(/\s+/g, ' ').trim();
  const p = await db.get('SELECT id, name FROM st_plan_phases WHERE id = ?', [Number(phaseId) || 0]);
  if (!p || !words) return false;
  await db.runAll([
    { sql: 'UPDATE st_plan_phases SET name = ? WHERE id = ?', params: [words, p.id] },
    { sql: "UPDATE st_tasks SET title = replace(title, ?, ?) WHERE phase_id = ? AND kind = 'campaign' AND done_at = 0", params: [`, ${p.name}`, `, ${words}`, p.id] },
  ]);
  await stRecKeptRead();
  stRecordChanged('plan');
  return true;
}
