// ═══════════════════════════════════════════════════════════════════════════
// SECTION 66b: A QUIZ, OVER — its score, every question, the problems to rate
// ═══════════════════════════════════════════════════════════════════════════
//
// The results of a quiz of chosen questions: how many were right, how the
// problems went, each question as a row. A problem opens on its sheet with
// its solution, to be rated (after an exam that is where the rating is given)
// and, when the exam gives it points, marked. Quiz Missed starts a new quiz
// of what went wrong.

/** What a quiz's item came to, in the bank's words: { state, word }. */
function stQuizItemResult(item, q) {
  if (q.format === 'sheet') {
    const rating = stItemRating(item);
    if (!rating) return { state: 'rest', word: item.status === 'skipped' || item.status === 'pending' ? 'Not done' : 'Not rated' };
    return { state: { easy: 'good', medium: 'middling', hard: 'poor' }[rating], word: ST_SHEET_RATING_WORDS[rating] };
  }
  if (item.status === 'answered') return { state: 'rest', word: 'Marking…' };
  if (item.status === 'right') return { state: 'good', word: 'Right' };
  return item.status === 'wrong' ? { state: stItemPartly(item, q) ? 'middling' : 'poor', word: stItemPartly(item, q) ? 'Partly' : 'Wrong' } : { state: 'rest', word: 'Not answered' };
}

/** Is an answer marked wrong one that had some of it: the same word as the quiz gave it. */
function stItemPartly(item, q) {
  const v = item.verdict; if (!v || v.contradiction) return false;
  const s = stScoreVerdict(v, q.rubric);
  return !!s && s.hits + s.partials > 0;
}

/** What the number of a quiz counts, when it has problems: they are rated, not marked. */
function stScoreWord(items, questions) {
  const sheets = items.filter((i) => (questions.get(i.questionId) || {}).format === 'sheet').length;
  return !sheets ? '' : sheets === items.length ? ' easy' : ' easy or right';
}

/** The points an exam's problems came to: { got, of, marked }; null when none carries points. */
function stExamPoints(problems, marks) {
  const list = (problems || []).filter((p) => p.points !== null && p.points > 0);
  if (!list.length) return null;
  const done = list.filter((p) => marks.has(p.id));
  const round = (n) => Math.round(n * 100) / 100;
  return { got: round(done.reduce((a, p) => a + Math.max(0, p.points - marks.get(p.id)), 0)), of: round(list.reduce((a, p) => a + p.points, 0)), marked: done.length, total: list.length };
}

/** Points lost on problems, as he marked them: Map(question id -> lost). */
async function stExamMarks(ids) {
  const list = stIdList(ids);
  return list.length ? new Map((await db.all(`SELECT question_id, lost FROM st_exam_marks WHERE question_id IN (${stPlaceholders(list)})`, list)).map((r) => [Number(r.question_id), Number(r.lost)])) : new Map();
}
async function stSetExamPoints(questionId, points, got) {
  const lost = Math.min(points, Math.max(0, points - got));
  await db.run("INSERT INTO st_exam_marks (question_id, points, lost, cause, at) VALUES (?, ?, ?, '', ?) ON CONFLICT(question_id) DO UPDATE SET points = excluded.points, lost = excluded.lost, at = excluded.at", [Number(questionId) || 0, points, lost, stNow()]);
  _emitDataChanged();
}

/** The problems of a finished quiz he has not rated. */
const stUnratedItems = (items, questions) => items.filter((i) => (questions.get(i.questionId) || {}).format === 'sheet' && stQuizItemResult(i, questions.get(i.questionId)).word === 'Not rated');

/** Give a quiz another name (`given`, else asked for). Resolves to the name, or '' when it stays. */
async function stRenameQuiz(sessionId, given) {
  const s = await stGetSession(Number(sessionId) || 0);
  if (!s) return '';
  const name = String(given ?? (await _api.window.showInputBox({ title: 'Rename', prompt: 'Name', value: s.name })) ?? '').replace(/\s+/g, ' ').trim();
  if (!name || name === s.name) return '';
  await db.run('UPDATE st_sessions SET name = ? WHERE id = ?', [name, s.id]);
  // An open tab of it says the new name at once, its work left alone.
  if (typeof document !== 'undefined') for (const e of document.querySelectorAll(`[data-session-name="${s.id}"]`)) if (e.firstChild) e.firstChild.textContent = `${name} `;
  const tab = ((_api.editors && _api.editors.openEditors) || []).find((e) => typeof e.id === 'string' && e.id.endsWith(`:study:session-${s.id}`));
  if (tab && typeof _api.editors.setEditorTitle === 'function') _api.editors.setEditorTitle(tab.id, await stRouteTitle({ view: 'session', sessionId: s.id }));
  _emitDataChanged();
  return name;
}

/** On from a task's quiz that is over: the next task, or Home when the day is done; its own tab closes. */
async function stCmdQuizNext(sessionId) {
  const session = await stGetSession(Number(sessionId) || 0);
  const next = session ? await stTaskAfter(session) : null;
  if (!next) return false;
  const tab = ((_api.editors && _api.editors.openEditors) || []).find((e) => typeof e.id === 'string' && e.id.endsWith(`:study:session-${session.id}`));
  // Work that cannot be opened (its file is not there) is said by Start; the results stay then.
  if (next.task ? !(await stHomeOpenTask(next.task.id)) : (await stOpenHome(next.planId)) === false) return false;
  if (tab) await Promise.resolve(_api.editors.closeEditor(tab.id)).catch(() => {});
  return true;
}

/** Go through a finished quiz's problems not rated yet, from the first of them. */
async function stCmdRateQuiz(sessionId) {
  const session = await stGetSession(Number(sessionId) || 0);
  if (!session) return false;
  const items = ((await stListSessionItems(session.id)) || []).sort((a, b) => (a.ord || 0) - (b.ord || 0));
  const first = stUnratedItems(items, await stQuestionMap(stSessionScope(session), items.map((i) => i.questionId)))[0];
  await stOpenPane({ view: first ? 'review' : 'results', sessionId: session.id, ...(first ? { itemId: first.id } : {}) });
  return !!first;
}

async function renderQuizResults(host, session, ctx) {
  const scope = stSessionScope(session);
  const items = ((await stListSessionItems(session.id)) || []).sort((a, b) => (a.ord || 0) - (b.ord || 0));
  const questions = await stQuestionMap(scope, items.map((i) => i.questionId));
  await stFollowSheetRatings(session, items, questions);
  const problems = await stListProblems({ ids: items.map((i) => i.questionId), includeHidden: true });
  const marks = await stExamMarks(problems.map((p) => p.id));
  // Typed answers of an exam are marked behind this; the page is drawn again when they are.
  const pending = stEnsureTestGrades(session.id, items, questions, { modelId: stProp(session, 'model', ''), numCtx: Number(stProp(session, 'numCtx', 0)) || 0 });
  if (pending.length) void Promise.allSettled(pending).then(() => { if (!ctx.disposed()) ctx.rerender(); });
  if (ctx.disposed()) return;

  const sess = stBlock(host, 'div', 'st-sess');
  stToolbar(sess, { name: session.name, sessionId: session.id, meta: '', strand: false, closeTitle: 'Close', onClose: () => ctx.closeTab() });
  const res = stBlock(stBlock(sess, 'div', 'st-sess-main'), 'div', 'st-res');
  const top = stBlock(res, 'div', 'st-res__top');
  const left = stBlock(top, 'div', '');
  // Problems worked under exam conditions are rated now: until they are, how many are rated is what stands here, and rating them is what comes next.
  const unrated = stUnratedItems(items, questions);
  const big = stBlock(left, 'div', 'st-res__big', String(unrated.length ? items.length - unrated.length : items.filter(stItemRight).length));
  stBlock(big, 'small', '', unrated.length ? `of ${items.length} rated` : `of ${items.length}${stScoreWord(items, questions)}`);
  const points = stExamPoints(problems, marks);
  if (points && points.marked) stBlock(left, 'div', 'st-res__under', `${points.got} of ${points.of} points`);
  const acts = stBlock(top, 'div', 'st-res__acts');
  const missed = items.filter((i) => i.status === 'wrong').map((i) => i.questionId);
  const next = unrated.length ? null : await stTaskAfter(session);
  if (unrated.length) _api.ui.createButton(acts, { id: 'study.results.rate', label: 'Rate', icon: 'list-checks', kind: 'primary', title: `Go through the ${unrated.length} with their solutions, and rate each.`, command: 'study.rateQuiz', args: [session.id] });
  if (ctx.disposed()) return;
  // Of the questions answered in words: a card is made from an answer, and a problem has a sheet.
  const spoken = items.filter((i) => (questions.get(i.questionId) || {}).format !== 'sheet');
  if (pending.length || spoken.some((i) => i.status === 'wrong')) await stSendMissedButton(acts, session, spoken, { marking: pending.length > 0, disposed: ctx.disposed });
  if (missed.length) _api.ui.createButton(acts, { id: 'study.results.quizMissed', label: 'Quiz Again', icon: 'rotate-ccw', kind: next ? 'secondary' : 'primary', title: `A new quiz of the ${missed.length} that were not easy or right.`, command: 'study.quizMissed', args: [session.id] });
  if (next) _api.ui.createButton(acts, { id: 'study.results.next', label: next.task ? 'Next Task' : 'Home', icon: next.task ? 'play' : 'house', kind: 'primary', title: next.task ? next.task.title : 'The day\'s tasks are done.', command: 'study.quizNext', args: [session.id] });

  const list = stBlock(res, 'ul', 'st-quizrows');
  items.forEach((item, i) => {
    const q = questions.get(item.questionId);
    if (!q) return;
    const row = stBlock(list, 'li', 'st-quizrows__item');
    const r = stQuizItemResult(item, q);
    const isSheet = q.format === 'sheet';
    const btn = _api.ui.createRecord(row, {
      id: `study.results.item.${item.id}`, label: `${q.stem}: ${r.word}`, className: 'st-quizrows__row',
      onOpen: () => {
        if (isSheet) { ctx.setRoute({ view: 'review', sessionId: session.id, itemId: item.id }); return; }
        // A question answered in words opens where it stands.
        const open = row.querySelector('.st-review__item');
        btn.setAttribute('aria-expanded', open ? 'false' : 'true');
        if (open) open.remove(); else row.appendChild(stReviewItemEl(item, q, null, i + 1));
      },
    });
    stBlock(btn, 'span', 'st-quizrows__n', String(i + 1));
    stBlock(btn, 'span', 'st-quizrows__t', q.stem.replace(/\s+/g, ' '));
    stBlock(btn, 'span', `st-quizrows__r st-quizrows__r--${r.state}`, r.word);
    if (!isSheet) btn.setAttribute('aria-expanded', 'false');
  });
}

/** A quiz of what was missed is called so once, however often it is made again. */
const stMissedName = (name) => (/ · missed$/.test(name) ? name : `${name} · missed`);

/** A new quiz of what a finished one missed. */
async function stQuizMissed(sessionId) {
  const session = await stGetSession(sessionId);
  if (!session) return null;
  const scope = stSessionScope(session);
  const items = await stListSessionItems(session.id);
  await stFollowSheetRatings(session, items, await stQuestionMap(scope, items.map((i) => i.questionId)));
  return stStartQuiz({ subjectId: scope.subjectId, questionIds: items.filter((i) => i.status === 'wrong').map((i) => i.questionId), name: stMissedName(session.name), paperId: scope.paperId });
}

/** One problem of a quiz that is over, on its sheet: the solution, his rating, and its points when the exam gives any. Previous and Next walk the quiz's problems. */
async function renderProblemReview(host, session, itemId, ctx) {
  const scope = stSessionScope(session);
  const all = ((await stListSessionItems(session.id)) || []).sort((a, b) => (a.ord || 0) - (b.ord || 0));
  const questions = await stQuestionMap(scope, all.map((i) => i.questionId));
  await stFollowSheetRatings(session, all, questions);
  const items = all.filter((i) => (questions.get(i.questionId) || {}).format === 'sheet');
  const at = Math.max(0, items.findIndex((i) => i.id === Number(itemId)));
  const item = items[at];
  if (!item) { ctx.setRoute({ view: 'results', sessionId: session.id }); return; }
  const q = questions.get(item.questionId);
  const [problem] = await stListProblems({ ids: [q.id], includeHidden: true });
  const marks = await stExamMarks([q.id]);
  if (ctx.disposed()) return;
  const token = stActivation();
  const back = () => ctx.setRoute({ view: 'results', sessionId: session.id });
  const go = (k) => ctx.setRoute({ view: 'review', sessionId: session.id, itemId: items[k].id });

  const sess = stBlock(host, 'div', 'st-sess');
  const { tb } = stToolbar(sess, { name: session.name, sessionId: session.id, meta: `${at + 1} of ${items.length}`, strand: false, closeTitle: 'Back to Results', onClose: back });
  tb.classList.add('st-sess-tb--quiz');
  const row = stBlock(null, 'div', 'st-sess-tb__acts');
  tb.insertBefore(row, tb.lastElementChild);
  if (problem && problem.points) {
    _api.ui.createNumberField(row, { id: 'study.review.points', label: 'Points', min: 0, max: problem.points, step: 0.25, unit: `of ${problem.points} points`,
      value: marks.has(q.id) ? Math.max(0, problem.points - marks.get(q.id)) : null, onChange: (v) => { if (v !== null) void stSetExamPoints(q.id, problem.points, v); } });
  }
  const ctl = stBlock(row, 'div', 'st-ctl');
  _api.ui.createButton(ctl, { id: 'study.review.previous', label: 'Previous', icon: 'chevron-left', kind: 'ghost', disabled: at < 1, title: 'The problem before.', command: 'study.previousQuestion', args: [session.id] });
  _api.ui.createButton(ctl, { id: 'study.review.next', label: at < items.length - 1 ? 'Next' : 'Results', icon: 'chevron-right', kind: 'primary', title: at < items.length - 1 ? 'The next problem.' : 'Back to the results.', command: 'study.nextQuestion', args: [session.id] });
  const main = stBlock(sess, 'div', 'st-sess-main st-sess-main--sheet');
  const clockLine = stBlock(sess, 'div', 'st-sess-clock');
  sess.insertBefore(clockLine, main);
  const card = stSheetCard(stBlock(main, 'div', 'st-qwrap'), { q, session, item, over: true, onRate: (rating) => stRateSheetItem(session, item, q, rating) });
  ctx.add(stOfferSessionActions(session.id, ctx.root, {
    previous: () => { if (at > 0) go(at - 1); }, next: () => { if (at < items.length - 1) go(at + 1); else back(); },
    mark: () => void card.mark.toggle(), solution: () => card.solution(), note: () => card.note(), menu: () => card.menu(), discuss: () => void card.ask(),
  }));
  const work = stWorkApi();
  // Looking a problem over is study too: its seconds are the problem's, not the finished quiz's.
  const clock = work ? work.createClock({ showing: () => !ctx.disposed() && host.isConnected && host.getClientRects().length > 0, bucket: () => String(q.id), credit: (c, final) => stKeepSheetCredits(0, c, final, token), onCount: (n) => card.count(n) }) : null;
  const status = clock ? work.createClockStatus(clockLine, clock, { bar: true }) : null;
  const onKey = (e) => { if (e.key === 'Escape' && !(e.target && e.target.closest && e.target.closest('.st-problem__sheet, .st-problem__note'))) { e.preventDefault(); back(); } };
  ctx.root.addEventListener('keydown', onKey);
  ctx.add({ dispose: () => { ctx.root.removeEventListener('keydown', onKey); if (status) status.dispose(); if (clock) clock.dispose(); card.dispose(); } });
  ctx.root.focus();
}

/** The question on screen that waits for an answer: what to call with it. */
let _stAnswer = null;

/** A question with two answers and a way out: { id, title, description, main: { id, label, icon }, other: { id, label, icon }, cancel }. Resolves the answer's id, '' when he lets it go. */
function stAskTwo({ id, title, description, main, other, cancel = 'Cancel' }) {
  return new Promise((resolve) => {
    if (_stAnswer) _stAnswer('');
    let done = false;
    const answer = (how) => { if (done) return; done = true; _stAnswer = null; dialog.close(); resolve(how); };
    const dialog = _api.ui.showDialog({
      id, title, description, cancelLabel: cancel, primary: { label: main.label, icon: main.icon, command: 'study.answer', args: [main.id] },
      onClose: () => { if (!done) { done = true; _stAnswer = null; resolve(''); } },
    });
    _stAnswer = answer;
    const out = dialog.element && dialog.element.querySelector(`[data-px-id="${id}.cancel"]`);
    const second = _api.ui.createButton(dialog.body, { id: `${id}.other`, label: other.label, icon: other.icon, kind: 'ghost', command: 'study.answer', args: [other.id] });
    if (out && out.parentElement) out.parentElement.insertBefore(second, out);
  });
}

/** The X of a quiz going on: leave it where it is, or end it. Resolves 'leave', 'end' or '' (neither). */
const stAskLeaveQuiz = (answered, all) => stAskTwo({
  id: 'study.leaveQuiz', title: 'Leave the quiz?', description: `${answered} of ${all} answered. Stop for now and it waits on Home; end it and it is marked as it stands.`, cancel: 'Keep Going',
  main: { id: 'leave', label: 'Stop for Now', icon: 'pause' }, other: { id: 'end', label: 'End Quiz', icon: 'flag' },
});
