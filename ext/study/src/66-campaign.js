// ═══════════════════════════════════════════════════════════════════════════
// SECTION 66c: A CAMPAIGN'S DIALOG, and the menu of a phase
// ═══════════════════════════════════════════════════════════════════════════
//
// Add Campaign… (Plan's menu) and Change… (a campaign's own menu) are one
// form: its name, its dates, what it works on, where that is drawn from and
// how many a day, with how much of it that covers. A phase's name in a week's
// row opens its menu: a campaign is changed or removed, a phase Study laid is
// renamed or removed. Every one of these can be undone.

/** What a campaign can draw from here, from the bank as it is: the set choices, then his tags and the sources. */
function stCampaignFromItems(rows) {
  const sources = new Map(); const tags = new Set();
  for (const r of rows) { if (r.kind === 'problem' && r.source && !r.exam && r.sourceLabel) sources.set(r.source, r.sourceLabel); for (const t of r.tags) tags.add(t); }
  return [...ST_CAMPAIGN_FROM, ...[...sources].map(([v, l]) => ({ value: `source:${v}`, label: l })), ...[...tags].sort().map((t) => ({ value: `tag:${t}`, label: `Tag: ${t}` }))];
}

/** Add Campaign… ({ planId, date }) or Change… ({ phaseId }); 'confirm' is the dialog's own button. Given a whole campaign ({ planId, name, start, end, pick, perDay }), it is made without the dialog. */
async function stCmdCampaign(arg) {
  if (arg === 'confirm') return stCampaignConfirm();
  const a = arg && typeof arg === 'object' ? arg : {};
  const plan = await stRecPlan(await stPlanIdFor(a));
  if (!plan) return null;
  if (a.name && a.start && a.end && a.pick && !a.ask) return stCampaignSay(await stRecCampaignSave(plan.id, { id: Number(a.phaseId) || 0, ...a }), a);
  const was = Number(a.phaseId) ? plan.phases.find((p) => p.id === Number(a.phaseId)) : null;
  const today = stPlanToday();
  const last = stPlanAddDays(plan.exam, -1);
  const start = was ? was.start : [plan.start, stPlanDateOf(a.start) || stPlanDateOf(a.date) || today].sort().pop();
  const end = was ? was.end : [last, stPlanDateOf(a.end) || stPlanAddDays(start, 27)].sort()[0];
  const pick = { kind: 'problem', from: '', paperId: 0, ...((was && was.pick) || a.pick || {}) };
  const rows = await stBankRows(plan.subjectId);
  const gone = was ? (await stRecTasksBetween(plan.id)).filter((t) => t.phaseId === was.id && t.kind === 'campaign' && stDayTaskDone(t)).reduce((a, t) => a + t.count, 0) : 0;
  const papers = await stRecPapers(plan.subjectId);
  stPlanAskClose();
  const ui = _api.ui;
  const ask = { kind: 'campaign', planId: plan.id, phaseId: was ? was.id : 0, dialog: null, inputs: {}, why: null, busy: false, form: null };
  const fields = [];
  ask.dialog = ui.showDialog({
    id: 'study.plan.campaign', title: was ? 'Change Campaign' : 'Add Campaign', form: true,
    primary: { label: was ? 'Save' : 'Add', command: 'study.plan.campaign', args: ['confirm'] },
    onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; for (const f of fields) if (f && f.dispose) f.dispose(); },
  });
  _stPlanAsk = ask;
  const form = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__form' });
  const row = (label) => {
    const box = ui.createBlock(form, 'div', { className: 'st-camp__row' });
    ui.createBlock(box, 'span', { className: 'st-ask__label', text: label, attrs: { 'aria-hidden': 'true' } });
    return ui.createBlock(box, 'div', { className: 'st-camp__cell' });
  };
  const name = ui.createInput(row('Name'), { id: 'study.plan.campaign.name', label: 'Name', placeholder: 'Cookbook Campaign', value: was ? was.name : String(a.name || '') });
  const nameInput = name.element.querySelector('input') || name.element;
  const dates = row('Dates');
  const first = ui.createDateField(dates, { id: 'study.plan.campaign.start', label: 'First day', value: start, prefill: start, onChange: () => { stDatesFollow({ start: first, end: final }); paint(true); } });
  ui.createBlock(dates, 'span', { className: 'st-ask__to', text: 'to', attrs: { 'aria-hidden': 'true' } });
  const final = ui.createDateField(dates, { id: 'study.plan.campaign.end', label: 'Last day', value: end, prefill: end, onChange: () => paint(true) });
  const drop = (label, id, items, value, set) => { const d = ui.createDropdown(row(label), { id: `study.plan.campaign.${id}`, ariaLabel: label, items, selected: items.some((i) => i.value === value) ? value : items[0].value, onChange: (v) => { set(v); paint(true); } }); fields.push(d); return d; };
  drop('Work on', 'kind', ST_CAMPAIGN_KINDS, pick.kind, (v) => { pick.kind = v; });
  drop('From', 'from', stCampaignFromItems(rows), pick.from, (v) => { pick.from = v; });
  drop('Paper', 'paper', [{ value: '0', label: 'All papers' }, ...papers.map((p) => ({ value: String(p.id), label: p.name }))], String(Number(pick.paperId) || 0), (v) => { pick.paperId = Number(v) || 0; });
  const day = row('A day');
  const per = ui.createNumberField(day, { id: 'study.plan.campaign.perDay', label: 'How many a day', min: 1, max: 200, step: 1, value: was && was.perDay ? was.perDay : 1, onChange: () => { touched = true; paint(false); } });
  const cover = ui.createBlock(day, 'span', { className: 'st-camp__cover', attrs: { role: 'status' } });
  ask.why = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  fields.push(name, first, final, per);
  // Until he sets it, the number that goes through all of it once by the last day.
  let touched = !!(was && was.perDay);
  ask.form = () => { const typed = per.input.value.trim(); return { id: ask.phaseId, name: nameInput.value, start: first.value, end: final.value, pick: { ...pick }, perDay: typed === '' ? 0 : Number(typed) }; };
  ask.inputs = { name: nameInput, start: first.element, end: final.element, perDay: per.input };
  function paint(refit) {
    const d = ask.form();
    ask.why.textContent = '';
    if (!stPlanDateOf(d.start) || !stPlanDateOf(d.end) || d.end < d.start) { cover.textContent = ''; return; }
    const total = stCampaignLeft(stBankFilter(rows, stCampaignFilter(d.pick), stNow()), d.pick, gone);
    const from = today > d.start ? today : d.start;
    if (refit && !touched) { per.setValue ? per.setValue(stCampaignPerDay(plan, d, total, from)) : (per.input.value = String(stCampaignPerDay(plan, d, total, from))); d.perDay = ask.form().perDay; }
    cover.textContent = stCampaignCover(plan, d, total, from);
  }
  per.input.addEventListener('input', () => { touched = true; paint(false); });
  form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target && e.target.tagName === 'INPUT') { e.preventDefault(); void _api.commands.executeCommand('study.plan.campaign', 'confirm'); } });
  paint(true);
  if (!(a.ask && stAskKeysOnCancel(ask.dialog, 'study.plan.campaign'))) { nameInput.focus(); if (nameInput.select) nameInput.select(); }
  return true;
}

async function stCampaignConfirm() {
  const ask = _stPlanAsk && _stPlanAsk.kind === 'campaign' ? _stPlanAsk : null;
  if (!ask || ask.busy) return null;
  ask.busy = true;
  let r;
  try { r = await stRecCampaignSave(ask.planId, ask.form()); } catch (err) { r = { problem: { words: `It could not be saved: ${stSentence(stErrText(err))}`, field: '' } }; }
  ask.busy = false;
  if (r.problem) {
    if (_stPlanAsk !== ask) return null;
    ask.why.textContent = r.problem.words;
    const at = ask.inputs[r.problem.field];
    if (at) (at.matches && at.matches('input, button') ? at : at.querySelector('input, button') || at).focus();
    return null;
  }
  const form = ask.form();
  stPlanAskClose();
  return stCampaignSay(r, form);
}

/** What was done, with its Undo. Returns the campaign's id. */
function stCampaignSay(r, d) {
  if (r.problem) { stPlanRefuse(r.problem.words); return null; }
  const message = `${String(d.name).trim()}: ${stLayN(r.tasks, 'day')}${r.moved ? `, ${stLayN(r.moved, 'task')} moved` : ''}${r.over >= 60 ? `. ${stRelayOverWords(r)}` : ''}`;
  stSay(message);
  _api.ui.showUndoToast({ message, undo: async () => { await r.undo(); stSay('Put back as it was.'); } });
  return r.id;
}

/** A phase's menu, at the button or point it was asked from. */
async function stPhaseMenu(phaseId, at) {
  const row = await db.get('SELECT plan_id FROM st_plan_phases WHERE id = ?', [Number(phaseId) || 0]);
  const plan = row ? await stRecPlan(row.plan_id) : null;
  const phase = plan ? plan.phases.find((p) => p.id === Number(phaseId)) : null;
  if (!phase) return false;
  // At the word he pressed; the same phase is named in every week it runs through, and weeks gone by are folded.
  const all = [...document.querySelectorAll(`[data-px-id^="study.plan.phase.${phase.id}."]`)].filter((n) => n.getClientRects().length);
  const anchor = at || all.find((n) => n === document.activeElement || n.matches(':hover')) || all[0];
  _api.ui.showContextMenu(anchor || document.body, [
    ...(phase.pick ? [{ label: 'Change…', icon: 'pencil', onSelect: () => void _api.commands.executeCommand('study.plan.campaign', { planId: plan.id, phaseId: phase.id }) }]
      : [{ label: 'Rename…', icon: 'pencil', onSelect: () => void _api.commands.executeCommand('study.plan.phase', phase.id, 'rename') }]),
    { label: 'Remove', icon: 'trash-2', danger: true, onSelect: () => void _api.commands.executeCommand('study.plan.phase', phase.id, 'remove') },
  ]);
  return true;
}

/** What is done to a phase: its menu, 'rename' (to `value`, or asked), 'remove'. */
async function stCmdPhase(phaseId, what, value) {
  if (!Number(phaseId)) return undefined;
  if (what === 'remove') {
    const r = await stRecPhaseRemove(phaseId);
    if (!r) return false;
    stSay(`${r.name} removed.`);
    _api.ui.showUndoToast({ message: `${r.name} removed`, undo: async () => { await r.undo(); stSay(`${r.name} put back.`); } });
    return true;
  }
  if (what === 'rename') {
    const p = await db.get('SELECT name FROM st_plan_phases WHERE id = ?', [Number(phaseId)]);
    const name = value !== undefined ? value : p ? await _api.window.showInputBox({ title: 'Rename', prompt: 'Name', value: p.name }) : '';
    return name ? stRecPhaseRename(phaseId, name) : false;
  }
  return stPhaseMenu(phaseId, what && typeof what === 'object' ? what : null);
}

function registerCampaign(context) {
  for (const [id, handler] of [['study.plan.campaign', (arg) => stCmdCampaign(arg)], ['study.plan.phase', (phaseId, what, value) => stCmdPhase(phaseId, what, value)]]) context.subscriptions.push(_api.commands.registerCommand(id, handler));
}
