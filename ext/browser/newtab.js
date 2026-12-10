// newtab.js — the Browser's New Tab page (docs/BROWSER.md).
//
// The owner's pick (docs/mockups/browser.html, 3A): one job, going somewhere.
// A title, one box for a search or an address, the bookmarked sites as tiles,
// and three pages to pick up again (recent history that is not open now). A
// private tab shows none of his: only the box and what private means.

import { hostOf } from './address.js';
import { siteIconOf } from './tab-list.js';

const MAX_TILES = 8;
const MAX_RECENT = 3;

/**
 * deps: { api, pane, listBookmarks(), recentHistory(n), openUrls(), navigate(url) }.
 * Returns the view, with view._fill() to redraw it and view._focus().
 */
export function buildNewTabView(deps) {
  const ui = deps.api.ui;
  const view = ui.createBlock(null, 'div', { className: 'br-newtab' });
  ui.createBlock(view, 'div', { className: 'br-newtab-title', text: 'Where to?', attrs: { role: 'heading', 'aria-level': '1' } });
  const box = ui.createInput(view, { id: 'browser.newTabPage.search', label: 'Search or enter an address', placeholder: 'Search or type an address', onSubmit: (v) => { if (v && v.trim()) deps.navigate(v.trim()); } });
  box.element.classList.add('br-newtab-search');
  const input = () => box.element.querySelector('input') || box.element;
  view._focus = () => setTimeout(() => { try { input().focus(); } catch { /* gone */ } }, 0);
  if (deps.pane.isPrivate) {
    ui.createBlock(view, 'p', { className: 'br-newtab-private', text: 'Private tab. Pages you visit here are not kept in history or suggested later, and their cookies and site data vanish when the last private tab closes.' });
    view._fill = async () => {};
    view._focus();
    return view;
  }
  const tiles = ui.createBlock(view, 'div', { className: 'br-newtab-tiles', attrs: { role: 'group', 'aria-label': 'Pinned sites' } });
  const recent = ui.createBlock(view, 'section', { className: 'br-newtab-recent' });
  ui.createBlock(recent, 'div', { className: 'br-newtab-label', text: 'Pick up where you left off', attrs: { role: 'heading', 'aria-level': '2' } });
  const recentList = ui.createBlock(recent, 'div', { className: 'br-newtab-list' });
  view._fill = async () => {
    let bms = []; let hist = []; let open = new Set();
    try { [bms, hist] = await Promise.all([deps.listBookmarks(), deps.recentHistory(40)]); open = new Set(deps.openUrls()); } catch { /* database not ready */ }
    tiles.replaceChildren();
    for (const bm of bms.slice(0, MAX_TILES)) {
      const name = hostOf(bm.url).replace(/^www\./, '') || bm.title || bm.url;
      const t = ui.createButton(tiles, { id: null, label: name, icon: 'globe', size: 'sm', kind: 'ghost', title: bm.title || bm.url, command: 'browser.go', args: [bm.url] });
      t.classList.add('br-newtab-tile');
      const markBox = ui.createBlock(t, 'span', { className: 'br-fav br-fav--lg', attrs: { 'aria-hidden': 'true' } });
      const icon = siteIconOf(bm.url);
      if (icon) ui.createBlock(markBox, 'img', { attrs: { src: icon, alt: '' } }); else markBox.textContent = name.charAt(0).toUpperCase();
    }
    tiles.hidden = !bms.length;
    const seen = new Set();
    const picks = [];
    // Pages not open now come first; open ones fill in, so the list is never empty while there is history.
    for (const h of [...hist.filter((x) => !open.has(x.url)), ...hist.filter((x) => open.has(x.url))]) {
      if (!h.url || seen.has(h.url) || /^about:/.test(h.url)) continue;
      seen.add(h.url); picks.push(h);
      if (picks.length === MAX_RECENT) break;
    }
    recentList.replaceChildren();
    for (const h of picks) {
      const b = ui.createButton(recentList, { id: null, label: h.title || h.url, icon: 'clock', size: 'sm', kind: 'ghost', title: h.url, command: 'browser.go', args: [h.url] });
      b.classList.add('br-newtab-row');
      ui.createBlock(b, 'span', { className: 'br-newtab-host', text: hostOf(h.url).replace(/^www\./, '') });
    }
    recent.hidden = !picks.length;
  };
  view._fill();
  view._focus();
  return view;
}

export const NEWTAB_CSS = `
.br-newtab { display: flex; flex-direction: column; align-items: center; padding: 72px 24px 32px; overflow-y: auto; gap: 26px; }
.br-newtab-title { font-family: var(--px-font-display, var(--px-font-ui)); font-size: var(--px-text-2xl); font-weight: 500; color: var(--px-text); letter-spacing: -0.01em; }
.br-newtab-search { width: min(560px, 100%); }
.br-newtab-search input { height: 40px; font-size: var(--px-text-md); padding: 0 14px; border-radius: var(--px-radius-md); }
.br-newtab-tiles { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; max-width: 640px; }
.br-newtab-tiles[hidden], .br-newtab-recent[hidden] { display: none; }
.br-newtab-tile.px-btn { flex-direction: column; height: auto; width: 84px; gap: 8px; padding: 10px 4px; border: 0; background: transparent; color: var(--px-text-secondary); font-weight: 400; }
.br-newtab-tile.px-btn:hover { background: var(--px-surface-hover); color: var(--px-text); }
.br-newtab-tile .svg-icon { display: none !important; }
.br-newtab-tile .px-btn__label { max-width: 76px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--px-text-sm); }
.br-fav.br-fav--lg { order: -1; width: 44px; height: 44px; flex: 0 0 44px; border-radius: 12px; font-size: var(--px-text-md); background: var(--px-surface-hover); color: var(--px-text); }
.br-fav.br-fav--lg img { width: 22px; height: 22px; }
.br-newtab-recent { width: min(560px, 100%); display: flex; flex-direction: column; gap: 4px; }
.br-newtab-label { font-size: var(--px-text-sm); color: var(--px-text-muted); padding: 0 8px 2px; }
.br-newtab-list { display: flex; flex-direction: column; }
.br-newtab-row.px-btn { justify-content: flex-start; border: 0; background: transparent; color: var(--px-text); font-weight: 400; height: 32px; }
.br-newtab-row.px-btn:hover { background: var(--px-surface-hover); }
.br-newtab-row .px-btn__label { flex: 1; min-width: 0; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.br-newtab-host { color: var(--px-text-muted); font-size: var(--px-text-sm); }
.br-newtab-private { width: min(560px, 100%); margin: 0; font-size: var(--px-text-sm); line-height: 1.5; color: var(--px-text-muted); text-align: center; }
`;
