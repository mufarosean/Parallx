// browserKeys.cjs: the keys a web page hands to the app.
//
// A page view has the keyboard while the user is in it, and nothing the
// workbench binds reaches the workbench from there. The bridge sends the
// chords below to the pane, which runs its command for each
// (SHORTCUT_COMMANDS in ext/browser/main.js).
//
// Most are taken before the page sees them: the tab and window keys, the
// address bar, zoom, reload, DevTools. The ones a web app may use as its own
// (PAGE_FIRST_KEYS: Ctrl+S in an editor, Ctrl+U in a mail draft, Ctrl+P in a
// document) go to the page first, as in Chrome and Firefox, and reach the
// pane only when no handler of the page took them. browserKeysPreload.cjs
// reports that from inside the top frame; a page that reports nothing in time
// (a PDF, an error page) counts as not having taken the key. A key typed in
// an embedded frame stays with the page.

'use strict';

// The chords the pane acts on while a page has the keyboard (its
// SHORTCUT_COMMANDS). A chord left out falls to the application menu:
// Ctrl+W there is the Window menu's Close, which closed the whole app.
const FORWARDED_KEYS = new Set([
  'Ctrl+L', 'Alt+D', 'F6', 'Ctrl+F', 'F3', 'Shift+F3', 'Ctrl+G', 'Ctrl+Shift+G', 'Ctrl+T', 'Ctrl+W', 'Ctrl+F4', 'Ctrl+Shift+T',
  'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Ctrl+PageDown', 'Ctrl+PageUp', 'Ctrl+R', 'F5', 'Ctrl+F5', 'Ctrl+Shift+R',
  'Ctrl+D', 'Ctrl+H', 'Ctrl+Shift+B', 'Ctrl+Shift+Delete', 'Ctrl+Shift+N', 'Ctrl+Shift+O',
  'Alt+ArrowLeft', 'Alt+ArrowRight', 'Ctrl+=', 'Ctrl+Shift+=', 'Ctrl+-', 'Ctrl+0',
  'Ctrl+P', 'Ctrl+S', 'Ctrl+U', 'F12', 'Ctrl+Shift+I',
  // A tab by its place in the row: the first eight, and Ctrl+9 for the last.
  'Ctrl+J', 'Ctrl+1', 'Ctrl+2', 'Ctrl+3', 'Ctrl+4', 'Ctrl+5', 'Ctrl+6', 'Ctrl+7', 'Ctrl+8', 'Ctrl+9',
]);
// None of these is an accelerator of the application menu, so leaving one to the page is safe.
const PAGE_FIRST_KEYS = new Set(['Ctrl+S', 'Ctrl+P', 'Ctrl+U', 'Ctrl+G', 'Ctrl+Shift+G', 'F3', 'Shift+F3', 'Ctrl+Shift+B']);
const PAGE_KEYS_PRELOAD = require('path').join(__dirname, 'browserKeysPreload.cjs');
const PAGE_ANSWER_MS = 400;
const chordOf = (input) => {
  const mods = [];
  if (input.control) mods.push('Ctrl');
  if (input.shift) mods.push('Shift');
  if (input.alt) mods.push('Alt');
  let k = String(input.key || '');
  if (k.length === 1) k = k.toUpperCase();
  if (k === '+') k = '=';
  return [...mods, k].join('+');
};

/**
 * The key handling of the page views. recOf(webContents) gives a view's
 * record. The assistant's key presses (automation) go to the page and never
 * to the app's shortcuts.
 */
function createPageKeys({ ipcMain, emitView, recOf }) {
  const settle = (rec, chord, run) => {
    if (!rec.pageKey || rec.pageKey.chord !== chord) return;
    clearTimeout(rec.pageKey.timer);
    rec.pageKey = null;
    if (run && !rec.wc.isDestroyed()) emitView(rec, 'shortcut', { chord });
  };
  // Only the answer to a key the bridge itself just saw counts: a page cannot start a command.
  ipcMain.on('browser:page-key', (e, chord, taken) => { const rec = recOf(e.sender); if (rec && typeof chord === 'string') settle(rec, chord, !taken); });
  return {
    /** The reporting preload, for a session whose pages the user types in. */
    register(ses) { try { ses.registerPreloadScript({ type: 'frame', filePath: PAGE_KEYS_PRELOAD }); } catch (err) { console.warn('[browser] key preload:', err && err.message); } },
    /** before-input-event of a view. Returns 'escape' for an Esc the bridge may use to stop a load. */
    onInput(e, rec, input, automation) {
      if (input.type !== 'keyDown') return;
      const chord = chordOf(input);
      if (!FORWARDED_KEYS.has(chord) || automation) return;
      if (!PAGE_FIRST_KEYS.has(chord)) { e.preventDefault(); emitView(rec, 'shortcut', { chord }); return; }
      if (input.isAutoRepeat) return;
      // The preload runs in the top frame only. A key typed in an embedded frame
      // (the editing surface of several web apps) is the page's: it cannot say
      // whether it used the key, and a Save dialog over an editor that just
      // saved is the worse mistake. The page menu still has every command.
      let inner = false; try { const f = rec.wc.focusedFrame; inner = !!f && f !== rec.wc.mainFrame; } catch { /* no frame */ }
      if (inner) return;
      if (rec.pageKey) clearTimeout(rec.pageKey.timer);
      rec.pageKey = { chord, timer: setTimeout(() => settle(rec, chord, true), PAGE_ANSWER_MS) };
    },
  };
}

module.exports = { FORWARDED_KEYS, PAGE_FIRST_KEYS, chordOf, createPageKeys };
