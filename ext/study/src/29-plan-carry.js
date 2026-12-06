// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 29: PLANS OF BEFORE — a plan kept in canvas databases, followed until the record has it
// ═══════════════════════════════════════════════════════════════════════════════
//
// A plan is made in Study's own record now (64-new-plan.js) and drawn from
// it (66-plan.js, 61-home.js). What is here follows a plan made before that,
// which lives in a canvas page and four databases, so that the record can
// take it over (21-record-import.js); once it has, the plan is no longer
// followed here. Nothing here makes a plan.
//
// Such a plan (st_plans, migration study_006) names a canvas page under its
// subject's page and four databases under it: Plan (one row: the dates, the
// goal, the plan he follows), Week (a row per block of study time), Phases (a
// row per span of dates) and Days (a row per date, worked out). All of it goes
// through the core's door, api.canvas.databases. Whenever one of them changes,
// or the subject's Work Log does (Done), the plan is read again and Days is
// made to agree with the rules: only the cells that differ are written, all
// of them in one write (the door's updateRows), the days added or removed in
// one more. A day he changed is his (13-plan-model.js decides it from what
// Study last wrote there, st_plans.written_json): Study ticks Edited on it and
// never works it out again. A day before today is never worked out again
// either: a change of the rules applies from today on. One plan's work runs in order (a chain), and
// nothing is written while one of its databases is in the Trash or gone, or
// while its dates make no stretch. Everything running belongs to the
// activation and goes with it.

/** id → the live state of a plan: { plan, rules, days, outside, done, problem, synced, ... }. */
const _stPlans = new Map();

function stRowToPlan(row) {
  return {
    id: row.id, subjectId: row.subject_id, name: row.name, pageId: row.page_id || '',
    planDb: row.plan_db || '', weekDb: row.week_db || '', phasesDb: row.phases_db || '', daysDb: row.days_db || '',
    createdAt: row.created_at || 0, lookbackWeek: row.lookback_week || '',
  };
}

async function stListPlans() {
  return (await db.all('SELECT * FROM st_plans ORDER BY created_at, id')).map(stRowToPlan);
}

/**
 * The plans this section still works out: the ones not yet carried into
 * Study's record. A plan the record holds (imported_at) is the record's from
 * then on (21-record.js, Home): its canvas databases are no longer read,
 * followed or written.
 */
async function stListPlansFollowed() {
  return (await db.all('SELECT * FROM st_plans WHERE imported_at = 0 ORDER BY created_at, id')).map(stRowToPlan);
}

/**
 * The columns of a plan's four databases (each has its title column, "Name",
 * first), each with the width it opens at: narrow numbers and dates, so the
 * cells he types into (a block's hours, a day's hours and Edited) are on
 * screen in a tab beside the sidebar.
 */
function stPlanColumns(works = ST_PLAN_WORKS) {
  const kept = (name, width) => ({ name, type: 'number', config: { computedBy: true }, width });
  const hours = (width) => ['Floor', 'Standard', 'Stretch'].map((name) => ({ name, type: 'number', width }));
  const title = (width) => ({ name: 'Name', type: 'title', width });
  return {
    plan: [title(200), { name: 'Exam Date', type: 'date', width: 130 }, { name: 'Start Date', type: 'date', width: 130 }, { name: 'Hours Goal', type: 'number', width: 110 }, { name: 'Following', type: 'select', config: { options: ST_PLAN_PLANS }, width: 120 }],
    week: [title(240), { name: 'Days', type: 'tags', config: { options: ST_PLAN_WEEKDAYS }, width: 200 }, { name: 'Account', type: 'select', config: { options: ['Personal', 'Work'] }, width: 110 }, { name: 'From', type: 'date', width: 120 }, { name: 'Until', type: 'date', width: 120 }, ...hours(84)],
    phases: [title(240), { name: 'Kind', type: 'select', config: { options: ST_PLAN_KINDS }, width: 110 }, { name: 'Start', type: 'date', width: 120 }, { name: 'End', type: 'date', width: 120 }, { name: 'Follows', type: 'select', config: { options: ST_PLAN_FOLLOWS }, width: 130 }, { name: 'Items', type: 'number', width: 84 }, { name: 'Minutes per Item', type: 'number', width: 140 }, { name: 'Work', type: 'select', config: { options: works }, width: 130 }],
    days: [
      title(150), { name: 'Date', type: 'date', width: 110 }, { name: 'Type', type: 'select', config: { options: ST_PLAN_KINDS }, width: 100 }, { name: 'Phase', type: 'text', width: 150 },
      { name: 'Work', type: 'number', width: 66 }, { name: 'Floor', type: 'number', width: 66 }, { name: 'Standard', type: 'number', width: 84 }, { name: 'Stretch', type: 'number', width: 72 },
      kept('Planned', 80), kept('Running', 80), kept('Done', 66),
      { name: 'Edited', type: 'checkbox', width: 72 }, { name: 'Note', type: 'text', width: 200 },
      { name: 'Tasks', type: 'text', config: { computedBy: true }, width: 360 },
    ],
  };
}

/**
 * The Work a phase can be given now. Quizzes is the coverage quizzes another
 * tool makes, so it is offered only while that tool is on (its command
 * exists); a plan that already offers it keeps it.
 */
async function stPlanWorksNow() {
  let cmds = [];
  try { cmds = await _api.commands.getCommands(); } catch { cmds = []; }
  return Array.isArray(cmds) && cmds.includes('worksheet.newCoverageQuizzes') ? ST_PLAN_WORKS : ST_PLAN_WORKS.filter((w) => w !== 'Quizzes');
}


// ── Reading the plan and writing its days ───────────────────────────────────

const ST_PLAN_DBS = [['planDb', 'Plan'], ['weekDb', 'Week'], ['phasesDb', 'Phases'], ['daysDb', 'Days']];

/** Before each write: work that outlived its activation stops here. */
function stPlanLive(st) {
  if (!stIsCurrent(st.token) || _stPlans.get(st.plan.id) !== st) throw stStoppedError();
}

/**
 * Read a plan's databases and make Days agree with the rules. Nothing is
 * written while one of the four is in the Trash or gone (said in its tab),
 * or while the dates make no stretch (said as a contradiction; the days
 * stay as they are).
 */
async function stPlanSyncNow(st, { ensure = false } = {}) {
  const door = stSubjectDoor();
  if (!door) return;
  const plan = st.plan;
  const subject = await db.get('SELECT log_db FROM st_subjects WHERE id = ?', [plan.subjectId]);
  const logId = subject ? String(subject.log_db || '') : '';
  const infos = await Promise.all(ST_PLAN_DBS.map(([key]) => door.get(plan[key]).catch(() => null)));
  const gone = ST_PLAN_DBS.find((_, i) => !infos[i]);
  const trashed = ST_PLAN_DBS.find((_, i) => infos[i] && infos[i].trashed);
  if (gone || trashed) {
    st.problem = gone ? `Its ${gone[1]} database is gone, so Study cannot work the plan out. Nothing is written until it is back.`
      : `Its ${trashed[1]} database is in the Trash. Restore it and the plan follows again; nothing is written meanwhile.`;
    st.synced = true;
    return;
  }
  // The Days columns Study works out that are not there now: put back when it is time to (`fresh`, empty until
  // written again), else not read and not written (`absent`). Neither ever reads as a day he changed.
  const has = new Set((infos[3].columns || []).map((c) => String(c.name).toLowerCase()));
  const missing = stPlanColumns().days.filter((c) => c.type !== 'title' && !has.has(c.name.toLowerCase())).map((c) => c.name);
  if (ensure) {
    const cols = stPlanColumns(await stPlanWorksNow());
    for (const [key, name] of ST_PLAN_DBS) { stPlanLive(st); await door.ensureColumns(plan[key], cols[name.toLowerCase()]); }
  }
  const fresh = ensure ? missing : [];
  const absent = ensure ? [] : missing;
  const log = logId ? await door.get(logId).catch(() => null) : null;
  const [planRows, weekRows, phaseRows, dayRows, logRows] = await Promise.all([
    door.listRows(plan.planDb), door.listRows(plan.weekDb), door.listRows(plan.phasesDb), door.listRows(plan.daysDb),
    log && !log.trashed ? door.listRows(logId).catch(() => null) : null,
  ]);
  const read = stPlanRules({ plan: planRows[0] ? planRows[0].values : null, week: weekRows, phases: phaseRows });
  const done = logRows ? stPlanDoneByDate(logRows, stPlanLocalDate) : null;
  const rec = await db.get('SELECT written_json, follows_json FROM st_plans WHERE id = ?', [plan.id]);
  // The phases that follow get their dates first, so the days are worked out from the rules as they will be. The
  // record of what is about to be written goes first, with the dates before it: a write that stops half way is not
  // read as his edit. Without its Follows column nothing follows and nothing is written.
  const followsBefore = rec ? String(rec.follows_json || '{}') : '{}';
  const follow = stPlanFollow(read, stParseJson(followsBefore, {}) || {});
  const rules = follow.rules;
  if (follow.updates.length) {
    const pending = stJsonCol(follow.seen, '{}');
    if (pending !== followsBefore) { stPlanLive(st); await db.run('UPDATE st_plans SET follows_json = ? WHERE id = ?', [pending, plan.id]); }
    stPlanLive(st);
    await door.updateRows(plan.phasesDb, follow.updates);
  }
  const followsAfter = stJsonCol(stPlanFollowSettled(follow.seen), '{}');
  if (followsAfter !== followsBefore || follow.updates.length) { stPlanLive(st); await db.run('UPDATE st_plans SET follows_json = ? WHERE id = ?', [followsAfter, plan.id]); }
  const before = rec ? String(rec.written_json || '{}') : '{}';
  const prior = stParseJson(before, {}) || {};
  const placing = await stPlanPlacing(plan.subjectId, st);
  const r = stPlanReconcile({ rules, rows: dayRows, written: prior, done, absent, fresh, today: stPlanToday(), placing });
  let written = r.written;
  // Without its Date or Edited column a day cannot be told from another, or his from Study's: nothing is written.
  if (stPlanHasStretch(rules) && !absent.includes('Date') && !absent.includes('Edited')) {
    // The record of what is about to be written is kept first, with what was there before: whatever stops the
    // writes half way (Study off, the app closed, a refusal), a day as either one is still Study's, not his edit.
    const attempt = {};
    for (const [id, w] of Object.entries(written)) {
      const old = prior[id];
      const { prev: _p, ...was } = old || {};
      attempt[id] = old && !w.prev && JSON.stringify(was) !== JSON.stringify(w) ? { ...w, prev: was } : w;
    }
    const pending = stJsonCol(attempt, '{}');
    if (pending !== before && (r.removes.length || r.updates.length || r.adds.length)) { stPlanLive(st); await db.run('UPDATE st_plans SET written_json = ? WHERE id = ?', [pending, plan.id]); }
    if (r.removes.length) { stPlanLive(st); await door.removeRows(plan.daysDb, r.removes); }
    if (r.updates.length) { stPlanLive(st); await door.updateRows(plan.daysDb, r.updates); }
    if (r.adds.length) {
      stPlanLive(st);
      const made = await door.addRows(plan.daysDb, r.adds.map((a) => ({ title: a.title, values: a.values })));
      written = { ...written, ...stPlanWrittenOfAdds(r.adds, made) };
    }
    const after = stJsonCol(written, '{}');
    if (after !== before) { stPlanLive(st); await db.run('UPDATE st_plans SET written_json = ? WHERE id = ?', [after, plan.id]); }
  }
  st.problem = '';
  st.rules = rules;
  st.days = r.days;
  st.tasks = r.tasks;
  st.outside = r.outside;
  st.done = done;
  st.pace = logRows ? stPlanPace(logRows) : null;
  st.planRowId = planRows[0] ? planRows[0].pageId : '';
  st.synced = true;
}

/** Run `fn` after whatever this plan is doing; a failure does not stop what follows. */
function stPlanEnqueue(st, fn) {
  const run = () => (stIsCurrent(st.token) && _stPlans.get(st.plan.id) === st ? fn() : undefined);
  st.chain = st.chain.then(run, run);
  return st.chain;
}

/** What the tab and the sidebar show of a plan, as one key: a redraw only when it differs. */
const stPlanShownKey = (st) => JSON.stringify([st.problem, st.synced, st.rules, st.days, st.outside, st.done ? [...st.done] : null, st.pace || null, st.tasks ? [...st.tasks] : null]);

async function stPlanFlush(st) {
  if (!st.dirty && st.synced) return;
  const ensure = st.ensure;
  st.dirty = false; st.ensure = false;
  clearTimeout(st.timer);
  const shown = stPlanShownKey(st);
  try {
    await stPlanSyncNow(st, { ensure });
    st.tries = 0;
  } catch (err) {
    if (stIsStopped(err) || !stIsCurrent(st.token)) return;
    // The canvas is still starting, or a write was refused: look again shortly, and say so once.
    st.dirty = true; st.ensure = st.ensure || ensure;
    st.tries = (st.tries || 0) + 1;
    if (st.tries <= 20) st.timer = setTimeout(() => void stPlanEnqueue(st, () => stPlanFlush(st)), 1500);
    if (st.tries === 1 || st.tries === 20) console.warn(`[Study] ${st.plan.name}: the plan could not be worked out:`, err && err.message);
    if (st.tries >= 20) st.problem = 'Its databases could not be read.';
    return;
  }
  st.readAt = Date.now();
  if (stIsCurrent(st.token) && stPlanShownKey(st) !== shown) _emitDataChanged();
}

/** One of the plan's databases (or its subject's Work Log) changed: read again shortly. */
function stPlanTouched(st, kind) {
  st.dirty = true;
  st.touchedAt = Date.now();
  // A column deleted is put back with the next change of rows or cells, not under his hands.
  if (kind !== 'columns') st.ensure = true;
  clearTimeout(st.timer);
  st.timer = setTimeout(() => void stPlanEnqueue(st, () => stPlanFlush(st)), 80);
}

/** Start following a plan: hear its four databases and its subject's Work Log, and read them once. */
function stPlanWatch(context, plan, token = stActivation(), { ensure = true } = {}) {
  const door = stSubjectDoor();
  if (!door || !stIsCurrent(token)) return null;
  const old = _stPlans.get(plan.id);
  if (old) stPlanForget(old);
  const st = { plan, token, rules: null, days: [], outside: [], done: null, problem: '', synced: false, dirty: true, ensure, timer: 0, tries: 0, chain: Promise.resolve(), listeners: [], planRowId: '' };
  _stPlans.set(plan.id, st);
  const hear = (id) => { if (id) st.listeners.push(stOwn(context, token, door.onDidChange(id, (e) => { if (stIsCurrent(token) && _stPlans.get(plan.id) === st) stPlanTouched(st, e && e.kind); }))); };
  for (const [key] of ST_PLAN_DBS) hear(plan[key]);
  // What the tools report of the units (problems, the hard ones) arrives after the start: the work is placed again.
  const offProgress = bus.on('progress', () => { if (stIsCurrent(token) && _stPlans.get(plan.id) === st) stPlanTouched(st); });
  st.listeners.push({ dispose: () => stOff(offProgress) });
  // Its subject's Work Log (Done), and its Units and Materials (what the work placed on the days is made of).
  void db.get('SELECT log_db, units_db, materials_db FROM st_subjects WHERE id = ?', [plan.subjectId]).then((s) => { if (s && _stPlans.get(plan.id) === st) for (const id of [s.log_db, s.units_db, s.materials_db]) hear(String(id || '')); }).catch(() => {});
  void stPlanEnqueue(st, () => stPlanFlush(st));
  return st;
}

function stPlanForget(st) {
  clearTimeout(st.timer);
  for (const off of st.listeners) { try { off.dispose(); } catch { /* gone */ } }
  if (_stPlans.get(st.plan.id) === st) _stPlans.delete(st.plan.id);
}

/** Forget the plans of a subject Study forgets (its pages and databases stay). */
async function stForgetSubjectPlans(subjectId) {
  for (const st of [..._stPlans.values()]) if (Number(st.plan.subjectId) === Number(subjectId)) stPlanForget(st);
  for (const st of [..._stRecKept.values()]) if (Number(st.plan.subjectId) === Number(subjectId)) _stRecKept.delete(st.plan.id);
  await db.run('DELETE FROM st_plans WHERE subject_id = ?', [Number(subjectId) || 0]);
}

/** Stop following every plan (deactivate): no timer left, nothing written. */
function stPlansReset() {
  for (const st of _stPlans.values()) clearTimeout(st.timer);
  for (const h of [..._stDayTimers]) h.dispose();
  _stPlans.clear();
}

// ── What others ask of a plan ───────────────────────────────────────────────

/** Every plan Study has: the ones followed the old way and the ones the record holds (`kept`: { plan, rules: { exam } } only), each once. */
function stPlansAll() {
  return [..._stPlans.values(), ...[..._stRecKept.values()].filter((st) => !_stPlans.has(st.plan.id))];
}

/** A subject's plans, the soonest exam first; `shown` is the one whose exam has not passed and is soonest. */
function stPlansOfSubject(subjectId, today = stPlanToday()) {
  const all = stPlansAll().filter((st) => Number(st.plan.subjectId) === Number(subjectId));
  const exam = (st) => (st.rules && st.rules.exam) || '';
  all.sort((a, b) => (exam(a) || '9999') < (exam(b) || '9999') ? -1 : (exam(a) || '9999') > (exam(b) || '9999') ? 1 : a.plan.id - b.plan.id);
  const shown = all.find((st) => exam(st) && exam(st) >= today) || null;
  return { all, shown };
}

/** Follow every plan for this activation. */
function registerPlans(context, token = stActivation()) {
  if (!stSubjectDoor() || !stIsCurrent(token)) return;
  stListPlansFollowed()
    .then((plans) => {
      if (!stIsCurrent(token)) return;
      for (const plan of plans) stPlanWatch(context, plan, token);
      _emitDataChanged();
    })
    .catch((err) => { if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] plans could not be loaded:', err); });
}

// ── What a plan of before places: read from its subject's Units, while it is carried over ──

/** Page counts read from guide PDFs, by path: each guide is read once a run. */
const _stGuidePages = new Map();

async function stGuidePagesOf(path) {
  if (_stGuidePages.has(path)) return _stGuidePages.get(path);
  let n = 0;
  try {
    // The reader's own count: a guide with little text (pictures, a scan) still has its pages.
    const electron = electronBridge();
    const res = electron && electron.document && electron.document.extractText ? await electron.document.extractText(path) : null;
    n = res && !res.error ? (Number(res.metadata && res.metadata.pageCount) || (Array.isArray(res.pageTexts) ? res.pageTexts.length : 0)) : 0;
  } catch { n = 0; }
  _stGuidePages.set(path, n);
  return n;
}

/** A unit's guide in its Material: the first PDF whose name says guide or summary. */
function stUnitGuideOf(material, root) {
  return stUnitItems(material, root).find((it) => it.kind === 'file' && stMaterialExt(it.name) === 'pdf' && stMaterialPaperKind(it.name) === 'guide') || null;
}

/**
 * The plan's material: { units: [{ name, pages, problems, hard }], exams:
 * [names] }, or null when the subject cannot be read. Fills Guide Pages where
 * it is empty and the unit has a guide (one write for all), which makes the
 * plan work itself out again with the counts.
 */
async function stPlanPlacing(subjectId, st) {
  const door = stSubjectDoor();
  const row = await db.get('SELECT * FROM st_subjects WHERE id = ?', [Number(subjectId) || 0]);
  if (!door || !row) return null;
  const subject = stRowToSubject(row);
  let rows = [];
  try { rows = (await door.listRows(subject.unitsDb)) || []; } catch { return null; }
  const order = (r) => { const n = Number((r.values || {}).Order); return Number.isFinite(n) && (r.values || {}).Order !== '' && (r.values || {}).Order != null ? n : Infinity; };
  const sorted = rows.map((r, i) => ({ r, i })).filter((x) => String(x.r.title || '').trim()).sort((a, b) => (order(a.r) - order(b.r)) || (a.i - b.i)).map((x) => x.r);
  const root = stWorkspaceRoot();
  const fill = [];
  const units = [];
  // The tools' reports are read once something wants them; a plan does (they come in after, and place the work again).
  stProgressWant();
  const also = (r) => { const key = Object.keys(r.values || {}).find((k) => stSubjectSameName(k, ST_PROGRESS_ALSO)); return key ? r.values[key] : ''; };
  const progress = stProgressBuild({ units: sorted.map((r) => ({ name: String(r.title).trim(), rowId: r.pageId, also: also(r) })), questions: null, providers: stProgressProviders() });
  const poor = ST_PROGRESS_STATES.indexOf('poor');
  for (const r of sorted) {
    const v = r.values || {};
    let pages = Math.floor(Number(stPlanCell(v, 'Guide Pages')) || 0);
    if (!pages) {
      const guide = stUnitGuideOf(v[ST_UNIT_MATERIAL], root);
      const path = guide ? (guide.abs || stSubjectFolderPath(guide.rel)) : '';
      if (path) { if (st) stPlanLive(st); pages = await stGuidePagesOf(path); if (pages) fill.push({ pageId: r.pageId, values: { 'Guide Pages': pages } }); }
    }
    const name = String(r.title).trim();
    const prow = progress ? progress.rows.find((x) => stSubjectSameName(x.name, name)) : null;
    const problems = prow ? prow.kinds.filter((k) => k.kind === 'Problems') : [];
    units.push({
      name, pages,
      problems: problems.reduce((a, k) => a + k.counts.reduce((x, y) => x + y, 0), 0),
      hard: problems.reduce((a, k) => a + (k.counts[poor] || 0), 0),
    });
  }
  if (fill.length) { if (st) stPlanLive(st); await door.updateRows(subject.unitsDb, fill).catch(() => {}); }
  const exams = (await stSubjectWholeFiles(subject)).filter((f) => f.kind === 'exam').map((f) => stUnitStem(f.name));
  return { units, exams };
}
