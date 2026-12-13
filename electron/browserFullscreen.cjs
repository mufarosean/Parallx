// browserFullscreen.cjs: where a page's full screen goes.
//
// A page that asks for full screen (a video's button, YouTube's F key) does
// not go anywhere until the owner has chosen. Every frame of a page gets a
// small hook (in the page's own world, where requestFullscreen lives) that
// holds the request and says so; the pane opens its menu where the click
// was, and only the choice runs the real request, in that same frame:
//   pane     the page's full-screen element fills its tab's pane only;
//   window   it covers the whole Parallx window;
//   screen   the Parallx window is made full screen and the page fills it;
//   separate the page's view moves into a window of its own, sized and
//            centred over Parallx, to move or put on another monitor;
//   pip      the request is dropped and the video floats on top instead;
//   cancel   the request is refused; nothing moves.
// Esc in the page, or closing the separate window, brings it back. A short
// "Press Esc" hint shows over the page, as browsers show theirs.
//
// A request the hook missed (a frame that ran before it) still never takes
// the monitor by itself: the views are made with
// disableHtmlFullscreenWindowResize. The page then sits full screen inside
// its pane and the same menu asks.

'use strict';

const MODES = new Set(['pane', 'window', 'screen', 'separate', 'pip', 'cancel']);
const MARK = '⁣parallx-fullscreen-request';
const RECENT_CLICK_MS = 3000;
const RECENT_INPUT_MS = 5000; // a request counts only this soon after the owner's own click or key in that tab

// The hook, run in each frame's page world (installed with no user gesture). It holds a request only
// when the page could have made it anyway (the frame has user activation) and only when it can report
// it (the page's console.debug is still the browser's own); otherwise the request runs as it would have,
// and a request that then enters full screen is asked about from inside the pane. A page may call the
// hook or fake its report: the main process acts only after the owner's own click or key in that tab.
const HOOK = `(() => {
  const K = '__parallxFullscreen';
  if (window[K]) return;
  const P = Element.prototype;
  const orig = { std: P.requestFullscreen, wk: P.webkitRequestFullscreen, wk2: P.webkitRequestFullScreen };
  const say = console.debug;
  const native = (f) => typeof f === 'function' && /\\[native code\\]/.test(Function.prototype.toString.call(f));
  const canHold = () => native(say) && console.debug === say && !!(navigator.userActivation && navigator.userActivation.isActive);
  let pending = null;
  const hold = (el, kind, opts) => new Promise((resolve, reject) => {
    if (pending) pending.reject(new TypeError('Full screen request replaced'));
    pending = { el, kind, opts, resolve, reject };
    const r = el.getBoundingClientRect();
    say.call(console, ${JSON.stringify(MARK)} + JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height }));
  });
  if (orig.std) P.requestFullscreen = function (opts) { return canHold() ? hold(this, 'std', opts) : orig.std.call(this, opts); };
  if (orig.wk) P.webkitRequestFullscreen = function () { if (canHold()) hold(this, 'wk').catch(() => {}); else orig.wk.call(this); };
  if (orig.wk2) P.webkitRequestFullScreen = function () { if (canHold()) hold(this, 'wk2').catch(() => {}); else orig.wk2.call(this); };
  const take = () => { const p = pending; pending = null; return p; };
  Object.defineProperty(window, K, { value: Object.freeze({
    holding() { return !!pending; },
    // Resolves whether the page really went full screen (an iframe without allow="fullscreen" does not).
    go() { const p = take(); if (!p) return false; const f = orig[p.kind] || orig.std; return Promise.resolve(f.call(p.el, p.opts)).then(() => { p.resolve(); return true; }, (e) => { p.reject(e); return false; }); },
    pip() {
      const p = take(); if (!p) return false;
      p.reject(new TypeError('Picture in picture was chosen'));
      const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
      const big = (root) => [...root.querySelectorAll('video')].sort((a, b) => area(b) - area(a))[0];
      const v = p.el.tagName === 'VIDEO' ? p.el : (big(p.el) || big(document));
      if (!v || !document.pictureInPictureEnabled) return false;
      v.requestPictureInPicture().catch(() => {});
      return true;
    },
    cancel() { const p = take(); if (p) p.reject(new TypeError('Full screen request denied')); return !!p; },
  }) });
})()`;

const EXIT_SCRIPT = 'document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : null';

// Over the page, in the top layer (a popover opened after the full-screen element sits above it).
const HINT_SCRIPT = `(() => {
  const d = document.createElement('div');
  d.popover = 'manual';
  d.textContent = 'Press Esc to leave full screen';
  d.style.cssText = 'position:fixed;inset:24px auto auto 50%;transform:translateX(-50%);margin:0;padding:10px 18px;border:0;border-radius:8px;background:rgba(24,24,27,.9);color:#fff;font:500 14px/1.4 system-ui,sans-serif;pointer-events:none;transition:opacity .3s';
  (document.fullscreenElement || document.documentElement).ownerDocument.documentElement.appendChild(d);
  try { d.showPopover(); } catch { /* an old engine: no hint */ }
  setTimeout(() => { d.style.opacity = '0'; }, 2500);
  setTimeout(() => d.remove(), 2900);
})()`;

function createFullscreen({ BrowserWindow, getMainWindow, applyBounds, emitView, worldId }) {
  const exitPage = (rec) => rec.wc.executeJavaScriptInIsolatedWorld(worldId, [{ code: EXIT_SCRIPT }], true).catch(() => { /* page gone */ });
  // gesture: only the one frame running the owner's choice is given user activation, never the rest.
  const inFrame = (frame, code, gesture = false) => { try { return frame && !frame.detached ? frame.executeJavaScript(code, gesture).catch(() => false) : Promise.resolve(false); } catch { return Promise.resolve(false); } };
  // The frame holding the request is found first (asked with no gesture; the console event does not
  // always name a subframe), then only it runs the choice.
  const inHolder = async (rec, code, gesture) => {
    let frames = []; try { frames = rec.wc.mainFrame.framesInSubtree; } catch { return false; }
    const held = await Promise.all(frames.map((f) => inFrame(f, 'window.__parallxFullscreen ? window.__parallxFullscreen.holding() : false')));
    const holder = frames[held.findIndex(Boolean)];
    return holder ? !!(await inFrame(holder, code, gesture)) : false;
  };
  const hint = (rec) => { rec.wc.executeJavaScriptInIsolatedWorld(worldId, [{ code: HINT_SCRIPT }], false).catch(() => { /* page gone */ }); };

  /** Hook a page's frames and keep where it was last clicked. The assistant's pages are left as they are. */
  function attach(rec) {
    if (rec.kind === 'agent') return;
    const wc = rec.wc;
    const hookAll = () => { try { for (const f of wc.mainFrame.framesInSubtree) inFrame(f, HOOK); } catch { /* navigating */ } };
    wc.on('dom-ready', hookAll);
    wc.on('did-frame-finish-load', hookAll);
    wc.on('before-mouse-event', (_e, m) => { if (m.type === 'mouseDown') { rec.fsClick = { x: m.x, y: m.y, t: Date.now() }; rec.fsInput = Date.now(); } });
    wc.on('before-input-event', (_e, i) => { if (i.type === 'keyDown') rec.fsInput = Date.now(); }); // YouTube's F key
    wc.on('did-navigate', () => { rec.fsAsk = null; rec.fsPending = null; });
    wc.on('console-message', (details) => {
      const msg = details && details.message;
      if (typeof msg !== 'string' || !msg.startsWith(MARK)) return;
      let r = null; try { r = JSON.parse(msg.slice(MARK.length)); } catch { r = null; }
      request(rec, details.frame, r);
    });
  }

  /** Where the menu opens, in the view's own coordinates: the click, else the element's top in the top frame. */
  function pointFor(rec, frame, r) {
    const c = rec.fsClick;
    if (c && Date.now() - c.t < RECENT_CLICK_MS) return { x: c.x, y: c.y };
    let top = false; try { top = frame === rec.wc.mainFrame; } catch { top = false; }
    if (top && r && r.w > 0) { const z = rec.wc.getZoomFactor(); return { x: (r.x + r.w / 2) * z, y: (r.y + Math.min(r.h / 2, 120)) * z }; }
    return null;
  }

  /** A frame's hook is holding a request: the pane asks (or goes straight to the setting's place). */
  function request(rec, frame, r) {
    if (rec.kind === 'agent' || rec.wc.isDestroyed()) return;
    // Only a request the owner made: a tab he is looking at, just after his own click or key in it.
    if (!rec.visible || !rec.fsInput || Date.now() - rec.fsInput > RECENT_INPUT_MS) { void inHolder(rec, 'window.__parallxFullscreen ? window.__parallxFullscreen.cancel() : false', false); return; }
    if (rec.fullscreen) { void inHolder(rec, 'window.__parallxFullscreen ? window.__parallxFullscreen.go() : false', true); return; } // already out: another element takes over
    if (rec.fsAsk) return; // the menu is open: the choice answers the newest request
    rec.fsAsk = true;
    emitView(rec, 'fullscreen', { on: false, ask: true, point: pointFor(rec, frame, r) });
  }

  /** The page entered full screen: where the owner chose, or (a request the hook missed) its pane, and ask. */
  function enter(rec) {
    rec.fullscreen = true; rec.fsMode = 'pane';
    const chosen = rec.fsPending; rec.fsPending = null;
    if (chosen) { place(rec, chosen); emitView(rec, 'fullscreen', { on: true, mode: rec.fsMode }); return; }
    applyBounds(rec);
    emitView(rec, 'fullscreen', { on: true, mode: 'pane', ask: true, point: pointFor(rec, null, null) });
  }

  /** The page left full screen (Esc, its own button, or a choice): everything goes back. */
  function leave(rec) {
    const was = rec.fsMode;
    rec.fullscreen = false; rec.fsMode = null; rec.fsPending = null; rec.fsFocusLent = false;
    if (rec.fsUnhook) { try { rec.fsUnhook(); } catch { /* gone */ } rec.fsUnhook = null; }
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
    // A 16:9 window, a little over half as wide as Parallx, centred over it.
    const mb = win.getBounds();
    const width = Math.max(640, Math.round(mb.width * 0.56));
    const height = Math.round(width * 9 / 16);
    const popup = new BrowserWindow({
      x: Math.round(mb.x + (mb.width - width) / 2), y: Math.round(mb.y + (mb.height - height) / 2), width, height, useContentSize: true,
      title: rec.wc.getTitle() || 'Parallx', autoHideMenuBar: true, backgroundColor: '#000000', show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    try { popup.setMenuBarVisibility(false); } catch { /* not on this platform */ }
    if (rec.added) { try { win.contentView.removeChildView(rec.view); } catch { /* not there */ } rec.added = false; }
    popup.contentView.addChildView(rec.view);
    const fit = () => { if (popup.isDestroyed() || rec.wc.isDestroyed()) return; const [w, h] = popup.getContentSize(); rec.view.setBounds({ x: 0, y: 0, width: w, height: h }); };
    fit();
    popup.on('resize', fit);
    const retitle = (_e, title) => { if (!popup.isDestroyed()) popup.setTitle(title || 'Parallx'); };
    rec.wc.on('page-title-updated', retitle);
    // Parallx closing takes the window with it, at once (no wait for the page).
    const withMain = () => { if (!popup.isDestroyed()) popup.destroy(); };
    win.once('close', withMain);
    rec.fsUnhook = () => { rec.wc.removeListener('page-title-updated', retitle); if (!win.isDestroyed()) win.removeListener('close', withMain); };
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

  /** Put a page that is in full screen where the owner chose. */
  function place(rec, mode) {
    const win = getMainWindow();
    if (mode === 'separate') { rec.fsMode = 'separate'; openSeparate(rec); hint(rec); return; }
    rec.fsMode = mode;
    if (mode === 'screen' && win && !win.isDestroyed() && !win.isFullScreen()) { rec.fsMadeScreen = true; win.setFullScreen(true); }
    applyBounds(rec);
    rec.wc.focus();
    hint(rec);
  }

  /** The owner's choice (from the pane's menu or the setting). */
  async function choose(rec, mode) {
    if (!MODES.has(mode) || rec.kind === 'agent') return false;
    // A request still held by its frame's hook: the choice runs it, or refuses it.
    if (rec.fsAsk) {
      rec.fsAsk = null;
      if (mode === 'cancel') return inHolder(rec, 'window.__parallxFullscreen ? window.__parallxFullscreen.cancel() : false', false);
      if (mode === 'pip') return inHolder(rec, 'window.__parallxFullscreen ? window.__parallxFullscreen.pip() : false', true);
      rec.fsPending = mode;
      const ran = await inHolder(rec, 'window.__parallxFullscreen ? window.__parallxFullscreen.go() : false', true);
      rec.fsPending = null; // used by enter(), which comes before the request settles; never kept for a later one
      return ran;
    }
    // A page already in full screen (its request ran before the hook): move it.
    if (!rec.fullscreen) return false;
    if (mode === 'cancel') { await exitPage(rec); return true; }
    if (mode === 'pip') {
      await exitPage(rec);
      try { return !!(await rec.wc.executeJavaScriptInIsolatedWorld(worldId, [{ code: "(() => { const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; if (!v) return false; v.requestPictureInPicture().catch(() => {}); return true; })()" }], true)); } catch { return false; }
    }
    place(rec, mode);
    emitView(rec, 'fullscreen', { on: true, mode: rec.fsMode });
    return true;
  }

  /**
   * The pane moved a full-screen page out of sight, or brought it back (something of the workbench
   * is over it: the palette, a dialog, a toast). The keyboard stays with the page unless the
   * workbench asks for it (rec.keys: its focus moved once the page was away, as the palette's does
   * and a toast's does not). It goes back to the page afterwards, unless he has moved to another
   * control of the workbench meanwhile (rec.keys still set). A page in a window of its own keeps it.
   */
  function parkedChanged(rec) {
    const win = getMainWindow();
    if (!win || win.isDestroyed() || rec.wc.isDestroyed() || rec.fsMode === 'separate') return;
    if (rec.fullscreen && rec.parked && rec.keys && !rec.fsFocusLent && rec.wc.isFocused()) { rec.fsFocusLent = true; win.webContents.focus(); }
    else if (rec.fsFocusLent && !rec.parked) { rec.fsFocusLent = false; if (rec.fullscreen && rec.visible && !rec.keys && win.webContents.isFocused()) rec.wc.focus(); }
  }

  return { attach, enter, leave, boundsFor, choose, parkedChanged };
}

module.exports = { createFullscreen };
