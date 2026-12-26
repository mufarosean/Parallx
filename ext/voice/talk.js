// talk.js — a conversation: it listens all the time, shows what it hears as
// it is said, sends what was meant for it to the chat, and reads the answer
// aloud while it is still being written, between its steps as well as after.
//
// It takes its turn when someone sounds done, not when they stop (turn.js).
// What is said after that, before it has begun to answer, is the rest of the
// same request and joins it. Begun with its button it takes everything said as
// said to it; begun by the Listen From the Start setting it waits for its
// name, and for a short while after it has spoken does not need it. Speaking
// over it stops it.

import { createEars, isEcho, understand } from './ears.js';
import { forTheEar } from './speak.js';
import { hangs } from './turn.js';

const OPEN_FOR = 12_000, MOST_WORDS = 90, TURN = 8 * 16_000;
/** Said when it has been quiet for a while at work, so nobody wonders whether it heard. */
const SIGNS = [['One moment.', 'On it.', 'Give me a second.'], ['Still on it.', 'Still working on that.', 'Nearly there, I think.', 'This one takes a little longer.']];
const FIRST_SIGN = 2_500, NEXT_SIGN = 12_000;

/**
 * deps: { openMic(onLevel, onBlock, opts), live (live.js), turns(sound) → 0..1 (turn.js), patience() → seconds,
 *   mouth, spoken() → [{ id, words }], run(command) → answer, show(text) (in the box, not sent),
 *   send(text, { joins: the words of the request it goes on from }), hold(words) → the id of the answer it could still stop, onState(state, level), trouble(message), reads() → 'spoken' | 'always' | 'never' }
 */
export function createTalk(deps) {
  let mic = null, named = false, openTill = 0, saying = '', turn = null, voice = null, words = [], hushed = false; // hushed: they stopped this answer; the rest of it stays unsaid
  const dropped = new Set(); let hushedAt = 0; // answers it stopped to hear more: what still comes of them is not for the ear
  let asked = null; // the request it is working on: { text, answered (it has begun to be answered aloud), at (when it was last heard from), signs }
  const state = () => (!mic ? 'off' : deps.mouth.speaking() ? 'speaking' : asked ? 'thinking' : 'listening');
  let told = '';
  /** Only when it shows: the level in tenths, not every block of sound. */
  const tell = (level = 0) => { const l = Math.round(level * 10) / 10, now = `${state()} ${l}`; if (now !== told) { told = now; deps.onState(state(), l); } };
  const isOpen = (over) => !named || Date.now() < openTill || !!over;

  /** Something to say, a sentence or more at a time. */
  function begin() {
    const m = deps.mouth.open(), mine = { said: 0, add(list) { for (const s of list.slice(mine.said)) { saying += `${s} `; m.add(s); } mine.said = Math.max(mine.said, list.length); tell(); }, say(s) { saying += `${s} `; m.add(s); tell(); }, end: () => m.end() };
    saying = ''; void m.done.then(() => { if (voice === mine) voice = null; if (!deps.mouth.speaking()) saying = ''; openTill = Date.now() + OPEN_FOR; tell(); });
    return mine;
  }
  const sayAll = (list) => { if (!list.length) return; if (voice) { for (const s of list) voice.say(s); return; } const v = begin(); v.add(list); v.end(); };
  const hush = () => { if (asked?.answered) hushed = true; voice = null; const was = deps.mouth.stop(); if (was) hushedAt = Date.now(); tell(); return was; };

  // While it works and says nothing: a word now and then.
  const signs = setInterval(() => {
    if (mic && !turn) tell();
    if (deps.mouth.speaking() || turn) { if (asked) asked.at = Date.now(); return; }
    if (!mic || !asked || asked.held || hushed || deps.reads() === 'never' || Date.now() - asked.at < (asked.signs || asked.answered ? NEXT_SIGN : FIRST_SIGN)) return;
    const from = SIGNS[asked.signs || asked.answered ? 1 : 0]; asked.signs++; asked.at = Date.now(); voice ??= begin(); voice.say(from[Math.floor(Math.random() * from.length)]); // the same breath the answer goes on in, so it is never cut off by it
  }, 250);

  /** Do what was said. True when it went to the chat. */
  async function meant(u, joins) {
    if (u.do === 'wake') { openTill = Date.now() + OPEN_FOR; sayAll(['Yes?']); return false; }
    if (u.do === 'command') { for (const id of u.ids) if ((await deps.run(id)) === true) return false; return meant(u.else, joins); }
    if (u.do !== 'say') return false;
    { const was = asked; hushed = false; voice = null; openTill = Math.max(openTill, Date.now() + 6_000); asked = { text: u.text.toLowerCase(), answered: false, at: Date.now(), signs: joins ? 1 : 0 }; tell(); try { await deps.send(u.text, { joins: joins ? was?.text : undefined }); } catch (err) { asked = null; deps.trouble(err?.message ?? String(err)); tell(); } }
    return true;
  }

  /** While someone speaks: what they have said so far, shown, and heard over its own voice. */
  function soFar(t, text) {
    if (turn !== t) return; t.text = text;
    const over = t.over || (deps.mouth.speaking() ? saying : ''); if (over && isEcho(text, over)) return;
    const u = understand(text, { spoken: words, open: isOpen(over) });
    if (deps.mouth.speaking() && u.do !== 'nothing' && text.split(/\s+/).length > 1) hush();
    if (u.do !== 'say') return;
    // They go on with what they asked: it stops at once, and hears them out.
    if (t.joins && !t.held && asked && !asked.answered) { t.held = deps.hold(asked.text); if (t.held) { asked.held = true; dropped.add(t.held); hush(); } }
    t.shown = true; deps.show(u.text);
  }
  /** Nothing came of it after all: the request goes on as it was. */
  const goOn = (t) => { if (t.held && asked?.held) { asked.held = false; asked.at = Date.now(); asked.answered = false; void Promise.resolve(deps.send('', { joins: asked.text })).catch((err) => deps.trouble(err?.message ?? String(err))); } };
  const ears = createEars({
    onBegin(blocks) {
      const t = turn = { over: deps.mouth.speaking() ? saying : '', shown: false, hears: null, text: '', sound: [...blocks], joins: !!asked && !asked.answered };
      void Promise.resolve(deps.spoken()).then((w) => { words = w ?? []; });
      t.hears = deps.live.begin((text) => soFar(t, text)); for (const b of blocks) t.hears.hear(b);
    },
    onMore(block) { if (!turn) return; turn.hears.hear(block); turn.sound.push(block); if (turn.sound.length * block.length > TURN + block.length) turn.sound.shift(); },
    async isDone() {
      const t = turn; if (!t) return true; const n = t.sound.reduce((a, b) => a + b.length, 0), all = new Float32Array(n); let at = 0; for (const b of t.sound) { all.set(b, at); at += b.length; }
      return (await deps.turns(all)) > .5;
    },
    holds: () => hangs(turn?.hears.raw?.() ?? turn?.text ?? ''),
    onEnd(enough) {
      const t = turn; turn = null; if (!t) return; if (!enough) { t.hears.drop(); if (t.shown) deps.show(''); goOn(t); return; }
      void t.hears.end({ paused: true, within: 350 }).then(async (text) => {
        if (!mic || !text || (t.over && isEcho(text, t.over))) { if (t.shown) deps.show(''); goOn(t); return; }
        const u = understand(text, { spoken: words, open: isOpen(t.over) });
        if (t.shown && u.do !== 'say') deps.show('');
        if (u.do !== 'nothing' && u.do !== 'command') hush();
        if (!(await meant(u, t.joins && !!asked && !asked.answered))) goOn(t);
      }).catch((err) => { goOn(t); deps.trouble(`It could not make out what you said: ${err?.message ?? err}`); });
    },
  }, { patience: deps.patience });

  let opening = null, ended = false;
  return {
    on: () => !!mic, state, hush,
    /** It was silenced within the last few seconds, by the very words that asked for quiet. */
    justHushed: () => Date.now() - hushedAt < 5_000,
    /** needsName: only what follows its name is for it. */
    async start({ needsName = false } = {}) {
      named = needsName; if (mic) return true; const mine = opening = {};
      try { const m = await deps.openMic(null, (block) => { const v = ears.hear(block); if (ears.hearing()) tell(Math.min(1, v * 8)); }, { forget: true }); if (opening !== mine || ended) { m.stop(); return !!mic; } mic = m; } catch (err) { deps.trouble(err); return false; }
      tell(); return true;
    },
    stop() { opening = null; mic?.stop(); mic = null; const t = turn; turn = null; t?.hears.drop(); if (t) goOn(t); asked = null; hush(); hushed = false; },
    dispose() { ended = true; clearInterval(signs); this.stop(); },
    /** The chat's answer, as far as it has got ({ to, parts }, api.chat.onDidWrite); `done` when that is all of it. */
    answer(a, done) {
      const how = deps.reads(), mine = !!asked && a.to.toLowerCase().trim().endsWith(asked.text.trim());
      if (dropped.has(a.id) || (asked && (!mine || asked.held))) return; // one it took back, to join with what came after
      if (asked && how === 'never' && a.parts.length) asked.answered = true;
      if (how === 'always' || (how === 'spoken' && mine)) {
        const list = a.parts.flatMap((p) => forTheEar(p.text, MOST_WORDS, !(p.whole || done)));
        if (list.length && !voice && !hushed) voice = begin();
        if (voice) { if (list.length > voice.said && asked) { asked.answered = true; asked.at = Date.now(); } voice.add(list); if (done) voice.end(); }
      }
      if (done) { asked = null; voice = null; hushed = false; tell(); }
    },
    /** Another tool has something to say (speech.say): said when a conversation is on. */
    say(text) { if (!mic && deps.reads() !== 'always') return false; if (asked) asked.at = Date.now(); sayAll(forTheEar(text)); return true; },
  };
}
