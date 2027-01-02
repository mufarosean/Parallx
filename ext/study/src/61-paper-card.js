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
// Home and Papers (62-papers.js) use it; on Papers it also shows every other
// file the paper holds, each a door by its own name, and the paper's menu. A
// right-click on a door opens its menu: Open, and Remove from the paper for a
// file or a page (the guide's page count too), or something new in a tool.

/** The ties of the record (st_paper_ties) as last read: what a paper's groups are worked out from, wherever that has to be at once. */
let _stTies = [];

/** Read the ties again; resolves with them. */
async function stTiesLoad() {
  try { _stTies = await stRecTies(); } catch { /* the last read stands */ }
  return _stTies;
}

/**
 * The groups of a tool's items that are a paper's: those whose name is the
 * paper's (as Progress matches them: by name, then Also Called), and those
 * tied to it by hand (st_paper_ties, by the provider's id). A tie wins over
 * the names: a group tied to another paper of the subject is not this one's.
 */
function stPaperGroups(paper, providerGroups, providerId = '', ties = _stTies) {
  if (!paper) return [];
  const groups = providerGroups || [];
  const own = (ties || []).filter((t) => providerId && t.providerId === String(providerId) && Number(t.subjectId) === Number(paper.subjectId));
  const here = new Set(own.filter((t) => Number(t.paperId) === Number(paper.id)).map((t) => t.groupKey));
  const elsewhere = new Set(own.filter((t) => Number(t.paperId) !== Number(paper.id)).map((t) => t.groupKey));
  const named = (stProgressMatch([{ name: paper.name, also: paper.alsoCalled }], groups).matched[0] || []).filter((g) => !elsewhere.has(String(g.group ?? '')));
  return [...named, ...groups.filter((g) => here.has(String(g.group ?? '')) && !named.includes(g))];
}

/** The keys of a paper's groups that hold items. */
const stPaperGroupKeys = (paper, groups, providerId) => [...new Set(stPaperGroups(paper, groups, providerId).filter((g) => stProgressCountsOf(g).reduce((a, n) => a + n, 0) > 0).map((g) => String(g.group ?? '')).filter(Boolean))];

/**
 * A paper's doors, in their order: [{ door: 'guide' | 'source' | 'notes' |
 * 'tool', ref (the file's id, or the provider's), label, icon, figure,
 * figureLabel, hint, item (a file's or page's key on the paper, as
 * stPapersItemsOf gives it), pages (the guide's count) }]. With `all`, the
 * files behind no other door have one each, by name. `files` are the paper's (stRecPaperFiles),
 * `providers` the tools' reports ([{ id, name, canOpen, groups }]). Only a
 * door with something behind it is in the list.
 */
function stPaperDoors(paper, files, providers = [], all = false, bank = []) {
  if (!paper) return [];
  const out = [];
  const list = files || [];
  const guide = list.find((f) => f.kind === 'guide' && f.path);
  if (guide) {
    const pages = Number(guide.pages) || Number(paper.guidePages) || 0;
    const at = Math.max(1, Math.min(pages || Infinity, Number(guide.pageReached) || 1));
    out.push({ door: 'guide', ref: guide.id, label: 'Guide', icon: 'book-open', figure: pages ? `p. ${at}` : '', figureLabel: pages ? `page ${at} of ${pages}` : '', hint: `Open the guide of ${paper.name}${pages ? ` at page ${at}` : ''}.`, item: String(guide.id), pages });
  }
  const source = list.find((f) => f.kind === 'source' && f.path);
  if (source) out.push({ door: 'source', ref: source.id, label: 'Source', icon: 'file-text', figure: '', figureLabel: '', hint: `Open the source of ${paper.name}.`, item: String(source.id) });
  const notesFile = list.find((f) => f.kind === 'notes' && f.pageId);
  if (paper.notesPageId || notesFile) out.push({ door: 'notes', ref: paper.notesPageId || notesFile.pageId, label: 'Notes', icon: 'pencil', figure: '', figureLabel: '', hint: `Open your notes on ${paper.name}.`, item: paper.notesPageId ? 'notes' : String(notesFile.id) });
  if (all) {
    const have = new Set(out.map((d) => d.item));
    for (const it of stPapersItemsOf(paper, list)) {
      if (have.has(it.key)) continue;
      // Its own name, unless another door has it already (a second guide called "Clark (2003) guide"): then the whole of it.
      const short = stPaperFileName(it.label, paper.name).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
      const label = out.some((d) => d.label.toLowerCase() === short.toLowerCase()) ? stUnitStem(it.label) : short;
      out.push({ door: 'item', ref: it.key, label, icon: it.kind === 'guide' ? 'book-open' : it.kind === 'notes' ? 'pencil' : 'file-text', figure: '', figureLabel: '', hint: `Open ${stUnitStem(it.label)}.`, item: it.key });
    }
  }
  out.push(...stPaperBankDoors(paper, bank));
  for (const p of providers || []) {
    if (!p || !p.canOpen) continue;
    const mine = stPaperGroups(paper, p.groups, p.id);
    const counts = mine.reduce((a, g) => stProgressAdd(a, stProgressCountsOf(g)), stProgressZero());
    const total = counts[0] + counts[1] + counts[2] + counts[3];
    if (!total) continue;
    // The tool's own words for how much there is, when it gives them; else how many of them are done well.
    const own = typeof p.figure === 'string' ? p.figure.trim() : '';
    // What the tool left open for the paper, each a button of its own beside the door ("Quiz 2 of 4").
    const saved = (Array.isArray(p.saved) ? p.saved : []).filter((x) => x && !x.done && String(x.id || '') && String(x.label || '').trim()).map((x) => ({ id: String(x.id), label: String(x.label).trim(), detail: typeof x.detail === 'string' ? x.detail.trim() : '' }));
    // The tool's own action for something new (its newLabel) is in the door's menu.
    const make = typeof p.newLabel === 'string' ? p.newLabel.trim() : '';
    // A figure is shown as the tool wrote it; spoken, its middle dots are commas.
    const spoken = own.replace(/\s*·\s*/g, ', ');
    out.push({ door: 'tool', ref: p.id, label: p.name, icon: 'square-pen', figure: own || `${counts[0]} of ${total}`, figureLabel: spoken || `${counts[0]} right of ${total}`, hint: `Open ${p.name.toLowerCase()} of ${paper.name}${saved.length ? ', going on with what you left open' : ''}.`, ...(saved.length ? { saved, savedLabel: typeof p.savedLabel === 'string' ? p.savedLabel.trim() : '' } : {}), ...(make ? { make } : {}) });
  }
  return out;
}

/** The tools that hold work Study does not hold itself: problems, quizzes and exams are its own. */
const stProgressOthers = () => [..._stProgressProviders.values()].filter(({ provider }) => !(Array.isArray(provider.workKinds) && provider.workKinds.some((k) => k === 'problems' || k === 'quiz' || k === 'exam')));

/** The tools' reports as stPaperDoors takes them: each with its name, its groups and whether it can open its work. */
function stPaperProviders() {
  return stProgressOthers().map(({ provider, groups }) => ({
    id: provider.id, name: String(provider.displayName || provider.id),
    canOpen: typeof provider.openWork === 'function' || typeof provider.open === 'function',
    groups: groups || [],
    ...(typeof provider.openWork === 'function' && typeof provider.newLabel === 'string' ? { newLabel: provider.newLabel } : {}),
    ...(typeof provider.savedLabel === 'string' ? { savedLabel: provider.savedLabel } : {}),
  }));
}

/** Ask a tool something about a paper's groups (its figure, what it saved); what it cannot say in time is left out. */
function stPaperAsk(fn, keys, fallback, atMost = 3000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), atMost);
    Promise.resolve().then(() => fn(keys)).then((v) => { clearTimeout(timer); resolve(v ?? fallback); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

/** The tools' reports for one paper: stPaperProviders with each tool's own figure and saved things for the paper's groups. */
async function stPaperProvidersFor(paper) {
  const entries = stProgressOthers();
  return Promise.all(stPaperProviders().map(async (p, i) => {
    const { provider } = entries[i];
    const keys = stPaperGroupKeys(paper, p.groups, p.id);
    if (!keys.length) return p;
    const [figure, saved] = await Promise.all([
      typeof provider.figure === 'function' ? stPaperAsk((k) => provider.figure(k), keys, '') : '',
      typeof provider.saved === 'function' ? stPaperAsk((k) => provider.saved(k), keys, []) : [],
    ]);
    return { ...p, figure: typeof figure === 'string' ? figure : '', saved: Array.isArray(saved) ? saved : [] };
  }));
}

/** A paper with its files and doors, read now: { paper, files, doors }, or null when Study has no such paper. */
async function stPaperCardData(paperId, all = false) {
  const paper = await stRecPaper(paperId);
  if (!paper) return null;
  await stTiesLoad();
  const files = await stRecPaperFiles(paper.subjectId, paper.id);
  return { paper, files, doors: stPaperDoors(paper, files, await stPaperProvidersFor(paper), all, await stBankRows(paper.subjectId)) };
}

/** The file that was not where it was placed when it was last asked for: { name, at }. */
let _stFileGone = null;

/** Open a file of a paper, at a page when one is given. */
async function stPaperOpenFile(file, page = 0) {
  const path = file && file.path ? stSubjectFolderPath(file.path) : '';
  if (!path) return false;
  // A file moved or deleted since it was placed: said in words, never opened as an error with the clock over it.
  const fs = _api.workspace && _api.workspace.fs;
  if (fs && typeof fs.exists === 'function' && (await fs.exists(stUriOf(path)).catch(() => true)) === false) { _stFileGone = { name: path.split(/[\\/]/).pop(), at: Date.now() }; return false; }
  await _api.editors.openFileEditor(stUriOf(path), page > 0 ? { reveal: { page } } : {});
  return true;
}

/** The kind of planned work a task of each kind is, as the progress seam names it. */
const ST_WORK_OF_KIND = { problems: 'problems', mixed: 'problems', hard: 'problems', new: 'problems', starred: 'problems', due: 'problems', cards: 'cards', quiz: 'quiz', exam: 'exam' };

/**
 * The tools that hold a kind of planned work ('problems', 'cards', 'quiz')
 * for these papers ([{ name, also }]): [{ id, provider, groups: [the
 * provider's keys] }]. A tool is one only when it says it holds that kind
 * (its provider's workKinds) and reports items in a group that is one of the
 * papers'; a quiz of a series and a practice exam are the tool's own, of no paper. `providers`
 * are the tools' reports ([{ provider, groups }]).
 */
function stWorkHolders(what, units, providers) {
  const out = [];
  for (const { provider, groups } of providers || []) {
    if (!provider || !Array.isArray(provider.workKinds) || !provider.workKinds.includes(what)) continue;
    if (what === 'quiz' || what === 'exam') { out.push({ id: String(provider.id), provider, groups: [] }); continue; }
    // Each paper's groups as its doors have them: its name's, and those tied to it (a unit with an id).
    const keys = [...new Set((units || []).flatMap((u) => stPaperGroupKeys({ id: u.id, subjectId: u.subjectId, name: u.name, alsoCalled: u.also }, groups || [], provider.id)))];
    if (keys.length) out.push({ id: String(provider.id), provider, groups: keys });
  }
  return out;
}

/** Can one of these holders open the work: by openWork, or (not a quiz) by showing its groups. */
const stWorkCanOpen = (what, holders) => holders.some((h) => typeof h.provider.openWork === 'function' || (what !== 'quiz' && what !== 'exam' && typeof h.provider.open === 'function'));

/**
 * Open planned work of a kind on these papers in the tool that holds it:
 * its openWork with the groups and what the task adds (`more`: a range, a
 * count, a state, the title). A tool that answers false is not asked to show
 * its groups instead: that would open all of them where the task named
 * problems 4 to 6, so the next holder is asked. Only a tool with no openWork
 * is opened on its groups. Each holder in turn; resolves false when none took
 * it, and the caller says there is nothing to open.
 */
async function stWorkOpen(what, units, more = {}, providers = [..._stProgressProviders.values()]) {
  for (const { provider, groups } of stWorkHolders(what, units, providers)) {
    try {
      if (typeof provider.openWork === 'function') {
        if ((await provider.openWork({ what, ...(groups.length ? { groups } : {}), ...more })) === true) return true;
        continue;
      }
      if (what !== 'quiz' && what !== 'exam' && typeof provider.open === 'function' && (await provider.open(groups, more.state || 'rest')) !== false) return true;
    } catch (err) { console.warn('[Study] a tool could not open the work:', err && err.message); }
  }
  return false;
}

/**
 * A paper's door into a tool (`providerId`): the tool's openWork with the
 * paper's groups, as the kind of work the tool says it holds, else its open
 * on the items not yet done. Resolves false when the tool did not take it.
 */
async function stPaperOpenTool(paper, providerId = '') {
  await stTiesLoad();
  for (const [id, { provider, groups }] of _stProgressProviders) {
    if (providerId && id !== String(providerId)) continue;
    const mine = [...new Set(stPaperGroups(paper, groups, id).map((g) => String(g.group ?? '')).filter(Boolean))];
    if (!mine.length) continue;
    const what = (Array.isArray(provider.workKinds) ? provider.workKinds : []).find((k) => k !== 'quiz' && k !== 'exam') || '';
    try {
      if (typeof provider.openWork === 'function') {
        // The tool's own view of these items first; else what it saved for them and left open, carried on
        // (the latest it lists); else something new on them (a quiz on the paper); else the work of its kind.
        if ((await provider.openWork({ what: 'items', groups: mine, title: paper.name })) === true) return true;
        const open = typeof provider.saved === 'function' ? (await stPaperAsk((k) => provider.saved(k), mine, [])) : [];
        const left = (Array.isArray(open) ? open : []).find((x) => x && !x.done && String(x.id || ''));
        if (left && (await provider.openWork({ what: 'saved', id: String(left.id), groups: mine, title: paper.name })) === true) return true;
        for (const w of ['new', what].filter(Boolean)) if ((await provider.openWork({ what: w, groups: mine, title: paper.name })) === true) return true;
      }
      if (typeof provider.open === 'function' && (await provider.open(mine, 'rest')) !== false) return true;
    } catch (err) { console.warn('[Study] a tool could not open the work:', err && err.message); }
  }
  return false;
}

/** Something new on a paper's groups in a tool (its New Quiz), whatever it left open. Resolves false when the tool did not take it. */
async function stPaperOpenNew(paper, providerId) {
  const entry = _stProgressProviders.get(String(providerId));
  if (!entry || typeof entry.provider.openWork !== 'function') return false;
  await stTiesLoad();
  const mine = [...new Set(stPaperGroups(paper, entry.groups, providerId).map((g) => String(g.group ?? '')).filter(Boolean))];
  if (!mine.length) return false;
  try { return (await entry.provider.openWork({ what: 'new', groups: mine, title: paper.name })) === true; } catch (err) { console.warn('[Study] a tool could not start the work:', err && err.message); return false; }
}

/** A thing a tool saved for a paper (`savedId`, as its saved() named it), opened where it was left. Resolves false when the tool does not have it any more. */
async function stPaperOpenSaved(paper, providerId, savedId) {
  const entry = _stProgressProviders.get(String(providerId));
  if (!entry || typeof entry.provider.openWork !== 'function' || !savedId) return false;
  await stTiesLoad();
  const mine = [...new Set(stPaperGroups(paper, entry.groups, providerId).map((g) => String(g.group ?? '')).filter(Boolean))];
  try { return (await entry.provider.openWork({ what: 'saved', id: String(savedId), groups: mine, title: paper.name })) === true; } catch (err) { console.warn('[Study] a tool could not open what it saved:', err && err.message); return false; }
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
  if (door === 'question' || door === 'problem') { await stOpenPane({ view: 'questions', subjectId: paper.subjectId, paper: String(paper.id), kind: door }); return true; }
  if (door === 'item') return stPapersOpenItem(paper.id, ref);
  if (door === 'tool') return stPaperOpenTool(paper, ref);
  if (door === 'saved') return stPaperOpenSaved(paper, ref, page);
  if (door === 'new') return stPaperOpenNew(paper, ref);
  return false;
}

/** A door's menu: Open; a file or page can be taken off the paper, the guide's page count changed; a tool's own new thing ("New Quiz") begun. */
function stPaperDoorMenu(paper, d) {
  const run = (...args) => () => void _api.commands.executeCommand(...args);
  if (d.item) return stPapersItemMenuItems(paper, d.item, d.door === 'guide');
  return [
    { label: 'Open', icon: 'arrow-up-right', onSelect: run('study.paper.open', paper.id, d.door, d.ref) },
    ...(d.door === 'question' || d.door === 'problem' ? [{ label: 'New Quiz…', icon: 'plus', onSelect: run('study.newQuiz', { subjectId: paper.subjectId, filter: { paperId: paper.id, kind: d.door } }) }] : []),
    ...(d.make ? [{ label: d.make, icon: 'plus', onSelect: run('study.paper.open', paper.id, 'new', d.ref) }] : []),
  ];
}

/**
 * Draw a paper in `host`: its name (a heading of `level`) and its doors.
 * With `whole` (Papers), every file it holds has a door, its menu is on its
 * name's line, and a paper that holds nothing offers what to give it.
 * Returns { element, refresh(), dispose() }: it draws itself again
 * when the record or a tool's report changes; refresh() asks for that now.
 */
function stPaperCard(host, paperId, { level = 3, whole = false } = {}) {
  const ui = _api.ui;
  const root = ui.createBlock(host, 'div', { className: 'st-paper', attrs: { 'data-paper-id': String(paperId) } });
  const head = ui.createBlock(root, 'div', { className: 'st-paper__head' });
  const doors = ui.createBlock(root, 'div', { className: 'st-paper__doors', attrs: { role: 'group' } });
  let gone = false;
  let seq = 0;
  let shown = '';
  const draw = async () => {
    const mine = ++seq;
    const data = await stPaperCardData(paperId, whole).catch(() => null);
    if (gone || mine !== seq || !data) return;
    const bare = whole && !data.doors.some((d) => d.item);
    const key = JSON.stringify([data.paper.name, bare, data.doors]);
    if (key === shown) return;
    shown = key;
    // The door the focus was on keeps it.
    const active = document.activeElement;
    const held = active && doors.contains(active) ? active.getAttribute('data-door') : null;
    const heldMore = !!active && head.contains(active);
    head.replaceChildren();
    ui.createBlock(head, 'span', { className: 'st-paper__name', text: data.paper.name, attrs: { role: 'heading', 'aria-level': String(level) } });
    if (whole) {
      const more = ui.createIconButton(head, { id: `study.papers.more.${paperId}`, icon: 'ellipsis', title: `More Actions for ${data.paper.name}`, size: 'sm', command: 'study.papers.action', args: [paperId, 'menu'] });
      more.setAttribute('aria-haspopup', 'menu');
      if (heldMore) more.focus();
    }
    doors.replaceChildren();
    doors.setAttribute('aria-label', `${data.paper.name}: ways in`);
    doors.hidden = !data.doors.length && !bare;
    // Nothing of its own yet: what to give it stands where its doors will be.
    if (bare) for (const [what, label, icon, title] of [
      ['attachGuide', 'Attach Guide…', 'book-open', `A file of the workspace as the guide you read for ${data.paper.name}.`],
      ['attachSource', 'Attach Source…', 'file-text', 'A file of the workspace as the paper itself.'],
      ['makeNotes', 'Make Notes Page', 'file-plus', `A page for your notes on ${data.paper.name}, made now.`],
    ]) ui.createFigureButton(doors, { id: `study.papers.${what}.${paperId}`, label, icon, size: 'sm', title, figure: '', command: 'study.papers.action', args: [paperId, what] }).element.classList.add('st-paper__door');
    for (const d of data.doors) {
      const b = ui.createFigureButton(doors, { id: `study.paper.${paperId}.${d.door}.${d.ref}`, label: d.label, icon: d.icon, size: 'sm', title: d.hint, figure: d.figure, figureLabel: d.figureLabel, command: 'study.paper.open', args: [paperId, d.door, d.ref] });
      b.element.classList.add('st-paper__door');
      b.element.setAttribute('data-door', `${d.door}:${d.ref}`);
      if (held === `${d.door}:${d.ref}`) b.element.focus();
      // What the tool saved for the paper and left open (a quiz on it): a door beside its own, opened where it was left.
      for (const sv of d.saved || []) {
        const key = `saved:${d.ref}:${sv.id}`;
        const one = ui.createFigureButton(doors, { id: `study.paper.${paperId}.saved.${d.ref}.${sv.id}`, label: d.savedLabel || sv.label, icon: 'list-checks', size: 'sm', title: `Go on with ${sv.label} where you left it${sv.detail ? ` (${sv.detail})` : ''}, in ${d.label.toLowerCase()}.`, figure: sv.detail.split(',')[0], figureLabel: `${sv.label}${sv.detail ? `, ${sv.detail}` : ''}`, command: 'study.paper.open', args: [paperId, 'saved', d.ref, sv.id] });
        one.element.classList.add('st-paper__door');
        one.element.setAttribute('data-door', key);
        if (held === key) one.element.focus();
      }
      // Its menu: a right-click, a press held, the menu key.
      b.element.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        ui.showContextMenu(e.button === 2 ? { x: e.clientX, y: e.clientY } : b.element, stPaperDoorMenu(data.paper, d));
      });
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
