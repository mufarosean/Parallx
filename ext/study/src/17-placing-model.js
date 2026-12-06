// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 17: THE PLAN PLACES THE WORK — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// A study phase says what work it holds (its Work: Read, Notes, Problems,
// Mixed, Hard Ones, Practice Exams). The plan places that work on the
// phase's study days, in the subject's order of units: each unit's guide
// pages (or its problems) are cut into ranges, each day taking a share of
// the whole in proportion to its planned hours, a unit running over to the
// next day where its pages do. Practice exams go one to a day, spread from
// the phase's first study day to its last. What comes out is each date's
// Tasks, the line Days shows and Today reads (one task a part, "; " between).
// This part is the arithmetic, with no database and no DOM; 29-plans.js
// reads the units and writes the Tasks with the rest of Days.

/** What a study phase can hold. */
const ST_PLAN_WORKS = ['Read', 'Notes', 'Problems', 'Mixed', 'Hard Ones', 'Practice Exams', 'Quizzes'];
/** How many coverage quizzes a Quizzes phase places when its Items does not say. */
const ST_PLAN_QUIZZES = 15;

/**
 * Cut a run of items into the days: `sizes` per item (in its order), `weights`
 * per day. Returns per day [{ item, from, to }] (1-based, inclusive, within
 * the item), the days' shares of the whole following their weights, each
 * piece of the whole on exactly one day. Days of weight 0 take nothing.
 */
function stPlanSpread(sizes, weights) {
  const total = sizes.reduce((a, b) => a + b, 0);
  const W = weights.reduce((a, b) => a + Math.max(0, b), 0);
  const out = weights.map(() => []);
  if (!total || !W) return out;
  let cum = 0;
  let prev = 0;
  const starts = [];
  let at = 0;
  for (const s of sizes) { starts.push(at); at += s; }
  weights.forEach((w, k) => {
    cum += Math.max(0, w);
    const end = k === weights.length - 1 ? total : Math.round((total * cum) / W);
    for (let i = 0; i < sizes.length; i++) {
      const a = Math.max(prev, starts[i]);
      const b = Math.min(end, starts[i] + sizes[i]);
      if (b > a) out[k].push({ item: i, from: a - starts[i] + 1, to: b - starts[i] });
    }
    prev = Math.max(prev, end);
  });
  return out;
}

/** A range of pages or problems: "pages 3 to 9", or one: "p. 8" / "problem 8". */
const stPlanRange = (from, to, many, one) => (from === to ? `${one} ${from}` : `${many} ${from} to ${to}`);

/** The words of one piece of a unit's work, by the phase's Work. `whole`: the unit has no count to split by. */
function stPlanTaskWords(work, unit, piece, whole) {
  if (work === 'Read') return whole ? `Read ${unit}` : `Read ${unit}, ${stPlanRange(piece.from, piece.to, 'pages', 'p.')}`;
  if (work === 'Notes') return whole ? `Notes on ${unit}` : `Notes on ${unit}, ${stPlanRange(piece.from, piece.to, 'pages', 'p.')}`;
  if (work === 'Problems') return whole ? `Problems on ${unit}` : `${unit}, ${stPlanRange(piece.from, piece.to, 'problems', 'problem')}`;
  return '';
}

/**
 * What one day's tasks already cover of a phase's work: Map unit → Set of the
 * numbers (pages or problems) its parts name; a unit named whole covers all
 * of it (`whole`), and practice exams by name (`exams`). Read back from the
 * words stPlanTaskWords writes, so a day that stands counts as done.
 */
function stPlanCovered(work, texts) {
  const nums = new Map(); const whole = new Set(); const exams = new Set(); let count = 0;
  const take = (unit, a, b) => { if (!nums.has(unit)) nums.set(unit, new Set()); for (let n = a; n <= b; n++) nums.get(unit).add(n); };
  const range = '(?:pages (\\d+) to (\\d+)|p\\. (\\d+)|problems (\\d+) to (\\d+)|problem (\\d+))';
  const forms = {
    Read: [new RegExp(`^Read (.+?), ${range}$`), /^Read (.+)$/],
    Notes: [new RegExp(`^Notes on (.+?), ${range}$`), /^Notes on (.+)$/],
    Problems: [new RegExp(`^(.+?), ${range}$`), /^Problems on (.+)$/],
  };
  for (const text of texts) {
    for (const part of String(text || '').split('; ').map((x) => x.trim()).filter(Boolean)) {
      if (work === 'Practice Exams') { const m = /^Practice exam: (.+)$/.exec(part); if (m) exams.add(m[1]); continue; }
      if (work === 'Quizzes') { if (/^Coverage quiz \d+ of \d+$/.test(part)) exams.add(part); continue; }
      if (work === 'Mixed' || work === 'Hard Ones') { const m = /^(\d+) (?:mixed|hard) problems?$/.exec(part); if (m) count += Number(m[1]); continue; }
      const f = forms[work];
      if (!f) continue;
      const m = f[0].exec(part);
      if (m) { const a = Number(m[2] || m[4] || m[5] || m[7]); const b = Number(m[3] || m[4] || m[6] || m[7]); take(m[1], a, b); continue; }
      const w = f[1].exec(part);
      if (w) whole.add(w[1]);
    }
  }
  return { nums, whole, exams, count };
}

/**
 * Each date's tasks: Map date → "task; task". `days` as stPlanDays gives them
 * (date, type, phase, planned, kept, frozen); `units` [{ name, pages,
 * problems, hard }] in the subject's order; `exams` the practice exams'
 * names; `fixed` Map date → the Tasks a day that stands holds now (a day
 * gone by, or one he changed). A study day of a phase is a Study day with
 * hours whose Phase is the phase's name. What the days that stand cover
 * counts as placed; the rest is shared by the other days by their hours.
 */
function stPlanTasks(rules, days, more = {}) {
  return new Map([...stPlanTaskLists(rules, days, more)].map(([d, l]) => [d, l.join('; ')]));
}

/** As stPlanTasks, each date's tasks as a list: Map date → [task, task], in their order. */
function stPlanTaskLists(rules, days, { units = [], exams = [], fixed = new Map(), today = '' } = {}) {
  const lines = new Map();
  const add = (date, text) => { if (text) lines.set(date, [...(lines.get(date) || []), text]); };
  const phases = (rules.phases || []).filter((p) => p.kind === 'Study' && p.work && p.start && p.end && p.start <= p.end);
  for (const ph of phases) {
    const all = days.filter((d) => d.type === 'Study' && d.planned > 0 && d.phase === ph.name && d.date >= ph.start && d.date <= ph.end);
    const stand = all.filter((d) => d.kept || d.frozen);
    // A day gone by takes no new work: what it did not get is shared by the days still to come.
    const pdays = all.filter((d) => !d.kept && !d.frozen && !(today && d.date < today));
    if (!pdays.length) continue;
    const covered = stPlanCovered(ph.work, stand.map((d) => fixed.get(d.date) || ''));
    const weights = pdays.map((d) => d.planned);
    if (ph.work === 'Read' || ph.work === 'Notes' || ph.work === 'Problems') {
      const count = (u) => Math.max(0, Math.floor(Number(ph.work === 'Problems' ? u.problems : u.pages) || 0));
      // A unit with nothing to count by takes one share of the average, and is named whole.
      const known = units.map(count).filter((n) => n > 0);
      const stand1 = known.length ? Math.max(1, Math.round(known.reduce((a, b) => a + b, 0) / known.length)) : 1;
      // What is left of each unit: runs of the numbers no standing day names, in order.
      const runs = [];
      units.forEach((u, i) => {
        const n = count(u);
        if (!n) { if (!covered.whole.has(u.name)) runs.push({ unit: i, start: 1, size: stand1, whole: true }); return; }
        const seen = covered.whole.has(u.name) ? null : covered.nums.get(u.name) || new Set();
        if (!seen) return;
        let a = 0;
        for (let p = 1; p <= n + 1; p++) {
          const free = p <= n && !seen.has(p);
          if (free && !a) a = p;
          if (!free && a) { runs.push({ unit: i, start: a, size: p - a, whole: false }); a = 0; }
        }
      });
      stPlanSpread(runs.map((r) => r.size), weights).forEach((pieces, k) => {
        for (const p of pieces) {
          const r = runs[p.item];
          const words = stPlanTaskWords(ph.work, units[r.unit].name, { from: r.start + p.from - 1, to: r.start + p.to - 1 }, r.whole);
          // A unit with no count is one task: where its share runs over a day, the next day says it goes on.
          add(pdays[k].date, r.whole && p.from > 1 ? `${words}, continued` : words);
        }
      });
    } else if (ph.work === 'Mixed' || ph.work === 'Hard Ones') {
      const total = Math.max(0, units.reduce((a, u) => a + Math.max(0, Math.floor(Number(ph.work === 'Mixed' ? u.problems : u.hard) || 0)), 0) - covered.count);
      const word = ph.work === 'Mixed' ? 'mixed' : 'hard';
      if (!total) { if (!covered.count) for (const d of pdays) add(d.date, ph.work === 'Mixed' ? 'Problems, mixed' : 'The hard ones'); continue; }
      stPlanSpread([total], weights).forEach((pieces, k) => {
        const n = pieces.reduce((a, p) => a + p.to - p.from + 1, 0);
        if (n) add(pdays[k].date, `${n} ${word} ${n === 1 ? 'problem' : 'problems'}`);
      });
    } else if (ph.work === 'Practice Exams' || ph.work === 'Quizzes') {
      // Quizzes: the coverage series, "Coverage quiz k of N" (N its Items, else 15), spread as the exams are.
      const n0 = Math.max(1, Math.floor(Number(ph.items) || ST_PLAN_QUIZZES));
      const names = ph.work === 'Quizzes' ? Array.from({ length: n0 }, (_, k) => `Coverage quiz ${k + 1} of ${n0}`) : exams;
      const left = names.filter((x) => !covered.exams.has(x));
      const m = pdays.length; const n = left.length;
      left.forEach((name, j) => {
        const k = n === 1 ? 0 : m >= n ? Math.round((j * (m - 1)) / (n - 1)) : Math.floor((j * m) / n);
        add(pdays[k].date, ph.work === 'Quizzes' ? name : `Practice exam: ${name}`);
      });
    }
  }
  return lines;
}
