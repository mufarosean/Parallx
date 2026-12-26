// turn.js — whether someone has finished, or only stopped to think.
//
// Silence alone cannot tell. Smart Turn v3.2 (pipecat, BSD 2-Clause, 9 MB)
// listens to how it was said, the fall of a voice that is done against one
// that hangs, in a fortieth of a second on the processor. What the words
// themselves leave open ("and…", "to the…") is held open too.

import { createMel } from './spectrum.js';

export const TURNS = [{ name: 'The sense of when you are done', url: 'https://huggingface.co/pipecat-ai/smart-turn-v3/resolve/f766f81d3cfdf7737ac64aad813d91bbfd56bf93/smart-turn-v3.2-cpu.onnx', sha256: '2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f', bytes: 8679182 }];
const LONG = 128_000, FRAMES = 800, BANDS = 80;

/** The last eight seconds of a turn as the model hears them (Whisper's spectrum, on sound brought to one loudness). */
export function turnFeatures(sound) {
  const x = new Float64Array(LONG); const from = Math.max(0, sound.length - LONG), at = Math.max(0, LONG - sound.length); for (let i = from; i < sound.length; i++) x[at + i - from] = sound[i];
  let mean = 0; for (const v of x) mean += v; mean /= LONG; let vary = 0; for (const v of x) vary += (v - mean) ** 2; const by = 1 / Math.sqrt(vary / LONG + 1e-7);
  const wide = new Float64Array(LONG + 400); for (let i = 0; i < LONG; i++) wide[200 + i] = (x[i] - mean) * by; for (let i = 0; i < 200; i++) { wide[199 - i] = wide[201 + i]; wide[200 + LONG + i] = wide[198 + LONG - i]; }
  const mel = createMel(BANDS), out = new Float32Array(BANDS * FRAMES); let top = -Infinity;
  for (let t = 0; t < FRAMES; t++) { const f = mel(wide, t * 160); for (let b = 0; b < BANDS; b++) { const v = Math.log10(Math.max(f[b], 1e-10)); out[b * FRAMES + t] = v; if (v > top) top = v; } }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], top - 8) + 4) / 4;
  return out;
}

/** run(sha256, inputs) → a function: how sure it is, 0 to 1, that this sound is a finished turn. */
export const createTurns = (run) => async (sound) => Object.values(await run(TURNS[0].sha256, { input_features: { data: turnFeatures(sound), dims: [1, BANDS, FRAMES] } }))[0].data[0];

/** What was said cannot end here: more is on its way. */
export const hangs = (text) => /(?:\b(?:and|or|but|because|the|a|an|to|of|for|with|my|your|our|their|which|if|when|than|from|into|about|also|then|maybe|um+|uh+|er+|erm|hmm+)|,|…)[\s.…-]*$/i.test(String(text).trim());
