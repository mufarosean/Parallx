// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 62: PAPERS — Study's view by paper, on Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// One place of Study's one tab ('papers'), beside Home and Plan. On the left,
// every paper of the subject in the syllabus's order under its section, each
// saying where it stands (from the plan's tasks, as Home's "So far" counts)
// and when it is next planned; on the right, the paper open: the same card
// Home shows (its name and its doors, 61-paper-card.js), and what it still
// lacks offered as buttons (Attach Guide…, Make Notes Page…). Under them the
// whole exam's files, each opening its file.
//
// Everything is read from and written to the record (st_papers,
// st_paper_files, st_tasks): a paper added, renamed, removed (with Undo),
// moved (its menu, Alt+Arrow, a drag), a file attached as its guide or its
// source, its guide's pages, its notes page made or attached. Only "Make
// Notes Page" makes a canvas page, and Export to a Database… (27-export.js)
// a database, when he asks. The model of it is 18-papers-model.js.

/** Open Papers: on a subject (its id, or { subjectId, paperId }), with a paper open when one is named. */
async function stOpenPapers(arg) {
  const a = arg && typeof arg === 'object' ? arg : { subjectId: arg };
  let subjectId = Number(a.subjectId) || 0;
  const paperId = Number(a.paperId) || 0;
  if (paperId && !subjectId) { const p = await stRecPaper(paperId); subjectId = p ? p.subjectId : 0; }
  return stOpenPane({ view: 'papers', ...(subjectId ? { subjectId } : {}), ...(paperId ? { paperId } : {}) });
}

/** The subject Papers shows when none is named: the one of the soonest plan to come, else the first. */
async function stPapersSubjectNow(subjects, today) {
  const plans = await stRecPlans();
  const plan = plans.find((p) => p.exam >= today) || plans[plans.length - 1] || null;
  return (plan && subjects.find((s) => s.id === Number(plan.subjectId))) || subjects[0] || null;
}

/**
 * Everything Papers draws, read now: { state: 'noSubject' } or { state:
 * 'papers', subject, others, plan, papers, tasks, files, hoursWeek }.
 */
async function stPapersLoad(subjectId, today) {
  await stTiesLoad();
  const subjects = await db.all('SELECT id, name, bank_id FROM st_subjects ORDER BY created_at, id');
  if (!subjects.length) return { state: 'noSubject' };
  const s = subjects.find((x) => x.id === Number(subjectId)) || (await stPapersSubjectNow(subjects, today));
  const plan = await stRecPlanOfSubject(s.id, today);
  return {
    state: 'papers',
    subject: { id: s.id, name: s.name, bankId: s.bank_id || 0 },
    others: subjects.filter((x) => x.id !== s.id).map((x) => ({ id: x.id, name: x.name })),
    plan,
    papers: await stRecPapers(s.id),
    tasks: plan ? await stRecTasksBetween(plan.id) : [],
    files: await stRecFilesOfSubject(s.id),
    hoursWeek: plan ? await stRecHoursThisWeek(plan.id, today) : 0,
  };
}

// ── What he does to a paper, on the record ──────────────────────────────────

/** Add Paper: the name asked for (or given), the paper put after every other. */
async function stPapersAdd(subjectId, given) {
  const sid = Number(subjectId) || 0;
  if (!sid) return 0;
  const name = String(given ?? (await _api.window.showInputBox({ prompt: 'The new paper\'s name', placeholder: 'For example, Friedland (2010)' })) ?? '').trim();
  if (!name) return 0;
  const all = await stRecPapers(sid, { removed: true });
  if (all.some((p) => !p.removed && stSubjectSameName(p.name, name))) { void _api.window.showInformationMessage(`${name} is already a paper of the subject.`); return 0; }
  const res = await db.run('INSERT INTO st_papers (subject_id, name, section, ord, created_at) VALUES (?, ?, \'\', ?, ?)', [sid, name, stPaperOrdAfter(all), stNow()]);
  stRecordChanged('papers');
  stSay(`${name} added.`);
  return Number(res.lastInsertRowid) || 0;
}

/** Rename…: the same paper (its tasks, files and notes) under the name typed. */
async function stPapersRename(paperId, given) {
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  const name = String(given ?? (await _api.window.showInputBox({ prompt: `Rename ${paper.name}`, value: paper.name })) ?? '').trim();
  if (!name || name === paper.name) return false;
  const live = await stRecPapers(paper.subjectId);
  if (live.some((p) => p.id !== paper.id && stSubjectSameName(p.name, name))) { void _api.window.showInformationMessage(`${name} is already a paper of the subject.`); return false; }
  await db.run('UPDATE st_papers SET name = ? WHERE id = ?', [name, paper.id]);
  stRecordChanged('papers');
  stSay(`${paper.name} renamed ${name}.`);
  return true;
}

/** Remove: the paper is taken off Papers (its tasks and files are kept); Undo puts it back where it was. */
async function stPapersRemove(paperId) {
  const paper = await stRecPaper(paperId);
  if (!paper || paper.removed) return false;
  await db.run('UPDATE st_papers SET removed = 1 WHERE id = ?', [paper.id]);
  stRecordChanged('papers');
  stSay(`${paper.name} removed.`);
  _api.ui.showUndoToast({
    message: `${paper.name} removed`,
    undo: async () => { await db.run('UPDATE st_papers SET removed = 0 WHERE id = ?', [paper.id]); stRecordChanged('papers'); stSay(`${paper.name} put back.`); },
  });
  return true;
}

/** A paper moved within its section: `by` places (-1 up, 1 down), or to place `to` of the section. */
async function stPapersMove(paperId, { by = 0, to = null } = {}) {
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  const group = stPaperSections(await stRecPapers(paper.subjectId)).find((g) => g.papers.some((p) => p.id === paper.id));
  if (!group) return false;
  const from = group.papers.findIndex((p) => p.id === paper.id);
  const changes = stPaperReorder(group.papers, from, to === null ? from + by : Number(to));
  if (!changes.length) return false;
  await db.runAll(changes.map((c) => ({ sql: 'UPDATE st_papers SET ord = ? WHERE id = ?', params: [c.ord, c.id] })));
  stRecordChanged('papers');
  return true;
}

/** The kinds of file a paper is given here, as a person names them. */
const ST_PAPERS_FILE_KINDS = { guide: 'Guide', source: 'Source' };

/** Attach Guide… or Attach Source…: a file of the workspace picked, added to what the paper holds and made the one its door opens; the others stay, each reachable from the paper open. */
async function stPapersAttach(paperId, kind, givenPath) {
  const paper = await stRecPaper(paperId);
  if (!paper || !ST_PAPERS_FILE_KINDS[kind]) return false;
  let path = String(givenPath || '');
  let label = path ? path.split('/').pop() : '';
  if (!path) {
    const files = (await stUnitCandidates()).filter((c) => c.item.kind === 'file');
    if (!files.length) { void _api.window.showInformationMessage('No files in the workspace to attach.'); return false; }
    const pick = await _api.window.showQuickPick(files.map((c) => ({ label: c.label, description: c.where, key: c.key })), { placeholder: `Which file is the ${kind} of ${paper.name}?`, matchOnDescription: true });
    const c = pick && !Array.isArray(pick) ? files.find((x) => x.key === pick.key) : null;
    if (!c) return false;
    path = c.item.rel || c.item.abs;
    label = c.label;
  }
  // Added first, so its door opens it; the same file held already (as any kind) moves here rather than being held twice.
  const had = await db.all('SELECT id FROM st_paper_files WHERE subject_id = ? AND paper_id = ? AND path = ? AND page_id = \'\'', [paper.subjectId, paper.id, path]);
  const first = await db.get('SELECT MIN(ord) AS o FROM st_paper_files WHERE subject_id = ? AND paper_id = ?', [paper.subjectId, paper.id]);
  const ord = (first && first.o !== null && first.o !== undefined ? Number(first.o) : 1) - 1;
  await db.runAll([
    ...had.map((f) => ({ sql: 'DELETE FROM st_paper_files WHERE id = ?', params: [f.id] })),
    { sql: 'INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (?, ?, ?, ?, \'\', ?, 0, ?)', params: [paper.subjectId, paper.id, kind, path, label, ord] },
  ]);
  stRecordChanged('files');
  stSay(`${label} attached as the ${kind} of ${paper.name}.`);
  return true;
}

/** The guide's pages: on its file and on the paper, so a reading is cut to them. */
async function stPapersSetPages(paperId, pages) {
  const n = Math.max(0, Math.floor(Number(pages) || 0));
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  await db.runAll([
    { sql: 'UPDATE st_papers SET guide_pages = ? WHERE id = ?', params: [n, paper.id] },
    // The guide its door opens (a paper may hold several).
    { sql: 'UPDATE st_paper_files SET pages = ? WHERE id = (SELECT id FROM st_paper_files WHERE paper_id = ? AND kind = \'guide\' AND path <> \'\' ORDER BY ord, id LIMIT 1)', params: [n, paper.id] },
  ]);
  stRecordChanged('files');
  stSay(`${paper.name}: ${n} ${n === 1 ? 'page' : 'pages'}.`);
  return true;
}

/** A paper's notes page made `pageId`: the one it had before stays among its attached items, reachable and removable. */
async function stPapersSetNotes(paper, pageId) {
  const was = String(paper.notesPageId || '');
  const ops = [{ sql: 'UPDATE st_papers SET notes_page_id = ? WHERE id = ?', params: [pageId, paper.id] }];
  if (was && was !== pageId && !(await db.get("SELECT id FROM st_paper_files WHERE paper_id = ? AND kind = 'notes' AND page_id = ?", [paper.id, was]))) {
    ops.push({ sql: "INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (?, ?, 'notes', '', ?, 'Earlier notes page', 0, 100)", params: [paper.subjectId, paper.id, was] });
  }
  // The page made the notes is not also held as an attached item.
  ops.push({ sql: "DELETE FROM st_paper_files WHERE paper_id = ? AND kind = 'notes' AND page_id = ?", params: [paper.id, pageId] });
  await db.runAll(ops);
}

/** Make Notes Page: a canvas page named for the paper, made now and kept as its notes (offered while it has none). */
async function stPapersMakeNotes(paperId) {
  const paper = await stRecPaper(paperId);
  const door = stSubjectDoor();
  if (!paper) return false;
  if (!door) { void _api.window.showInformationMessage('Pages cannot be made here: the canvas is not running.'); return false; }
  const page = await door.createPage({ title: paper.name });
  await stPapersSetNotes(paper, String(page.id));
  stRecordChanged('papers');
  stSay(`A notes page for ${paper.name} made.`);
  return true;
}

/** Attach Notes Page…: a page he already has, picked, kept as the paper's notes. */
async function stPapersAttachNotes(paperId, givenPageId) {
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  let pageId = String(givenPageId || '');
  if (!pageId) {
    const pages = (await stUnitCandidates()).filter((c) => c.item.kind === 'page');
    if (!pages.length) { void _api.window.showInformationMessage('No pages to attach yet.'); return false; }
    const pick = await _api.window.showQuickPick(pages.map((c) => ({ label: c.label, description: c.where, key: c.key })), { placeholder: `Which page holds your notes on ${paper.name}?`, matchOnDescription: true });
    const c = pick && !Array.isArray(pick) ? pages.find((x) => x.key === pick.key) : null;
    if (!c) return false;
    pageId = String(c.item.id);
  }
  await stPapersSetNotes(paper, pageId);
  stRecordChanged('papers');
  stSay(`Notes page attached to ${paper.name}.`);
  return true;
}

// ── Tie to This Paper…: a tool's group of work that names the paper otherwise ──

/**
 * What can be tied to a paper, and what is tied to it by hand, from the
 * tools that are on: [{ providerId, kind (the tool's word), groupKey, label,
 * total, on (the paper of the subject it is now on, or null), tied (tied to
 * this paper by hand) }], the groups on no paper first. A group already this
 * paper's by its name is not offered.
 */
function stPapersTieChoices(paper, papers, providers = [..._stProgressProviders.values()], ties = _stTies) {
  const out = [];
  const live = (papers || []).filter((p) => !p.removed);
  for (const { provider, groups } of providers) {
    if (!provider || typeof provider.id !== 'string') continue;
    const kind = String(provider.displayName || provider.id);
    for (const g of groups || []) {
      const key = String(g.group ?? '');
      const total = stProgressCountsOf(g).reduce((a, n) => a + n, 0);
      if (!key || !total) continue;
      const tied = (ties || []).some((t) => t.providerId === provider.id && t.groupKey === key && Number(t.paperId) === Number(paper.id));
      const mine = stPaperGroups(paper, [g], provider.id, ties).length > 0;
      if (mine && !tied) continue;
      const on = mine ? paper : live.find((p) => p.id !== paper.id && stPaperGroups(p, [g], provider.id, ties).length > 0) || null;
      out.push({ providerId: provider.id, kind, groupKey: key, label: String(g.label || key), total, on, tied });
    }
  }
  const rank = (c) => (c.tied ? 2 : c.on ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b));
}

/**
 * Tie to This Paper…: a group of a tool's work picked (by arrows, by typing,
 * Enter) and tied to the paper, or one tied here by hand untied. `given`
 * ({ providerId, groupKey }) ties without asking. Undo puts it back as it was.
 */
async function stPapersTie(paperId, given) {
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  await stProgressReady(3000);
  await stTiesLoad();
  const choices = stPapersTieChoices(paper, await stRecPapers(paper.subjectId));
  let c = given && typeof given === 'object' ? choices.find((x) => x.providerId === String(given.providerId) && x.groupKey === String(given.groupKey)) : null;
  if (!c) {
    if (given) return false;
    if (!choices.length) { void _api.window.showInformationMessage(`Nothing to tie to ${paper.name}: no tool that is on holds work under another name.`); return false; }
    // How much each holds, in the tool's own words when it has them ("0 of 12 rated"), else how many in all.
    const figures = await Promise.all(choices.map((x) => {
      const provider = (_stProgressProviders.get(x.providerId) || {}).provider;
      return provider && typeof provider.figure === 'function' ? stPaperAsk((k) => provider.figure(k), [x.groupKey], '') : '';
    }));
    const items = choices.map((x, i) => {
      const own = typeof figures[i] === 'string' ? figures[i].trim() : '';
      return {
        label: x.tied ? `Untie ${x.label}` : x.label,
        description: `${x.kind}, ${own || `${x.total} in all`}${x.tied ? `, tied to ${paper.name}` : x.on ? `, now on ${x.on.name}` : ', on no paper'}`,
        key: i,
      };
    });
    const pick = await _api.window.showQuickPick(items, { placeholder: `Tie to ${paper.name}: which of the tools' work is it?`, matchOnDescription: true });
    c = pick && !Array.isArray(pick) ? choices[pick.key] : null;
    if (!c) return false;
  }
  const before = _stTies.find((t) => t.providerId === c.providerId && t.groupKey === c.groupKey && Number(t.subjectId) === Number(paper.subjectId)) || null;
  if (c.tied) await stRecTieClear(paper.subjectId, c.providerId, c.groupKey);
  else await stRecTieSet(paper, c.providerId, c.groupKey);
  await stTiesLoad();
  stRecordChanged('ties');
  const what = c.tied ? `${c.label} untied from ${paper.name}` : `${c.label} tied to ${paper.name}`;
  stSay(`${what}.`);
  _api.ui.showUndoToast({
    message: what,
    undo: async () => {
      if (before) await stRecTieSet({ id: before.paperId, subjectId: before.subjectId }, before.providerId, before.groupKey);
      else await stRecTieClear(paper.subjectId, c.providerId, c.groupKey);
      await stTiesLoad();
      stRecordChanged('ties');
      stSay('Put back as it was.');
    },
  });
  return true;
}

/** What a paper holds, as the paper open lists it: its notes page first, then its files and pages in order: [{ key, fileId, kind, label, pageId, path }]. */
async function stPapersItems(paper) {
  return stPapersItemsOf(paper, await stRecPaperFiles(paper.subjectId, paper.id));
}

/** The same, from the paper's files as read (stRecPaperFiles, in order). */
function stPapersItemsOf(paper, files) {
  const out = [];
  if (paper.notesPageId) out.push({ key: 'notes', fileId: 0, kind: 'notes', label: 'Main notes page', pageId: paper.notesPageId, path: '' });
  for (const f of files) {
    if (!f.path && !f.pageId) continue;
    if (f.kind === 'notes' && f.pageId === paper.notesPageId) continue;
    out.push({ key: String(f.id), fileId: f.id, kind: f.kind, label: f.label || (f.path ? f.path.split('/').pop() : 'Page'), pageId: f.pageId, path: f.path });
  }
  return out;
}

/** The word for what an item of a paper is. */
const ST_PAPERS_ITEM_WORDS = { guide: 'Guide', source: 'Source', notes: 'Notes' };

/** Open one item a paper holds ('notes': its notes page; else a file's id). */
async function stPapersOpenItem(paperId, key) {
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  const it = (await stPapersItems(paper)).find((x) => x.key === String(key));
  if (!it) { await _api.window.showInformationMessage('Nothing to open here any more: it was taken off the paper.'); return false; }
  if (it.pageId) { await _api.commands.executeCommand('canvas.openPage', it.pageId); return true; }
  return stPapersOpenFile(it.fileId);
}

/** What an item of a paper offers: Open, and Remove from the paper (Undo puts it back). */
function stPapersItemMenuItems(paper, key) {
  return [
    { label: 'Open', icon: 'file-text', onSelect: () => void _api.commands.executeCommand('study.papers.action', paper.id, 'openItem', key) },
    { label: `Remove from ${paper.name}`, icon: 'x', onSelect: () => void _api.commands.executeCommand('study.papers.action', paper.id, 'detach', key) },
  ];
}

/** An item's menu at its More Actions button, else as a pick. */
async function stPapersItemMenu(paperId, key) {
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  const items = stPapersItemMenuItems(paper, String(key));
  const at = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === `study.papers.itemmore.${paper.id}.${key}` && n.getClientRects().length);
  if (at) { _api.ui.showContextMenu(at, items, { anchorPosition: 'below' }); return true; }
  const pick = await _api.window.showQuickPick(items.map((i) => ({ label: i.label })), { placeholder: paper.name });
  const chosen = pick && !Array.isArray(pick) ? items.find((i) => i.label === pick.label) : null;
  if (chosen) chosen.onSelect();
  return !!chosen;
}

/** Take one item off a paper ('notes': its notes page; else a file's id); Undo puts it back as it was. The file or page itself stays. */
async function stPapersDetach(paperId, key) {
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  const it = (await stPapersItems(paper)).find((x) => x.key === String(key));
  if (!it) return false;
  let undo;
  if (it.key === 'notes') {
    await db.run("UPDATE st_papers SET notes_page_id = '' WHERE id = ?", [paper.id]);
    undo = () => db.run('UPDATE st_papers SET notes_page_id = ? WHERE id = ?', [it.pageId, paper.id]);
  } else {
    const row = await db.get('SELECT * FROM st_paper_files WHERE id = ?', [it.fileId]);
    await db.run('DELETE FROM st_paper_files WHERE id = ?', [it.fileId]);
    const cols = Object.keys(row);
    undo = () => db.run(`INSERT OR IGNORE INTO st_paper_files (${cols.join(', ')}) VALUES (${stPlaceholders(cols)})`, cols.map((c) => row[c]));
  }
  const what = `${ST_PAPERS_ITEM_WORDS[it.kind] || 'File'} ${it.key === 'notes' ? '' : `${it.label} `}taken off ${paper.name}`.replace(/\s+/g, ' ');
  stRecordChanged('files');
  stSay(`${what}.`);
  _api.ui.showUndoToast({ message: what, undo: async () => { await undo(); stRecordChanged('files'); stSay(`Put back on ${paper.name}.`); } });
  return true;
}

/** Open a file of the whole exam (or any paper's), by its id in the record. */
async function stPapersOpenFile(fileId) {
  const r = await db.get('SELECT * FROM st_paper_files WHERE id = ?', [Number(fileId) || 0]);
  const opened = r ? await stPaperOpenFile(stRecFileOf(r)).catch(() => false) : false;
  if (!opened) await _api.window.showInformationMessage('Nothing to open here any more: the file is gone.');
  return opened;
}

/** The kinds of file a whole-exam file's icon tells by sight (by its extension). */
const ST_PAPERS_SHEET_EXTS = new Set(['xlsx', 'xlsm', 'xls', 'csv', 'ods']);

/**
 * A whole-exam file's name on Papers and its icon: the name without its
 * extension, unless another of `files` has the same one (the cookbook as a
 * workbook and as a PDF): then its kind is said too, "Exam 7 Cookbook (XLSX)".
 * A spreadsheet shows a sheet's icon, anything else a page's.
 */
function stPapersWholeName(f, files) {
  const base = (x) => x.label || String(x.path).split('/').pop();
  const stem = stUnitStem(base(f));
  const ext = stMaterialExt(base(f));
  const twin = (files || []).some((o) => o !== f && o.id !== f.id && stSubjectSameName(stUnitStem(base(o)), stem));
  return { name: twin && ext ? `${stem} (${ext.toUpperCase()})` : stem, icon: ST_PAPERS_SHEET_EXTS.has(ext) ? 'file-spreadsheet' : 'file-text' };
}

/** A whole-exam file of the record as the tools' file offers take it: { path (absolute), name, kind }. */
function stPapersWholeFile(f) {
  return { path: stSubjectFolderPath(f.path), name: f.label || String(f.path).split('/').pop(), ...(f.kind && f.kind !== 'other' ? { kind: f.kind } : {}) };
}

/** A whole-exam file's menu: Open, then what the tools that are on offer for it (api.fileActions, through stWholeFileActions). */
function stPapersFileMenuItems(f) {
  const file = stPapersWholeFile(f);
  return [
    { label: 'Open', icon: 'file-text', onSelect: () => void _api.commands.executeCommand('study.papers.openFile', f.id) },
    ...stWholeFileActions(file).map((a) => ({ label: a.label, icon: 'arrow-up-right', onSelect: () => void _api.commands.executeCommand('study.subject.fileAction', a.providerId, file) })),
  ];
}

/** A whole-exam file's menu at its More Actions button, else as a pick. */
async function stPapersFileMenu(fileId) {
  const r = await db.get('SELECT * FROM st_paper_files WHERE id = ? AND paper_id = 0', [Number(fileId) || 0]);
  if (!r) return false;
  const items = stPapersFileMenuItems(stRecFileOf(r));
  const at = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === `study.papers.filemore.${r.id}` && n.getClientRects().length);
  if (at) { _api.ui.showContextMenu(at, items, { anchorPosition: 'below' }); return true; }
  const pick = await _api.window.showQuickPick(items.map((i) => ({ label: i.label })), { placeholder: r.label || 'File' });
  const chosen = pick && !Array.isArray(pick) ? items.find((i) => i.label === pick.label) : null;
  if (chosen) chosen.onSelect();
  return !!chosen;
}

/** A paper's actions, in Title Case, for its More Actions menu, its right-click and Shift+F10. `hasNotes`: it has a notes page (Open Notes, not Make Notes Page). */
function stPaperMenuItems(paper, place, hasNotes = !!(paper && paper.notesPageId)) {
  const run = (what) => () => void _api.commands.executeCommand('study.papers.action', paper.id, what);
  return [
    { label: 'Rename…', icon: 'pencil', onSelect: run('rename') },
    { label: 'Move Up', icon: 'arrow-up', disabled: !place || place.first, onSelect: run('up') },
    { label: 'Move Down', icon: 'arrow-down', disabled: !place || place.last, onSelect: run('down') },
    { separator: true },
    { label: 'Attach Guide…', icon: 'book-open', onSelect: run('attachGuide') },
    { label: 'Attach Source…', icon: 'file-text', onSelect: run('attachSource') },
    hasNotes ? { label: 'Open Notes', icon: 'pencil', onSelect: run('openNotes') } : { label: 'Make Notes Page', icon: 'file-plus', onSelect: run('makeNotes') },
    { label: hasNotes ? 'Attach Another Notes Page…' : 'Attach Notes Page…', icon: 'link', onSelect: run('attachNotes') },
    { label: 'Tie to This Paper…', icon: 'link-2', onSelect: run('tie') },
    { separator: true },
    { label: 'Study…', icon: 'px-study', onSelect: run('study') },
    { label: 'Discuss in Chat', icon: 'message-square', onSelect: run('discuss') },
    { separator: true },
    { label: 'Remove', icon: 'trash-2', danger: true, onSelect: run('remove') },
  ];
}

/** Where a paper is in its section: { first, last }. */
async function stPaperPlace(paper) {
  const group = stPaperSections(await stRecPapers(paper.subjectId)).find((g) => g.papers.some((p) => p.id === paper.id));
  if (!group) return null;
  const i = group.papers.findIndex((p) => p.id === paper.id);
  return { first: i === 0, last: i === group.papers.length - 1 };
}

/** A paper's menu, at its More Actions button on screen, else at its row, else as a pick. */
async function stPapersMenu(paperId) {
  const paper = await stRecPaper(paperId);
  if (!paper) return false;
  const items = stPaperMenuItems(paper, await stPaperPlace(paper), (await stPapersItems(paper)).some((it) => it.kind === 'notes'));
  const shown = (id) => Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === id && n.getClientRects().length);
  const at = shown(`study.papers.more.${paper.id}`) || shown(`study.papers.row.${paper.id}`);
  if (at) { _api.ui.showContextMenu(at, items, { anchorPosition: 'below' }); return true; }
  const pick = await _api.window.showQuickPick(items.filter((i) => !i.separator && !i.disabled).map((i) => ({ label: i.label })), { placeholder: paper.name });
  const chosen = pick && !Array.isArray(pick) ? items.find((i) => i.label === pick.label) : null;
  if (chosen) chosen.onSelect();
  return !!chosen;
}

/** One action on a paper, by name: what the buttons, the menu and the keys run. */
/** The Papers pages on screen, each with the way it shows one of its papers ({ show(id) → whether it holds the paper }). */
const _stPapersPages = new Set();

/** Show a paper: on a Papers page that holds it, else Papers opened on it. */
async function stPapersShow(id) {
  let shown = false;
  for (const pg of _stPapersPages) if (pg.show(id)) shown = true;
  return shown || stOpenPapers({ paperId: id });
}

async function stPapersAction(paperId, what, value) {
  const id = Number(paperId) || 0;
  if (!id) return undefined;
  switch (what) {
    case 'show': return stPapersShow(id);
    case 'rename': return stPapersRename(id, value);
    case 'remove': return stPapersRemove(id);
    case 'up': return stPapersMove(id, { by: -1 });
    case 'down': return stPapersMove(id, { by: 1 });
    case 'to': return stPapersMove(id, { to: Number(value) || 0 });
    case 'attachGuide': return stPapersAttach(id, 'guide', value);
    case 'attachSource': return stPapersAttach(id, 'source', value);
    case 'pages': return stPapersSetPages(id, value);
    case 'makeNotes': return stPapersMakeNotes(id);
    case 'attachNotes': return stPapersAttachNotes(id, value);
    case 'menu': return stPapersMenu(id);
    case 'openItem': return stPapersOpenItem(id, value);
    case 'detach': return stPapersDetach(id, value);
    case 'itemMenu': return stPapersItemMenu(id, value);
    case 'openNotes': return stPaperOpen(id, 'notes');
    case 'tie': return stPapersTie(id, value);
    case 'discuss': { const p = await stRecPaper(id); return p ? stCmdDiscussUnit(p.subjectId, p.id) : false; }
    case 'study': {
      const p = await stRecPaper(id);
      const s = p ? await db.get('SELECT bank_id FROM st_subjects WHERE id = ?', [p.subjectId]) : null;
      return s && s.bank_id ? stOpenSetup({ bankIds: [s.bank_id], unit: p.name, paperId: p.id }) : false;
    }
    default: return undefined;
  }
}

function registerPapers(context) {
  for (const [name, handler] of [
    ['study.openPapers', (arg) => stOpenPapers(arg)],
    ['study.papers.add', (subjectId, name) => stPapersAdd(subjectId, name)],
    ['study.papers.action', (paperId, what, value) => stPapersAction(paperId, String(what || ''), value)],
    ['study.papers.openFile', (fileId) => (fileId ? stPapersOpenFile(fileId) : undefined)],
    ['study.papers.fileMenu', (fileId) => (fileId ? stPapersFileMenu(fileId) : undefined)],
  ]) context.subscriptions.push(_api.commands.registerCommand(name, handler));
}

// ── The page ────────────────────────────────────────────────────────────────

async function renderPapers(host, route, ctx) {
  let data = null;
  /** The paper open on the right (0: the one planned soonest). */
  let openId = route && route.paperId ? Number(route.paperId) || 0 : 0;
  let today = stPlanToday();

  const page = _api.ui.createBlock(host, 'div', { className: 'st-home st-papers' });
  const inner = _api.ui.createBlock(page, 'div', { className: 'st-home__in' });
  const p = stPageParts(ctx, page, inner, () => data);
  const { ui, block, part, run } = p;
  const head = block(inner, 'st-home__head');
  ui.createPageHeader(head, { title: 'Papers', front: true });
  const empty = block(inner, 'st-home__empty');
  const main = block(inner, 'st-papers__main');
  const listCol = block(main, 'st-papers__list', { tag: 'section', attrs: { role: 'navigation', 'aria-label': 'Papers of the subject' } });
  const detail = block(main, 'st-papers__detail', { attrs: { role: 'region', 'aria-label': 'The paper open' } });
  const whole = block(inner, 'st-papers__whole', { attrs: { role: 'region', 'aria-label': 'For the whole exam' } });
  for (const n of [empty, main, whole]) n.hidden = true;
  [head, main, whole].forEach((n, i) => { n.classList.add('px-settle'); n.style.setProperty('--px-i', String(i)); });

  let reorders = [];
  let card = null;
  let pagesField = null;
  const dropReorders = () => { for (const r of reorders) r.dispose(); reorders = []; };
  ctx.add({ dispose: () => { dropReorders(); if (card) card.dispose(); if (pagesField) pagesField.dispose(); } });

  const live = () => (data && data.papers) || [];
  const openPaper = () => live().find((x) => x.id === openId) || null;
  /** The paper open when none was asked for: the one planned soonest from today, else the first. */
  const soonest = () => {
    const next = live().map((x) => ({ x, n: stPaperNext(x.id, data.tasks, today) })).filter((y) => y.n && !y.n.behind).sort((a, b) => (a.n.date < b.n.date ? -1 : a.n.date > b.n.date ? 1 : 0));
    return next.length ? next[0].x.id : live().length ? live()[0].id : 0;
  };
  const rowButtons = () => Array.from(listCol.querySelectorAll('.st-papers__pick'));

  /** Mark the paper open: its row current, the only one in the Tab order. */
  const markOpen = () => {
    for (const b of rowButtons()) {
      const on = Number(b.getAttribute('data-paper-id')) === openId;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.tabIndex = on ? 0 : -1;
      b.closest('.st-papers__row').classList.toggle('st-papers__row--open', on);
    }
    if (openId && !rowButtons().some((b) => b.tabIndex === 0) && rowButtons()[0]) rowButtons()[0].tabIndex = 0;
  };

  const choose = (id, { focus = false } = {}) => {
    if (!live().some((x) => x.id === id)) return false;
    openId = id;
    draw();
    if (focus) { const b = rowButtons().find((x) => Number(x.getAttribute('data-paper-id')) === id); if (b) b.focus(); }
    return true;
  };
  // Its rows run the command that shows a paper (study.papers.action 'show'); this page is where it lands.
  const shownHere = { show: (id) => choose(Number(id) || 0, { focus: true }) };
  _stPapersPages.add(shownHere);
  ctx.add({ dispose: () => { _stPapersPages.delete(shownHere); } });

  // ── The list ──
  const drawList = () => {
    const a = document.activeElement;
    const heldId = a && listCol.contains(a) ? Number((a.closest('[data-paper-id]') || {}).getAttribute?.('data-paper-id')) || 0 : 0;
    dropReorders();
    listCol.replaceChildren();
    block(listCol, 'st-papers__h', { text: 'Papers', attrs: { role: 'heading', 'aria-level': '2' } });
    const groups = stPaperSections(live());
    if (!groups.length) block(listCol, 'st-papers__none', { text: 'No papers yet. Add Paper puts one here.', attrs: { role: 'status' } });
    for (const g of groups) {
      const sec = block(listCol, 'st-papers__section');
      if (g.section) block(sec, 'st-papers__sech', { text: g.section, attrs: { role: 'heading', 'aria-level': '3' } });
      else if (groups.length > 1) block(sec, 'st-papers__sech', { text: 'Other papers', attrs: { role: 'heading', 'aria-level': '3' } });
      const ul = block(sec, 'st-papers__rows', { tag: 'ul', attrs: { 'aria-label': g.section || 'Papers' } });
      for (const x of g.papers) {
        const standing = stPaperStanding(x.id, data.tasks);
        const line = stPaperLine(standing, stPaperNext(x.id, data.tasks, today), today);
        const li = block(ul, `st-papers__row st-papers__row--${standing.state}`, { tag: 'li', attrs: { 'data-paper-id': String(x.id), 'data-name': x.name } });
        const b = ui.createButton(li, { id: `study.papers.row.${x.id}`, label: x.name, kind: 'ghost', size: 'sm', icon: 'book-open', title: `Show ${x.name}: its files, its notes and its work.`, command: 'study.papers.action', args: [x.id, 'show'] });
        b.classList.add('st-papers__pick');
        b.setAttribute('data-paper-id', String(x.id));
        block(li, 'st-papers__line', { tag: 'span', text: line });
      }
      const rows = () => Array.from(ul.children).filter((n) => n.classList.contains('st-papers__row'));
      reorders.push(ui.makeReorderable(ul, {
        rows,
        handle: (row) => row.querySelector('.st-papers__pick'),
        nameOf: (row) => row.getAttribute('data-name') || 'Paper',
        onMove: (from, to) => { const row = rows()[from]; if (row) run('study.papers.action', Number(row.getAttribute('data-paper-id')), 'to', to); },
      }));
    }
    const add = ui.createButton(listCol, { id: 'study.papers.add', label: 'Add Paper', icon: 'plus', kind: 'ghost', size: 'sm', title: 'A paper of the subject the syllabus did not list.', command: 'study.papers.add', args: [data.subject.id] });
    add.classList.add('st-papers__add');
    markOpen();
    // The keys stay on the paper they were on (it moved, or the list was drawn again).
    if (heldId) { const back = rowButtons().find((x) => Number(x.getAttribute('data-paper-id')) === heldId); if (back) back.focus(); }
  };

  // The rows' keys: the arrows walk them, Enter opens (the button's own), Shift+F10 its menu, Delete removes, F2 renames.
  listCol.addEventListener('keydown', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('.st-papers__pick') : null;
    if (!b || e.ctrlKey || e.metaKey) return;
    const id = Number(b.getAttribute('data-paper-id'));
    const all = rowButtons();
    const i = all.indexOf(b);
    const go = (j) => { const n = all[Math.max(0, Math.min(all.length - 1, j))]; if (n) { for (const x of all) x.tabIndex = -1; n.tabIndex = 0; n.focus(); } };
    if (!e.altKey && !e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); go(i + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (!e.altKey && !e.shiftKey && (e.key === 'Home' || e.key === 'End')) { e.preventDefault(); go(e.key === 'Home' ? 0 : all.length - 1); }
    else if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') { e.preventDefault(); run('study.papers.action', id, 'menu'); }
    else if (!e.altKey && !e.shiftKey && e.key === 'Delete') { e.preventDefault(); run('study.papers.action', id, 'remove'); }
    else if (!e.altKey && !e.shiftKey && e.key === 'F2') { e.preventDefault(); run('study.papers.action', id, 'rename'); }
  });
  listCol.addEventListener('contextmenu', (e) => {
    const row = e.target && e.target.closest ? e.target.closest('.st-papers__row') : null;
    if (!row) return;
    e.preventDefault();
    run('study.papers.action', Number(row.getAttribute('data-paper-id')), 'menu');
  });
  // Alt+ArrowUp and Alt+ArrowDown from any control of the paper open move it too.
  detail.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !openId) return;
    if (e.target && e.target.tagName === 'INPUT') return;
    e.preventDefault();
    run('study.papers.action', openId, e.key === 'ArrowUp' ? 'up' : 'down');
  });

  // ── The paper open ──
  const drawDetail = () => {
    const x = openPaper();
    const held = document.activeElement && detail.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : '';
    if (card) { card.dispose(); card = null; }
    if (pagesField) { pagesField.dispose(); pagesField = null; }
    detail.replaceChildren();
    if (!x) { block(detail, 'st-papers__none', { text: live().length ? 'Choose a paper to see its files and notes.' : 'Add a paper to give it its files and notes.' }); return; }
    const standing = stPaperStanding(x.id, data.tasks);
    const next = stPaperNext(x.id, data.tasks, today);
    const note = standing.n ? `${stPaperLine(standing, next, today)}, ${standing.done} of ${standing.n} ${standing.n === 1 ? 'task' : 'tasks'} ticked` : 'Not started, no tasks planned yet';
    card = stPaperCard(detail, x.id, { level: 2, note });
    const files = data.files.get(x.id) || [];
    const has = (kind) => files.some((f) => f.kind === kind && (f.path || f.pageId));
    const hasNotes = !!x.notesPageId || files.some((f) => f.kind === 'notes' && f.pageId);
    const acts = block(detail, 'st-papers__acts', { attrs: { role: 'group', 'aria-label': `${x.name}: what to add` } });
    const act = (what, label, icon, title) => ui.createButton(acts, { id: `study.papers.${what}.${x.id}`, label, icon, kind: 'ghost', size: 'sm', title, command: 'study.papers.action', args: [x.id, what] });
    if (!has('guide')) act('attachGuide', 'Attach Guide…', 'book-open', `A file of the workspace as the guide you read for ${x.name}.`);
    if (!has('source')) act('attachSource', 'Attach Source…', 'file-text', `A file of the workspace as the paper itself.`);
    if (!hasNotes) {
      act('makeNotes', 'Make Notes Page', 'file-plus', `A page for your notes on ${x.name}, made now.`);
      act('attachNotes', 'Attach Notes Page…', 'link', 'A page you already have, as your notes on the paper.');
    }
    // A tool's work under another name (a tag, a deck): tied here, it gets the paper's door.
    act('tie', 'Tie to This Paper…', 'link-2', `A group of a tool's work that is ${x.name}'s under another name, tied to it: its door shows here.`);
    const more = ui.createIconButton(acts, { id: `study.papers.more.${x.id}`, icon: 'ellipsis', title: `More Actions for ${x.name}`, size: 'sm', command: 'study.papers.action', args: [x.id, 'menu'] });
    more.setAttribute('aria-haspopup', 'menu');
    // Everything the paper holds, each reachable and each taken off on its own (the door opens the first of a kind).
    const items = stPapersItemsOf(x, files);
    if (items.length) {
      block(detail, 'st-papers__itemsh', { text: 'Attached', attrs: { role: 'heading', 'aria-level': '3' } });
      const ul = block(detail, 'st-papers__items', { tag: 'ul', attrs: { 'aria-label': `${x.name}: attached` } });
      for (const it of items) {
        // An item: what it is and its name, written; Open and Remove in its menu. Its name is often the paper's own
        // ("Mack (1994) guide"), so it is not a control of its own: the paper's row stays the one control named for the paper,
        // and the doors above the only ones named Guide, Source or Notes.
        const li = block(ul, 'st-papers__item', { tag: 'li' });
        const word = ST_PAPERS_ITEM_WORDS[it.kind] || 'File';
        const name = it.key === 'notes' ? 'Main notes page' : stUnitStem(it.label);
        block(li, 'st-papers__itemkind', { tag: 'span', text: word });
        block(li, 'st-papers__itemname', { tag: 'span', text: name, attrs: { title: it.path || name } });
        const more = ui.createIconButton(li, { id: `study.papers.itemmore.${x.id}.${it.key}`, icon: 'ellipsis', title: `More Actions for ${name}`, size: 'sm', command: 'study.papers.action', args: [x.id, 'itemMenu', it.key] });
        more.setAttribute('aria-haspopup', 'menu');
      }
    }
    const guide = files.find((f) => f.kind === 'guide' && f.path);
    if (guide) {
      const box = block(detail, 'st-papers__pages');
      pagesField = ui.createNumberField(box, {
        id: `study.papers.pages.${x.id}`, label: 'Guide pages', value: Number(guide.pages) || Number(x.guidePages) || null, min: 0, max: 5000, step: 1, unit: 'pages',
        onSubmit: (v) => { if (v !== null) run('study.papers.action', x.id, 'pages', v); },
      });
    }
    if (held) { const n = Array.from(detail.querySelectorAll('[data-px-id]')).find((m) => m.getAttribute('data-px-id') === held); if (n) n.focus(); }
  };

  // ── The whole exam's files ──
  const drawWhole = () => {
    whole.replaceChildren();
    const files = (data.files.get(0) || []).filter((f) => f.path);
    whole.hidden = !files.length;
    if (!files.length) return;
    block(whole, 'st-papers__h', { text: 'For the whole exam', attrs: { role: 'heading', 'aria-level': '2' } });
    const row = block(whole, 'st-papers__wholefiles');
    const named = files.map((f) => stPapersWholeName(f, files));
    files.forEach((f, i) => {
      const { name, icon } = named[i];
      const one = block(row, 'st-papers__wholeitem');
      ui.createButton(one, { id: `study.papers.file.${f.id}`, label: name, icon, kind: 'ghost', size: 'sm', title: `Open ${f.label || name}.`, command: 'study.papers.openFile', args: [f.id] });
      // What the tools that are on offer for it ("Import into …"), in its menu.
      if (stWholeFileActions(stPapersWholeFile(f)).length) {
        const more = ui.createIconButton(one, { id: `study.papers.filemore.${f.id}`, icon: 'ellipsis', title: `More Actions for ${name}`, size: 'sm', command: 'study.papers.fileMenu', args: [f.id] });
        more.setAttribute('aria-haspopup', 'menu');
      }
    });
  };

  // ── Drawing ──
  const draw = () => {
    if (!data) return;
    const isPapers = data.state === 'papers';
    main.hidden = !isPapers;
    empty.hidden = isPapers;
    if (!isPapers) {
      whole.hidden = true;
      part('head', ['empty'], () => { stStudyHead(head, p, { view: 'papers', plan: null, title: 'Papers', more: [{ label: 'New Subject…', icon: 'plus', onSelect: () => run('study.newSubject') }] }); stPageEmpty(empty, p, 'noSubject', 'study.papers'); });
      return;
    }
    if (!openId || !live().some((x) => x.id === openId)) openId = soonest();
    const more = [
      { label: 'Export to a Database…', icon: 'database', onSelect: () => run('study.exportToDatabase', data.subject.id) },
      { label: 'Attach Questions Database…', icon: 'list-checks', onSelect: () => run('study.attachQuestions', data.subject.id) },
      { label: 'New Subject…', icon: 'plus', onSelect: () => run('study.newSubject') },
      ...data.others.map((o) => ({ label: `Show ${o.name}`, icon: 'files', onSelect: () => run('study.openPapers', { subjectId: o.id }) })),
    ];
    part('head', [data.subject.name, data.plan ? [data.plan.id, data.plan.name, data.plan.exam, data.plan.start] : null, today, data.hoursWeek, data.others.map((o) => [o.id, o.name])],
      () => stStudyHead(head, p, { view: 'papers', plan: data.plan, subject: data.subject, hoursWeek: data.hoursWeek, today, title: data.subject.name, more }));
    const listKey = [today, data.subject.id, live().map((x) => [x.id, x.name, x.section, stPaperLine(stPaperStanding(x.id, data.tasks), stPaperNext(x.id, data.tasks, today), today)])];
    part('list', listKey, drawList);
    markOpen();
    const x = openPaper();
    const files = x ? data.files.get(x.id) || [] : [];
    part('detail', [openId, x ? [x.name, x.notesPageId, x.guidePages] : null, files.map((f) => [f.id, f.kind, f.path, f.pageId, f.pages]), x ? stPaperLine(stPaperStanding(x.id, data.tasks), stPaperNext(x.id, data.tasks, today), today) : ''], drawDetail);
    const wf = (data.files.get(0) || []).map((f) => [f.id, f.label, f.path, stWholeFileActions(stPapersWholeFile(f)).map((a) => a.providerId)]);
    part('whole', wf, drawWhole);
  };

  // The tools' reports (the doors into a tool) are read once something shows them.
  stProgressWant();
  const pageOf = stRecordPage(ctx, () => { today = stPlanToday(); return stPapersLoad(route && route.subjectId, today); }, (next) => {
    // A paper chosen here stays open while the record changes under it; one removed gives way to the next.
    data = next;
    if (data.state === 'papers' && openId && !live().some((x) => x.id === openId)) { openId = 0; p.keys.delete('detail'); }
    draw();
  });
  await pageOf.load();
}
