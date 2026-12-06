// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 50: SIDEBAR VIEW
// ═══════════════════════════════════════════════════════════════════════════════
//
// The desk (mockup section 10): every material with its coverage and, for the
// expanded PDF, its chapters; the sessions open now and the finished ones
// under them; the question banks folded, each one studiable (a row opens the
// setup sheet on that bank). Select Materials turns the icon
// column into checks and Study Together starts one session over the pick.
// Chrome is the kit's (icon buttons, section labels, the empty state, the
// context menu, the confirm modal); the rows are Study's own rules on tokens.
// Repaints on bus 'data' and 'session'; every listener goes on dispose.

/** Mode word for a session row and the toolbar scope line. */
const ST_MODE_LABELS = { practice: 'Practice', test: 'Test', learn: 'Learn', weak: 'Weak Spots' };
/** Answer-format word for the toolbar scope line. */
const ST_ANSWER_LABELS = { choose: 'Choose', type: 'Type', mixed: 'Mixed' };

/** bus.on returns a dispose; accept a function or a disposable so the part
 *  works whichever shape 00-header.js settles on. */
function stOff(handle) {
  try {
    if (typeof handle === 'function') handle();
    else if (handle && typeof handle.dispose === 'function') handle.dispose();
  } catch { /* noop */ }
}

/** The icon for a material row, by kind. */
function stMaterialIcon(kind) {
  if (kind === 'pdf' || kind === 'text') return 'file-text';
  if (kind === 'canvas') return 'notebook-text';
  return 'database';
}

/** "today", "yesterday", a weekday within the week, else "3 Oct". Local
 *  dates on purpose: the sidebar says when the owner studied, in their day. */
function stRelativeDay(ts, now) {
  if (!ts) return '';
  const a = new Date(ts), b = new Date(now);
  const dayA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const dayB = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  const days = Math.round((dayB - dayA) / DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return a.toLocaleDateString(undefined, { weekday: 'short' });
  return a.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** A two-segment coverage bar: green share clean, accent share answered but
 *  not clean (weak or stale). `className` is st-mini (sidebar) or st-ocov. */
function stCoverageBar(className, cov) {
  const bar = el('span', className);
  const total = cov && cov.total ? cov.total : 0;
  const clean = total ? Math.round((cov.clean / total) * 100) : 0;
  const working = total ? Math.round(((cov.weak + cov.stale) / total) * 100) : 0;
  const c = el('i', 'st-cov-c'); c.style.width = `${clean}%`; bar.appendChild(c);
  const w = el('i', 'st-cov-w'); w.style.width = `${working}%`; bar.appendChild(w);
  bar.title = total ? `${cov.clean} of ${total} concepts clean` : 'No concepts yet';
  return bar;
}

/** stCoverage over a concept list with the configured stale window. */
function stCoverageOf(concepts, now) {
  return stCoverage(concepts || [], now, { staleDays: Number(cfg('staleDays', 14)) || 14 });
}

/** Flatten the canvas page tree into quick-pick rows, path as the description. */
function stFlattenPageTree(nodes, path = [], out = []) {
  for (const n of nodes || []) {
    const title = n.title || n.name || 'Untitled';
    out.push({ label: title, description: path.join(' / '), id: n.id });
    if (Array.isArray(n.children) && n.children.length) stFlattenPageTree(n.children, [...path, title], out);
  }
  return out;
}

/** Add Document…: the workspace pick (PDFs and notes files), ingest, then the
 *  setup sheet. Shared by the Materials row's + menu and the empty state. */
async function stAddPdfFlow() {
  const fsPath = await stPickWorkspaceDocument();
  if (!fsPath) return;
  const material = await stIngestDocument(fsPath);
  _emitDataChanged();
  if (material) await stOpenSetup({ materialIds: [material.id] });
}

/** Add Canvas Page…: a quick pick over the page tree, ingest, then the sheet. */
async function stAddCanvasPageFlow() {
  let tree = [];
  try { tree = await _api.workspace.getCanvasPageTree(); } catch { tree = []; }
  const items = stFlattenPageTree(tree);
  if (!items.length) {
    await _api.window.showInformationMessage('No canvas pages in this workspace.');
    return;
  }
  const pick = await _api.window.showQuickPick(items, { placeholder: 'Choose a page', matchOnDescription: true });
  if (!pick || !pick.id) return;
  const material = await stIngestCanvasPage(pick.id);
  _emitDataChanged();
  if (material) await stOpenSetup({ materialIds: [material.id] });
}

function createSidebarView(container) {
  injectStyles();
  const root = el('div', 'st-sb');
  container.appendChild(root);

  const state = {
    disposed: false,
    selecting: false,
    picked: new Set(),
    expandedId: null,
    banksOpen: false,
  };

  // No header row of its own: the workbench's container header already
  // carries ⋯ (Add Material…, Import Questions…, Import Examiner's Report…).
  // Select Materials and + sit at the right of the Materials label row
  // (authoring guide §6.6), drawn on every paint.
  const selectIcon = _api.icons && typeof _api.icons.hasIcon === 'function' && _api.icons.hasIcon('check-square') ? 'check-square' : 'square-check';
  const toggleSelecting = () => {
    state.selecting = !state.selecting;
    if (!state.selecting) { state.picked.clear(); stSetPicked([]); }
    void paint();
  };
  const materialActions = (row, { withSelect }) => {
    row.appendChild(el('span', 'st-sp'));
    if (withSelect) {
      const selectBtn = _api.ui.createIconButton(row, { id: 'study.side.select',
        icon: selectIcon, title: state.selecting ? 'Stop Selecting' : 'Select Materials', size: 'sm',
        onClick: () => toggleSelecting(),
      });
      selectBtn.classList.add('st-sb__select');
      selectBtn.setAttribute('aria-pressed', state.selecting ? 'true' : 'false');
      selectBtn.classList.toggle('st-sb__btn--on', state.selecting);
    }
    const addBtn = _api.ui.createIconButton(row, { id: 'study.side.addMaterial',
      icon: 'plus', title: 'Add Material', size: 'sm',
      onClick: () => {
        _api.ui.showContextMenu(addBtn, [
          { label: 'Add Document…', icon: 'file-text', onSelect: () => void stAddPdfFlow() },
          { label: 'Add Canvas Page…', icon: 'notebook-text', onSelect: () => void stAddCanvasPageFlow() },
        ], { anchorPosition: 'below' });
      },
    });
    addBtn.classList.add('st-sb__add');
  };

  const body = el('div', 'st-sb__body');
  root.appendChild(body);

  // ── Rows ──
  const sectionLabel = (host, text, count, { fold = null, actions = null } = {}) => {
    const row = el('div', 'st-sb__secl' + (fold ? ' st-sb__secl--fold' : ''));
    const label = _api.ui.createSectionLabel(null, text);
    if (fold) {
      const chev = el('span', '');
      chev.innerHTML = icon(fold.open ? 'chevron-down' : 'chevron-right', 12);
      label.prepend(chev);
      label.addEventListener('click', () => fold.onToggle());
      label.setAttribute('role', 'button');
      label.setAttribute('aria-expanded', fold.open ? 'true' : 'false');
      // Reachable and worked by keys, as a button is; the focus is on it again after the fold repaints.
      label.tabIndex = 0;
      stDeclare(label, `study.side.fold.${text.toLowerCase().replace(/\s+/g, '-')}`, text);
      label.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fold.onToggle(); } });
    }
    if (count != null) label.appendChild(el('span', 'st-sb__n', String(count)));
    row.appendChild(label);
    if (actions) actions(row);
    host.appendChild(row);
    return row;
  };

  const materialRow = (m, cov, concepts) => {
    const row = el('div', 'st-sb__it st-sb__it--material');
    row.dataset.materialId = String(m.id);
    row.title = m.label;
    if (state.selecting) {
      const on = state.picked.has(m.id);
      const ck = el('span', 'st-sb__ck' + (on ? ' st-sb__ck--on' : ''));
      ck.innerHTML = icon('check', 12);
      row.appendChild(ck);
      if (on) row.classList.add('st-sb__it--picked');
    } else {
      const ic = el('span', '');
      ic.innerHTML = icon(stMaterialIcon(m.kind), 14);
      row.appendChild(ic);
    }
    const nm = el('span', 'st-sb__nm', m.label);
    nm.title = m.label;
    row.appendChild(nm);
    row.appendChild(stCoverageBar('st-mini', cov));
    row.addEventListener('click', () => {
      if (state.selecting) {
        if (state.picked.has(m.id)) state.picked.delete(m.id); else state.picked.add(m.id);
        stSetPicked([...state.picked]); // the Study Together command reads the pick
        void paint();
        return;
      }
      state.expandedId = m.id;
      void paint();
      void stOpenSetup({ materialIds: [m.id] });
    });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [
        { label: 'Learn', icon: 'book-open', onSelect: () => void stOpenPane({ view: 'learn', materialId: m.id, sectionId: 0 }) },
        { label: 'Study…', icon: 'px-study', onSelect: () => void stOpenSetup({ materialIds: [m.id] }) },
        { separator: true },
        { label: 'Remove…', icon: 'trash', danger: true, onSelect: () => void removeMaterial(m, concepts) },
      ]);
    });
    return row;
  };

  const chapterRow = (m, s, concepts, now) => {
    const row = el('div', 'st-sb__it st-sb__it--sub');
    row.dataset.sectionId = String(s.id);
    row.title = s.title;
    row.appendChild(el('span', 'st-sb__nm', s.title));
    // Filed under the chapter or on its pages, so a parent chapter counts its subsections'.
    const from = Number(s.pageFrom) || 0, to = Number(s.pageTo) || from;
    const inSection = concepts.filter((c) => c.sectionId === s.id || (from && c.page >= from && c.page <= to));
    const cov = stCoverageOf(inSection, now);
    let text, cls = 'st-sb__r';
    if (!inSection.length) { text = 'no bank'; cls += ' st-faint'; }
    else if (cov.clean === cov.total) text = 'clean';
    else { text = `${cov.clean} / ${cov.total}`; if (cov.weak > 0) cls += ' st-sb__r--weak'; }
    row.appendChild(el('span', cls, text));
    row.addEventListener('click', () => void stOpenSetup({ materialIds: [m.id], sectionId: s.id }));
    return row;
  };

  const sessionRow = (s, items, now) => {
    const row = el('div', 'st-sb__it st-sb__it--session');
    row.dataset.sessionId = String(s.id);
    const finished = !!s.finishedAt;
    const name = `${s.name} · ${ST_MODE_LABELS[s.mode] || s.mode}`;
    row.title = name;
    if (!finished) {
      row.appendChild(el('span', 'st-sb__live'));
    } else {
      const ic = el('span', '');
      ic.innerHTML = icon('px-study', 14);
      row.appendChild(ic);
    }
    row.appendChild(el('span', 'st-sb__nm', name));
    const list = items || [];
    const lastDraw = list.reduce((m, i) => Math.max(m, i.draw || 0), 0);
    const drawItems = list.filter((i) => (i.draw || 0) === lastDraw);
    const total = drawItems.length || s.size || 0;
    if (!finished) {
      const answered = drawItems.filter((i) => i.status && i.status !== 'pending').length;
      row.appendChild(el('span', 'st-sb__r', `${answered} / ${total}`));
    } else {
      const right = drawItems.filter((i) => i.status === 'right').length;
      row.appendChild(el('span', 'st-sb__r', `${right}/${total} · ${stRelativeDay(s.finishedAt, now)}`));
    }
    row.addEventListener('click', () => void stOpenPane({ view: finished ? 'results' : 'session', sessionId: s.id }));
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [
        { label: 'Delete Session…', icon: 'trash', danger: true, onSelect: () => void deleteSession(s) },
      ]);
    });
    return row;
  };

  const bankRow = (b) => {
    const row = el('div', 'st-sb__it st-sb__it--bank');
    row.dataset.bankId = String(b.id);
    const ic = el('span', '');
    ic.innerHTML = icon('database', 14);
    row.appendChild(ic);
    const nm = el('span', 'st-sb__nm', b.name);
    nm.title = b.name;
    row.appendChild(nm);
    row.title = b.name;
    row.appendChild(el('span', 'st-sb__r', String(b.count || 0)));
    // A bank is studiable: the row opens the setup sheet on it.
    row.addEventListener('click', () => void stOpenSetup({ bankIds: [b.id] }));
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [
        { label: 'Study…', icon: 'px-study', onSelect: () => void stOpenSetup({ bankIds: [b.id] }) },
        { separator: true },
        { label: 'Delete Bank…', icon: 'trash', danger: true, onSelect: () => void deleteBank(b) },
      ]);
    });
    return row;
  };

  // A subject: its name opens the setup sheet on all of it, its actions are
  // behind More Actions and the context menu (62-subject-view.js), then each
  // unit is a row that opens the unit's tab (67-unit-view.js), its setup one
  // press away in its own More Actions. The numbers are the
  // Questions database's, as it is now; a unit's mark says how far it is.
  const countText = (answered, total) => `${answered} of ${total}`;
  const subjectRows = (host, s) => {
    const row = _api.ui.createBlock(host, 'div', { className: 'st-sb__subj' });
    row.dataset.subjectId = String(s.id);
    // The units' bars take in the tools that report progress, and so do the counts: "answered of total" stays the questions'
    // (answered is Attempts over zero, as the Units database keeps it), and what each tool has rated of its own is added to both.
    // The count on the row is the one its tooltip gives and its mark follows: all three are `shown`.
    const progress = s.problem || typeof _api.ui.createStackedBar !== 'function' ? null : stProgressOfSubject(s.id);
    const others = (kinds) => (kinds || []).filter((k) => k.id !== ST_PROGRESS_QUESTIONS).reduce((t, k) => stProgressAdd(t, k.counts), stProgressZero());
    const shown = (answered, total, t) => {
      const n = answered + t[0] + t[1] + t[2];
      const m = total + t[0] + t[1] + t[2] + t[3];
      const tools = t[0] + t[1] + t[2] + t[3] > 0;
      return { n, m, text: countText(n, m), done: m > 0 && n >= m, started: n > 0, says: (questions) => `${countText(n, m)} ${tools ? 'answered or rated' : questions ? 'questions answered' : 'answered'}.` };
    };
    const whole = shown(s.answered, s.total, others(progress && progress.totals));
    // The subject's name goes to its place (its plan, Progress and units), Study… being in its actions; with no places point, to its setup.
    const toPlace = stPlacesOn();
    const head = _api.ui.createButton(row, { id: `study.side.subject.${s.id}`, label: s.name, icon: 'graduation-cap', kind: 'ghost', size: 'sm',
      title: s.problem || `${toPlace ? 'Open' : 'Study'} ${s.name}: ${whole.says(true)}`, command: toPlace ? 'study.openSubject' : 'study.studySubject', args: [s.id] });
    head.classList.add('st-sb__nav');
    stPlaceLink(head, { view: 'subject', subjectId: s.id }, { menu: false });
    _api.ui.createBlock(head, 'span', { className: 'st-sb__r' + (s.problem ? ' st-sb__r--weak' : ''), text: s.problem ? (s.problemTag || 'missing') : s.ready ? whole.text : '' });
    _api.ui.createIconButton(row, { id: `study.side.subject.${s.id}.more`, icon: 'ellipsis', title: 'More Actions', size: 'sm', command: 'study.subjectActions', args: [s.id] });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const own = stPlaceMenuItem({ view: 'subject', subjectId: s.id });
      _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [...own, ...(own.length ? [{ separator: true }] : []), ...stSubjectMenuItems(s)]);
    });
    planRow(host, s);
    progressRow(host, s);
    if (s.folded) return;
    // Each unit's thin bar is over every kind of work together, with that "N of M".
    for (const u of s.units) {
      const row = progress ? progress.rows.find((r) => r.rowId === u.rowId) : null;
      const all = row ? row.all : null;
      const line = _api.ui.createBlock(host, 'div', { className: 'st-sb__unit' });
      const count = shown(u.answered, u.total, others(row && row.kinds));
      const unit = _api.ui.createButton(line, { id: `study.side.unit.${s.id}.${u.rowId}`, label: u.name, icon: count.done ? 'circle-check' : count.started ? 'circle-dot' : 'circle', kind: 'ghost', size: 'sm',
        title: `Open ${u.name}: ${count.says(false)}`, command: 'study.openUnit', args: [s.id, u.rowId] });
      unit.classList.add('st-sb__nav', 'st-sb__nav--unit');
      stPlaceLink(unit, { view: 'unit', subjectId: s.id, rowId: u.rowId }, { menu: false });
      if (count.done) unit.classList.add('st-sb__nav--done');
      const counted = _api.ui.createBlock(unit, 'span', { className: 'st-sb__r', text: count.text });
      // The unit's own actions (its setup, Study…): More Actions beside the row, and its context menu.
      const more = _api.ui.createIconButton(line, { id: `study.side.unit.${s.id}.${u.rowId}.more`, icon: 'ellipsis', title: 'More Actions', size: 'sm', command: 'study.unitActions', args: [s.id, u.rowId] });
      more.classList.add('st-sb__unitmore');
      line.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const own = stPlaceMenuItem({ view: 'unit', subjectId: s.id, rowId: u.rowId });
        _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [...own, ...(own.length ? [{ separator: true }] : []), ...stUnitMenuItems(s, u)]);
      });
      if (!all || all[0] + all[1] + all[2] + all[3] === 0) continue;
      // Beside the button, not inside it: a button's contents are not read one by one, and the bar has its own name.
      // The name has the first line to itself; the bar runs under it, up to the count at the end of its line.
      line.classList.add('st-sb__unit--bar');
      const wide = counted.getBoundingClientRect().width;
      line.style.setProperty('--st-count-w', wide > 0 ? `${Math.ceil(wide)}px` : `${count.text.length}ch`);
      _api.ui.createStackedBar(line, { size: 'sm', label: stProgressBarName(u.name, '', all, ST_PROGRESS_WORDS), parts: stProgressParts(u.name, 'All work', all, ST_PROGRESS_WORDS) });
    }
    if (s.ready && !s.problem && !s.units.length) _api.ui.createBlock(host, 'div', { className: 'st-sb__none st-sb__none--unit', text: 'No units yet. Add them in Open Units.' });
  };

  // The subject's plan, under its name and over its units: the one whose exam has not passed and is soonest
  // (29-plans.js), its name and the days left; pressing it opens the plan's tab (66-plan-view.js).
  const planRow = (host, s) => {
    const { shown } = stPlansOfSubject(s.id);
    if (!shown) return;
    const left = shown.rules && shown.rules.exam ? stPlanDaysBetween(stPlanToday(), shown.rules.exam) : null;
    const words = left === null ? '' : left === 0 ? 'exam today' : `${left} ${left === 1 ? 'day' : 'days'} left`;
    const line = _api.ui.createBlock(host, 'div', { className: 'st-sb__plan' });
    const exam = shown.rules && shown.rules.exam ? `, exam ${stPlanDateWords(shown.rules.exam, { year: true, long: true })}` : '';
    const btn = _api.ui.createButton(line, { id: `study.side.plan.${s.id}`, label: shown.plan.name, icon: 'calendar', kind: 'ghost', size: 'sm',
      title: `Open the plan ${shown.plan.name}${exam}${words ? `: ${words}` : ''}.`, command: 'study.openPlan', args: [{ planId: shown.plan.id }] });
    btn.classList.add('st-sb__nav', 'st-sb__nav--plan');
    stPlaceLink(btn, { view: 'plan', planId: shown.plan.id });
    if (words) _api.ui.createBlock(btn, 'span', { className: 'st-sb__r', text: words });
  };

  // What he knows of the subject, unit by unit: its Progress tab (63-progress-view.js), under the plan and over the units.
  const progressRow = (host, s) => {
    if (s.problem || !s.ready) return;
    const line = _api.ui.createBlock(host, 'div', { className: 'st-sb__plan' });
    const btn = _api.ui.createButton(line, { id: `study.side.progress.${s.id}`, label: 'Progress', icon: 'bar-chart-3', kind: 'ghost', size: 'sm',
      title: `What you know of ${s.name}, unit by unit.`, command: 'study.openProgress', args: [s.id] });
    btn.classList.add('st-sb__nav', 'st-sb__nav--plan');
    stPlaceLink(btn, { view: 'progress', subjectId: s.id });
  };

  // ── Destructive flows, each behind the app's confirm modal ──
  async function removeMaterial(m, concepts) {
    const ok = await _api.window.showConfirmModal({
      message: `Remove ${m.label}?`,
      detail: `Its ${(concepts || []).length} concepts, their questions and every session over it go too. The file stays where it is.`,
      confirmLabel: 'Remove', danger: true,
    });
    if (!ok) return;
    await stDeleteMaterial(m.id);
    if (state.expandedId === m.id) state.expandedId = null;
    state.picked.delete(m.id);
    _emitDataChanged();
    await stCloseGoneSessionTabs();
  }
  async function deleteSession(s) {
    const ok = await _api.window.showConfirmModal({
      message: `Delete the session ${s.name}?`,
      detail: 'Its answers are already counted toward each concept; only the session record goes.',
      confirmLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    await stDeleteSession(s.id);
    _emitDataChanged();
    await stCloseGoneSessionTabs();
  }
  async function deleteBank(b) {
    const ok = await _api.window.showConfirmModal({
      message: `Delete the bank ${b.name}?`,
      detail: `Its ${b.count || 0} questions and every session over it go too.`,
      confirmLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    await stDeleteBank(b.id);
    _emitDataChanged();
    await stCloseGoneSessionTabs();
  }

  // ── Paint ──
  let painting = false, paintQueued = false;
  async function paint() {
    if (state.disposed) return;
    if (painting) { paintQueued = true; return; }
    painting = true;
    const token = stActivation();
    try {
      do {
        paintQueued = false;
        await paintOnce();
      } while (paintQueued && !state.disposed && stIsCurrent(token));
    } catch (err) {
      // Turned off mid-paint, or the view went: nothing to say.
      if (!state.disposed && stIsCurrent(token) && !stIsStopped(err)) console.warn('[Study] sidebar paint failed:', err);
    } finally { painting = false; }
  }

  // A repaint rebuilds the rows: the control he was on (by keyboard) has the focus again after it.
  async function paintOnce() {
    await paintRows();
    stMarkColumn(body);
    const id = state.refocus;
    state.refocus = '';
    if (!id || state.disposed || body.contains(document.activeElement)) return;
    const again = Array.from(body.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === id);
    if (again) again.focus();
  }

  async function paintRows() {
    const now = stNow();
    const materials = (await stListMaterials()) || [];
    const perMaterial = [];
    for (const m of materials) {
      const concepts = (await stListConcepts({ materialIds: [m.id] })) || [];
      const sections = stHasSections(m) && state.expandedId === m.id ? ((await stListSections(m.id)) || []) : [];
      perMaterial.push({ m, concepts, cov: stCoverageOf(concepts, now), sections });
    }
    const open = (await stListSessions({ open: true })) || [];
    const done = (await stListSessions({ open: false })) || [];
    const itemsBySession = new Map();
    for (const s of [...open, ...done]) itemsBySession.set(s.id, (await stListSessionItems(s.id)) || []);
    // A subject's bank is shown under Subjects, with its units.
    const banks = ((await stListBanks()) || []).filter((b) => !stIsSubjectBank(b));
    const subjects = stSubjectsShown();
    // The units' bars take in the tools that report progress: they are read once there is a subject to show them on.
    if (subjects.length) stProgressWant();
    const marked = (await stListMarkedQuestions()) || [];
    if (state.disposed) return;

    const focused = body.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : '';
    if (focused) state.refocus = focused;
    body.innerHTML = '';

    if (!materials.length && !banks.length && !open.length && !done.length && !subjects.length) {
      const empty = _api.ui.createEmptyState(body, {
        icon: 'px-study',
        headline: 'Nothing to study yet.',
        hint: 'Open a PDF and choose Study This Document, or add one here. A subject keeps its units, questions and work log in databases you can open.',
        action: { id: 'study.addPdf', label: 'Add PDF…', onClick: () => void stAddPdfFlow() },
      });
      if (stSubjectDoor()) _api.ui.createButton(empty, { id: 'study.side.newSubject', label: 'New Subject…', icon: 'plus', kind: 'ghost', size: 'sm', title: 'A subject: a page with its units, questions and work log.', command: 'study.newSubject' });
      return;
    }

    // Home first: today, where he stands, and the plan of every subject.
    {
      const home = _api.ui.createButton(body, { id: 'study.side.home', label: 'Home', icon: 'home', kind: 'ghost', size: 'sm', title: 'Today, where you stand, and the plan of every subject.', command: 'study.openHome' });
      home.classList.add('st-sb__home');
      stPlaceLink(home, { view: 'home' });
    }

    // The pick bar, while selecting.
    if (state.selecting) {
      const bar = el('div', 'st-sb__bar');
      const chosen = perMaterial.filter((p) => state.picked.has(p.m.id));
      const concepts = chosen.reduce((n, p) => n + p.cov.total, 0);
      const weak = chosen.reduce((n, p) => n + p.cov.weak, 0);
      const left = el('div', '');
      left.appendChild(el('b', '', `${chosen.length} ${chosen.length === 1 ? 'material' : 'materials'}`));
      left.appendChild(el('small', '', `${concepts} concepts · ${weak} weak`));
      bar.appendChild(left);
      _api.ui.createButton(bar, { id: 'study.side.studyTogether',
        label: 'Study Together', kind: 'primary', size: 'sm', disabled: chosen.length === 0,
        title: chosen.length ? 'One session over the picked materials, interleaved.' : 'Pick at least one material.',
        onClick: () => {
          const ids = chosen.map((p) => p.m.id);
          state.selecting = false;
          state.picked.clear();
          stSetPicked([]);
          void paint();
          void stOpenSetup({ materialIds: ids });
        },
      });
      body.appendChild(bar);
    }

    // Subjects, each with its units.
    if (stSubjectDoor()) {
      const subSec = _api.ui.createBlock(body, 'div', { className: 'st-sb__sec st-sb__sec--subjects' });
      sectionLabel(subSec, 'Subjects', subjects.length || null, { actions: (row) => {
        _api.ui.createBlock(row, 'span', { className: 'st-sp' });
        _api.ui.createIconButton(row, { id: 'study.side.newSubject', icon: 'plus', title: 'New Subject…', size: 'sm', command: 'study.newSubject' });
      } });
      if (!subjects.length) _api.ui.createBlock(subSec, 'div', { className: 'st-sb__none', text: 'No subjects yet.' });
      for (const s of subjects) subjectRows(subSec, s);
    }

    // Materials.
    const matSec = el('div', 'st-sb__sec st-sb__sec--materials');
    sectionLabel(matSec, 'Materials', materials.length, { actions: (row) => materialActions(row, { withSelect: materials.length > 0 }) });
    if (!materials.length) matSec.appendChild(el('div', 'st-sb__none', 'No materials yet.'));
    for (const p of perMaterial) {
      matSec.appendChild(materialRow(p.m, p.cov, p.concepts));
      if (!state.selecting) for (const s of p.sections) matSec.appendChild(chapterRow(p.m, s, p.concepts, now));
    }
    body.appendChild(matSec);

    // Review: what to come back to, across every material.
    const revSec = _api.ui.createBlock(body, 'div', { className: 'st-sb__sec st-sb__sec--review' });
    sectionLabel(revSec, 'Review', null);
    // Places: what is weak and what is marked, each with Start Session at its head.
    const weakBtn = _api.ui.createButton(revSec, { id: 'study.side.weakSpots', label: 'Weak Spots', icon: 'target', kind: 'ghost', size: 'sm',
      title: 'Weak Spots: the weakest concepts across every material, and a session over them.', command: 'study.weakSpots' });
    weakBtn.classList.add('st-sb__nav');
    stPlaceLink(weakBtn, { view: 'weak' });
    const markedBtn = _api.ui.createButton(revSec, { id: 'study.side.marked', label: 'Marked', icon: 'bookmark', kind: 'ghost', size: 'sm',
      title: 'Marked: the questions you marked to come back to, and a session over them.', command: 'study.studyMarked' });
    markedBtn.classList.add('st-sb__nav');
    stPlaceLink(markedBtn, { view: 'marked' });
    markedBtn.setAttribute('aria-label', `Marked, ${marked.length} ${marked.length === 1 ? 'question' : 'questions'}`);
    _api.ui.createBlock(markedBtn, 'span', { className: 'st-sb__r', text: String(marked.length) });

    // Sessions.
    if (open.length || done.length) {
      const sesSec = el('div', 'st-sb__sec st-sb__sec--sessions');
      sectionLabel(sesSec, 'Sessions', open.length ? `${open.length} open` : null);
      for (const s of open) sesSec.appendChild(sessionRow(s, itemsBySession.get(s.id), now));
      for (const s of done) sesSec.appendChild(sessionRow(s, itemsBySession.get(s.id), now));
      body.appendChild(sesSec);
    }

    // Question banks, folded.
    if (banks.length) {
      const bankSec = el('div', 'st-sb__sec st-sb__sec--banks');
      sectionLabel(bankSec, 'Question banks', banks.length, {
        fold: { open: state.banksOpen, onToggle: () => { state.banksOpen = !state.banksOpen; void paint(); } },
      });
      if (state.banksOpen) for (const b of banks) bankSec.appendChild(bankRow(b));
      body.appendChild(bankSec);
    }
  }

  const offData = onDataChanged(() => void paint());
  const offSession = bus.on('session', () => void paint());
  const offProgress = bus.on('progress', () => void paint());
  // A plan's days left move at local midnight.
  const newDay = stAtEachNewDay(() => void paint());
  const marks = stFollowMarks(body);
  const offRoute = bus.on('route', (route) => {
    // The New Subject and New Plan sheets change nothing here: the rows stay as they are (and the button that opened it keeps the focus it gets back).
    if (!route || route.view === 'newSubject' || route.view === 'newPlan') return;
    if (Array.isArray(route.materialIds) && route.materialIds.length === 1) state.expandedId = route.materialIds[0];
    if (route.view === 'learn' && route.materialId) state.expandedId = route.materialId;
    void paint();
  });

  void paint();

  return {
    dispose() {
      state.disposed = true;
      stOff(offData); stOff(offSession); stOff(offProgress); stOff(offRoute); newDay.dispose(); marks.dispose();
      root.remove();
    },
  };
}

// ── Landing: Study's icon in the activity bar opens Home ────────────────────

/** Study's view container, as the manifest names it. */
const ST_CONTAINER = 'study-container';

/** Is this editor a tab of Study's: its place tab, a session, a sheet? */
const stIsStudyEditor = (id) => /:(?:study|study-place):/.test(String(id || ''));

/**
 * Does his press of Study's icon in the activity bar bring Home to the
 * front? Not while Study is already what he is in: a sheet of Study's on
 * screen (`sheet`), or a tab of Study's in front (`activeEditor`, its id).
 * Nothing but that press asks: the column coming into view, a command and
 * the app's start open nothing.
 */
function stLandsOnHome({ sheet, activeEditor }) {
  return !sheet && !stIsStudyEditor(activeEditor);
}

/** For this activation: his press of Study's icon opens Home (stLandsOnHome). */
function registerLanding(context) {
  if (!_api.views || typeof _api.views.onDidPressContainer !== 'function') return;
  context.subscriptions.push(_api.views.onDidPressContainer(ST_CONTAINER, () => {
    let activeEditor = '';
    try { const a = ((_api.editors && _api.editors.openEditors) || []).find((x) => x.isActive); activeEditor = a ? String(a.id || '') : ''; } catch { activeEditor = ''; }
    const sheet = Array.from(document.querySelectorAll('.st-sheet, .st-root [role="dialog"]')).some((n) => n.getClientRects().length > 0);
    if (stLandsOnHome({ sheet, activeEditor })) void stOpenHome();
  }));
}
