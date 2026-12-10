// browserFullscreen.cjs: where a page's full screen goes.
//
// A page that asks for full screen (a video's button) does not take the
// monitor at once. Its view stays in its pane and the pane asks the owner
// where it should go, or goes straight to the place set in Settings:
//   pane     the page's full-screen element fills its tab's pane only;
//   window   it covers the whole Parallx window;
//   screen   the Parallx window is made full screen and the page fills it;
//   separate the page's view moves into a window of its own, which can be
//            sized or put on another monitor;
//   pip      the page leaves full screen and its video floats on top;
//   cancel   the page leaves full screen and stays where it was.
// Esc in the page, or closing the separate window, brings it back.
//
// The views are made with disableHtmlFullscreenWindowResize, so a page's
// request never resizes or full-screens the window by itself: only the
// owner's choice of Full Screen does.

'use strict';

const MODES = new Set(['pane', 'window', 'screen', 'separate', 'pip', 'cancel']);

// Run in the page's isolated world (its scripts cannot patch it). The video
// is the full-screen element, or the largest video inside it, or on the page.
const PIP_SCRIPT = `(async () => {
  const fs = document.fullscreenElement;
  const all = [...document.querySelectorAll('video')];
  const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
  const v = fs && fs.tagName === 'VIDEO' ? fs : ((fs && [...fs.querySelectorAll('video')].sort((a, b) => area(b) - area(a))[0]) || all.sort((a, b) => area(b) - area(a))[0]);
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  if (!v || !document.pictureInPictureEnabled) return false;
  await v.requestPictureInPicture();
  return true;
})()`;
const EXIT_SCRIPT = 'document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : null';

function createFullscreen({ BrowserWindow, getMainWindow, applyBounds, emitView, worldId }) {
  const exitPage = (rec) => rec.wc.executeJavaScriptInIsolatedWorld(worldId, [{ code: EXIT_SCRIPT }], true).catch(() => { /* page gone */ });

  /** The page asked for full screen: it stays in its pane until a place is chosen. */
  function enter(rec) {
    rec.fullscreen = true; rec.fsMode = 'pane';
    applyBounds(rec);
    emitView(rec, 'fullscreen', { on: true, ask: true });
  }

  /** The page left full screen (Esc, its own button, or a choice): everything goes back. */
  function leave(rec) {
    const was = rec.fsMode;
    rec.fullscreen = false; rec.fsMode = null;
    if (rec.fsWindow) {
      const popup = rec.fsWindow; rec.fsWindow = null;
      try { if (!popup.isDestroyed()) { popup.contentView.removeChildView(rec.view); popup.destroy(); } } catch { /* gone */ }
      rec.added = false; // the view is in no window now: applyBounds puts it back in the main one
    }
    const win = getMainWindow();
    if (was === 'screen' && rec.fsMadeScreen && win && !win.isDestroyed()) { try { win.setFullScreen(false); } catch { /* closing */ } }
    rec.fsMadeScreen = false;
    applyBounds(rec);
    emitView(rec, 'fullscreen', { on: false });
  }

  /** The view's rectangle while in full screen, or null when it is not the window's to place. */
  function boundsFor(rec, win) {
    if (!rec.fullscreen || rec.fsMode === 'pane') return undefined; // the pane's own rectangle
    if (rec.fsMode === 'separate') return null; // in its own window
    const [w, h] = win.getContentSize();
    return { x: 0, y: 0, width: w, height: h };
  }

  function openSeparate(rec) {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return false;
    const b = rec.bounds || { width: 960, height: 540 };
    const popup = new BrowserWindow({
      width: Math.max(480, b.width), height: Math.max(270, b.height),
      title: rec.wc.getTitle() || 'Parallx', autoHideMenuBar: true, backgroundColor: '#000000', show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    try { popup.setMenuBarVisibility(false); } catch { /* not on this platform */ }
    if (rec.added) { try { win.contentView.removeChildView(rec.view); } catch { /* not there */ } rec.added = false; }
    popup.contentView.addChildView(rec.view);
    const fit = () => { if (popup.isDestroyed() || rec.wc.isDestroyed()) return; const [w, h] = popup.getContentSize(); rec.view.setBounds({ x: 0, y: 0, width: w, height: h }); };
    fit();
    popup.on('resize', fit);
    // Closing the window is leaving full screen, the same road as Esc: the window stays while the
    // page is told, and the page's own leaving brings it back to its pane and closes the window.
    // A page that does not answer is brought back anyway.
    popup.on('close', (e) => {
      if (rec.fsWindow !== popup || rec.wc.isDestroyed()) return;
      e.preventDefault();
      exitPage(rec);
      setTimeout(() => { if (rec.fsWindow === popup) leave(rec); }, 1500);
    });
    rec.fsWindow = popup;
    rec.attached = true;
    // Under test the app is never put on the screen; the window exists, hidden (electron/main.cjs's rule).
    if (process.env.PARALLX_TEST_MODE !== '1' || process.env.PARALLX_SHOW_WINDOW === '1') popup.show();
    rec.wc.focus();
    return true;
  }

  /** The owner's choice (from the pane's menu or the setting). */
  async function choose(rec, mode) {
    if (!MODES.has(mode) || !rec.fullscreen || rec.kind === 'agent') return false;
    const win = getMainWindow();
    if (mode === 'cancel') { await exitPage(rec); return true; }
    if (mode === 'pip') { try { return !!(await rec.wc.executeJavaScriptInIsolatedWorld(worldId, [{ code: PIP_SCRIPT }], true)); } catch { await exitPage(rec); return false; } }
    if (mode === 'separate') { rec.fsMode = 'separate'; return openSeparate(rec); }
    rec.fsMode = mode;
    if (mode === 'screen' && win && !win.isDestroyed() && !win.isFullScreen()) { rec.fsMadeScreen = true; win.setFullScreen(true); }
    applyBounds(rec);
    rec.wc.focus();
    return true;
  }

  return { enter, leave, boundsFor, choose };
}

module.exports = { createFullscreen };
