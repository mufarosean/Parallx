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

/** snapshot() resolves { width, height, rgba } or null; pane carries hasView, viewVisible, viewRect, overlays, overlayWanted, disposed. */
export function createPageOverlay({ ui, content, pane, snapshot }) {
  const canvas = ui.createBlock(content, 'canvas', { className: 'br-snapshot', attrs: { 'aria-hidden': 'true' } });
  canvas.hidden = true;
  const clear = () => { canvas.hidden = true; canvas.width = 0; canvas.height = 0; };
  let shown = null;
  async function showSnapshot() {
    try {
      const shot = await snapshot();
      if (!shot || !shot.width || !shot.height || pane.disposed || pane.overlayWanted === 0) return;
      canvas.width = shot.width; canvas.height = shot.height;
      const px = new Uint8ClampedArray(shot.rgba.buffer, shot.rgba.byteOffset, shot.rgba.byteLength);
      canvas.getContext('2d').putImageData(new ImageData(px, shot.width, shot.height), 0, 0);
      const vr = pane.viewRect;
      if (vr) { canvas.style.left = `${vr.x}px`; canvas.style.top = `${vr.y}px`; canvas.style.width = `${vr.width}px`; canvas.style.height = `${vr.height}px`; }
      canvas.hidden = false;
      // The second frame callback runs once the first frame, with the picture in it, has been
      // drawn; one was not enough (the page's plain colour showed for a frame). A hidden window
      // draws no frame, so a timer ends the wait too.
      await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 150); });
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
  };
}
