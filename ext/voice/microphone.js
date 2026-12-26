// microphone.js — the sound from the microphone, as numbers, while it is on.
import { RATE } from './hear.js';

/** Turn it on. onLevel(0..1) as it hears; `onBlock` gets each block as it comes; `forget`: none is kept. Resolves { sound(), stop() }. */
export async function openMicrophone(onLevel, onBlock, { forget = false } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext({ sampleRate: RATE }), source = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(1024, 1, 1), chunks = []; let n = 0, loud = 0, quiet = Infinity;
  tap.onaudioprocess = (e) => { const c = e.inputBuffer.getChannelData(0); const own = new Float32Array(c); if (!forget) chunks.push(own); onBlock?.(own); n += c.length; let s = 0; for (const x of c) s += x * x; const v = Math.sqrt(s / c.length); quiet = Math.min(quiet, Math.max(v, 1e-4)); if (v > Math.max(quiet * 3, .006)) loud++; onLevel?.(Math.min(1, v * 8)); };
  source.connect(tap); tap.connect(ctx.destination); await ctx.resume();
  return {
    seconds: () => n / RATE,
    /** Something above the room's own sound was heard for a third of a second: a guess at words before that is a guess at noise. */
    spoken: () => loud > 4,
    sound() { const out = new Float32Array(n); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; } return out; },
    stop() { tap.onaudioprocess = null; source.disconnect(); tap.disconnect(); for (const t of stream.getTracks()) t.stop(); void ctx.close(); },
  };
}

/** Why the microphone did not open, for the person. */
export const microphoneTrouble = (err) => (/NotFound/.test(err?.name) ? 'No microphone was found. Plug one in and try again.' : /NotAllowed/.test(err?.name) ? 'Parallx may not use the microphone. Allow it in Windows Settings, Privacy, Microphone.' : `The microphone did not open: ${err?.message ?? err}`);
