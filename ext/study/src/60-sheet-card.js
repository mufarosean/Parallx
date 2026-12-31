// ═══════════════════════════════════════════════════════════════════════════
// SECTION 60c: A PROBLEM IN A SESSION — its sheet, the work on it, his rating
// ═══════════════════════════════════════════════════════════════════════════
//
// A problem is a question of format 'sheet': it is worked in cells, on a sheet
// the core's sheet point puts in the pane (api.sheets; Study knows no tool by
// name, and with none on the problem says what it needs). stSheetCard draws
// one: the title line with the rating, the star, the note and the rest behind
// ⋯, then the sheet. It keeps the work as he goes, on one attempt per quiz:
// what was open from before the quiz is set aside, so a quiz starts clean.
// Under exam conditions neither the solution nor the rating is offered until
// the quiz is over; the results (66-quiz-results.js) open each problem again
// with both.
//
// His rating is the verdict: Easy is right, Medium is partly there (counted as
// answered, not as right), Hard is a miss.

const ST_SHEET_RATING_WORDS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const ST_SHEET_SAVE_MS = 5000;

/** Is a session's scope a quiz of chosen questions (its own, or one taken over with its problems)? */
const stIsQuizScope = (scope) => !!scope && (scope.kind === 'quiz' || scope.kind === 'problems');
/** Exam conditions: chosen for the quiz; a quiz taken over unfinished was begun under them. */
const stQuizIsExam = (session, scope) => session.mode === 'test' || (!!scope && scope.kind === 'problems');
/** Is this item answered right? A problem only when it was easy. */
const stItemRight = (item) => !!item && item.status === 'right' && item.chosen !== 'medium';
/** The rating a problem's item carries, '' when he has not rated it. */
const stItemRating = (item) => (item && Object.prototype.hasOwnProperty.call(ST_SHEET_RATING_WORDS, item.chosen) && item.formatUsed === 'sheet' ? item.chosen : '');

/** What a quiz's own row holds beside the session's: { minutes, key, paperId, taken }. */
async function stQuizRow(sessionId) {
  const r = await db.get('SELECT minutes_limit, work_key, paper_id, src FROM st_sessions WHERE id = ?', [Number(sessionId) || 0]);
  return { minutes: Number(r && r.minutes_limit) || 0, key: (r && r.work_key) || '', paperId: Number(r && r.paper_id) || 0, taken: !!(r && r.src) };
}

/** A quiz taken over from another tool is Study's from the moment he changes it here. */
async function stTouchQuiz(sessionId) {
  await db.run("UPDATE st_sessions SET touched_at = ? WHERE id = ? AND src <> ''", [stNow(), Number(sessionId) || 0]);
}

/** How far a quiz is, for whatever opened it: { answered, total, finished, seconds }, or null when it is gone. */
async function stQuizProgress(sessionId) {
  const session = await stGetSession(sessionId);
  if (!session) return null;
  const items = await stListSessionItems(session.id);
  return { answered: items.filter((i) => stItemAnswered(i)).length, total: items.length, finished: !!session.finishedAt, seconds: session.seconds };
}

/** One problem opened by itself: a practice quiz of one, on his latest work. */
async function stOpenProblem(questionId) {
  const q = await db.get("SELECT id, stem, paper_id FROM st_questions WHERE id = ? AND format = 'sheet'", [Number(questionId) || 0]);
  if (!q) return null;
  const key = `problem:${q.id}`;
  // The one still open is carried on; a finished one is not reopened.
  const open = await stQuizOfKey(key);
  if (open && open.finishedAt) await db.run("UPDATE st_sessions SET work_key = '' WHERE work_key = ?", [key]);
  return stStartQuiz({ questionIds: [q.id], name: q.stem, paperId: Number(q.paper_id) || 0, key });
}

/**
 * PURE. The attempt a problem goes on with: { attempt, aside }. In a quiz only
 * the quiz's own (`own`), so it starts clean and two quizzes with one problem
 * never write over each other; what else is unfinished is put aside. A problem
 * opened by itself (`alone`) goes on with what is unfinished.
 */
function stWorkForQuiz(own, open, alone = false) {
  if (own) return { attempt: own, aside: open && open.id !== own.id ? open : null };
  return alone ? { attempt: open || null, aside: null } : { attempt: null, aside: open || null };
}

/** A quiz's own attempt at a problem, put aside since or not; null when it has none. */
async function stSheetWorkOfQuiz(questionId, sessionId) {
  const r = await db.get('SELECT * FROM st_sheet_work WHERE question_id = ? AND session_id = ? AND session_id > 0 AND imported = 0 ORDER BY updated_at DESC, id DESC LIMIT 1', [Number(questionId) || 0, Number(sessionId) || 0]);
  return r ? stSheetWorkOf(r) : null;
}

/** Change an attempt that exists, a rated one too: { work, seconds, worked, rating, sessionId }, only what is given. */
async function stKeepSheetAttempt(id, { work, seconds, worked = false, rating = '', sessionId = 0 } = {}) {
  const was = await db.get('SELECT worked_at, rating, completed FROM st_sheet_work WHERE id = ?', [Number(id) || 0]);
  if (!was) return false;
  const now = stNow();
  // One rated already is dated by its rating: looked at again, or its cells tidied, it stays where it stands among his ratings.
  const says = ST_SHEET_RATINGS.includes(rating) && (!was.completed || rating !== was.rating);
  const set = was.completed && !says ? {} : { updated_at: now, set_aside_at: 0 };
  if (work !== undefined) set.work = String(work);
  if (seconds !== undefined) set.seconds = Math.max(0, Math.round(Number(seconds) || 0));
  if (worked && !was.worked_at) set.worked_at = now;
  if (says) { set.rating = rating; set.completed = 1; }
  if (sessionId) set.session_id = Number(sessionId);
  const cols = Object.keys(set);
  if (!cols.length) return true;
  await db.run(`UPDATE st_sheet_work SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => set[c]), Number(id)]);
  if (set.rating || set.worked_at) _emitDataChanged();
  return true;
}

/** His rating on a problem of a session: the item, its row among the answers, and whoever follows the session. Rated again, the same rows change. */
async function stRateSheetItem(session, item, q, rating) {
  const now = stNow();
  const hard = rating === 'hard';
  const status = hard ? 'wrong' : 'right';
  await stAnswerItem(item.id, { status, chosen: rating, typed: '', verdict: null, retried: 0, formatUsed: 'sheet' }, now);
  const correct = rating === 'easy';
  const mark = hard ? AGAIN : correct ? EASY : HARD;
  const row = await db.get('SELECT id FROM st_answers WHERE session_id = ? AND question_id = ? ORDER BY at DESC, id DESC LIMIT 1', [session.id, q.id]);
  if (row) await stSetAnswerVerdict(row.id, { correct, rating: mark });
  else await stLogAnswer({ questionId: q.id, conceptId: 0, sessionId: session.id, formatUsed: 'sheet', correct, rating: mark, retried: 0 }, now);
  Object.assign(item, { status, chosen: rating, formatUsed: 'sheet', answeredAt: item.answeredAt || now });
  await stTouchQuiz(session.id);
  bus.emit('session', { sessionId: session.id, itemId: item.id, status });
  stWorkTouch();
}

/** A quiz taken over says nothing on its items of what was rated in it: read here from the work itself, and only shown (nothing is written until he changes something). */
async function stFollowSheetRatings(session, items, questions) {
  const wanted = items.filter((i) => !stItemRating(i) && (questions.get(i.questionId) || {}).format === 'sheet');
  if (!wanted.length) return;
  const rows = await db.all("SELECT question_id, rating, updated_at FROM st_sheet_work WHERE session_id = ? AND completed = 1 AND rating <> '' ORDER BY updated_at", [session.id]);
  const rated = new Map(rows.map((r) => [Number(r.question_id), r]));
  for (const i of wanted) {
    const r = rated.get(i.questionId);
    if (r) Object.assign(i, { status: r.rating === 'hard' ? 'wrong' : 'right', chosen: r.rating, formatUsed: 'sheet', answeredAt: i.answeredAt || Number(r.updated_at) || 0 });
  }
}

/** The clock's seconds on problems, each to its day and problem; the work log follows. `final`: the screen went, so the session's own row is made again without them. */
let _stSheetCrediting = Promise.resolve();
function stKeepSheetCredits(sessionId, credits, final, token) {
  const mine = (credits || []).filter((c) => c && c.bucket && c.seconds);
  if (!mine.length) return;
  _stSheetCrediting = _stSheetCrediting.then(async () => {
    for (const c of mine) { if (!stIsCurrent(token)) return; await stAddSheetSeconds(c.day, Number(c.bucket), sessionId, c.seconds); }
    stWorkTouch(token);
    if (final && sessionId) bus.emit('session', { sessionId });
  }).catch((err) => { if (stIsCurrent(token) && !stIsStopped(err)) console.warn('[Study] time on a problem not kept:', err); });
}

/** Problems worked in Study's own sessions, by day and paper, as the work log takes a source's report (32-work.js). Work taken over is its tool's to report. */
async function stSheetWorkReport() {
  const [time, rated] = await Promise.all([
    db.all("SELECT t.day, q.paper_id, p.subject_id, SUM(t.seconds) AS s FROM st_sheet_time t JOIN st_questions q ON q.id = t.question_id JOIN st_papers p ON p.id = q.paper_id WHERE t.src = '' GROUP BY t.day, q.paper_id"),
    db.all("SELECT w.question_id, w.updated_at, w.rating, q.paper_id, p.subject_id FROM st_sheet_work w JOIN st_questions q ON q.id = w.question_id JOIN st_papers p ON p.id = q.paper_id WHERE w.src = '' AND w.completed = 1 AND w.imported = 0 ORDER BY w.updated_at"),
  ]);
  const out = time.map((r) => ({ day: r.day, subjectId: Number(r.subject_id), unitRow: String(r.paper_id), minutes: (Number(r.s) || 0) / 60, items: 0, right: 0 }));
  // A problem rated twice in a day is one problem, at its last rating.
  const day = new Map();
  for (const r of rated) { const d = stLocalDay(Number(r.updated_at)); day.set(`${d}|${r.question_id}`, { ...r, day: d }); }
  for (const r of day.values()) out.push({ day: r.day, subjectId: Number(r.subject_id), unitRow: String(r.paper_id), minutes: 0, items: 1, right: r.rating === 'easy' ? 1 : 0 });
  return out;
}

/** A moment's local day, by the app's clock. */
function stLocalDay(ms) {
  const work = stWorkApi();
  if (work && typeof work.dayOf === 'function') return work.dayOf(ms);
  return stSubjectLocalDateTime(ms).slice(0, 10);
}

/** What is left of a time limit begun at `startedAt`, or the time so far when there is none: { words, over }. */
function stQuizClockWords({ startedAt = 0, minutes = 0, seconds = 0, now = 0 }) {
  const s = minutes > 0 ? Math.floor((startedAt + minutes * 60000 - now) / 1000) : Math.max(0, Math.floor(seconds));
  if (minutes > 0 && s <= 0) return { words: 'Time', over: true };
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return { words: h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`, over: false };
}

/** The quiz's clock in its bar: the time so far, or its limit counting down. Running out says Time and stops nothing. */
function stQuizClock(host, { startedAt, minutes, seconds }) {
  const node = stBlock(host, 'span', 'st-sess-tb__clock');
  node.setAttribute('role', 'timer');
  node.title = minutes ? `${minutes} minutes from the start of the quiz.` : 'Time on this quiz.';
  const paint = () => {
    const w = stQuizClockWords({ startedAt, minutes, seconds: seconds(), now: Date.now() });
    if (node.textContent !== w.words) node.textContent = w.words;
    node.classList.toggle('st-sess-tb__clock--over', w.over);
  };
  paint();
  const timer = minutes ? setInterval(paint, 1000) : 0;
  return { paint, dispose: () => clearInterval(timer) };
}

/** A sheet's filled cells as words, at most `max` of them: "B5: 1200 (=C4*2)". */
function stSheetCellsText(json, max = 400) {
  const book = stParseJson(json, null);
  const sheets = (book && book.sheets) || {};
  const names = (Array.isArray(book && book.sheetOrder) ? book.sheetOrder : Object.keys(sheets)).filter((id) => sheets[id]);
  const letters = (c) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const lines = [];
  let left = 0;
  for (const id of names) {
    const cells = sheets[id].cellData || {};
    if (names.length > 1) lines.push(`[${sheets[id].name || id}]`);
    for (const row of Object.keys(cells).map(Number).sort((a, b) => a - b)) {
      for (const col of Object.keys(cells[row] || {}).map(Number).sort((a, b) => a - b)) {
        const c = cells[row][col] || {};
        if (c.v === undefined && c.f === undefined) continue;
        if (lines.length >= max) { left += 1; continue; }
        lines.push(`${letters(col)}${row + 1}: ${c.v === undefined ? '' : c.v}${c.f ? ` (${c.f})` : ''}`.trim());
      }
    }
  }
  if (left) lines.push(`[${left} more filled cells]`);
  return lines.join('\n');
}

/** A problem and his work on it, staged in the chat: his cells and the solution attached, a brief in the box, nothing sent. */
async function stAskAboutProblem(q, sheet, work) {
  if (!(await stChatAvailable())) { await _api.window.showInformationMessage('The chat is not available.'); return false; }
  const mine = stSheetCellsText(work);
  const text = [
    `Problem: ${q.stem}`, sheet.question ? `\nQuestion:\n${sheet.question}` : '',
    `\nMy sheet as it stands:\n${mine || 'Nothing on it yet.'}`,
    `\nThe problem's own sheet, its worked solution included:\n${stSheetCellsText(sheet.solution || sheet.workbook || sheet.givens)}`,
    q.explanation ? `\nNotes on the solution:\n${q.explanation}` : '',
  ].filter(Boolean).join('\n');
  await _api.commands.executeCommand('chat.show');
  await _api.commands.executeCommand('chat.addSelectionContext', { kind: 'selection', id: `study:problem/${q.id}/${Date.now()}`, name: `${q.stem}: my work`, fullPath: `study:problem/${q.id}`, isImplicit: false, selectedText: text, surface: 'study' });
  await _api.commands.executeCommand('chat.stagePrompt', { text: `Look at my work on "${q.stem}" against the solution in the attached context. Give feedback, not a score: what I got right, each place I part from the solution (name the cell, what I did, why it matters), and whether my method is also valid. Be concrete.\n\n` });
  const paper = Number(q.paperId) ? await stRecPaper(q.paperId) : null;
  if (paper) await stWorkTieChat(paper.subjectId, paper.id).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the chat could not be tied to the paper:', err && err.message); });
  return true;
}

const _stOpenCards = new Set();
/** Keep what is on every sheet that is open now, and wait until it is written. */
const stFlushSheets = () => Promise.all([..._stOpenCards].map((c) => c.flush().catch(() => {})));

/**
 * One problem on screen, in `host`. `o`: { q, session, item, exam (no
 * solution and no rating yet), over (the quiz is over: its own work shows,
 * nothing is put aside), alone (opened by itself), onRate(rating), onNoSheet(none), onHide }. Returns
 * { id, element, mark, count(seconds), ask(), flush(), close(), dispose() }:
 * close keeps the work and takes the sheet down.
 */
function stSheetCard(host, { q, session, item, exam = false, over = false, alone = false, onRate, onNoSheet, onHide }) {
  const token = stActivation();
  const ui = _api.ui;
  const root = stBlock(host, 'section', 'st-problem');
  root.setAttribute('aria-label', q.stem);
  const head = stBlock(root, 'div', 'st-problem__head');
  const titles = stBlock(head, 'div', 'st-problem__titles');
  const heading = stBlock(titles, 'div', 'st-problem__title', q.stem);
  heading.setAttribute('role', 'heading');
  heading.setAttribute('aria-level', '2');
  const about = stBlock(titles, 'span', 'st-problem__about');
  const acts = stBlock(head, 'div', 'st-problem__acts');
  const timeEl = stBlock(acts, 'span', 'st-problem__time');
  const noteBox = stBlock(root, 'div', 'st-problem__note');
  noteBox.hidden = true;
  const asked = stBlock(root, 'div', 'st-problem__question');
  asked.hidden = true;
  const sheetEl = stBlock(root, 'div', 'st-problem__sheet');

  let sheet = null;       // what st_sheets holds of the problem
  let mounted = null;     // the sheet on screen
  let attemptId = 0;
  let seconds = 0;
  let shownSeconds = 0;
  let text = '';          // the workbook as it goes up next
  let worked = false;     // he changed a cell: from here on the sheet is his work
  let dirty = false;
  let aside = false;      // the worked solution is up in the sheet's place (a problem whose solution is a sheet of its own)
  let solution = false;
  let gone = false;
  let saving = Promise.resolve();
  let rate = null;
  let solutionBtn = null;
  const quiet = (what) => (err) => { if (stIsCurrent(token) && !stIsStopped(err)) console.warn(`[Study] ${what}:`, err); };
  const paintTime = () => { timeEl.textContent = stQuizClockWords({ seconds: shownSeconds }).words; };

  /** Write what is on the sheet (and the rating, given one), one write after another. */
  function save(rating = '') {
    if (mounted && !aside && worked && dirty) { const now = mounted.read(); if (now) text = now; }
    const patch = { ...(worked ? { work: text } : {}), seconds, worked, rating, sessionId: session.id };
    if (!rating && !(worked && dirty) && !attemptId) return saving;
    dirty = false;
    saving = saving.then(async () => {
      if (!stIsCurrent(token)) return;
      if (!attemptId || !(await stKeepSheetAttempt(attemptId, patch))) attemptId = await stSaveSheetWork(q.id, patch);
    }).catch(quiet('work on a problem not kept'));
    return saving;
  }
  const autosave = setInterval(() => { if (dirty && worked) void save(); }, ST_SHEET_SAVE_MS);
  // And as soon as he pauses: what he typed last is kept when the app is closed right after.
  let pause = 0;
  const soon = () => { clearTimeout(pause); pause = setTimeout(() => { if (!gone && dirty && worked) void save(); }, 400); };

  async function reset() {
    const ok = await _api.window.showConfirmModal({ message: 'Reset your work on this problem?', detail: 'Everything you typed on this sheet goes. Ratings and time stay. This cannot be undone.', confirmLabel: 'Reset', danger: true });
    if (!ok || gone || !mounted) return;
    await saving;
    worked = false; dirty = false; aside = false;
    if (attemptId && !(rate && rate.value)) { await stDiscardSheetWork(q.id); attemptId = 0; }
    text = sheet.workbook || sheet.givens;
    if (mounted) await mounted.load(text);
    dirty = false;
  }

  async function mount() {
    if (gone || mounted || !sheet) return;
    sheetEl.replaceChildren();
    const point = _api.sheets;
    const made = point && point.available ? await point.mount(sheetEl, {
      workbook: text || sheet.workbook || sheet.givens, original: sheet.workbook || sheet.givens, title: q.stem,
      solution: { column: sheet.solutionCol, row: sheet.solutionRow }, solutionShown: solution && !exam,
      onEdited: () => { if (aside) return; const first = !worked; worked = true; dirty = true; if (first) void save(); else soon(); },
      onChanged: () => { if (!aside && worked) { dirty = true; soon(); } },
      onSolutionShown: (on) => { solution = on; paintSolution(); },
      onReset: () => void reset(),
      onGone: (workbook) => { if (!aside && worked && workbook) { text = workbook; dirty = true; } mounted = null; void save(); },
    }) : null;
    if (gone) { if (made) made.dispose(); return; }
    mounted = made;
    if (onNoSheet) onNoSheet(!made);
    if (!made) {
      ui.createEmptyState(sheetEl, { icon: 'table', headline: 'This problem is worked on a sheet.', hint: 'No tool that shows sheets is on. Turn one on in Tools and Extensions, or skip the problem.' });
    }
  }
  const off = _api.sheets && typeof _api.sheets.onDidChange === 'function' ? _api.sheets.onDidChange(() => { if (!mounted || !_api.sheets.available) { mounted = null; void mount(); } }) : null;

  function takeDown() {
    if (!mounted) return;
    const m = mounted;
    void save();
    mounted = null;
    m.dispose();
  }

  // ── The title line ──
  const paintSolution = () => { if (solutionBtn) solutionBtn.setAttribute('aria-pressed', solution ? 'true' : 'false'); asked.classList.toggle('st-problem__question--solved', solution); paintQuestion(); };
  /** The words of a problem whose sheet does not carry them, and the notes on its solution once that shows. */
  function paintQuestion() {
    const words = sheet && !sheet.workbook ? sheet.question : '';
    const notes = solution && q.explanation ? q.explanation : '';
    asked.replaceChildren(...[words, notes].filter(Boolean).map((t) => stMd(t)));
    asked.hidden = !words && !notes;
  }
  async function toggleSolution() {
    if (!mounted || !sheet || exam) return;
    solution = !solution;
    paintSolution();
    if (!sheet.solution) { await mounted.showSolution(solution); return; }
    if (solution) { await save(); if (worked && mounted) text = mounted.read() || text; aside = true; await mounted.load(sheet.solution); }
    else { await mounted.load(text || sheet.workbook || sheet.givens); aside = false; }
  }
  async function rated(rating) {
    await save(rating);
    if (gone) return;
    await onRate(rating);
  }
  function drawActs() {
    if (!exam) {
      if (sheet.solution || sheet.solutionCol >= 0 || sheet.solutionRow >= 0) {
        solutionBtn = ui.createButton(acts, { id: 'study.problem.solution', label: 'Solution', icon: 'eye', kind: 'ghost', size: 'sm', title: 'The worked solution, shown or hidden. Your work stays.', command: 'study.showSolution', args: [session.id] });
        solutionBtn.setAttribute('aria-pressed', 'false');
      }
      rate = ui.createSegmented(acts, { id: 'study.problem.rating', ariaLabel: 'How it went', items: ST_SHEET_RATINGS.map((v) => ({ value: v, label: ST_SHEET_RATING_WORDS[v] })), value: stItemRating(item), onChange: (v) => void rated(v).catch(quiet('rating not kept')) });
      rate.element.classList.add('st-problem__rate');
    }
    const mark = stMarkToggle(acts, q, { sessionId: session.id, star: true, id: 'study.problem.star' });
    card.mark = mark;
    const note = ui.createIconButton(acts, { id: 'study.problem.note', icon: 'notebook-pen', title: 'Note', size: 'sm', command: 'study.problemNote', args: [session.id] });
    card.note = () => { noteBox.hidden = !noteBox.hidden; note.setAttribute('aria-expanded', String(!noteBox.hidden)); if (!noteBox.hidden) noteBox.querySelector('textarea').focus(); else note.focus(); };
    note.setAttribute('aria-expanded', 'false');
    note.classList.toggle('st-mark--on', !!sheet.note);
    drawNote(note);
    const items = () => [
      ...((mounted && mounted.actions ? mounted.actions() : []).map((a) => ({ label: a.label, icon: a.icon, onSelect: () => a.run() }))),
      ...(exam ? [] : [{ label: 'Ask in Chat', icon: 'messages-square', onSelect: () => void card.ask() }]),
      ...(onHide ? [{ label: 'Hide Problem…', icon: 'thumbs-down', onSelect: onHide }] : []),
    ];
    {
      const more = ui.createIconButton(acts, { id: 'study.problem.more', icon: 'ellipsis', title: 'More Actions', size: 'sm', command: 'study.problemActions', args: [session.id] });
      card.menu = () => { const r = more.getBoundingClientRect(); ui.showContextMenu({ x: r.left, y: r.bottom }, items()); };
      more.setAttribute('aria-haspopup', 'menu');
    }
  }
  function drawNote(btn) {
    const field = stTextArea(noteBox, 'st-problem__notetext', sheet.note, 'study.problem.noteText', 'Note on this problem');
    field.rows = 2;
    field.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); noteBox.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); } });
    field.addEventListener('change', () => { sheet.note = field.value.trim(); btn.classList.toggle('st-mark--on', !!sheet.note); void stSetQuestionNote(q.id, field.value).catch(quiet('note not kept')); });
  }

  const card = {
    id: q.id,
    element: root,
    mark: { toggle: async () => {} },
    note() {},
    menu() {},
    solution: () => void toggleSolution(),
    count(whole) { seconds = Math.max(0, seconds + whole); shownSeconds = Math.max(0, shownSeconds + whole); paintTime(); },
    async ask() { if (exam || !sheet) return false; await save(); return stAskAboutProblem(q, sheet, text || sheet.workbook || sheet.givens); },
    flush: () => save(),
    async close() { const last = mounted ? save() : saving; card.dispose(); await last; },
    dispose() {
      if (gone) return;
      takeDown();
      gone = true;
      clearInterval(autosave); clearTimeout(pause);
      _stOpenCards.delete(card);
      if (off && typeof off.dispose === 'function') off.dispose();
    },
  };

  const ready = (async () => {
    const [problem] = await stListProblems({ ids: [q.id], includeHidden: true });
    const held = await stProblemSheet(q.id);
    if (gone) return;
    if (!problem || !held) { stBlock(sheetEl, 'div', 'st-muted', 'This problem no longer has its sheet.'); if (onNoSheet) onNoSheet(true); return; }
    sheet = { ...held, question: problem.question, note: problem.note };
    about.textContent = [problem.groupLabel, problem.sourceLabel].filter(Boolean).join(' · ');
    shownSeconds = problem.seconds;
    paintTime();
    const own = await stSheetWorkOfQuiz(q.id, session.id);
    const at = over ? { attempt: own, aside: null } : stWorkForQuiz(own, await stOpenSheetWork(q.id), alone);
    if (at.aside) await stSetSheetWorkAside(at.aside.id);
    if (gone) return;
    const fits = (a) => !!a && !!a.work && a.updatedAt >= sheet.sheetAt; // work from before the sheet was replaced sits on the old layout
    // Work on the sheet as it was before the file changed is kept as it is; what he does now is a new attempt.
    if (at.attempt && at.attempt.work && !fits(at.attempt) && !over) { if (!at.attempt.completed) await stSetSheetWorkAside(at.attempt.id); at.attempt = null; }
    if (at.attempt) {
      attemptId = at.attempt.id;
      seconds = at.attempt.seconds;
      if (fits(at.attempt)) { text = at.attempt.work; worked = !!at.attempt.workedAt; }
    } else if (alone) {
      // Shown as he last left it; what he does now is a new attempt.
      const last = await stLatestSheetWork(q.id);
      if (gone) return;
      if (fits(last)) text = last.work;
    }
    drawActs();
    paintQuestion();
    await mount();
  })().catch((err) => { quiet('a problem could not be shown')(err); if (!gone) stBlock(sheetEl, 'div', 'st-muted', 'This problem could not be shown.'); });
  card.ready = ready;
  _stOpenCards.add(card);
  return card;
}
