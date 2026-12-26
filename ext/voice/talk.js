// talk.js — a conversation: it listens all the time, shows what it hears as
// it is said, sends what was meant for it to the chat, and reads the answer
// aloud while it is still being written.
//
// Begun with its button it takes everything said as said to it. Begun by the
// Listen From the Start setting it waits for its name, and for a short while
// after it has spoken does not need it. Speaking over it stops it.

import { createEars, isEcho, understand } from './ears.js';
import { forTheEar } from './speak.js';

const OPEN_FOR = 12_000, MOST_WORDS = 90;

/**
 * deps: { openMic(onLevel, onBlock, opts), live (live.js), mouth, spoken() → [{ id, words }],
 *   run(command) → answer, show(text) (in the box, not sent), send(text), onState(state, level),
 *   trouble(message), reads() → 'spoken' | 'always' | 'never' }
 */
export function createTalk(deps) {
  let mic = null, named = false, openTill = 0, waiting = 0, saying = '', turn = null, voice = null, words = [], hushed = false; // hushed: he stopped this answer; the rest of it stays unsaid
  const state = () => (!mic ? 'off' : deps.mouth.speaking() ? 'speaking' : waiting ? 'thinking' : 'listening');
  let told = '';
  /** Only when it shows: the level in tenths, not every block of sound. */
  const tell = (level = 0) => { const l = Math.round(level * 10) / 10, now = `${state()} ${l}`; if (now !== told) { told = now; deps.onState(state(), l); } };
  const isOpen = (over) => !named || Date.now() < openTill || !!over;

  /** Something to say, a sentence or more at a time. */
  function begin() {
    saying = ''; const m = deps.mouth.open(), mine = { said: 0, add(list) { for (const s of list.slice(mine.said)) { saying += `${s} `; m.add(s); } mine.said = Math.max(mine.said, list.length); tell(); }, end: () => m.end() };
    void m.done.then(() => { if (voice === mine) voice = null; if (!deps.mouth.speaking()) saying = ''; openTill = Date.now() + OPEN_FOR; tell(); });
    return mine;
  }
  const sayAll = (list) => { if (!list.length) return; const v = begin(); v.add(list); v.end(); };
  const hush = () => { if (voice?.answer) hushed = true; voice = null; const was = deps.mouth.stop(); tell(); return was; };

  async function meant(u) {
    if (u.do === 'wake') { openTill = Date.now() + OPEN_FOR; sayAll(['Yes?']); return; }
    if (u.do === 'command') { for (const id of u.ids) if ((await deps.run(id)) === true) return; if (u.else.do !== 'nothing') await meant(u.else); return; }
    if (u.do === 'say') { waiting++; tell(); try { await deps.send(u.text); } catch (err) { waiting = 0; deps.trouble(err?.message ?? String(err)); tell(); } }
  }

  /** While someone speaks: what they have said so far, shown, and heard over its own voice. */
  function soFar(t, text) {
    if (turn !== t) return;
    const over = t.over || (deps.mouth.speaking() ? saying : ''); if (over && isEcho(text, over)) return;
    const u = understand(text, { spoken: words, open: isOpen(over) });
    if (deps.mouth.speaking() && u.do !== 'nothing' && text.split(/\s+/).length > 1) hush();
    if (u.do === 'say') { t.shown = true; deps.show(u.text); }
  }
  const ears = createEars({
    onBegin(blocks) {
      const t = turn = { over: deps.mouth.speaking() ? saying : '', shown: false, hears: null };
      void Promise.resolve(deps.spoken()).then((w) => { words = w ?? []; });
      t.hears = deps.live.begin((text) => soFar(t, text)); for (const b of blocks) t.hears.hear(b);
    },
    onMore(block) { turn?.hears.hear(block); },
    onEnd(enough) {
      const t = turn; turn = null; if (!t) return; if (!enough) { t.hears.drop(); if (t.shown) deps.show(''); return; }
      void t.hears.end({ paused: true }).then(async (text) => {
        if (!mic || !text || (t.over && isEcho(text, t.over))) { if (t.shown) deps.show(''); return; }
        const u = understand(text, { spoken: words, open: isOpen(t.over) });
        if (t.shown && u.do !== 'say') deps.show('');
        if (u.do !== 'nothing' && u.do !== 'command') hush();
        await meant(u);
      }).catch((err) => deps.trouble(`It could not make out what you said: ${err?.message ?? err}`));
    },
  });

  return {
    on: () => !!mic, state, hush,
    /** needsName: only what follows its name is for it. */
    async start({ needsName = false } = {}) {
      named = needsName; if (mic) return true;
      try { mic = await deps.openMic(null, (block) => { const v = ears.hear(block); if (ears.hearing()) tell(Math.min(1, v * 8)); }, { forget: true }); } catch (err) { deps.trouble(err); return false; }
      tell(); return true;
    },
    stop() { mic?.stop(); mic = null; waiting = 0; turn?.hears.drop(); turn = null; hush(); },
    /** The chat's answer, as far as it has got; `done` when that is all of it. */
    answer(text, done) {
      const how = deps.reads(), wanted = how === 'always' || (how === 'spoken' && waiting > 0);
      if (wanted) { const list = forTheEar(text, MOST_WORDS, !done); if (list.length && !voice?.answer && !hushed) { voice = begin(); voice.answer = true; } if (voice?.answer) { voice.add(list); if (done) voice.end(); } }
      if (done) { waiting = 0; hushed = false; tell(); }
    },
    /** Another tool has something to say (speech.say): said when a conversation is on. */
    say(text) { if (!mic && deps.reads() !== 'always') return false; sayAll(forTheEar(text)); return true; },
  };
}
