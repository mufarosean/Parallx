// ═══════════════════════════════════════════════════════════════════════════
// SECTION 21e: THE RECORD OF HIS PHASES — set, changed, removed, as one change
// ═══════════════════════════════════════════════════════════════════════════
//
// A plan's phases are written as the list he has on screen: what is new is
// added, what is gone is removed, and the plan is laid again for it
// (19-phase-model.js). The whole of what it was is kept first, so one Undo
// puts back the phases and every task of theirs.

/** What is wrong with a phase ({ name, start, end, rule }) for a plan: { words, field }, '' when nothing. */
function stPhaseProblem(plan, d) {
  const name = String(d.name || '').trim(); const of = name ? `${name}: ` : '';
  if (!name) return { words: 'Give every phase a name.', field: 'name' };
  if (!stPlanDateOf(d.start)) return { words: `${of}choose its first day.`, field: 'start' };
  if (!stPlanDateOf(d.end)) return { words: `${of}choose its last day.`, field: 'end' };
  if (d.end < d.start) return { words: `${of}its last day is before its first.`, field: 'end' };
  if (!d.bare && plan.start && plan.exam && (d.start < plan.start || d.end >= plan.exam)) return { words: `${of}it has to be between ${stHomeDate(plan.start)} and the day before the exam.`, field: d.start < plan.start ? 'start' : 'end' };
  // One that never had any work (`bare`: an older plan's) can stay a name over its days.
  if (!d.bare && !stPhaseRuleOf(d.rule)) return { words: `${of}choose what you work on in it.`, field: 'work' };
  return { words: '', field: '' };
}

/** A plan's phases and open tasks as rows, to put back exactly (stPlanPutBack); `all`: its settings, time off and days with them. */
async function stPlanKeep(planId, all = false) {
  const rows = (table, more = '') => db.all(`SELECT * FROM ${table} WHERE ${table === 'st_plans' ? 'id' : 'plan_id'} = ?${more}`, [planId]);
  return { planId, phases: await rows('st_plan_phases'), tasks: await rows('st_tasks', ' AND done_at = 0'), ...(all ? { plan: await rows('st_plans'), breaks: await rows('st_plan_breaks'), days: await rows('st_plan_days') } : {}) };
}
/**
 * Put it back. `open`: the tasks there were when the change was made, so one
 * he has added since stays; `after` ({ plan, breaks, days }: the rows as the
 * change left them), so a setting, time off or a day he has changed since
 * stays too.
 */
async function stPlanPutBack(kept, open = null, after = null) {
  const put = (table, r) => { const k = Object.keys(r); return { sql: `INSERT OR REPLACE INTO ${table} (${k.join(', ')}) VALUES (${stPlaceholders(k)})`, params: k.map((x) => r[x]) }; };
  const done = new Set((await db.all('SELECT id FROM st_tasks WHERE plan_id = ? AND done_at > 0', [kept.planId])).map((r) => r.id));
  const clear = (table, more = '') => ({ sql: `DELETE FROM ${table} WHERE plan_id = ?${more}`, params: [kept.planId] });
  const settings = [];
  if (kept.plan) {
    const was = (after || {}).plan; const now = await db.get('SELECT * FROM st_plans WHERE id = ?', [kept.planId]); const row = kept.plan[0];
    if (was && now) { const cols = Object.keys(row).filter((c) => c !== 'id' && now[c] === was[c] && now[c] !== row[c]); if (cols.length) settings.push({ sql: `UPDATE st_plans SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, params: [...cols.map((c) => row[c]), kept.planId] }); } else settings.push(put('st_plans', row));
    if (after) {
      if (after.breaks.length) settings.push({ sql: `DELETE FROM st_plan_breaks WHERE plan_id = ? AND id IN (${stPlaceholders(after.breaks)})`, params: [kept.planId, ...after.breaks] });
      settings.push(...kept.breaks.map((r) => put('st_plan_breaks', r)));
      const days = new Map((await db.all('SELECT * FROM st_plan_days WHERE plan_id = ?', [kept.planId])).map((r) => [r.date, JSON.stringify(r)])); const left = new Map(after.days.map((r) => [r.date, JSON.stringify(r)])); const first = new Map(kept.days.map((r) => [r.date, r]));
      for (const d of new Set([...days.keys(), ...left.keys(), ...first.keys()])) if (days.get(d) === left.get(d)) settings.push(first.has(d) ? put('st_plan_days', first.get(d)) : { sql: 'DELETE FROM st_plan_days WHERE plan_id = ? AND date = ?', params: [kept.planId, d] });
    } else settings.push(clear('st_plan_breaks'), ...kept.breaks.map((r) => put('st_plan_breaks', r)), clear('st_plan_days'), ...kept.days.map((r) => put('st_plan_days', r)));
  }
  await db.runAll([
    clear('st_plan_phases'), ...(open ? (open.length ? [{ sql: `DELETE FROM st_tasks WHERE done_at = 0 AND id IN (${stPlaceholders(open)})`, params: open }] : []) : [clear('st_tasks', ' AND done_at = 0')]),
    ...kept.phases.map((r) => put('st_plan_phases', r)),
    ...kept.tasks.filter((r) => !done.has(r.id)).map((r) => put('st_tasks', r)),
    ...settings,
  ]);
  await stRecKeptRead();
  stRecordChanged('plan');
  if (kept.plan) stRecordChanged('breaks');
}

/** What Undo puts back after a change of the whole plan: `kept` (stPlanKeep before it), while nothing laid since has been ticked, moved or begun. */
async function stPlanUndoKeep(planId, label, kept) {
  const rows = await db.all("SELECT id, placed_by, pinned FROM st_tasks WHERE plan_id = ? AND done_at = 0", [planId]); const was = new Set(kept.tasks.map((t) => t.id));
  const after = kept.plan ? { plan: await db.get('SELECT * FROM st_plans WHERE id = ?', [planId]), breaks: (await db.all('SELECT id FROM st_plan_breaks WHERE plan_id = ?', [planId])).map((r) => r.id), days: await db.all('SELECT * FROM st_plan_days WHERE plan_id = ?', [planId]) } : null;
  await db.run('INSERT OR REPLACE INTO st_plan_undo (plan_id, label, snapshot_json, at) VALUES (?, ?, ?, ?)', [planId, label, JSON.stringify({ whole: kept, ...(after ? { after } : {}), laid: rows.filter((r) => r.placed_by === 'study' && !r.pinned && !was.has(r.id)).map((r) => r.id), open: rows.map((r) => r.id) }), stNow() || 1]);
}

/**
 * Phases told over an older list (a plan file, a suggestion): one without an
 * id that has the name of a phase there is, or else its very work, is that
 * phase, so what is done of it is not asked for again.
 */
function stPhasesKnown(list, phases) {
  const taken = new Set(list.map((d) => Number(d.id)).filter(Boolean)); const work = (x) => JSON.stringify((stPhaseRuleOf(x) || {}).do || null);
  const find = (out, same) => out.map((d) => { if (Number(d.id)) return d; const p = phases.find((x) => !taken.has(x.id) && same(x, d)); if (!p) return d; taken.add(p.id); return { ...d, id: p.id }; });
  return find(find(list, (x, d) => stSubjectFold(x.name) === stSubjectFold(d.name)), (x, d) => !!x.rule && work(x.rule) === work(d.rule));
}

/**
 * The phases of a plan as `list` says ([{ id (0: new), name, start, end, rule
 * }] in his order), and the plan laid again for them. Returns { tasks,
 * waiting }, or { problem: { words, field, at (its place) } } with nothing
 * changed.
 */
async function stRecPhasesSet(planId, list, { today = stPlanToday(), label = 'Phases', asked = true } = {}) {
  const plan = await stRecPlan(planId);
  if (!plan) return { problem: { words: 'That plan is not in Study.', field: '', at: -1 } };
  list = stPhasesKnown(list, plan.phases);
  const bare = (d) => plan.phases.some((p) => p.id === Number(d.id) && !p.rule);
  // `asked`: these are his answers, and are looked at; the rest of a plan one phase is taken off is as it was.
  if (asked) for (const [i, d] of list.entries()) { const p = stPhaseProblem(plan, { ...d, bare: bare(d) }); if (p.words) return { problem: { ...p, at: i } }; }
  list = stPhaseTails(list.map((d) => ({ ...d, rule: stPhaseRuleOf(d.rule) })), plan.exam);
  const kept = await stPlanKeep(plan.id); const was = new Map(kept.phases.map((r) => [r.id, r])); const stay = new Set(list.map((d) => Number(d.id)).filter((id) => was.has(id)));
  const clean = (s) => String(s).replace(/\s+/g, ' ').trim(); const rule = (d) => stJsonCol(stPhaseRuleOf(d.rule), '');
  const work = (x) => JSON.stringify([(x || {}).do, (x || {}).papers]); const sameWork = (r, d) => work(stPhaseRuleOf(stParseJson(r.rule_json, null))) === work(stPhaseRuleOf(d.rule));
  // Work of a phase taken off the plan goes with it, his own of it too only when it is Study's to lay.
  await db.runAll([
    ...kept.phases.filter((r) => !stay.has(r.id)).flatMap((r) => [
      { sql: "DELETE FROM st_tasks WHERE phase_id = ? AND done_at = 0 AND placed_by = 'study'", params: [r.id] },
      { sql: 'DELETE FROM st_plan_phases WHERE id = ?', params: [r.id] }]),
    ...list.map((d, i) => (stay.has(Number(d.id))
      // Other work in it: what he had taken away of the old is no matter of the new.
      ? { sql: 'UPDATE st_plan_phases SET name = ?, start_date = ?, end_date = ?, ord = ?, rule_json = ?, skips_json = ? WHERE id = ?', params: [clean(d.name), d.start, d.end, i, rule(d), sameWork(was.get(Number(d.id)), d) ? was.get(Number(d.id)).skips_json : '', Number(d.id)] }
      : { sql: "INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord, rule_json) VALUES (?, ?, '', ?, ?, 0, ?, ?)", params: [plan.id, clean(d.name), d.start, d.end, i, rule(d)] })),
  ]);
  const laid = await stPlanLayNow(plan.id, today);
  await stPlanUndoKeep(plan.id, label, kept);
  await stRecKeptRead();
  stRecordChanged('plan');
  return laid;
}

/** The plan laid as it stands now: { tasks, waiting, missed }; nothing to lay when its exam has passed. */
async function stPlanLayNow(planId, today = stPlanToday(), o = {}) {
  const plan = await stRecPlan(planId);
  if (!plan) return { tasks: [], waiting: [], missed: 0 };
  const r = stPhaseRelay(plan, await stRecTasksBetween(plan.id), today, await stRelayMaterial(plan));
  if (today < plan.exam) await stRecRelayApply(plan, r, today, o);
  return r;
}

/** Remove a phase: what is left to do of it goes with it. Returns { name }, or null when it is gone. */
async function stRecPhaseRemove(phaseId) {
  const row = await db.get('SELECT plan_id, name FROM st_plan_phases WHERE id = ?', [Number(phaseId) || 0]);
  const plan = row ? await stRecPlan(row.plan_id) : null;
  if (!plan) return null;
  const r = await stRecPhasesSet(plan.id, plan.phases.filter((p) => p.id !== Number(phaseId)), { asked: false, label: `Removal of ${row.name}` });
  return r.problem ? null : { name: row.name, planId: plan.id };
}

/** Is a piece taken away the same as another. */
const stSkipIs = (a, b) => ['kind', 'paperId', 'from', 'to', 'count', 'tag'].every((k) => String(a[k] || '') === String(b[k] || ''));

/** A task of a phase he takes away: the phase asks for it no more (`back`: it does again). The statements, [] when it is of none. */
async function stPhaseSkipOps(task, back = false) {
  const p = Number(task.phaseId) ? await db.get("SELECT id, skips_json FROM st_plan_phases WHERE id = ? AND rule_json <> ''", [task.phaseId]) : null;
  if (!p || stDayTaskDone(task)) return [];
  const list = stParseJson(p.skips_json, []) || []; const one = { kind: task.kind, paperId: Number(task.paperId) || 0, from: task.from, to: task.to, count: task.count, tag: task.tag || '', title: task.title };
  if (back) { const i = list.findIndex((s) => stSkipIs(s, one)); if (i < 0) return []; list.splice(i, 1); } else list.push(one);
  return [{ sql: 'UPDATE st_plan_phases SET skips_json = ? WHERE id = ?', params: [list.length ? JSON.stringify(list) : '', p.id] }];
}

/** Keep a day for catching up, or give it back to its phase: nothing is laid on it until something missed needs it. */
async function stRecCatchUp(planId, date, on) {
  const plan = await stRecPlan(planId);
  if (!plan || stDayRefusal(plan, date, '', { past: false })) return false;
  await db.run('INSERT INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned, catch_up) VALUES (?, ?, NULL, 0, 0, 0, ?) ON CONFLICT(plan_id, date) DO UPDATE SET catch_up = excluded.catch_up', [plan.id, date, on ? 1 : 0]);
  await db.run('DELETE FROM st_plan_days WHERE plan_id = ? AND date = ? AND hours IS NULL AND off = 0 AND paper_id = 0 AND pinned = 0 AND catch_up = 0', [plan.id, date]);
  stRecordChanged('days');
  return true;
}
