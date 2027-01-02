// ═══════════════════════════════════════════════════════════════════════════
// SECTION 18e: THE BANK — every question of a subject as one list (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// A problem (worked on a sheet) and a conceptual question (answered in words)
// are one thing here: a question, with a paper, a last result, a star and
// tags. What the Questions place narrows to is what a quiz is made of, and
// what a plan's task or a campaign draws from. Nothing here reads a table or
// the clock: `now` is handed in.
//
// A row (stBankRows, 24-bank.js): { id, title, kind: 'problem' | 'question',
// paperId, state: 'rest' | 'poor' | 'middling' | 'good', at (ms of the last
// result, 0 none), started, starred, tags, source, sourceLabel, recipe, exam
// (the practice exam it is of, '' none), points, order }.

/** A result as he reads it, by kind: a problem is rated, a question marked. */
const ST_BANK_WORDS = {
  problem: { good: 'Easy', middling: 'Medium', poor: 'Hard', rest: 'Not yet' },
  question: { good: 'Right', middling: 'Partly', poor: 'Wrong', rest: 'Not yet' },
};
const stBankWord = (row) => (ST_BANK_WORDS[row.kind] || ST_BANK_WORDS.question)[row.state] || 'Not yet';

/** The filter's results, in words that hold for both kinds. */
const ST_BANK_RESULTS = [
  { value: '', label: 'Any result' }, { value: 'rest', label: 'Not yet' }, { value: 'poor', label: 'Hard or wrong' },
  { value: 'middling', label: 'Medium or partly' }, { value: 'good', label: 'Easy or right' }, { value: 'due', label: 'Due again' },
];
const ST_BANK_KINDS = [{ value: '', label: 'All kinds' }, { value: 'problem', label: 'Problems' }, { value: 'question', label: 'Conceptual' }];

/** Days after which a result asks for another go: Hard or wrong 3, Medium or partly 7. An easy one does not come back by itself. */
const ST_BANK_DUE_DAYS = { poor: 3, middling: 7 };
const ST_BANK_DAY_MS = 86400000;
function stBankDue(row, now) {
  const days = ST_BANK_DUE_DAYS[row.state];
  // One with no day on record (a result he brought with him) was long enough ago.
  return !!days && (row.at > 0 ? now - row.at >= days * ST_BANK_DAY_MS : row.started);
}

/** The rows a filter keeps: { search, paperId ('none': of no paper), kind, result, tag, starred, source, exam }. A practice exam's questions stay out unless its exam is asked for: they are kept unseen. */
function stBankFilter(rows, f = {}, now = 0) {
  const words = stSubjectFold(f.search || '').split(/\s+/).filter(Boolean);
  const papers = Array.isArray(f.paperIds) && f.paperIds.length ? new Set(f.paperIds.map(Number)) : f.paperId === 'none' ? new Set([0]) : Number(f.paperId) ? new Set([Number(f.paperId)]) : null;
  return (rows || []).filter((r) => (f.exam ? r.exam === f.exam : !r.exam)
    && (!papers || papers.has(r.paperId))
    && (!f.kind || r.kind === f.kind)
    && (!f.result || (f.result === 'due' ? stBankDue(r, now) : r.state === f.result))
    && (!f.starred || r.starred)
    && (!f.tag || r.tags.includes(f.tag))
    && (!f.source || r.source === f.source)
    && (!f.book || stBankBookIs(r.book, f.book))
    && (!words.length || words.every((w) => stSubjectFold(`${r.title} ${r.tags.join(' ')} ${r.recipe || ''}`).includes(w))));
}

/** Is a problem of the workbook named: the whole name of its file, or a word of it ("cookbook" in a plan's file). */
const stBankBookIs = (book, name) => { const fold = (x) => stSubjectFold(String(x || '').replace(/\.[a-z]+$/i, '')); return !!book && (fold(book) === fold(name) || fold(book).split(/[^a-z0-9]+/).includes(fold(name))); };

/** A small steady number from words, so an order is the same each time it is asked for. */
function stBankHash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h;
}

/** The orders a quiz can take. */
const ST_BANK_ORDERS = [{ value: 'mixed', label: 'Mixed' }, { value: 'weak', label: 'Weakest first' }, { value: 'listed', label: 'As listed' }];

/**
 * The ids a quiz takes from these rows: `count` at most (all when 0).
 * 'mixed' goes round the papers and, inside one, between problems and
 * questions, what was never tried first, in an order `seed` fixes; 'weak'
 * the hard and wrong ones first, the longest waiting before; 'listed' as they
 * stand. `held`: ids another open quiz already has, taken last.
 */
function stBankPick(rows, { count = 0, order = 'mixed', seed = '', held = new Set() } = {}) {
  const list = [...(rows || [])];
  const n = count > 0 ? Math.min(Math.floor(count), list.length) : list.length;
  const later = (r) => (held.has(r.id) ? 1 : 0);
  if (order === 'listed') return list.slice(0, n).map((r) => r.id);
  // The next ones he has not tried, in the order they stand; then the longest ago.
  if (order === 'next') { const rank = (r) => (r.state === 'rest' ? 0 : 1); return list.map((r, i) => ({ r, i })).sort((a, b) => later(a.r) - later(b.r) || rank(a.r) - rank(b.r) || (rank(a.r) ? a.r.at - b.r.at : 0) || a.i - b.i).slice(0, n).map((x) => x.r.id); }
  if (order === 'weak') {
    const rank = { poor: 0, middling: 1, rest: 2, good: 3 };
    return list.sort((a, b) => later(a) - later(b) || rank[a.state] - rank[b.state] || a.at - b.at || a.id - b.id).slice(0, n).map((r) => r.id);
  }
  const queues = new Map();
  for (const r of list) { const k = `${r.paperId}:${r.kind}`; if (!queues.has(k)) queues.set(k, []); queues.get(k).push(r); }
  const seen = (r) => (r.state === 'rest' && !r.started ? 0 : 1);
  const lines = [...queues.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([, q]) => q.sort((a, b) => later(a) - later(b) || seen(a) - seen(b) || a.at - b.at || stBankHash(`${seed}:${a.id}`) - stBankHash(`${seed}:${b.id}`)));
  const out = [];
  while (out.length < n) for (const q of lines) { const next = out.length < n ? q.shift() : null; if (next) out.push(next); }
  // What another quiz holds goes to the end, whatever its paper.
  return out.sort((a, b) => later(a) - later(b)).map((r) => r.id);
}

/** Counts of rows as [good, middling, poor, rest], and of each paper: Map(paperId -> counts). */
function stBankCounts(rows) {
  const at = { good: 0, middling: 1, poor: 2, rest: 3 };
  const all = [0, 0, 0, 0];
  const papers = new Map();
  for (const r of rows || []) {
    if (!papers.has(r.paperId)) papers.set(r.paperId, [0, 0, 0, 0]);
    all[at[r.state]] += 1; papers.get(r.paperId)[at[r.state]] += 1;
  }
  return { all, papers };
}

/** What a quiz is called when he gives it no name: its paper or "Mixed", and what it holds. */
function stQuizName({ paperName = '', rows = [] } = {}) {
  const kinds = new Set(rows.map((r) => r.kind));
  const what = kinds.size > 1 ? 'mixed' : kinds.has('problem') ? 'problems' : 'questions';
  return paperName ? `${paperName}, ${what}` : what === 'mixed' ? 'Mixed quiz' : what === 'problems' ? 'Mixed problems' : 'Mixed questions';
}

/** Steady order of a paper's rows for a seed. */
const stBankShuffle = (rows, seed) => [...rows].sort((a, b) => stBankHash(`${seed}:${a.id}`) - stBankHash(`${seed}:${b.id}`) || a.id - b.id);

/**
 * Deal rows over `quizzes` quizzes of `size` each, so that together they hold
 * every row once before any comes again, and each holds the papers in the
 * share they have of the whole. Lists of ids; one quiz never holds a row twice.
 */
function stBankDeal(rows, quizzes, size, seed = '') {
  const list = rows || [];
  const each = Math.max(1, Math.min(Math.floor(size) || 1, list.length || 1));
  const papers = new Map();
  for (const r of list) { if (!papers.has(r.paperId)) papers.set(r.paperId, []); papers.get(r.paperId).push(r); }
  // One pass over the whole: the k-th of a paper's n rows stands (k + a half) / n along it.
  const pass = (n) => [...papers.values()].flatMap((of) => stBankShuffle(of, `${seed}:${n}`).map((r, k) => ({ id: r.id, at: (k + 0.5) / of.length, tie: stBankHash(`${seed}:${n}:${r.paperId}`) })))
    .sort((a, b) => a.at - b.at || a.tie - b.tie).map((x) => x.id);
  let queue = [];
  let passes = 0;
  const out = [];
  for (let q = 0; list.length && q < quizzes; q++) {
    if (queue.length < each) queue = [...queue, ...pass(passes++)];
    const mine = [];
    const left = [];
    for (const id of queue) (mine.length < each && !mine.includes(id) ? mine : left).push(id);
    queue = left;
    out.push(mine);
  }
  return out;
}

/** A practice exam's rows in the exam's own order: by the question number in the title, else as they stand in the file. */
function stBankExamOrder(rows) {
  const number = (r) => { const m = /Q\s*#?\s*(\d+)/i.exec(r.title); return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER; };
  return [...(rows || [])].sort((a, b) => number(a) - number(b) || a.id - b.id);
}

/** The Kind filter's choices: all, conceptual, problems, and each place problems came from when there are several. */
function stBankKindChoices(rows) {
  const from = new Map();
  for (const r of rows || []) if (r.kind === 'problem' && !r.exam && r.source) from.set(r.source, r.sourceLabel || r.source);
  return [...ST_BANK_KINDS, ...(from.size > 1 ? [...from].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value: `source:${value}`, label: `Problems: ${label}` })) : [])];
}

/** What a filter keeps, in words after its count: "on Mack (1994), hard or wrong". '' when it keeps everything. */
function stBankFilterWords(f = {}, { paperName = '', sourceLabel = '' } = {}) {
  const result = f.result ? (ST_BANK_RESULTS.find((r) => r.value === f.result) || { label: '' }).label.toLowerCase() : '';
  return [
    f.exam ? `of ${f.exam}` : f.paperId === 'none' ? 'on no paper' : paperName ? `on ${paperName}` : '',
    f.source ? `from ${sourceLabel || f.source}` : f.kind === 'problem' ? 'problems' : f.kind === 'question' ? 'conceptual' : '',
    result, f.starred ? 'starred' : '', f.tag ? `tagged ${f.tag}` : '', f.search ? `with "${f.search}"` : '',
  ].filter(Boolean).join(', ');
}
