// browserScroll.cjs: the scroll position of each page in a tab's history.
//
// Electron keeps no page alive behind Back, so Back loads the page again,
// and Chromium's own restore runs once, before a page that builds itself by
// script has any height to scroll. So the bridge keeps the position of each
// history entry (read after the user's input settles, and as a navigation
// starts) and, on a traversal or reload, puts it back as soon as the page is
// tall enough, unless the user scrolls first or the page asked to do its own
// (history.scrollRestoration = 'manual').
//
// A view's record carries: scroll (Map index -> { url, x, y }), lastIndex,
// lastLength, traversing (set by the bridge's back, forward and goToIndex),
// scrollTimer.

'use strict';

function createScrollKeeper(BRIDGE_WORLD_ID) {
  const SCROLL_READ = '[Math.round(scrollX), Math.round(scrollY)]';
  const scrollRestoreCode = (x, y) => `((x, y) => {
    if (history.scrollRestoration === 'manual') return;
    let over = false; let reachedAt = 0; const t0 = Date.now();
    const stop = () => { over = true; };
    for (const t of ['wheel', 'touchstart', 'keydown', 'mousedown']) addEventListener(t, stop, { capture: true, once: true, passive: true });
    const tick = () => {
      if (over) return;
      const el = document.scrollingElement || document.documentElement;
      if (el) {
        const there = Math.abs(scrollY - y) <= 2 && Math.abs(scrollX - x) <= 2;
        if (there) { if (!reachedAt) reachedAt = Date.now(); else if (Date.now() - reachedAt > 1000) return; }
        else if (el.scrollHeight - innerHeight >= y - 2 && el.scrollWidth - innerWidth >= x - 2) { reachedAt = 0; scrollTo(x, y); }
      }
      if (Date.now() - t0 < 10000) setTimeout(tick, 100);
    };
    tick();
  })(${Number(x) || 0}, ${Number(y) || 0})`;
  function noteScroll(rec) {
    const wc = rec.wc;
    if (wc.isDestroyed() || !wc.navigationHistory) return;
    const index = wc.navigationHistory.getActiveIndex();
    const url = wc.getURL();
    wc.executeJavaScriptInIsolatedWorld(BRIDGE_WORLD_ID, [{ code: SCROLL_READ }], false)
      .then((pos) => { if (Array.isArray(pos) && !wc.isDestroyed() && wc.getURL() === url) rec.scroll.set(index, { url, x: Number(pos[0]) || 0, y: Number(pos[1]) || 0 }); })
      .catch(() => { /* page gone */ });
  }
  function onCommitted(rec, url) {
    const h = rec.wc.navigationHistory;
    if (!h) return;
    const index = h.getActiveIndex();
    const kept = rec.scroll.get(index);
    const sameEntry = !!kept && kept.url === url;
    // A traversal is a step back, or a Forward the bridge itself made. A link
    // followed again to the address Forward would have gone to is a new page.
    const traversal = index !== rec.lastIndex && (index < rec.lastIndex || rec.traversing);
    const reload = index === rec.lastIndex;
    if (!traversal && !reload) { for (const i of [...rec.scroll.keys()]) if (i >= index) rec.scroll.delete(i); }
    else if (sameEntry && (kept.x > 0 || kept.y > 0)) {
      rec.wc.executeJavaScriptInIsolatedWorld(BRIDGE_WORLD_ID, [{ code: scrollRestoreCode(kept.x, kept.y) }], false).catch(() => { /* page gone */ });
    }
    rec.traversing = false; rec.lastIndex = index; rec.lastLength = h.length();
  }
  /** A step inside one document (a hash, pushState, or a Back that stayed in it). */
  function onSameDocument(rec) {
    const h = rec.wc.navigationHistory;
    rec.traversing = false;
    if (h) { rec.lastIndex = h.getActiveIndex(); rec.lastLength = h.length(); }
  }
  /** The fields a view record needs. */
  const fields = () => ({ scroll: new Map(), lastIndex: -1, lastLength: 0, traversing: false, scrollTimer: null });
  /** Where the user left the page: read once their input has settled. */
  function onInput(rec, input) {
    if (!input || !/^(mouseWheel|keyUp|mouseUp|gestureScrollEnd|touchEnd)$/.test(input.type)) return;
    clearTimeout(rec.scrollTimer);
    rec.scrollTimer = setTimeout(() => noteScroll(rec), 250);
  }
  return { fields, noteScroll, onCommitted, onSameDocument, onInput };
}

module.exports = { createScrollKeeper };
