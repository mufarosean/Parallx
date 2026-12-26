// live.js — words as they are said, on this computer.
//
// NVIDIA's streaming listener (Nemotron Speech Streaming 0.6B, English) takes
// a sixth of a second of sound at a time and remembers the rest, so a word is
// written as it is spoken and never written again: nothing on screen flickers,
// and a long thought costs no more than a short one. What it remembers stays
// with the model in its worker (models:run, `keep`).

import { PIECES } from './nemotron-words.js';
import { createSpectrum } from './spectrum.js';

const FROM = 'https://huggingface.co/csukuangfj2/sherpa-onnx-nemotron-speech-streaming-en-0.6b-160ms-int8-2026-04-25/resolve/237e551abd7a411ef92d3595454d9f6ab5fe7d6c/';
export const STREAMING = [
  { name: 'The live listener', url: `${FROM}encoder.int8.onnx`, sha256: '71111f61b18e1e65e01e369434a5c0434868d2f44892742ae54240600c681209', bytes: 652916849 },
  { name: 'The live listener, its memory of words', url: `${FROM}decoder.int8.onnx`, sha256: '0be9702c2f427a2b6bb241d298e0d3836a558de1f5b9fd3018f1cce6e2b3fa98', bytes: 7257753 },
  { name: 'The live listener, its choice of words', url: `${FROM}joiner.int8.onnx`, sha256: 'a35eac38a22ebceb04d230ed7afe0d68f446ba6914a036b97f14fece95967e23', bytes: 1735862 },
];
const [HEAR, WORDS, CHOOSE] = STREAMING.map((m) => m.sha256);
const BLANK = PIECES.length - 1, BANDS = 128, STEP = 16, BEFORE = 9, WIDE = BEFORE + STEP;
const KEEP = { cache_last_channel_next: 'cache_last_channel', cache_last_time_next: 'cache_last_time', cache_last_channel_next_len: 'cache_last_channel_len' };
const f32 = (data, dims) => ({ data, dims }), i32 = (n, dims) => ({ data: Int32Array.of(n), dims }), i64 = (n) => ({ data: BigInt64Array.of(BigInt(n)), dims: [1] });

/** run(sha256, inputs, opts) → outputs by name. */
export function createLive(run) {
  let count = 0; const took = [];
  /** Begin. onWords(all of them so far) as they come. Resolves nothing: feed it with hear(), finish with end(). */
  function begin(onWords) {
    const stream = `s${++count}`, spectrum = createSpectrum(); let mel = Array.from({ length: BEFORE }, () => new Float32Array(BANDS)), started = false, over = false;
    let last = BLANK, one = new Float32Array(1280), two = new Float32Array(1280), memory = null, text = '', line = Promise.resolve(), failed = null;
    const remember = async () => run(WORDS, { targets: i32(last, [1, 1]), target_length: i32(1, [1]), 'states.1': f32(one, [2, 1, 640]), 'onnx::Slice_3': f32(two, [2, 1, 640]) });

    async function step(frames) {
      const x = new Float32Array(BANDS * WIDE); for (let t = 0; t < WIDE; t++) for (let b = 0; b < BANDS; b++) x[b * WIDE + t] = frames[t][b];
      const first = started ? {} : { cache_last_channel: f32(new Float32Array(24 * 70 * 1024), [1, 24, 70, 1024]), cache_last_time: f32(new Float32Array(24 * 1024 * 8), [1, 24, 1024, 8]), cache_last_channel_len: i64(0) };
      const from = performance.now();
      const heard = (await run(HEAR, { audio_signal: f32(x, [1, BANDS, WIDE]), length: i64(WIDE), ...first }, { stream, keep: KEEP, fresh: !started })).outputs; started = true;
      memory ??= await remember(); const [, D, T] = heard.dims; let more = '';
      for (let t = 0; t < T; t++) {
        const frame = new Float32Array(D); for (let i = 0; i < D; i++) frame[i] = heard.data[i * T + t];
        for (let n = 0; n < 8; n++) {
          const c = (await run(CHOOSE, { encoder_outputs: f32(frame, [1, D, 1]), decoder_outputs: memory.outputs })).outputs.data; let best = 0; for (let i = 1; i < c.length; i++) if (c[i] > c[best]) best = i;
          if (best === BLANK) break;
          more += PIECES[best]; last = best; one = memory.states.data; two = memory['162'].data; memory = await remember();
        }
      }
      took.push(performance.now() - from); if (took.length > 60) took.shift();
      if (more) { text += more.replace(/<[^>]*>/g, '').replace(/▁/g, ' '); if (!over) onWords?.(text.trim()); }
    }
    const take = (sound) => { line = line.then(async () => { if (failed) return; mel.push(...spectrum(sound)); while (mel.length >= WIDE) { const f = mel.slice(0, WIDE); mel = mel.slice(STEP); await step(f); } }).catch((err) => { failed = err; }); return line; };
    return {
      hear(sound) { if (!over) void take(sound); },
      words: () => text.trim(),
      /** No more is coming. `paused`: it ended in silence, so every word is out already; otherwise the last one is waited for. */
      async end({ paused = false } = {}) { await (paused ? line : take(new Float32Array(STEP * 160 * 3))); over = true; if (failed) throw failed; return text.trim(); },
      drop() { over = true; failed ??= new Error('dropped'); },
    };
  }
  /** Milliseconds a step takes, of the 160 it has: over that, words fall behind. */
  const pace = () => (took.length ? Math.round([...took].sort((a, b) => a - b)[took.length >> 1]) : null);
  return { begin, pace, /** Load it, so the first word is not kept waiting. */ async warm() { const s = begin(); s.hear(new Float32Array(STEP * 160)); await s.end(); } };
}
