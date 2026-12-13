// overlay.js: what the pane shows when one of its own menus or panels has to
// draw over the web page.
//
// The page is a native view that sits above everything the pane draws, so a
// menu over it would be hidden. While an overlay is open the pane shows a
// still picture of the page in its place and the bridge moves the live view
// out of sight (it stays alive and painting, so it is back at once, with no
// blank frame, when the overlay closes).
//
// The picture is the view's own pixels, put straight onto a canvas: nothing
// is encoded or decoded on the way, so the menu is up as fast as the pixels
// can be copied, and a canvas has its picture in the very next frame (a CSS
// background image was decoded again, late, on large pages).
//
// An open is counted at once (pane.overlayWanted) and hides the view
// (pane.overlays) only if it is still wanted when the picture is up; a
// second overlay waits for the first one's picture.
//
// A page in full screen over the window or the screen covers more than the
// pane, so its picture does too (`whole`): a second canvas on the body, over
// the workbench and under whatever of the workbench floats. In full screen
// the picture is also taken again and again while it shows (`live`), so a
// video keeps moving under a toast; each take waits three times as long as
// the last one took, so it never has more than a quarter of the time.

/** snapshot() resolves { width, height, rgba } or null; pane carries hasView, viewVisible, viewRect, overlays, overlayWanted, disposed. */
export function createPageOverlay({ ui, content, pane, snapshot, whole = () => false, live = () => false }) {
  const canvas = ui.createBlock(content, 'canvas', { className: 'br-snapshot', attrs: { 'aria-hidden': 'true' } });
  const wide = ui.createBlock(document.body, 'canvas', { className: 'br-snapshot br-snapshot--window', attrs: { 'aria-hidden': 'true' } });
  canvas.hidden = true; wide.hidden = true;
  const clear = () => { for (const c of [canvas, wide]) { c.hidden = true; c.width = 0; c.height = 0; } };
  let shown = null;
  /** Take the page's picture and put it where the page is. Resolves the canvas drawn on, or null. */
  async function draw() {
    const shot = await snapshot();
    if (!shot || !shot.width || !shot.height || pane.disposed || pane.overlayWanted === 0) return null;
    const c = whole() ? wide : canvas;
    if (c.width !== shot.width || c.height !== shot.height) { c.width = shot.width; c.height = shot.height; }
    const px = new Uint8ClampedArray(shot.rgba.buffer, shot.rgba.byteOffset, shot.rgba.byteLength);
    c.getContext('2d').putImageData(new ImageData(px, shot.width, shot.height), 0, 0);
    const vr = pane.viewRect;
    if (c === canvas && vr) { c.style.left = `${vr.x}px`; c.style.top = `${vr.y}px`; c.style.width = `${vr.width}px`; c.style.height = `${vr.height}px`; }
    c.hidden = false; (c === canvas ? wide : canvas).hidden = true;
    return c;
  }
  let looping = false;
  async function keepLive() {
    if (looping) return;
    looping = true;
    try {
      for (;;) {
        await new Promise((r) => setTimeout(r, Math.max(120, 3 * keepLive.took)));
        if (pane.disposed || pane.overlayWanted === 0 || !live()) return;
        const at = Date.now();
        try { await draw(); } catch { return; }
        keepLive.took = Date.now() - at;
      }
    } finally { looping = false; }
  }
  keepLive.took = 0;
  async function showSnapshot() {
    try {
      if (!(await draw())) return;
      // The second frame callback runs once the first frame, with the picture in it, has been
      // drawn; one was not enough (the page's plain colour showed for a frame). A hidden window
      // draws no frame, so a timer ends the wait too.
      await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 150); });
      if (live()) void keepLive();
    } catch { /* no picture: the area shows the page's colour */ }
  }
  return {
    async open() {
      const first = ++pane.overlayWanted === 1;
      if (first && pane.hasView && pane.viewVisible && pane.overlays === 0) shown = showSnapshot();
      await shown;
      pane.overlays = pane.overlayWanted;
      if (pane.overlays === 0) clear();
    },
    close() {
      pane.overlayWanted = Math.max(0, pane.overlayWanted - 1);
      pane.overlays = Math.min(pane.overlays, pane.overlayWanted);
      // The view is back in a frame or two; the picture stays under it until then.
      if (pane.overlayWanted === 0) setTimeout(() => { if (pane.overlayWanted === 0) clear(); }, 150);
    },
    /** True for the pane's own pictures (they are not something over the page). */
    owns: (el) => el === canvas || el === wide,
    dispose() { wide.remove(); },
  };
}
