// plans-list.js — the Painting Plans home: every plan as its picture, its name
// and its canvas. What can be done with one (Open Board, Rename, Delete) is in
// the ⋯ of the one in use, and on a right-click. New Plan… picks a photo from
// the library in a dialog (moPickPhoto), which a plan's Notes use for progress
// photos too. Every action is a command (media-organizer.plans.*). The
// drawing: docs/master-list/atelier-page-by-page.md.

import { moEl, moSurface } from './dom.js';

let deps = null;

let picking = null; // what a photo chosen in the open dialog is for
/** A dialog of the library's photos, with a search; `take(photoId)` gets the one chosen. */
export function moPickPhoto(title, take) {
  const { ui } = deps.api;
  let seq = 0, timer = 0;
  const dialog = ui.showDialog({ id: 'media-organizer.plans.photos', title, wide: true, cancelLabel: 'Cancel', onClose: () => { clearTimeout(timer); seq++; if (picking === mine) picking = null; } });
  const mine = (id) => { picking = null; dialog.close(); return take(id); };
  picking = mine;
  const search = moEl('input', 'mo-plans-search', { sceneId: 'media-organizer.plans.search', type: 'search', 'aria-label': 'Search photos', placeholder: 'Search the library' });
  const grid = moEl('div', 'mo-plans-photos', { role: 'group', 'aria-label': 'Photos' });
  dialog.body.append(search, grid);
  async function find() {
    const now = ++seq;
    const found = await deps.searchPhotos(search.value.trim()).catch(() => []);
    if (now !== seq) return;
    grid.replaceChildren();
    for (const p of found) {
      const name = p.title || `Photo ${p.id}`;
      const b = ui.createButton(grid, { id: `media-organizer.plans.pick.${p.id}`, label: name, kind: 'ghost', title: name, command: 'media-organizer.plans.pick', args: [p.id] });
      b.classList.add('mo-plans-pick');
      b.setAttribute('aria-label', name);
      const img = moEl('img', null, { alt: '' });
      b.replaceChildren(img);
      deps.thumb(img, p.id);
    }
    if (!found.length) grid.appendChild(moEl('div', 'mo-practice-dim', { textContent: 'No photos' }));
  }
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 220); });
  void find();
}

const run = (action, id) => void deps.api.commands.executeCommand(`media-organizer.plans.${action}`, id);
/** One plan's own actions. */
const menuOf = (id) => ({ id: 'media-organizer.plans.planMenu', label: 'Plan', items: [
  { label: 'Open', icon: 'image', onSelect: () => run('open', id) },
  { label: 'Open Board', icon: 'layout-dashboard', onSelect: () => run('board', id) },
  { separator: true },
  { label: 'Rename…', icon: 'pencil', onSelect: () => run('rename', id) },
  { label: 'Delete…', icon: 'trash-2', onSelect: () => run('remove', id) },
] });

/** d: { api, db, thumb(img, photoId), planPicture(planId) -> data URL, openPlan(id), openBoard(id), createPlan(photoId), searchPhotos(text), disposeFiles(planId) } */
export function moPlansListActivate(api, d) {
  deps = d;
  const changed = () => document.dispatchEvent(new CustomEvent('mo:plans-changed'));
  const acts = {
    open: (id) => d.openPlan(id),
    board: (id) => d.openBoard(id),
    async rename(id) {
      const p = await d.db.get('SELECT title FROM mo_plans WHERE id = ?', [id]);
      const t = p && await api.window.showInputBox({ prompt: 'Name this plan', value: p.title });
      if (!t || !String(t).trim()) return;
      await d.db.run('UPDATE mo_plans SET title = ?, updated_at = ? WHERE id = ?', [String(t).trim().slice(0, 80), new Date().toISOString(), id]);
      changed();
    },
    async remove(id) {
      const p = await d.db.get('SELECT title FROM mo_plans WHERE id = ?', [id]);
      if (!p || (await api.window.showWarningMessage(`Delete the plan "${p.title}"? Its variations, notes, saved colours and board go with it. The photo stays.`, { title: 'Delete' }, { title: 'Cancel' }))?.title !== 'Delete') return;
      await d.db.run('DELETE FROM mo_plan_boards WHERE plan_id = ?', [id]).catch(() => {});
      await d.db.run('DELETE FROM mo_plans WHERE id = ?', [id]);
      if (d.disposeFiles) d.disposeFiles(id); // its removals and enhanced copies
      changed();
    },
    newPlan: () => moPickPhoto('New Plan', (id) => d.createPlan(id)),
    pick: (photoId) => (picking ? picking(photoId) : d.createPlan(photoId)),
    async menu(id) {
      const at = document.activeElement?.closest('.mo-plans-card') || [...document.querySelectorAll(`.mo-plans-card[data-plan="${Number(id)}"]`)].find((x) => x.offsetParent);
      const btn = at && at.querySelector('.mo-plans-more');
      if (btn) api.ui.createMenu(btn, menuOf(id));
    },
  };
  return Object.entries(acts).map(([k, fn]) => api.commands.registerCommand(`media-organizer.plans.${k}`, fn));
}

export function moRenderPlansList(container, api) {
  const ui = api.ui;
  const root = moEl('div', 'mo-practice-setup mo-plans mo-planlist');
  container.appendChild(root);
  let disposed = false;
  const header = ui.createPageHeader(root, { title: 'Painting Plans' });
  const actions = moEl('div', 'px-page-header__actions');
  header.appendChild(actions);
  ui.createButton(actions, { id: 'media-organizer.plans.newPlan', label: 'New Plan…', kind: 'primary', command: 'media-organizer.plans.newPlan' });

  const grid = moEl('div', 'mo-plans-grid', { role: 'list', 'aria-label': 'Plans' });
  root.appendChild(grid);
  async function load() {
    try {
      const plans = await deps.db.all('SELECT * FROM mo_plans ORDER BY updated_at DESC');
      if (disposed) return;
      const had = grid.contains(document.activeElement) && document.activeElement.getAttribute('data-px-id');
      grid.replaceChildren();
      if (!plans.length) {
        ui.createEmptyState(grid, { icon: 'palette', headline: 'No plans yet' });
        return;
      }
      for (const p of plans) {
        const card = moEl('article', 'mo-plans-card', { role: 'listitem', 'aria-label': p.title });
        card.dataset.plan = String(p.id);
        moSurface(card, 'media-organizer.plans.plan', p.title, p.id);
        const openBtn = ui.createButton(card, { id: `media-organizer.plans.open.${p.id}`, label: `Open ${p.title}`, kind: 'ghost', command: 'media-organizer.plans.open', args: [p.id] });
        openBtn.classList.add('mo-plans-open');
        const img = moEl('img', null, { alt: '' });
        // the plan's own picture; the photo when it cannot be drawn
        const photoThumb = () => deps.thumb(img, p.photo_id);
        if (deps.planPicture) void deps.planPicture(p.id).then((url) => { if (url) img.src = url; else photoThumb(); }).catch((err) => { console.warn('[MediaOrganizer] a plan picture failed:', err && err.message); photoThumb(); });
        else photoThumb();
        const cap = moEl('span', 'mo-plans-cap');
        cap.append(moEl('span', 'mo-plans-card-title', { textContent: p.title, title: p.title }), moEl('span', 'mo-plans-size', { textContent: `${p.canvas_w} × ${p.canvas_h} in` }));
        openBtn.replaceChildren(img, cap);
        openBtn.setAttribute('aria-label', `Open ${p.title}, ${p.canvas_w} × ${p.canvas_h} in`);
        const more = ui.createIconButton(card, { id: `media-organizer.plans.more.${p.id}`, icon: 'ellipsis', title: `More for ${p.title}`, size: 'sm', command: 'media-organizer.plans.menu', args: [p.id] });
        more.classList.add('mo-plans-more'); more.setAttribute('aria-haspopup', 'menu');
        card.addEventListener('contextmenu', (e) => { e.preventDefault(); ui.createMenu(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : more, menuOf(p.id)); });
        grid.appendChild(card);
      }
      if (had) { const el = grid.querySelector(`[data-px-id="${CSS.escape(had)}"]`); if (el) el.focus(); }
    } catch { /* leave empty */ }
  }
  document.addEventListener('mo:plans-changed', load);
  void load();
  return { dispose() { disposed = true; document.removeEventListener('mo:plans-changed', load); container.replaceChildren(); } };
}
