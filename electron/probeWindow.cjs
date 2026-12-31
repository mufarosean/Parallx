// probeWindow.cjs — whether this run of the app may show a window.
//
// A test run never shows one: the owner works at this machine, and a probe's
// window over his work is never wanted, and a shown one needs his yes first.
// The window still
// paints, so screenshots work. PARALLX_SHOW_WINDOW=1 shows it, and is set only
// with his word. PARALLX_HIDDEN_PROBE=1 hides outside test mode too.
'use strict';

/** True when no window of this run may be shown. */
function hiddenRun(env) {
  return env.PARALLX_HIDDEN_PROBE === '1' || (env.PARALLX_TEST_MODE === '1' && env.PARALLX_SHOW_WINDOW !== '1');
}

/**
 * Keep every window of a hidden run off the screen, whatever asks for it. Not
 * showing the main window is not enough: on Windows, making a hidden window
 * full screen (a page can ask for that) or maximising it shows it.
 * PARALLX_PROBE_FULLSCREEN=1, set only with his word, lets full screen through.
 */
function keepHidden(app, env) {
  if (!hiddenRun(env)) return;
  // Developer tools open in a window of their own that is no BrowserWindow: they are given a hidden one.
  app.on('web-contents-created', (_event, wc) => {
    const open = wc.openDevTools.bind(wc);
    let home = null;
    const close = () => { const h = home; home = null; if (h && !h.isDestroyed()) h.destroy(); };
    wc.isDevToolsOpened = () => !!home; // Electron says no for tools kept in a window it was given
    wc.openDevTools = () => {
      if (home) return;
      home = new (require('electron').BrowserWindow)({ show: false });
      wc.setDevToolsWebContents(home.webContents);
      open({ mode: 'detach', activate: false });
    };
    wc.closeDevTools = close;
    wc.toggleDevTools = () => { if (home) close(); else wc.openDevTools(); };
    wc.once('destroyed', close);
  });
  const fullScreen = env.PARALLX_PROBE_FULLSCREEN === '1';
  app.on('browser-window-created', (_event, win) => {
    const refused = ['show', 'showInactive', 'maximize', 'restore', 'moveTop', ...(fullScreen ? [] : ['setFullScreen', 'setSimpleFullScreen', 'setKiosk'])];
    for (const name of refused) win[name] = () => {};
    if (fullScreen) return;
    win.setFullScreenable(false); // a page asking for full screen gets its own pane, not the screen
    win.on('show', () => win.hide()); // should anything still get through
  });
}

module.exports = { hiddenRun, keepHidden };
