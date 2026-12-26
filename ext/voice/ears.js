// ears.js — what someone said, out of a microphone that is always on: where
// it begins, where it ends, and who it was for.
import { RATE } from './hear.js';

const BLOCK = 1024, EACH = BLOCK / RATE;

/**
 * Fed blocks of sound, it tells when someone speaks: onBegin(the blocks from
 * just before), onMore(block) while they do, onEnd(enough) after a pause of
 * `pause` seconds; `enough` is false for a click or a cough. The room's own
 * sound is learnt as it goes.
 */
export function createEars({ onBegin, onMore, onEnd }, { pause = .7, most = 60 } = {}) {
  let room = .004, before = [], blocks = 0, loud = 0, quiet = 0;
  return {
    hear(block) {
      let s = 0; for (const x of block) s += x * x; const v = Math.sqrt(s / block.length), speech = v > Math.max(room * 3, .008);
      if (!speech) room = room * .985 + v * .015;
      if (!blocks) {
        before.push(block); if (before.length > 9) before.shift();
        loud = speech ? loud + 1 : 0; if (loud >= 3) { blocks = before.length; quiet = 0; onBegin(before); before = []; }
        return v;
      }
      blocks++; onMore(block); if (speech) { quiet = 0; loud++; } else quiet++;
      if (quiet * EACH >= pause || blocks * EACH >= most) { const enough = loud >= 5; blocks = 0; loud = 0; onEnd(enough); }
      return v;
    },
    hearing: () => !!blocks,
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
