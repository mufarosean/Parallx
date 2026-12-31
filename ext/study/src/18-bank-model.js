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
  return !!days && row.at > 0 && now - row.at >= days * ST_BANK_DAY_MS;
}

/** The rows a filter keeps: { search, paperId, kind, result, tag, starred, source, exam }. A practice exam's questions stay out unless its exam is asked for: they are kept unseen. */
function stBankFilter(rows, f = {}, now = 0) {
  const words = stSubjectFold(f.search || '').split(/\s+/).filter(Boolean);
  const papers = Array.isArray(f.paperIds) && f.paperIds.length ? new Set(f.paperIds.map(Number)) : Number(f.paperId) ? new Set([Number(f.paperId)]) : null;
  return (rows || []).filter((r) => (f.exam ? r.exam === f.exam : !r.exam)
    && (!papers || papers.has(r.paperId))
    && (!f.kind || r.kind === f.kind)
    && (!f.result || (f.result === 'due' ? stBankDue(r, now) : r.state === f.result))
    && (!f.starred || r.starred)
    && (!f.tag || r.tags.includes(f.tag))
    && (!f.source || r.source === f.source)
    && (!words.length || words.every((w) => stSubjectFold(`${r.title} ${r.tags.join(' ')} ${r.recipe || ''}`).includes(w))));
}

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
  if (order === 'weak') {
    const rank = { poor: 0, middling: 1, rest: 2, good: 3 };
    return list.sort((a, b) => later(a) - later(b) || rank[a.state] - rank[b.state] || a.at - b.at || a.id - b.id).slice(0, n).map((r) => r.id);
  }
  const queues = new Map();
  for (const r of list) { const k = `${r.paperId}:${r.kind}`; if (!queues.has(k)) queues.set(k, []); queues.get(k).push(r); }
  const seen = (r) => (r.state === 'rest' && !r.started ? 0 : 1);
  const lines = [...queues.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([, q]) => q.sort((a, b) => later(a) - later(b) || seen(a) - seen(b) || stBankHash(`${seed}:${a.id}`) - stBankHash(`${seed}:${b.id}`)));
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
