// clip-frames.js — a clip drawn frame by frame with a look that a colour table
// cannot hold (docs/CLIPS.md, Looks): clarity, texture, dehaze, sharpening and
// noise ask a pixel's neighbours, vignette and grain its place. ffmpeg has only
// things like them, so the export puts every frame through the engine that
// draws the stage, and the two stay one sum.
//
// ffmpeg hands over a batch of frames as plain pictures, the engine draws each,
// and ffmpeg makes the batch a part of the film; the parts are joined and the
// sound is the film's own. Two sets of files take turns, so a long clip needs
// no more room than a short one (about 350 MB at 1080p), and one set is kept
// while the next is drawn. All of it is erased with its folder, as every work
// file is.

import { MO_EXACT } from './clip-looks.js';

const BATCH = 12;
const pad = (n) => String(n).padStart(3, '0');

/**
 * d: { engine (moImageEngine on a canvas of its own), input, output, dir, sep,
 *   fps, w, h, matrix (the colours `input` is kept in), frames (how many
 *   `input` has, counted: its length in seconds is a frame or three off),
 *   params(second, frame) -> what the engine draws that frame with,
 *   ffmpeg(args) -> { exitCode, stderr }, url(path), write(path, bytes),
 *   cancelled(), onProgress(0..1), stamp: a word no other export has }.
 * The frames in, drawn, are `output`.
 */
export async function moClipDrawFrames(d) {
  const at = (name) => d.dir + d.sep + name;
  const many = (name) => d.dir.replace(/%/g, '%%') + d.sep + name; // a pattern, where a folder's own % is two
  const ff = async (args, what) => {
    const r = await d.ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', ...args]);
    if (d.cancelled()) throw new Error('Cancelled');
    if (r.exitCode !== 0) throw new Error(`${what}: ${String(r.stderr || 'failed').trim().split(/\r?\n/).pop()}`);
  };
  const total = d.frames, batches = Math.ceil(total / BATCH), sizeOf = (k) => Math.min(BATCH, total - k * BATCH);
  if (!(total > 0)) throw new Error('reading the frames: none came');
  // A quarter of a frame early: at half a frame the first one is on a tie, and ffmpeg writes it twice.
  const take = (k) => ff(['-ss', Math.max(0, (k * BATCH - 0.25) / d.fps).toFixed(5), '-i', d.input, '-an',
    '-vf', `scale=in_color_matrix=${d.matrix}:out_range=pc:${MO_EXACT},format=bgr24`, '-frames:v', String(sizeOf(k)), '-start_number', '0', many(`in${k % 2}_%03d.bmp`)], 'reading the frames');
  const keep = (k) => ff(['-f', 'image2', '-c:v', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${d.w}x${d.h}`, '-framerate', String(d.fps), '-start_number', '0', '-i', many(`out${k % 2}_%03d.raw`), '-frames:v', String(sizeOf(k)),
    '-vf', `scale=out_color_matrix=bt709:out_range=tv:${MO_EXACT},format=yuv420p,setparams=colorspace=bt709`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '6', at(`part_${k}.mp4`)], 'keeping the frames');
  const draw = async (k, i) => {
    if (d.cancelled()) throw new Error('Cancelled');
    const picture = new Image(), frame = k * BATCH + i;
    // Asked for anew each time (`?`): the names come round again.
    picture.crossOrigin = 'anonymous'; picture.src = `${d.url(at(`in${k % 2}_${pad(i)}.bmp`))}?${d.stamp}-${k}`;
    try { await picture.decode(); } catch { throw new Error(`reading the frames: frame ${frame + 1} of ${total} did not come`); }
    d.engine.setSource(picture);
    await d.write(at(`out${k % 2}_${pad(i)}.raw`), d.engine.sample(d.params(frame / d.fps, frame), d.w, d.h));
    d.onProgress((frame + 1) / total);
  };
  let reading = take(0), keeping = Promise.resolve();
  reading.catch(() => {}); // each throws where it is awaited
  try {
    for (let k = 0; k < batches; k++) {
      await reading;
      // The next ones are read while these are drawn, and the last ones kept.
      if (k + 1 < batches) { reading = take(k + 1); reading.catch(() => {}); }
      for (let i = 0; i < sizeOf(k); i++) await draw(k, i);
      await keeping;
      keeping = keep(k); keeping.catch(() => {});
    }
    await keeping;
  } finally {
    await Promise.allSettled([reading, keeping]); // nothing still writes in the folder when it is erased
  }
  const list = at('parts.txt');
  await d.write(list, Array.from({ length: batches }, (_, k) => `file 'part_${k}.mp4'\n`).join(''));
  await ff(['-f', 'concat', '-safe', '0', '-i', list, '-i', d.input, '-map', '0:v:0', '-map', '1:a?', '-c', 'copy', '-movflags', '+faststart', d.output], 'joining the frames');
}
