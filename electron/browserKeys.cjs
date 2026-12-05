// browserKeys.cjs: the keys a web page hands to the app.
//
// A page view has the keyboard while the user is in it, and nothing the
// workbench binds reaches the workbench from there. The bridge takes the
// chords below before the page sees them and sends them to the pane, which
// runs its command for each (SHORTCUT_COMMANDS in ext/browser/main.js).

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
]);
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

module.exports = { FORWARDED_KEYS, chordOf };
