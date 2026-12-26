// writer.js — what someone says, written as they say it and put right as they
// go.
//
// Two listeners. The live one (live.js) writes each word at once, but hears no
// further than the word it is on, so talk that runs on becomes one endless
// sentence. The careful one (hear.js) hears whole stretches and knows where a
// sentence ends. At every small pause it goes over what was said since the
// last sentence it was sure of: its words take the live ones' place, with
// their full stops and commas, and the live ones carry on after them.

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

/** How many of the live words `text` stands for: more than there are, when the last ones are still on their way. */
export function covers(text, live) {
  const c = wordsOf(text).map(plain), l = live.map(plain), n = c.length; if (!n) return 0;
  const near = (list, want, ok) => { let at = -1; for (let k = 1; k <= list.length; k++) if (ok(k) && (at < 0 || Math.abs(k - want) < Math.abs(at - want))) at = k; return at; };
  const same = (a, i, b, j) => a[i] !== undefined && a[i] === b[j];
  for (const deep of [true, false]) {
    const k = near(l, n, (k) => same(l, k - 1, c, n - 1) && (!deep || n < 2 || same(l, k - 2, c, n - 2))); if (k > 0 && Math.abs(k - n) <= 6) return k;
    const p = near(c, l.length, (p) => same(c, p - 1, l, l.length - 1) && (!deep || l.length < 2 || same(c, p - 2, l, l.length - 2))); if (p > 0 && Math.abs(p - l.length) <= 6) return l.length + n - p;
  }
  return n;
}

/**
 * live: live.js. listen.timed(sound) → { text, parts: [{ text, at, ends }] }: the careful listener (hear.js),
 * or null when it is not here. begin(onWords) is live.js's own, so either can be used in its place.
 */
export function createWriter(live, listen) {
  function begin(onWords) {
    let chunks = [], base = 0, total = 0, from = 0, room = .004, quiet = 0, fresh = false, heardTo = 0, over = false, busy = null;
    let settled = '', done = 0, fixed = null; // settled: sentences no longer gone over, standing for the first `done` live words; fixed: { text, upto }, what came after them, gone over
    const s = live.begin(() => show());
    const text = () => { const tail = wordsOf(s.words()).slice(fixed?.upto ?? done), f = fixed?.text ?? ''; return glue(settled, tail.length && !/^(?!I\b)\p{Lu}/u.test(tail[0]) ? f.replace(/\.$/, '') : f, ...tail); }; // a full stop it put at a pause, and the next word goes on small: it was not the end
    const show = () => { if (!over) onWords?.(withoutUms(text())); };
    const soundFrom = (at) => { while (chunks.length && base + chunks[0].length <= at) base += chunks.shift().length; const out = new Float32Array(total - base); let i = 0; for (const c of chunks) { out.set(c, i); i += c.length; } return out.subarray(at - base); };

    async function goOver(paused) {
      const to = total, start = from, r = await listen.timed(soundFrom(start)); heardTo = Math.max(heardTo, to); if (over === 'dropped' || !r.text) return;
      const all = wordsOf(s.words()).slice(done); let last = -1;
      // Long enough: what has clearly ended is settled, and not heard again.
      if (to - start > LONG) for (let i = r.parts.length - 4; i >= 0; i--) if (r.parts[i].ends) { last = i; break; }
      if (last >= 0) {
        const first = r.spell(0, last + 1), upto = covers(first, all); settled = glue(settled, first); done += upto;
        from = start + Math.round((r.parts[last].at + r.parts[last + 1].at) / 2 * FRAME); const rest = r.spell(last + 1); fixed = { text: rest, upto: done + covers(rest, all.slice(upto)) };
      } else if (paused && to - start > TOO_LONG) { settled = glue(settled, r.text.replace(/\.$/, '')); done += covers(r.text, all); from = to; fixed = null; } else fixed = { text: r.text, upto: done + covers(r.text, all) };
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
