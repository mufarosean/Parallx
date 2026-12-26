// talk.js — a conversation: it listens all the time, sends what was meant for
// it to the chat, and reads the answer aloud.
//
// Begun with its button it takes everything said as said to it. Begun by the
// Listen From the Start setting it waits for its name, and for a short while
// after it has spoken does not need it. Speaking over it stops it.

import { createEars, isEcho, understand } from './ears.js';
import { forTheEar } from './speak.js';

const OPEN_FOR = 12_000;

/**
 * deps: { openMic(onLevel, onBlock), listen(sound) → text, mouth, spoken() → [{ id, words }],
 *   run(command) → answer, send(text), onState(state, level), trouble(message), reads() → 'spoken' | 'always' | 'never' }
 */
export function createTalk(deps) {
  let mic = null, named = false, openTill = 0, waiting = 0, saying = '', line = Promise.resolve();
  const state = () => (!mic ? 'off' : deps.mouth.speaking() ? 'speaking' : waiting ? 'thinking' : 'listening');
  const tell = (level = 0) => deps.onState(state(), level);

  async function speak(list) {
    if (!list.length) return false;
    saying = list.join(' '); const done = deps.mouth.say(list); tell(); const all = await done; saying = ''; openTill = Date.now() + OPEN_FOR; tell(); return all;
  }
  async function meant(u) {
    if (u.do === 'wake') { openTill = Date.now() + OPEN_FOR; await speak(['Yes?']); return; }
    if (u.do === 'command') { for (const id of u.ids) if ((await deps.run(id)) === true) return; if (u.else.do !== 'nothing') await meant(u.else); return; }
    if (u.do === 'say') { waiting++; tell(); try { await deps.send(u.text); } catch (err) { waiting = 0; deps.trouble(err?.message ?? String(err)); tell(); } }
  }
  async function said(sound) {
    const over = deps.mouth.speaking() ? saying : '';
    let text = ''; try { text = await deps.listen(sound); } catch (err) { deps.trouble(`It could not make out what you said: ${err?.message ?? err}`); return; }
    if (!mic || !text || (over && isEcho(text, over))) return;
    const u = understand(text, { spoken: await deps.spoken(), open: !named || Date.now() < openTill || !!over });
    if (u.do !== 'nothing' && u.do !== 'command') deps.mouth.stop();
    await meant(u);
  }

  return {
    on: () => !!mic, state,
    /** needsName: only what follows its name is for it. */
    async start({ needsName = false } = {}) {
      named = needsName; if (mic) return true;
      const ears = createEars((sound) => { line = line.then(() => said(sound)).catch(() => {}); });
      try { mic = await deps.openMic(null, (block) => { const v = ears.hear(block); if (ears.hearing()) tell(Math.min(1, v * 8)); }); } catch (err) { deps.trouble(err); return false; }
      tell(); return true;
    },
    stop() { mic?.stop(); mic = null; waiting = 0; deps.mouth.stop(); tell(); },
    /** Stop speaking, go on listening. */
    hush() { deps.mouth.stop(); tell(); },
    /** The chat finished an answer. */
    answered(text) { const mine = waiting > 0; waiting = 0; tell(); const how = deps.reads(); if (how === 'always' || (how === 'spoken' && mine)) void speak(forTheEar(text)); },
    /** Another tool has something to say (speech.say): said when a conversation is on. */
    say(text) { if (!mic && deps.reads() !== 'always') return false; void speak(forTheEar(text)); return true; },
  };
}
