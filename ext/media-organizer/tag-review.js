// tag-review.js — Tag Review, the page (docs/AI_TAGGING.md; the drawing and
// his words: docs/master-list/atelier-page-by-page.md). A row is a photo and
// the tags suggested for it. What can be done with it (Skip, Approve or Retry,
// Add tag, the × on a tag) shows on the row in use: the one chosen, or holding
// the keys, or pointed at. The runner and the database stay in main.js, which
// hands in `deps`; every action is a command (media-organizer.tagReview.*).

import { moEl, moSurface } from './dom.js';

let deps = null;
const pages = new Set(); // the open pages' { moreBtn, openMore }

// ── Pure parts (tests/unit/moTagReview.test.ts) ──

/** The line under the title: how far a run is, or what stopped it. Nothing otherwise: the sidebar has the count, each row its own state. */
export function moTagHeadLine(run, waiting) {
  if (run.running) { const total = run.done + waiting; return `Tagging ${Math.min(total, run.done + 1)} of ${total}`; }
  return run.error || '';
}

/** The row in use once the rows are `ids`: the same one, else the one that took its place, else the first to review. */
export function moTagRowInUse(before, ids, current, firstPending) {
  if (ids.includes(current)) return current;
  const at = before.indexOf(current);
  if (at < 0) return firstPending ?? ids[0] ?? null;
  const after = before.slice(at + 1).find((id) => ids.includes(id));
  return after ?? ids[ids.length - 1] ?? null;
}

/** What a chip says: the tag's name, and the path before it only when the tag sits in more than one place. */
export function moTagChipText(path, places, sep) {
  const parts = String(path || '').split(sep);
  const leaf = parts.pop();
  return { leaf, path: places > 1 && parts.length ? parts.join(sep) + sep : '' };
}

// ── Commands ──

export function moTagReviewActivate(api, given) {
  deps = given;
  const { db, run } = deps;
  const failed = (what, err) => api.window.showErrorMessage(`${what}: ${deps.errText(err)}`);
  const acts = {
    resume: () => deps.start(),
    stop: () => { run.stop = true; deps.notify(); },
    approve: async (id) => { if (id == null) return; try { await deps.approve(id); } catch (err) { deps.notify(); failed('Approve failed', err); } },
    skip: (id) => (id == null ? undefined : deps.skip(id)),
    retry: (id) => (id == null ? undefined : deps.retry(id)),
    approveAll: () => approveAll(),
    setPicks: (id, picks) => (id == null ? undefined : deps.setPicks(id, picks || [])),
    editRules: () => openRules(api),
    more: () => { const p = [...pages].find((x) => x.moreBtn === document.activeElement) || [...pages].pop(); if (p) return p.openMore(); },
    saveRules: async () => {
      if (!rules) return;
      const { dialog, box } = rules;
      try { await deps.setSetting(deps.RULES_KEY, deps.rulesText(box.value)); dialog.close(); } catch (err) { failed('Could not save the rules', err); }
    },
    toggleDetailCrops: async () => { const on = (await deps.getSetting(deps.CROPS_KEY, '0')) === '1'; await deps.setSetting(deps.CROPS_KEY, on ? '0' : '1'); },
  };
  async function approveAll() {
    const rows = await db.all(`SELECT id, tag_ids, mode FROM mo_ai_tag_reviews WHERE status = 'pending' ORDER BY id`);
    const ready = rows.filter((row) => deps.idsOf(row).length > 0);
    if (!ready.length) return;
    const n = ready.length;
    const retags = ready.filter((row) => row.mode === 'retag').length;
    const ok = await api.window.showWarningMessage(
      `Approve ${n} photo${n === 1 ? '' : 's'}? Each gets its suggested tags and their parents.`
        + (retags ? ` ${retags === n ? (n === 1 ? 'It is a retag: its' : 'All are retags: their') : `${retags} of them ${retags === 1 ? 'is a retag: its' : 'are retags: their'}`} current tags are replaced.` : ''),
      { title: 'Approve All' }, { title: 'Cancel' },
    );
    if (!ok || ok.title !== 'Approve All') return;
    let done = 0;
    try { for (const row of ready) done += await deps.approve(row.id, { quiet: true }); } catch (err) { failed('Approve All stopped', err); } finally {
      deps.refreshSidebar();
      deps.notify();
      api.statusBar?.setMessage?.(`Approved ${done} photo${done === 1 ? '' : 's'}`, 3000);
    }
  }
  return Object.entries(acts).map(([k, fn]) => api.commands.registerCommand(`media-organizer.tagReview.${k}`, fn));
}

/** The rules' dialog while it is open. */
let rules = null;

async function openRules(api) {
  const text = await deps.getSetting(deps.RULES_KEY, '');
  const dialog = api.ui.showDialog({
    id: 'media-organizer.tagRules', title: 'Tagging Rules', form: true, wide: true,
    primary: { label: 'Save', icon: 'check', command: 'media-organizer.tagReview.saveRules' },
    onClose: () => { if (rules && rules.dialog === dialog) rules = null; },
  });
  const box = moEl('textarea', 'mo-tr-rules-box', { sceneId: 'media-organizer.tagReview.rulesText', 'aria-label': 'Tagging Rules', rows: '5', maxlength: String(deps.RULES_MAX), spellcheck: 'true' });
  box.value = text || '';
  dialog.body.appendChild(box);
  rules = { dialog, box };
  box.focus();
}

// ── The page ──

export function moRenderTagReview(container, api) {
  const { ui } = api;
  const { db, run, SEP } = deps;
  const page = moEl('div', 'mo-tr-page mo-tr-review');
  container.appendChild(page);

  const head = moEl('div', 'mo-tr-top');
  const header = ui.createPageHeader(head, { title: 'Tag Review', front: true, subtitle: ' ' });
  const sub = header.querySelector('.px-page-header__subtitle');
  const actions = moEl('div', 'px-page-header__actions');
  header.appendChild(actions);
  const main = moEl('div', 'px-btn-row');
  actions.appendChild(main);
  const resumeBtn = ui.createButton(main, { id: 'media-organizer.tagReview.resume', label: 'Resume', icon: 'play', command: 'media-organizer.tagReview.resume' });
  const stopBtn = ui.createButton(main, { id: 'media-organizer.tagReview.stop', label: 'Stop', icon: 'square', title: 'Stops after the photo in progress', command: 'media-organizer.tagReview.stop' });
  const approveAllBtn = ui.createButton(main, { id: 'media-organizer.tagReview.approveAll', label: 'Approve All', icon: 'check-check', kind: 'primary', command: 'media-organizer.tagReview.approveAll' });
  const moreBtn = ui.createIconButton(actions, { id: 'media-organizer.tagReview.more', icon: 'ellipsis', title: 'More Actions', command: 'media-organizer.tagReview.more' });
  const openMore = async () => {
    const crops = (await deps.getSetting(deps.CROPS_KEY, '0')) === '1';
    if (disposed) return;
    const r = moreBtn.getBoundingClientRect();
    deps.menu(r.right - 180, r.bottom + 4, [
      { label: 'Tagging Rules…', icon: 'list-checks', handler: () => run1('editRules') },
      { label: 'Detail Crops', checked: crops, title: `Photos over ${deps.CROP_MIN_EDGE} px are also sent in four closer parts. Slower.`, handler: () => run1('toggleDetailCrops') },
    ]);
  };
  const self = { moreBtn, openMore };
  pages.add(self);
  const progress = moEl('div', 'mo-tr-progress mo-hidden');
  const progressFill = moEl('div', 'mo-tr-progress-fill');
  progress.appendChild(progressFill);
  head.appendChild(progress);
  page.appendChild(head);

  const scroll = moEl('div', 'mo-tr-scroll');
  const list = moEl('div', 'mo-tr-list');
  const empty = moEl('div', 'mo-tr-empty mo-hidden', { textContent: 'Nothing to review' });
  scroll.append(list, empty);
  page.appendChild(scroll);

  let disposed = false;
  let renderSeq = 0;
  let current = null;            // the row in use (a review id)
  let order = [];                // the rows' review ids, as shown
  const rowEls = new Map();      // review id -> { el, sig }
  let pathOf = new Map();        // tag id -> its paths, [{ via, path }]
  let pathEntries = [];          // every { id, via, path } the reviewer can add
  let tagName = new Map();       // tag id -> name
  let suggest = null;            // { pop, input } while an add-tag list is open

  const run1 = (action, ...args) => { void api.commands.executeCommand(`media-organizer.tagReview.${action}`, ...args); };
  const setCurrent = (id) => { current = id; for (const [k, rec] of rowEls) rec.el.classList.toggle('is-current', k === id); };
  function closeSuggest() {
    if (!suggest) return;
    const { pop, input } = suggest;
    suggest = null;
    pop.remove();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    input.removeAttribute('aria-controls');
  }
  scroll.addEventListener('scroll', closeSuggest);

  function buildChip(r, picks, pick, editable) {
    const places = pathOf.get(pick.id) || [];
    const path = (places.find((e) => e.via === pick.via) || places[0] || {}).path || tagName.get(pick.id) || '';
    const says = moTagChipText(path, places.length, SEP);
    const chip = moEl('span', `mo-tr-chip${editable ? ' is-editable' : ''}`, { title: path });
    if (says.path) chip.appendChild(moEl('span', 'mo-tr-chip-path', { textContent: says.path }));
    chip.appendChild(moEl('span', null, { textContent: says.leaf }));
    if (editable) {
      const rest = picks.filter((v) => !(v.id === pick.id && v.via === pick.via));
      ui.createIconButton(chip, { icon: 'x', size: 'sm', title: `Remove ${says.leaf}`, command: 'media-organizer.tagReview.setPicks', args: [r.id, rest] });
    }
    return chip;
  }

  function buildAddInput(r, picks, hasIds) {
    const input = moEl('input', 'mo-tr-add-input mo-tag-name-input', { sceneId: 'media-organizer.tagReview.photo.addTag', type: 'text', placeholder: 'Add tag', 'aria-label': 'Add one of your tags', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false' });
    const listId = `mo-tr-suggest-${r.id}`;
    let items = [];
    let active = 0;
    const matches = () => {
      const q = deps.normalizeName(input.value);
      return pathEntries
        .filter((e) => !picks.some((p) => p.id === e.id && p.via === e.via) && !hasIds.has(e.id) && (!q || e.path.includes(q)))
        .sort((a, b) => a.path.localeCompare(b.path)).slice(0, 50);
    };
    const pick = (e) => { closeSuggest(); input.value = ''; void deps.setPicks(r.id, [...picks, { id: e.id, via: e.via || 0 }]); };
    const open = () => {
      closeSuggest();
      items = matches();
      active = 0;
      if (!items.length || disposed) return;
      const pop = moEl('div', 'mo-tr-suggest', { role: 'listbox', id: listId, 'aria-label': 'Your tags' });
      items.forEach((it, i) => {
        const el = moEl('div', 'mo-tr-suggest-item', { textContent: it.path, role: 'option', id: `${listId}-${i}`, 'aria-selected': 'false' });
        // On the press, not the click: the input's blur would close the list first.
        el.addEventListener('pointerdown', (e) => { e.preventDefault(); pick(it); });
        pop.appendChild(el);
      });
      const rect = input.getBoundingClientRect();
      pop.style.left = `${Math.round(rect.left)}px`;
      pop.style.top = `${Math.round(rect.bottom + 2)}px`;
      document.body.appendChild(pop);
      const pr = pop.getBoundingClientRect();
      if (pr.bottom > window.innerHeight - 4) pop.style.top = `${Math.max(4, Math.round(rect.top - pr.height - 2))}px`;
      suggest = { pop, input };
      input.setAttribute('aria-expanded', 'true');
      input.setAttribute('aria-controls', listId);
      mark(0);
    };
    /** The entry Enter takes: marked, and said to a screen reader. */
    const mark = (i) => {
      const els = suggest.pop.children;
      for (const [k, el] of [[active, els[active]], [i, els[i]]]) { if (!el) continue; el.classList.toggle('is-active', k === i); el.setAttribute('aria-selected', String(k === i)); }
      active = i;
      els[i].scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', els[i].id);
    };
    input.addEventListener('focus', () => { if (!input.dataset.back) open(); delete input.dataset.back; });
    input.addEventListener('pointerdown', () => { if (!suggest && document.activeElement === input) open(); });
    input.addEventListener('input', open);
    input.addEventListener('blur', () => { setTimeout(() => { if (suggest && suggest.input === input) closeSuggest(); }, 0); });
    input.addEventListener('keydown', (e) => {
      if (!suggest || suggest.input !== input) {
        if (e.key === 'ArrowDown') { e.preventDefault(); open(); }
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        mark((active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (items[active]) pick(items[active]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeSuggest();
      }
    });
    return input;
  }

  function buildRow(r, picks, has) {
    const name = r.basename || `Photo ${r.photo_id}`;
    const retag = r.mode === 'retag';
    const editable = r.status === 'pending' || r.status === 'nomatch' || r.status === 'failed';
    const row = moEl('div', `mo-tr-row is-${r.status}`, { role: 'group', 'aria-label': name });
    row.dataset.reviewId = String(r.id);
    moSurface(row, 'media-organizer.tagReview.photo', name, r.id);

    const thumb = ui.createRecord(row, { label: `View ${name} full size`, title: name, className: 'mo-tr-thumb', onOpen: () => deps.view(r.photo_id) });
    thumb.setAttribute('aria-label', `View ${name} full size`);
    const img = moEl('img', null, { alt: '' });
    thumb.appendChild(img);
    deps.thumb(img, r.photo_id);

    const tags = moEl('div', 'mo-tr-chips');
    if (has.length) {
      // What the photo has: kept on an add, struck through on a retag.
      const now = moEl('span', `mo-tr-has${retag ? ' is-replaced' : ''}`);
      now.append(moEl('span', 'px-visually-hidden', { textContent: retag ? 'Replaces ' : 'Has ' }), ...has.map((h) => moEl('span', 'mo-tr-has-tag', { textContent: h.name })));
      tags.appendChild(now);
    }
    for (const p of picks) tags.appendChild(buildChip(r, picks, p, editable));
    const says = { queued: 'Waiting', running: 'Tagging…', nomatch: 'No match', failed: r.error || 'Failed' }[r.status];
    if (says) tags.appendChild(moEl('span', 'mo-tr-says', { textContent: says }));
    if (editable) tags.appendChild(buildAddInput(r, picks, new Set(retag ? [] : has.map((h) => Number(h.id)))));
    row.appendChild(tags);

    // What can be done with it: on the row, and in its right-click menu.
    const can = [];
    if (r.status !== 'running') can.push({ act: 'skip', label: 'Skip', icon: 'x' });
    if (r.status === 'pending') can.push({ act: 'approve', label: 'Approve', icon: 'check', kind: 'primary', disabled: !picks.length });
    if (r.status === 'failed' || r.status === 'nomatch') can.push({ act: 'retry', label: 'Retry', icon: 'refresh-cw' });
    const buttons = moEl('div', 'mo-tr-row-actions px-btn-row');
    for (const c of can) {
      const b = ui.createButton(buttons, { id: `media-organizer.tagReview.photo.${c.act}`, label: c.label, icon: c.icon, kind: c.kind, disabled: c.disabled, command: `media-organizer.tagReview.${c.act}`, args: [r.id] });
      b.setAttribute('aria-label', `${c.label} ${name}`);
    }
    row.appendChild(buttons);

    row.addEventListener('pointerdown', () => setCurrent(r.id));
    row.addEventListener('focusin', () => setCurrent(r.id));
    row.addEventListener('contextmenu', (e) => {
      if (e.target instanceof HTMLInputElement) return; // the field's own menu
      e.preventDefault();
      setCurrent(r.id);
      closeSuggest();
      const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: tags.getBoundingClientRect().left, y: row.getBoundingClientRect().bottom };
      deps.menu(at.x, at.y, [
        ...[...can].reverse().map((c) => ({ label: c.label, icon: c.icon, disabled: c.disabled, handler: () => run1(c.act, r.id) })),
        ...(can.length ? [{ separator: true }] : []),
        { label: 'View Full Size', icon: 'maximize', handler: () => deps.view(r.photo_id) },
      ]);
    });
    return row;
  }

  /** Where the keys are in a row, to put them back on its rebuilt self or on the row that took its place. */
  function heldIn(el) {
    const a = document.activeElement;
    if (!a || !el.contains(a)) return null;
    return a.closest('.mo-tr-chips') ? 'tags' : a.closest('.mo-tr-row-actions') ? 'actions' : 'thumb';
  }
  function giveKeys(el, where) {
    const field = where === 'tags' && el.querySelector('.mo-tr-add-input');
    if (field) { field.dataset.back = '1'; field.focus(); return; }
    const act = where !== 'thumb' && [...el.querySelectorAll('.mo-tr-row-actions button:not(:disabled)')].pop(); // Approve or Retry, the last
    (act || el.querySelector('.mo-tr-thumb')).focus();
  }

  async function render() {
    const seq = ++renderSeq;
    let rows; let counts; let tree; let hasRows;
    try {
      [rows, counts, tree, hasRows] = await Promise.all([
        db.all(`SELECT r.*, f.basename FROM mo_ai_tag_reviews r
                LEFT JOIN mo_photos_files pf ON pf.photo_id = r.photo_id AND pf.is_primary = 1
                LEFT JOIN mo_files f ON f.id = pf.file_id
                ORDER BY r.id`),
        deps.counts(),
        deps.tree(),
        db.all(`SELECT pt.photo_id, t.id, t.name FROM mo_photos_tags pt JOIN mo_tags t ON t.id = pt.tag_id
                WHERE pt.photo_id IN (SELECT photo_id FROM mo_ai_tag_reviews) ORDER BY t.name`),
      ]);
    } catch (err) {
      if (!disposed && seq === renderSeq) say('Could not load Tag Review: ' + deps.errText(err), true);
      return;
    }
    if (disposed || seq !== renderSeq) return;

    pathOf = deps.paths(tree.tags, tree.rels);
    pathEntries = [];
    for (const [id, places] of pathOf) for (const e of places) pathEntries.push({ id, via: e.via, path: e.path });
    tagName = new Map(tree.tags.map((t) => [Number(t.id), t.name]));
    // A rename or a move changes the chips' paths: fold the tree into each row's signature.
    let treeSig = 0;
    const treeText = tree.tags.map((t) => `${t.id}:${t.name}`).join('|') + '#' + tree.rels.map((r) => `${r.parent_id}>${r.child_id}`).join('|');
    for (let i = 0; i < treeText.length; i++) treeSig = (treeSig * 31 + treeText.charCodeAt(i)) | 0;
    const hasBy = new Map();
    for (const h of hasRows) {
      if (!hasBy.has(h.photo_id)) hasBy.set(h.photo_id, []);
      if (!hasBy.get(h.photo_id).some((x) => x.id === h.id)) hasBy.get(h.photo_id).push(h);
    }

    // The top: how far a run is, and what can be done with all of it.
    const waiting = counts.queued + counts.running;
    const total = run.done + waiting;
    say(moTagHeadLine(run, waiting), !run.running && !!run.error);
    progress.classList.toggle('mo-hidden', !run.running);
    progressFill.style.width = total ? `${Math.round((run.done / total) * 100)}%` : '0%';
    resumeBtn.classList.toggle('mo-hidden', run.running || !counts.queued);
    stopBtn.classList.toggle('mo-hidden', !run.running);
    stopBtn.disabled = run.stop;
    approveAllBtn.classList.toggle('mo-hidden', !counts.pending);
    approveAllBtn.disabled = !rows.some((r) => r.status === 'pending' && deps.idsOf(r).some((id) => tagName.has(id)));

    // Rows, keyed by review id: only rows whose data changed are rebuilt, so
    // an open add-tag field keeps its focus while the run moves on.
    const ids = rows.map((r) => r.id);
    let keys = null; // where the keys were, when the row that held them goes or is rebuilt
    for (const [id, rec] of rowEls) {
      if (ids.includes(id)) continue;
      const where = heldIn(rec.el);
      if (where) keys = { where: where === 'tags' ? 'actions' : where };
      if (suggest && rec.el.contains(suggest.input)) closeSuggest();
      rec.el.remove();
      rowEls.delete(id);
    }
    current = moTagRowInUse(order, ids, current, rows.find((r) => r.status === 'pending')?.id);
    order = ids;
    let prev = null;
    for (const r of rows) {
      const picks = deps.picksOf(r).filter((p) => tagName.has(p.id));
      const has = hasBy.get(r.photo_id) || [];
      const sig = [r.status, r.mode || 'add', JSON.stringify(picks), r.error || '', r.basename || '', has.map((h) => h.id).join(','), treeSig].join('|');
      let rec = rowEls.get(r.id);
      if (!rec || rec.sig !== sig) {
        const el = buildRow(r, picks, has);
        if (rec) {
          const where = heldIn(rec.el);
          if (where) keys = { where };
          if (suggest && rec.el.contains(suggest.input)) closeSuggest();
          rec.el.replaceWith(el);
        }
        rec = { el, sig };
        rowEls.set(r.id, rec);
      }
      const want = prev ? prev.nextSibling : list.firstChild;
      if (rec.el !== want) list.insertBefore(rec.el, want);
      prev = rec.el;
    }
    setCurrent(current);
    empty.classList.toggle('mo-hidden', rows.length > 0);
    if (keys) { const rec = rowEls.get(current); if (rec) giveKeys(rec.el, keys.where); else header.querySelector('.px-page-header__title').focus(); }
  }
  function say(text, isError) { sub.textContent = text; sub.classList.toggle('mo-hidden', !text); sub.classList.toggle('is-error', !!isError); }

  const onChange = () => { if (!disposed) void render(); };
  document.addEventListener('mo:ai-tag-changed', onChange);
  document.addEventListener('mo:tag-meta-changed', onChange);
  say('');
  void render();

  return {
    dispose() {
      disposed = true;
      pages.delete(self);
      closeSuggest();
      document.removeEventListener('mo:ai-tag-changed', onChange);
      document.removeEventListener('mo:tag-meta-changed', onChange);
      page.remove();
    },
  };
}
