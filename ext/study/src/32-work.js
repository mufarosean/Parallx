// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 32: THE WORK LOG FROM OTHER WORK — the reports read, the rows written
// ═══════════════════════════════════════════════════════════════════════════════
//
// A subject's work log (st_work_log, 21-record.js) is the one record of
// what was done; the plan's hours done are its ticked tasks. Besides a
// session's own row (27-subject-record.js) and a ticked task's (21-record.js),
// a day's work reaches it from reports:
//
//   the tools   whatever is registered with the core's work providers
//               (api.work). Study names no tool: it lists the providers and
//               reads each one's days. A tool turned off takes its provider
//               away; the rows it led to stay, and carry on when it is back.
//   reading     time with a PDF of a paper's files showing, counted here by
//               the app's clock (only Study knows which file is a paper's).
//   discussion  time in a chat he opened from a paper (Discuss in Chat on
//               Papers, or on a question of a session), counted the same
//               way; any other chat counts for nothing
//
// A ticked task's minutes come off what the sources measured of the same
// kind of work (Reading, Problems, Cards...) on that paper and day, whichever
// tool measured it: the day counts the larger of the two, so no minute is
// counted twice.
//
// One row per source, paper and local day, which grows with the day's work.
// A row he changed is his: never written again. A row he did not touch
// follows its source. Nothing is written when nothing changed. Seconds are
// counted once: a session showing counts for the session, a PDF showing
// beside the chat counts as reading.
//
// Everything here belongs to the activation: Study off, no provider is heard,
// no clock runs, nothing is written. The pure part is 16-work-model.js.

/** The core's work point and clock, or null on a host without them. */
function stWorkApi() {
  return _api && _api.work && typeof _api.work.providers === 'function' && typeof _api.work.createClock === 'function' ? _api.work : null;
}

let _stWorkTimer = 0;
let _stWorkRunning = false;
let _stWorkAgain = false;
/** A work provider → what Study hears it with. */
const _stWorkSubs = new Map();
/** Study's own seconds on their way to st_work_time, in order. */
let _stWorkKeeping = Promise.resolve();

/** Something a row depends on changed (a report, a paper, the tools that are on): follow it shortly. */
function stWorkTouch(token = stActivation()) {
  if (!stIsCurrent(token) || !stWorkApi()) return;
  clearTimeout(_stWorkTimer);
  _stWorkTimer = setTimeout(() => { void stWorkSync(token); }, 400);
}

/** Every source as it reports now: the tools' providers, then Study's own two clocks (by paper). A tool that cannot say now is left out, so its rows stay as they are. */
async function stWorkSources() {
  const work = stWorkApi();
  const out = [];
  let providers = [];
  try { providers = (work.providers() || []).filter((p) => p && typeof p.id === 'string' && p.id && typeof p.work === 'function'); } catch { providers = []; }
  for (const p of providers) {
    try { out.push({ id: `tool:${p.id}`, tool: String(p.displayName || p.id), kind: String(p.kind || ''), entries: (await p.work()) || [] }); } catch (err) { console.warn(`[Study] the work of ${p.id} could not be read:`, err && err.message); }
  }
  // Problems worked on their sheets in Study's own sessions (60-sheet-card.js).
  out.push({ id: 'study:sheets', tool: 'Study', kind: 'Problems', own: true, entries: await stSheetWorkReport() });
  const own = await db.all('SELECT day, subject_id, unit_row, kind, seconds FROM st_work_time WHERE seconds > 0');
  // Reading and discussion, and whatever kind of work a session's bar counted that nothing else measures (74-start.js).
  // A kind stays listed when its seconds were taken back to nothing, so its row of today is brought down too (stWorkGone).
  const kinds = await db.all('SELECT DISTINCT kind FROM st_work_time');
  for (const kind of [...new Set([ST_WORK_READING, ST_WORK_DISCUSSION, ...kinds.map((r) => String(r.kind))])]) {
    out.push({ id: `study:${kind.toLowerCase()}`, tool: 'Study', kind, own: true, entries: own.filter((r) => r.kind === kind).map((r) => ({ day: r.day, subjectId: Number(r.subject_id), unitRow: String(r.unit_row), minutes: Number(r.seconds) / 60, items: 0 })) });
  }
  return out;
}

/** The tasks of a subject's plans that are ticked, by the kind of work their row in the log has, as the sources' time of that kind is lessened by them: [{ day, unit, kind, minutes }]. */
async function stWorkTicks(subjectId) {
  // A task whose quiz ran here was measured by that quiz, not by a tool (stStudiedByDay).
  // A task tied to no paper is of the paper its title names (as Start finds its guide): its tick takes the reading of that paper's guide, too.
  const rows = await db.all('SELECT t.kind, t.title, t.date, t.done_on, t.minutes_planned, t.minutes_done, p.name FROM st_tasks t JOIN st_plans pl ON pl.id = t.plan_id LEFT JOIN st_papers p ON p.id = t.paper_id WHERE pl.subject_id = ? AND t.done_at > 0 AND NOT EXISTS (SELECT 1 FROM st_sessions s WHERE s.work_key = \'task:\' || t.id AND s.src = \'\')', [Number(subjectId) || 0]);
  // The time a task's quiz spent on sheets is in the task's minutes: it comes off the sheets' own, paper by paper and day by day.
  const onSheets = await db.all("SELECT t.id, t.minutes_done AS done, w.day, p.name, SUM(w.seconds) AS s FROM st_tasks t JOIN st_plans pl ON pl.id = t.plan_id JOIN st_sessions q ON q.work_key = 'task:' || t.id JOIN st_sheet_time w ON w.session_id = q.id AND w.src = '' JOIN st_questions x ON x.id = w.question_id JOIN st_papers p ON p.id = x.paper_id WHERE pl.subject_id = ? AND t.done_at > 0 GROUP BY t.id, w.day, p.id ORDER BY t.id, w.day", [subjectId]);
  const room = new Map(onSheets.map((r) => [r.id, r.done === null ? Infinity : Number(r.done) || 0]));
  const quizzed = onSheets.map((r) => { const minutes = Math.min(room.get(r.id), (Number(r.s) || 0) / 60); room.set(r.id, room.get(r.id) - minutes); return { day: r.day, unit: r.name, kind: 'Problems', minutes }; });
  const named = (title) => { const at = stTodayTarget(title); return (at && at.unit) || ''; };
  return [...quizzed, ...rows.map((r) => ({ day: r.done_on || r.date, unit: r.name || named(r.title), kind: ST_REC_KIND_WORDS[r.kind] || 'Tasks', minutes: r.minutes_done === null || r.minutes_done === undefined ? Number(r.minutes_planned) || 0 : Number(r.minutes_done) || 0 }))];
}

/** Make one subject's work log say what the sources say, paper by paper; returns how many rows were written. */
async function stWorkSyncSubject(subject, sources) {
  const papers = await stRecPapers(subject.id, { removed: true });
  const units = papers.map((p) => ({ name: p.name, rowId: String(p.id), also: p.alsoCalled }));
  if (!units.length) return 0;
  const ticks = await stWorkTicks(subject.id);
  // Seconds still kept by the Units row a paper came from (not re-keyed yet, 21-record-import.js) count for that paper:
  // dropped, the paper's row of today would be brought down to nothing.
  const bySrc = new Map(papers.filter((p) => p.srcRow).map((p) => [p.srcRow, String(p.id)]));
  const ofPaper = (e) => (bySrc.has(e.unitRow) ? { ...e, unitRow: bySrc.get(e.unitRow) } : e);
  const mine = (s) => (s.own ? s.entries.filter((e) => e.subjectId === Number(subject.id)).map(ofPaper) : s.entries);
  const logged = await db.all("SELECT source, paper_id, day, his FROM st_work_log WHERE subject_id = ? AND slot = '' AND (source LIKE 'tool:%' OR source LIKE 'study:%')", [subject.id]);
  const recs = new Map(logged.map((r) => [`${r.source}\u0000${r.paper_id}\u0000${r.day}`, { his: !!r.his }]));
  // A ticked task's minutes come off what the sources measured of its kind of work on its paper and day (stWorkTicksLeft):
  // the day counts the larger of the two. A row so brought to nothing is written as nothing when it is in the log, else not made.
  const all = [];
  for (const s of sources) all.push(...stWorkWanted(s, mine(s), units));
  const wanted = stWorkTicksLeft(all, ticks, units).filter((w) => w.minutes > 0 || w.items > 0 || recs.has(w.key));
  // What a source reported earlier today and reports no more (time taken back for idleness) is brought down to nothing.
  wanted.push(...stWorkGone(sources, recs, wanted, units, stPlanToday()));
  let written = 0;
  for (const w of wanted) {
    const r = await stRecLogUpsert({ subjectId: subject.id, paperId: Number(w.unitRow) || 0, day: w.day, source: w.source, slot: '', kind: w.kind, tool: w.tool, minutes: w.minutes, items: w.items, right: w.right, origin: 'App' }, { quiet: true });
    if (r === 'added' || r === 'updated') written += 1;
  }
  return written;
}

/** Every subject's work log follows the sources, one run at a time; a touch during a run asks for one more. */
async function stWorkSync(token = stActivation()) {
  if (!stIsCurrent(token) || !stWorkApi()) return;
  if (_stWorkRunning) { _stWorkAgain = true; return; }
  _stWorkRunning = true;
  try {
    do {
      _stWorkAgain = false;
      await _stWorkKeeping;
      const sources = await stWorkSources();
      let written = 0;
      for (const subject of await stListSubjects()) {
        if (!stIsCurrent(token)) return;
        try { written += await stWorkSyncSubject(subject, sources); } catch (err) {
          if (stIsStopped(err) || !stIsCurrent(token)) return;
          console.warn(`[Study] ${subject.name}: its work log could not follow the day's work:`, err && err.message);
        }
      }
      if (written && stIsCurrent(token)) stRecordChanged('log');
    } while (_stWorkAgain && stIsCurrent(token));
  } catch (err) {
    if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] the day\'s work could not be read:', err && err.message);
  } finally {
    _stWorkRunning = false;
  }
}

/** Hear the providers that are registered now, and stop hearing the ones that went. */
function stWorkHear(context, token) {
  const work = stWorkApi();
  if (!work || !stIsCurrent(token)) return;
  let listed = [];
  try { listed = (work.providers() || []).filter((p) => p && typeof p.onDidChange === 'function'); } catch { listed = []; }
  for (const [p, sub] of [..._stWorkSubs]) { if (!listed.includes(p)) { sub.dispose(); _stWorkSubs.delete(p); } }
  for (const p of listed) {
    if (_stWorkSubs.has(p)) continue;
    let raw = null;
    try { raw = p.onDidChange(() => stWorkTouch(token)); } catch { raw = null; }
    _stWorkSubs.set(p, stOwn(context, token, { dispose() { try { if (raw && typeof raw.dispose === 'function') raw.dispose(); } catch { /* the provider's own */ } } }));
  }
  stWorkTouch(token);
}

// ── Study's own clocks: reading and discussion ──────────────────────────────

/** When a session's tab, and a paper's PDF, was last seen showing: what keeps one second from being counted twice. */
let _stSessionShownAt = 0;
let _stReadingShownAt = 0;
const stShownJust = (at) => Date.now() - at < 1500;
const stWindowShown = () => !(typeof document !== 'undefined' && typeof document.visibilityState === 'string' && document.visibilityState !== 'visible');

/** A clock's seconds kept for the paper they were counted for ('subjectId|paperId', several joined by ';'), then the rows follow. */
function stWorkKeep(kind, credits, token) {
  const rows = [];
  for (const c of credits || []) {
    if (!c || !c.seconds) continue;
    for (const part of String(c.bucket || '').split(';')) {
      const [subjectId, unitRow] = part.split('|');
      if (Number(subjectId) > 0 && unitRow) rows.push([c.day, Number(subjectId), unitRow, kind, c.seconds, c.seconds]);
    }
  }
  if (!rows.length) return;
  _stWorkKeeping = _stWorkKeeping.then(async () => {
    for (const r of rows) {
      await db.run('INSERT INTO st_work_time (day, subject_id, unit_row, kind, seconds) VALUES (?, ?, ?, ?, MAX(0, ?)) ON CONFLICT(day, subject_id, unit_row, kind) DO UPDATE SET seconds = MAX(0, seconds + ?)', r);
    }
    stWorkTouch(token);
  }).catch((err) => { if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] time not kept:', err && err.message); });
}

/** Two paths to the same file: slashes aside, and letter case aside where the path has a drive letter. */
function stWorkSamePath(a, b) {
  const x = stUnitSlashes(a);
  const y = stUnitSlashes(b);
  return /^[a-zA-Z]:\//.test(x) ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/** The papers' files as the reading clock looks for them: [{ subjectId, bucket, abs }], read again when the record changes. */
let _stReadingFiles = [];

async function stReadingFilesRead(token = stActivation()) {
  const rows = await db.all("SELECT subject_id, paper_id, path FROM st_paper_files WHERE paper_id > 0 AND path <> '' ORDER BY subject_id, paper_id, ord, id");
  if (!stIsCurrent(token)) return;
  _stReadingFiles = rows.map((r) => ({ subjectId: Number(r.subject_id), bucket: `${r.subject_id}|${r.paper_id}`, abs: stSubjectFolderPath(r.path) }));
  stReadingLook(token);
}

/**
 * The papers a PDF that is showing belongs to: for the PDF in front (the
 * active group's first, then any other group's), the first paper of each
 * subject with that file. Empty when no PDF of a paper shows.
 */
function stReadingTargets() {
  let editors = [];
  try { editors = (_api.editors && _api.editors.openEditors) || []; } catch { editors = []; }
  const shown = editors.filter((e) => e && e.isShowing && e.typeId === 'parallx.editor.pdf' && e.filePath).sort((a, b) => Number(!!b.isActive) - Number(!!a.isActive));
  const bar = stBarOver();
  _stReadingEditorId = '';
  for (const e of shown) {
    // A session over this PDF: its reading is the task's paper's, when the file is one of that paper's (a guide two papers share).
    if (bar && bar.editorId === e.id && bar.task.paperId) {
      const own = _stReadingFiles.find((f) => f.bucket.split('|')[1] === String(bar.task.paperId) && stWorkSamePath(f.abs, e.filePath));
      if (own) { _stReadingEditorId = String(e.id); return [own.bucket]; }
    }
    const hits = [];
    const seen = new Set();
    for (const f of _stReadingFiles) {
      if (seen.has(f.subjectId) || !stWorkSamePath(f.abs, e.filePath)) continue;
      seen.add(f.subjectId);
      hits.push(f.bucket);
    }
    if (hits.length) { _stReadingEditorId = String(e.id); return hits; }
  }
  return [];
}

/** The editor whose PDF the reading clock counts now ('' when none), as stReadingTargets last found it. */
let _stReadingEditorId = '';
let _stReadingClock = null;
let _stReadingTargets = [];

/** A page of a paper can be read for a long while without a key or a scroll: at least this long before the clock takes it for time away. */
const stReadingIdle = () => Math.max(30, Number((stWorkApi() || {}).idleMinutes) || 0);

/** The editors, or a paper's files, changed: the reading clock runs only while a paper's PDF is in front somewhere. */
function stReadingLook(token = stActivation()) {
  const work = stWorkApi();
  if (!work || !stIsCurrent(token)) return;
  _stReadingTargets = stReadingTargets();
  if (_stReadingTargets.length && !_stReadingClock) {
    _stReadingClock = work.createClock({
      showing: () => {
        const on = _stReadingTargets.length > 0 && stWindowShown() && !stShownJust(_stSessionShownAt) && !stBarPausedOverReading();
        if (on) _stReadingShownAt = Date.now();
        return on;
      },
      idleMinutes: stReadingIdle,
      bucket: () => _stReadingTargets.join(';'),
      credit: (credits) => stWorkKeep(ST_WORK_READING, credits, token),
    });
  } else if (!_stReadingTargets.length && _stReadingClock) {
    const clock = _stReadingClock;
    _stReadingClock = null;
    clock.dispose();
  }
}

/** The session's bar began, ended, paused or went on: what was read so far is kept for where it was read, then the clock looks again. */
function stReadingBarChanged(token = stActivation()) {
  try { if (_stReadingClock) _stReadingClock.flush(); } catch { /* gone with the host */ }
  stReadingLook(token);
}

/** A paused session's bar is over the PDF being read: paused time is not reading. Another paper's PDF beside it is read as ever. */
function stBarPausedOverReading() {
  const bar = stBarOver();
  return !!bar && bar.paused && !!_stReadingEditorId && String(bar.editorId) === _stReadingEditorId;
}

let _stChatClock = null;
/** The chat conversation that is open now and the paper it was opened from: { sessionId, bucket }, or null. */
let _stChatTarget = null;

/** The chat opened another conversation, or one was just tied to a paper: the discussion clock runs only while the chat is on one opened from a paper. */
async function stChatLook(token = stActivation()) {
  const work = stWorkApi();
  const chat = _api && _api.chat;
  if (!work || !chat || typeof chat.shownSession !== 'function' || !stIsCurrent(token)) return;
  let shown = null;
  try { shown = chat.shownSession() || null; } catch { shown = null; }
  const tie = shown && shown.id ? await db.get('SELECT subject_id, unit_row FROM st_unit_chats WHERE session_id = ?', [String(shown.id)]).catch(() => null) : null;
  if (!stIsCurrent(token)) return;
  _stChatTarget = tie ? { sessionId: String(shown.id), bucket: `${tie.subject_id}|${tie.unit_row}` } : null;
  if (_stChatTarget && !_stChatClock) {
    _stChatClock = work.createClock({
      showing: () => {
        if (!_stChatTarget || !stWindowShown() || stShownJust(_stSessionShownAt) || stShownJust(_stReadingShownAt)) return false;
        let now = null;
        try { now = chat.shownSession() || null; } catch { now = null; }
        return !!now && now.showing === true && String(now.id) === _stChatTarget.sessionId;
      },
      bucket: () => (_stChatTarget ? _stChatTarget.bucket : ''),
      credit: (credits) => stWorkKeep(ST_WORK_DISCUSSION, credits, token),
    });
  } else if (!_stChatTarget && _stChatClock) {
    const clock = _stChatClock;
    _stChatClock = null;
    clock.dispose();
  }
}

/** The conversation the chat has open now was opened from this paper: its time counts for the paper from here on. */
async function stWorkTieChat(subjectId, paperId, token = stActivation()) {
  const chat = _api && _api.chat;
  if (!stWorkApi() || !chat || typeof chat.shownSession !== 'function' || !(Number(subjectId) > 0) || !(Number(paperId) > 0)) return false;
  let shown = null;
  try { shown = chat.shownSession() || null; } catch { shown = null; }
  if (!shown || !shown.id) return false;
  await db.run('INSERT OR REPLACE INTO st_unit_chats (session_id, subject_id, unit_row, at) VALUES (?, ?, ?, ?)', [String(shown.id), Number(subjectId), String(Number(paperId)), Date.now()]);
  await stChatLook(token);
  return true;
}

/** The subject and the paper a question belongs to, when it is a question of a subject's paper. */
function stWorkUnitOfQuestion(q) {
  const m = /^subject:(\d+)$/.exec(String((q && q.providerId) || ''));
  const paperId = Number(q && q.paperId) || 0;
  return m && paperId > 0 ? { subjectId: Number(m[1]), unitRow: String(paperId) } : null;
}

/** The prompt staged in the chat for a paper: what to talk through, and from what. */
function stDiscussUnitPrompt(subjectName, unitName, material) {
  const lines = [`I want to talk through ${unitName} (${subjectName}).`, ''];
  if (material.length) lines.push(`Its material in my workspace: ${material.join('; ')}.`);
  lines.push(
    'Start by asking me what I find hardest in it, then explain from its material and what is around it in my workspace, not from memory.',
    'You can see what I got wrong with study_weak_spots and study_results; tie what you explain to those misses.',
    'End with one question that checks I have it.',
  );
  return lines.join('\n');
}

/** Discuss in Chat on a paper: the chat opens with a prompt about the paper staged, and the time in that chat counts for the paper. */
async function stCmdDiscussUnit(subjectId, paperId) {
  const paper = await stRecPaper(paperId);
  const subject = paper ? await db.get('SELECT name FROM st_subjects WHERE id = ?', [paper.subjectId]) : null;
  if (!paper || !subject) return false;
  if (!(await stChatAvailable())) {
    await _api.window.showInformationMessage('The chat is not available.');
    return false;
  }
  const material = (await stRecPaperFiles(paper.subjectId, paper.id)).map((f) => String(f.label || f.path.split('/').pop() || '')).filter(Boolean).slice(0, 12);
  await _api.commands.executeCommand('chat.stagePrompt', { text: stDiscussUnitPrompt(subject.name, paper.name, material) });
  await stWorkTieChat(paper.subjectId, paper.id).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the chat could not be tied to the paper:', err && err.message); });
  return true;
}

/** Hear the work providers, the editors and the chat for this activation. */
function registerWork(context, token = stActivation()) {
  const work = stWorkApi();
  if (!work) return;
  context.subscriptions.push(work.onDidChangeProviders(() => stWorkHear(context, token)));
  stWorkHear(context, token);
  // A paper added, renamed or given another file: the rows and the reading clock follow.
  context.subscriptions.push(onRecordChanged((what) => { if (what === 'log') return; stWorkTouch(token); void stReadingFilesRead(token); }));
  if (_api.editors && typeof _api.editors.onDidChangeOpenEditors === 'function') context.subscriptions.push(_api.editors.onDidChangeOpenEditors(() => stReadingLook(token)));
  void stReadingFilesRead(token);
  if (_api.chat && typeof _api.chat.onDidChangeShownSession === 'function') context.subscriptions.push(_api.chat.onDidChangeShownSession(() => { void stChatLook(token); }));
  void stChatLook(token);
}

/** Stop it all (deactivate): no timer left, no clock, nothing heard. */
function stWorkReset() {
  clearTimeout(_stWorkTimer);
  _stWorkTimer = 0;
  _stWorkAgain = false;
  for (const sub of _stWorkSubs.values()) sub.dispose();
  _stWorkSubs.clear();
  for (const clock of [_stReadingClock, _stChatClock]) { try { if (clock) clock.dispose(); } catch { /* gone with the host */ } }
  _stReadingClock = null;
  _stChatClock = null;
  _stReadingTargets = [];
  _stReadingFiles = [];
  _stChatTarget = null;
  _stSessionShownAt = 0;
  _stReadingShownAt = 0;
}
