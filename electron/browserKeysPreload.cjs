// browserKeysPreload.cjs: tells the bridge whether a page used a key itself.
//
// Runs in the top frame of pages in the user's and private browser sessions,
// in the preload's own world. For the chords a web app may use as its own (Save,
// Print, Underline, Find Next...), the bridge lets the page have the key
// first; this reports, once the page's handlers have run, whether one of
// them took it (preventDefault). The bridge runs the browser's command only
// when none did. See PAGE_FIRST_KEYS in browserKeys.cjs: the two lists match.

'use strict';

const { ipcRenderer } = require('electron');

const PAGE_FIRST = new Set(['Ctrl+S', 'Ctrl+P', 'Ctrl+U', 'Ctrl+G', 'Ctrl+Shift+G', 'F3', 'Shift+F3', 'Ctrl+Shift+B']);

window.addEventListener('keydown', (e) => {
  if (!e.isTrusted || e.repeat) return;
  let k = String(e.key || '');
  if (k.length === 1) k = k.toUpperCase();
  const chord = [e.ctrlKey ? 'Ctrl' : '', e.shiftKey ? 'Shift' : '', e.altKey ? 'Alt' : '', k].filter(Boolean).join('+');
  if (!PAGE_FIRST.has(chord)) return;
  // After every handler of the page has had the event.
  setTimeout(() => { try { ipcRenderer.send('browser:page-key', chord, e.defaultPrevented); } catch { /* frame gone */ } }, 0);
}, true);
