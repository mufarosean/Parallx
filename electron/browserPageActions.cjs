// browserPageActions.cjs: what the Browser's page menus and keys do to a page
// beyond navigating it: Save As (the user is always asked where), Save Page
// As, Copy Image, Inspect and the page's DevTools, a video's loop, controls
// and picture in picture, the tab's history list, and the history of closed
// tabs for Reopen Closed Tab. The bridge spreads `methods` into its view
// methods; each takes the tab id first.

'use strict';

const path = require('path');
const { createDownloadControls } = require('./browserDownloadControls.cjs');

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
  const downloadControls = createDownloadControls({ dialog, getMainWindow, liveView, startIn, picks });
  /** The path the user picked for this download: from Save As, or asked now when the user has every download ask. Every download passes here, so it is also where one becomes known to the list's controls. */
  function askedPath(item) {
    downloadControls.track(item);
    const chain = (() => { try { return item.getURLChain(); } catch { return []; } })();
    const key = [chain[0], item.getURL()].find((u) => u && pendingSaves.has(u));
    if (!key) return downloadControls.askFor(item) || null;
    const picked = pendingSaves.get(key);
    pendingSaves.delete(key);
    return picked;
  }
  /**
   * What a picture at `url` really is, found before the dialog opens: the
   * Content-Type of its response, else its first bytes. Asked through the
   * tab's own session (its cookies, and its cache where the picture is
   * there), and given up after two seconds: null then, and the dialog is
   * the plain one.
   */
  async function imageType(rec, url) {
    const HEAD_BYTES = 1024;
    try {
      if (/^data:/i.test(url)) {
        const m = /^data:([^,]*?)(;base64)?,/i.exec(url.slice(0, 200));
        if (!m) return null;
        const start = m[0].length;
        let head = Buffer.alloc(0);
        if (m[2]) head = Buffer.from(url.slice(start, start + 1400), 'base64');
        else { try { head = Buffer.from(decodeURIComponent(url.slice(start, start + 3000).replace(/%[0-9a-f]?$/i, '')), 'utf8'); } catch { /* the type it names is enough */ } }
        return policy.imageTypeOf(m[1], head.subarray(0, HEAD_BYTES));
      }
      if (/^blob:/i.test(url)) {
        // A blob belongs to its page, so the page's own world reads it.
        const code = `fetch(${JSON.stringify(url)}).then(async (r) => { const b = await r.blob(); return { type: b.type, head: Array.from(new Uint8Array(await b.slice(0, ${HEAD_BYTES}).arrayBuffer())) }; })`;
        const got = await within(rec.wc.executeJavaScriptInIsolatedWorld(BRIDGE_WORLD_ID, [{ code }], false));
        return got ? policy.imageTypeOf(got.type, Buffer.from(got.head || [])) : null;
      }
      const ses = rec.wc.session;
      if (!ses || typeof ses.fetch !== 'function') return null;
      const stop = new AbortController();
      const read = (async () => {
        // Sent as the page's own request for the picture would be: with the page as its
        // referrer, so the session's cookie and shields rules judge it by that page (and a
        // server that refuses strangers answers). With no referrer to give, no cookies go.
        const referer = policy.refererFor(pageUrlOf(rec), url);
        const res = await ses.fetch(url, { signal: stop.signal, ...(referer ? { credentials: 'include', headers: { Referer: referer } } : { credentials: 'omit' }) });
        if (!res.ok) return null;
        const mime = res.headers.get('content-type');
        const named = policy.imageTypeFromMime(mime);
        if (named || !res.body) return named;
        const reader = res.body.getReader();
        const parts = []; let size = 0;
        while (size < HEAD_BYTES) { const { done, value } = await reader.read(); if (done) break; parts.push(Buffer.from(value)); size += value.length; }
        return policy.sniffImageType(Buffer.concat(parts).subarray(0, HEAD_BYTES));
      })();
      try { return await within(read); } finally { stop.abort(); read.catch(() => {}); }
    } catch { return null; }
  }
  const pageUrlOf = (rec) => { try { return rec.wc.getURL(); } catch { return ''; } };
  /** `promise`'s value, or null when it takes longer than a person would wait for a dialog. */
  function within(promise, ms = 2000) {
    let timer;
    return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); })]).finally(() => clearTimeout(timer));
  }
  const methods = {
    ...downloadControls.methods,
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
    // For a picture (`kind` 'image') the name and the dialog's file type follow its real type.
    saveAs: async (tabId, url, kind) => {
      const rec = liveView(tabId);
      const target = String(url || '');
      if (!/^(https?|blob|data):/i.test(target)) return { ok: false };
      const type = kind === 'image' ? await imageType(rec, target) : null;
      const name = type ? policy.imageSaveName(policy.downloadName(target), type) : policy.downloadName(target);
      const picked = await dialog.showSaveDialog(getMainWindow(), { title: 'Save As', defaultPath: startIn(name), ...(type ? { filters: policy.imageSaveFilters(type) } : {}) });
      if (!picks(picked)) return { ok: false, canceled: true };
      pendingSaves.set(target, picked.filePath);
      setTimeout(() => { if (pendingSaves.get(target) === picked.filePath) pendingSaves.delete(target); }, 60000);
      // A picture is asked for as its page asked for it, so a server that refuses strangers sends the picture.
      const referer = kind === 'image' ? policy.refererFor(pageUrlOf(rec), target) : '';
      if (referer) rec.wc.downloadURL(target, { headers: { Referer: referer } }); else rec.wc.downloadURL(target);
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
