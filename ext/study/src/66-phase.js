// ═══════════════════════════════════════════════════════════════════════════
// SECTION 66c: A PHASE ON PLAN — its menu, and the days kept for catching up
// ═══════════════════════════════════════════════════════════════════════════
//
// A phase's name in a week's row opens its menu. Change… is the plan's own
// form (64-new-plan.js) at that phase; Add Phase… is the form with a new one.

/** A phase's menu, at the button or point it was asked from. */
async function stPhaseMenu(phaseId, at) {
  const row = await db.get('SELECT id, plan_id FROM st_plan_phases WHERE id = ?', [Number(phaseId) || 0]);
  if (!row) return false;
  // At the word he pressed; the same phase is named in every week it runs through, and weeks gone by are folded.
  const all = [...document.querySelectorAll(`[data-px-id^="study.plan.phase.${row.id}."]`)].filter((n) => n.getClientRects().length);
  const anchor = at || all.find((n) => n === document.activeElement || n.matches(':hover')) || all[0];
  _api.ui.showContextMenu(anchor || document.body, [
    { label: 'Change…', icon: 'pencil', onSelect: () => void _api.commands.executeCommand('study.plan.settings', { planId: row.plan_id, phaseId: row.id }) },
    { label: 'Remove', icon: 'trash-2', danger: true, onSelect: () => void _api.commands.executeCommand('study.plan.phase', row.id, 'remove') },
  ]);
  return true;
}

/** What is done to a phase: its menu, or 'remove'. */
async function stCmdPhase(phaseId, what) {
  if (!Number(phaseId)) return undefined;
  if (what !== 'remove') return stPhaseMenu(phaseId, what && typeof what === 'object' ? what : null);
  const r = await stRecPhaseRemove(phaseId);
  if (!r) return false;
  stSay(`${r.name} removed.`);
  _api.ui.showUndoToast({ message: `${r.name} removed`, undo: async () => { await stPlanUndo({ planId: r.planId }); } });
  return true;
}

/** Keep a day for catching up ({ planId, date, on }): what its phase had on it goes to the phase's other days. */
async function stCmdCatchUp(arg) {
  const a = arg && typeof arg === 'object' ? arg : {}; const planId = await stPlanIdFor(a); const date = stPlanDateOf(a.date);
  const plan = planId ? await stRecPlan(planId) : null; const today = stPlanToday();
  const refused = plan && date ? stDayRefusal(plan, date, today) : '';
  if (!plan || !date) return false;
  if (refused) return stPlanRefuse(refused);
  const kept = await stPlanKeep(plan.id, true);
  await stRecCatchUp(plan.id, date, !!a.on);
  const words = `${stHomeDate(date, { weekday: true })} is ${a.on ? 'kept for catching up' : 'a study day again'}.`;
  if (stPhasesCan(plan, today)) { await stPlanLayNow(plan.id, today); await stPlanUndoKeep(plan.id, 'Catch-Up Day', kept); }
  stSay(words); _api.ui.showUndoToast({ message: words, undo: async () => { await stPlanUndo({ planId: plan.id }); } });
  return true;
}

function registerPhases(context) {
  for (const [id, handler] of [['study.plan.phase', (phaseId, what) => stCmdPhase(phaseId, what)], ['study.plan.catchUp', (arg) => stCmdCatchUp(arg)], ['study.plan.saveFile', (arg) => stPlanFileSave(arg)]]) context.subscriptions.push(_api.commands.registerCommand(id, handler));
}
