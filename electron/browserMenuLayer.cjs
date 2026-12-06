// browserMenuLayer.cjs: a surface above the page views, for the pane's menus.
//
// A page view sits above everything the workbench draws, so a menu drawn by
// the workbench opens underneath it. The Browser used to show a still
// picture of the page and move the page away for as long as a menu was
// open: the menu waited for the picture, and the swap could be seen. A
// browser does neither. It draws the menu in a small surface of its own,
// stacked above the page, and the page is left alone.
//
// This is that surface: one transparent WebContentsView per window, stacked
// above the page views, showing electron/menu-layer.html (the workbench's
// own menu component and stylesheet). Idle, it waits out of sight, loaded
// and painting, so a menu is on screen as soon as it is drawn. Open, it
// covers the window: a press anywhere outside the menu lands on it and
// closes the menu, and the keyboard is in it. It is made the first time the
// Browser shows a page and destroyed when the Browser is turned off.

'use strict';

const path = require('path');

function createMenuLayer({ ipcMain, WebContentsView, getMainWindow, send, isActive, focusPage }) {
  let view = null;
  let whenReady = null;
  let markReady = null;
  let token = 0;
  let open = null; // { token, focusBack(), shown(), selected }
  let listening = false;
  let onResize = null;
  let sizeShown = '';
  let resized = null;
  const alive = () => !!view && !view.webContents.isDestroyed();
  const fromLayer = (e) => alive() && e.sender === view.webContents;

  function place(shown) {
    const win = getMainWindow();
    if (!win || win.isDestroyed() || !alive()) return;
    const [width, height] = win.getContentSize();
    view.setBounds({ x: shown ? 0 : -width - 4096, y: 0, width, height });
    if (!shown) return false;
    win.contentView.addChildView(view); // again: above every page view added since
    // Out of sight the document is not laid out at the window's size: the first showing, and the
    // first after the window changed size, resizes it. It is told, so it draws the menu after that
    // (a menu closes when its window is resized).
    const size = `${width}x${height}`;
    const resized = size !== sizeShown;
    sizeShown = size;
    return resized;
  }
  function finish(t) {
    if (!open || open.token !== t) return;
    const was = open; open = null;
    place(false);
    try { was.focusBack(); } catch { /* the page or the window is gone */ }
    // One event, after the keyboard is back: the choice (if any) runs with focus where the menu found it.
    send('browser:menu:event', { type: 'close', token: t, selected: was.selected || null });
  }
  function listen() {
    if (listening) return;
    listening = true;
    ipcMain.on('menu-layer:ready', (e) => { if (fromLayer(e) && markReady) markReady(true); });
    ipcMain.on('menu-layer:select', (e, t, id) => { if (fromLayer(e) && open && open.token === t) open.selected = String(id); });
    ipcMain.on('menu-layer:closed', (e, t) => { if (fromLayer(e)) finish(t); });
    ipcMain.on('menu-layer:shown', (e, t) => { if (fromLayer(e) && open && open.token === t && open.shown) open.shown(); });
  }

  /** Make the layer if it is not there. Resolves true when its document is ready to draw. */
  function ensure() {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return Promise.resolve(false);
    if (alive()) return whenReady;
    listen();
    view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, 'menuLayerPreload.cjs') } });
    view.setBackgroundColor('#00000000');
    whenReady = new Promise((resolve) => { markReady = resolve; setTimeout(() => resolve(false), 8000); });
    const wc = view.webContents;
    wc.on('render-process-gone', () => { const t = open && open.token; destroy(); if (t) send('browser:menu:event', { type: 'close', token: t }); });
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    let url;
    try { url = new URL('/electron/menu-layer.html', win.webContents.getURL()).href; } catch { return Promise.resolve(false); }
    wc.loadURL(url).catch(() => { if (markReady) markReady(false); });
    win.contentView.addChildView(view);
    place(false);
    // A window that changes size closes the menu, as menus do. (Losing the keyboard to another
    // app closes it too: the menu's own document sees that.)
    onResize = () => { if (open && alive()) view.webContents.send('menu-layer:hide'); };
    resized = win;
    win.on('resize', onResize);
    return whenReady;
  }

  /**
   * Show a menu. request: { items, anchor, anchorPosition, autoSelectFirst, label, look };
   * focusBack() puts the keyboard back where it was when the menu closes.
   * Resolves { token } once the menu has been drawn, or null when the layer cannot show it.
   */
  async function show(request, focusBack) {
    if (!(await ensure()) || !alive()) return null;
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return null;
    if (open) finish(open.token);
    const t = ++token;
    try { view.webContents.setZoomFactor(win.webContents.getZoomFactor()); } catch { /* keeps its own */ }
    const drawn = new Promise((resolve) => { open = { token: t, focusBack, shown: resolve }; setTimeout(resolve, 500); });
    const resized = place(true);
    view.webContents.focus();
    view.webContents.send('menu-layer:show', { ...request, token: t, resized });
    await drawn;
    return open && open.token === t ? { token: t } : null;
  }
  function hide(t) { if (open && (t == null || open.token === t) && alive()) view.webContents.send('menu-layer:hide'); }
  function destroy() {
    const win = getMainWindow();
    if (view) {
      try { if (win && !win.isDestroyed()) win.contentView.removeChildView(view); } catch { /* not there */ }
      try { if (!view.webContents.isDestroyed()) view.webContents.close(); } catch { /* gone */ }
    }
    try { if (resized && onResize && !resized.isDestroyed()) resized.removeListener('resize', onResize); } catch { /* gone */ }
    view = null; whenReady = null; markReady = null; open = null; onResize = null; resized = null; sizeShown = '';
  }
  // The pane's calls (browser.view('menu', tabId, method, payload); the bridge has checked the caller
  // is the app window). Nothing is made until the Browser is on and asks.
  const methods = {
    menu: async (tabId, method, payload) => {
      const win = getMainWindow();
      if (!win || win.isDestroyed() || !isActive()) return null;
      const p = payload || {};
      if (method === 'warm') return ensure();
      if (method === 'hide') { hide(p.token); return true; }
      if (method === 'focusApp') { win.webContents.focus(); return true; } // a choice that put the keyboard in the pane's own controls
      if (method !== 'show' || !p.request || !Array.isArray(p.request.items)) return null;
      return show(p.request, () => { if (p.focus === 'page') focusPage(tabId); else win.webContents.focus(); });
    },
  };
  return { methods, ensure, show, hide, destroy, isOpen: () => !!open };
}

module.exports = { createMenuLayer };
