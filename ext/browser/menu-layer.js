// menu-layer.js: the pane's menus, drawn above the web page.
//
// A page is a native view over the pane, so a menu the workbench draws opens
// underneath it. The bridge keeps a surface above the page views
// (electron/browserMenuLayer.cjs) that shows the workbench's own menu; this
// sends a menu there and runs the handler of the row that was chosen. The
// page is not captured, hidden or moved, and stays live under the menu.
//
// show() resolves false when the layer cannot draw the menu (the bridge is
// older, or its surface failed): the caller then opens the menu the old way.

/** What the workbench looks like now, so the layer draws the same menu: theme classes, token values, run-time style sheets. */
function lookNow() {
  const root = document.documentElement;
  return {
    rootClass: root.className, rootStyle: root.style.cssText, rootData: { ...root.dataset }, bodyClass: document.body.className,
    sheets: Array.from(document.querySelectorAll('style'), (s) => s.textContent || '').join('\n'),
  };
}

const rectOf = (anchor) => {
  if (anchor && typeof anchor.getBoundingClientRect === 'function') { const r = anchor.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }
  if (anchor && typeof anchor.width === 'number') return { x: anchor.x, y: anchor.y, width: anchor.width, height: anchor.height };
  return { x: anchor.x, y: anchor.y };
};

/** bridge: window.parallxElectron.browser. One menu is open at a time. */
export function createLayerMenus(bridge) {
  let open = null; // { token, handlers, onClose, opener }
  let seq = 0;
  const usable = () => !!bridge && typeof bridge.view === 'function' && typeof bridge.onEvent === 'function';
  // A bridge without the layer answers { __error }: that reads as "cannot".
  const call = (method, payload, tabId) => bridge.view('menu', tabId == null ? null : tabId, method, payload).then((r) => (r && r.__error ? null : r));
  const stop = usable() ? bridge.onEvent((ev) => {
    const p = ev && ev.type === 'menu:event' ? ev.payload : null;
    if (!p || p.type !== 'close' || !open || (open.token !== null && open.token !== p.token)) return;
    const was = open; open = null;
    // The keyboard goes back to the control that opened the menu (the bridge has already given it back to the page, for a page's menu).
    if (was.opener && was.opener.isConnected) was.opener.focus();
    const before = document.activeElement;
    const handler = p.selected ? was.handlers.get(p.selected) : null;
    if (handler) { try { handler(); } catch (err) { console.warn('[browser] menu action failed', err); } }
    // A choice that put the keyboard in one of the pane's own controls (Find, Zoom) needs the window to have it.
    if (handler && !was.opener && document.activeElement !== before && document.activeElement !== document.body) call('focusApp').catch(() => {});
    if (typeof was.onClose === 'function') { try { was.onClose(); } catch { /* ignore */ } }
  }) : null;
  return {
    usable,
    warm() { if (usable()) call('warm').catch(() => {}); },
    /**
     * items: { label, handler, danger, disabled, checked } or { separator: true }. anchor: an element, a rect or a point.
     * opts: tabId and fromPage (the menu belongs to the page: the keyboard returns to it), label, onClose,
     * armFirst (false: no row is armed until an arrow key, for a menu the mouse opened).
     */
    async show(anchor, items, opts = {}) {
      if (!usable()) return false;
      const handlers = new Map();
      let group = 0;
      const rows = [];
      for (const it of items) {
        if (it.separator) { group++; continue; }
        const id = `m${seq++}`;
        if (typeof it.handler === 'function') handlers.set(id, it.handler);
        rows.push({ id, label: String(it.label || ''), ...(it.icon ? { icon: String(it.icon) } : {}), group: String(group), disabled: !!it.disabled, checked: it.checked, danger: !!it.danger });
      }
      const active = document.activeElement;
      const mine = { token: null, handlers, onClose: opts.onClose, opener: opts.fromPage ? null : (active instanceof HTMLElement && active !== document.body ? active : null) };
      open = mine;
      let shown = null;
      try {
        shown = await call('show', { request: { items: rows, anchor: rectOf(anchor), label: opts.label, autoSelectFirst: !!opts.autoSelectFirst, armFirst: opts.armFirst !== false, look: lookNow() }, focus: opts.fromPage ? 'page' : 'app' }, opts.tabId);
      } catch { shown = null; }
      if (open !== mine) return true; // closed already: it was shown and is done
      if (!shown) { open = null; return false; }
      mine.token = shown.token;
      return true;
    },
    hide() { if (open && usable()) call('hide', { token: open.token }).catch(() => {}); },
    dispose() { if (stop) stop(); open = null; },
  };
}
