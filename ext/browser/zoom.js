// zoom.js: the Browser's zoom. The levels, where a site's level is kept, and
// the toolbar's control (made with the kit).
//
// Zoom belongs to the site, as in every browser: Chromium applies one level
// to all of a site's tabs in a session, and the map here carries the levels
// over a restart. Private tabs keep theirs in memory only; Clear Browsing
// Data empties both (the map names sites).

export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const ZOOM_KEY = 'browser.zoomBySite';
let _zoomState = null;              // the extension's global state
const _privateZoom = new Map();

export function setZoomState(state) { _zoomState = state; }
export const zoomSite = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname : ''; } catch { return ''; } };
export const clampZoom = (factor) => Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], Math.max(ZOOM_STEPS[0], Math.round(factor * 100) / 100));
export function storedZoom(url, isPrivate) {
  const site = zoomSite(url);
  if (!site) return null;
  if (isPrivate) return _privateZoom.get(site) || null;
  try { const all = (_zoomState && _zoomState.get(ZOOM_KEY, {})) || {}; return typeof all[site] === 'number' ? all[site] : null; } catch { return null; }
}
export function rememberZoom(url, isPrivate, factor) {
  const site = zoomSite(url);
  if (!site) return;
  const plain = Math.abs(factor - 1) < 0.005;
  if (isPrivate) { if (plain) _privateZoom.delete(site); else _privateZoom.set(site, factor); return; }
  try {
    if (!_zoomState) return;
    const all = { ...(_zoomState.get(ZOOM_KEY, {}) || {}) };
    if (plain) delete all[site]; else all[site] = factor;
    Promise.resolve(_zoomState.update(ZOOM_KEY, all)).catch(() => {});
  } catch { /* the level still holds for this session */ }
}
export function forgetZoom() { _privateZoom.clear(); try { if (_zoomState) Promise.resolve(_zoomState.update(ZOOM_KEY, {})).catch(() => {}); } catch { /* ignore */ } }
/** One site's level, forgotten with its data. */
export function forgetSiteZoom(url) { rememberZoom(url, false, 1); }
/** Private tabs' levels, forgotten when the last one closes. */
export function forgetPrivateZoom() { _privateZoom.clear(); }
/** The step above or below a level, whatever level the page is at. */
export function zoomStep(current, dir) {
  if (dir > 0) return ZOOM_STEPS.find((z) => z > current + 0.005) || ZOOM_STEPS[ZOOM_STEPS.length - 1];
  return [...ZOOM_STEPS].reverse().find((z) => z < current - 0.005) || ZOOM_STEPS[0];
}

/**
 * The toolbar's zoom control: Zoom Out, the percent (type a number and press
 * Enter; the arrow keys step), Zoom In, Reset. It sits in the toolbar, never
 * over the page, so the page stays live while the level changes. The pane
 * shows it while the site is not at 100%, or once opened from the page menu.
 * The buttons run the Browser's zoom commands (on the pane the press made
 * active); the field calls on.onStep(dir) and on.onSet(factor), which return
 * a promise of the change. update(zoom, shown, force) is called with the result.
 */
export function createZoomControl(ui, on) {
  const element = ui.createBlock(null, 'div', { className: 'br-zoom', attrs: { role: 'group', 'aria-label': 'Zoom' } });
  let zoom = 1;
  const percent = () => `${Math.round(zoom * 100)}%`;
  const out = ui.createIconButton(element, { id: 'browser.zoomOut', icon: 'minus', title: 'Zoom Out', size: 'sm', command: 'browser.zoomOut' });
  const field = ui.createInput(element, { id: 'browser.zoom.percent', label: 'Zoom percent', value: percent() });
  const into = ui.createIconButton(element, { id: 'browser.zoomIn', icon: 'plus', title: 'Zoom In', size: 'sm', command: 'browser.zoomIn' });
  const reset = ui.createIconButton(element, { id: 'browser.zoomReset', icon: 'rotate-ccw', title: 'Reset Zoom', size: 'sm', command: 'browser.zoomReset' });
  const input = field.element.matches('input') ? field.element : field.element.querySelector('input');
  input.title = 'Zoom percent: type a number and press Enter';
  // The field follows the page unless the user is part-way through typing a number.
  let typing = false;
  const show = () => { typing = false; field.value = percent(); };
  input.addEventListener('input', () => { typing = true; });
  const after = (change) => Promise.resolve(change).then(() => { show(); input.select(); });
  input.addEventListener('focus', () => input.select());
  input.addEventListener('blur', show);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); const n = parseFloat(String(field.value).replace('%', '')); if (Number.isFinite(n) && n > 0) after(on.onSet(n / 100)); else show(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); after(on.onStep(e.key === 'ArrowUp' ? 1 : -1)); }
    else if (e.key === 'Escape') { e.preventDefault(); show(); on.onLeave(); }
  });
  element.hidden = true;
  // The control stays while the keyboard or the pointer is in it, so a step
  // that lands on 100% does not take it from under the hand; it goes when
  // both have left. A button about to be disabled hands its focus to the field.
  let wanted = false;
  const held = () => element.contains(document.activeElement) || element.matches(':hover');
  const place = () => { element.hidden = !(wanted || held()); };
  const setOff = (button, off) => { if (off && document.activeElement === button) input.focus(); button.disabled = off; };
  element.addEventListener('focusout', () => setTimeout(place, 0));
  element.addEventListener('pointerleave', place);
  return {
    element,
    focus() { input.focus(); },
    update(next, shown, force) {
      zoom = next;
      wanted = !!shown;
      setOff(out, zoom <= ZOOM_STEPS[0] + 0.005);
      setOff(into, zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1] - 0.005);
      setOff(reset, Math.abs(zoom - 1) < 0.005);
      place();
      if (force || !typing) show();
    },
  };
}
