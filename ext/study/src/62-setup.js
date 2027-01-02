// ═══════════════════════════════════════════════════════════════════════════
// SECTION 62s: SETTING UP A SUBJECT — one form: its folder, its dates and
// hours, what was found for each paper, and Create
// ═══════════════════════════════════════════════════════════════════════════
//
// New Subject… asks what only he knows (the folder, the days, the hours) and
// finds the rest: the papers the files name (or the syllabus lists, once his
// model has read it), each paper's guide, source and notes page, the
// workbooks of problems, the practice exams, his database of questions. Only a
// file it cannot place is asked about. Create makes the subject, brings the
// problems and questions in, and lays the plan; with no exam date there is no
// plan yet. Nothing he has is written to.

/** Everything a folder holds for a subject, read now: { folder, files, papers, placed, notes: Map(paper name -> page id), exams, workbooks }. */
async function stSetupRead(folder, known, moves = [], syllabus = null, dirs = {}) {
  const roots = [folder, dirs.guides, dirs.source].filter(Boolean);
  const files = roots.length ? await stWorkspaceFilesUnder([...new Set(roots)]) : [];
  const papers = syllabus ? stSyllabusPapers(syllabus) : stSetupPapers(files, known, dirs);
  const placed = stMaterialsPlace(files, papers, dirs);
  for (const m of moves) { const f = stMaterialsAll(placed).find((x) => x.rel === m.rel); if (f) stMaterialsMove(placed, f, m.paper, m.kind); }
  // Only a document he could read is asked about; a stray sheet or note is left where it is.
  placed.loose = placed.loose.filter((f) => ['pdf', 'docx', 'xlsx', 'xlsm', 'xls'].includes(stMaterialExt(f.name)));
  const notes = new Map();
  const pages = (await stUnitCandidates().catch(() => [])).filter((c) => c.item.kind === 'page');
  for (const p of papers) {
    const was = known.find((k) => k.notesPageId && stProgressFold(k.name) === stProgressFold(p.name));
    const hits = was ? [] : pages.filter((c) => stSetupIsNotes(c.label, p.name));
    const id = was ? was.notesPageId : hits.length ? String((hits.find((c) => stProgressFold(c.label) === stProgressFold(p.name)) || hits[0]).item.id) : '';
    if (id) notes.set(p.name, id);
  }
  return { folder, files, papers, placed, notes, dirs };
}

/** The questions and problems there are for these papers before anything is made: Map(paper name -> { questions, problems }), and those of no paper. */
async function stSetupCounts(papers, databaseId, mapping, books = []) {
  const out = new Map(papers.map((p) => [p.name, { questions: 0, problems: 0 }]));
  const units = papers.map((p) => ({ name: p.name, also: '' }));
  const add = (label, key, n) => { const at = stProgressMatch(units, [{ label }]).matched.findIndex((m) => m.length); if (at >= 0) out.get(papers[at].name)[key] += n; };
  for (const r of await db.all("SELECT s.grp_label AS label, COUNT(*) AS n FROM st_sheets s JOIN st_questions q ON q.id = s.question_id WHERE q.hidden = 0 AND s.source <> 'exam' GROUP BY s.grp_label")) add(String(r.label || ''), 'problems', Number(r.n) || 0);
  // A workbook read in again replaces its own problems: the larger of the two is what there will be.
  const fromBooks = new Map();
  for (const g of books) { const at = stProgressMatch(units, [{ label: g.label }]).matched.findIndex((m) => m.length); if (at >= 0) fromBooks.set(papers[at].name, (fromBooks.get(papers[at].name) || 0) + g.n); }
  for (const [name, n] of fromBooks) out.get(name).problems = Math.max(out.get(name).problems, n);
  const door = databaseId ? stSubjectDoor() : null;
  const column = mapping && mapping.unit;
  if (door && column) for (const row of (await Promise.resolve(door.listRows(databaseId)).catch(() => [])) || []) for (const name of stSubjectUnitNames((row.values || {})[column], null)) add(name, 'questions', 1);
  return out;
}

/** The folders of the workspace, three levels down, as paths from its root (a few hundred at most), in name order. */
async function stWorkspaceFolders() {
  const folders = (_api.workspace && _api.workspace.workspaceFolders) || [];
  const fs = _api.workspace && _api.workspace.fs;
  if (!folders.length || !fs || typeof fs.readdir !== 'function') return [];
  const found = [];
  let level = [{ uri: String(folders[0].uri).replace(/\/$/, ''), rel: '' }];
  for (let depth = 0; depth < 3 && level.length && found.length < 300; depth++) {
    const next = [];
    const listings = await Promise.all(level.map((d) => fs.readdir(d.uri).catch(() => [])));
    listings.forEach((entries, i) => {
      for (const ent of entries || []) {
        const name = String((ent && ent.name) || '');
        if (!ent || ent.type !== ST_FS_DIRECTORY || !name || name.startsWith('.') || name === 'node_modules') continue;
        const rel = level[i].rel ? `${level[i].rel}/${name}` : name;
        found.push(rel);
        next.push({ uri: `${level[i].uri}/${name}`, rel });
      }
    });
    level = next;
  }
  return found.slice(0, 300).sort((x, y) => x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }));
}

/** The workbooks of a folder: problems, a cookbook, practice exams on sheets. */
const stSetupBooks = (found) => [...found.placed.whole.workbook, ...found.placed.whole.cookbook, ...found.placed.whole.exam].filter((f) => ['xlsx', 'xlsm', 'xls'].includes(stMaterialExt(f.name)));

/** The New Subject dialog on screen, or null. */
let _stSetup = null;
const stSetupClose = () => { const s = _stSetup; _stSetup = null; if (s) s.dialog.close(); };

async function stSetupAsk(filled = {}) {
  stSetupClose();
  const ui = _api.ui;
  const ask = { subjectId: 0, dialog: null, fields: {}, inputs: {}, days: {}, off: [], offSeq: 0, order: [], reorder: null, why: null, busy: false, update: () => {}, say: () => {}, moves: [], syllabus: null, found: null, seq: 0, questions: '', mapping: null, named: false };
  const own = [];
  ask.dialog = ui.showDialog({
    id: 'study.subject', title: 'New Subject', form: true, wide: true,
    primary: { label: 'Create', command: 'study.newSubject', args: ['confirm'] },
    onClose: () => { if (_stSetup === ask) _stSetup = null; if (ask.token) ask.token.cancelled = true; if (ask.reorder) ask.reorder.dispose(); for (const r of ask.off) r.dispose(); for (const d of own) { try { d.dispose(); } catch { /* gone */ } } },
  });
  _stSetup = ask;
  const body = ask.dialog.body;
  const block = (parent, className, more = {}) => ui.createBlock(parent, more.tag || 'div', { className, ...(more.text !== undefined ? { text: more.text } : {}), ...(more.attrs ? { attrs: more.attrs } : {}) });
  const said = block(body, 'st-sr', { attrs: { role: 'status', 'aria-live': 'polite' } });
  ask.say = (w) => { said.textContent = ''; setTimeout(() => { said.textContent = w; }, 30); };
  const form = block(body, 'st-ask__form');
  const row = (label) => { const r = block(form, 'st-camp__row'); block(r, 'st-ask__label', { tag: 'span', text: label, attrs: { 'aria-hidden': 'true' } }); return block(r, 'st-camp__cell'); };

  const [folders, everything, known, databases, last] = await Promise.all([stWorkspaceFolders(), stWorkspaceFilesUnder([''], 6, 4000), stSetupKnown(), stSetupDatabases(), db.get("SELECT study_days_json FROM st_plans WHERE study_days_json <> '{}' ORDER BY created_at DESC, id DESC LIMIT 1")]);
  if (_stSetup !== ask) return false;
  const first = String(filled.folder || '') || stSetupFolderOf(everything);
  if (first && !folders.includes(first)) folders.push(first);
  ask.folder = first;
  // The folders that hold only guides, and only sources, are found; he can point elsewhere.
  const dirsIn = (folder) => stSetupDirsOf(folder ? everything.filter((f) => stMaterialIn(f, folder)) : []);
  ask.dirs = dirsIn(first);
  const dirSel = {};
  const folderSel = ui.createDropdown(row('Folder'), { id: 'study.subject.folder', ariaLabel: 'Folder', selected: first, items: [{ value: '', label: folders.length ? 'Choose a folder' : 'No folders yet' }, ...folders.map((f) => ({ value: f, label: f }))], onChange: (v) => { ask.folder = v; ask.dirs = dirsIn(v); dirSel.guides.value = ask.dirs.guides; dirSel.source.value = ask.dirs.source; ask.moves = []; ask.ordered = false; ask.syllabus = null; void read(); } });
  own.push(folderSel);
  for (const [key, label] of [['guides', 'Study guides'], ['source', 'Source papers']]) {
    dirSel[key] = stFolderChoice(row(label), { id: `study.subject.${key}`, label, value: ask.dirs[key], folders, onChange: (v) => { if (ask.dirs[key] === v) return; ask.dirs = { ...ask.dirs, [key]: v }; void read(); } });
    own.push(dirSel[key]);
  }
  const name = ui.createInput(row('Name'), { id: 'study.subject.name', label: 'Name', placeholder: 'Exam 7', value: String(filled.name || '') });
  own.push(name);
  ask.fields.name = name;
  ask.inputs.name = name.element.matches('input') ? name.element : name.element.querySelector('input');
  ask.inputs.name.addEventListener('input', () => { ask.named = true; });
  ask.named = !!filled.name;
  // His week as he last had it, until he changes it.
  stPlanFields(ask, form, block, row, { studyDays: last ? stParseJson(last.study_days_json, {}) : {}, ...filled });
  if (databases.length) {
    ask.questions = stSetupQuestionsOf(databases);
    const pick = () => { ask.mapping = (databases.find((d) => d.id === ask.questions) || {}).mapping || null; };
    pick();
    own.push(ui.createDropdown(row('Questions'), { id: 'study.subject.questions', ariaLabel: 'Questions', selected: ask.questions, items: [{ value: '', label: 'None' }, ...databases.map((d) => ({ value: d.id, label: d.title }))], onChange: (v) => { ask.questions = v; pick(); void paint(); } }));
  }
  const loose = block(body, 'st-setup__loose');
  const table = block(body, 'st-setup__table');
  const doing = block(body, 'st-setup__doing', { attrs: { role: 'status' } });
  /** What Create is doing, in words, its button held meanwhile. */
  ask.progress = (words) => { doing.textContent = words; const go = ask.dialog.element.querySelector('.px-btn--primary'); if (go) go.disabled = !!words; };
  ask.why = block(body, 'st-ask__why', { attrs: { role: 'alert' } });

  /** The folder read again; then the table. */
  async function read() {
    const seq = ++ask.seq;
    ask.reading = true;
    if (ask.token) ask.token.cancelled = true;
    if (!ask.named) name.value = stSetupNameOf(ask.folder);
    const found = await stSetupRead(ask.folder, known, ask.moves, ask.syllabus, ask.dirs);
    if (_stSetup !== ask || seq !== ask.seq) return;
    // Read again after he placed a file: the order there was still stands.
    ask.found = inOrder(found);
    ask.reading = false;
    await paint();
    void readBooks(found, seq);
    // The syllabus among the files gives the order and the sections, once his model has read it; until then, and without it, the files do.
    // One kept beside the folder, a level above the materials, is the subject's too.
    const isSyllabus = (f) => /syllabus|outline|curriculum/i.test(f.name) && ['pdf', 'md', 'txt'].includes(stMaterialExt(f.name));
    const above = ask.folder.includes('/') ? ask.folder.slice(0, ask.folder.lastIndexOf('/')) : '';
    const syllabus = ask.syllabus ? null : found.files.find(isSyllabus) || (above ? everything.find((f) => isSyllabus(f) && f.rel.slice(0, f.rel.lastIndexOf('/')) === above) : null);
    if (syllabus) void readSyllabus(syllabus.rel, seq);
  }
  /** What was found, its papers in his own order, else the workbooks', unless the syllabus or a subject he has says it. */
  function inOrder(found) {
    const books = ask.books && ask.books.folder === found.folder && !ask.syllabus && !known.length ? ask.books.groups.map((g) => g.label) : [];
    return { ...found, papers: stSetupInOrder(found.papers, { own: ask.ordered ? ask.order : [], groups: books }) };
  }
  /** The workbooks of problems read ahead of Create, so the table says what they hold and, with nothing else to go by, takes their order. */
  async function readBooks(found, seq) {
    if (ask.books && ask.books.folder === found.folder) return;
    const groups = [];
    for (const f of stSetupBooks(found)) {
      const sheets = await stWorkbookSheets(stSubjectFolderPath(f.rel)).catch(() => []);
      if (_stSetup !== ask || seq !== ask.seq) return;
      for (const s of sheets) { if (s.source === 'exam') continue; const g = groups.find((x) => x.label === s.groupLabel); if (g) g.n += 1; else groups.push({ label: s.groupLabel, n: 1 }); }
    }
    if (!groups.length) return;
    ask.books = { folder: found.folder, groups };
    ask.found = inOrder(ask.found);
    await paint();
  }
  async function readSyllabus(rel, seq) {
    const token = { cancelled: false };
    ask.token = token;
    let read = null;
    try { read = await stReadSyllabus(rel, token); } catch { read = null; }
    // What he has begun to place or order himself stands.
    if (_stSetup !== ask || token.cancelled || seq !== ask.seq || ask.moves.length || ask.ordered || !read || !stSyllabusPapers(read).length) return;
    ask.syllabus = read; ask.syllabusPath = rel;
    if (!ask.named && read.name) name.value = read.name;
    const found = await stSetupRead(ask.folder, known, ask.moves, read);
    if (_stSetup !== ask || seq !== ask.seq) return;
    ask.found = found;
    await paint();
    ask.say(`${found.papers.length} papers from the syllabus.`);
  }
  async function paint() {
    const f = ask.found;
    if (!f) return;
    const seq = ask.seq;
    const counts = await stSetupCounts(f.papers, ask.questions, ask.mapping, (ask.books && ask.books.folder === f.folder && ask.books.groups) || []);
    if (_stSetup !== ask || seq !== ask.seq) return;
    stSetupTable(ask, table, block, f, counts);
    loose.replaceChildren();
    for (const x of f.placed.loose) {
      const line = block(loose, 'st-setup__file');
      block(line, 'st-setup__fname', { tag: 'span', text: x.name, attrs: { title: x.rel } });
      const d = ui.createDropdown(line, { id: `study.subject.place.${x.rel}`, ariaLabel: `Which paper is ${x.name}?`, selected: '', items: [{ value: '', label: 'The whole exam' }, ...f.papers.map((p) => ({ value: `p:${p.name}`, label: p.name })), { value: 'exam', label: 'Practice exam' }, { value: 'workbook', label: 'Problems' }, { value: 'out', label: 'Leave out' }],
        onChange: (v) => { ask.moves.push(v.startsWith('p:') ? { rel: x.rel, paper: v.slice(2), kind: stMaterialKindIn(x, ask.dirs) } : { rel: x.rel, paper: '', kind: v === 'out' ? '' : v }); void read(); } });
      own.push(d);
    }
  }
  stAskEnter(ask, 'study.newSubject');
  (first ? ask.inputs.exam : folderSel.element.querySelector('button') || folderSel.element).focus();
  await read();
  return true;
}

/** The dates, hours and time off of a plan, as rows of the form (what stNewPlanFormOf reads). */
function stPlanFields(ask, form, block, row, had) {
  const ui = _api.ui;
  const today = stPlanToday();
  const dates = row('Dates');
  const next = stPlanAddDays(today, (8 - (new Date(`${today}T12:00:00Z`).getUTCDay() || 7)) % 7);
  for (const [key, label, value, placeholder, prefill] of [['start', 'First day', stPlanDateOf(had.start) || next, 'First day', next], ['exam', 'Exam date', stPlanDateOf(had.exam), 'Exam date', stPlanAddDays(today, 120)]]) {
    if (key === 'exam') block(dates, 'st-ask__to', { tag: 'span', text: 'to', attrs: { 'aria-hidden': 'true' } });
    ask.fields[key] = ui.createDateField(dates, { id: `study.newPlan.${key}`, label, value, placeholder, prefill, onChange: () => { ask.why.textContent = ''; } });
    ask.inputs[key] = ask.fields[key].element;
  }
  ask.addOff = ui.createButton(dates, { id: 'study.newPlan.addOff', label: 'Time Off', icon: 'plus', kind: 'ghost', size: 'sm', title: 'A first and a last day with no study.', command: 'study.newSubject', args: ['addOff'] });
  ask.offList = block(form, 'st-ask__offs st-setup__offs');
  ask.offNone = block(form, 'st-ask__none'); ask.offNone.hidden = true;
  const hours = block(row('Hours'), 'st-setup__days', { attrs: { role: 'group', 'aria-label': 'Hours on each day of the week' } });
  const week = stNewPlanWeekOf(had);
  ST_PLAN_WEEKDAYS.forEach((d, i) => {
    const cell = block(hours, 'st-ask__dayfield');
    block(cell, 'st-ask__label', { tag: 'span', text: d, attrs: { 'aria-hidden': 'true' } });
    ask.days[d] = ui.createNumberField(cell, { id: `study.newPlan.hours.${d}`, label: `${ST_PLAN_WEEKDAY_NAMES[i]} hours`, min: 0, max: 24, step: 0.5, ...(week[d] ? { value: week[d] } : {}), onChange: () => {} });
  });
  ask.inputs.week = ask.days.Mon.input;
  for (const b of stNewPlanTimeOff(had.timeOff)) stNewPlanOffRow(ask, b);
}

/** The papers he already has in Study, the newest subject's first: their names, sections, order and notes pages are used again. */
async function stSetupKnown() {
  const out = [];
  for (const s of await db.all('SELECT id FROM st_subjects ORDER BY created_at DESC, id DESC')) out.push(...(await stRecPapers(s.id)).map((p) => ({ name: p.name, section: p.section, notesPageId: p.notesPageId })));
  return out;
}

/** His databases, each with what its columns would stand for: [{ id, title, mapping }]. */
async function stSetupDatabases() {
  const door = stSubjectDoor();
  const list = door ? ((await Promise.resolve(door.list()).catch(() => [])) || []).filter((d) => d && d.id && !d.trashed) : [];
  return Promise.all(list.map(async (d) => {
    const info = await Promise.resolve(door.get(d.id)).catch(() => null);
    return { id: String(d.id), title: String(d.title || 'Untitled'), mapping: info ? stSubjectGuessMapping(info.columns || []) : null };
  }));
}

/** What was found, a row a paper in the plan's order (dragged, or moved by keys): its guide, source and notes, its questions and problems. */
function stSetupTable(ask, host, block, f, counts) {
  const ui = _api.ui;
  host.replaceChildren();
  if (ask.reorder) { ask.reorder.dispose(); ask.reorder = null; }
  host.hidden = !f.papers.length;
  ask.order = f.papers.map((p) => p.name);
  if (!f.papers.length) return;
  const heads = ['Paper', 'Guide', 'Source', 'Notes', 'Questions', 'Problems'];
  const t = block(host, 'st-setup__rows', { attrs: { role: 'table', 'aria-label': 'What was found' } });
  const hr = block(t, 'st-setup__row st-setup__head', { attrs: { role: 'row' } });
  heads.forEach((h) => block(hr, 'st-setup__cell', { tag: 'span', text: h, attrs: { role: 'columnheader' } }));
  const list = block(t, 'st-setup__list', { attrs: { role: 'rowgroup' } });
  for (const p of f.papers) {
    const mine = f.placed.papers[p.name] || { guide: [], source: [] }; const c = counts.get(p.name) || { questions: 0, problems: 0 };
    const r = block(list, 'st-setup__row', { attrs: { role: 'row', 'data-name': p.name } });
    const nameCell = block(r, 'st-setup__cell st-setup__name', { tag: 'span', attrs: { role: 'cell' } });
    block(nameCell, 'st-home__grip', { tag: 'span', attrs: { 'aria-hidden': 'true' } });
    block(nameCell, 'st-setup__pname', { tag: 'span', text: p.name });
    for (const [what, has] of [['guide', mine.guide.length], ['source', mine.source.length], ['notes', f.notes.has(p.name)]]) {
      const cell = block(r, 'st-setup__cell', { tag: 'span', attrs: { role: 'cell' } });
      if (has) { stIconEl(cell, 'svg-icon st-setup__yes', 'check', 14); block(cell, 'st-sr', { tag: 'span', text: 'Found' }); } else block(cell, 'st-setup__no', { tag: 'span', text: '–', attrs: { 'aria-label': `No ${what}` } });
    }
    for (const n of [c.questions, c.problems]) block(r, `st-setup__cell${n ? '' : ' st-setup__no'}`, { tag: 'span', text: n ? String(n) : '–', attrs: { role: 'cell' } });
  }
  const whole = [[f.placed.whole.exam, 'practice exam'], [[...f.placed.whole.workbook, ...f.placed.whole.cookbook], 'workbook of problems', 'workbooks of problems'], [f.placed.whole.cards, 'set of flashcards', 'sets of flashcards']].filter(([l]) => l.length).map(([l, one, many]) => stLayN(l.length, one, many || `${one}s`));
  if (whole.length) { const r = block(t, 'st-setup__row st-setup__whole', { attrs: { role: 'row' } }); block(r, 'st-setup__cell', { tag: 'span', text: 'Whole exam', attrs: { role: 'cell' } }); block(r, 'st-setup__cell st-setup__wide', { tag: 'span', text: whole.join(', '), attrs: { role: 'cell' } }); }
  const rowsOf = () => [...list.querySelectorAll('.st-setup__row')];
  ask.reorder = ui.makeReorderable(list, {
    rows: rowsOf, handle: (r) => r.querySelector('.st-setup__name'), nameOf: (r) => r.getAttribute('data-name') || 'Paper',
    onMove: (from, to) => {
      const rows = rowsOf(); const r = rows[from]; const at = rows[to];
      if (!r || !at) return;
      if (to > from) at.after(r); else at.before(r);
      ask.order = rowsOf().map((x) => x.getAttribute('data-name'));
      ask.ordered = true;
      ask.reorder.refresh();
    },
  });
}

/** Create: the subject with its papers, files, notes, problems and questions; then its plan, when it has an exam date. */
async function stSetupCreate() {
  const ask = _stSetup;
  if (!ask || ask.busy) return null;
  const refuse = (words, field) => { ask.why.textContent = words; const at = ask.inputs[field]; if (at) at.focus(); return null; };
  if (ask.reading || !ask.found) return refuse('The folder is still being read.', '');
  const title = String(ask.fields.name.value || '').replace(/\s+/g, ' ').trim();
  if (!title) return refuse('Give it a name.', 'name');
  const form = stNewPlanFormOf({ ...ask, order: [] });
  if (form.exam) { const p = stNewPlanProblem({ ...form, name: title }); if (p.words) { stAskRefuse(ask, p); return null; } }
  ask.busy = true;
  const step = (words) => { if (_stSetup === ask) { ask.why.textContent = ''; ask.progress(words); } };
  const told = [];
  try {
    const id = await stSetupMake({ title, folder: ask.folder, found: ask.found, order: ask.order, syllabusPath: ask.syllabusPath || '', questions: ask.questions, mapping: ask.mapping, plan: form.exam ? form : null }, step, (words) => told.push(words));
    stSetupClose();
    await stOpenHome();
    if (told.length) void _api.window.showInformationMessage(told.join(' '));
    return id;
  } catch (err) {
    ask.busy = false;
    ask.progress('');
    if (_stSetup === ask && !stIsStopped(err)) ask.why.textContent = stSentence(stErrText(err));
    return null;
  }
}

/**
 * Make a subject from what was found, and its plan. Returns the subject's id.
 * Once the subject is there nothing takes it back: a file that cannot be read
 * is left out and told (`say`), and the rest goes on.
 */
async function stSetupMake({ title, folder, found, order, syllabusPath, questions, mapping, plan }, step = () => {}, say = () => {}) {
  const at = (p) => { const i = (order || []).indexOf(p.name); return i < 0 ? 1e6 : i; };
  const papers = found.papers.map((p, i) => ({ p, i })).sort((a, b) => at(a.p) - at(b.p) || a.i - b.i).map((x) => x.p);
  const sections = papers.map((p) => ({ title: p.section || '', papers: [p] }));
  step('Making the subject…');
  const subject = await stCreateSubjectRecord({ name: title, folder, syllabus: papers.length ? { name: title, sections } : null, syllabusPath, dirs: found.dirs, placed: found.placed, questionsDb: questions, mapping });
  const made = await stRecPapers(subject.id);
  for (const p of made) { const page = found.notes.get(p.name); if (page) await stPapersSetNotes(p, page); }
  const books = stSetupBooks(found);
  for (const f of books) {
    step(`Reading ${f.name}…`);
    try { await stImportWorkbook(stSubjectFolderPath(f.rel), { subjectId: subject.id, counted: true, onProgress: (done, of) => step(`Reading ${f.name}, ${done} of ${of}…`) }); } catch (err) {
      if (stIsStopped(err)) throw err;
      say(`${f.name}: ${stSentence(stErrText(err))}`);
    }
  }
  // A guide's pages are what its reading is measured by: they are read before the plan is laid.
  const files = await stRecFilesOfSubject(subject.id);
  step('Laying the plan…');
  const rest = (what) => (err) => { if (stIsStopped(err)) throw err; say(`${what}: ${stSentence(stErrText(err))}`); };
  await stSubjectGuidePages(subject.id, made.flatMap((p) => (files.get(p.id) || []).filter((f) => f.kind === 'guide' && stMaterialExt(f.path) === 'pdf' && !f.pages).map((f) => ({ paperId: p.id, path: f.path })))).catch(rest('The pages of the guides'));
  if (plan) await stNewPlanMake({ ...plan, subjectId: subject.id, name: title }).catch(rest('The plan'));
  return subject.id;
}
