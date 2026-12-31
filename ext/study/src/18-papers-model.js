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

/** The day beside a paper in the list: "Today", "Monday", "21 January"; "Behind since Monday" for one left behind; '' when nothing of it is planned. */
function stPaperDay(next, today) {
  if (!next) return '';
  return next.behind ? `Behind since ${stHomeDayName(next.date, today).replace(/^Yesterday$/, 'yesterday')}` : stHomeDayName(next.date, today);
}

/** The mark of where a paper stands, as the list draws it (its words are in the row's spoken name). */
const ST_PAPER_MARKS = { none: 'circle', some: 'px-circle-half', done: 'circle-check' };

/**
 * What a paper's own file is called on its door: its name without the
 * extension and without the paper's name in front ("Mack 1994 Recipe" on
 * Mack (1994) is "Recipe"); the whole of it when nothing else is left.
 */
function stPaperFileName(label, paperName) {
  const stem = stUnitStem(label).trim();
  const words = (x) => String(x || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const drop = words(paperName);
  const rest = stem.split(/\s+/);
  while (drop.length && rest.length && words(rest[0]).join('') === drop[0]) { rest.shift(); drop.shift(); }
  return (!drop.length && rest.join(' ').replace(/^[^\p{L}\p{N}]+/u, '')) || stem;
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

/** The column of an exported row that holds its paper's id (kept by Study: a row is its paper's, whatever either is called). */
const ST_EXPORT_ID = 'Paper ID';
/** The column of an exported row whose paper was removed: the row is marked, never deleted (it is his). */
const ST_EXPORT_REMOVED = 'Removed';

/**
 * What an export to a canvas database still has to do: the papers with no
 * row yet (`add`, in order), and the rows whose name, order, section or
 * mark is not the paper's (`update`: [{ pageId, title?, values }]). A row is
 * its paper's by the id it holds (`Paper ID`), so a paper renamed renames its
 * row; a row with no id yet (an export before ids) is matched once by name.
 * A removed paper's row (`removed`: the record's removed papers) is marked
 * Removed, a paper back again unmarked; no row is deleted. `rows` are the
 * database's ([{ pageId, title, values }]).
 */
function stPaperExportPlan(papers, rows, removed = []) {
  const left = (rows || []).slice();
  const idOf = (r) => Number((r.values || {})[ST_EXPORT_ID]) || 0;
  const take = (p) => {
    let at = left.findIndex((r) => idOf(r) === Number(p.id));
    if (at < 0) at = left.findIndex((r) => !idOf(r) && stSubjectSameName(String(r.title || ''), p.name));
    return at < 0 ? null : left.splice(at, 1)[0];
  };
  const add = [];
  const update = [];
  (papers || []).forEach((p, i) => {
    const r = take(p);
    const values = { Section: String(p.section || ''), Order: i + 1, [ST_EXPORT_ID]: Number(p.id) || 0 };
    if (!r) { add.push({ title: p.name, values }); return; }
    const v = r.values || {};
    const patch = {};
    for (const k of Object.keys(values)) if (String(v[k] ?? '') !== String(values[k])) patch[k] = values[k];
    if (v[ST_EXPORT_REMOVED]) patch[ST_EXPORT_REMOVED] = false;
    const renamed = !stSubjectSameName(String(r.title || ''), p.name);
    if (renamed || Object.keys(patch).length) update.push({ pageId: r.pageId, ...(renamed ? { title: p.name } : {}), values: patch });
  });
  for (const p of removed || []) {
    const r = take(p);
    if (!r) continue;
    const v = r.values || {};
    const patch = {};
    if (!v[ST_EXPORT_REMOVED]) patch[ST_EXPORT_REMOVED] = true;
    if (idOf(r) !== Number(p.id)) patch[ST_EXPORT_ID] = Number(p.id) || 0;
    if (Object.keys(patch).length) update.push({ pageId: r.pageId, values: patch });
  }
  return { add, update };
}

/** The column of an exported plan row that holds its task's id (a row is its task's by it; a row without one is his own). */
const ST_EXPORT_TASK_ID = 'Task ID';

/**
 * What an export of a plan to a canvas database still has to do, as
 * stPaperExportPlan does for papers: a task with no row yet is added (by
 * day and order, as given), a row whose title, day, paper, kind, minutes or
 * done is not the task's is brought up to date, and a row whose task is no
 * longer in the plan is marked Removed (unmarked if the task is back). A
 * row with no Task ID is his own and is left alone. `paperName(id)` gives a
 * paper's name ('' for none).
 */
function stTaskExportPlan(tasks, rows, paperName = () => '') {
  const byId = new Map();
  for (const r of rows || []) { const id = Number((r.values || {})[ST_EXPORT_TASK_ID]) || 0; if (id && !byId.has(id)) byId.set(id, r); }
  const same = (a, b) => (typeof b === 'boolean' ? !!a === b : String(a ?? '') === String(b ?? ''));
  const add = [];
  const update = [];
  for (const t of tasks || []) {
    const kind = ST_HOME_KIND_WORDS[t.kind] || ST_HOME_KIND_WORDS.other;
    const title = String(t.title || '').trim() || kind;
    const values = { Day: String(t.date || ''), Paper: String(paperName(t.paperId) || ''), Kind: kind, Minutes: Math.round(Number(t.minutesPlanned) || 0), Done: Number(t.doneAt) > 0, [ST_EXPORT_TASK_ID]: Number(t.id) || 0 };
    const r = byId.get(Number(t.id));
    if (!r) { add.push({ title, values }); continue; }
    byId.delete(Number(t.id));
    const v = r.values || {};
    const patch = {};
    for (const k of Object.keys(values)) if (!same(v[k], values[k])) patch[k] = values[k];
    if (v[ST_EXPORT_REMOVED]) patch[ST_EXPORT_REMOVED] = false;
    const renamed = String(r.title || '').trim() !== title;
    if (renamed || Object.keys(patch).length) update.push({ pageId: r.pageId, ...(renamed ? { title } : {}), values: patch });
  }
  for (const r of byId.values()) if (!(r.values || {})[ST_EXPORT_REMOVED]) update.push({ pageId: r.pageId, values: { [ST_EXPORT_REMOVED]: true } });
  return { add, update };
}
