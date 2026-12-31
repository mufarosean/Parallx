// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 62n: A SUBJECT'S COMMANDS — New Subject…, its actions, its removal
// ═══════════════════════════════════════════════════════════════════════════════
//
// The form itself is 62-setup.js; here are the commands on a subject, and where
// the focus goes back to when a session's sheet closes.
//
// The old subject page, its unit tabs and its Progress went with the canvas
// databases they read: study.openSubject, study.openProgress and
// study.openUnit stay for what calls them and open Papers in Study's one tab.

/** A subject's actions: its row's menu in the column, and the Subject Actions… command. */
function stSubjectMenuItems(s) {
  return [
    { label: 'Open Papers', icon: 'files', onSelect: () => void stOpenPapers({ subjectId: s.id }) },
    ...(stPlansOfSubject(s.id).all.length ? [{ label: 'Open Plan', icon: 'calendar', onSelect: () => void stCmdOpenPlan(s.id) }] : []),
    { label: 'New Quiz…', icon: 'px-study', onSelect: () => void stNewQuizAsk({ subjectId: s.id }) },
    { separator: true },
    { label: 'New Plan…', icon: 'calendar-plus', onSelect: () => void stCmdNewPlan(s.id) },
    { label: 'Export to a Database…', icon: 'database', onSelect: () => void stCmdExportToDatabase(s.id) },
    { label: 'Attach Questions Database…', icon: 'list-checks', onSelect: () => void stCmdAttachQuestions(s.id) },
    { separator: true },
    { label: 'Remove Subject…', icon: 'trash', danger: true, onSelect: () => void stRemoveSubjectFlow(s) },
  ];
}

/** Remove Subject…: asks first. Study forgets it, with its papers and plans; a page or database he made from it stays. */
async function stRemoveSubjectFlow(s) {
  const ok = await _api.window.showConfirmModal({
    message: `Remove the subject ${s.name}?`,
    detail: 'Study forgets it, with its papers, its plans and the sessions over it. Your files, your notes pages and an exported database stay exactly as they are.',
    confirmLabel: 'Remove', danger: true,
  });
  if (!ok) return;
  await stRemoveSubject(s.id);
  await stCloseGoneSessionTabs();
}

/** The subject a command names (its id or its name), else the only one, else his pick. */
async function stPickSubject(arg, placeholder) {
  const all = stSubjectsShown();
  if (arg != null && arg !== '') return all.find((s) => s.id === Number(arg)) || all.find((s) => stSubjectSameName(s.name, arg)) || null;
  if (!all.length) { await _api.window.showInformationMessage('No subjects yet. New Subject… makes one.'); return null; }
  if (all.length === 1) return all[0];
  const pick = await _api.window.showQuickPick(all.map((s) => ({ label: s.name, id: s.id })), { placeholder });
  return pick ? all.find((s) => s.id === pick.id) || null : null;
}

/** Study a Subject…: New Quiz on the subject, or on one of its papers (its id or its name), and on one state of their last result (a progress state). */
async function stCmdStudySubject(arg, unit, result) {
  const s = await stPickSubject(arg, 'Study which subject?');
  if (!s) return null;
  const papers = unit != null && unit !== '' ? await stRecPapers(s.id) : [];
  const named = papers.find((p) => String(p.id) === String(unit)) || papers.find((p) => stSubjectSameName(p.name, unit)) || null;
  return stNewQuizAsk({ subjectId: s.id, filter: { ...(named ? { paperId: named.id } : {}), ...(ST_PROGRESS_STATES.includes(result) ? { result } : {}) } });
}

/** Subject Actions…: the menu at the subject's row when it is on screen, else a pick. */
async function stCmdSubjectActions(arg) {
  const s = await stPickSubject(arg, 'Which subject?');
  if (!s) return null;
  const items = stSubjectMenuItems(s);
  const at = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === `study.side.subject.${s.id}.more` && n.getClientRects().length);
  if (at) { _api.ui.showContextMenu(at, items, { anchorPosition: 'below' }); return null; }
  const pick = await _api.window.showQuickPick(items.filter((i) => !i.separator).map((i) => ({ label: i.label })), { placeholder: s.name });
  const chosen = pick ? items.find((i) => i.label === pick.label) : null;
  if (chosen) chosen.onSelect();
  return null;
}

/** What an older build's subject page, unit tab or Progress opened: Papers on the subject, with the paper named (its id, the row it came from, or its name) open. */
async function stCmdOpenOldView(subject, unit) {
  const named = subject != null && subject !== '';
  const s = named ? stSubjectsShown().find((x) => x.id === Number(subject)) || stSubjectsShown().find((x) => stSubjectSameName(x.name, subject)) || null : null;
  if (!s) return stOpenPapers({});
  const papers = unit != null && unit !== '' ? await stRecPapers(s.id) : [];
  const paper = papers.find((p) => String(p.id) === String(unit)) || papers.find((p) => p.srcRow && p.srcRow === String(unit)) || papers.find((p) => stSubjectSameName(p.name, unit)) || null;
  return stOpenPapers({ subjectId: s.id, ...(paper ? { paperId: paper.id } : {}) });
}

/** What had the focus when a sheet was asked for (New Subject…, a subject's or a unit's row, any Study… button). */
let _stSubjectOpener = null;
/** Counts sheets asked for: a focus return still trying for a closed sheet stops when another is asked for. */
let _stOpenerGen = 0;

/** Remember where he was as a sheet opens: the focus goes back there when the sheet closes with nothing started (stSheetFrame). */
function stNoteSheetOpener() {
  _stOpenerGen++;
  const from = typeof document !== 'undefined' ? document.activeElement : null;
  // And the tab he was in: closing the sheet's tab brings forward the tab beside it, which need not be his (Study's one tab sits anywhere in the strip).
  let editor = '';
  try { const a = ((_api && _api.editors && _api.editors.openEditors) || []).find((e) => e.isActive); editor = a ? String(a.id || '') : ''; } catch { editor = ''; }
  _stSubjectOpener = from && from !== document.body && typeof from.getAttribute === 'function' ? { node: from, id: from.getAttribute('data-px-id') || '', editor } : null;
}

/** Give the focus back to what opened the sheet (the same control, or the one with its id when its view was drawn again). */
function stRefocusSubjectOpener() {
  const opener = _stSubjectOpener;
  _stSubjectOpener = null;
  if (!opener) return;
  // His tab first, then the control: the tab comes to the front a little later, so look again for a while, while the keys are nowhere.
  let tries = 0;
  let broughtBack = false;
  const gen = _stOpenerGen;
  const attempt = () => {
    // Another sheet asked for meanwhile (New Subject… pressed within the second): his tab is not pulled back over it.
    if (gen !== _stOpenerGen) return;
    // A sheet on screen keeps the keys (one in a tab behind does not).
    if (Array.from(document.querySelectorAll('.st-sheet')).some((n) => n.getClientRects().length)) return;
    const hidden = !(opener.node.isConnected && opener.node.getClientRects().length);
    if (hidden && opener.editor && !broughtBack && _api && _api.editors && typeof _api.editors.focusEditor === 'function') {
      broughtBack = true;
      if (((_api.editors.openEditors) || []).some((e) => e.id === opener.editor)) void Promise.resolve(_api.editors.focusEditor(opener.editor)).catch(() => {});
    }
    const node = opener.node.isConnected && opener.node.getClientRects().length ? opener.node
      : opener.id ? Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === opener.id && n.getClientRects().length) : null;
    if (node && typeof node.focus === 'function') { node.focus(); return; }
    const lost = !document.activeElement || document.activeElement === document.body;
    if (lost && ++tries < 20) setTimeout(attempt, 50);
  };
  setTimeout(attempt, 60);
}

/** New Subject…: the form (62-setup.js); 'confirm' is its own Create. Given what it would ask ({ name, folder, questions }: the chat, a script), the subject is made without it. */
async function stCmdNewSubject(arg) {
  if (arg === 'confirm') return stSetupCreate();
  if (arg === 'addOff') { if (_stSetup) stNewPlanOffRow(_stSetup, { start: '', end: '' }, true); return !!_stSetup; }
  if (!arg || typeof arg !== 'object' || arg.ask) return stSetupAsk(arg && typeof arg === 'object' ? arg : {});
  return stCreateSubjectRecord({ name: arg.name, folder: arg.folder, questionsDb: arg.questions || '', mapping: arg.mapping || null });
}

function registerSubjectCommands(context) {
  const cmds = [
    ['study.newSubject', (arg) => stCmdNewSubject(arg)],
    ['study.subject.fileAction', (providerId, file) => (typeof providerId === 'string' && file && typeof file === 'object' ? stRunWholeFileAction(providerId, file) : undefined)],
    ['study.studySubject', (subject, unit, result) => stCmdStudySubject(subject, unit, result)],
    ['study.subjectActions', (subject) => stCmdSubjectActions(subject)],
    // The subject's page and a unit's tab are gone: what still calls them lands on Papers.
    ['study.openSubject', (subject) => stCmdOpenOldView(subject)],
    ['study.openUnit', (subject, unit) => stCmdOpenOldView(subject, unit)],
    ['study.discussUnit', (subject, unit) => stCmdDiscussUnit(subject, unit)],
    ['study.exportToDatabase', (arg) => stCmdExportToDatabase(arg)],
    ['study.attachQuestions', (subject, dbId) => stCmdAttachQuestions(subject, dbId)],
    ['study.newPlan', (arg) => stCmdNewPlan(arg)],
  ];
  for (const [id, handler] of cmds) context.subscriptions.push(_api.commands.registerCommand(id, handler));
}
