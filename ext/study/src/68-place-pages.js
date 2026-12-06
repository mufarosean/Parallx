// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 68: THE PLACES' OWN PAGES — Weak Spots, Marked
// ═══════════════════════════════════════════════════════════════════════════════
//
// Two places that had no screen before (68-places.js): what they hold,
// listed, with Start Session at the header (the commands Study Weak Spots
// and Study Marked Questions, as before). They draw in the lists' quiet
// style (40-css.js), and draw again only when what they show changed.

/** A page of a place: the frame, its inner column, and the body under the header. */
function stPlacePage(host, className) {
  const ui = _api.ui;
  const page = ui.createBlock(host, 'div', { className: `st-place ${className}` });
  const inner = ui.createBlock(page, 'div', { className: 'st-place__in' });
  return { page, inner };
}

/** A group: its heading with its count, then a list. */
function stPlaceGroup(into, name, count) {
  const ui = _api.ui;
  const sec = ui.createBlock(into, 'section', { className: 'st-unit__sec' });
  const hd = ui.createBlock(sec, 'div', { className: 'st-unit__hd' });
  const h = ui.createBlock(hd, 'div', { className: 'st-unit__name', text: name, attrs: { role: 'heading', 'aria-level': '2' } });
  h.id = `st-place-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  sec.setAttribute('aria-labelledby', h.id);
  if (count != null) { h.appendChild(document.createTextNode(' ')); ui.createBlock(h, 'span', { className: 'st-unit__n', text: String(count) }); }
  const acts = ui.createBlock(hd, 'div', { className: 'st-unit__acts' });
  return { sec, acts, list: () => ui.createBlock(sec, 'div', { className: 'st-unit__list', attrs: { role: 'list' } }) };
}

/** One line of a list: its text and, faint after it, where it is from. */
function stPlaceLine(list, text, where) {
  const ui = _api.ui;
  const line = ui.createBlock(list, 'div', { className: 'st-unit__item st-place__line', attrs: { role: 'listitem' } });
  ui.createBlock(line, 'span', { className: 'st-place__text', text });
  if (where) ui.createBlock(line, 'span', { className: 'st-unit__where', text: where });
  return line;
}

/** Draw the page again when what it shows changed: `read()` gives what it shows, `draw(data)` draws it. */
async function stPlaceRedrawn(ctx, read, draw) {
  let drawn = '';
  const paint = async () => {
    const data = await read();
    if (ctx.disposed()) return;
    const key = JSON.stringify(data);
    if (key === drawn) return;
    drawn = key;
    draw(data);
  };
  ctx.add(onDataChanged(() => void paint().catch(() => {})));
  await paint();
}

// ── Weak Spots ─────────────────────────────────────────────────────────────

async function renderWeakSpots(host, route, ctx) {
  const ui = _api.ui;
  const { inner } = stPlacePage(host, 'st-weak');
  const head = ui.createBlock(inner, 'div', { className: 'st-place__head' });
  const body = ui.createBlock(inner, 'div', { className: 'st-unit__body' });
  await stPlaceRedrawn(ctx, async () => {
    const materials = (await stListMaterials()) || [];
    const concepts = materials.length ? (await stScopeConcepts({ kind: 'weak', materialIds: materials.map((m) => m.id), label: 'All materials' })) || [] : [];
    const labels = new Map(materials.map((m) => [Number(m.id), String(m.label || '')]));
    return {
      none: concepts.length ? '' : materials.length ? await stNoWeakSpotsText() : 'Add a material first: the concepts you miss in it show up here.',
      rows: concepts.map((c) => [c.title, labels.get(Number(c.materialId)) || '', c.state, Number(c.misses) || 0, Number(c.answers) || 0]),
    };
  }, (d) => {
    head.replaceChildren();
    const n = d.rows.length;
    ui.createPageHeader(head, {
      title: 'Weak Spots',
      subtitle: n ? `${n} ${n === 1 ? 'concept' : 'concepts'} weak or stale, across every material` : 'The concepts you miss, across every material',
      ...(n ? { primary: { id: 'study.weak.start', label: 'Start Session', icon: 'play', title: 'Study Weak Spots: one session over these concepts.', command: 'study.weakSpots', args: [{ start: true }] } } : {}),
    });
    body.replaceChildren();
    if (!n) { ui.createEmptyState(body, { icon: 'target', headline: 'No weak spots.', hint: d.none }); return; }
    const group = stPlaceGroup(body, 'Concepts', n);
    const list = group.list();
    for (const [title, material, state, misses, answers] of d.rows) {
      stPlaceLine(list, title, [material, state === 'stale' ? 'not answered lately' : `missed ${misses} of ${answers}`].filter(Boolean).join(' · '));
    }
  });
}

// ── Marked ─────────────────────────────────────────────────────────────────

async function renderMarked(host, route, ctx) {
  const ui = _api.ui;
  const { inner } = stPlacePage(host, 'st-marked');
  const head = ui.createBlock(inner, 'div', { className: 'st-place__head' });
  const body = ui.createBlock(inner, 'div', { className: 'st-unit__body' });
  await stPlaceRedrawn(ctx, async () => {
    const marked = (await stListMarkedQuestions()) || [];
    const materials = (await stListMaterials()) || [];
    const labels = new Map(materials.map((m) => [Number(m.id), String(m.label || '')]));
    return marked.map((q) => [stTruncate(String(q.stem || '').replace(/\s+/g, ' ').trim(), 160), labels.get(Number(q.materialId)) || q.originLabel || '', Number(q.sourcePage) || 0]);
  }, (rows) => {
    head.replaceChildren();
    const n = rows.length;
    ui.createPageHeader(head, {
      title: 'Marked',
      subtitle: n ? `${n} ${n === 1 ? 'question' : 'questions'} marked to come back to` : 'The questions you mark to come back to',
      ...(n ? { primary: { id: 'study.marked.start', label: 'Start Session', icon: 'play', title: 'Study Marked Questions: one session over exactly these.', command: 'study.studyMarked', args: [{ start: true }] } } : {}),
    });
    body.replaceChildren();
    if (!n) { ui.createEmptyState(body, { icon: 'bookmark', headline: 'Nothing is marked yet.', hint: 'Mark a question on its card to come back to it.' }); return; }
    const group = stPlaceGroup(body, 'Questions', n);
    const list = group.list();
    for (const [stem, from, page] of rows) stPlaceLine(list, stem, [from, page ? `p. ${page}` : ''].filter(Boolean).join(' · '));
  });
}
