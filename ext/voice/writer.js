// writer.js — what someone says, written as they say it and put right as they
// go.
//
// Two listeners. The live one (live.js) writes each word at once, but hears no
// further than the word it is on, so talk that runs on becomes one endless
// sentence. The careful one (hear.js) hears whole stretches and knows where a
// sentence ends. At every small pause it goes over what was said since the
// last sentence it was sure of, and gives the words on screen their full
// stops, commas and capitals. Only those: a word once written is never
// swapped, added or taken away, even where the careful one heard it better,
// so what someone has read stays what they said.

import { RATE } from './hear.js';

/** A small pause; talk without one is gone over all the same after a while; a stretch longer than `LONG` has its finished sentences settled. */
const PAUSE = .4 * RATE, WHILE = 5 * RATE, LONG = 11 * RATE, TOO_LONG = 24 * RATE, FRAME = 1280;
const plain = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, '');
const wordsOf = (t) => t.split(/\s+/).filter(Boolean);
const glue = (...parts) => parts.filter(Boolean).join(' ');

/** Without the sounds people make while they think (um, uh, er; not ER), nor the commas around them. Those that mean something (mm-hmm, uh-huh, oh, ah) stay. */
export function withoutUms(text) {
  const UM = "(?:[Uu]+h*m+|[Uu]+h+|[Ee]+r+m*)(?![\\p{L}\\p{N}'’-])", at = "(?<![\\p{L}\\p{N}'’-])";
  return String(text)
    .replace(new RegExp(`(^|[.?!…]\\s+)(?:${UM}[,.…]*\\s*)+(\\p{L}?)`, 'gu'), (_, before, next) => before + next.toUpperCase()) // it began a sentence: the next word does
    .replace(new RegExp(`,?\\s*${at}${UM}(?:,?\\s+${UM})*(?=\\s*[.?!…])`, 'gu'), '')
    .replace(new RegExp(`,?\\s+${at}${UM}(?:,?\\s+${UM})*,?(?=\\s|$)`, 'gu'), '').trim();
}

const FIRST = /^([^\p{L}\p{N}]*)(\p{L})/u, MARKS = /[.,!?;:…"”)]*$/u, SHORT = /^(?:mr|mrs|ms|dr|st|vs|etc|[ap]\.m)\.$/i;
const capital = (w) => w.replace(FIRST, (_, a, l) => a + l.toUpperCase()), small = (w) => (/^I(?![\p{L}\p{N}])/u.test(w) ? w : w.replace(FIRST, (_, a, l) => a + l.toLowerCase()));
const isCapital = (w) => /^[^\p{L}\p{N}]*\p{Lu}/u.test(w), stops = (w) => /[.?!…]["”)]*$/u.test(w) && !SHORT.test(w), marksOf = (w) => (SHORT.test(w) ? '' : w.match(MARKS)[0]);

/** Which careful word each live word is (-1: none), and which of those are the same word. Words said after the careful ones were heard are nobody's. */
function pair(live, careful) {
  const l = live.map(plain), c = careful.map(plain), cost = Array.from({ length: l.length + 1 }, (_, i) => Array.from({ length: c.length + 1 }, (_, j) => (i ? 0 : j * 2)));
  const other = (i, j) => (l[i] === c[j] ? 0 : 3); // two words that differ cost less as a pair than as one lost and one added
  for (let i = 1; i <= l.length; i++) { cost[i][0] = i * 2; for (let j = 1; j <= c.length; j++) cost[i][j] = Math.min(cost[i - 1][j - 1] + other(i - 1, j - 1), cost[i - 1][j] + 2, cost[i][j - 1] + 2); }
  const at = Array(l.length).fill(-1); let same = 0;
  for (let i = l.length, j = c.length; i && j;) {
    if (cost[i][j] === cost[i - 1][j] + 2) i--; else if (cost[i][j] === cost[i - 1][j - 1] + other(i - 1, j - 1)) { i--; j--; at[i] = j; if (l[i] === c[j]) same++; } else j--;
  }
  return { at, same };
}

/** The live words with the careful listener's full stops, commas and capitals: every word stays the one that was written. */
export function punctuate(live, text) {
  const careful = wordsOf(text), { at, same } = pair(live, careful); if (same * 2 < Math.min(live.length, careful.length)) return live; // it heard something else: its marks are not for these words
  const out = [], end = at.findLastIndex((j) => j >= 0); let used = -1; // used: the last careful word whose marks were given
  live.forEach((word, i) => {
    if (i > end) { out.push(word); return; } // said since
    const j = at[i], same = j >= 0 && plain(word) === plain(careful[j]), before = i ? out[i - 1] : '';
    // The marks of the word heard here, and of any after it that the live listener wrote otherwise or not at all.
    let mark = ''; const to = i < end && at[i + 1] >= 0 ? at[i + 1] - 1 : i === end || same ? j : -1;
    for (let k = used + 1; k <= to; k++) mark = marksOf(careful[k]) || mark;
    used = Math.max(used, to);
    if (i === end && i < live.length - 1) { // it was the last word heard, and more was said: a full stop put at the pause holds only if a sentence begins there
      if (!isCapital(live[i + 1])) mark = mark.replace(/\.$/, ''); else if (stops(word) && !/[.?!…]/.test(mark)) mark = marksOf(word);
    }
    let w = (SHORT.test(word) ? word : word.replace(MARKS, '')) + (SHORT.test(word) ? mark.replace(/^\./, '') : mark);
    if (same) { if (!/\p{Lu}.*\p{Lu}/u.test(careful[j])) w = isCapital(careful[j]) ? capital(w) : small(w); } // us is not US
    else if (stops(before)) w = capital(w); else if (i && stops(live[i - 1])) w = small(w);
    out.push(w);
  });
  return out;
}

/** How many of the live words the first `n` careful ones stand for; -1 when the live ones are not yet past them. */
export function covers(live, careful, n) { const { at } = pair(live, careful), next = at.findIndex((j) => j >= n); return next < 0 ? -1 : next; }

/**
 * live: live.js. listen.timed(sound) → { text, parts: [{ text, at, ends }] }: the careful listener (hear.js),
 * or null when it is not here. begin(onWords) is live.js's own, so either can be used in its place.
 */
export function createWriter(live, listen) {
  function begin(onWords) {
    let chunks = [], base = 0, total = 0, from = 0, room = .004, quiet = 0, fresh = false, heardTo = 0, over = false, busy = null;
    let settled = '', done = 0, careful = ''; // settled: sentences no longer gone over, the first `done` live words; careful: how the careful listener heard what came after them
    const s = live.begin(() => show());
    const text = () => glue(settled, ...punctuate(wordsOf(s.words()).slice(done), careful));
    const show = () => { if (!over) onWords?.(withoutUms(text())); };
    const soundFrom = (at) => { while (chunks.length && base + chunks[0].length <= at) base += chunks.shift().length; const out = new Float32Array(total - base); let i = 0; for (const c of chunks) { out.set(c, i); i += c.length; } return out.subarray(at - base); };

    async function goOver(paused) {
      const to = total, start = from, r = await listen.timed(soundFrom(start)); heardTo = Math.max(heardTo, to); if (over === 'dropped' || !r.text) return;
      const all = wordsOf(s.words()).slice(done), heard = wordsOf(r.text), settle = (n) => { settled = glue(settled, ...punctuate(all, r.text).slice(0, n)); done += n; }; let last = -1;
      // Long enough: what has clearly ended is settled, and not heard again.
      if (to - start > LONG) for (let i = r.parts.length - 4; i >= 0; i--) if (r.parts[i].ends) { last = i; break; }
      const upto = last >= 0 ? covers(all, heard, wordsOf(r.spell(0, last + 1)).length) : -1;
      if (upto > 0) { settle(upto); from = start + Math.round((r.parts[last].at + r.parts[last + 1].at) / 2 * FRAME); careful = r.spell(last + 1); }
      else if (paused && to - start > TOO_LONG && quiet >= total - to) { settle(all.length); from = to; careful = ''; } else careful = r.text;
      show();
    }
    /** One at a time; what cannot be gone over stays as the live listener wrote it. */
    const pass = (paused) => { if (!listen || busy) return busy; busy = goOver(paused).catch(() => {}).finally(() => { busy = null; }); return busy; };

    return {
      hear(block) {
        if (over) return; s.hear(block); if (!listen) return; chunks.push(block); total += block.length;
        let e = 0; for (const x of block) e += x * x; const v = Math.sqrt(e / block.length), speech = v > Math.max(room * 3, .008); if (!speech) room = room * .985 + v * .015;
        if (speech) { quiet = 0; fresh = true; } else quiet += block.length;
        if (fresh && quiet >= PAUSE && !busy) { fresh = false; void pass(true); } else if (fresh && total - Math.max(heardTo, from) > WHILE && !busy) void pass(false);
      },
      words: () => withoutUms(text()),
      /** With the ums: someone who ends on one has more to say. */
      raw: text,
      /** No more is coming (`paused`: it ended in silence). All of it, gone over; `within`: milliseconds it may take for that. */
      async end({ paused = false, within = Infinity } = {}) {
        await s.end({ paused });
        if (listen) { const all = (async () => { await busy; if (fresh) { fresh = false; await pass(true); } })(); await (Number.isFinite(within) ? Promise.race([all, new Promise((r) => setTimeout(r, within))]) : all); }
        over = true; return withoutUms(text());
      },
      drop() { over = 'dropped'; s.drop(); },
    };
  }
  return { begin };
}
