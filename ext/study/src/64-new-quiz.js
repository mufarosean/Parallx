// ═══════════════════════════════════════════════════════════════════════════
// SECTION 64a: NEW QUIZ — a quiz of what a filter keeps, now or on a day
// ═══════════════════════════════════════════════════════════════════════════
//
// The one place a quiz is made: from Questions (what it shows, or what is
// ticked), a paper, a subject or a chart. Several quizzes are dealt so that
// together they cover the questions, one a study day. A practice exam is
// taken whole, in its own order, under exam conditions and its time.

/** The New Quiz dialog open: null when none. */
let _stQuizAsk = null;
const stQuizAskClose = () => { const ask = _stQuizAsk; _stQuizAsk = null; if (ask) ask.dialog.close(); };

/** A time limit's choices, in minutes. */
const ST_QUIZ_LIMITS = [0, 15, 30, 45, 60, 90, 120, 180, 240];
const stQuizLimitWords = (m) => (!m ? 'None' : m < 60 ? `${m} min` : `${stHomeNum(m / 60)} h`);
/** The minutes of a practice exam, as the plan counts a sitting. */
const stQuizExamMinutes = () => ST_LAY_MIN.exam;

/** The days a quiz can be put on: now, then each study day to the exam. */
function stQuizDays(plan, today) {
  const days = plan && plan.exam ? stRepeatDays(plan, today, 'exam') : [];
  return { days, choices: [{ value: '', label: 'Now' }, ...days.map((d) => ({ value: d, label: Math.abs(stPlanDaysBetween(today, d)) < 2 ? stHomeDayName(d, today) : stHomeDate(d, { weekday: true }) }))] };
}

/**
 * What New Quiz would make of a form: { quizzes: [ids], dates ('' for now),
 * problem }. `form`: { rows, count, quizzes, order, date, exam, seed, held }.
 */
function stQuizPlanOf(form, days, today) {
  const { rows, count, quizzes = 1, order = 'mixed', date = '', exam = '', seed = '', held } = form;
  if (!rows.length) return { problem: 'No question matches.' };
  if (!(count >= 1)) return { problem: 'Give how many questions.' };
  if (quizzes <= 1) return { quizzes: [exam ? rows.slice(0, count).map((r) => r.id) : stBankPick(rows, { count, order, seed, held })], dates: [date] };
  const from = days.filter((d) => d >= (date || today)).slice(0, quizzes);
  if (from.length < quizzes) return { problem: from.length ? `Only ${from.length} study ${from.length === 1 ? 'day is' : 'days are'} left before the exam.` : 'No study day is left before the exam.' };
  return { quizzes: stBankDeal(rows, quizzes, count, seed), dates: from };
}

/** Make what the form asks: tasks on their days, and the one of now opened. */
async function stQuizMake(ask) {
  const f = ask.form();
  const made = stQuizPlanOf(f, ask.days, ask.today);
  if (made.problem) { ask.why.textContent = made.problem; return false; }
  if (ask.busy) return false;
  ask.busy = true;
  try {
    const rowOf = new Map(f.rows.map((r) => [r.id, r]));
    const several = made.quizzes.length > 1;
    let first = 0;
    for (let i = 0; i < made.quizzes.length; i++) {
      const rows = made.quizzes[i].map((id) => rowOf.get(id));
      const on = new Set(rows.map((r) => r.paperId));
      const paperId = on.size === 1 ? rows[0].paperId : 0;
      const name = `${f.exam || stQuizName({ paperName: ask.names.get(paperId) || '', rows })}${several ? `, ${i + 1} of ${made.quizzes.length}` : ''}`;
      const quiz = { subjectId: ask.subjectId, name, exam: f.conditions === 'exam', minutes: f.minutes, paperId };
      if (!made.dates[i]) await stStartQuiz({ ...quiz, questionIds: made.quizzes[i] });
      else { const id = await stQuizOnDay({ ...quiz, planId: ask.planId, date: made.dates[i], rows }); first = first || id; }
    }
    stQuizAskClose();
    // Several from now on: the first is today's, and it opens.
    if (several && !f.date && made.dates[0] === ask.today) await stStartQuiz({ key: `task:${first}` });
    else if (made.dates[0]) stSay(several ? `${made.quizzes.length} quizzes on your study days, from ${stHomeDate(made.dates[0], { weekday: true })}.` : `The quiz is on ${stHomeDate(made.dates[0], { weekday: true })}.`);
    return true;
  } catch (err) {
    ask.busy = false;
    ask.why.textContent = stErrText(err);
    return false;
  }
}

/**
 * New Quiz…: { subjectId, filter (as stBankFilter takes it), ids (only these,
 * in this order) }. 'confirm' is its own button.
 */
async function stNewQuizAsk(arg) {
  if (arg === 'confirm') return _stQuizAsk ? stQuizMake(_stQuizAsk) : false;
  const a = arg && typeof arg === 'object' ? arg : { subjectId: arg };
  const subject = await stPickSubject(a.subjectId || null, 'A quiz of which subject?');
  if (!subject) return false;
  const today = stPlanToday();
  const [all, papers, plan, held] = await Promise.all([stBankRows(subject.id), stRecPapers(subject.id), stRecPlanOfSubject(subject.id, today), stHeldByQuizzes()]);
  const filter = { ...(a.filter || {}) };
  const only = Array.isArray(a.ids) ? new Map(all.map((r) => [r.id, r])) : null;
  const kept = only ? a.ids.map((id) => only.get(Number(id))).filter(Boolean) : stBankFilter(all, filter, stNow());
  const exam = !only && filter.exam ? String(filter.exam) : '';
  let rows = exam ? stBankExamOrder(kept) : kept;
  if (!rows.length) { await _api.window.showInformationMessage(all.length ? 'No question matches.' : 'No questions yet. Import Workbook… on Questions brings them in.'); return false; }
  stQuizAskClose();
  const ui = _api.ui;
  const names = new Map(papers.map((x) => [x.id, x.name]));
  const { days, choices } = stQuizDays(plan, today);
  const ask = { subjectId: subject.id, planId: plan ? plan.id : 0, today, days, names, dialog: null, why: null, busy: false, form: null };
  const owned = []; let hisCount = false;
  ask.dialog = ui.showDialog({
    id: 'study.newQuiz', title: 'New Quiz', form: true, primary: { label: 'Start', icon: 'play', command: 'study.newQuiz', args: ['confirm'] },
    onClose: () => { if (_stQuizAsk === ask) _stQuizAsk = null; for (const d of owned) d.dispose(); },
  });
  _stQuizAsk = ask;
  // Enter with the dialog in hand and on none of its controls starts, as its main button does.
  (ask.dialog.element.parentElement || ask.dialog.element).addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && !(e.target.closest && e.target.closest('button, input, textarea, select, a, [role="radio"], [role="combobox"], [role="option"], [role="listbox"]'))) { e.preventDefault(); void _api.commands.executeCommand('study.newQuiz', 'confirm'); } });
  const form = ui.createBlock(ask.dialog.body, 'div', { className: 'st-quiz' });
  const row = (label) => {
    const box = ui.createBlock(form, 'div', { className: 'st-quiz__row' });
    ui.createBlock(box, 'span', { className: 'st-quiz__label', text: label, attrs: { 'aria-hidden': 'true' } });
    return { box, cell: ui.createBlock(box, 'div', { className: 'st-quiz__cell' }) };
  };
  const own = (x) => { owned.push(x); return x; };
  const source = filter.source ? (all.find((r) => r.source === filter.source) || {}).sourceLabel : '';
  const wordsOf = () => `${rows.length} ${only ? 'ticked' : stBankFilterWords(filter, { paperName: names.get(Number(filter.paperId)) || '', sourceLabel: source }) || (rows.length === 1 ? 'question' : 'questions')}`;
  // What it is made of: the paper and the kind are chosen here; what else the list was narrowed by stands beside them.
  if (!only && !exam) {
    const pick = (label, id, items, selected, set) => own(ui.createDropdown(row(label).cell, { id: `study.newQuiz.${id}`, ariaLabel: label, items, selected: items.some((x) => x.value === selected) ? selected : items[0].value, onChange: (v) => { set(v); again(); } }));
    pick('Paper', 'paper', [{ value: '0', label: 'All papers' }, ...papers.map((x) => ({ value: String(x.id), label: x.name }))], String(Number(filter.paperId) || 0), (v) => { filter.paperId = Number(v) || 0; delete filter.paperIds; });
    pick('Of', 'kind', [{ value: '', label: 'Problems and questions' }, { value: 'problem', label: 'Problems' }, { value: 'question', label: 'Questions' }], filter.kind || '', (v) => { filter.kind = v; });
  }
  const from = row('From');
  const fromWords = ui.createBlock(from.cell, 'span', { text: wordsOf(), attrs: { role: 'status' } });
  function again() {
    rows = stBankFilter(all, filter, stNow());
    fromWords.textContent = rows.length ? wordsOf() : 'None of these yet.';
    count.input.max = String(Math.max(1, rows.length));
    if (!hisCount) count.value = Math.min(10, Math.max(1, rows.length));
    ask.why.textContent = '';
  }
  const start = exam || only ? rows.length : Math.min(10, rows.length);
  const count = own(ui.createNumberField(row('How many').cell, { id: 'study.newQuiz.count', label: 'How many questions', value: start, min: 1, max: rows.length, step: 1, onSubmit: () => void stQuizMake(ask) }));
  const series = days.length > 1 && !exam && rows.length > 1 ? own(ui.createNumberField(row('Quizzes').cell, { id: 'study.newQuiz.quizzes', label: 'How many quizzes, one a study day', value: 1, min: 1, max: Math.min(60, days.length), step: 1, onChange: () => onSeries(), onSubmit: () => void stQuizMake(ask) })) : null;
  const orderRow = row('Order');
  const order = own(ui.createDropdown(orderRow.cell, { id: 'study.newQuiz.order', ariaLabel: 'Order', items: ST_BANK_ORDERS, selected: exam ? 'listed' : 'mixed' }));
  const conditions = own(ui.createSegmented(row('Conditions').cell, { id: 'study.newQuiz.conditions', ariaLabel: 'Conditions', items: [{ value: 'practice', label: 'Practice' }, { value: 'exam', label: 'Exam' }], value: exam ? 'exam' : 'practice' }));
  const limit = own(ui.createDropdown(row('Time limit').cell, { id: 'study.newQuiz.limit', ariaLabel: 'Time limit', items: ST_QUIZ_LIMITS.map((m) => ({ value: String(m), label: stQuizLimitWords(m) })), selected: String(exam ? stQuizExamMinutes() : 0) }));
  const whenRow = row('When');
  const when = own(ui.createDropdown(whenRow.cell, { id: 'study.newQuiz.when', ariaLabel: 'When', items: choices, selected: '' }));
  whenRow.box.hidden = choices.length < 2;
  ask.why = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  // What is typed counts, taken by the field or not.
  const typed = (field) => { const t = field.input.value.trim(); return t === '' ? 0 : Math.floor(Number(t)) || 0; };
  const quizzes = () => (series ? Math.max(1, typed(series)) : 1);
  // Several quizzes: as many questions in each as covers them all, until he says another number.
  count.input.addEventListener('input', () => { hisCount = true; });
  const onSeries = () => { orderRow.box.hidden = quizzes() > 1; if (!hisCount) count.value = quizzes() > 1 ? Math.ceil(rows.length / quizzes()) : start; };
  if (series) series.input.addEventListener('input', onSeries);
  const seed = String(stNow());
  ask.form = () => ({ rows, exam, seed, held, count: Math.min(typed(count), rows.length), quizzes: quizzes(), order: order.value, conditions: conditions.value, minutes: Number(limit.value) || 0, date: when.value });
  const go = ask.dialog.element.querySelector('[data-px-id="study.newQuiz.confirm"] .px-btn__label');
  owned.push(when.onDidChange((v) => { if (go) go.textContent = v ? 'Add' : 'Start'; }));
  form.addEventListener('input', () => { ask.why.textContent = ''; });
  count.input.focus();
  count.input.select();
  return true;
}
