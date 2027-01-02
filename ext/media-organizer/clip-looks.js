// clip-looks.js — the presets saved in the image editor, as looks for a clip
// (docs/CLIPS.md; his words: docs/master-list/atelier-page-by-page.md).
//
// A saved look is a photo edit. Its light and colour are the same sum for every
// pixel, so they fit in a table: every colour of a lattice goes through the
// image editor's own engine once, and the answers are the .cube file ffmpeg's
// lut3d reads. The player shows each frame through that same engine with the
// same settings, so the preview and the file agree. What needs a pixel's
// neighbours or its place (texture, clarity, dehaze, sharpening, noise, grain,
// vignette) has no place in a table and is left out of both.
//
// A clip keeps the look itself, not only the preset's number, so changing or
// deleting the preset later does not change a clip. The engine and the recipe
// functions stay in main.js, which hands them in.

import { moEl } from './dom.js';

// ── Pure parts (tests/unit/moClipLooks.test.ts) ──

/** The lattice's side. 52 steps the 256 levels in fives, so every point of it is a whole level. */
export const CLIP_LUT_SIZE = 52;

const NOT_IN_A_TABLE = ['texture', 'clarity', 'dehaze', 'vignette', 'vignetteMid', 'vignetteFeather', 'grain', 'grainSize', 'sharpen', 'sharpenRadius', 'noise', 'noiseColour'];

/** The part of a photo look a clip can have: its light and colour. */
export function moClipTableLook(look) {
  const out = { ...(look || {}) };
  for (const key of NOT_IN_A_TABLE) delete out[key];
  return out;
}

/** The lattice as a picture, size² wide and size high: red runs along x, green down, blue in blocks along x. */
export function moLatticePixels(size) {
  const px = new Uint8ClampedArray(size * size * size * 4);
  const level = (i) => Math.round((i * 255) / (size - 1));
  let at = 0;
  for (let g = 0; g < size; g++) for (let b = 0; b < size; b++) for (let r = 0; r < size; r++) {
    px[at++] = level(r); px[at++] = level(g); px[at++] = level(b); px[at++] = 255;
  }
  return px;
}

/** A .cube file from the lattice picture's answers (RGBA, 0..`max`): red changes fastest, then green, then blue. */
export function moCubeText(rgba, size, max) {
  const lines = [`LUT_3D_SIZE ${size}`];
  const v = (x) => Math.max(0, Math.min(1, x / max)).toFixed(5);
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const i = (g * size * size + b * size + r) * 4;
    lines.push(`${v(rgba[i])} ${v(rgba[i + 1])} ${v(rgba[i + 2])}`);
  }
  return lines.join('\n') + '\n';
}

/** Whether a clip's look (`look`, with its preset's number and name) is what the preset `p` holds now. */
export function moIsClipLook(look, p) {
  return !!look && !!p && look.preset === p.id && JSON.stringify(look.look) === JSON.stringify(p.look);
}

/** The looks to offer: the saved ones, and first the clip's own when no preset holds it any more. */
export function moClipLookList(presets, current) {
  const own = presets.map((p) => ({ preset: p.id, name: p.name, look: p.look }));
  if (current && !presets.some((p) => moIsClipLook(current, p))) own.unshift(current);
  return own;
}

// ── The engine at work ──

const params = (deps, look, w, h) => ({ ...deps.engineLook(moClipTableLook(look)), m: [1, 0, 0, 0, 1, 0], outSize: [w, h], opaque: true });

/** The look as a .cube file's text. */
export function moClipLookCube(deps, look) {
  const n = CLIP_LUT_SIZE, w = n * n;
  const engine = deps.engine(moEl('canvas'));
  if (!engine) throw new Error('This look needs the graphics card, which is not available.');
  try {
    engine.setSource(new ImageData(moLatticePixels(n), w, n));
    const p = params(deps, look, w, n);
    const fine = engine.sampleFloat(p, w, n);
    return fine ? moCubeText(fine, n, 1) : moCubeText(engine.sample(p, w, n), n, 255);
  } finally { engine.dispose(); }
}

/**
 * The player's picture in a saved look: a canvas over the video, in its place
 * and shape, drawn again for every frame shown. `set(null)` takes it away.
 */
export function moClipLookView(deps, video) {
  const canvas = moEl('canvas', 'mo-clip-preview mo-ce-lookview', { 'aria-hidden': 'true' });
  canvas.style.display = 'none';
  const frame = moEl('canvas');
  let engine = null, look = null, waiting = 0, gone = false;
  const eng = () => { if (!engine && !gone) engine = deps.engine(canvas); return engine; };
  const grab = (long) => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh || video.readyState < 2) return false;
    const k = Math.min(1, long / Math.max(vw, vh));
    frame.width = Math.max(1, Math.round(vw * k)); frame.height = Math.max(1, Math.round(vh * k));
    frame.getContext('2d').drawImage(video, 0, 0, frame.width, frame.height);
    return !!eng() && eng().setSource(frame) !== false;
  };
  const draw = () => {
    if (!look || gone) return;
    try {
      if (!grab(1920)) return;
      engine.draw(params(deps, look, frame.width, frame.height), frame.width, frame.height);
      canvas.style.display = '';
    } catch (err) { console.warn('[media-organizer] the look could not be drawn', err); canvas.style.display = 'none'; }
  };
  const next = () => {
    if (!look || gone || waiting) return;
    waiting = video.requestVideoFrameCallback(() => { waiting = 0; draw(); next(); });
  };
  for (const ev of ['loadeddata', 'seeked', 'pause']) video.addEventListener(ev, draw);
  return {
    canvas,
    set(l) {
      look = l || null;
      if (look) { draw(); next(); return; }
      canvas.style.display = 'none';
      if (waiting) { video.cancelVideoFrameCallback(waiting); waiting = 0; }
    },
    /** The frame shown as the video has it, its long side `long` at most: ImageData, or null while there is none. */
    plain(long) {
      if (!video.videoWidth || video.readyState < 2) return null;
      const k = Math.min(1, long / Math.max(video.videoWidth, video.videoHeight)), c = moEl('canvas');
      c.width = Math.max(1, Math.round(video.videoWidth * k)); c.height = Math.max(1, Math.round(video.videoHeight * k));
      const g = c.getContext('2d'); g.drawImage(video, 0, 0, c.width, c.height);
      return g.getImageData(0, 0, c.width, c.height);
    },
    /** The frame shown, small, in each of `looks`: an array of pictures as data URLs (empty while there is no frame). */
    thumbs(looks) {
      if (!looks.length || !grab(160)) return [];
      const w = frame.width, h = frame.height;
      const out = moEl('canvas'); out.width = w; out.height = h;
      const ctx = out.getContext('2d');
      const urls = looks.map((l) => {
        ctx.putImageData(new ImageData(new Uint8ClampedArray(engine.sample(params(deps, l, w, h), w, h)), w, h), 0, 0);
        return out.toDataURL('image/jpeg', 0.75);
      });
      return urls;
    },
    dispose() {
      gone = true; look = null;
      if (waiting) { try { video.cancelVideoFrameCallback(waiting); } catch { /* gone */ } }
      if (engine) engine.dispose();
    },
  };
}
