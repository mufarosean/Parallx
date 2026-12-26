// ears.js — what someone said, out of a microphone that is always on: where
// it begins, where it ends, and who it was for.
import { RATE } from './hear.js';

const BLOCK = 2048, EACH = BLOCK / RATE;

/**
 * Fed blocks of sound, it hands on each thing said: onSaid(sound). The room's
 * own sound is learnt as it goes. A pause of `pause` seconds ends it.
 */
export function createEars(onSaid, { pause = 1.0, most = 28 } = {}) {
  let room = .004, before = [], said = null, loud = 0, quiet = 0;
  return {
    hear(block) {
      let s = 0; for (const x of block) s += x * x; const v = Math.sqrt(s / block.length), speech = v > Math.max(room * 3, .008);
      if (!speech) room = room * .97 + v * .03;
      if (!said) {
        before.push(block); if (before.length > 5) before.shift();
        loud = speech ? loud + 1 : 0; if (loud >= 2) { said = before; before = []; quiet = 0; loud = 2; }
        return v;
      }
      said.push(block); if (speech) { quiet = 0; loud++; } else quiet++;
      if (quiet * EACH >= pause || said.length * EACH >= most) {
        const whole = said, enough = loud >= 3; said = null; loud = 0;
        if (enough) { const out = new Float32Array(whole.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of whole) { out.set(b, at); at += b.length; } onSaid(out); }
      }
      return v;
    },
    hearing: () => !!said,
  };
}

const plain = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
/** The name it answers to, as a listener may write it. */
const NAMES = /^(?:(?:hey|hi|ok|okay|hello)\s+)?(?:paral+[ae]x|paral+ac?ks?|paral+el[\s-]?x|para[\s-]?lacks?)\b[\s,.!?:]*/i;

/**
 * What to do with what was said. spoken: [{ id, words }] (commands.spoken);
 * open: it is in a conversation, so the name is not needed.
 * → { do: 'command', ids, else } | { do: 'say', text } | { do: 'wake' } | { do: 'nothing' }
 */
export function understand(heard, { spoken = [], open = false } = {}) {
  const text = String(heard ?? '').trim(); if (!plain(text)) return { do: 'nothing' };
  const called = NAMES.test(text), rest = called ? text.replace(NAMES, '') : text, bare = plain(rest);
  if (called && !bare) return { do: 'wake' };
  const other = called || open ? { do: 'say', text: rest[0].toUpperCase() + rest.slice(1) } : { do: 'nothing' };
  // A word that runs a command is taken only when it is all that was said, with or without the name.
  const ids = spoken.filter((c) => c.words.some((w) => plain(w) === bare)).map((c) => c.id);
  return ids.length ? { do: 'command', ids, else: other } : other;
}

/** Its own voice coming back through the microphone: most of what was heard is what it was saying. */
export function isEcho(heard, saying) {
  const h = plain(heard).split(' ').filter((w) => w.length > 2), s = new Set(plain(saying).split(' ')); return h.length > 2 && h.filter((w) => s.has(w)).length / h.length > .7;
}
