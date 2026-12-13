// browserPageActions.cjs: what the Browser's page menus and keys do to a page
// beyond navigating it: Save As (the user is always asked where), Save Page
// As, Copy Image, Inspect and the page's DevTools, a video's loop, controls
// and picture in picture, the tab's history list, and the history of closed
// tabs for Reopen Closed Tab. The bridge spreads `methods` into its view
// methods; each takes the tab id first.

'use strict';

const path = require('path');

function createPageActions({ dialog, policy, getMainWindow, downloadDir, liveView, BRIDGE_WORLD_ID }) {
  const closedHistories = new Map(); // closed tabId -> { index, entries, scroll }
  /** A closed tab of the user's can be reopened with its history: kept in memory, 25 at most, gone with Clear Browsing Data. */
  function keepClosed(rec) {
    try {
      const h = rec.wc.isDestroyed() ? null : rec.wc.navigationHistory;
      if (rec.kind === 'user' && h && h.length() > 0) {
        closedHistories.set(rec.tabId, { index: h.getActiveIndex(), entries: h.getAllEntries(), scroll: rec.scroll });
        while (closedHistories.size > 25) closedHistories.delete(closedHistories.keys().next().value);
      }
    } catch { /* nothing to keep */ }
  }
  /** The view's pixels as they are on screen, for the pane's still picture: raw RGBA, nothing encoded. */
  async function capture(rec) {
    const img = await rec.wc.capturePage();
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize();
    const px = img.toBitmap(); // BGRA, at the display's scale
    const k = Math.round(Math.sqrt(px.length / 4 / (width * height))) || 1;
    for (let i = 0; i < px.length; i += 4) { const b = px[i]; px[i] = px[i + 2]; px[i + 2] = b; }
    return { width: width * k, height: height * k, rgba: px };
  }
  // The page menu opens when the right button comes up; the picture is started when it goes
  // down, so most of the copying is done by the time the menu asks for it.
  function onInput(rec, input) {
    if (!input || input.type !== 'mouseDown' || input.button !== 'right' || !rec.attached || rec.wc.isDestroyed()) return;
    const early = { at: Date.now(), shot: capture(rec).catch(() => null) };
    rec.earlyShot = early;
    setTimeout(() => { if (rec.earlyShot === early) rec.earlyShot = null; }, 1500);
  }
  async function snapshot(rec) {
    if (!rec.attached && !(rec.parked && rec.added)) return null; // out of sight for something over it, the view is still in the window and painting
    const early = rec.earlyShot; rec.earlyShot = null;
    return (early && Date.now() - early.at < 1000 && await early.shot) || capture(rec);
  }
  const pendingSaves = new Map(); // address -> the path the user picked in a Save As dialog
  // A Save As dialog opens in the folder the last one saved to, as browsers do: the downloads folder
  // the first time, then wherever the user went. Kept in memory, so each run of the app starts over.
  let lastSaveDir = null;
  const startIn = (name) => path.join(lastSaveDir || downloadDir(), name);
  const picks = (picked) => { if (!picked || picked.canceled || !picked.filePath) return false; lastSaveDir = path.dirname(picked.filePath); return true; };
  /** The path the user picked for this download, if it came from Save As. */
  function askedPath(item) {
    const chain = (() => { try { return item.getURLChain(); } catch { return []; } })();
    const key = [chain[0], item.getURL()].find((u) => u && pendingSaves.has(u));
    if (!key) return null;
    const picked = pendingSaves.get(key);
    pendingSaves.delete(key);
    return picked;
  }
  const methods = {
    reloadHard: (tabId) => { liveView(tabId).wc.reloadIgnoringCache(); return true; },
    find: (tabId, text, opts) => liveView(tabId).wc.findInPage(String(text), opts || {}),
    stopFind: (tabId, action) => { liveView(tabId).wc.stopFindInPage(action || 'clearSelection'); return true; },
    zoom: (tabId, factor) => { const wc = liveView(tabId).wc; wc.setZoomFactor(Math.min(5, Math.max(0.25, Number(factor) || 1))); return Math.round(wc.getZoomFactor() * 100) / 100; },
    print: (tabId) => { liveView(tabId).wc.print(); return true; },
    edit: (tabId, cmd) => { const wc = liveView(tabId).wc; if (['undo', 'redo', 'copy', 'cut', 'paste', 'delete', 'selectAll'].includes(cmd)) wc[cmd](); return true; },
    restoreClosed: async (tabId, closedId) => {
      const saved = closedHistories.get(closedId);
      const rec = liveView(tabId);
      const h = rec.wc.navigationHistory;
      if (!saved || rec.kind !== 'user' || !h || typeof h.restore !== 'function') return false;
      closedHistories.delete(closedId);
      rec.scroll = saved.scroll instanceof Map ? saved.scroll : new Map();
      rec.lastIndex = saved.index; rec.lastLength = saved.entries.length;
      await h.restore({ entries: saved.entries, index: saved.index });
      return true;
    },
    forgetClosed: () => { closedHistories.clear(); lastSaveDir = null; return true; },
    // The tab's own history, for the Back button's list: titles and addresses, newest last.
    entries: (tabId) => { const h = liveView(tabId).wc.navigationHistory; return h ? { index: h.getActiveIndex(), entries: h.getAllEntries().map((e) => ({ url: e.url, title: e.title })) } : { index: -1, entries: [] }; },
    goToIndex: (tabId, index) => { const rec = liveView(tabId); const h = rec.wc.navigationHistory; const i = Number(index); if (h && Number.isInteger(i) && i >= 0 && i < h.length() && i !== h.getActiveIndex()) { rec.traversing = true; h.goToIndex(i); } return true; },
    replaceMisspelling: (tabId, word) => { liveView(tabId).wc.replaceMisspelling(String(word)); return true; },
    copyImageAt: (tabId, x, y) => { liveView(tabId).wc.copyImageAt(Math.round(Number(x) || 0), Math.round(Number(y) || 0)); return true; },
    // Save As: the user is always asked where; the download that follows lands there.
    saveAs: async (tabId, url) => {
      const rec = liveView(tabId);
      const target = String(url || '');
      if (!/^(https?|blob|data):/i.test(target)) return { ok: false };
      const picked = await dialog.showSaveDialog(getMainWindow(), { title: 'Save As', defaultPath: startIn(policy.downloadName(target)) });
      if (!picks(picked)) return { ok: false, canceled: true };
      pendingSaves.set(target, picked.filePath);
      setTimeout(() => { if (pendingSaves.get(target) === picked.filePath) pendingSaves.delete(target); }, 60000);
      rec.wc.downloadURL(target);
      return { ok: true };
    },
    savePage: async (tabId) => {
      const wc = liveView(tabId).wc;
      const picked = await dialog.showSaveDialog(getMainWindow(), { title: 'Save Page As', defaultPath: startIn(`${policy.sanitizeFilename(wc.getTitle() || 'page')}.html`), filters: [{ name: 'Web Page, Complete', extensions: ['html', 'htm'] }] });
      if (!picks(picked)) return { ok: false, canceled: true };
      await wc.savePage(picked.filePath, 'HTMLComplete');
      return { ok: true, path: picked.filePath };
    },
    inspect: (tabId, x, y) => { liveView(tabId).wc.inspectElement(Math.round(Number(x) || 0), Math.round(Number(y) || 0)); return true; },
    devtools: (tabId) => { const wc = liveView(tabId).wc; if (wc.isDevToolsOpened()) wc.closeDevTools(); else wc.openDevTools({ mode: 'detach' }); return true; },
    // The video or audio under a point: loop, controls, picture in picture.
    media: (tabId, x, y, action) => {
      const act = ['loop', 'controls', 'pip'].includes(action) ? action : null;
      if (!act) return false;
      const code = `(() => { let el = document.elementFromPoint(${Math.round(Number(x) || 0)}, ${Math.round(Number(y) || 0)}); el = el && el.closest ? el.closest('video, audio') : null; if (!el) return false;
        if ('${act}' === 'loop') el.loop = !el.loop; else if ('${act}' === 'controls') el.controls = !el.controls;
        else if (document.pictureInPictureElement === el) document.exitPictureInPicture().catch(() => {}); else if (el.requestPictureInPicture) el.requestPictureInPicture().catch(() => {});
        return true; })()`;
      return liveView(tabId).wc.executeJavaScriptInIsolatedWorld(BRIDGE_WORLD_ID, [{ code }], true);
    },
  };
  return { methods, keepClosed, askedPath, snapshot, onInput };
}

module.exports = { createPageActions };
