// page-tabs.js — the Browser is one editor tab; its pages are tabs inside it.
//
// The owner's pick: the Browser opens as ONE editor tab, and its pages sit in their
// own row inside it, under the editor tabs and above the address bar, with
// their own +, so no group's editor tab row carries a + of the Browser's.
// Closing the last page leaves the Browser open on a new start page (his
// rule); closing the Browser's editor tab closes its pages.
//
// This file holds the list of pages (the model) and draws the row. The
// pages themselves are main.js's page panes, one per page, mounted into the
// body here; only the page in front is shown.

import { paintTabButton, tabStateOf, watchTabState } from './tab-list.js';
import { nameBrowserTab } from './tab-title.js';

const STORE_KEY = 'browser.pageTabs';

/**
 * The Browser's pages, in order, and which is in front. store is a Memento
 * (the tool's workspaceState): the list outlives the app; private pages are
 * never written to it. A page may be pinned: pinned pages come first in the
 * row and stay so after a restart; a private page cannot be pinned.
 */
export function createPageModel(store) {
  let pages = [];
  let active = null;
  const listeners = new Set();
  try {
    const saved = store && store.get(STORE_KEY);
    if (saved && Array.isArray(saved.pages)) {
      pages = saved.pages.filter((p) => p && typeof p.id === 'string').map((p) => ({ id: p.id, title: String(p.title || ''), private: false, pinned: !!p.pinned }));
      // Pinned pages first, each group in the order it had.
      pages = [...pages.filter((p) => p.pinned), ...pages.filter((p) => !p.pinned)];
      active = pages.some((p) => p.id === saved.active) ? saved.active : (pages[0] ? pages[0].id : null);
    }
  } catch { /* a fresh list */ }
  const save = () => {
    if (!store) return;
    const kept = pages.filter((p) => !p.private);
    try { void store.update(STORE_KEY, { pages: kept.map((p) => ({ id: p.id, title: p.title, ...(p.pinned ? { pinned: true } : {}) })), active: kept.some((p) => p.id === active) ? active : null }); } catch { /* not saved */ }
  };
  const changed = (persist = true) => { if (persist) save(); for (const fn of [...listeners]) { try { fn(); } catch { /* ignore */ } } };
  const indexOf = (id) => pages.findIndex((p) => p.id === id);
  /** How many pages are pinned: they are the first so many of the row. */
  const pinnedCount = () => pages.filter((p) => p.pinned).length;
  return {
    get pages() { return pages; },
    get active() { return active; },
    has: (id) => indexOf(id) >= 0,
    get: (id) => pages[indexOf(id)] || null,
    hasPrivate: () => pages.some((p) => p.private),
    /** Add a page at the end (or right after `after`) and, unless told not to, bring it to the front. */
    add(page, opts = {}) {
      if (indexOf(page.id) >= 0) { if (opts.activate !== false) this.activate(page.id); return; }
      // `background`: opened behind the page in front (a middle click), so it is to load without being shown. Not kept.
      const p = { id: page.id, title: page.title || 'New Tab', private: !!page.private, pinned: false, background: opts.activate === false };
      const at = opts.after ? indexOf(opts.after) : -1;
      // Never among the pinned pages: a page opened beside a pinned one goes after the last of them.
      if (at >= 0) pages.splice(Math.max(at + 1, pinnedCount()), 0, p); else pages.push(p);
      if (opts.activate !== false || !active) active = p.id;
      changed();
    },
    /** Take a page out; the one in front moves to its right-hand neighbour, else its left. */
    remove(id) {
      const i = indexOf(id);
      if (i < 0) return;
      pages.splice(i, 1);
      if (active === id) active = pages.length ? pages[Math.min(i, pages.length - 1)].id : null;
      changed();
    },
    activate(id) { const i = indexOf(id); if (i < 0 || active === id) return; pages[i].background = false; active = id; changed(); },
    /** The page `step` places from the one in front, wrapping round (Ctrl+Tab). */
    neighbour(step) { const i = indexOf(active); if (i < 0 || pages.length < 2) return null; return pages[(i + step + pages.length) % pages.length].id; },
    /** Move a page to index `to` (a drag, or Move Left/Right). */
    move(id, to) { const i = indexOf(id); if (i < 0) return; const n = pinnedCount(); const j = pages[i].pinned ? Math.max(0, Math.min(n - 1, to)) : Math.max(n, Math.min(pages.length - 1, to)); if (i === j) return; const [p] = pages.splice(i, 1); pages.splice(j, 0, p); changed(); },
    indexOf,
    pinnedCount,
    /** Pin a page (it goes to the end of the pinned ones) or unpin it (it becomes the first of the others). A private page is not pinned. */
    pin(id, on) {
      const i = indexOf(id);
      if (i < 0 || pages[i].private || pages[i].pinned === !!on) return;
      const [p] = pages.splice(i, 1);
      p.pinned = !!on;
      // It is out of the list here, so the count is of the other pinned pages: the end of them either way.
      pages.splice(pinnedCount(), 0, p);
      changed();
    },
    setTitle(id, title) { const p = pages[indexOf(id)]; if (!p || p.title === title) return; p.title = title; changed(!p.private); },
    /** A page's sound was muted or given back: for its menu to say which. Not kept. */
    setMuted(id, on) { const p = pages[indexOf(id)]; if (!p || !!p.muted === !!on) return; p.muted = !!on; changed(false); },
    /** Every page goes: the Browser's editor tab was closed. */
    clear() { if (!pages.length) return; pages = []; active = null; changed(); },
    onChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    /** A page's loading, icon or sound changed: redraw, nothing to save. */
    poke() { changed(false); },
  };
}

/**
 * Draw the Browser's editor: the row of page tabs, then the page in front.
 * deps: { api, model, mountPage(id, container) → { dispose() }, onTabMenu(id, at) }.
 * Pages are mounted when first brought to the front and stay mounted while
 * the editor is; a page not mounted keeps its live page in the main process.
 */
export function createPageHost(container, deps) {
  const { api, model } = deps;
  const ui = api.ui;
  const root = ui.createBlock(container, 'div', { className: 'br-host' });
  const row = ui.createBlock(root, 'div', { className: 'br-ptabs', attrs: { role: 'list', 'aria-label': 'Browser tabs' } });
  const list = ui.createBlock(row, 'div', { className: 'br-ptabs-list' });
  ui.createIconButton(row, { id: 'browser.pageTabs.new', icon: 'plus', title: 'New Tab (Ctrl+T)', size: 'sm', command: 'browser.newTab' }).classList.add('br-ptabs-new');
  const body = ui.createBlock(root, 'div', { className: 'br-host-body' });
  const mounted = new Map(); // page id → { el, handle }
  let drawnShape = '';

  // A middle click closes a page, as in every browser.
  const onAux = (e) => { if (e.button !== 1) return; const r = e.target instanceof Element ? e.target.closest('.br-ptab') : null; if (r && r.dataset.id) { e.preventDefault(); void api.commands.executeCommand('browser.closeTab', r.dataset.id); } };
  list.addEventListener('auxclick', onAux);
  // Right-click (or the menu key, Shift+F10): the tab's menu.
  const onMenu = (e) => { const r = e.target instanceof Element ? e.target.closest('.br-ptab') : null; if (!r || !r.dataset.id || !deps.onTabMenu) return; e.preventDefault(); const b = r.getBoundingClientRect(); const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: b.left + 8, y: b.bottom }; deps.onTabMenu(r.dataset.id, at); };
  list.addEventListener('contextmenu', onMenu);
  // Drag a tab along the row to move it, by mouse, pen or finger; the keyboard has Move Left and Right.
  const drags = [];
  function watchDrag(r) {
    drags.push(ui.onDragPress(r, (e) => {
      if (e.button !== 0 || (e.target instanceof Element && e.target.closest('.br-ptab-close'))) return;
      const id = r.dataset.id; const x0 = e.clientX; let moving = false;
      const move = (m) => {
        if (!moving && Math.abs(m.clientX - x0) < 5) return;
        if (!moving) { moving = true; root.classList.add('is-dragging'); model.activate(id); }
        // Its place: how many of the other tabs have their middle left of the pointer.
        const to = [...list.children].filter((t) => t.dataset.id !== id && (() => { const b = t.getBoundingClientRect(); return b.left + b.width / 2 < m.clientX; })()).length;
        model.move(id, to);
      };
      const up = () => {
        document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true);
        setTimeout(() => root.classList.remove('is-dragging'), 0); // until the release's click has gone by: it lands on the row, not a tab
      };
      document.addEventListener('pointermove', move, true); document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
    }, { pointerEvents: true }));
  }

  function drawRow() {
    const shape = JSON.stringify(model.pages.map((p) => [p.id, p.title, p.private, p.id === model.active, !!p.pinned]));
    if (shape !== drawnShape) {
      drawnShape = shape;
      const had = list.contains(document.activeElement) ? document.activeElement : null;
      const hadRow = had && had.closest('.br-ptab');
      const hadAt = hadRow ? [...list.children].indexOf(hadRow) : -1;
      const hadClose = !!had && had.classList.contains('br-ptab-close');
      list.replaceChildren();
      for (const d of drags.splice(0)) d.dispose();
      for (const p of model.pages) {
        const name = p.title || 'New Tab';
        const r = ui.createBlock(list, 'div', { className: 'br-ptab', attrs: { role: 'listitem', 'data-id': p.id } });
        const on = p.id === model.active;
        r.classList.toggle('is-active', on);
        r.classList.toggle('is-private', p.private);
        // A pinned page is its mark alone, at the left, with no Close on it: its name is still what a screen reader and the tip say.
        r.classList.toggle('is-pinned', !!p.pinned);
        const btn = ui.createButton(r, { id: null, label: name, icon: p.private ? 'eye-closed' : 'globe', size: 'sm', kind: 'ghost', title: p.private ? `Private: ${name}` : p.pinned ? `Pinned: ${name}` : name, command: 'browser.showTab', args: [p.id] });
        if (p.pinned) btn.setAttribute('aria-label', `${name}, pinned`);
        btn.classList.add('br-ptab-open');
        if (on) btn.setAttribute('aria-current', 'page');
        if (!p.pinned) ui.createIconButton(r, { id: null, icon: 'x', title: `Close ${name}`, size: 'sm', command: 'browser.closeTab', args: [p.id] }).classList.add('br-ptab-close');
        watchDrag(r);
      }
      if (had) {
        const rows = [...list.children];
        const same = hadRow && rows.find((x) => x.dataset.id === hadRow.dataset.id);
        const r = same || rows[Math.min(hadAt, rows.length - 1)];
        const target = r ? r.querySelector(hadClose ? '.br-ptab-close' : '.br-ptab-open') : null;
        if (target) target.focus();
      }
    }
    for (const r of list.children) {
      const p = model.get(r.dataset.id);
      if (!p || p.private) continue; // a private page shows its mask, never a site's mark
      const s = tabStateOf(p.id);
      const key = JSON.stringify([s.loading, s.icon, s.audible]);
      if (r.dataset.painted === key) continue;
      r.dataset.painted = key;
      paintTabButton(ui, r.querySelector('.br-ptab-open'), s, p.title);
    }
  }

  function showActive() {
    const id = model.active;
    for (const [pid, m] of mounted) {
      if (!model.has(pid)) { m.handle.dispose(); if (m.surface) m.surface.dispose(); m.el.remove(); mounted.delete(pid); continue; }
      m.el.hidden = pid !== id;
    }
    // The page in front, and any opened behind it: those load now, out of sight, as a background tab does.
    for (const pid of [id, ...model.pages.filter((p) => p.background).map((p) => p.id)]) {
      if (!pid || mounted.has(pid)) continue;
      const id = pid;
      const el = ui.createBlock(body, 'div', { className: 'br-host-page' });
      el.hidden = id !== model.active;
      // Each page is its own region of the scene: its toolbar's controls repeat once per page.
      const surface = ui.createSurface ? ui.createSurface(el, { id: 'browser.tab', owner: 'browser', label: (model.get(id) || {}).title || 'New Tab', instance: id }) : null;
      mounted.set(id, { el, surface, handle: deps.mountPage(id, el) });
    }
    if (id) { const a = list.querySelector('.br-ptab.is-active'); if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }

  const render = () => { drawRow(); showActive(); };
  const sub = model.onChange(render);
  const unwatch = watchTabState(drawRow);
  render();
  return {
    /** The element of the page in front, to move focus into. */
    activeElement: () => { const m = mounted.get(model.active); return m ? m.el : null; },
    dispose() {
      sub.dispose(); unwatch();
      list.removeEventListener('auxclick', onAux); list.removeEventListener('contextmenu', onMenu); for (const d of drags.splice(0)) d.dispose();
      for (const m of mounted.values()) { try { m.handle.dispose(); if (m.surface) m.surface.dispose(); } catch { /* ignore */ } }
      mounted.clear();
      root.remove();
    },
  };
}

/**
 * The Browser's editor: its row of pages, and the page in front under it.
 * d: { api, model, mountPage(id, el), addStartPage(), onTabMenu(id, at) }.
 */
export function createBrowserEditor(container, input, d) {
  const { api, model } = d;
  const editorId = input && input.id;
  if (!model.pages.length) d.addStartPage();
  const host = createPageHost(container, { api, model, mountPage: d.mountPage, onTabMenu: d.onTabMenu });
  // The editor tab says Browser, with how many pages it holds when more than one.
  let named = '';
  const name = () => { const n = model.pages.length; const label = n > 1 ? `Browser (${n})` : 'Browser'; if (label !== named) { named = label; nameBrowserTab(api, editorId, label); } };
  const sub = model.onChange(name);
  name();
  return {
    dispose() { sub.dispose(); host.dispose(); container.replaceChildren(); }, // a closed Browser's pages are cleared by main.js, which sees the editor go
    saveViewState() { return {}; },
    restoreViewState() { /* the page list keeps itself */ },
  };
}

/**
 * A page tab saved in a workspace from when every page was its own editor
 * tab: its page joins the Browser's list, and its old editor tab closes.
 * d: { api, model, hostId, showBrowser() }.
 */
export function adoptOldPageTab(input, d) {
  const id = (input && (input.instanceId || input.id)) || '';
  if (id && !id.startsWith('private:')) d.model.add({ id, title: (input && input.name) || 'Web Page' });
  const editorId = input && input.id;
  setTimeout(() => {
    if (editorId) void d.api.editors.closeEditor(editorId);
    void d.showBrowser(); // the page that was clicked, in front
  }, 0);
  return { dispose() {} };
}

/** Every old page tab still open (behind others, so never drawn): into the list, and its editor tab closed. d: { model, hostId, editorType, showBrowser() }. */
export function adoptOldPageTabs(api, d) {
  let old = [];
  try { old = (api.editors.openEditors || []).filter((e) => { const id = String(e.id); const at = id.indexOf(`:${d.editorType}:`); if (at < 0) return false; const inst = id.slice(at + d.editorType.length + 2); return inst !== d.hostId && !inst.startsWith('agent:'); }); } catch { return; }
  if (!old.length) return;
  for (const e of old) {
    const id = String(e.id); const inst = id.slice(id.indexOf(`:${d.editorType}:`) + d.editorType.length + 2);
    if (!inst.startsWith('private:')) d.model.add({ id: inst, title: e.name || 'Web Page' }, { activate: false });
    void api.editors.closeEditor(id);
  }
  void d.showBrowser();
}

/**
 * A page tab's right-click menu, as browsers have it. d: { model, id,
 * openTab(url?, { after }), reload(id), urlOf(id), copy(text), close(id),
 * reopen(), canReopen() }. Rows: { label, handler, disabled, separator }.
 */
export function pageTabMenu(d) {
  const { model, id } = d;
  const at = model.indexOf(id); const n = model.pages.length; const page = model.get(id) || {};
  const closeAll = (ids) => { for (const x of ids) d.close(x); };
  return [
    { label: 'New Tab to the Right', handler: () => d.openTab(undefined, { after: id, private: page.private }) },
    { separator: true },
    { label: 'Reload', handler: () => d.reload(id) },
    { label: 'Duplicate', handler: () => d.openTab(d.urlOf(id), { after: id, private: page.private }) },
    { label: 'Copy Address', handler: () => d.copy(d.urlOf(id)), disabled: !/^https?:/i.test(d.urlOf(id) || '') },
    // A pinned tab stays at the left as its mark alone, through a restart, and the two Close Others below leave it.
    { label: page.pinned ? 'Unpin Tab' : 'Pin Tab', handler: () => model.pin(id, !page.pinned), disabled: !!page.private },
    // Its sound off or on again; the page says how it now is. A page not yet loaded has none to mute.
    { label: page.muted ? 'Unmute Tab' : 'Mute Tab', handler: () => { Promise.resolve(d.mute(id, !page.muted)).then((now) => model.setMuted(id, !!now), () => {}); }, disabled: !d.mute },
    { separator: true },
    // A page moves among its own kind: a pinned one among the pinned, the others after them.
    { label: 'Move Left', handler: () => model.move(id, at - 1), disabled: at <= (page.pinned ? 0 : model.pinnedCount()) },
    { label: 'Move Right', handler: () => model.move(id, at + 1), disabled: at >= (page.pinned ? model.pinnedCount() : n) - 1 },
    { separator: true },
    { label: 'Close', handler: () => d.close(id) },
    { label: 'Close Other Tabs', handler: () => closeAll(model.pages.filter((p) => p.id !== id && !p.pinned).map((p) => p.id)), disabled: !model.pages.some((p) => p.id !== id && !p.pinned) },
    { label: 'Close Tabs to the Right', handler: () => closeAll(model.pages.slice(at + 1).filter((p) => !p.pinned).map((p) => p.id)), disabled: !model.pages.slice(at + 1).some((p) => !p.pinned) },
    { label: 'Reopen Closed Tab', handler: () => d.reopen(), disabled: !d.canReopen() },
  ];
}

/**
 * The keys that go to a tab by its place, for the pane's table of a page's keys.
 */
export const PAGE_PLACE_KEYS = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`Ctrl+${n}`, `browser.goToTab${n}`]));

/**
 * The commands that act on the row itself: Move Tab Left and Right (the page in
 * front, among its own kind), and Pin or Unpin Tab (the page in front, or the
 * one named). `reg(id, handler)` registers one.
 */
export function registerPageCommands(reg, model) {
  // A tab by its place: Ctrl+1 to Ctrl+8 the first eight, Ctrl+9 the last, as in every browser.
  for (let n = 1; n <= 9; n++) reg(`browser.goToTab${n}`, () => { const p = n === 9 ? model.pages[model.pages.length - 1] : model.pages[n - 1]; if (p) model.activate(p.id); return !!p; });
  for (const [c, n] of [['browser.moveTabLeft', -1], ['browser.moveTabRight', 1]]) reg(c, () => { if (model.active) model.move(model.active, model.indexOf(model.active) + n); });
  reg('browser.pinTab', (id) => {
    const x = typeof id === 'string' && model.has(id) ? id : model.active;
    const p = x ? model.get(x) : null;
    if (!p || p.private) return false;
    model.pin(x, !p.pinned);
    return true;
  });
}

export const PAGE_TABS_CSS = `
.br-host { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--px-bg); }
.br-ptabs { display: flex; align-items: flex-end; gap: 2px; padding: 4px 6px 0; flex: none; background: var(--px-bg); min-width: 0; }
.br-ptabs-list { display: flex; align-items: flex-end; gap: 2px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.br-ptabs-list::-webkit-scrollbar { display: none; }
.br-ptab { position: relative; display: flex; align-items: center; flex: 0 1 200px; min-width: 72px; height: 30px; border-radius: var(--px-radius-md) var(--px-radius-md) 0 0; }
.br-ptab:hover { background: var(--px-surface-hover); }
.br-ptab.is-active, .br-host-page .br-toolbar { background: var(--px-bg-elevated); }
.br-ptab-open.px-btn { flex: 1; min-width: 0; height: 100%; justify-content: flex-start; padding-right: 28px; border: 0; background: transparent; color: var(--px-text-muted); font-weight: 400; border-radius: inherit; }
.br-ptab-open.px-btn:hover { background: transparent; }
.br-ptab.is-active .br-ptab-open.px-btn { color: var(--px-text); }
.br-ptab-open .px-btn__label, .br-ptab-open > span:not(.br-fav):not(.br-spin):not(.br-sound) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.br-ptab-close { position: absolute; right: 4px; top: 0; bottom: 0; margin: auto 0; opacity: 0; } /* centred without transform: the kit's press style owns transform while held */
.br-ptab:hover .br-ptab-close, .br-ptab:focus-within .br-ptab-close, [data-input-modality="touch"] .br-ptab-close { opacity: 1; }
.br-ptab .br-sound { margin-right: 22px; }
.br-ptab.is-pinned { flex: none; min-width: 0; width: 36px; }
.br-ptab.is-pinned .br-ptab-open { justify-content: center; padding: 0; }
.br-ptab.is-pinned .br-ptab-open .px-btn__label, .br-ptab.is-pinned .br-sound { display: none; }
.br-host.is-dragging .br-ptab { cursor: grabbing; }
.br-host.is-dragging .br-ptab > * { pointer-events: none; }
.br-host.is-dragging .br-ptab.is-active { box-shadow: var(--px-shadow-sm, none); }
.br-ptabs-new { flex: none; align-self: center; margin-bottom: 1px; }
.br-host-body { position: relative; flex: 1; min-height: 0; }
.br-host-page { position: absolute; inset: 0; display: flex; flex-direction: column; }
.br-host-page > .br-pane { flex: 1; }
.br-host-page[hidden] { display: none; }
`;
