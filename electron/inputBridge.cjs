// inputBridge.cjs — real pointer and key input into Parallx's own window.
//
// For a tool that works the app on a person's behalf. A press made this way is
// one the app cannot tell from a hand's: focus moves, menus open, editors get
// their keys, which events made in the page (isTrusted false) do not manage.
//
// It reaches the window that asked and nothing else: not another window, not
// the desktop, not a web page's own view inside the window.
'use strict';

const KEYS = new Set(['Enter', 'Escape', 'Tab', 'Space', 'Backspace', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'Up', 'Down', 'Left', 'Right', 'F2', 'F6', 'F10', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789']);
const MODS = new Set(['control', 'shift', 'alt', 'meta']);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {{ handle(channel: string, fn: Function): void }} ipcMain
 * @param {{ getMainWindow: () => any }} deps
 */
function setupInputBridge(ipcMain, { getMainWindow }) {
  /** The main window's own page, or an error: another frame or window gets nothing. */
  const page = (event) => {
    const win = getMainWindow();
    if (!win || win.isDestroyed() || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error('Input goes only to the window that asks for it.');
    return win.webContents;
  };
  const at = (wc, p) => {
    const x = Math.round(Number(p?.x) * wc.getZoomFactor()), y = Math.round(Number(p?.y) * wc.getZoomFactor());
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) throw new Error('Input needs a place in the window.');
    return { x, y };
  };
  const mods = (list) => (Array.isArray(list) ? list.filter((m) => MODS.has(m)) : []);

  ipcMain.handle('input:press', async (event, p, opts = {}) => {
    const wc = page(event), to = at(wc, p), button = opts.button === 'right' ? 'right' : 'left', modifiers = mods(opts.modifiers);
    wc.focus();
    wc.sendInputEvent({ type: 'mouseMove', ...to, modifiers });
    await wait(30);
    for (let clickCount = 1; clickCount <= (opts.double ? 2 : 1); clickCount++) {
      wc.sendInputEvent({ type: 'mouseDown', ...to, button, clickCount, modifiers });
      await wait(20);
      wc.sendInputEvent({ type: 'mouseUp', ...to, button, clickCount, modifiers });
    }
    return true;
  });
  /** A picture of the window as it is now, no larger than a model needs, for one that can see. */
  ipcMain.handle('input:picture', async (event) => {
    const img = await page(event).capturePage(), { width } = img.getSize();
    return (width > 1600 ? img.resize({ width: 1600, quality: 'good' }) : img).toPNG().toString('base64');
  });
  ipcMain.handle('input:drag', async (event, from, to) => {
    const wc = page(event), a = at(wc, from), b = at(wc, to), held = ['leftButtonDown'];
    wc.focus();
    wc.sendInputEvent({ type: 'mouseMove', ...a });
    wc.sendInputEvent({ type: 'mouseDown', ...a, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 12; i++) { await wait(16); wc.sendInputEvent({ type: 'mouseMove', x: Math.round(a.x + (b.x - a.x) * i / 12), y: Math.round(a.y + (b.y - a.y) * i / 12), modifiers: held }); }
    await wait(60);
    wc.sendInputEvent({ type: 'mouseUp', ...b, button: 'left', clickCount: 1 });
    return true;
  });
  ipcMain.handle('input:key', async (event, key, modifiers) => {
    const wc = page(event);
    if (!KEYS.has(key)) throw new Error(`Not a key a tool may press: ${String(key).slice(0, 20)}`);
    const m = mods(modifiers); wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers: m });
    if (key === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r', modifiers: m });
    if (key === 'Space') wc.sendInputEvent({ type: 'char', keyCode: ' ', modifiers: m });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers: m });
    return true;
  });
  ipcMain.handle('input:text', async (event, text) => { const wc = page(event); wc.focus(); await wc.insertText(String(text ?? '').slice(0, 20_000)); return true; });
  return { dispose() {} };
}

module.exports = { setupInputBridge };
