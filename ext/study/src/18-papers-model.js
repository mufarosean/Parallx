// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 18p: PAPERS, THE MODEL — where a paper stands, when it is planned,
// its section, its place in the order, what an export still lacks
// ═══════════════════════════════════════════════════════════════════════════════
//
// The pure part of Papers (62-papers.js). A paper stands where the plan's
// tasks say, counted as Home's "So far" counts them (stDaySoFar): no task of
// it ticked, not started; some, in progress; the plan gives it tasks and
// every one is ticked, done. Dates are the person's local days, 'YYYY-MM-DD'.

/** Where a paper stands from the plan's tasks: { state: 'none' | 'some' | 'done', n, done, words }. */
function stPaperStanding(paperId, tasks) {
  const id = Number(paperId) || 0;
  const mine = (tasks || []).filter((t) => id && Number(t.paperId) === id);
  const done = mine.filter(stDayTaskDone).length;
  const state = mine.length > 0 && done === mine.length ? 'done' : done > 0 ? 'some' : 'none';
  return { state, n: mine.length, done, words: ST_PAPER_STANDING_WORDS[state] };
}

/** A standing in words, as a person reads it beside the paper. */
const ST_PAPER_STANDING_WORDS = { none: 'Not started', some: 'In progress', done: 'Done' };

/**
 * When a paper is planned next: the first day, from `today` on, a task of it
 * not yet ticked lies on; else the first day of one left behind (not ticked,
 * before today). Returns { date, behind } or null when nothing of it is left.
 */
function stPaperNext(paperId, tasks, today) {
  const id = Number(paperId) || 0;
  const open = (tasks || []).filter((t) => id && Number(t.paperId) === id && !stDayTaskDone(t) && stPlanDateOf(t.date)).map((t) => t.date).sort();
  if (!open.length) return null;
  const ahead = open.find((d) => d >= today);
  return ahead ? { date: ahead, behind: false } : { date: open[0], behind: true };
}

/** A day as Papers says it: "today", "tomorrow", its weekday within six days ahead, else "Tuesday 15 December". */
function stPaperDayWords(date, today) {
  if (!stPlanDateOf(date) || !stPlanDateOf(today)) return '';
  const by = stPlanDaysBetween(today, date);
  if (by === 0) return 'today';
  if (by === 1) return 'tomorrow';
  if (by > 1 && by < 7) return ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(date)];
  return stHomeDate(date, { weekday: true });
}

/** What a paper's row says after its name: "Not started · today", "Done", "In progress · behind since Tue 1 Dec". */
function stPaperLine(standing, next, today) {
  const parts = [standing.words];
  if (next) parts.push(next.behind ? `behind since ${stPaperDayWords(next.date, today)}` : stPaperDayWords(next.date, today));
  return parts.filter(Boolean).join(' · ');
}

/**
 * The papers under their sections, in the record's order: [{ section,
 * papers }], a section where its first paper is; papers of no section are a
 * group of their own with section ''. A section's papers stay together in
 * the order they are found.
 */
function stPaperSections(papers) {
  const out = [];
  for (const p of papers || []) {
    const name = String(p.section || '').trim();
    let g = out.find((x) => stSubjectSameName(x.section, name));
    if (!g) { g = { section: name, papers: [] }; out.push(g); }
    g.papers.push(p);
  }
  return out;
}

/**
 * A section's papers with one moved from place `from` to place `to` (0
 * first): the places they take keep the order values the section had, so
 * the other sections stay where they are. Returns [{ id, ord }] for each
 * paper whose order changes; [] when nothing moves.
 */
function stPaperReorder(sectionPapers, from, to) {
  const list = (sectionPapers || []).slice();
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return [];
  const ords = list.map((p) => Number(p.ord) || 0).sort((a, b) => a - b);
  // Two papers on one value would keep no order between them: spread them first.
  for (let i = 1; i < ords.length; i++) if (ords[i] <= ords[i - 1]) ords[i] = ords[i - 1] + 1;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  return list.map((p, i) => ({ id: p.id, ord: ords[i] })).filter((x) => {
    const was = (sectionPapers || []).find((p) => p.id === x.id);
    return !was || Number(was.ord) !== x.ord;
  });
}

/** The order value for a paper added at the end of the subject. */
function stPaperOrdAfter(papers) {
  return (papers || []).reduce((m, p) => Math.max(m, Number(p.ord) || 0), 0) + 1;
}

/**
 * What an export to a canvas database still has to do: the papers with no
 * row of their name yet (`add`, in order), and the rows whose order or
 * section is not the paper's (`update`: [{ pageId, values }]). `rows` are the
 * database's ([{ pageId, title, values }]). A paper is one row: a name found
 * twice is matched once.
 */
function stPaperExportPlan(papers, rows) {
  const left = (rows || []).slice();
  const add = [];
  const update = [];
  (papers || []).forEach((p, i) => {
    const at = left.findIndex((r) => stSubjectSameName(String(r.title || ''), p.name));
    const values = { Section: String(p.section || ''), Order: i + 1 };
    if (at < 0) { add.push({ title: p.name, values }); return; }
    const [r] = left.splice(at, 1);
    const v = r.values || {};
    if (String(v.Section ?? '') !== values.Section || Number(v.Order) !== values.Order) update.push({ pageId: r.pageId, values });
  });
  return { add, update };
}
