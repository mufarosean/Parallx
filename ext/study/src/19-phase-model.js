// ═══════════════════════════════════════════════════════════════════════════
// SECTION 19: HIS PHASES, LAID ON HIS DAYS (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// A plan is the phases he sets: each has a name, its days, what is worked on
// in it, and how. Study names none and adds none. What a phase asks for is
// worked out from what the subject holds now (its guides' pages, its
// problems, its questions), less what he has done of it, and laid over the
// phase's days by their hours. So a Replan, a later exam, a workbook added in
// March: each is the same sum done again, and the same facts give the same
// plan whatever it went through since.
//
// A phase's rule: { do: [{ what, from, minutes }], how: 'paper' | 'mixed',
// papers: [ids] (none: all), perDay, tail (of the phase that runs up to the
// exam: how many days before it it ends, whatever day the exam is) }. `what` is a line of ST_PHASE_WORK;
// `from` narrows the problems or questions to a part of the bank.
//
// The order on a day's hours: what is his; a practice exam, which has its
// day; the coverage quizzes, sat whole; then the rest, each day its part by
// its hours. A phase asked for more than its days hold goes up to a quarter
// faster, every page kept and practice giving way; what is past that goes to
// catch-up days and to days with time over, then has no day (Did Not Fit).
// Catch-up days are left empty until something needs them.

/** What a phase can hold, in the order a day takes it: the words of its choice, and what one of each takes to begin with (`each`: of what). */
const ST_PHASE_WORK = [
  { what: 'read', label: 'Read the guides', each: 'page', minutes: 8 },
  { what: 'notes', label: 'Read and take notes', each: 'page', minutes: 12 },
  { what: 'source', label: 'Read the source papers', each: 'paper', minutes: 60 },
  { what: 'questions', label: 'Conceptual questions', each: 'question', minutes: 3 },
  { what: 'problems', label: 'Problems', each: 'problem', minutes: 15 },
  { what: 'cards', label: 'Flashcards', each: 'paper', minutes: 20 },
  { what: 'quizzes', label: 'Coverage quizzes', each: 'problem', minutes: 10 },
  { what: 'exams', label: 'Practice exams', each: 'exam', minutes: 240 },
  { what: 'due', label: 'What is due again', each: 'problem', minutes: 10 },
];
const ST_PHASE_WHAT = new Map(ST_PHASE_WORK.map((w) => [w.what, w]));
const ST_PHASE_HOW = [{ value: 'paper', label: 'Paper by paper' }, { value: 'mixed', label: 'Mixed' }];
/** How much faster than the guess a phase's days may go before some of it has no room. */
const ST_PHASE_PACE = 1.25;
/** Of its practice, the least a phase keeps beside its reading when there is not time for all. */
const ST_PHASE_KEEP = 1 / 3;
/** A pool that is never used up (what is due, what he got wrong): it has the time left over on the phase's days. */
const stPhaseRefills = (d) => d.what === 'due' || /^result:(?:due|poor)$/.test(String(d.from || ''));
const stPhaseReads = (what) => what === 'read' || what === 'notes' || what === 'source';

/** A rule as it is kept: only what is known, each once; null when it holds nothing. */
function stPhaseRuleOf(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set(); const list = [];
  for (const d of Array.isArray(r.do) ? r.do : []) {
    const what = String((d && d.what) || ''); const from = ['questions', 'problems', 'quizzes'].includes(what) ? String(d.from || '') : '';
    if (!ST_PHASE_WHAT.has(what) || seen.has(`${what}|${from}`)) continue;
    seen.add(`${what}|${from}`);
    const minutes = Number(d.minutes);
    list.push({ what, ...(from ? { from } : {}), ...(minutes > 0 && minutes <= 600 ? { minutes: Math.round(minutes * 10) / 10 } : {}) });
  }
  if (!list.length) return null;
  const at = (d) => ST_PHASE_WORK.findIndex((w) => w.what === d.what);
  const papers = [...new Set((Array.isArray(r.papers) ? r.papers : []).map(Number).filter((n) => n > 0))];
  const perDay = Math.max(0, Math.floor(Number(r.perDay) || 0));
  return { do: list.sort((a, b) => at(a) - at(b)), how: r.how === 'mixed' ? 'mixed' : 'paper', ...(papers.length ? { papers } : {}), ...(perDay ? { perDay } : {}), ...(Number(r.tail) > 0 ? { tail: Math.floor(Number(r.tail)) } : {}) };
}

/** The phase that begins last runs up to the exam when it ends in the week before it: it says by how many days, and keeps to that when the exam is moved. */
function stPhaseTails(phases, exam) {
  const last = phases.filter((p) => p.rule && p.start && p.end).reduce((a, p) => (!a || p.start >= a.start ? p : a), null);
  return phases.map((p) => { if (!p.rule) return p; const { tail: _t, ...rule } = p.rule; const by = p === last && p.end < exam ? stPlanDaysBetween(p.end, exam) : 0; return { ...p, rule: by > 0 && by <= 7 ? { ...rule, tail: by } : rule }; });
}

/** The minutes one of a line's work takes: its own, else his pace for the plan, else the guess. */
function stPhaseMinutes(d, pace = {}) {
  const w = ST_PHASE_WHAT.get(d.what); const p = pace || {};
  const his = d.what === 'read' ? p.page : d.what === 'problems' ? p.problem : d.what === 'questions' ? p.question : 0;
  return Number(d.minutes) > 0 ? Number(d.minutes) : Number(his) > 0 ? Number(his) : w.minutes;
}

// ── What a phase asks for ───────────────────────────────────────────────────

/** Is a row of the bank in what a line draws from. */
const stPhaseRows = (rows, d, rule) => stBankFilter(rows, { kind: d.what === 'questions' ? 'question' : 'problem', ...stPhaseFilter(d.from), ...(rule.papers ? { paperIds: rule.papers } : {}) });

/** A `from` as a filter of the bank. */
function stPhaseFilter(from) {
  const [what, ...rest] = String(from || '').split(':'); const value = rest.join(':');
  return what === 'starred' ? { starred: true } : what === 'result' ? { result: value } : what === 'tag' ? { tag: value } : what === 'source' ? { source: value } : what === 'book' ? { book: value } : {};
}

/** Pages `1..n` less those of `gone` ([{ from, to }]), as ranges. */
function stPhasePages(n, gone) {
  const off = new Set(); for (const g of gone) for (let p = g.from; p <= g.to; p++) off.add(p);
  const out = [];
  for (let p = 1; p <= n; p++) if (!off.has(p)) { const last = out[out.length - 1]; if (last && last.to === p - 1) last.to = p; else out.push({ from: p, to: p }); }
  return out;
}

/** The line of a phase a task of it belongs to: its place in `do`. */
function stPhaseLineOf(rule, t) {
  const tag = String(t.tag || '');
  const what = t.kind === 'read' ? (tag === 'notes' || tag === 'source' ? tag : 'read') : t.kind === 'quiz' ? 'quizzes' : t.kind === 'exam' ? 'exams' : t.kind === 'hard' ? 'problems' : t.kind;
  const i = rule.do.findIndex((d) => d.what === what && (what !== 'problems' && what !== 'questions' ? true : t.kind === 'hard' ? d.from === 'result:poor' : String(d.from || '') === tag));
  return i >= 0 ? i : rule.do.findIndex((d) => d.what === what);
}
/** Is a task work of this line of a phase: a mixed one is of its problems and of its questions. */
const stPhaseHas = (rule, line, t) => (t.kind === 'mixed' ? ['problems', 'questions'].includes(rule.do[line].what) && !rule.do[line].from : stPhaseLineOf(rule, t) === line);

/**
 * What a phase still asks for: { atoms (the pieces that can be laid on any
 * day, in the order he meets them), quizzes, exams (names), fills (lines with
 * no end) }. `material`: { units, rows (the bank), exams }, `gone` the tasks
 * of this phase that are ticked, his, or taken away by him.
 * An atom: { line, what, paperId, name, minutes, page | count, after }.
 */
function stPhaseLoad(phase, material, gone = [], pins = [], pace = {}) {
  const rule = phase.rule; const units = (material.units || []).filter((u) => !rule.papers || rule.papers.includes(Number(u.id)));
  const rows = material.rows || [];
  const mine = (i) => gone.filter((t) => stPhaseHas(rule, i, t));
  const quizzes = []; const exams = []; const fills = [];
  const byPaper = new Map(units.map((u) => [Number(u.id), { reads: [], work: [] }]));
  const loose = []; // of no paper: with the mixed work, or after the last paper
  rule.do.forEach((d, line) => {
    const each = stPhaseMinutes(d, pace);
    // What has never been tried is fewer by itself once it is: what is done of it is not taken off twice.
    const had = mine(line).filter((t) => d.from !== 'result:rest' || !stDayTaskDone(t));
    if (stPhaseRefills(d)) { fills.push({ line, d, each }); return; }
    if (stPhaseReads(d.what)) {
      for (const u of units) {
        const own = had.filter((t) => Number(t.paperId) === Number(u.id)); const bag = byPaper.get(Number(u.id)); const pages = d.what === 'source' ? 0 : Math.max(0, Math.floor(Number(u.pages) || 0));
        if (!pages) { if (!own.length && (d.what !== 'source' || u.source !== false)) bag.reads.push({ line, what: d.what, paperId: Number(u.id), name: u.name, minutes: d.what === 'source' ? each : 60, page: 0 }); continue; }
        if (own.some((t) => !t.from)) continue;
        for (const r of stPhasePages(pages, own)) for (let p = r.from; p <= r.to; p++) bag.reads.push({ line, what: d.what, paperId: Number(u.id), name: u.name, minutes: each, page: p, of: pages });
      }
      return;
    }
    if (d.what === 'cards') { let mixed = had.filter((t) => !Number(t.paperId)).reduce((a, t) => a + (Number(t.count) || 1e6), 0); for (const u of units) if (Number(u.cards) > 0 && !(mixed > 0 && mixed--) && !had.some((t) => Number(t.paperId) === Number(u.id))) byPaper.get(Number(u.id)).work.push({ line, what: 'cards', paperId: Number(u.id), name: u.name, minutes: each, count: 1, last: true }); return; }
    if (d.what === 'exams') { for (const name of material.exams || []) if (!had.some((t) => stPhaseExamOf(t) === name)) exams.push({ line, name, minutes: each }); return; }
    const pool = stPhaseRows(rows, d, rule);
    if (d.what === 'quizzes') {
      // As many quizzes as go over the whole pool once, or as there are days for (`phase.quiz`): each deals from all of it, so together they cover as much of it as they can.
      const sat = had.filter((t) => t.from && t.to); const fit = phase.quiz ? phase.quiz(pool.length, each) : { most: 1e6, cap: ST_PHASE_QUIZ };
      const of = sat.length ? sat[0].to : pool.length ? Math.max(1, Math.min(fit.most, Math.ceil(pool.length / fit.cap))) : 0;
      const size = !of ? 0 : sat.length && sat[0].count ? sat[0].count : Math.min(fit.cap, Math.ceil(pool.length / of));
      for (let k = 1; k <= of; k++) if (!sat.some((t) => t.from === k)) quizzes.push({ line, k, of, count: size, minutes: Math.max(stLayMinutes(size * each), 10) });
      return;
    }
    const count = (id) => pool.filter((r) => (byPaper.has(Number(r.paperId)) ? Number(r.paperId) : 0) === id).length;
    const done = (id) => (!id ? 0 : had.filter((t) => Number(t.paperId) === id).reduce((a, t) => a + stPhaseCountOf(t, d.what), 0));
    // What was done of it in mixed tasks comes off every paper alike: nobody kept which.
    let spare = had.filter((t) => !Number(t.paperId)).reduce((a, t) => a + stPhaseCountOf(t, d.what), 0);
    const left = new Map([...byPaper.keys(), 0].map((id) => [id, Math.max(0, count(id) - done(id))]));
    while (spare > 0 && [...left.values()].some((n) => n > 0)) { const top = [...left].sort((a, b) => b[1] - a[1])[0][0]; left.set(top, left.get(top) - 1); spare -= 1; }
    for (const [id, n] of left) { const u = units.find((x) => Number(x.id) === id); const list = id ? byPaper.get(id).work : loose; for (let i = 0; i < n; i++) list.push({ line, what: d.what, paperId: id, name: u ? u.name : '', minutes: each, count: 1 }); }
  });
  return { atoms: stPhaseOrder(rule, units, byPaper, loose, pins), quizzes, exams, fills };
}

/** A coverage quiz holds as many as this, at most. */
const ST_PHASE_QUIZ = 20;
/**
 * How long a coverage quiz is on these days (`rooms`, minutes; `sits` of them
 * a practice exam's): the length that goes over the most of the pool, one a
 * day, and of those the longest. { most (how many), cap (problems in one) }.
 */
function stPhaseQuizFit(pool, each, rooms, sits = 0) {
  let best = null;
  for (let cap = ST_PHASE_QUIZ; cap >= 3; cap--) {
    const most = rooms.filter((m) => m >= cap * each - 5).length - sits; const over = Math.min(pool, Math.max(0, most) * cap);
    if (most > 0 && (!best || over > best.over)) best = { most, cap, over };
  }
  return best || { most: 1, cap: 3 };
}
/** How many problems, or questions, a task stands for: a mixed one holds both. */
const stPhaseCountOf = (t, what) => (t.kind === 'mixed' ? (what === 'problems' ? Number(t.from) || 0 : Number(t.to) || 0) : Number(t.count) || 0);
const stPhaseExamOf = (t) => String(t.title || '').replace(/^Practice exam:\s*/i, '');

/**
 * The pieces in the order he meets them. Paper by paper: a paper's pages with
 * its practice behind them, the reading heavier at first; then the next
 * paper. Mixed: reading first in the papers' order, and the practice dealt
 * evenly along all of it. What follows a reading he has put on a day himself
 * (`pins`: [{ paperId, date, from, to }]) is not before that day (`after`).
 */
function stPhaseOrder(rule, units, byPaper, loose, pins) {
  const late = (a) => { const p = pins.filter((x) => x.paperId === a.paperId && (!x.from || !a.page || a.page > x.to)).map((x) => x.date).sort().pop(); return p ? { ...a, after: p } : a; };
  const even = (list, from, size) => list.map((a, i) => ({ a, at: from + ((i + 0.5) / list.length) * size }));
  const kinds = (work) => [...new Set(work.map((a) => a.line))].map((l) => work.filter((a) => a.line === l));
  if (rule.how === 'mixed') {
    const reads = units.flatMap((u) => byPaper.get(Number(u.id)).reads.map(late));
    // Round the papers, so a day's mix is of many: the k-th of each paper's n stands (k + a half) / n along.
    const work = [...units.map((u) => byPaper.get(Number(u.id)).work), loose].flatMap((w) => kinds(w).flatMap((k) => even(k, 0, 1)));
    const line = [...even(reads, 0, 1), ...work.map((x, i) => ({ ...x, at: x.at + i * 1e-7 }))];
    return line.sort((x, y) => x.at - y.at).map((x) => x.a);
  }
  const papers = units.flatMap((u) => {
    const { reads, work } = byPaper.get(Number(u.id));
    const lines = kinds(reads); // read, notes and source of one paper: one after another
    const all = [...lines.flat().map((a, i, l) => ({ a: late(a), at: (i / l.length) * 0.8 })), ...kinds(work).flatMap((k) => (k[0].last ? k.map((a) => ({ a, at: 2 })) : even(k, reads.length ? 0.2 : 0, reads.length ? 0.8 : 1)))];
    return all.sort((x, y) => x.at - y.at).map((x) => x.a);
  });
  // Practice follows the last page before it that waits for a day.
  const held = new Map();
  return [...papers, ...loose].map((a) => { if (a.after) held.set(a.paperId, a.after); return !a.after && held.has(a.paperId) ? { ...a, after: held.get(a.paperId) } : a; });
}

// ── A phase on its days ─────────────────────────────────────────────────────

/** Take practice off a load until what is left takes `room` minutes, a third of it kept; then off the end: { atoms, over }. */
function stPhaseCut(atoms, room) {
  const sum = (l) => l.reduce((a, x) => a + x.minutes, 0);
  if (sum(atoms) <= room + 0.01) return { atoms, over: [] };
  const reading = sum(atoms.filter((a) => a.page !== undefined)); const practice = sum(atoms) - reading;
  const share = practice && reading ? Math.max(ST_PHASE_KEEP, Math.min(1, (room - reading) / practice)) : 1;
  const kept = []; const over = []; const seen = new Map();
  for (const a of atoms) {
    if (a.page !== undefined || share >= 1) { kept.push(a); continue; }
    const key = `${a.line}|${a.paperId}`; const n = (seen.get(key) || 0) + 1; seen.set(key, n);
    (Math.floor(n * share + 1e-9) > Math.floor((n - 1) * share + 1e-9) ? kept : over).push(a);
  }
  let left = room; let at = 0;
  while (at < kept.length && left >= kept[at].minutes - 0.01) { left -= kept[at].minutes; at += 1; }
  return { atoms: kept.slice(0, at), over: [...over, ...kept.slice(at)] };
}

/** Pieces over days ([{ date, room }] in minutes), each day its part of the whole by its room: { byDay: Map(date -> atoms), over }. */
function stPhaseDeal(atoms, days) {
  const byDay = new Map(days.map((d) => [d.date, []])); const queue = [...atoms];
  days.forEach((d, i) => {
    const left = queue.reduce((a, x) => a + x.minutes, 0); const rest = days.slice(i).reduce((a, x) => a + x.room, 0);
    // Its part of what is left by its hours, never past a quarter more than it holds.
    let take = Math.min(rest ? (left * d.room) / rest : 0, d.room * ST_PHASE_PACE);
    const mine = byDay.get(d.date);
    for (let k = 0; k < queue.length && take > 0;) {
      const a = queue[k];
      if (a.after && a.after > d.date) { k += 1; continue; }
      // The nearest whole piece: half of one over is the day's, more is the next day's.
      if (mine.length && a.minutes > take * 2) break;
      mine.push(a); queue.splice(k, 1); take -= a.minutes;
    }
  });
  return { byDay, over: queue };
}

/** So small a piece of reading or of questions at a day's edge goes to the day beside it, where more of the same is. */
function stPhaseTidy(byDay, days) {
  const least = (a) => (a.page ? 3 : a.what === 'questions' ? 3 : a.what === 'problems' ? 2 : 1);
  const same = (x, y) => x.line === y.line && x.paperId === y.paperId;
  days.forEach((d, i) => {
    const keys = new Map(); for (const a of byDay.get(d.date)) { const k = `${a.line}|${a.paperId}`; keys.set(k, [...(keys.get(k) || []), a]); }
    for (const group of keys.values()) {
      const list = byDay.get(d.date);
      if (group.length >= least(group[0]) || group.length === list.length) continue;
      const minutes = group.reduce((a, x) => a + x.minutes, 0); const load = (x) => byDay.get(x.date).reduce((a, y) => a + y.minutes, 0);
      const fits = (x) => x && byDay.get(x.date).some((y) => same(y, group[0])) && load(x) + minutes <= x.room * 1.1 + 5 && group.every((a) => !a.after || a.after <= x.date);
      const to = fits(days[i - 1]) ? days[i - 1] : fits(days[i + 1]) ? days[i + 1] : null;
      // Pages keep their order: only the first of a day go back, only the last go on.
      if (!to) continue;
      if (group[0].page) { const at = list.filter((a) => a.page && a.paperId === group[0].paperId && a.line === group[0].line); if (at.length !== group.length) continue; }
      byDay.set(d.date, list.filter((a) => !group.includes(a))); byDay.get(to.date)[to.date < d.date ? 'push' : 'unshift'](...group);
    }
  });
  return byDay;
}

/** A day's pieces as tasks, a row for each paper's pages in a run, its questions, its problems; mixed practice as one. */
function stPhaseTasks(date, atoms, phase, place) {
  const rule = phase.rule; const out = []; const put = (t) => out.push({ date, paperId: 0, from: 0, to: 0, count: 0, tag: '', ...t, phase: place });
  const papers = [...new Set(atoms.map((a) => a.paperId))];
  for (const id of papers) {
    const mine = atoms.filter((a) => a.paperId === id);
    for (const line of [...new Set(mine.filter((a) => a.page !== undefined).map((a) => a.line))]) {
      const list = mine.filter((a) => a.line === line && a.page !== undefined).sort((a, b) => a.page - b.page); const what = list[0].what; const tag = what === 'read' ? '' : what;
      const runs = list.reduce((l, a) => { const r = l[l.length - 1]; if (r && a.page && r.to === a.page - 1) { r.to = a.page; r.minutes += a.minutes; } else l.push({ from: a.page, to: a.page, minutes: a.minutes }); return l; }, []);
      for (const r of runs) put({ kind: 'read', tag, paperId: id, title: stPhaseReadWords(what, list[0].name, r), from: r.from, to: r.to, minutes: r.minutes });
    }
    if (rule.how === 'mixed' && mine.every((a) => a.page === undefined)) continue;
    if (rule.how === 'mixed') continue;
    for (const line of [...new Set(mine.filter((a) => a.page === undefined).map((a) => a.line))]) {
      const list = mine.filter((a) => a.line === line && a.page === undefined); const d = rule.do[line]; const minutes = list.reduce((a, x) => a + x.minutes, 0);
      if (d.what === 'cards') put({ kind: 'cards', paperId: id, title: `Cards on ${list[0].name}`, minutes });
      else put({ kind: d.what, tag: String(d.from || ''), paperId: id, title: stPhaseWorkWords(d, list.length, list[0].name, phase.fromWords), count: list.length, minutes });
    }
  }
  if (rule.how === 'mixed') {
    const work = atoms.filter((a) => a.page === undefined); const cards = work.filter((a) => a.what === 'cards');
    const of = (what) => work.filter((a) => a.what === what); const lines = [...new Set(work.filter((a) => a.what !== 'cards').map((a) => a.line))];
    const minutes = (l) => l.reduce((a, x) => a + x.minutes, 0);
    // Problems and questions from the whole bank are one quiz of both; each from a part of it is its own.
    const both = of('problems').length && of('questions').length && lines.length === 2 && lines.every((l) => !rule.do[l].from);
    if (both) { const p = of('problems').length; const q = of('questions').length; put({ kind: 'mixed', title: `${stLayMixWords(p, q)}, mixed`, from: p, to: q, count: p + q, minutes: minutes([...of('problems'), ...of('questions')]) }); }
    else for (const l of lines) { const list = work.filter((a) => a.line === l); const d = rule.do[l]; put({ kind: d.what, tag: String(d.from || ''), title: stPhaseWorkWords(d, list.length, '', phase.fromWords), count: list.length, minutes: minutes(list) }); }
    if (cards.length) put({ kind: 'cards', title: 'Cards', minutes: minutes(cards), count: cards.length });
  }
  return out;
}

/** "Read Mack (1994), pages 1 to 9", "Notes on Mack (1994), pages 1 to 9", "Read the source of Mack (1994)". */
function stPhaseReadWords(what, name, r) {
  if (what === 'source') return `Read the source of ${name}`;
  const pages = r.from ? `, ${r.to > r.from ? `pages ${r.from} to ${r.to}` : `p. ${r.from}`}` : '';
  return `${what === 'notes' ? 'Notes on' : 'Read'} ${name}${pages}`;
}

/** "5 problems on Mack (1994), cookbook", "12 problems, mixed", "8 questions on Clark (2003)". */
function stPhaseWorkWords(d, n, name, words) {
  const what = stLayN(n, d.what === 'questions' ? 'question' : 'problem'); const from = d.from ? (words && words.get(d.from)) || stPhaseFromWords(d.from) : '';
  return [name ? `${what} on ${name}` : what, from || (name ? '' : 'mixed')].filter(Boolean).join(', ');
}

/** A part of the bank in words. */
function stPhaseFromWords(from) {
  const [what, ...rest] = String(from || '').split(':'); const value = rest.join(':');
  return what === 'result' ? { rest: 'not tried yet', poor: 'hard or wrong', due: 'due again' }[value] || value : what === 'starred' ? 'starred' : value;
}

/** The days the exams of a phase are sat on, one a week counted back from its end, on days long enough: Map(date -> exam). Those with no day are left out. */
function stPhaseExamDays(exams, days, longest, last, sits = null) {
  const sat = new Map(); const n = exams.length;
  // The one he sits today stays his morning, whatever is laid behind it.
  const now = sits && days.some((d) => d.date === sits.date) ? exams.find((e) => e.name === sits.name) : null; if (now) sat.set(sits.date, now); if (!n || !days.length) return sat;
  const need = (e) => Math.min(e.minutes, longest || e.minutes) - 5; const first = days[0].date; const end = days[days.length - 1].date;
  const clear = stPlanAddDays(last, -1); const span = stPlanDaysBetween(first, end) + 1; const week = Math.max(1, Math.min(7, Math.floor(span / n)));
  exams.forEach((e, j) => {
    if (e === now) return;
    const fits = days.filter((d) => d.room >= need(e) && !sat.has(d.date)); if (!fits.length) return;
    const to = stPlanAddDays(end < clear ? end : stPlanAddDays(clear, -1), -week * (n - 1 - j)); const from = stPlanAddDays(to, 1 - week);
    const near = fits.filter((d) => d.date >= from && d.date <= to); const free = fits.filter((d) => d.date < clear);
    const late = [...sat.keys()].sort().pop() || ''; const next = (free.length ? free : fits).filter((d) => d.date > late);
    const pick = (near.length ? near : next.length ? [next.reduce((a, d) => (Math.abs(stPlanDaysBetween(d.date, to)) < Math.abs(stPlanDaysBetween(a.date, to)) ? d : a))] : free.length ? free : fits).reduce((a, d) => (!a || d.room > a.room ? d : a), null);
    sat.set(pick.date, e);
  });
  return sat;
}

/**
 * Lay phases on days. `plan` (stDayEffective reads its hours), `phases` his
 * ([{ id, name, start, end, rule }]), `material` { units, rows, exams,
 * longest }, `o`: { today ('' a new plan), held (tasks that stay: they take
 * their time), gone (Map: phase id -> tasks done, his or taken away), pace }.
 * Returns { tasks (as st_tasks, `phase` the phase's place), waiting (no day),
 * fit: [{ need, have, over }] a phase, in minutes }.
 */
function stPhaseLay(plan, phases, material, o = {}) {
  const today = o.today && o.today > plan.start ? o.today : plan.start; const held = o.held || []; const gone = o.gone || new Map(); const pace = o.pace || plan.pace || {};
  const room = new Map(); const catches = new Set(); const examDays = new Set();
  for (let d = today; d < plan.exam; d = stPlanAddDays(d, 1)) {
    const e = stDayEffective(plan, d); const taken = held.filter((t) => t.date === d).reduce((a, t) => a + (stDayTaskDone(t) ? Number(t.minutesDone) || 0 : Number(t.minutesPlanned) || 0), 0);
    const left = e.hours * 60 - taken;
    if ((o.closed && d === today) || (o.within && (d < o.within.from || d > o.within.to))) continue;
    if (left >= 10) room.set(d, left);
    if (e.catchUp) catches.add(d);
  }
  for (const t of held) if (t.kind === 'exam' && t.date) examDays.add(t.date);
  const longest = stPlanLongest(plan) * 60; const last = stPlanAddDays(plan.exam, -1);
  const out = []; const over = []; const fit = phases.map(() => ({ need: 0, have: 0, over: 0 })); const fills = [];
  const pins = held.filter((t) => t.kind === 'read' && !stDayTaskDone(t) && t.date >= today && t.paperId).map((t) => ({ paperId: Number(t.paperId), date: t.date, from: Number(t.from) || 0, to: Number(t.to) || 0, phaseId: t.phaseId }));
  const spanOf = (p) => [...room.keys()].filter((d) => d >= p.start && d <= p.end && !catches.has(d)).sort();
  // A phase inside another has its days' time first, and the longer one the rest of it.
  const order = phases.map((p, i) => ({ p, i })).filter((x) => x.p.rule && x.p.start && x.p.end).sort((a, b) => stPlanDaysBetween(a.p.start, a.p.end) - stPlanDaysBetween(b.p.start, b.p.end) || a.i - b.i);
  for (const { p, i } of order) {
    const dates = spanOf(p); const mine = gone.get(p.id) || [];
    // One coverage quiz a day, on the days long enough for one that no practice exam has.
    const quiz = p.rule.do.find((d) => d.what === 'quizzes'); const sits = quiz ? (p.rule.do.some((d) => d.what === 'exams') ? (material.exams || []).length : 0) : 0;
    const quizFit = !quiz ? null : o.within && o.within.quizzes.get(p.id) ? () => o.within.quizzes.get(p.id) : (pool, each) => stPhaseQuizFit(pool, each, dates.map((d) => room.get(d)), sits);
    const load = stPhaseLoad({ ...p, quiz: quizFit }, material, mine, pins.filter((x) => x.phaseId === p.id), pace);
    const days = () => dates.filter((d) => room.get(d) >= 10).map((d) => ({ date: d, room: room.get(d) }));
    const f = fit[i]; f.have = days().reduce((a, d) => a + d.room, 0);
    f.need = load.atoms.reduce((a, x) => a + x.minutes, 0) + load.quizzes.reduce((a, x) => a + x.minutes, 0) + load.exams.reduce((a, x) => a + x.minutes, 0);
    for (const x of load.fills) fills.push({ ...x, p, i, dates });
    const sat = stPhaseExamDays(load.exams, days(), longest, last, o.sits && o.sits.phaseId === p.id ? o.sits : null);
    for (const [date, e] of sat) { out.push({ date, kind: 'exam', title: `Practice exam: ${e.name}`, paperId: 0, from: 0, to: 0, count: 0, tag: '', minutes: e.minutes, phase: i }); room.set(date, Math.max(0, room.get(date) - e.minutes)); examDays.add(date); }
    for (const e of load.exams) if (![...sat.values()].includes(e)) over.push({ kind: 'exam', title: `Practice exam: ${e.name}`, paperId: 0, from: 0, to: 0, count: 0, tag: '', minutes: e.minutes, phase: i, whole: true });
    // The quizzes are sat whole, spread over the days that hold one.
    const sit = days().filter((d) => load.quizzes.length && !examDays.has(d.date) && d.room >= load.quizzes[0].minutes - 5);
    const slots = sit.flatMap((d) => Array.from({ length: Math.floor((d.room + 5) / load.quizzes[0].minutes) }, (_, k) => ({ date: d.date, k }))).sort((a, b) => a.k - b.k || (a.date < b.date ? -1 : 1));
    const firstRound = slots.filter((s) => s.k === 0); const n = load.quizzes.length;
    const days4 = n <= firstRound.length ? Array.from({ length: n }, (_, k) => firstRound[Math.floor(((k + 0.5) * firstRound.length) / n)].date) : slots.slice(0, n).map((s) => s.date).sort();
    load.quizzes.forEach((q, k) => {
      const t = { kind: 'quiz', title: `Coverage quiz ${q.k} of ${q.of}`, paperId: 0, from: q.k, to: q.of, count: q.count, tag: '', minutes: q.minutes, phase: i, whole: true };
      if (days4[k]) { out.push({ ...t, date: days4[k] }); room.set(days4[k], room.get(days4[k]) - q.minutes); } else over.push(t);
    });
    const open = days(); const have = open.reduce((a, d) => a + d.room, 0);
    const cut = stPhaseCut(load.atoms, have * ST_PHASE_PACE);
    const perDay = Number(p.rule.perDay) || 0;
    const dealt = perDay ? stPhaseQuota(cut.atoms, open, perDay) : stPhaseDeal(cut.atoms, open);
    if (!perDay) stPhaseTidy(dealt.byDay, open); // so many a day is what was asked for
    for (const d of open) {
      const list = dealt.byDay.get(d.date); if (!list.length) continue;
      const tasks = stPhaseTasks(d.date, list, p, i); const sum = tasks.reduce((a, t) => a + t.minutes, 0);
      // More than the day holds: it goes a little faster, and says so in its minutes.
      const by = sum > d.room + 5 ? d.room / sum : 1;
      out.push(...tasks.map((t) => ({ ...t, minutes: stLayMinutes(t.minutes * by) }))); room.set(d.date, Math.max(0, d.room - sum));
    }
    const rest = [...dealt.over, ...cut.over]; f.over = rest.reduce((a, x) => a + x.minutes, 0);
    // Pages after some he put on a day of his own are not read before it, here or on a later day.
    const after = (t) => (t.kind === 'read' ? pins.filter((x) => x.phaseId === p.id && x.paperId === t.paperId && x.from < t.from).map((x) => x.date).sort().pop() || '' : '');
    if (rest.length) over.push(...stPhaseTasks('', rest, p, i).map((t) => ({ ...t, after: after(t) })));
  }
  // What a phase had no room for: the catch-up days, then any day with time over, before the exam.
  const waiting = [];
  const free = [...room.keys()].sort(); const where = [...free.filter((d) => catches.has(d)), ...free.filter((d) => !catches.has(d))];
  for (const t of over) {
    let left = t;
    for (const d of where) {
      const p = phases[t.phase]; const have = room.get(d);
      if (!left || have < 20 || d < p.start || (left.after && d < left.after) || (left.whole && examDays.has(d)) || (!left.whole && p.rule.perDay && d <= p.end && !catches.has(d))) continue;
      const [now, later] = stPhaseSplit(left, have, p);
      if (!now) continue;
      out.push({ ...now, date: d, late: true }); room.set(d, have - now.minutes); left = later;
      if (now.kind === 'exam') examDays.add(d);
    }
    if (left) waiting.push({ ...left, date: '' });
  }
  // Practice with no end has what time is left on its phase's days.
  for (const x of fills) for (const d of x.dates) {
    const have = Math.min(120, Math.floor(((room.get(d) || 0) / fills.filter((y) => y.i === x.i && y.line >= x.line).length) / 5) * 5);
    if (have < 20) continue;
    const due = x.d.what === 'due' || x.d.from === 'result:due'; const n = Math.max(1, Math.floor(have / x.each)); const asks = x.d.what === 'questions';
    out.push({ date: d, paperId: 0, from: 0, to: 0, tag: due ? '' : String(x.d.from || ''), ...(due ? { kind: 'due', title: 'Due again', count: 0, minutes: have } : { kind: asks ? 'questions' : 'hard', title: stLayN(n, asks ? 'hard question' : 'hard problem'), count: n, minutes: stLayMinutes(n * x.each) }), phase: x.i });
    room.set(d, room.get(d) - have);
  }
  const rank = (t) => ['exam', 'quiz', 'read', 'questions', 'problems', 'mixed', 'hard', 'due', 'cards'].indexOf(t.kind);
  const place = new Map(); (material.units || []).forEach((u, i) => place.set(Number(u.id), i));
  const at = (t) => (t.paperId ? place.get(Number(t.paperId)) ?? 999 : 1000);
  const sorted = stPhaseJoin(out).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.phase - b.phase || (rank(a) < 2 ? 0 : 1) - (rank(b) < 2 ? 0 : 1) || at(a) - at(b) || rank(a) - rank(b) || a.from - b.from));
  let day = ''; let ord = 0;
  const tasks = sorted.map((t) => { if (t.date !== day) { day = t.date; ord = 0; } ord += 1; const { late: _l, whole: _w, after: _a, ...rest } = t; return { ...rest, minutes: stLayMinutes(t.minutes), ord }; });
  return { tasks, waiting: waiting.map((t, i) => { const { whole: _w, after: _a, ...rest } = t; return { ...rest, minutes: stLayMinutes(t.minutes), ord: i + 1 }; }), fit };
}

/** Pieces at so many a day, until there are none. */
function stPhaseQuota(atoms, days, perDay) {
  const byDay = new Map(days.map((d) => [d.date, []])); const queue = [...atoms];
  for (const d of days) { const mine = byDay.get(d.date); let left = d.room * 1.05; while (queue.length && mine.length < perDay && queue[0].minutes <= left && !(queue[0].after > d.date)) { left -= queue[0].minutes; mine.push(queue.shift()); } }
  return { byDay, over: queue };
}

/** A task with no day, in two: what `room` minutes hold of it, and the rest; [null, t] when they hold none worth having. */
function stPhaseSplit(t, room, phase) {
  if (t.minutes <= room + 5) return [t, null];
  if (t.whole) return [null, t];
  const size = t.kind === 'read' ? (t.from ? t.to - t.from + 1 : 1) : Number(t.count) || 1; const n = Math.floor((room * size) / t.minutes);
  if (n < 1 || size < 2) return [null, t];
  const by = t.minutes / size;
  if (t.kind === 'read') { const part = (from, to) => ({ ...t, from, to, title: stPhaseReadWords(t.tag || 'read', stPhaseNameOf(t), { from, to }), minutes: (to - from + 1) * by }); return [part(t.from, t.from + n - 1), part(t.from + n, t.to)]; }
  if (t.kind === 'mixed') { const p = Math.round((t.from * n) / size); const q = n - p; const part = (a, b) => ({ ...t, from: a, to: b, count: a + b, title: `${stLayMixWords(a, b)}, mixed`, minutes: (a + b) * by }); return q > t.to || p > t.from ? [null, t] : [part(p, q), part(t.from - p, t.to - q)]; }
  const d = { what: t.kind, from: t.tag }; const name = t.paperId ? stPhaseNameOf(t) : '';
  return [n, size - n].map((c) => ({ ...t, count: c, title: stPhaseWorkWords(d, c, name, phase.fromWords), minutes: c * by }));
}

/** The paper a task of a phase names. */
function stPhaseNameOf(t) {
  let s = String(t.title).replace(/^(Read the source of|Notes on|Read|Cards on) /, '').replace(/^\d+ (question|problem)s? on /, '');
  if (t.kind === 'read') s = s.replace(/, (pages \d+ to \d+|p\. \d+)$/, '');
  else if (t.tag) s = s.replace(/, [^,()]*$/, '');
  return s;
}

/** Two rows of one thing on a day are one: a reading that follows on, more of the same problems. */
function stPhaseJoin(tasks) {
  const out = [];
  for (const t of tasks) {
    const had = out.find((x) => x.date === t.date && x.phase === t.phase && x.kind === t.kind && x.tag === t.tag && x.paperId === t.paperId && (t.kind === 'read' ? t.from && x.from && (x.to + 1 === t.from || t.to + 1 === x.from) : ['questions', 'problems'].includes(t.kind)));
    if (!had) { out.push({ ...t }); continue; }
    had.minutes += t.minutes;
    if (t.kind === 'read') { const name = stPhaseNameOf(had); had.from = Math.min(had.from, t.from); had.to = Math.max(had.to, t.to); had.title = stPhaseReadWords(had.tag || 'read', name, had); }
    else { had.count += t.count; had.title = String(had.title).replace(/^\d+ (question|problem)s?/, stLayN(had.count, t.kind.slice(0, -1))); }
  }
  return out;
}

/** The longest day a plan has in any week of it, in hours. */
function stPlanLongest(plan) {
  return Math.max(0, ...[plan.studyDays || {}, ...(plan.hoursFrom || []).map((h) => h.week || {})].flatMap((w) => Object.values(w).map(Number)).filter(Number.isFinite));
}

// ── Laid again ──────────────────────────────────────────────────────────────

/** Can Study lay this plan again: it has phases with work in them, and its exam is ahead. */
function stPhasesCan(plan, today) { return !!plan && today < plan.exam && (plan.phases || []).some((p) => p.rule); }

/**
 * The plan laid again from `now`: { drop (ids that go), tasks, waiting,
 * moved ([{ id, to }]: a quiz begun on a day gone by is today's), missed (how
 * many tasks of days gone by came back or wait), fit }. What is ticked, what
 * is his and what he has begun stays; every phase is then worked out from what
 * the subject holds now less all that. `within` ({ from, to }) lays only
 * those days again and leaves every other, and the practice exams, as it is.
 */
function stPhaseRelay(plan, tasks, now, material, within = null) {
  const today = now < plan.start ? plan.start : now; const begun = new Set(material.begun || []); const ids = new Set(plan.phases.filter((p) => p.rule).map((p) => p.id)); const all = new Set(plan.phases.map((p) => p.id));
  const moved = [];
  const list = tasks.map((t) => { if (!begun.has(t.id) || stDayTaskDone(t) || (t.date && t.date >= today)) return t; moved.push({ id: t.id, to: today }); return { ...t, date: today }; });
  const today0 = (t) => t.kind === 'exam' && t.date === today && stDayEffective(plan, today).hours * 60 >= Math.min(Number(t.minutesPlanned) || 240, stPlanLongest(plan) * 60) - 5;
  const free = (t) => !stDayTaskDone(t) && t.placedBy === 'study' && !t.pinned && !begun.has(t.id) && (ids.has(t.phaseId) || !t.date || (Number(t.phaseId) > 0 && !all.has(t.phaseId)))
    && (!within || (t.kind !== 'exam' && t.date >= within.from && t.date <= within.to));
  const drop = list.filter(free); const held = list.filter((t) => !free(t));
  const gone = new Map();
  for (const p of plan.phases) if (p.rule) gone.set(p.id, [...held.filter((t) => t.phaseId === p.id), ...((p.skips || []).map((s) => ({ ...s, title: s.title || '' })))]);
  const mock = drop.find(today0); const sits = mock ? { date: today, name: stPhaseExamOf(mock), phaseId: mock.phaseId } : null;
  const on = list.filter((t) => t.date === today); const closed = on.length > 0 && on.every(stDayTaskDone);
  const laid = stPhaseLay(plan, plan.phases, material, { today, held: held.filter((t) => t.date), gone, closed, sits, ...(within ? { within: { ...within, quizzes: new Map(plan.phases.map((p) => { const q = tasks.find((t) => t.phaseId === p.id && t.kind === 'quiz'); return [p.id, q ? { most: q.to, cap: q.count } : null]; })) } } : {}) });
  const withId = (t) => ({ ...t, phaseId: plan.phases[t.phase].id });
  return { drop: drop.map((t) => t.id), tasks: laid.tasks.map(withId), waiting: laid.waiting.map(withId), moved, missed: moved.length + drop.filter((t) => t.date && t.date < today).length, fit: laid.fit };
}

/**
 * The plan laid again round a task put on another day (`dates`: the day it
 * was on, the day it is on): the fewest days that can take the change
 * (`near`: what waits for a day goes on waiting), and all of the plan when
 * none short of it can. `tasks` are all of the plan's, those waiting too.
 */
function stPhaseRelayNear(plan, tasks, now, material, dates) {
  const today = now < plan.start ? plan.start : now; const on = dates.filter((d) => d && d >= today).sort();
  const from = dates.some((d) => d && d < today) ? today : on[0] || today; const to = on[on.length - 1] || from;
  for (const more of [0, 2, 4, 7, 14, 28]) {
    const r = stPhaseRelay(plan, tasks, now, material, { from, to: stPlanAddDays(to, more) });
    if (!r.waiting.length && r.fit.every((f) => !f.over)) return { ...r, near: true };
  }
  return stPhaseRelay(plan, tasks, now, material);
}

/** What does not fit, in words; '' when all of it does. */
function stPhaseWaitWords(waiting) {
  if (!waiting || !waiting.length) return '';
  const hours = Math.max(1, Math.round(waiting.reduce((a, t) => a + (Number(t.minutes ?? t.minutesPlanned) || 0), 0) / 60)); const one = waiting.length === 1;
  return `${stLayN(waiting.length, 'task')} ${one ? 'does' : 'do'} not fit before the exam, about ${hours} h of work. ${one ? 'It waits' : 'They wait'} at the end of the plan under Did Not Fit.`;
}

// ── Dates that fit ──────────────────────────────────────────────────────────

/** The least a phase needs, in minutes: its work that ends; an hour a day stands for practice that does not. */
function stPhaseNeed(phase, material, pace) {
  const load = stPhaseLoad(phase, material, [], [], pace); const sum = (l) => l.reduce((a, x) => a + x.minutes, 0);
  const all = (material.rows || []).filter((r) => r.kind === 'problem' && !r.exam).length;
  return sum(load.atoms) + sum(load.quizzes) * 1.1 + sum(load.exams) * 1.5 + load.fills.reduce((a, x) => a + (x.d.from === 'result:poor' ? Math.ceil(all / 4) * x.each : 300), 0);
}

/**
 * The phases' dates as the work asks for them: in his order from the plan's
 * start to the day before the exam, each with as much time for its work as
 * the others. [{ start, end }] a phase. A phase with a practice exam keeps a
 * day long enough for each.
 */
function stPhaseDates(plan, phases, material, pace) {
  const days = stNewPlanStudyDays(plan).filter((d) => !stDayEffective(plan, d.date).catchUp); const n = phases.length;
  if (!n || days.length < n) return null;
  const need = phases.map((p) => Math.max(30, p.rule ? stPhaseNeed(p, material, pace) : 30)); const longest = stPlanLongest(plan) * 60;
  const sums = [0]; for (const d of days) sums.push(sums[sums.length - 1] + d.hours * 60);
  const exams = phases.map((p) => (p.rule && p.rule.do.some((d) => d.what === 'exams') ? (material.exams || []).length : 0));
  const holds = (a, b) => days.slice(a, b).filter((d) => d.hours * 60 >= Math.min(240, longest) - 5).length;
  // The smallest pace every phase can be held to, found by halving: each takes days in turn until it has its work's time at that pace.
  const at = (by) => { const cuts = [0]; for (let i = 0; i < n; i++) { let k = cuts[i] + 1; while (k <= days.length && (sums[k] - sums[cuts[i]] < need[i] * by || holds(cuts[i], k) < Math.min(exams[i], holds(0, days.length)))) k += 1; if (k > days.length - (n - 1 - i)) return null; cuts.push(k); } return cuts; };
  let low = 0; let high = 8; let best = at(0); if (!best) return null;
  for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; const c = at(mid); if (c) { best = c; low = mid; } else high = mid; }
  best[n] = days.length;
  return phases.map((_, i) => ({ start: i ? days[best[i]].date : plan.start, end: i === n - 1 ? stPlanAddDays(plan.exam, -1) : stPlanAddDays(days[best[i + 1]].date, -1) }));
}
