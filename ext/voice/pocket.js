// pocket.js — text to speech, on this computer: Kyutai Pocket TTS (100M,
// CC BY 4.0), run by the app's own model runner on the processor.
//
// It does not say a sentence from a table of sounds: it carries on a real
// recording of a person, a twelfth of a second at a time, so breath, pace and
// melody come with it. The sound is heard while the rest is still being made.
// What it remembers (the voice, and what it has said) stays with the model in
// its worker (models:run, `keep` and `from`).

import { DECODER_STATE, PIECES } from './pocket-words.js';

const FROM = 'https://huggingface.co/KevinAHM/pocket-tts-onnx/resolve/58a6d00cf13d239b6748cb0769f35c580a8f606c/onnx/english_2026-04/';
export const POCKET = [
  { name: 'The voice', url: `${FROM}flow_lm_main_int8.onnx`, sha256: 'f9bd8106b79a0192c1c43399ab938fb24900a95c1c599870d75a884e99000116', bytes: 76341079 },
  { name: 'The voice, its melody', url: `${FROM}flow_lm_flow_int8.onnx`, sha256: '3dd781ee5abee9e195320bf0106bebd6372a852b3b36352524ee78b40554635d', bytes: 9962530 },
  { name: 'The voice, its sound', url: `${FROM}mimi_decoder_int8.onnx`, sha256: '3630450a3297a101792a6ac66619ebc70ab916b265e6220c2afaef8b1673f925', bytes: 22684077 },
  { name: 'The voice, its reading', url: `${FROM}text_conditioner.onnx`, sha256: '4ecee995fb69f85c7a7493d11f7b5ee15d9950facc7ab3f5c9c49ef1e03847bb', bytes: 16388344 },
];
const [MAIN, FLOW, SOUND, READ] = POCKET.map((m) => m.sha256);
export const SPEECH_RATE = 24_000;
const LATENT = 32, WIDE = 1024, LAYERS = 6, ROOM = 1000, CACHE = [2, 1, ROOM, 16, 64], FRAME = 1920;
const f32 = (data, dims) => ({ data, dims }), i64 = (list, dims) => ({ data: BigInt64Array.from(list, BigInt), dims });
const kept = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`out_state_${i}`, `state_${i}`]));
const KEEP_MAIN = kept(LAYERS * 3), KEEP_SOUND = kept(DECODER_STATE.length);

const INDEX = new Map(PIECES.map(([p], i) => [p, i])), LONGEST = Math.max(...PIECES.map(([p]) => [...p].length));
/** Words as the pieces the voice was taught with: the likeliest way to cut them. */
export function piecesOf(text) {
  const c = [...` ${text}`.replace(/ /g, '▁')], best = [[0, -1, -1]];
  for (let i = 1; i <= c.length; i++) {
    let b = [-Infinity, -1, -1];
    for (let n = 1; n <= Math.min(LONGEST, i); n++) { const id = INDEX.get(c.slice(i - n, i).join('')); if (id === undefined || id < 4) continue; const s = best[i - n][0] + PIECES[id][1]; if (s > b[0]) b = [s, i - n, id]; }
    if (b[1] < 0) b = [best[i - 1][0] - 100, i - 1, -1]; best.push(b); // a letter it does not know: said by its bytes
  }
  const out = []; for (let i = c.length; i > 0; i = best[i][1]) out.unshift(...(best[i][2] >= 0 ? [best[i][2]] : [...new TextEncoder().encode(c[i - 1])].map((x) => INDEX.get(`<0x${x.toString(16).toUpperCase().padStart(2, '0')}>`))));
  return out;
}

/** A voice file (safetensors) as what the model remembers after hearing that person. */
export function voiceState(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), n = Number(new DataView(u.buffer, u.byteOffset, 8).getBigUint64(0, true)), head = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + n))), out = {};
  const part = (name) => { const h = head[name], at = u.byteOffset + 8 + n; return h && { shape: h.shape, data: u.buffer.slice(at + h.data_offsets[0], at + h.data_offsets[1]) }; };
  for (let l = 0; l < LAYERS; l++) {
    const base = `transformer.layers.${l}.self_attn/`, c = part(`${base}cache`), whole = new Float32Array(2 * ROOM * WIDE).fill(NaN), from = new Float32Array(c.data), long = Math.min(c.shape[2], ROOM);
    for (let k = 0; k < 2; k++) whole.set(from.subarray(k * c.shape[2] * WIDE, k * c.shape[2] * WIDE + long * WIDE), k * ROOM * WIDE);
    out[`state_${l * 3}`] = f32(whole, CACHE); out[`state_${l * 3 + 1}`] = f32(new Float32Array(0), [0]); out[`state_${l * 3 + 2}`] = { data: new BigInt64Array((part(`${base}step`) ?? part(`${base}offset`)).data), dims: [1] };
  }
  return out;
}

const noise = (n, spread) => Float32Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()) * spread);

/**
 * run(sha256, inputs, opts) → outputs by name; readVoice(name) → its file's bytes.
 * Returns speak(text, voice, { stopped() }) → its sound in pieces, each a Float32Array.
 */
export function createPocket(run, readVoice, { warmth = .7 } = {}) {
  const known = new Set(); let count = 0;
  const none = { sequence: f32(new Float32Array(0), [1, 0, LATENT]), text_embeddings: f32(new Float32Array(0), [1, 0, WIDE]) };
  const heard = async (voice) => { await run(MAIN, voiceState(await readVoice(voice)), { stream: `v-${voice}`, hold: true }); known.add(voice); };

  return async function* speak(text, voice, { stopped = () => false } = {}) {
    let words = String(text).replace(/\s+/g, ' ').trim(); if (!words) return; words = words[0].toUpperCase() + words.slice(1); if (/[\p{L}\p{N}]$/u.test(words)) words += '.';
    const ids = piecesOf(words), after = words.split(' ').length <= 4 ? 5 : 3, most = Math.ceil((ids.length / 3 + 2) * 12.5), me = `s${++count % 2}`;
    if (!known.has(voice)) await heard(voice);
    const read = (await run(READ, { token_ids: i64(ids, [1, ids.length]) })), t = Object.values(read)[0];
    const begin = () => run(MAIN, { ...none, text_embeddings: f32(t.data, [1, ids.length, WIDE]) }, { stream: me, keep: KEEP_MAIN, from: `v-${voice}` });
    try { await begin(); } catch (err) { if (err?.code !== 'NO_STREAM') throw err; await heard(voice); await begin(); } // it had been put away
    let last = new Float32Array(LATENT).fill(NaN), end = -1, waiting = [], given = 0, first = true;
    const sound = async () => {
      const x = new Float32Array(LATENT * waiting.length); waiting.forEach((w, i) => x.set(w, i * LATENT)); const n = waiting.length; waiting = [];
      const start = first ? Object.fromEntries(DECODER_STATE.map(([k, one, dims], i) => { const size = dims.reduce((a, b) => a * b, 1); return [`state_${i}`, { dims, data: k === 'f' ? new Float32Array(size) : k === 'b' ? new Uint8Array(size).fill(one) : new BigInt64Array(size) }]; })) : {};
      const out = await run(SOUND, { latent: f32(x, [1, n, LATENT]), ...start }, { stream: me, keep: KEEP_SOUND, fresh: first }); first = false; given += n;
      return Object.values(out)[0].data;
    };
    for (let i = 0; i < most && !stopped(); i++) {
      const out = await run(MAIN, { ...none, sequence: f32(last, [1, 1, LATENT]) }, { stream: me, keep: KEEP_MAIN }), [c, eos] = Object.values(out);
      if (eos.data[0] > -4 && end < 0) end = i; if (end >= 0 && i >= end + after) break;
      const x = noise(LATENT, Math.sqrt(warmth)), f = Object.values(await run(FLOW, { c: f32(c.data, c.dims), s: f32(Float32Array.of(0), [1, 1]), t: f32(Float32Array.of(1), [1, 1]), x: f32(x, [1, LATENT]) }))[0].data;
      last = x.map((v, k) => v + f[k]); waiting.push(last);
      // The first sound soon, the later ones in longer pieces, which cost less.
      if (waiting.length >= (given === 0 ? 2 : given < 8 ? 4 : 10)) yield await sound();
    }
    if (waiting.length && !stopped()) yield await sound();
  };
}
export const FRAME_SECONDS = FRAME / SPEECH_RATE;
