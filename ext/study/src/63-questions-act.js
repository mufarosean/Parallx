// ═══════════════════════════════════════════════════════════════════════════
// SECTION 63a: WHAT HE DOES TO QUESTIONS — open, star, tag, note, move, edit, hide
// ═══════════════════════════════════════════════════════════════════════════
//
// The Questions place's rows and their menus as one command
// (study.questions.action), over one question or every ticked one, so the
// keys, the mouse and the assistant reach the same things.

/** The dialog open on a question (its note, its words): { kind, id, dialog, fields, why }; null when none. */
let _stQuestionAsk = null;
const stQuestionAskClose = () => { const ask = _stQuestionAsk; _stQuestionAsk = null; if (ask) ask.dialog.close(); };

const stQuestionsN = (n) => `${n} ${n === 1 ? 'question' : 'questions'}`;

/** Open one question by itself: a quiz of one, the same one again while it is unfinished. */
async function stQuestionOpen(id) {
  const q = await stGetQuestion(id);
  if (!q) return false;
  const subject = await db.get('SELECT subject_id AS id FROM st_papers WHERE id = ?', [q.paperId]);
  return stStartQuiz({ subjectId: subject ? subject.id : 0, questionIds: [q.id], name: stTruncate(q.stem.replace(/\s+/g, ' ').trim(), 60), paperId: q.paperId, key: `question:${q.id}` }, { fresh: true });
}

/** Tags…: the ones every question has are there to change; one added goes on all, one taken out comes off all. */
async function stQuestionsTags(ids, given) {
  const rows = await db.all(`SELECT tag, COUNT(*) AS n FROM st_question_tags WHERE question_id IN (${stPlaceholders(ids)}) GROUP BY tag ORDER BY tag`, ids);
  const common = rows.filter((r) => Number(r.n) === ids.length).map((r) => r.tag);
  const typed = given ?? await _api.window.showInputBox({ prompt: ids.length === 1 ? 'Tags, with commas between them' : `Tags of ${stQuestionsN(ids.length)}, with commas between them`, value: common.join(', '), placeholder: 'For example, tail factor, final' });
  if (typed == null) return false;
  const now = [...new Set(String(typed).split(',').map(stTagName).filter(Boolean))];
  await stBankSetTags(ids, now.filter((t) => !common.includes(t)), common.filter((t) => !now.includes(t)));
  stSay(now.length ? `Tagged ${now.join(', ')}.` : 'No tags.');
  return true;
}

/** Move…: to a paper of the subject, with Undo. */
async function stQuestionsMove(ids, given) {
  let paperId = Number(given) || 0;
  if (!paperId) {
    const here = await db.get(`SELECT p.subject_id AS s FROM st_questions q JOIN st_papers p ON p.id = q.paper_id WHERE q.id IN (${stPlaceholders(ids)}) LIMIT 1`, ids);
    const at = stPlacesOn() ? _api.places.current(ST_PLACES_ID) : null;
    const subject = here ? here.s : Number(at && at.params && at.params.subject) || ((await stPickSubject(null, 'To a paper of which subject?')) || {}).id;
    const papers = subject ? await stRecPapers(subject) : [];
    if (!papers.length) return false;
    const pick = await _api.window.showQuickPick(papers.map((x) => ({ id: String(x.id), label: x.name })), { placeholder: ids.length === 1 ? 'To which paper?' : `${stQuestionsN(ids.length)} to which paper?` });
    if (!pick || Array.isArray(pick)) return false;
    paperId = Number(pick.id);
  }
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  const was = await stBankSetPaper(ids, paper.id);
  _api.ui.showUndoToast({ message: `${ids.length === 1 ? 'Moved' : `${stQuestionsN(ids.length)} moved`} to ${paper.name}`, undo: async () => {
    const back = new Map();
    for (const [id, from] of Object.entries(was)) { if (!back.has(from)) back.set(from, []); back.get(from).push(Number(id)); }
    for (const [from, list] of back) await stBankSetPaper(list, from);
  } });
  return true;
}

/** A dialog with text areas: `areas` [{ key, label, value }], saved by the command's 'confirm'. */
function stQuestionDialog(kind, id, title, areas) {
  stQuestionAskClose();
  const ui = _api.ui;
  const ask = { kind, id, dialog: null, fields: {}, why: null };
  ask.dialog = ui.showDialog({
    id: `study.question.${kind}`, title, form: true, primary: { label: 'Save', icon: 'check', command: 'study.questions.action', args: [[id], 'confirm'] },
    onClose: () => { if (_stQuestionAsk === ask) _stQuestionAsk = null; },
  });
  _stQuestionAsk = ask;
  const form = ui.createBlock(ask.dialog.body, 'div', { className: 'st-quiz' });
  for (const a of areas) {
    const box = ui.createBlock(form, 'div', { className: 'st-quiz__area' });
    if (areas.length > 1) ui.createBlock(box, 'span', { className: 'st-quiz__label', text: a.label, attrs: { 'aria-hidden': 'true' } });
    ask.fields[a.key] = stTextArea(box, 'st-quiz__text', a.value, `study.question.${kind}.${a.key}`, a.label);
  }
  ask.why = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void stQuestionConfirm(); } });
  ask.fields[areas[0].key].focus();
  return true;
}

async function stQuestionConfirm() {
  const ask = _stQuestionAsk;
  if (!ask) return false;
  const text = (key) => ask.fields[key].value.trim();
  if (ask.kind === 'note') await stSetQuestionNote(ask.id, text('note'));
  else {
    const q = await stGetQuestion(ask.id);
    const empty = !text('stem') ? 'stem' : !text('answer') ? 'answer' : '';
    if (empty) { ask.why.textContent = empty === 'stem' ? 'The question is empty.' : 'The answer is empty.'; ask.fields[empty].focus(); return false; }
    if (q) await stSaveQuestionEdit(q, { stem: text('stem'), answer: text('answer') });
    _emitDataChanged();
  }
  stQuestionAskClose();
  return true;
}

/** A question's actions, or those of several. */
async function stQuestionsMenu(ids, at) {
  const act = (what, value) => () => void stQuestionsAction(ids, what, value);
  const one = ids.length === 1 ? await stGetQuestion(ids[0]) : null;
  const starred = one ? one.marked : false;
  const anchor = at && (at instanceof Element || typeof at.x === 'number') ? at : (() => { const n = document.activeElement; return n && n !== document.body ? n : { x: 0, y: 0 }; })();
  _api.ui.showContextMenu(anchor, [
    ...(one ? [{ label: 'Open', icon: 'external-link', onSelect: act('open') }, { separator: true }] : []),
    { label: starred ? 'Unstar' : 'Star', icon: 'star', onSelect: act('star', !starred) },
    { label: 'Tags…', icon: 'tag', onSelect: act('tags') },
    ...(one ? [{ label: 'Note…', icon: 'notebook-pen', onSelect: act('note') }] : []),
    { label: 'Move…', icon: 'files', onSelect: act('paper') },
    ...(one && one.format !== 'sheet' ? [{ label: 'Edit…', icon: 'pencil', onSelect: act('edit') }] : []),
    { separator: true },
    { label: 'Hide', icon: 'eye-off', onSelect: act('hide') },
  ]);
  return true;
}

/**
 * Do `what` to questions: 'open' | 'star' | 'tags' | 'note' | 'paper' | 'edit' | 'hide' |
 * 'menu' | 'confirm' (a dialog's Save). `value` is what it would ask for. With no
 * question named: the ticked ones of the page in front, or what its own
 * buttons do ('starred' | 'clear' | 'untick' | 'quiz' | 'rowMenu' | 'press').
 */
async function stQuestionsAction(idsGiven, what, value) {
  if (what === 'confirm') return stQuestionConfirm();
  const page = [..._stQuestionsPages].find((x) => x.shown());
  const ids = idsGiven == null ? (page ? page.ids() : []) : stIdList(Array.isArray(idsGiven) ? idsGiven : [idsGiven]);
  if (['starred', 'clear', 'untick', 'quiz', 'rowMenu', 'press'].includes(what)) return page ? page[what](ids) : false;
  if (!ids.length) return false;
  switch (what) {
    case 'open': return stQuestionOpen(ids[0]);
    case 'menu': return stQuestionsMenu(ids, value);
    case 'star': for (const id of ids) await stSetMarked(id, value !== false); return true;
    case 'tags': return stQuestionsTags(ids, value);
    case 'paper': return stQuestionsMove(ids, value);
    case 'note': {
      if (typeof value === 'string') { await stSetQuestionNote(ids[0], value); return true; }
      const n = await db.get('SELECT note FROM st_question_notes WHERE question_id = ?', [ids[0]]);
      return stQuestionDialog('note', ids[0], 'Note', [{ key: 'note', label: 'Note', value: n ? n.note : '' }]);
    }
    case 'edit': {
      const q = await stGetQuestion(ids[0]);
      if (!q || q.format === 'sheet') return false;
      const answer = q.format === 'mc' ? String((q.options || [])[Number(q.answer)] || '') : q.answer;
      return stQuestionDialog('edit', ids[0], 'Edit Question', [{ key: 'stem', label: 'Question', value: q.stem }, { key: 'answer', label: q.format === 'mc' ? 'Right option' : 'Answer', value: answer }]);
    }
    case 'hide':
      await stBankHide(ids);
      _api.ui.showUndoToast({ message: ids.length === 1 ? 'Hidden' : `${stQuestionsN(ids.length)} hidden`, undo: () => stBankHide(ids, false) });
      return true;
    default: return undefined;
  }
}

function registerQuestions(context) {
  for (const [name, handler] of [
    ['study.questions.action', (ids, what, value) => stQuestionsAction(ids, String(what || ''), value)],
    ['study.importWorkbook', (arg) => stCmdImportWorkbook(arg)],
    ['study.newQuiz', (arg) => stNewQuizAsk(arg)],
  ]) context.subscriptions.push(_api.commands.registerCommand(name, handler));
}
