// speak.js — text to speech, on this computer.
//
// Kokoro 82M (Apache 2.0) run by the app's own model runner on the processor,
// a sentence at a time: the first is heard while the next is made. What is
// read is made fit for the ear first: no code, no tables, no link addresses,
// numbers and money as they are said.

import { SOUNDS } from './sounds.js';

export const SPEAKING = [{ name: 'Kokoro, the voice', url: 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/onnx/model_quantized.onnx', sha256: 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478', bytes: 92361116 }];
export const SPEECH_RATE = 24_000;

/** An answer as it is read aloud: its words, without what only the eye can use. `most`: about how many words before the rest is left to the screen; `writing`: it is not finished. */
export function forTheEar(markdown, most = 90, writing = false) {
  let t = String(markdown ?? '').replace(/```[\s\S]*?(```|$)/g, '\n').replace(/^\s*\|.*\|\s*$/gm, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\[\^?\d+(?:\s*,\s*\d+)*\]/g, '').replace(/https?:\/\/\S+/g, 'a link').replace(/<[^>]+>/g, '')
    .replace(/^\s{0,3}#{1,6}\s*(.+?)\s*$/gm, '$1.').replace(/^\s*(?:[-*+]|\d+[.)])\s+(.+?)\s*$/gm, (_, l) => (/[.!?:;,]$/.test(l) ? l : `${l}.`)).replace(/[*_~`]{1,3}/g, '').replace(/^\s*>\s?/gm, '').replace(/\.{2,}/g, '…').replace(/[ \t]+/g, ' ').trim();
  const cutShort = /```|^\s*\|.*\|/m.test(String(markdown ?? ''));
  const all = sentences(t), out = []; let n = 0, left = false;
  // Still being written: its last sentence may not be whole yet.
  if (writing && !/[.!?…:]["”')\]]*$/.test(t)) all.pop();
  for (const s of all) { const w = s.split(/\s+/).length; if (n && n + w > most) { left = true; break; } out.push(s); n += w; }
  if (!writing && (left || (cutShort && out.length))) out.push('The rest is on the screen.');
  return out;
}

/** Cut at the ends of sentences; one too long to say in a breath, at its commas. */
export function sentences(text) {
  const out = [];
  for (const para of String(text).split(/\n+/)) for (const s of para.trim().split(/(?<=[.!?…]["”')\]]*)\s+/)) {
    let rest = s.trim(); while (rest.length > 260) { const at = Math.max(rest.lastIndexOf(', ', 240), rest.lastIndexOf('; ', 240)), k = at > 60 ? at + 1 : Math.max(rest.lastIndexOf(' ', 240), 60); out.push(rest.slice(0, k).trim()); rest = rest.slice(k).trim(); }
    if (/[\p{L}\p{N}]/u.test(rest)) out.push(rest);
  }
  return out;
}

const plural = (n, one, many = `${one}s`) => `${n} ${Number(n) === 1 ? one : many}`;
/** Numbers, money, times and short forms as they are said. */
export function asSaid(text) {
  return text.replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/\s*[—–]\s*/g, ', ')
    .replace(/\bDr\.(?= [A-Z])/g, 'Doctor').replace(/\bMr\./g, 'Mister').replace(/\bMrs\./g, 'Missus').replace(/\be\.g\./gi, 'for example').replace(/\bi\.e\./gi, 'that is').replace(/\betc\./gi, 'et cetera').replace(/\bvs\.?(?=\s)/gi, 'versus')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/([$£€])(\d+)(?:\.(\d{2}))?\b/g, (_, c, a, b) => { const [big, small] = { $: ['dollar', 'cent'], '£': ['pound', 'penny'], '€': ['euro', 'cent'] }[c]; return plural(a, big) + (b && +b ? ` and ${plural(+b, small, small === 'penny' ? 'pence' : undefined)}` : ''); })
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => (m === '00' ? `${h} o'clock` : m[0] === '0' ? `${h} oh ${m[1]}` : `${h} ${m}`))
    .replace(/\b(1[1-9]|20)(\d{2})\b(?![.,]?\d| (?:dollar|pound|euro))/g, (y, a, b) => (b === '00' ? (a === '20' ? '2000' : `${a} hundred`) : a === '20' && b[0] === '0' ? y : b[0] === '0' ? `${a} oh ${b[1]}` : `${a} ${b}`))
    .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${a} point ${b.split('').join(' ')}`).replace(/(\d)%/g, '$1 percent').replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();
}

/** run(sha256, inputs) → outputs; phonemize(text, language) → its sounds, as lines; voice: one of voices.js. */
export function createSpeaker(run, phonemize) {
  const rows = new Map();
  const styleOf = (voice, n) => {
    if (!rows.has(voice)) { const b = atob(voice.rows), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); rows.set(voice, new Int16Array(u.buffer)); }
    const at = 256 * Math.min(Math.max(n, 0), 509); return Float32Array.from(rows.get(voice).subarray(at, at + 256), (v) => v / 32767 * voice.peak);
  };
  /** One sentence as sound, 24,000 samples a second. */
  return async (sentence, voice, language = 'en-us', speed = 1) => {
    // The sound maker drops punctuation, which is the voice's phrasing: each run of words apart, the marks between kept.
    let sounds = ''; for (const p of asSaid(sentence).split(/(\s*[;:,.!?…"()]+\s*)/)) sounds += /^\s*[;:,.!?…"()]+\s*$/.test(p) ? p : p.trim() ? (await phonemize(p, language)).join(' ') : '';
    sounds = sounds.replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').trim();
    const ids = [...sounds].map((c) => SOUNDS[c]).filter((i) => i !== undefined).slice(0, 508); if (!ids.length) return new Float32Array(0);
    const all = [0, ...ids, 0];
    const out = await run(SPEAKING[0].sha256, { input_ids: { data: BigInt64Array.from(all, BigInt), dims: [1, all.length] }, style: { data: styleOf(voice, ids.length), dims: [1, 256] }, speed: { data: Float32Array.of(speed), dims: [1] } });
    return out.waveform.data;
  };
}

/** The opening of a sentence that can be said while the rest is made: to its first pause, when that is not at once nor near the end. */
export function firstBite(sentence) {
  const m = /^.{18,90}?[,;:]\s/.exec(sentence); return m && sentence.length - m[0].length > 25 ? [m[0].trim(), sentence.slice(m[0].length)] : [sentence];
}

/** Says sentences one after another, each made while the one before is heard. */
export function createMouth(make) {
  let over = null;
  const stop = () => { const was = !!over; over?.abort(); over = null; return was; };
  /** Begin speaking. { add(sentence), end(), done }: `done` resolves true when all was said, false when stopped. */
  function open() {
    stop(); const mine = over = new AbortController(), signal = mine.signal, ctx = new AudioContext({ sampleRate: SPEECH_RATE }), list = [];
    let at = 0, more = null, ended = false, first = true; const wake = () => { more?.(); more = null; };
    signal.addEventListener('abort', () => { wake(); void ctx.close().catch(() => {}); }, { once: true });
    const done = (async () => {
      try {
        for (;;) {
          while (!list.length && !ended && !signal.aborted) await new Promise((r) => { more = r; });
          if (signal.aborted) return false; if (!list.length) break;
          const sound = await make(list.shift()); if (signal.aborted) return false; if (!sound.length) continue;
          const b = ctx.createBuffer(1, sound.length, SPEECH_RATE); b.copyToChannel(sound, 0); const n = ctx.createBufferSource(); n.buffer = b; n.connect(ctx.destination);
          at = Math.max(at, ctx.currentTime + .02); n.start(at); at += b.duration + .08;
        }
        await new Promise((r) => { const t = setTimeout(r, Math.max(0, at - ctx.currentTime) * 1000); signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
        return !signal.aborted;
      } finally { if (over === mine) { over = null; void ctx.close().catch(() => {}); } }
    })();
    return { add(s) { list.push(...(first ? firstBite(s) : [s])); first = false; wake(); }, end() { ended = true; wake(); }, done };
  }
  return { open, say(sentences_) { const m = open(); for (const s of sentences_) m.add(s); m.end(); return m.done; }, stop, speaking: () => !!over };
}
