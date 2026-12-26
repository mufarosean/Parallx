// hear.js — speech to words, on this computer.
//
// Parakeet TDT 0.6B v3 (NVIDIA, CC BY 4.0) as three small models run by the
// app's own model runner (electron/modelBridge.cjs), on the processor so the
// graphics card stays the chat model's: sound to its spectrum, the spectrum
// to what was heard, and that to pieces of words, one after another. 25
// European languages, with punctuation. Nothing leaves the computer.

import { PIECES } from './parakeet-words.js';

const FROM = 'https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/14bad591109f9512ad41f964d38c55b3c5d4a67e/';
export const LISTENING = [
  { name: 'Parakeet, what was heard', url: `${FROM}encoder-model.int8.onnx`, sha256: '9aae7296cc0207f48dab8f983a8a359ec21cf7bdc224d0e70af1a817681cc441', bytes: 636386400 },
  { name: 'Parakeet, the words', url: `${FROM}decoder_joint-model.int8.onnx`, sha256: '4a4a463225c6fb65618ce2d26b4a38e825a372a170b7dcbc1cd23a3e6d6dc5b0', bytes: 23543873 },
  { name: 'Parakeet, the sound', url: `${FROM}nemo128.onnx`, sha256: '52a876971ab68a567d3654ae5790234601146ca2808381204e00fdc5b99a3c07', bytes: 138778 },
];
const [HEARD, WORDS, SOUND] = LISTENING.map((m) => m.sha256);
export const RATE = 16_000;
const BLANK = PIECES.length - 1, STATE = [2, 1, 640];

/** The words for these pieces. */
export const spell = (ids) => ids.map((i) => PIECES[i] ?? '').filter((p) => !/^<.*>$/.test(p)).join('').replace(/▁/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim();

const best = (a, from, to) => { let b = from; for (let i = from + 1; i < to; i++) if (a[i] > a[b]) b = i; return b - from; };

/** Where to cut a long recording: the quietest tenth of a second near the end of each half minute. */
export function cuts(sound, most = 28 * RATE) {
  const out = []; let from = 0; const w = RATE / 10;
  while (sound.length - from > most) {
    let at = from + most, low = Infinity;
    for (let i = from + most - 8 * RATE; i + w <= from + most; i += w) { let e = 0; for (let k = i; k < i + w; k++) e += sound[k] * sound[k]; if (e < low) { low = e; at = i + (w >> 1); } }
    out.push([from, at]); from = at;
  }
  out.push([from, sound.length]); return out;
}

/** run(sha256, inputs) → the model's outputs by name. */
export function createListener(run) {
  async function piece(sound, signal) {
    if (sound.length < RATE / 4) return { ids: [], at: [] };
    const mel = await run(SOUND, { waveforms: { data: sound, dims: [1, sound.length] }, waveforms_lens: { data: BigInt64Array.of(BigInt(sound.length)), dims: [1] } });
    const e = await run(HEARD, { audio_signal: mel.features, length: { data: BigInt64Array.from(mel.features_lens.data, (n) => BigInt(Math.round(n))), dims: [1] } });
    const heard = e.outputs.data, [, D, T] = e.outputs.dims, end = Math.min(T, Math.round(e.encoded_lengths.data[0]));
    let one = new Float32Array(1280), two = new Float32Array(1280), last = BLANK; const ids = [], at = [];
    for (let t = 0, here = 0; t < end;) {
      if (signal?.aborted) return { ids: [], at: [] };
      const frame = new Float32Array(D); for (let i = 0; i < D; i++) frame[i] = heard[i * T + t];
      const r = await run(WORDS, { encoder_outputs: { data: frame, dims: [1, D, 1] }, targets: { data: Int32Array.of(last), dims: [1, 1] }, target_length: { data: Int32Array.of(1), dims: [1] }, input_states_1: { data: one, dims: STATE }, input_states_2: { data: two, dims: STATE } });
      const out = r.outputs.data, id = best(out, 0, PIECES.length); let skip = best(out, PIECES.length, out.length);
      if (id !== BLANK) { ids.push(id); at.push(t); last = id; one = r.output_states_1.data; two = r.output_states_2.data; }
      // It must move on: after silence, and after more pieces in one moment than speech has.
      if (!skip && (id === BLANK || ++here > 8)) skip = 1;
      if (skip) { t += skip; here = 0; }
    }
    return { ids, at };
  }
  /** What was said in `sound` (16,000 samples a second, one channel). */
  const listen = async (sound, signal) => { const out = []; for (const [a, b] of cuts(sound)) out.push(spell((await piece(sound.slice(a, b), signal)).ids)); return out.filter(Boolean).join(' '); };
  /** The same, with when each piece of a word was said (`at`, in twelfths of a second) and whether a sentence ends there; `spell(from, to)`: the words of some of them. */
  listen.timed = async (sound) => {
    const ids = [], parts = []; for (const [a, b] of cuts(sound)) { const p = await piece(sound.slice(a, b)); p.ids.forEach((id, i) => { ids.push(id); parts.push({ at: a / 1280 + p.at[i], ends: /^[.?!]$/.test((PIECES[id] ?? '').replace(/▁/g, '')) }); }); }
    return { text: spell(ids), parts, spell: (from, to) => spell(ids.slice(from, to)) };
  };
  return listen;
}

/** The app's runner, kept to the processor, in a lane of its own (listening is never held up by speaking) and loaded for an hour after it was last used. */
export function appRunner(invoke, lane, threads = 0) {
  return async (sha256, inputs, opts = {}) => { const r = await invoke('models:run', sha256, inputs, { onProcessor: true, lane, threads, restMs: 3_600_000, ...opts }); if (!r?.ok) throw Object.assign(new Error(r?.error || 'The voice model did not answer.'), { code: r?.code }); return r.outputs; };
}
