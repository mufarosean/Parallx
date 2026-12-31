// ═══════════════════════════════════════════════════════════════════════════
// SECTION 63: QUESTIONS — every question of a subject, narrowed, ticked, opened
// ═══════════════════════════════════════════════════════════════════════════
//
// The list a quiz is made from (64-new-quiz.js): problems and conceptual
// questions together (stBankRows), narrowed by the filters over it. The
// address follows the filters, so Back, a link and a restart find the page as
// it was. A press opens a question; Ctrl, Shift and Space tick rows, and then
// a quiz, a move and a tag are of the ticked ones. A long list is drawn as
// far as he has scrolled.

/** The Questions pages on screen, for the commands their buttons run. */
const _stQuestionsPages = new Set();

/** Rows drawn at a time. */
const ST_QS_PIECE = 100;

/** The filter an address names, as stBankFilter takes it. */
function stQuestionsFilterOf(route) {
  const r = route || {};
  return {
    ...(r.exam ? { exam: String(r.exam) } : r.paper === 'none' ? { paperId: 'none' } : Number(r.paper) ? { paperId: Number(r.paper) } : {}),
    ...(r.source ? { source: String(r.source), kind: 'problem' } : ['problem', 'question'].includes(r.kind) ? { kind: r.kind } : {}),
    ...(ST_BANK_RESULTS.some((x) => x.value && x.value === r.result) ? { result: r.result } : {}),
    ...(r.tag ? { tag: String(r.tag) } : {}), ...(r.starred ? { starred: true } : {}), ...(r.search ? { search: String(r.search) } : {}),
  };
}

/** The address of a filter. */
function stQuestionsRouteOf(subjectId, f) {
  return {
    view: 'questions', ...(subjectId ? { subjectId } : {}),
    ...(f.exam ? { exam: f.exam } : f.paperId ? { paper: String(f.paperId) } : {}), ...(f.source ? { source: f.source } : f.kind ? { kind: f.kind } : {}),
    ...(f.result ? { result: f.result } : {}), ...(f.tag ? { tag: f.tag } : {}), ...(f.starred ? { starred: '1' } : {}), ...(f.search ? { search: f.search } : {}),
  };
}

/** The Paper filter's choices: the papers, none, and the practice exams (kept unseen until one is chosen). */
function stQuestionsPaperChoices(papers, rows) {
  const exams = [...new Set(rows.map((r) => r.exam).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return [{ value: '', label: 'All papers' }, ...papers.map((x) => ({ value: String(x.id), label: x.name })),
    ...(rows.some((r) => !r.paperId && !r.exam) ? [{ value: 'none', label: 'No paper' }] : []), ...exams.map((e) => ({ value: `exam:${e}`, label: e }))];
}

/** A day as a row says it: "16 Feb". */
const stQuestionsDay = (at) => { const iso = at ? stPlanLocalDate(at) : ''; return iso ? `${Number(iso.slice(8, 10))} ${ST_HOME_MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3)}` : ''; };

/** Everything the page shows, read now. */
async function stQuestionsLoad(subjectId, today) {
  const data = await stPapersLoad(subjectId, today);
  if (data.state !== 'papers') return data;
  return { ...data, rows: await stBankRows(data.subject.id) };
}

/** The Questions place of a subject. */
async function renderQuestions(host, route, ctx) {
  let data = null;
  let today = stPlanToday();
  let filter = stQuestionsFilterOf(route);
  let shown = [];
  let limit = ST_QS_PIECE;
  const ticked = new Set();
  /** The row Shift ticks from, and the one the keys are on. */
  let anchor = 0;
  let onRow = 0;

  const page = stBlock(host, 'div', 'st-home st-qs');
  const inner = stBlock(page, 'div', 'st-home__in');
  const p = stPageParts(ctx, page, inner, () => data);
  const { ui, block, part, run } = p;
  const head = block(inner, 'st-home__head');
  ui.createPageHeader(head, { title: 'Questions', front: true });
  const empty = block(inner, 'st-home__empty');
  const main = block(inner, 'st-qs__main');
  empty.hidden = true; main.hidden = true;
  const bar = block(main, 'st-qs__bar', { attrs: { role: 'group', 'aria-label': 'Which questions' } });
  const listHost = block(main, 'st-qs__host');

  // ── The filters; with rows ticked, what is done to them stands in their place ──
  const filters = block(bar, 'st-qs__filters');
  const picked = block(bar, 'st-qs__picked', { attrs: { role: 'group', 'aria-label': 'The ticked questions' } });
  picked.hidden = true;
  const search = ui.createInput(filters, { id: 'study.questions.search', label: 'Search', placeholder: 'Search', value: filter.search || '' });
  search.element.classList.add('st-qs__search');
  const drop = (id, label) => ui.createDropdown(filters, { id: `study.questions.${id}`, ariaLabel: label, items: [], selected: '' });
  const paperD = drop('paper', 'Paper');
  const kindD = drop('kind', 'Kind');
  const resultD = drop('result', 'Last result');
  const tagD = drop('tag', 'Tag');
  const starBtn = ui.createIconButton(filters, { id: 'study.questions.starred', icon: 'star', title: 'Starred', size: 'sm', command: 'study.questions.action', args: [null, 'starred'] });
  const n = block(bar, 'st-qs__n', { tag: 'span', attrs: { role: 'status' } });
  const quizBtn = ui.createButton(bar, { id: 'study.questions.newQuiz', label: 'New Quiz…', kind: 'primary', title: 'A quiz of these questions.', command: 'study.questions.action', args: [null, 'quiz'] });

  let typing = 0;
  const narrow = (change) => {
    filter = Object.fromEntries(Object.entries({ ...filter, ...change }).filter(([, v]) => v));
    limit = ST_QS_PIECE; anchor = 0; onRow = 0; ticked.clear();
    const at = stQuestionsRouteOf(data ? data.subject.id : route.subjectId, filter);
    if (ctx.input && ctx.input.replaceRoute) ctx.input.replaceRoute(at);
    draw();
  };
  search.element.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => narrow({ search: search.value.trim() }), 180); });
  const subs = [
    paperD.onDidChange((v) => narrow(v.startsWith('exam:') ? { exam: v.slice(5), paperId: '' } : { exam: '', paperId: v === 'none' ? v : Number(v) || '' })),
    kindD.onDidChange((v) => narrow(v.startsWith('source:') ? { source: v.slice(7), kind: 'problem' } : { source: '', kind: v })),
    resultD.onDidChange((v) => narrow({ result: v })), tagD.onDidChange((v) => narrow({ tag: v })),
  ];
  ctx.add({ dispose: () => { clearTimeout(typing); for (const s of subs) s.dispose(); for (const d of [paperD, kindD, resultD, tagD, search]) d.dispose(); if (sentry) sentry.disconnect(); } });
  const drawFilters = () => {
    const papers = stQuestionsPaperChoices(data.papers, data.rows);
    const kinds = stBankKindChoices(data.rows);
    const tags = [...new Set(data.rows.filter((r) => !r.exam || r.exam === filter.exam).flatMap((r) => r.tags))].sort();
    part('papers', [papers, filter.exam, filter.paperId], () => paperD.setItems(papers, filter.exam ? `exam:${filter.exam}` : String(filter.paperId || '')));
    part('kinds', [kinds, filter.kind, filter.source], () => kindD.setItems(kinds, filter.source ? `source:${filter.source}` : filter.kind || ''));
    part('results', [filter.result], () => resultD.setItems(ST_BANK_RESULTS, filter.result || ''));
    part('tags', [tags, filter.tag], () => { tagD.setItems([{ value: '', label: 'Any tag' }, ...tags.map((t) => ({ value: t, label: t }))], filter.tag || ''); tagD.element.hidden = !tags.length; });
    starBtn.setAttribute('aria-pressed', String(!!filter.starred));
    starBtn.classList.toggle('st-qs__star--on', !!filter.starred);
  };

  // ── The list ──
  let list = null;
  /** What is on screen, in order: { id, key, li }. */
  let drawn = [];
  let sentry = null;
  const rowKey = (r) => JSON.stringify([r.title, r.kind, p.paperName(r.paperId), r.state, r.at, r.starred, r.id === onRow, ticked.has(r.id)]);
  const drawRow = (r) => {
    const on = r.id === onRow;
    const li = block(null, `st-qs__row${ticked.has(r.id) ? ' st-qs__row--on' : ''}`, { tag: 'li', attrs: { 'data-question-id': String(r.id) } });
    const star = ui.createIconButton(li, { id: `study.questions.star.${r.id}`, icon: 'star', title: r.starred ? 'Unstar' : 'Star', size: 'sm', command: 'study.questions.action', args: [[r.id], 'star', !r.starred] });
    star.setAttribute('aria-label', `${r.starred ? 'Unstar' : 'Star'}: ${stTruncate(r.title, 80)}`);
    star.classList.toggle('st-qs__star--on', r.starred);
    const word = stBankWord(r);
    const paper = r.exam || p.paperName(r.paperId) || 'No paper';
    const open = ui.createRecord(li, { title: r.title, command: 'study.questions.action', args: [[r.id], 'press'],
      label: [r.title, r.kind === 'problem' ? 'problem' : 'conceptual', paper, word, r.starred ? 'starred' : '', ticked.has(r.id) ? 'ticked' : ''].filter(Boolean).join(', ') });
    open.classList.add('st-qs__open');
    block(open, 'st-qs__title', { tag: 'span', text: r.title });
    block(open, 'st-qs__cell st-qs__cell--kind', { tag: 'span', text: r.kind === 'problem' ? 'Problem' : 'Conceptual' });
    block(open, 'st-qs__cell', { tag: 'span', text: paper });
    block(open, `st-qs__cell st-qs__cell--result st-qs__cell--${r.state}`, { tag: 'span', text: word });
    block(open, 'st-qs__cell st-qs__cell--day', { tag: 'span', text: stQuestionsDay(r.at) });
    const more = ui.createIconButton(li, { id: `study.questions.more.${r.id}`, icon: 'ellipsis', title: 'More Actions', size: 'sm', command: 'study.questions.action', args: [[r.id], 'rowMenu'] });
    more.classList.add('st-qs__more');
    more.setAttribute('aria-label', `More Actions: ${stTruncate(r.title, 80)}`);
    for (const b of [star, open, more]) b.tabIndex = on ? 0 : -1;
    return li;
  };
  const idOf = (e) => { const li = e.target && e.target.closest ? e.target.closest('.st-qs__row') : null; return li ? Number(li.getAttribute('data-question-id')) : 0; };
  const rowOf = (id) => (list ? list.querySelector(`[data-question-id="${id}"]`) : null);
  const focusRow = (id) => { const li = rowOf(id); const b = li && li.querySelector('.st-qs__open'); if (b) { b.focus(); li.scrollIntoView({ block: 'nearest' }); } };
  /** The next piece, when the end of what is drawn comes near. */
  const watch = () => {
    if (sentry) sentry.disconnect();
    sentry = null;
    if (!list || drawn.length >= shown.length || typeof IntersectionObserver !== 'function') return;
    sentry = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { limit += ST_QS_PIECE; drawList(); } }, { root: page, rootMargin: '600px' });
    sentry.observe(list.lastElementChild);
  };
  const drawList = () => {
    const rows = shown.slice(0, limit);
    if (!rows.length) {
      drawn = []; list = null; listHost.replaceChildren();
      if (sentry) sentry.disconnect();
      if (data.rows.length) ui.createEmptyState(listHost, { icon: 'circle-help', headline: 'Nothing matches.', action: { id: 'study.questions.clear', label: 'Clear', command: 'study.questions.action', args: [null, 'clear'] } });
      else ui.createEmptyState(listHost, { icon: 'circle-help', headline: 'No questions yet.', action: { id: 'study.questions.import', label: 'Import Workbook…', command: 'study.importWorkbook', args: [{ subjectId: data.subject.id }] } });
      return;
    }
    if (!rows.some((r) => r.id === onRow)) onRow = rows[0].id;
    const held = list && list.contains(document.activeElement) ? { id: idOf({ target: document.activeElement }), which: [...document.activeElement.parentElement.children].indexOf(document.activeElement) } : null;
    if (!list) { listHost.replaceChildren(); list = block(listHost, 'st-qs__list', { tag: 'ul', attrs: { 'aria-label': 'Questions' } }); drawn = []; }
    // The rows that stand are kept: only those that changed, came or went are drawn.
    const was = new Map(drawn.map((d) => [d.id, d]));
    const next = rows.map((r) => { const key = rowKey(r); const d = was.get(r.id); return d && d.key === key ? d : { id: r.id, key, li: drawRow(r) }; });
    if (next.length !== drawn.length || next.some((d, i) => d !== drawn[i])) {
      const keep = new Set(next.map((d) => d.li));
      for (const d of drawn) if (!keep.has(d.li)) d.li.remove();
      next.forEach((d, i) => { if (list.children[i] !== d.li) list.insertBefore(d.li, list.children[i] || null); });
      drawn = next;
    }
    if (held && !list.contains(document.activeElement)) { const li = rowOf(held.id) || rowOf(onRow); const b = li && (li.children[held.which] || li.querySelector('.st-qs__open')); if (b) b.focus(); }
    watch();
  };
  const drawCount = () => {
    const words = ticked.size ? `${ticked.size} of ${shown.length}` : String(shown.length);
    if (n.textContent !== words) n.textContent = words;
    n.setAttribute('aria-label', ticked.size ? `${ticked.size} ticked of ${shown.length}` : `${shown.length} ${shown.length === 1 ? 'question' : 'questions'}`);
    quizBtn.disabled = !shown.length;
    const had = picked.contains(document.activeElement);
    picked.hidden = !ticked.size;
    filters.hidden = !!ticked.size;
    part('picked', [ticked.size > 0], () => {
      picked.replaceChildren();
      if (!ticked.size) return;
      ui.createButton(picked, { id: 'study.questions.move', label: 'Move…', size: 'sm', title: 'Move the ticked questions to a paper.', command: 'study.questions.action', args: [null, 'paper'] });
      ui.createButton(picked, { id: 'study.questions.tagThem', label: 'Tag…', size: 'sm', title: 'The tags of the ticked questions.', command: 'study.questions.action', args: [null, 'tags'] });
      ui.createButton(picked, { id: 'study.questions.untick', label: 'Clear', kind: 'ghost', size: 'sm', title: 'Untick every question (Esc).', command: 'study.questions.action', args: [null, 'untick'] });
    });
    if (had && !ticked.size) focusRow(onRow);
  };

  // ── Ticking ──
  const tick = (ids, keep = true) => {
    if (!keep) ticked.clear();
    for (const id of ids) if (ticked.has(id) && keep) ticked.delete(id); else ticked.add(id);
    drawList(); drawCount();
  };
  const range = (from, to) => {
    const a = shown.findIndex((r) => r.id === from); const b = shown.findIndex((r) => r.id === to);
    if (a < 0 || b < 0) return;
    ticked.clear();
    for (const r of shown.slice(Math.min(a, b), Math.max(a, b) + 1)) ticked.add(r.id);
    drawList(); drawCount();
  };
  /** The keys held as the pointer went down on a row: Ctrl ticks one more, Shift all from the last one ticked. */
  let held = null;
  listHost.addEventListener('pointerdown', (e) => { held = e.ctrlKey || e.metaKey || e.shiftKey ? { shift: e.shiftKey } : null; });
  const press = (id) => {
    const h = held;
    held = null;
    onRow = id;
    if (!h) { anchor = id; return stQuestionOpen(id); }
    if (h.shift) range(anchor || id, id); else { anchor = id; tick([id]); }
    focusRow(id);
    return true;
  };
  listHost.addEventListener('contextmenu', (e) => {
    const id = idOf(e);
    if (!id) return;
    e.preventDefault();
    onRow = id;
    run('study.questions.action', ticked.has(id) ? [...ticked] : [id], 'menu', e.button === 2 ? { x: e.clientX, y: e.clientY } : rowOf(id).querySelector('.st-qs__more'));
  });
  listHost.addEventListener('keydown', (e) => {
    const id = idOf(e);
    held = null;
    if (!id || e.altKey) return;
    const i = shown.findIndex((r) => r.id === id);
    const go = (j) => {
      const to = shown[Math.max(0, Math.min(shown.length - 1, j))];
      e.preventDefault();
      while (shown.indexOf(to) >= limit) limit += ST_QS_PIECE;
      onRow = to.id;
      if (e.shiftKey) range(anchor || id, to.id); else drawList();
      if (!e.shiftKey) anchor = to.id;
      focusRow(to.id);
    };
    const onOpen = !!e.target.closest('.st-qs__open');
    const ctrl = e.ctrlKey || e.metaKey;
    if (!ctrl && e.key === 'ArrowDown') go(i + 1);
    else if (!ctrl && e.key === 'ArrowUp') go(i - 1);
    else if (!ctrl && e.key === 'PageDown') go(i + 10);
    else if (!ctrl && e.key === 'PageUp') go(i - 10);
    else if (!ctrl && e.key === 'Home') go(0);
    else if (!ctrl && e.key === 'End') go(shown.length - 1);
    else if (e.key === ' ' && onOpen) { e.preventDefault(); anchor = id; onRow = id; tick([id]); focusRow(id); }
    else if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); tick(shown.map((r) => r.id), false); focusRow(id); }
    else if (e.key === 'Escape' && ticked.size) { e.preventDefault(); e.stopPropagation(); tick([], false); focusRow(id); }
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); run('study.questions.action', ticked.has(id) ? [...ticked] : [id], 'menu', rowOf(id).querySelector('.st-qs__open')); }
    else if (e.key === 'Delete' && onOpen) { e.preventDefault(); run('study.questions.action', ticked.has(id) ? [...ticked] : [id], 'hide'); }
  });
  // The space key's press comes with its release: a tick is not a press too.
  listHost.addEventListener('keyup', (e) => { if (e.key === ' ' && e.target.closest && e.target.closest('.st-qs__open')) e.preventDefault(); });

  // ── What its buttons run (study.questions.action with no question named) ──
  const here = {
    shown: () => page.isConnected && page.getClientRects().length > 0,
    /** The questions an action with none named is of: the ticked ones, else the row the keys are on. */
    ids: () => (ticked.size ? shown.filter((r) => ticked.has(r.id)).map((r) => r.id) : onRow ? [onRow] : []),
    starred: () => narrow({ starred: !filter.starred }),
    clear: () => { search.value = ''; narrow(Object.fromEntries(Object.keys(filter).map((k) => [k, '']))); },
    untick: () => tick([], false),
    press: (ids) => press(ids[0]),
    quiz: () => stNewQuizAsk({ subjectId: data.subject.id, filter, ids: ticked.size ? here.ids() : null }),
    rowMenu: (ids) => { onRow = ids[0]; const li = rowOf(ids[0]); return stQuestionsMenu(ticked.has(ids[0]) ? here.ids() : ids, li ? li.querySelector('.st-qs__more') : null); },
  };
  _stQuestionsPages.add(here);
  ctx.add({ dispose: () => { _stQuestionsPages.delete(here); } });

  // ── Drawing ──
  const draw = () => {
    if (!data) return;
    const has = data.state === 'papers';
    main.hidden = !has;
    empty.hidden = has;
    if (!has) {
      part('head', ['empty'], () => { stStudyHead(head, p, { view: 'questions', title: 'Questions' }); });
      part('empty', [data.state], () => stPageEmpty(empty, p, data.state, 'study.questions'));
      return;
    }
    const s = data.subject;
    part('head', [s.name, data.plan ? [data.plan.id, data.plan.name, data.plan.exam, data.plan.start, data.plan.phases] : null, today, data.others.map((o) => [o.id, o.name])], () => stStudyHead(head, p, {
      view: 'questions', plan: data.plan, subject: s, today, title: s.name, more: [
        { label: 'Import Workbook…', icon: 'table', onSelect: () => run('study.importWorkbook', { subjectId: s.id }) },
        { label: 'Write Problems from a Document…', icon: 'pencil', onSelect: () => run('study.writeProblems', { subjectId: s.id }) },
        { label: 'Import Questions…', icon: 'file-text', onSelect: () => void stCmdImportQuestionsInto(s.id) },
        { label: 'Attach Questions Database…', icon: 'list-checks', onSelect: () => run('study.attachQuestions', s.id) },
        ...(data.others.length ? [{ separator: true }] : []),
        ...data.others.map((o) => ({ label: `Show ${o.name}`, icon: 'circle-help', onSelect: () => run('study.openQuestions', { subjectId: o.id }) })),
      ],
    }));
    const rows = stBankFilter(data.rows, filter, stNow());
    shown = filter.exam ? stBankExamOrder(rows) : rows;
    for (const id of [...ticked]) if (!shown.some((r) => r.id === id)) ticked.delete(id);
    drawFilters(); drawList(); drawCount();
  };
  const pageOf = stRecordPage(ctx, () => { today = stPlanToday(); return stQuestionsLoad(route && route.subjectId, today); }, (next) => { data = next; draw(); });
  await pageOf.load();
}
