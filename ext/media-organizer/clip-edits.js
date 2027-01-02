// clip-edits.js — what the clip editor keeps (docs/CLIPS.md): a video's edit,
// so closing the tab loses nothing, and a GIF's frames as stretches of time.
//
// The frame strip shows a GIF's range as equal parts. A part left out, or held
// for a time of its own, is a stretch of the finished picture: the rest keeps
// its frame rate, speed, crop, blur and text.

import { moPartsSeconds } from './clip-parts.js';

let db = null;
export function moClipEditsActivate(d) { db = d; }

// ── Pure parts (tests/unit/moClipEdits.test.ts) ──

/** What the strip's `frames` change, for their range: { a, b, n, drop: [index], delay: { index: ms } }; null when nothing. */
export function moFrameEdits(frames, range) {
  if (!range || !frames.length) return null;
  const drop = [], delay = {};
  frames.forEach((f, i) => { if (f.deleted) drop.push(i); else if (f.delayMs != null) delay[i] = f.delayMs; });
  return drop.length || Object.keys(delay).length ? { a: range[0], b: range[1], n: frames.length, drop, delay } : null;
}

/** Whether frame edits belong to the range a..b: fields hold two decimals. */
export const moFrameEditsFit = (e, a, b) => !!e && Math.abs(e.a - a) < 0.02 && Math.abs(e.b - b) < 0.02;

/** Frame edits carried over to a strip of `n` parts: each new part is what the old one under its middle was. */
export function moFrameEditsTo(e, n) {
  if (!e || e.n === n) return e;
  const from = Array.from({ length: n }, (_, i) => Math.min(e.n - 1, Math.floor(((i + 0.5) * e.n) / n)));
  const drop = from.flatMap((o, i) => (e.drop.includes(o) ? [i] : []));
  const delay = Object.fromEntries(from.flatMap((o, i) => (e.delay[o] != null ? [[i, Math.max(1, Math.round(e.delay[o] / from.filter((x) => x === o).length))]] : [])));
  return drop.length || Object.keys(delay).length ? { ...e, n, drop, delay } : null;
}

/** How many parts the strip has: thirty, or one for each frame when the GIF has fewer. */
export const moFrameParts = (seconds, fps) => Math.max(1, Math.min(30, Math.round(seconds * fps)));

/** The range, segments and frame edits a clip's export uses: `c` is the editor's state ({ inT, outT, segments, format, frameEdits }). */
export function moClipRange(c) {
  const segments = Array.isArray(c.segments) && c.segments.length >= 2 ? c.segments : null;
  const frameEdits = c.format === 'gif' && !segments && moFrameEditsFit(c.frameEdits, c.inT, c.outT) ? c.frameEdits : null;
  if (frameEdits && frameEdits.drop.length >= frameEdits.n) throw new Error('Every frame is left out.');
  return { inPoint: c.inT, outPoint: c.outT, segments, frameEdits };
}

/** How long that is at the clip's own speed, and the seconds held for a time of their own, which no speed changes. */
export function moClipRangeSeconds(r) {
  if (r.segments) return { paced: moPartsSeconds(r.segments), held: 0 };
  const e = r.frameEdits, whole = Math.max(0, r.outPoint - r.inPoint);
  if (!e) return { paced: whole, held: 0 };
  const holds = Object.values(e.delay);
  return { paced: (whole * (e.n - e.drop.length - holds.length)) / e.n, held: holds.reduce((sum, ms) => sum + Math.max(0.01, ms / 1000), 0) };
}

/**
 * The ffmpeg filters that leave parts out and hold others, for a picture that
 * already has the clip's speed and order, so text on it keeps its moment.
 * `span` is the range's length there, `before` what plays ahead of it (a
 * reversed clip's finish) and `after` what follows. Whole frames are kept or left: a part is asked
 * where a frame's middle is, never cut out and joined, which loses short ones.
 */
export function moFrameVf(e, { span, fps, before = 0, after = 0, reverse = false }) {
  const cell = span / e.n, half = 0.5 / fps, f = (x) => x.toFixed(5);
  const runs = []; // { x, y: in the picture's time; k: how much slower }
  const add = (x, y, k) => { const last = runs[runs.length - 1]; if (last && last.k === 1 && k === 1 && Math.abs(last.y - x) < 1e-9) last.y = y; else runs.push({ x, y, k }); };
  if (before > 0) add(0, before, 1);
  for (let i = 0; i < e.n; i++) {
    const at = reverse ? e.n - 1 - i : i;
    if (e.drop.includes(at)) continue;
    add(before + cell * i, before + cell * (i + 1), e.delay[at] == null ? 1 : Math.max(0.01, e.delay[at] / 1000) / cell);
  }
  add(before + span, Infinity, 1); // the finish and the end card
  const kept = runs.map(({ x, y }) => (y === Infinity ? `gte(t+${f(half)},${f(x)})` : `gte(t+${f(half)},${f(x)})*lt(t+${f(half)},${f(y)})`)).join('+');
  let out = 0;
  const shifts = runs.map((run) => { const from = out; out += (run.y - run.x) * run.k; return { ...run, from }; });
  const time = shifts.reduceRight((rest, { x, y, k, from }) => {
    const own = `${f(from)}+(T-${f(x)})*${k.toFixed(5)}`;
    return y === Infinity ? own : `if(lt(T+${f(half)},${f(y)}),${own},${rest})`;
  }, '0');
  // A hold that ends the clip: its last frame stays for the rest of it, and no longer (ffmpeg's versions differ in that).
  const end = e.delay[reverse ? 0 : e.n - 1], tail = end == null ? 1 : Math.max(0.01, end / 1000) / cell;
  return [`fps=${fps}`, `select='${kept}'`, `setpts='round(round(max(0,${time})*${fps})/(${fps}*TB))'`, `fps=${fps}`, ...(tail > 1 && !(after > 0) ? [`tpad=stop_mode=clone:stop_duration=${f(tail * cell)}`, `trim=end=${f(shifts[shifts.length - 1].from)}`] : [])];
}

// ── The edit of a video, kept ──

const waiting = new Map(); // path -> the last save, so they land in order
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

/** A file's size, or null: another video put at the same path does not get the edit of the one before. */
const sizeOf = async (path) => { const st = await window.parallxElectron.fs.stat(path).catch(() => null); return st && Number.isFinite(st.size) ? st.size : null; };

/** The kept edit of a video: { state, queue }, or null when it has none. Not to be read is no answer: it throws, or an empty edit would be saved over it. */
export async function moClipEditLoad(path) {
  await waiting.get(path);
  const row = await db.get('SELECT file_size, state_json, queue_json FROM mo_clip_edits WHERE path = ?', [path]);
  if (!row || (row.file_size != null && row.file_size !== await sizeOf(path))) return null;
  return { state: parse(row.state_json), queue: parse(row.queue_json) || [] };
}

/** Keep a video's edit; `state` null and an empty queue: forget it. */
export function moClipEditSave(path, state, queue) {
  const work = async () => (state || queue.length
    ? db.run(`INSERT INTO mo_clip_edits (path, file_size, state_json, queue_json, updated_at) VALUES (?, ?, ?, ?, datetime('now'))
        ON CONFLICT(path) DO UPDATE SET file_size = excluded.file_size, state_json = excluded.state_json, queue_json = excluded.queue_json, updated_at = excluded.updated_at`, [path, await sizeOf(path), JSON.stringify(state), JSON.stringify(queue)])
    : db.run('DELETE FROM mo_clip_edits WHERE path = ?', [path]));
  const p = (waiting.get(path) || Promise.resolve()).then(work).catch((err) => console.warn('[media-organizer] the clip edit was not saved', err));
  waiting.set(path, p);
  return p;
}

/** A video renamed or moved takes its edit along. */
export const moClipEditMoved = (from, to) => db?.run('UPDATE OR REPLACE mo_clip_edits SET path = ? WHERE path = ?', [to, from]).catch((err) => console.warn('[media-organizer] the clip edit did not follow its video', err));

/** What a person chose in a state, as text, for telling two apart: nothing the editor fills in by itself (ids, the video's size, the graphics card found). */
export function moClipChoices(state) {
  const { id, thumb, t, srcW, srcH, hwAccel, fps, ...rest } = state;
  void id; void thumb; void t; void srcW; void srcH; void hwAccel;
  if (!rest.fpsSource) rest.fps = fps;
  return JSON.stringify(rest, (key, v) => (key === 'id' ? undefined : v));
}
