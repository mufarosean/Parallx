// tab-list.js — the Browser's open tabs, listed in its sidebar (docs/BROWSER.md).
//
// The owner's pick (docs/mockups/browser.html, 2B): sites live in the
// Browser's sidebar, not in the editor tab row, which keeps one place for the
// Browser (the editor type says oneTab). The list shows, top to bottom, the
// bookmarked sites as tiles, every open tab (its site's own icon, a spinner
// while it loads, a speaker while it plays sound, a close button), then New
// Tab. Rows are kit buttons that run commands, so the keyboard, the screen
// reader and the scene reach them as they reach any other control.

import { brSlug } from './dom.js';
import { hostOf } from './address.js';

const EDITOR_TYPE = 'browser.page';
const MAX_TILES = 8;
const _state = new Map(); // tab id → { icon, loading, audible, url }
const _hostIcons = new Map(); // host → icon, kept while the app runs
const _listeners = new Set();
const _inputs = new Map(); // tab id → its editor input, for a tab whose icon is shown on its top tab

const notify = () => { for (const fn of _listeners) { try { fn(); } catch { /* ignore */ } } };

/** A page event from the bridge: keep what the list shows of that tab. */
export function noteTabEvent(ev) {
  if (!ev || !ev.tabId) return;
  const s = _state.get(ev.tabId) || { icon: '', loading: false, audible: false, url: '' };
  if (ev.type === 'favicon') { s.icon = ev.icon; const h = hostOf(s.url); if (h) _hostIcons.set(h, ev.icon); }
  else if (ev.type === 'audible') s.audible = !!ev.audible;
  else if (ev.type === 'did-start-loading') s.loading = true;
  else if (ev.type === 'did-stop-loading' || ev.type === 'did-fail-load') s.loading = false;
  else if (ev.type === 'did-navigate') { if (hostOf(ev.url) !== hostOf(s.url)) s.icon = _hostIcons.get(hostOf(ev.url)) || ''; s.url = ev.url || s.url; }
  else if (ev.type !== 'page-title-updated') return;
  _state.set(ev.tabId, s);
  const input = _inputs.get(ev.tabId);
  if (input) { try { input.setIconHtml(tabIconHtml(s)); } catch { /* the tab closed */ } }
  notify();
}

/** The Browser stops: forget every tab's icon and state. */
export function resetTabList() { _state.clear(); _hostIcons.clear(); _listeners.clear(); _inputs.clear(); }

/** Show a tab's site icon (or its loading spinner) on its top tab, as browsers do. Returns the undo. */
export function showIconOnTab(tabId, input) {
  if (!tabId || !input || typeof input.setIconHtml !== 'function') return () => {};
  _inputs.set(tabId, input);
  return () => { if (_inputs.get(tabId) === input) _inputs.delete(tabId); };
}

const attr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The top tab's icon: spinning while the page loads, then the site's own; with neither, the Browser's globe. */
function tabIconHtml(s) {
  if (s.loading) return '<span class="br-spin br-tabspin"></span>';
  if (s.icon && /^data:image\//i.test(s.icon)) return `<img class="br-tabfav" src="${attr(s.icon)}" alt="">`;
  return undefined;
}

/** The icon seen for a site this run, if any. */
export function siteIconOf(url) { return _hostIcons.get(hostOf(url)) || ''; }

const tabIdOf = (editorId) => { const i = editorId.indexOf(`:${EDITOR_TYPE}:`); return i < 0 ? editorId : editorId.slice(i + EDITOR_TYPE.length + 2); };

/** Show or close a tab by its editor id: the rows' commands. */
export function registerTabCommands(api, context) {
  context.subscriptions.push(api.commands.registerCommand('browser.showTab', (id) => { if (typeof id === 'string') api.editors.focusEditor(id); }));
  context.subscriptions.push(api.commands.registerCommand('browser.closeTab', (id) => { if (typeof id === 'string') api.editors.closeEditor(id); }));
}

/** A site's mark: its icon when one was seen, else its first letter. */
function mark(ui, parent, icon, name, className) {
  const box = ui.createBlock(parent, 'span', { className, attrs: { 'aria-hidden': 'true' } });
  if (icon) ui.createBlock(box, 'img', { attrs: { src: icon, alt: '' } });
  else box.textContent = (name || '?').replace(/^www\./, '').charAt(0).toUpperCase();
  return box;
}

/**
 * The tab list, drawn into `parent`. deps: { api, listBookmarks } where
 * listBookmarks() resolves to [{ url, title }]. Returns { refresh, dispose }.
 */
export function createTabList(parent, deps) {
  const { api } = deps;
  const ui = api.ui;
  const root = ui.createBlock(parent, 'div', { className: 'br-tabs' });
  const raw = String(api.icons.getIcon('volume-2') || ''); const svg = raw.includes('xmlns') ? raw : raw.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  if (svg) root.style.setProperty('--br-sound-mask', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  const tiles = ui.createBlock(root, 'div', { className: 'br-pins', attrs: { role: 'group', 'aria-label': 'Bookmarked sites' } });
  // A plain list: each row holds two buttons (show, close), which an ARIA option may not.
  const list = ui.createBlock(root, 'div', { className: 'br-tablist', attrs: { role: 'list', 'aria-label': 'Open tabs' } });
  const foot = ui.createBlock(root, 'div', { className: 'br-tabrow-foot' });
  ui.createButton(foot, { id: 'browser.side.newTab', label: 'New Tab', icon: 'plus', size: 'sm', kind: 'ghost', title: 'New Tab (Ctrl+T)', command: 'browser.newTab' }).classList.add('br-tabrow-new');
  ui.createIconButton(foot, { id: 'browser.side.newPrivateTab', icon: 'eye-closed', title: 'New Private Tab', size: 'sm', command: 'browser.newPrivateTab' });
  ui.createIconButton(foot, { id: 'browser.side.history', icon: 'clock', title: 'History (Ctrl+H)', size: 'sm', command: 'browser.openHistory' });
  let frame = 0;
  let drawnRows = '';
  let drawnTiles = '';

  /** What a row shows of its tab's state, updated in place (the button, and keyboard focus on it, stay). */
  function paint(btn, s, name) {
    for (const old of btn.querySelectorAll('.br-fav, .br-spin, .br-sound')) old.remove();
    const globe = btn.querySelector(':scope > .svg-icon'); if (globe) globe.style.display = s.loading || s.icon ? 'none' : ''; // the site's own mark replaces the globe
    if (s.loading) ui.createBlock(btn, 'span', { className: 'br-spin', attrs: { role: 'img', 'aria-label': 'Loading' } });
    else if (s.icon) mark(ui, btn, s.icon, name, 'br-fav');
    if (s.audible) ui.createBlock(btn, 'span', { className: 'br-sound', attrs: { role: 'img', 'aria-label': 'Playing sound' } });
  }

  async function draw() {
    frame = 0;
    const open = (api.editors.openEditors || []).filter((d) => d.typeId === EDITOR_TYPE);
    const current = open.find((d) => d.isActive) || open.find((d) => d.isShowing);
    let bms = [];
    try { bms = (await deps.listBookmarks()).slice(0, MAX_TILES); } catch { bms = []; }
    // Rows are rebuilt only when the tabs themselves change; a page loading, its icon or sound only repaints its row.
    const rowShape = JSON.stringify(open.map((d) => [d.id, d.groupId, d.name, d === current]));
    if (rowShape !== drawnRows) {
      drawnRows = rowShape;
      const had = list.contains(document.activeElement) ? document.activeElement : null;
      const hadRow = had && had.closest('.br-tabrow');
      const hadAt = hadRow ? [...list.children].indexOf(hadRow) : -1;
      const hadClose = !!had && had.classList.contains('br-tabrow-close');
      list.replaceChildren();
      for (const d of open) {
        const row = ui.createBlock(list, 'div', { className: 'br-tabrow', attrs: { role: 'listitem', 'data-id': d.id, 'data-group': String(d.groupId) } });
        row.classList.toggle('is-active', d === current);
        const btn = ui.createButton(row, { id: null, label: d.name || 'New Tab', icon: 'globe', size: 'sm', kind: 'ghost', title: d.description || d.name, command: 'browser.showTab', args: [d.id] });
        btn.classList.add('br-tabrow-open');
        if (d === current) btn.setAttribute('aria-current', 'page');
        ui.createIconButton(row, { id: null, icon: 'x', title: `Close ${d.name || 'Tab'}`, size: 'sm', command: 'browser.closeTab', args: [d.id] }).classList.add('br-tabrow-close');
      }
      if (had) {
        // The same control of the same row; when that row closed, its neighbour's; with none left, New Tab.
        const rowsNow = [...list.children];
        const same = hadRow && rowsNow.find((r) => r.dataset.id === hadRow.dataset.id && r.dataset.group === hadRow.dataset.group);
        const row = same || rowsNow[Math.min(hadAt, rowsNow.length - 1)];
        const target = row ? row.querySelector(hadClose ? '.br-tabrow-close' : '.br-tabrow-open') : foot.querySelector('button');
        if (target) target.focus();
      }
    }
    for (const row of list.children) {
      const d = open.find((x) => x.id === row.dataset.id);
      const s = _state.get(tabIdOf(row.dataset.id)) || {};
      const key = JSON.stringify([s.loading, s.icon, s.audible]);
      if (row.dataset.painted === key) continue;
      row.dataset.painted = key;
      paint(row.querySelector('.br-tabrow-open'), s, d ? d.name : '');
    }
    const tileShape = JSON.stringify(bms.map((b) => [b.url, b.title, siteIconOf(b.url)]));
    if (tileShape === drawnTiles) return;
    drawnTiles = tileShape;
    const hadTile = tiles.contains(document.activeElement) ? document.activeElement.dataset.url : null;
    tiles.replaceChildren();
    tiles.hidden = !bms.length;
    bms.forEach((bm, i) => {
      const name = bm.title || hostOf(bm.url) || bm.url;
      const t = ui.createIconButton(tiles, { id: `browser.side.pin.${i}`, icon: 'globe', title: name, size: 'sm', command: 'browser.openUrl', args: [bm.url] });
      t.classList.add('br-pin');
      t.dataset.url = bm.url;
      mark(ui, t, siteIconOf(bm.url), hostOf(bm.url) || name, 'br-fav');
      if (hadTile && hadTile === bm.url) t.focus();
    });
  }
  const refresh = () => { if (!frame) frame = setTimeout(() => { draw().catch(() => {}); }); };
  _listeners.add(refresh);
  const sub = api.editors.onDidChangeOpenEditors(refresh);
  refresh();
  return {
    refresh,
    dispose() { _listeners.delete(refresh); if (frame) clearTimeout(frame); try { sub.dispose(); } catch { /* ignore */ } root.remove(); },
  };
}

export const TAB_LIST_CSS = `
.br-tabs { display: flex; flex-direction: column; gap: 6px; padding: 8px 6px 4px; flex: none; }
.br-pins { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; padding: 0 2px 4px; }
.br-pins[hidden] { display: none; }
.br-pin.px-btn, .br-pin { width: auto; height: 34px; position: relative; border-radius: var(--px-radius-md); background: var(--px-surface-hover); }
.br-pins .svg-icon { display: none !important; }
.br-tablist { display: flex; flex-direction: column; gap: 1px; }
.br-tabrow { position: relative; display: flex; align-items: center; border-radius: var(--px-radius-sm); min-width: 0; }
.br-tabrow.is-active { background: var(--px-surface-active, var(--px-surface-hover)); }
.br-tabrow:hover { background: var(--px-surface-hover); }
.br-tabrow-open.px-btn { flex: 1; min-width: 0; justify-content: flex-start; padding-right: 30px; border: 0; background: transparent; color: var(--px-text-secondary); font-weight: 400; }
.br-tabrow.is-active .br-tabrow-open.px-btn { color: var(--px-text); font-weight: 500; }
.br-tabrow-open .px-btn__label, .br-tabrow-open > span:not(.br-fav):not(.br-spin):not(.br-sound) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.br-fav { order: -1; width: 16px; height: 16px; flex: 0 0 16px; border-radius: 4px; display: inline-grid; place-items: center; overflow: hidden; font-size: var(--px-text-2xs); font-weight: 700; color: var(--px-text-on-accent, var(--px-bg)); background: var(--px-accent); }
.br-fav:has(img) { background: transparent; }
.br-fav img, .br-tabfav { width: 16px; height: 16px; object-fit: contain; }
.br-tabspin { margin: 0; }
.br-pin .br-fav { width: 18px; height: 18px; }
.br-spin { order: -1; width: 12px; height: 12px; margin: 0 2px; flex: 0 0 12px; border-radius: 50%; border: 2px solid var(--px-border); border-top-color: var(--px-accent); animation: br-spin 0.8s linear infinite; }
@keyframes br-spin { to { transform: rotate(360deg); } }
.br-sound { order: 2; width: 13px; height: 13px; flex: 0 0 13px; margin-left: auto; background: currentColor; -webkit-mask: var(--br-sound-mask) center / contain no-repeat; mask: var(--br-sound-mask) center / contain no-repeat; opacity: 0.8; }
.br-tabrow-close { position: absolute; right: 2px; top: 0; bottom: 0; margin: auto 0; opacity: 0; } /* centred without transform: the kit's press style owns transform while held */
.br-tabrow.is-active .br-tabrow-close, .br-tabrow:hover .br-tabrow-close, .br-tabrow:focus-within .br-tabrow-close, [data-input-modality="touch"] .br-tabrow-close { opacity: 1; }
.br-tabrow-foot { display: flex; align-items: center; gap: 2px; }
.br-tabrow-new.px-btn { flex: 1; justify-content: flex-start; border: 0; background: transparent; color: var(--px-text-muted); font-weight: 400; }
.br-tabrow-new.px-btn:hover { background: var(--px-surface-hover); color: var(--px-text); }
@media (prefers-reduced-motion: reduce) { .br-spin { animation-duration: 2.4s; } }
`;
