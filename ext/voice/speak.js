// speak.js — an answer made fit for the ear, and said (pocket.js makes the
// sound): no code, no tables, no link addresses, numbers and money as they are
// said, each sentence heard while the next is made.

import { SPEECH_RATE } from './pocket.js';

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
  return text.replace(/\b(a|an|the|your|my|of) ([$£€])(\d[\d,]*)(?= [a-z])/gi, (_, w, c, n) => `${w} ${n} ${{ $: 'dollar', '£': 'pound', '€': 'euro' }[c]}`).replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/\s*[—–]\s*/g, ', ')
    .replace(/\bDr\.(?= [A-Z])/g, 'Doctor').replace(/\bMr\./g, 'Mister').replace(/\bMrs\./g, 'Missus').replace(/\be\.g\./gi, 'for example').replace(/\bi\.e\./gi, 'that is').replace(/\betc\./gi, 'et cetera').replace(/\bvs\.?(?=\s)/gi, 'versus')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/([$£€])(\d+)(?:\.(\d{2}))?\b/g, (_, c, a, b) => { const [big, small] = { $: ['dollar', 'cent'], '£': ['pound', 'penny'], '€': ['euro', 'cent'] }[c]; return plural(a, big) + (b && +b ? ` and ${plural(+b, small, small === 'penny' ? 'pence' : undefined)}` : ''); })
    .replace(/\b(\d{1,2}):00\s*([ap])\.?m\b\.?/gi, (_, h, x) => `${h} ${x.toUpperCase()}M`)
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => (m === '00' ? `${h} o'clock` : m[0] === '0' ? `${h} oh ${m[1]}` : `${h} ${m}`))
    .replace(/\b(1[1-9]|20)(\d{2})\b(?![.,]?\d| (?:dollar|pound|euro))/g, (y, a, b) => (b === '00' ? (a === '20' ? '2000' : `${a} hundred`) : a === '20' && b[0] === '0' ? y : b[0] === '0' ? `${a} oh ${b[1]}` : `${a} ${b}`))
    .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${a} point ${b.split('').join(' ')}`).replace(/(\d)%/g, '$1 percent').replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();
}

/** Says sentences one after another, each made while the one before is heard. make(sentence, stopped) → its sound in pieces, as they are made. */
/** The sentences that are ready, as one breath: said together they carry one melody across, where each made alone starts over. */
export function nextBreath(list, most = 32) {
  let out = list.shift(), n = out.split(/\s+/).length;
  while (list.length && n + list[0].split(/\s+/).length <= most) { const s = list.shift(); out += ` ${s}`; n += s.split(/\s+/).length; }
  return out;
}

/** A sentence's pieces: as they are made when that is quicker than hearing them, else all at once, so it never stops in the middle of a word. */
export function createPieces(make) {
  let pace = Infinity; // seconds of sound made in a second
  return async function* (sentence, stopped) {
    const from = performance.now(), whole = pace < 1.15, held = []; let n = 0;
    for await (const s of make(sentence, stopped)) { n += s.length; if (whole) held.push(s); else yield s; }
    if (n > SPEECH_RATE && !stopped()) pace = n / SPEECH_RATE / ((performance.now() - from) / 1000);
    if (whole && !stopped()) yield* held;
  };
}

export function createMouth(make) {
  const pieces = createPieces(make); let over = null;
  const stop = () => { const was = !!over; over?.abort(); over = null; return was; };
  /** Begin speaking. { add(sentence), end(), done }: `done` resolves true when all was said, false when stopped. */
  function open() {
    stop(); const mine = over = new AbortController(), signal = mine.signal, ctx = new AudioContext({ sampleRate: SPEECH_RATE }), list = [];
    let at = 0, more = null, ended = false, making = false; mine.busy = () => making || list.length > 0 || ctx.currentTime < at; const wake = () => { more?.(); more = null; };
    signal.addEventListener('abort', () => { wake(); void ctx.close().catch(() => {}); }, { once: true });
    const done = (async () => {
      try {
        for (;;) {
          while (!list.length && !ended && !signal.aborted) await new Promise((r) => { more = r; });
          if (signal.aborted) return false; if (!list.length) break;
          let any = false; making = true;
          for await (const sound of pieces(nextBreath(list), () => signal.aborted)) {
            if (signal.aborted) return false; if (!sound.length) continue;
            const b = ctx.createBuffer(1, sound.length, SPEECH_RATE); b.copyToChannel(sound, 0); const n = ctx.createBufferSource(); n.buffer = b; n.connect(ctx.destination);
            // A piece made late begins now; the first has a little room, so the next is never waited for in the middle of a word.
            at = Math.max(at, ctx.currentTime + (any ? .02 : .06)); n.start(at); at += b.duration; any = true;
          }
          at += .12; making = false;
        }
        await new Promise((r) => { const t = setTimeout(r, Math.max(0, at - ctx.currentTime) * 1000); signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
        return !signal.aborted;
      } finally { if (over === mine) { over = null; void ctx.close().catch(() => {}); } }
    })();
    return { add(s) { list.push(s); wake(); }, end() { ended = true; wake(); }, done };
  }
  return { open, say(sentences_) { const m = open(); for (const s of sentences_) m.add(s); m.end(); return m.done; }, stop, /** Being heard now, or about to be: not merely waiting for more to say. */ speaking: () => !!over?.busy() };
}
