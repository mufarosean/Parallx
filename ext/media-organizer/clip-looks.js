// clip-looks.js — the presets saved in the image editor, as looks for a clip
// (docs/CLIPS.md; his words: docs/master-list/atelier-page-by-page.md).
//
// A saved look is a photo edit. The player shows each frame through the image
// editor's own engine with it, and the file has to be the same sum. Light and
// colour are one sum for every pixel, so they fit in a table: every colour of a
// lattice goes through the engine once, and the answers are the .cube file
// ffmpeg's lut3d reads. What needs a pixel's neighbours or its place (texture,
// clarity, dehaze, sharpening, noise, grain, vignette) fits in no table: an
// export with it puts every frame through the engine (clip-frames.js).
//
// A clip keeps the look itself, not only the preset's number, so changing or
// deleting the preset later does not change a clip. The engine and the recipe
// functions stay in main.js, which hands them in.

import { moEl } from './dom.js';

// ── Pure parts (tests/unit/moClipLooks.test.ts) ──

/** The lattice's side. 52 steps the 256 levels in fives, so every point of it is a whole level. */
export const CLIP_LUT_SIZE = 52;

const NOT_IN_A_TABLE = ['texture', 'clarity', 'dehaze', 'vignette', 'grain', 'sharpen', 'noise', 'noiseColour'];

/** ffmpeg's exact way between a film's colours and RGB: its quick one comes out a level or two dark each time. */
export const MO_EXACT = 'flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp';

/** Whether a look asks a pixel's neighbours or its place, so no table of colours holds it. */
export const moClipNeedsFrames = (look) => NOT_IN_A_TABLE.some((key) => Math.abs(Number(look && look[key]) || 0) > 5e-4);

/** The stage takes frames this long at most; the neighbourhood controls are as wide as they are on such a frame, whatever the size. */
export const CLIP_STAGE_LONG = 1920;
/** How many of a picture's pixels are one of the stage's, when `width` of them show `share` of the video's `videoW` by `videoH`. */
export const moClipReach = (width, share, videoW, videoH) => width / (share * videoW * Math.min(1, CLIP_STAGE_LONG / Math.max(videoW, videoH)));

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

/** What the engine draws a whole picture of w by h with. */
export const moClipLookParams = (deps, look, w, h) => ({ ...deps.engineLook(look || {}), m: [1, 0, 0, 0, 1, 0], outSize: [w, h], opaque: true });
const params = moClipLookParams;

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
 * scene() -> { crop ({ x, y, w, h } of the video, or null), out ([w, h] of the
 * file) }: a vignette is the crop's and grain is the file's, as in the file.
 */
export function moClipLookView(deps, video, scene) {
  const canvas = moEl('canvas', 'mo-clip-preview mo-ce-lookview', { 'aria-hidden': 'true' });
  canvas.style.display = 'none';
  const frame = moEl('canvas');
  let engine = null, look = null, waiting = 0, gone = false;
  const eng = () => { if (!engine && !gone) engine = deps.engine(canvas); return engine; };
  const grab = (long) => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh || video.readyState < 2) return false;
    const k = Math.min(1, long / Math.max(vw, vh));
    frame.reach = moClipReach(vw * k, 1, vw, vh);
    frame.width = Math.max(1, Math.round(vw * k)); frame.height = Math.max(1, Math.round(vh * k));
    frame.getContext('2d').drawImage(video, 0, 0, frame.width, frame.height);
    return !!eng() && eng().setSource(frame) !== false;
  };
  const draw = () => {
    if (!look || gone) return;
    try {
      if (!grab(CLIP_STAGE_LONG)) return;
      const { crop, out } = scene(), c = crop || { x: 0, y: 0, w: 1, h: 1 };
      engine.draw({ ...params(deps, look, ...out), reach: frame.reach, seed: Math.round(video.currentTime * 30) % 997, outside: crop ? 2 : 0,
        view: [1 / c.w, 0, -c.x / c.w, 0, 1 / c.h, -c.y / c.h], m: [c.w, 0, c.x, 0, c.h, c.y] }, frame.width, frame.height);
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
    /** The crop or the file's size is another one. */
    redraw() { if (look && moClipNeedsFrames(look) && video.paused) draw(); },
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
        ctx.putImageData(new ImageData(new Uint8ClampedArray(engine.sample({ ...params(deps, l, w, h), reach: frame.reach }, w, h)), w, h), 0, 0);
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
