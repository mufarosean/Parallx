// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 21: THE RECORD — Study's own tables for papers, plans, days and tasks
// ═══════════════════════════════════════════════════════════════════════════════
//
// The one place that reads and writes st_papers, st_paper_files, st_plans'
// own settings, st_plan_phases, st_plan_days, st_plan_breaks, st_tasks and
// st_work_log (migration study_014). No canvas page or database is touched
// from here. What he places stays placed: a task he adds or moves is
// placed_by 'user' and pinned, a day he sets is pinned; nothing here moves a
// task on its own. A tick is the task's own (done_at, done_on, minutes_done)
// and has one row in the work log (source 'study:tasks', slot 'task:<id>'),
// which an untick takes out again unless he changed that row (`his`).
// Every write ends in stRecordChanged, which the screens redraw on. The
// arithmetic is 18-day-model.js; `today` is always handed in (the callers
// default it to the person's local date), so nothing depends on the clock.

/** The source of a ticked task's row in the work log. */
const ST_REC_TASKS = 'study:tasks';

/** Tell whoever draws the record that it changed. */
function stRecordChanged(what = '') {
  bus.emit('record', what);
}

/** Hear the record change; returns its disposable. */
function onRecordChanged(fn) {
  return bus.on('record', fn);
}

const stRecNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const stRecMinutes = (v) => Math.max(0, Math.round(stRecNum(v) * 100) / 100);

// ── Papers ──────────────────────────────────────────────────────────────────

function stRecPaperOf(r) {
  return {
    id: r.id, subjectId: r.subject_id, name: r.name, section: r.section || '', ord: stRecNum(r.ord), weight: stRecNum(r.weight),
    guidePages: stRecNum(r.guide_pages), alsoCalled: r.also_called || '', sourceUrl: r.source_url || '', notesPageId: r.notes_page_id || '',
    removed: !!r.removed, srcRow: r.src_row || '',
  };
}

/** A subject's papers in their order; with `removed`, the ones taken out too. */
async function stRecPapers(subjectId, { removed = false } = {}) {
  const rows = await db.all(`SELECT * FROM st_papers WHERE subject_id = ?${removed ? '' : ' AND removed = 0'} ORDER BY ord, id`, [Number(subjectId) || 0]);
  return rows.map(stRecPaperOf);
}

async function stRecPaper(id) {
  const r = await db.get('SELECT * FROM st_papers WHERE id = ?', [Number(id) || 0]);
  return r ? stRecPaperOf(r) : null;
}

// ── Ties: a tool's group tied to a paper by hand (st_paper_ties, study_014) ──
//
// A row is a group of a provider's (`grp`, the provider's own key) tied to a
// paper; `by_user` 1 when he tied it ("Tie to This Paper…"). One tie per group
// in a subject: tying it to another paper moves it.

/** Every tie of the record, with its paper's subject: [{ subjectId, paperId, providerId, groupKey, byUser }]. */
async function stRecTies() {
  const rows = await db.all('SELECT t.paper_id, t.provider_id, t.grp, t.by_user, p.subject_id FROM st_paper_ties t JOIN st_papers p ON p.id = t.paper_id ORDER BY t.rowid');
  return rows.map((r) => ({ subjectId: r.subject_id, paperId: r.paper_id, providerId: String(r.provider_id), groupKey: String(r.grp), byUser: !!r.by_user }));
}

const ST_TIE_OF_SUBJECT = 'DELETE FROM st_paper_ties WHERE provider_id = ? AND grp = ? AND paper_id IN (SELECT id FROM st_papers WHERE subject_id = ?)';

/** A tool's group tied to a paper by hand: the one tie of that group in the paper's subject, made or moved here. */
async function stRecTieSet(paper, providerId, groupKey) {
  await db.runAll([
    { sql: ST_TIE_OF_SUBJECT, params: [String(providerId), String(groupKey), Number(paper.subjectId) || 0] },
    { sql: 'INSERT INTO st_paper_ties (paper_id, provider_id, grp, by_user) VALUES (?, ?, ?, 1)', params: [Number(paper.id) || 0, String(providerId), String(groupKey)] },
  ]);
}

/** A group's tie in a subject taken away: its name decides its paper again. */
async function stRecTieClear(subjectId, providerId, groupKey) {
  await db.run(ST_TIE_OF_SUBJECT, [String(providerId), String(groupKey), Number(subjectId) || 0]);
}

/** The paper of a subject called `name` (as names are compared everywhere: case, dots and dashes aside), or null. */
async function stRecPaperByName(subjectId, name) {
  if (!String(name || '').trim()) return null;
  return (await stRecPapers(subjectId, { removed: true })).find((p) => stSubjectSameName(p.name, name)) || null;
}

/**
 * Take one paper in from an import row ({ srcRow, name, section, ord, weight,
 * guidePages, alsoCalled, sourceUrl, notesPageId }): the paper of that
 * source row, else the one of that name not yet tied to a row, else a new
 * one. Only what differs is written. Returns { id, changed }.
 */
async function stRecPaperUpsert(subjectId, row) {
  const sid = Number(subjectId) || 0;
  const name = String(row.name || '').trim();
  const src = String(row.srcRow || '');
  if (!sid || !name) return { id: 0, changed: false };
  const all = await db.all('SELECT * FROM st_papers WHERE subject_id = ?', [sid]);
  const have = (src && all.find((p) => p.src_row === src)) || all.find((p) => !p.src_row && stSubjectSameName(p.name, name)) || (!src && all.find((p) => stSubjectSameName(p.name, name))) || null;
  const want = {
    name, section: String(row.section ?? ''), ord: stRecNum(row.ord), weight: stRecNum(row.weight), guide_pages: Math.max(0, Math.floor(stRecNum(row.guidePages))),
    also_called: String(row.alsoCalled ?? ''), source_url: String(row.sourceUrl ?? ''), notes_page_id: String(row.notesPageId ?? ''), removed: 0, src_row: src || (have ? have.src_row : ''),
  };
  if (!have) {
    const res = await db.run(
      'INSERT INTO st_papers (subject_id, name, section, ord, weight, guide_pages, also_called, source_url, notes_page_id, removed, src_row, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)',
      [sid, want.name, want.section, want.ord, want.weight, want.guide_pages, want.also_called, want.source_url, want.notes_page_id, want.src_row, stNow()],
    );
    return { id: Number(res.lastInsertRowid), changed: true };
  }
  // What the row does not say is left as the record has it (a page count read earlier, a notes page found before).
  if (!('guidePages' in row) || !want.guide_pages) want.guide_pages = have.guide_pages;
  if (!('notesPageId' in row)) want.notes_page_id = have.notes_page_id;
  const cols = Object.keys(want).filter((k) => String(want[k]) !== String(have[k]));
  if (!cols.length) return { id: have.id, changed: false };
  await db.run(`UPDATE st_papers SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...cols.map((k) => want[k]), have.id]);
  return { id: have.id, changed: true };
}

/** Mark the papers of a subject whose source rows are gone as removed (kept, not deleted); `keep` are the source rows still there. Returns how many changed. */
async function stRecPapersRemovedExcept(subjectId, keep) {
  const still = new Set(keep);
  const gone = (await db.all("SELECT id, src_row FROM st_papers WHERE subject_id = ? AND removed = 0 AND src_row <> ''", [Number(subjectId) || 0])).filter((p) => !still.has(p.src_row));
  if (gone.length) await db.runAll(gone.map((p) => ({ sql: 'UPDATE st_papers SET removed = 1 WHERE id = ?', params: [p.id] })));
  return gone.length;
}

function stRecFileOf(r) {
  return { id: r.id, subjectId: r.subject_id, paperId: r.paper_id, kind: r.kind, path: r.path || '', pageId: r.page_id || '', label: r.label || '', pages: stRecNum(r.pages), pageReached: stRecNum(r.page_reached), ord: stRecNum(r.ord) };
}

/** The files and pages of a paper (`paperId` 0: of the whole exam), in order. */
async function stRecPaperFiles(subjectId, paperId = 0) {
  return (await db.all('SELECT * FROM st_paper_files WHERE subject_id = ? AND paper_id = ? ORDER BY ord, id', [Number(subjectId) || 0, Number(paperId) || 0])).map(stRecFileOf);
}

/** Every file and page of a subject's papers (and of the whole exam, paper 0), by paper: a Map of paper id → files. */
async function stRecFilesOfSubject(subjectId) {
  const out = new Map();
  for (const r of await db.all('SELECT * FROM st_paper_files WHERE subject_id = ? ORDER BY ord, id', [Number(subjectId) || 0])) {
    const f = stRecFileOf(r);
    if (!out.has(f.paperId)) out.set(f.paperId, []);
    out.get(f.paperId).push(f);
  }
  return out;
}

/**
 * Make a paper's files what `files` says ([{ kind, path, pageId, label,
 * pages }], in order): new ones added, gone ones taken out, a file that
 * stays keeps the page he reached. Only what differs is written; returns
 * whether anything was.
 */
async function stRecPaperFilesSet(subjectId, paperId, files) {
  const sid = Number(subjectId) || 0; const pid = Number(paperId) || 0;
  const have = await db.all('SELECT * FROM st_paper_files WHERE subject_id = ? AND paper_id = ?', [sid, pid]);
  const key = (path, page) => `${path}\u0000${page}`;
  const byKey = new Map(have.map((f) => [key(f.path, f.page_id), f]));
  const ops = [];
  const seen = new Set();
  (files || []).forEach((f, i) => {
    const path = String(f.path || ''); const page = String(f.pageId || '');
    const k = key(path, page);
    if ((!path && !page) || seen.has(k)) return;
    seen.add(k);
    const was = byKey.get(k);
    const want = { kind: String(f.kind || 'other'), label: String(f.label || ''), pages: Math.max(0, Math.floor(stRecNum(f.pages))), ord: i };
    if (!was) { ops.push({ sql: 'INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', params: [sid, pid, want.kind, path, page, want.label, want.pages, want.ord] }); return; }
    if (!want.pages) want.pages = was.pages;
    if (was.kind !== want.kind || was.label !== want.label || Number(was.pages) !== want.pages || Number(was.ord) !== want.ord) ops.push({ sql: 'UPDATE st_paper_files SET kind = ?, label = ?, pages = ?, ord = ? WHERE id = ?', params: [want.kind, want.label, want.pages, want.ord, was.id] });
  });
  for (const f of have) if (!seen.has(key(f.path, f.page_id))) ops.push({ sql: 'DELETE FROM st_paper_files WHERE id = ?', params: [f.id] });
  if (ops.length) await db.runAll(ops);
  return ops.length > 0;
}

/**
 * The page he reached in a file (the Study bar keeps the page its editor
 * reports): the furthest, so a session that lands earlier (opened at the
 * task's first page, or gone back a few pages) never lowers it, and the Guide
 * door opens where he stopped.
 */
async function stRecFileReached(fileId, page) {
  const at = Math.max(0, Math.floor(stRecNum(page)));
  const res = await db.run('UPDATE st_paper_files SET page_reached = ? WHERE id = ? AND page_reached < ?', [at, Number(fileId) || 0, at]);
  if (res && res.changes) stRecordChanged('files');
}

// ── The person's day ────────────────────────────────────────────────────────

/** The person's date today, from this machine's clock in its own zone. */
function stPlanToday() {
  const n = new Date();
  const p = (v) => String(v).padStart(2, '0');
  return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`;
}

/** What waits for the next local day (stAtEachNewDay): all of it stops with Study (stPlansReset). */
const _stDayTimers = new Set();

/**
 * Call `fn` each time the person's local date changes (today's row and the
 * days left move at midnight). The wait is to just after the next local
 * midnight, and never more than an hour, so a clock or a time zone that
 * changes, or a machine asleep over midnight, is caught within the hour; it
 * fires only when the date has really changed. Returns its disposable.
 */
function stAtEachNewDay(fn) {
  let day = stPlanToday();
  let timer = 0;
  /** The computer slept over midnight, or the clock was moved: the first look or press after it is on the new day. */
  const look = () => { const now = stPlanToday(); if (now === day || !_stDayTimers.has(handle)) return; day = now; try { fn(); } catch (err) { console.warn('[Study] a redraw for the new day failed:', err && err.message); } };
  // A press is let finish first: a page drawn again under the pointer would swallow it.
  const later = () => { setTimeout(look, 300); };
  const on = typeof window !== 'undefined' && typeof document !== 'undefined' ? [[window, 'focus', look], [document, 'visibilitychange', look], [document, 'click', later]] : [];
  for (const [t, e, f] of on) t.addEventListener(e, f, true);
  const handle = { dispose() { clearTimeout(timer); _stDayTimers.delete(handle); for (const [t, e, f] of on) t.removeEventListener(e, f, true); } };
  const arm = () => {
    const n = new Date();
    const midnight = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 1).getTime();
    timer = setTimeout(() => {
      if (!_stDayTimers.has(handle)) return;
      const now = stPlanToday();
      if (now !== day) { day = now; try { fn(); } catch (err) { console.warn('[Study] a redraw for the new day failed:', err && err.message); } }
      arm();
    }, Math.min(3600000, Math.max(1000, midnight - n.getTime())));
  };
  _stDayTimers.add(handle);
  arm();
  return handle;
}

/** The person's date of a moment written with a zone ("…Z", "…+02:00"). */
function stPlanLocalDate(raw) {
  const t = new Date(raw);
  if (Number.isNaN(t.getTime())) return '';
  const p = (v) => String(v).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
}

// ── Plans ───────────────────────────────────────────────────────────────────

/** A plan with its settings, phases, breaks and the days he set, as 18-day-model.js reads it; null when there is none. */
async function stRecPlan(planId) {
  const id = Number(planId) || 0;
  const r = await db.get('SELECT * FROM st_plans WHERE id = ?', [id]);
  if (!r) return null;
  const [phases, breaks, days, waits] = await Promise.all([
    db.all('SELECT * FROM st_plan_phases WHERE plan_id = ? ORDER BY ord, id', [id]),
    db.all('SELECT * FROM st_plan_breaks WHERE plan_id = ? ORDER BY start_date, id', [id]),
    db.all('SELECT * FROM st_plan_days WHERE plan_id = ?', [id]),
    db.get("SELECT COUNT(*) AS n FROM st_tasks WHERE plan_id = ? AND date = '' AND done_at = 0 AND placed_by = 'study'", [id]),
  ]);
  const phase = (p) => ({ id: p.id, name: p.name, work: p.work || '', start: p.start_date, end: p.end_date, items: stRecNum(p.items), ord: stRecNum(p.ord), pick: p.pick_json ? stParseJson(p.pick_json, null) : null, perDay: stRecNum(p.per_day),
    rule: p.rule_json ? stPhaseRuleOf(stParseJson(p.rule_json, null)) : null, skips: p.skips_json ? stParseJson(p.skips_json, []) || [] : [] });
  return {
    id: r.id, subjectId: r.subject_id, name: r.name, start: r.start_date || '', exam: r.exam_date || '', hoursWeek: stRecNum(r.hours_week),
    studyDays: stParseJson(r.study_days_json, {}) || {}, paperOrder: stParseJson(r.paper_order_json, []) || [], timeoffSource: r.timeoff_source || '',
    importedAt: stRecNum(r.imported_at), createdAt: stRecNum(r.created_at),
    // Hours that change from a day on, versions of his hours and the one he is on, and his pace.
    hoursFrom: stHoursFromOf(stParseJson(r.hours_from_json, [])), versions: stVersionsOf(stParseJson(r.versions_json, [])), version: r.version || '', pace: stPaceOf(stParseJson(r.pace_json, null)),
    phases: phases.filter((p) => p.start_date).map(phase), waits: stRecNum(waits && waits.n),
    // His breaks, then the all-day events of the calendar he chose, as last read (71-calendar.js): never written to the record.
    breaks: [...breaks.map((b) => ({ id: b.id, name: b.name || '', start: b.start_date, end: b.end_date, source: b.source || 'user', sourceRef: b.source_ref || '' })),
      ...stCalBreaksOf(r.timeoff_source || '', r.start_date || '', r.exam_date || '')],
    days: new Map(days.map((d) => [d.date, { hours: d.hours === null || d.hours === undefined ? null : stRecNum(d.hours), off: !!d.off, paperId: stRecNum(d.paper_id), pinned: !!d.pinned, catchUp: !!d.catch_up }])),
  };
}

/** Every plan the record holds (one that has its dates), the soonest exam first. */
async function stRecPlans() {
  const rows = await db.all("SELECT id FROM st_plans WHERE start_date <> '' AND exam_date <> '' ORDER BY exam_date, id");
  const out = [];
  for (const r of rows) { const p = await stRecPlan(r.id); if (p) out.push(p); }
  // A new plan takes the place of the subject's one still running; the older (`replaced`) stays in the record, last.
  const today = stPlanToday();
  for (const p of out) p.replaced = p.exam >= today && out.some((q) => q.id > p.id && Number(q.subjectId) === Number(p.subjectId) && q.exam >= today);
  return [...out.filter((p) => !p.replaced), ...out.filter((p) => p.replaced)];
}

/**
 * The plans the record holds, as last read: id → { plan: { id, subjectId,
 * name }, rules: { exam }, kept: true }, in the shape 29-plans.js gives a
 * plan it follows, for what is asked without waiting (a tab's name, the
 * column's row, a menu). stRecKeptRead brings it up to date.
 */
const _stRecKept = new Map();

/** Read the plans the record holds into _stRecKept; resolves whether anything differs. */
async function stRecKeptRead() {
  const rows = await db.all("SELECT id, subject_id, name, exam_date FROM st_plans WHERE imported_at > 0 AND start_date <> '' AND exam_date <> '' ORDER BY exam_date, id");
  const next = rows.map((r) => ({ plan: { id: Number(r.id), subjectId: Number(r.subject_id) || 0, name: String(r.name || '') }, rules: { exam: String(r.exam_date) }, kept: true }));
  if (JSON.stringify(next) === JSON.stringify([..._stRecKept.values()])) return false;
  _stRecKept.clear();
  for (const st of next) _stRecKept.set(st.plan.id, st);
  return true;
}

/** The plan of a subject to show on `today`: the soonest whose exam has not passed, else the last one; null with none. */
async function stRecPlanOfSubject(subjectId, today) {
  const mine = (await stRecPlans()).filter((p) => Number(p.subjectId) === Number(subjectId));
  return mine.find((p) => p.exam >= today) || mine[mine.length - 1] || null;
}

/** What a day of a plan comes to (stDayEffective), read now. */
async function stRecDay(planId, date) {
  const plan = await stRecPlan(planId);
  return plan ? stDayEffective(plan, date) : null;
}

/**
 * Set a day as his: its hours (`hours`; null leaves the week rule's), off or
 * not, a paper put on it (`paperId`). What is not named stays as the day had
 * it. The day is pinned: no replan changes it.
 */
async function stRecDaySet(planId, date, change = {}) {
  const id = Number(planId) || 0;
  if (!id || !stPlanDateOf(date)) return false;
  // Only a day of the plan has hours to set: not the exam's day, nor one outside the plan.
  const plan = await stRecPlan(id);
  if (!plan || stDayRefusal(plan, date, '', { past: false })) return false;
  const was = await db.get('SELECT * FROM st_plan_days WHERE plan_id = ? AND date = ?', [id, date]);
  const hours = 'hours' in change ? (change.hours === null || change.hours === undefined ? null : stPlanHours(change.hours)) : was ? was.hours : null;
  const off = 'off' in change ? (change.off ? 1 : 0) : 'hours' in change && hours > 0 ? 0 : was ? was.off : 0;
  const paper = 'paperId' in change ? Number(change.paperId) || 0 : was ? was.paper_id : 0;
  await db.run('INSERT OR REPLACE INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned) VALUES (?, ?, ?, ?, ?, 1)', [id, date, hours, off, paper]);
  stRecordChanged('days');
  return true;
}

/** Give a day back to the week rule: what he set on it goes. */
async function stRecDayClear(planId, date) {
  await db.run('DELETE FROM st_plan_days WHERE plan_id = ? AND date = ?', [Number(planId) || 0, String(date)]);
  stRecordChanged('days');
}

/**
 * Day Off, pressed: a day with hours becomes a day off (his, pinned), with
 * its own hours kept under it; pressed again it has its hours back (the ones
 * he set, else the week rule's), or, on a day the rule or a break gives no
 * hours, the `hours` handed in (2 when none are). Returns the day as it now
 * is (stDayEffective), or null when the plan is gone.
 */
async function stRecDayOffToggle(planId, date, hours = 2) {
  const plan = await stRecPlan(planId);
  if (!plan || !stPlanDateOf(date) || stDayRefusal(plan, date, '', { past: false })) return null;
  const eff = stDayEffective(plan, date);
  const own = plan.days.get(date) || null;
  if (!eff.off) await stRecDaySet(plan.id, date, { off: true });
  else if (own && own.off) {
    const under = stDayEffective({ ...plan, days: new Map([...plan.days].map(([d, v]) => (d === date ? [d, { ...v, off: false }] : [d, v]))) }, date);
    // Nothing of his left on the day once it is on again: the row goes, and the week rule has the day back.
    if (under.hours > 0 && (own.hours === null || own.hours === undefined) && !own.paperId) await stRecDayClear(plan.id, date);
    else await stRecDaySet(plan.id, date, under.hours > 0 ? { off: false } : { off: false, hours: stPlanHours(hours) || 2 });
  } else await stRecDaySet(plan.id, date, { off: false, hours: stPlanHours(hours) || 2 });
  return stRecDay(plan.id, date);
}

// ── Tasks ───────────────────────────────────────────────────────────────────

function stRecTaskOf(r) {
  return {
    id: r.id, planId: r.plan_id, date: r.date, paperId: stRecNum(r.paper_id), kind: r.kind, title: r.title || '',
    from: stRecNum(r.target_from), to: stRecNum(r.target_to), count: stRecNum(r.target_count),
    minutesPlanned: stRecNum(r.minutes_planned), minutesDone: r.minutes_done === null || r.minutes_done === undefined ? null : stRecNum(r.minutes_done),
    doneAt: stRecNum(r.done_at), doneOn: r.done_on || '', ord: stRecNum(r.ord), placedBy: r.placed_by || 'study', pinned: !!r.pinned,
    carriedFrom: r.carried_from || '', phaseId: stRecNum(r.phase_id), legacyKey: r.legacy_key || '', tag: r.target_tag || '', series: r.series || '',
  };
}

async function stRecTask(id) {
  const r = await db.get('SELECT * FROM st_tasks WHERE id = ?', [Number(id) || 0]);
  return r ? stRecTaskOf(r) : null;
}

/** The tasks of one day of a plan, in their order. */
async function stRecTasks(planId, date) {
  return (await db.all('SELECT * FROM st_tasks WHERE plan_id = ? AND date = ? ORDER BY ord, id', [Number(planId) || 0, String(date)])).map(stRecTaskOf);
}

/** The tasks of a plan from `from` to `to` (both days in; either left out: no bound), by day and order. */
async function stRecTasksBetween(planId, from = '', to = '') {
  return (await db.all('SELECT * FROM st_tasks WHERE plan_id = ? AND date >= ? AND date <= ? ORDER BY date, ord, id', [Number(planId) || 0, from || '0000-00-00', to || '9999-99-99'])).map(stRecTaskOf);
}

/** The tasks there was no time for before the exam: they have no day (19-tight-model.js). */
async function stRecWaiting(planId) {
  return (await db.all("SELECT * FROM st_tasks WHERE plan_id = ? AND date = '' AND done_at = 0 ORDER BY ord, id", [Number(planId) || 0])).map(stRecTaskOf);
}

/** Every task of a plan, those with no day at the end. */
const stRecAllTasks = async (planId) => [...(await stRecTasksBetween(planId)), ...(await stRecWaiting(planId))];

/** The tasks left undone from the days before `today`: not dropped, not moved, oldest first. */
async function stRecCarried(planId, today) {
  // Once the exam's day has come nothing is left to finish.
  const plan = await db.get('SELECT exam_date FROM st_plans WHERE id = ?', [Number(planId) || 0]);
  if (plan && plan.exam_date && String(today) >= plan.exam_date) return [];
  const rows = await db.all('SELECT * FROM st_tasks WHERE plan_id = ? AND date < ? AND date > \'\' AND done_at = 0 ORDER BY date, ord, id', [Number(planId) || 0, String(today)]);
  return stDayCarried(rows.map(stRecTaskOf), today);
}

const stRecKind = (kind) => (ST_TASK_KINDS.includes(String(kind)) ? String(kind) : 'other');

/** The statement that puts a task last in a day (stRecTaskAdd, and a task put on many days at once). */
function stRecTaskInsert(planId, date, task, by) {
  const mine = by !== 'study';
  return {
    sql: 'INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, ord, placed_by, pinned, phase_id, target_tag, series, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(ord), 0) + 1 FROM st_tasks WHERE plan_id = ? AND date = ?), ?, ?, ?, ?, ?, ?)',
    params: [Number(planId), date, Number(task.paperId) || 0, stRecKind(task.kind), String(task.title).trim(), Math.floor(stRecNum(task.from)), Math.floor(stRecNum(task.to)), Math.floor(stRecNum(task.count)), stRecMinutes(task.minutes), Number(planId), date, mine ? 'user' : 'study', mine ? 1 : 0, Number(task.phaseId) || 0, String(task.tag || '').trim(), String(task.series || ''), stNow()],
  };
}

/**
 * Add Task: a task he names on a day, last in it. `task` is { title, kind,
 * paperId, minutes, from, to, count, tag }. His, so placed_by 'user' and pinned
 * (`by: 'study'` is for the plan placing work: not pinned). Returns the task.
 */
async function stRecTaskAdd(planId, date, task = {}, { by = 'user' } = {}) {
  const id = Number(planId) || 0;
  const title = String(task.title || '').trim();
  if (!id || !stPlanDateOf(date) || !title) return null;
  const row = stRecTaskInsert(id, date, { ...task, title }, by);
  const res = await db.run(row.sql, row.params);
  stRecordChanged('tasks');
  return stRecTask(res.lastInsertRowid);
}

/**
 * Change a task's words, kind, paper or minutes ({ title, kind, paperId,
 * minutes }; only what is named). The minutes of a ticked task are what it
 * took (its work-log row follows); of one not ticked, what it is planned at.
 */
async function stRecTaskUpdate(id, change = {}) {
  const t = await stRecTask(id);
  if (!t) return null;
  const set = []; const params = [];
  if ('title' in change && String(change.title || '').trim()) { set.push('title = ?'); params.push(String(change.title).trim()); }
  if ('kind' in change) { set.push('kind = ?'); params.push(stRecKind(change.kind)); }
  if ('paperId' in change) { set.push('paper_id = ?'); params.push(Number(change.paperId) || 0); }
  const minutes = 'minutes' in change && Number.isFinite(Number(change.minutes)) && Number(change.minutes) >= 0 ? stRecMinutes(change.minutes) : null;
  if (minutes !== null) { set.push(t.doneAt ? 'minutes_done = ?' : 'minutes_planned = ?'); params.push(minutes); }
  if (!set.length) return t;
  await db.run(`UPDATE st_tasks SET ${set.join(', ')}, updated_at = ? WHERE id = ?`, [...params, stNow(), t.id]);
  const now = await stRecTask(t.id);
  if (now.doneAt) await stRecTaskLog(now);
  stRecordChanged('tasks');
  return now;
}

/** The subject a task's plan is of (0 when the plan is gone). */
async function stRecSubjectOfPlan(planId) {
  const r = await db.get('SELECT subject_id FROM st_plans WHERE id = ?', [Number(planId) || 0]);
  return r ? Number(r.subject_id) || 0 : 0;
}

/** What a task's work is called in the work log. */
const ST_REC_KIND_WORDS = { read: 'Reading', notes: 'Notes', questions: 'Questions', campaign: 'Problems', problems: 'Problems', mixed: 'Problems', hard: 'Problems', new: 'Problems', starred: 'Problems', due: 'Problems', cards: 'Cards', exam: 'Practice Exam', quiz: 'Quiz', other: 'Tasks' };

/**
 * A ticked task's row in the work log, made to say what the task says now:
 * its minutes, on the day it was ticked. A row he changed (`his`) stands and
 * no second one is made.
 */
async function stRecTaskLog(task) {
  const sid = await stRecSubjectOfPlan(task.planId);
  if (!sid) return;
  const slot = `task:${task.id}`;
  const day = task.doneOn || task.date;
  await db.runAll([
    { sql: 'DELETE FROM st_work_log WHERE subject_id = ? AND source = ? AND slot = ? AND his = 0', params: [sid, ST_REC_TASKS, slot] },
    {
      sql: 'INSERT INTO st_work_log (subject_id, paper_id, day, source, slot, kind, tool, minutes, items, origin) SELECT ?, ?, ?, ?, ?, ?, ?, ?, 0, ? WHERE NOT EXISTS (SELECT 1 FROM st_work_log WHERE subject_id = ? AND source = ? AND slot = ?)',
      params: [sid, task.paperId, day, ST_REC_TASKS, slot, ST_REC_KIND_WORDS[task.kind] || 'Tasks', 'Study', stDayMinutesOf(task), 'App', sid, ST_REC_TASKS, slot],
    },
  ]);
}

/**
 * Tick a task: done now, on `today`, taking `minutes` (left out: what it
 * took before, else what it was planned at). Its minutes show in the work
 * log. Ticking a ticked task changes nothing.
 */
async function stRecTaskTick(id, { today = stPlanToday(), minutes = null } = {}) {
  const t = await stRecTask(id);
  if (!t) return null;
  if (t.doneAt) return t;
  const took = minutes !== null && Number.isFinite(Number(minutes)) && Number(minutes) >= 0 ? stRecMinutes(minutes) : t.minutesDone !== null ? t.minutesDone : t.minutesPlanned;
  // One with no day (Did Not Fit) was done today: it is on today's list from then on.
  await db.run("UPDATE st_tasks SET done_at = ?, done_on = ?, minutes_done = ?, updated_at = ?, date = CASE WHEN date = '' THEN ? ELSE date END WHERE id = ?", [stNow() || 1, String(today), took, stNow(), String(today), t.id]);
  const now = await stRecTask(t.id);
  await stRecTaskLog(now);
  stRecordChanged('tasks');
  return now;
}

/** Untick a task: not done, and its row leaves the work log unless he changed that row. */
async function stRecTaskUntick(id) {
  const t = await stRecTask(id);
  if (!t) return null;
  if (!t.doneAt) return t;
  const sid = await stRecSubjectOfPlan(t.planId);
  await db.runAll([
    { sql: "UPDATE st_tasks SET done_at = 0, done_on = '', minutes_done = NULL, updated_at = ? WHERE id = ?", params: [stNow(), t.id] },
    { sql: 'DELETE FROM st_work_log WHERE subject_id = ? AND source = ? AND slot = ? AND his = 0', params: [sid, ST_REC_TASKS, `task:${t.id}`] },
  ]);
  stRecordChanged('tasks');
  return stRecTask(t.id);
}

/** Tick when not ticked, untick when ticked. */
async function stRecTaskToggle(id, { today = stPlanToday() } = {}) {
  const t = await stRecTask(id);
  if (!t) return null;
  return t.doneAt ? stRecTaskUntick(id) : stRecTaskTick(id, { today });
}

/** Put a task at place `to` (0 first) among its day's tasks. His order, so the task is pinned. */
async function stRecTaskReorder(id, to) {
  const t = await stRecTask(id);
  if (!t) return false;
  const ords = stDayReorder(await stRecTasks(t.planId, t.date), t.id, to);
  if (!ords.length) return false;
  const at = stNow();
  await db.runAll([
    ...ords.map((o) => ({ sql: 'UPDATE st_tasks SET ord = ?, updated_at = ? WHERE id = ?', params: [o.ord, at, o.id] })),
    { sql: "UPDATE st_tasks SET placed_by = 'user', pinned = 1 WHERE id = ?", params: [t.id] },
  ]);
  stRecordChanged('tasks');
  return true;
}

/** Move a task one place up (`by` -1) or down (+1) in its day; false at the end of the list. */
async function stRecTaskMoveBy(id, by) {
  const t = await stRecTask(id);
  if (!t) return false;
  const list = stDayOrdered(await stRecTasks(t.planId, t.date));
  const at = list.findIndex((x) => x.id === t.id) + (Number(by) < 0 ? -1 : 1);
  if (at < 0 || at >= list.length) return false;
  return stRecTaskReorder(id, at);
}

/** A waiting task put on `date`, in two: what the day holds of it (an hour at least, on a day off too) and what goes on waiting. */
function stRecSplitOf(plan, t, date) {
  if (t.date || t.placedBy !== 'study') return [null, null];
  return stPhaseSplit({ ...t, minutes: t.minutesPlanned }, Math.max(60, stDayEffective(plan, date).hours * 60), plan.phases.find((p) => p.id === t.phaseId) || { rule: null });
}

/**
 * Work that had no day can be more than one holds: the day he puts it on
 * takes what its hours hold, and the rest goes on waiting in a row of its
 * own (`legacy_key` split:<id>, so that taking the move back makes them one
 * again). The statements; none when the day holds it all.
 */
async function stRecSplitOps(t, date) {
  const plan = t.date ? null : await stRecPlan(t.planId);
  if (!plan) return [];
  const [now, rest] = stRecSplitOf(plan, t, date);
  if (!now || !rest) return [];
  const row = await db.get('SELECT * FROM st_tasks WHERE id = ?', [t.id]);
  const as = (x) => ({ title: x.title, target_from: x.from || 0, target_to: x.to || 0, target_count: x.count || 0, minutes_planned: stLayMinutes(x.minutes) });
  const other = { ...row, ...as(rest), legacy_key: `split:${t.id}` }; delete other.id;
  const k = Object.keys(other); const mine = as(now);
  return [
    { sql: `INSERT INTO st_tasks (${k.join(', ')}) VALUES (${stPlaceholders(k)})`, params: k.map((x) => other[x]) },
    { sql: `UPDATE st_tasks SET ${Object.keys(mine).map((x) => `${x} = ?`).join(', ')} WHERE id = ?`, params: [...Object.values(mine), t.id] },
  ];
}

/**
 * Move a task to another day, last in it. He placed it: placed_by 'user',
 * pinned, and the day it came from kept in carried_from (the first day it
 * was on; moved back there, it is no longer carried).
 */
async function stRecTaskMove(id, toDate) {
  const t = await stRecTask(id);
  const to = stPlanDateOf(toDate);
  if (!t || !to || to === t.date) return t || null;
  const origin = t.carriedFrom || t.date;
  const split = await stRecSplitOps(t, to);
  await db.runAll([...split, {
    sql: "UPDATE st_tasks SET date = ?, placed_by = 'user', pinned = 1, carried_from = ?, ord = (SELECT COALESCE(MAX(ord), 0) + 1 FROM st_tasks WHERE plan_id = ? AND date = ?), updated_at = ? WHERE id = ?",
    params: [to, origin === to ? '' : origin, t.planId, to, stNow(), t.id],
  }]);
  stRecordChanged('tasks');
  return stRecTask(t.id);
}

/** Undo of a move: the task on the day, in the place and with the marks (who placed it, pinned, carried from) of `was`, its st_tasks row before; what he changed since stays. */
async function stRecTaskMoveBack(was) {
  const rest = await db.get('SELECT id FROM st_tasks WHERE legacy_key = ? AND plan_id = ? AND done_at = 0', [`split:${was.id}`, was.plan_id]);
  const whole = rest ? ['title', 'target_from', 'target_to', 'target_count', 'minutes_planned'] : [];
  const cols = ['date', 'ord', 'placed_by', 'pinned', 'carried_from', ...whole];
  await db.runAll([
    ...(rest ? [{ sql: 'DELETE FROM st_tasks WHERE id = ?', params: [rest.id] }] : []),
    { sql: `UPDATE st_tasks SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, params: [...cols.map((c) => was[c]), stNow(), was.id] },
  ]);
  stRecordChanged('tasks');
}

/** Remove a task, and its work-log row unless he changed that row. */
async function stRecTaskRemove(id) {
  const t = await stRecTask(id);
  if (!t) return false;
  const sid = await stRecSubjectOfPlan(t.planId);
  await db.runAll([
    ...(await stPhaseSkipOps(t)),
    { sql: 'DELETE FROM st_tasks WHERE id = ?', params: [t.id] },
    { sql: 'DELETE FROM st_work_log WHERE subject_id = ? AND source = ? AND slot = ? AND his = 0', params: [sid, ST_REC_TASKS, `task:${t.id}`] },
  ]);
  stRecordChanged('tasks');
  return true;
}

/**
 * A task as its rows are, to put back exactly after Remove: { task (its
 * st_tasks row, every column), log (its st_work_log rows) }, or null when
 * there is no such task.
 */
async function stRecTaskKeep(id) {
  const task = await db.get('SELECT * FROM st_tasks WHERE id = ?', [Number(id) || 0]);
  if (!task) return null;
  const sid = await stRecSubjectOfPlan(task.plan_id);
  return { task, log: await db.all('SELECT * FROM st_work_log WHERE subject_id = ? AND source = ? AND slot = ?', [sid, ST_REC_TASKS, `task:${task.id}`]) };
}

/**
 * Put a removed task back as it was (what stRecTaskKeep read): the same
 * place, order, minutes, range, who placed it, pinned, where it was carried
 * from, its tick, and its work-log rows, none of them twice (a row of his
 * that stayed through Remove is not doubled). Resolves the task, or null
 * when its plan is gone.
 */
async function stRecTaskRestore(kept) {
  if (!kept || !kept.task) return null;
  const row = { ...kept.task };
  if (!(await db.get('SELECT id FROM st_plans WHERE id = ?', [row.plan_id]))) return null;
  // Its own id again unless a task made meanwhile has it.
  if (await db.get('SELECT id FROM st_tasks WHERE id = ?', [row.id])) delete row.id;
  const cols = Object.keys(row);
  const res = await db.run(`INSERT INTO st_tasks (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((k) => row[k]));
  const id = row.id || Number(res.lastInsertRowid);
  const slot = `task:${id}`;
  const ops = await stPhaseSkipOps(stRecTaskOf(kept.task), true);
  for (const l of kept.log || []) {
    const { id: _was, ...rest } = { ...l, slot };
    const lc = Object.keys(rest);
    ops.push({
      sql: `INSERT INTO st_work_log (${lc.join(', ')}) SELECT ${lc.map(() => '?').join(', ')} WHERE NOT EXISTS (SELECT 1 FROM st_work_log WHERE subject_id = ? AND source = ? AND slot = ?)`,
      params: [...lc.map((k) => rest[k]), rest.subject_id, rest.source, slot],
    });
  }
  // A row of his that stayed through Remove under the old id follows the task.
  if (id !== kept.task.id) ops.unshift({ sql: 'UPDATE OR IGNORE st_work_log SET slot = ? WHERE source = ? AND slot = ?', params: [slot, ST_REC_TASKS, `task:${kept.task.id}`] });
  if (ops.length) await db.runAll(ops);
  stRecordChanged('tasks');
  return stRecTask(id);
}

// ── The work log ────────────────────────────────────────────────────────────

function stRecLogOf(r) {
  return { id: r.id, subjectId: r.subject_id, paperId: stRecNum(r.paper_id), day: r.day, source: r.source, slot: r.slot || '', kind: r.kind || '', tool: r.tool || '', minutes: stRecNum(r.minutes), items: stRecNum(r.items), right: r.right_n === null || r.right_n === undefined ? null : stRecNum(r.right_n), origin: r.origin || '', his: !!r.his, srcRow: r.src_row || '' };
}

/** A subject's work-log rows from `from` to `to` (both days in; left out: no bound), oldest first. */
async function stRecLog(subjectId, { from = '', to = '' } = {}) {
  return (await db.all('SELECT * FROM st_work_log WHERE subject_id = ? AND day >= ? AND day <= ? ORDER BY day, id', [Number(subjectId) || 0, from || '0000-00-00', to || '9999-99-99'])).map(stRecLogOf);
}

/**
 * Write one row of the work log, by its key (subject, source, paper, slot,
 * day): made when there is none, brought to `entry` when there is, left as
 * it is when it is his. `entry` is { subjectId, paperId, day, source, slot,
 * kind, tool, minutes, items, right, origin, his, srcRow }. Returns 'added',
 * 'updated', 'same' or 'his'.
 */
async function stRecLogUpsert(entry, { quiet = false } = {}) {
  const e = {
    subject_id: Number(entry.subjectId) || 0, paper_id: Number(entry.paperId) || 0, day: String(entry.day || ''), source: String(entry.source || ''), slot: String(entry.slot || ''),
    kind: String(entry.kind || ''), tool: String(entry.tool || ''), minutes: stRecMinutes(entry.minutes), items: Math.max(0, Math.floor(stRecNum(entry.items))),
    right_n: entry.right === null || entry.right === undefined ? null : Math.max(0, Math.floor(stRecNum(entry.right))), origin: String(entry.origin || 'App'), his: entry.his ? 1 : 0, src_row: String(entry.srcRow || ''),
  };
  if (!e.subject_id || !e.source || !stPlanDateOf(e.day)) return 'same';
  const was = await db.get('SELECT * FROM st_work_log WHERE subject_id = ? AND source = ? AND paper_id = ? AND slot = ? AND day = ?', [e.subject_id, e.source, e.paper_id, e.slot, e.day]);
  if (!was) {
    await db.run('INSERT INTO st_work_log (subject_id, paper_id, day, source, slot, kind, tool, minutes, items, right_n, origin, his, src_row) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [e.subject_id, e.paper_id, e.day, e.source, e.slot, e.kind, e.tool, e.minutes, e.items, e.right_n, e.origin, e.his, e.src_row]);
    if (!quiet) stRecordChanged('log');
    return 'added';
  }
  if (was.his && !e.his) return 'his';
  const cols = ['kind', 'tool', 'minutes', 'items', 'right_n', 'origin', 'his', 'src_row'].filter((k) => String(was[k]) !== String(e[k]));
  if (!cols.length) return 'same';
  await db.run(`UPDATE st_work_log SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...cols.map((k) => e[k]), was.id]);
  if (!quiet) stRecordChanged('log');
  return 'updated';
}

/** Take a row out of the work log by its key ({ subjectId, source, slot, day? }), unless it is his. Returns how many went. */
async function stRecLogRemove({ subjectId, source, slot = '', day = '' }) {
  const res = await db.run(`DELETE FROM st_work_log WHERE subject_id = ? AND source = ? AND slot = ? AND his = 0${day ? ' AND day = ?' : ''}`, [Number(subjectId) || 0, String(source), String(slot), ...(day ? [String(day)] : [])]);
  if (res.changes) stRecordChanged('log');
  return Number(res.changes) || 0;
}

/** He changed a work-log row's minutes: the row is his from then on. */
async function stRecLogSetMinutes(id, minutes) {
  await db.run('UPDATE st_work_log SET minutes = ?, his = 1 WHERE id = ?', [stRecMinutes(minutes), Number(id) || 0]);
  stRecordChanged('log');
}

// ── What the screens ask ────────────────────────────────────────────────────

/** "So far" for a plan (stDaySoFar): papers done of the subject's, hours studied of the plan's, tasks done of all. */
async function stRecSoFar(planId) {
  const plan = await stRecPlan(planId);
  if (!plan) return null;
  plan.studied = await stRecStudied(plan);
  return { ...stDaySoFar(plan, await stRecPapers(plan.subjectId), await stRecAllTasks(plan.id), stPlanToday()), xp: await stRecXp() };
}

/** The minutes studied by day for a plan (stStudiedByDay), from its subject's work log. */
async function stRecStudied(plan) {
  const sid = Number(plan && plan.subjectId) || 0;
  const [log, tasks, quizzes] = await Promise.all([
    stRecLog(sid), db.all('SELECT id FROM st_tasks WHERE plan_id = ? AND done_at > 0', [Number(plan && plan.id) || 0]),
    db.all("SELECT id, work_key FROM st_sessions WHERE work_key LIKE 'task:%'"),
  ]);
  return stStudiedByDay(log, { start: (plan && plan.start) || '', exam: (plan && plan.exam) || '', taskIds: new Set(tasks.map((t) => Number(t.id))), taskOfQuiz: new Map(quizzes.map((q) => [Number(q.id), Number(q.work_key.slice(5)) || 0])) });
}

/** All the XP (stXpOf); null when it cannot be read. */
async function stRecXp() {
  try {
    await stRewardsEarned();
    const subjects = await db.all('SELECT id FROM st_subjects');
    const marks = await db.all("SELECT i.question_id AS questionId, m.result AS result, i.answered_at AS at FROM st_subject_marks m JOIN st_session_items i ON i.id = m.item_id JOIN st_questions q ON q.id = i.question_id WHERE q.format <> 'sheet'");
    // One paper in two subjects (two sittings) is one piece of work in both their logs; and what was worked in Study is counted by its record, not by its log.
    const names = new Map((await db.all('SELECT id, name FROM st_papers')).map((r) => [Number(r.id), stSubjectFold(r.name)]));
    const once = new Map();
    for (const s of subjects) for (const r of await stRecLog(s.id)) {
      if (r.source === 'study:sheets') continue;
      const key = /^(tool|study):/.test(String(r.source)) && !r.slot ? `${r.source}|${r.day}|${r.kind}|${names.get(Number(r.paperId)) || r.paperId}` : `row:${s.id}|${r.id}`;
      const had = once.get(key);
      if (!had || Number(r.items) > Number(had.items)) once.set(key, r);
    }
    const logs = [...once.values()];
    // A day full in two plans of a subject is one full day.
    const full = new Set();
    for (const plan of await stRecPlans()) for (const day of stXpFullDays(await stRecStudied(plan), plan)) full.add(`${plan.subjectId}|${day}`);
    return stXpOf({ sheet: await stSheetXp(), logged: stXpLogged(logs, 'problems', 'items'), cards: stXpLogged(logs, 'cards', 'right'), turned: stXpTurned(marks), fullDays: full.size });
  } catch (err) {
    if (!stIsStopped(err)) console.warn('[Study] the XP could not be read:', err && err.message);
    return null;
  }
}

/** "X of Y h this week" for a plan on `today` (stDayHoursThisWeek). */
async function stRecHoursThisWeek(planId, today = stPlanToday()) {
  const plan = await stRecPlan(planId);
  if (!plan) return null;
  plan.studied = await stRecStudied(plan);
  return stDayHoursThisWeek(plan, [], today);
}

/** What the import came to: [{ key, state, note, at }] ('subject:<id>' and 'plan:<id>'; state 'done' or 'partial'). */
async function stRecImportStates() {
  return db.all('SELECT key, state, note, at FROM st_import ORDER BY key');
}

/**
 * What the record holds of subjects and plans Study no longer has (Remove
 * Subject forgets its plans) goes too. Returns whether anything went.
 */
async function stRecSweep() {
  const orphan = await db.get(
    'SELECT (SELECT COUNT(*) FROM st_tasks WHERE plan_id NOT IN (SELECT id FROM st_plans)) + (SELECT COUNT(*) FROM st_papers WHERE subject_id NOT IN (SELECT id FROM st_subjects)) + (SELECT COUNT(*) FROM st_plan_phases WHERE plan_id NOT IN (SELECT id FROM st_plans)) + (SELECT COUNT(*) FROM st_work_log WHERE subject_id NOT IN (SELECT id FROM st_subjects)) AS n',
  );
  if (!orphan || !orphan.n) return false;
  const plans = 'plan_id NOT IN (SELECT id FROM st_plans)';
  const subjects = 'subject_id NOT IN (SELECT id FROM st_subjects)';
  await db.runAll([
    ...['st_tasks', 'st_plan_phases', 'st_plan_days', 'st_plan_breaks', 'st_plan_undo'].map((t) => ({ sql: `DELETE FROM ${t} WHERE ${plans}`, params: [] })),
    { sql: 'DELETE FROM st_paper_ties WHERE paper_id IN (SELECT id FROM st_papers WHERE subject_id NOT IN (SELECT id FROM st_subjects))', params: [] },
    ...['st_papers', 'st_paper_files', 'st_work_log'].map((t) => ({ sql: `DELETE FROM ${t} WHERE ${subjects}`, params: [] })),
    { sql: "DELETE FROM st_import WHERE (key LIKE 'plan:%' AND CAST(substr(key, 6) AS INTEGER) NOT IN (SELECT id FROM st_plans)) OR (key LIKE 'subject:%' AND CAST(substr(key, 9) AS INTEGER) NOT IN (SELECT id FROM st_subjects))", params: [] },
  ]);
  stRecordChanged('sweep');
  return true;
}
