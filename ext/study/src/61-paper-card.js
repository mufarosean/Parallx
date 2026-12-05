// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 61a: THE PAPER CARD — a paper's name and its doors
// ═══════════════════════════════════════════════════════════════════════════════
//
// One paper, given by its id, as every screen shows it: its name as a
// heading and a row of doors, each a way into the paper's work. Guide and
// Source are its files (st_paper_files), Notes its page in the subject's
// Notes, and one door for each tool that reports work on the paper through
// the progress seam (28-progress.js), named as the tool names its work
// ("Problems", "Cards"). A door is there only while something is behind it:
// no file, no door; the tool turned off, its door goes at once and comes
// back with the tool. Study names no tool here: a door's word, its figure
// and what it opens are the provider's.
//
// The card is self-contained: stPaperCard(host, paperId) draws itself from
// the record and draws again when the record or the tools' reports change.
// Home uses it; the Plan and the Papers screens are to use the same.

/** The groups of a tool's items that are a paper's (as Progress matches them: by name, then Also Called). */
function stPaperGroups(paper, providerGroups) {
  if (!paper) return [];
  return stProgressMatch([{ name: paper.name, also: paper.alsoCalled }], providerGroups || []).matched[0] || [];
}

/**
 * A paper's doors, in their order: [{ door: 'guide' | 'source' | 'notes' |
 * 'tool', ref (the file's id, or the provider's), label, icon, figure,
 * figureLabel, hint }]. `files` are the paper's (stRecPaperFiles),
 * `providers` the tools' reports ([{ id, name, canOpen, groups }]). Only a
 * door with something behind it is in the list.
 */
function stPaperDoors(paper, files, providers = []) {
  if (!paper) return [];
  const out = [];
  const list = files || [];
  const guide = list.find((f) => f.kind === 'guide' && f.path);
  if (guide) {
    const pages = Number(guide.pages) || Number(paper.guidePages) || 0;
    const at = Math.max(1, Math.min(pages || Infinity, Number(guide.pageReached) || 1));
    out.push({ door: 'guide', ref: guide.id, label: 'Guide', icon: 'book-open', figure: pages ? `p. ${at} of ${pages}` : '', figureLabel: pages ? `page ${at} of ${pages}` : '', hint: `Open the guide of ${paper.name}${pages ? ` at page ${at}` : ''}.` });
  }
  const source = list.find((f) => f.kind === 'source' && f.path);
  if (source) out.push({ door: 'source', ref: source.id, label: 'Source', icon: 'file-text', figure: '', figureLabel: '', hint: `Open the source of ${paper.name}.` });
  const notesFile = list.find((f) => f.kind === 'notes' && f.pageId);
  if (paper.notesPageId || notesFile) out.push({ door: 'notes', ref: paper.notesPageId || notesFile.pageId, label: 'Notes', icon: 'pencil', figure: '', figureLabel: '', hint: `Open your notes on ${paper.name}.` });
  for (const p of providers || []) {
    if (!p || !p.canOpen) continue;
    const mine = stPaperGroups(paper, p.groups);
    const counts = mine.reduce((a, g) => stProgressAdd(a, stProgressCountsOf(g)), stProgressZero());
    const total = counts[0] + counts[1] + counts[2] + counts[3];
    if (!total) continue;
    out.push({ door: 'tool', ref: p.id, label: p.name, icon: 'square-pen', figure: `${counts[0]} of ${total}`, figureLabel: `${counts[0]} right of ${total}`, hint: `Open ${p.name.toLowerCase()} of ${paper.name}.` });
  }
  return out;
}

/** The tools' reports as stPaperDoors takes them: each with its name, its groups and whether it can open its work. */
function stPaperProviders() {
  return [..._stProgressProviders.values()].map(({ provider, groups }) => ({
    id: provider.id, name: String(provider.displayName || provider.id),
    canOpen: typeof provider.openWork === 'function' || typeof provider.open === 'function',
    groups: groups || [],
  }));
}

/** A paper with its files and doors, read now: { paper, files, doors }, or null when Study has no such paper. */
async function stPaperCardData(paperId) {
  const paper = await stRecPaper(paperId);
  if (!paper) return null;
  const files = await stRecPaperFiles(paper.subjectId, paper.id);
  return { paper, files, doors: stPaperDoors(paper, files, stPaperProviders()) };
}

/** Open a file of a paper, at a page when one is given. */
async function stPaperOpenFile(file, page = 0) {
  const path = file && file.path ? stSubjectFolderPath(file.path) : '';
  if (!path) return false;
  await _api.editors.openFileEditor(stUriOf(path), page > 0 ? { reveal: { page } } : {});
  return true;
}

/**
 * Open a tool on a paper's work: the provider's openWork with the paper's
 * groups (and what a task adds: a range, a count, the hard ones), else its
 * open on the items not yet done. `providerId` left out: each provider in
 * turn. Resolves false when no tool took it.
 */
async function stPaperOpenTool(paper, providerId = '', more = {}) {
  for (const [id, { provider, groups }] of _stProgressProviders) {
    if (providerId && id !== String(providerId)) continue;
    const mine = [...new Set(stPaperGroups(paper, groups).map((g) => String(g.group ?? '')).filter(Boolean))];
    if (!mine.length) continue;
    try {
      if (typeof provider.openWork === 'function' && (await provider.openWork({ what: 'problems', groups: mine, title: paper.name, ...more })) === true) return true;
      if (typeof provider.open === 'function' && !Object.keys(more).length && (await provider.open(mine, 'rest')) !== false) return true;
    } catch (err) { console.warn('[Study] a tool could not open the work:', err && err.message); }
  }
  return false;
}

/**
 * Go through a door of a paper: 'guide' (at `page`, else the page reached,
 * else its first), 'source', 'notes', or 'tool' with the provider's id as
 * `ref`. Resolves false when nothing is behind it any more.
 */
async function stPaperOpen(paperId, door, ref = '', page = 0) {
  const data = await stPaperCardData(paperId);
  if (!data) return false;
  const { paper, files } = data;
  if (door === 'guide' || door === 'source') {
    const file = files.find((f) => f.kind === door && f.path && (!ref || f.id === Number(ref))) || files.find((f) => f.kind === door && f.path);
    return stPaperOpenFile(file, door === 'guide' ? Number(page) || Number(file && file.pageReached) || 1 : 0);
  }
  if (door === 'notes') {
    const pageId = paper.notesPageId || (files.find((f) => f.kind === 'notes' && f.pageId) || {}).pageId;
    if (!pageId) return false;
    await _api.commands.executeCommand('canvas.openPage', pageId);
    return true;
  }
  if (door === 'tool') return stPaperOpenTool(paper, ref);
  return false;
}

/**
 * Draw a paper in `host`: its name (a heading of `level`), a note after it
 * when one is given, and its doors. Returns { element, refresh(), dispose()
 * }: it draws itself again when the record or a tool's report changes;
 * refresh() asks for that now.
 */
function stPaperCard(host, paperId, { level = 3, note = '' } = {}) {
  const ui = _api.ui;
  const root = ui.createBlock(host, 'div', { className: 'st-paper', attrs: { 'data-paper-id': String(paperId) } });
  const head = ui.createBlock(root, 'div', { className: 'st-paper__head' });
  const doors = ui.createBlock(root, 'div', { className: 'st-paper__doors', attrs: { role: 'group' } });
  let gone = false;
  let seq = 0;
  let shown = '';
  const draw = async () => {
    const mine = ++seq;
    const data = await stPaperCardData(paperId).catch(() => null);
    if (gone || mine !== seq || !data) return;
    const key = JSON.stringify([data.paper.name, note, data.doors]);
    if (key === shown) return;
    shown = key;
    // The door the focus was on keeps it.
    const active = document.activeElement;
    const held = active && doors.contains(active) ? active.getAttribute('data-door') : null;
    head.replaceChildren();
    ui.createBlock(head, 'span', { className: 'st-paper__name', text: data.paper.name, attrs: { role: 'heading', 'aria-level': String(level) } });
    if (note) ui.createBlock(head, 'span', { className: 'st-paper__note', text: note });
    doors.replaceChildren();
    doors.setAttribute('aria-label', `${data.paper.name}: ways in`);
    doors.hidden = !data.doors.length;
    for (const d of data.doors) {
      const b = ui.createFigureButton(doors, { id: `study.paper.${paperId}.${d.door}.${d.ref}`, label: d.label, icon: d.icon, size: 'sm', title: d.hint, figure: d.figure, figureLabel: d.figureLabel, command: 'study.paper.open', args: [paperId, d.door, d.ref] });
      b.element.classList.add('st-paper__door');
      b.element.setAttribute('data-door', `${d.door}:${d.ref}`);
      if (held === `${d.door}:${d.ref}`) b.element.focus();
    }
  };
  // The tools' reports are read once something shows them.
  stProgressWant();
  const offs = [onRecordChanged(() => void draw()), bus.on('progress', () => void draw())];
  void draw();
  return {
    element: root,
    refresh: () => draw(),
    dispose() { gone = true; for (const off of offs) stOff(off); root.remove(); },
  };
}

function registerPaperCard(context) {
  context.subscriptions.push(_api.commands.registerCommand('study.paper.open', async (paperId, door, ref, page) => {
    if (paperId == null || !door) return undefined;
    const opened = await stPaperOpen(paperId, String(door), ref, page).catch(() => false);
    if (!opened) await _api.window.showInformationMessage('Nothing to open here any more: the file, the page or the tool behind this is gone.');
    return opened;
  }));
}
