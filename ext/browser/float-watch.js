// float-watch.js: what of the workbench has come up over a page that fills the window.
//
// In full screen over the window or the screen the page's native view covers
// the whole workbench, so anything the workbench shows (the command palette,
// a dialog, a toast, a menu) opens underneath it. The pane has to know when
// that happens so the page can give way to its picture (overlay.js) until
// the way is clear.
//
// Nothing here names a part of the workbench. A float is found by what it is:
// a child of the body that is not the workbench (where its menus, dialogs and
// toasts are put), or something position:fixed inside the workbench; and of
// such a holder, the one child that is there (a corner that stacks toasts
// holds a new float with each toast). What already floated when the page went
// full screen is furniture and never counts; only what comes up afterwards does.

const COLS = 16;
const ROWS = 10;
// Small things (a toast) can sit between the sampled points; these are looked at one by one.
const ROLES = '[role="alert"], [role="status"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** content: the pane's page area. ignore(el): true for the pane's own picture. */
export function createFloatWatch({ content, ignore = () => false, doc = document, view = window }) {
  const fixedMemo = new WeakMap();
  const isFixed = (e) => {
    let v = fixedMemo.get(e);
    if (v === undefined) { v = view.getComputedStyle(e).position === 'fixed'; fixedMemo.set(e, v); }
    return v;
  };
  const underBody = (e) => { while (e.parentElement && e.parentElement !== doc.body) e = e.parentElement; return e; };

  /** The float `hit` is part of, or null when it is the workbench itself. */
  function floatOf(hit, root) {
    if (!hit || hit === doc.body || hit === doc.documentElement || ignore(hit)) return null;
    let holder = null;
    if (!root.contains(hit)) holder = underBody(hit);
    else for (let e = hit; e && e !== root; e = e.parentElement) if (isFixed(e)) holder = e;
    if (!holder || hit === holder) return holder;
    // One holder can carry many things over time (the corner the toasts stack in): each is its own float.
    let part = hit;
    while (part.parentElement !== holder) part = part.parentElement;
    return part;
  }

  function floats() {
    const root = underBody(content);
    const out = new Set();
    const add = (hit) => { const f = floatOf(hit, root); if (f) out.add(f); };
    const w = view.innerWidth; const h = view.innerHeight;
    for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) add(doc.elementFromPoint((w * (i + 0.5)) / COLS, (h * (j + 0.5)) / ROWS));
    for (const m of doc.querySelectorAll(ROLES)) {
      const q = m.getBoundingClientRect();
      if (q.width <= 0 || q.height <= 0) continue;
      const hit = doc.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      if (hit && m.contains(hit)) add(hit);
    }
    return out;
  }

  let furniture = null;
  return {
    /** The page now fills the window: what floats at this moment is left out of the count. */
    begin() { furniture = new WeakSet(floats()); },
    end() { furniture = null; },
    get watching() { return !!furniture; },
    /** True while something that came up after begin() is over the window. */
    covered() {
      if (!furniture) return false;
      for (const f of floats()) if (!furniture.has(f)) return true;
      return false;
    },
  };
}
