// ═══════════════════════════════════════════════════════════════════════════
// SECTION 19b: A TASK'S WORDS, AND THE QUIZ IT IS (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// How a count and its minutes are said, and what a task's quiz holds, taken
// from the bank as it is when he starts it. Which tasks a day has is the
// phases' own matter (19-phase-model.js).

/** The minutes one of each takes to begin with. */
const ST_LAY_MIN = { page: 8, question: 3, problem: 15, again: 10, exam: 240 };

const stLayN = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Minutes as a plan says them: to the five, never none. */
const stLayMinutes = (m) => Math.max(5, Math.round(m / 5) * 5);

/** What a mixed task holds, in words: "4 problems and 6 questions". */
function stLayMixWords(problems, questions) {
  return [problems ? stLayN(problems, 'problem') : '', questions ? stLayN(questions, 'question') : ''].filter(Boolean).join(' and ');
}

/** So many of these ids, in their order, as the minutes hold: a problem seen again and a question each take their own time. One at least. */
function stBankFill(ids, rows, minutes) {
  const kind = new Map(rows.map((r) => [r.id, r.kind])); const out = []; let left = minutes;
  for (const id of ids) {
    const takes = kind.get(id) === 'question' ? ST_LAY_MIN.question : ST_LAY_MIN.again;
    if (out.length && takes > left + 4) continue;
    out.push(id); left -= takes;
    if (left < ST_LAY_MIN.question) break;
  }
  return out;
}

/** The parts of the bank a phase can draw from beside a workbook or a tag of his: value and words. */
const ST_BANK_FROM = [
  { value: '', label: 'Everything' }, { value: 'starred', label: 'Starred' }, { value: 'result:rest', label: 'Never tried' },
  { value: 'result:poor', label: 'Hard or wrong' }, { value: 'result:due', label: 'Due again' },
];

// ── A task's quiz ───────────────────────────────────────────────────────────

/** The kinds of task whose work is a quiz in Study itself. */
const ST_QUIZ_TASKS = ['questions', 'problems', 'mixed', 'hard', 'new', 'starred', 'due', 'quiz', 'exam', 'campaign'];
const stIsQuizTask = (kind) => ST_QUIZ_TASKS.includes(String(kind));

/**
 * What a task's quiz holds, from the bank as it is now: { ids, exam (its
 * conditions), minutes (its limit) }; no ids when nothing matches. `phase` is
 * the task's own (a campaign's pick), `held` what other open quizzes have.
 */
function stTaskQuizOf(task, { rows = [], phase = null, held = new Set(), now = 0 } = {}) {
  const seed = `task:${task.id}`;
  const pick = (list, count, order = 'mixed') => stBankPick(list, { count, order, seed, held });
  // A task of a phase draws from what its phase does, from the part its line names.
  const own = phase && phase.rule; const narrow = own && ['questions', 'problems', 'mixed', 'hard', 'due', 'quiz'].includes(task.kind) ? { ...(task.kind === 'quiz' ? stPhaseFilter((own.do.find((d) => d.what === 'quizzes') || {}).from) : task.kind === 'hard' || task.kind === 'due' ? {} : stPhaseFilter(task.tag)), ...(own.papers ? { paperIds: own.papers } : {}) } : null;
  const of = (f) => stBankFilter(rows, { ...f, ...(narrow || {}), ...(Number(task.paperId) ? { paperId: Number(task.paperId) } : {}), ...(task.tag && !narrow ? { tag: task.tag } : {}) }, now);
  const n = Math.max(0, Math.floor(Number(task.count) || 0));
  switch (task.kind) {
    // His hard ones, and when there are fewer, the weakest of the rest after them.
    case 'questions': if (narrow && task.tag === 'result:poor') return { ids: pick(stBankFilter(rows, { kind: 'question', ...(own.papers ? { paperIds: own.papers } : {}) }, now), n || 10, 'weak') }; return { ids: pick(of({ kind: 'question' }), n || 10, task.paperId ? 'next' : 'mixed') };
    case 'problems': return { ids: pick(of({ kind: 'problem' }), n || (Number(task.to) >= Number(task.from) && Number(task.from) ? task.to - task.from + 1 : 0), task.paperId ? 'next' : 'mixed') };
    case 'mixed': {
      // "4 problems and 6 questions": so many of each, dealt together.
      if (!Number(task.from) && !Number(task.to)) return { ids: pick(of({ kind: 'problem' }), n) };
      const a = pick(of({ kind: 'problem' }), Number(task.from) || 0); const b = pick(of({ kind: 'question' }), Number(task.to) || 0);
      const ids = [...(Number(task.from) ? a : []), ...(Number(task.to) ? b : [])];
      return { ids: ids.sort((x, y) => stBankHash(`${seed}:${x}`) - stBankHash(`${seed}:${y}`)) };
    }
    // The hard ones; when there are fewer than the day has time for, the weakest of the rest after them.
    case 'hard': return { ids: pick(of({ kind: 'problem' }), n, 'weak') };
    case 'new': return { ids: pick(of({ kind: 'problem', result: 'rest' }), n) };
    case 'starred': return { ids: pick(of({ starred: true }), n) };
    case 'due': { const due = of({ result: 'due' }); return { ids: n ? pick(due, n, 'weak') : stBankFill(pick(due, 0, 'weak'), rows, Number(task.minutesPlanned) || 60) }; }
    case 'campaign': return phase && phase.pick ? { ids: pick(stBankFilter(rows, { ...(phase.pick.kind ? { kind: phase.pick.kind } : {}), ...stPhaseFilter(phase.pick.from), ...(Number(phase.pick.paperId) ? { paperId: Number(phase.pick.paperId) } : {}) }, now), n) } : { ids: [] };
    case 'quiz': {
      // One of a series over every problem: the k-th hand of one deal, the same however often it is asked.
      const k = Number(task.from) || 0; const total = Number(task.to) || 0;
      if (!k || !total) return { ids: pick(of({ kind: 'problem' }), n || ST_PHASE_QUIZ) };
      const all = stBankPick(of({ kind: 'problem' }), { order: 'mixed', seed: `series:${task.planId}:${total}` }).sort((a, b) => stBankHash(`${task.planId}:${a}`) - stBankHash(`${task.planId}:${b}`));
      const hand = all.filter((_, i) => i % total === (k - 1) % total);
      // With a count, no more than it: a campaign goes through the rest.
      return { ids: Number(task.count) > 0 ? hand.slice(0, Number(task.count)) : hand, exam: true };
    }
    case 'exam': {
      const name = stSubjectFold(String(task.title || '').replace(/^Practice exam:\s*/i, ''));
      const exams = [...new Set(rows.map((r) => r.exam).filter(Boolean))];
      const exam = exams.find((x) => stSubjectFold(x) === name) || '';
      const num = (r) => { const m = /q\s*#?\s*(\d+)/i.exec(r.title); return m ? Number(m[1]) : 1e9; };
      return { ids: exam ? stBankFilter(rows, { exam }).sort((a, b) => num(a) - num(b) || a.id - b.id).map((r) => r.id) : [], exam: true, minutes: Math.round(Number(task.minutesPlanned) || 0) };
    }
    default: return { ids: [] };
  }
}
