// voiceTalk.test.ts — Voice in a conversation: what is read aloud (ext/voice/speak.js) and who was meant (ext/voice/ears.js).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { asSaid, createPieces, forTheEar, nextBreath, sentences } from '../../ext/voice/speak.js';
// @ts-expect-error a plain-JS extension module
import { createEars, isEcho, understand } from '../../ext/voice/ears.js';
// @ts-expect-error a plain-JS extension module
import { POCKET, createPocket, piecesOf } from '../../ext/voice/pocket.js';
// @ts-expect-error a plain-JS extension module
import { hangs } from '../../ext/voice/turn.js';
// @ts-expect-error a plain-JS extension module
import { covers, createWriter, punctuate, withoutUms } from '../../ext/voice/writer.js';
// @ts-expect-error a plain-JS extension module
import { createTalk } from '../../ext/voice/talk.js';
// @ts-expect-error a plain-JS extension module
import { createSpectrum } from '../../ext/voice/spectrum.js';
// @ts-expect-error a plain-JS extension module
import { STREAMING, createLive } from '../../ext/voice/live.js';
// @ts-expect-error a plain-JS extension module
import { PIECES } from '../../ext/voice/nemotron-words.js';

describe('forTheEar', () => {
  it('reads the words and leaves out what only the eye can use', () => {
    expect(forTheEar('## Plan\n\n**Two** things [here](https://x.y) [1]:\n\n- First\n- Second')).toEqual(['Plan.', 'Two things here :', 'First.', 'Second.']);
  });
  it('says when the rest is on the screen', () => {
    expect(forTheEar('Here it is:\n\n```js\nlet a;\n```')).toEqual(['Here it is:', 'The rest is on the screen.']);
    expect(forTheEar(Array(40).fill('Five words in this one.').join(' '), 20)).toHaveLength(5);
  });
});
describe('an answer still being written', () => {
  it('holds back a sentence that is not whole, and does not talk of the screen yet', () => {
    expect(forTheEar('It is done. I also mov', 90, true)).toEqual(['It is done.']); expect(forTheEar('It is done.', 90, true)).toEqual(['It is done.']);
    expect(forTheEar('Here:\n\n```js\nlet', 90, true)).toEqual(['Here:']);
  });
});
describe('sentences', () => {
  it('does not cut inside a number or a file name', () => { expect(sentences('It is 3.5 percent. Open notes.md now!')).toEqual(['It is 3.5 percent.', 'Open notes.md now!']); });
  it('cuts a very long one at a comma, and loses nothing', () => { const long = `${'some words that go on, '.repeat(30)}end.`; const s = sentences(long); expect(s.every((x: string) => x.length <= 260)).toBe(true); expect(s.join(' ')).toBe(long); });
});
describe('asSaid', () => {
  it.each([['$1,250.50 due', '1250 dollars and 50 cents due'], ['at 14:05', 'at 14 oh 5'], ['in 1998 and 2027', 'in 19 98 and 20 27'], ['up 3.5%', 'up 3 point 5 percent'], ['Dr. Who', 'Doctor Who']])('%s', (a, b) => { expect(asSaid(a)).toBe(b); });
});

describe('createEars', () => {
  const noise = (v: number) => new Float32Array(1024).fill(v);
  const rig = (done = true, patience = 4) => { const on = { onBegin: vi.fn(), onMore: vi.fn(), onEnd: vi.fn(), isDone: vi.fn(async () => done), holds: vi.fn(() => false) }; const e = createEars(on, { patience: () => patience }); return { on, feed: async (v: number, n: number) => { for (let i = 0; i < n; i++) { e.hear(noise(v)); await Promise.resolve(); await Promise.resolve(); } } }; };
  it('begins with what came just before, goes on while they speak, and ends soon once they sound done', async () => {
    const r = rig(); await r.feed(.002, 20); expect(r.on.onBegin).not.toHaveBeenCalled(); await r.feed(.1, 10);
    expect(r.on.onBegin).toHaveBeenCalledOnce(); expect(r.on.onBegin.mock.calls[0][0].length).toBe(9); expect(r.on.onMore).toHaveBeenCalledTimes(7); expect(r.on.onEnd).not.toHaveBeenCalled();
    await r.feed(.002, 9); expect(r.on.onEnd).toHaveBeenCalledWith(true);
  });
  it('waits through a pause to think, and takes what follows as the same turn', async () => {
    const r = rig(false); await r.feed(.002, 10); await r.feed(.1, 10); await r.feed(.002, 40); expect(r.on.onEnd).not.toHaveBeenCalled(); await r.feed(.1, 10); expect(r.on.onBegin).toHaveBeenCalledOnce();
    await r.feed(.002, 61); expect(r.on.onEnd).not.toHaveBeenCalled(); await r.feed(.002, 3); expect(r.on.onEnd).toHaveBeenCalledOnce();
  });
  it('holds on when the words cannot end there, however done it sounded', async () => { const r = rig(true, 2); r.on.holds.mockReturnValue(true); await r.feed(.1, 10); await r.feed(.002, 20); expect(r.on.onEnd).not.toHaveBeenCalled(); await r.feed(.002, 14); expect(r.on.onEnd).toHaveBeenCalledOnce(); });
  it('says a cough was not enough', async () => { const r = rig(); await r.feed(.3, 3); await r.feed(.002, 20); expect(r.on.onEnd).toHaveBeenCalledWith(false); });
  it('learns a noisy room', async () => { const r = rig(); await r.feed(.0075, 600); await r.feed(.012, 80); expect(r.on.onBegin).not.toHaveBeenCalled(); });
});

describe('hangs', () => {
  it.each(['Add a task to', 'Move it and', 'Um', 'I want the', 'Open the planner,'])('"%s" is not the end', (t) => expect(hangs(t)).toBe(true));
  it.each(['Turn it on', 'What time is it?', 'Do that', 'I think so'])('"%s" can be', (t) => expect(hangs(t)).toBe(false));
});

describe('understand', () => {
  const spoken = [{ id: 'a.stop', words: ['stop', 'stop it'] }, { id: 'a.yes', words: ['yes'] }];
  it('does nothing for talk that is not meant for it', () => { expect(understand('I told her to stop by later.', { spoken })).toEqual({ do: 'nothing' }); });
  it.each(['Parallax, add a task.', 'Hey Parallel X add a task.', 'parallacks, add a task.'])('knows its name: %s', (t) => { expect(understand(t, { spoken })).toMatchObject({ do: 'say', text: 'Add a task.' }); });
  it('wakes on its name alone', () => { expect(understand('Parallax.')).toEqual({ do: 'wake' }); });
  it('takes a bare word for its command, and hands it on when the command had nothing to do', () => {
    expect(understand('Stop!', { spoken })).toEqual({ do: 'command', ids: ['a.stop'], else: { do: 'nothing' } });
    expect(understand('Yes.', { spoken, open: true })).toEqual({ do: 'command', ids: ['a.yes'], else: { do: 'say', text: 'Yes.' } });
  });
});
it('isEcho knows its own voice', () => { expect(isEcho('I added the task for Friday', 'Done. I added the task for Friday.')).toBe(true); expect(isEcho('stop that please now', 'Done. I added the task.')).toBe(false); });

describe('createSpectrum', () => {
  const tone = (hz: number, n = 16_000) => Float32Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * hz * i / 16_000));
  it('gives a frame each hundredth of a second, the same however the sound is cut', () => {
    const whole = createSpectrum()(tone(440)); expect(whole.length).toBe(99); const cut = createSpectrum(), t = tone(440), parts = [cut(t.subarray(0, 1000)), cut(t.subarray(1000, 1003)), cut(t.subarray(1003))].flat();
    expect(parts.length).toBe(whole.length); expect(Math.max(...parts[50].map((v: number, i: number) => Math.abs(v - whole[50][i])))).toBeLessThan(1e-4);
  });
  it('hears a higher tone in a higher band', () => { const at = (hz: number) => { const f = createSpectrum()(tone(hz))[40]; return f.indexOf(Math.max(...f)); }; expect(at(200)).toBeLessThan(at(1000)); expect(at(1000)).toBeLessThan(at(4000)); });
});

describe('createLive', () => {
  it('writes words as they come and starts each stream afresh, keeping what it remembers with the model', async () => {
    const [HEAR, WORDS] = STREAMING.map((m: { sha256: string }) => m.sha256); const pieces = ['▁th', '▁a'].map((p) => PIECES.indexOf(p)); let n = 0;
    const run = vi.fn(async (sha: string, _in: object, _o?: { fresh?: boolean; stream?: string }) => {
      if (sha === HEAR) return { outputs: { data: new Float32Array(1024), dims: [1, 1024, 1] } };
      if (sha === WORDS) return { outputs: { data: new Float32Array(640), dims: [1, 640, 1] }, states: { data: new Float32Array(1280) }, 162: { data: new Float32Array(1280) } };
      const c = new Float32Array(PIECES.length); c[n < 2 ? pieces[n++] : PIECES.length - 1] = 1; if (n === 2) c[PIECES.length - 1] = c[pieces[1]] ? 0 : 1; return { outputs: { data: c } };
    });
    const seen: string[] = []; const s = createLive(run).begin((t: string) => seen.push(t)); s.hear(new Float32Array(16_000)); expect(await s.end()).toBe('th a'); expect(seen.at(-1)).toBe('th a');
    const hears = run.mock.calls.filter((c) => c[0] === HEAR).map((c) => c[2]); expect(hears[0]?.fresh).toBe(true); expect(hears.slice(1).every((o) => o?.fresh === false && o.stream === hears[0]?.stream)).toBe(true);
    expect(Object.keys(run.mock.calls.filter((c) => c[0] === HEAR)[1][1])).toEqual(['audio_signal', 'length']);
  });
  it('says when the listener failed', async () => { const s = createLive(async () => { throw new Error('no model'); }).begin(); s.hear(new Float32Array(8000)); await expect(s.end()).rejects.toThrow('no model'); });
});

describe('createTalk', () => {
  beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
  /** A conversation with made-up ears, mouth and chat. `speak(words…)`: someone says it, a word at a time. */
  function rig(reads = 'spoken') {
    let block: (b: Float32Array) => void = () => {}, onWords: (t: string) => void = () => {}, whole = ''; const heard: string[] = [], shown: string[] = [], sent: string[] = [], ran: string[] = [], joined: boolean[] = []; let open = false, over: () => void = () => {}; const now = { speaking: false }, held = { n: 0 };
    const mouth = { open: () => { over(); open = true; let r: (v: boolean) => void; const done = new Promise<boolean>((x) => { r = x; }); over = () => { open = false; now.speaking = false; r(false); }; return { add: (s: string) => { heard.push(s); }, end: () => {}, done }; }, stop: () => { const was = open; over(); return was; }, speaking: () => now.speaking };
    const live = { begin: (f: typeof onWords) => { onWords = f; return { hear() {}, end: async () => whole, drop() {} }; } };
    const talk = createTalk({ openMic: async (_l: unknown, b: typeof block) => { block = b; return { stop() {} }; }, live, turns: async () => 1, patience: () => 4, mouth, spoken: () => [{ id: 'x.stop', words: ['stop'] }], run: async (id: string) => { ran.push(id); return true; }, show: (t: string) => shown.push(t), send: async (t: string, h: { joins?: string }) => { sent.push(t); joined.push(!!h.joins); }, hold: () => `old${++held.n}`, onState() {}, trouble: (m: string) => { throw new Error(m); }, reads: () => reads });
    const feed = async (v: number, n: number) => { for (let i = 0; i < n; i++) { block(new Float32Array(1024).fill(v)); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); } };
    const speak = async (...w: string[]) => { await feed(.002, 10); await feed(.1, 6); w.forEach((_, i) => { whole = w.slice(0, i + 1).join(' '); onWords(whole); }); await feed(.002, 12); await vi.advanceTimersByTimeAsync(1); };
    const answer = (to: string, parts: string[], done = false, id = 'r') => talk.answer({ to, id, parts: parts.map((text, i) => ({ text, whole: done || i < parts.length - 1 })) }, done);
    return { talk, speak, answer, heard, shown, sent, ran, joined, now, held };
  }
  it('shows words as they are said, sends them, and speaks the answer while it is written', async () => {
    const r = rig(); await r.talk.start(); await r.speak('Add', 'a', 'task.'); expect(r.shown.slice(0, 3)).toEqual(['Add', 'Add a', 'Add a task.']); expect(r.sent).toEqual(['Add a task.']);
    r.answer('Add a task.', ['Done. I add']); expect(r.heard).toEqual(['Done.']); r.answer('Add a task.', ['Done. I added it.'], true); expect(r.heard).toEqual(['Done.', 'I added it.']);
  });
  it('speaks between its steps, each piece once, with its own length to say', async () => {
    const r = rig(); await r.talk.start(); await r.speak('Tidy', 'up.'); r.answer('Tidy up.', ["I'll look at your pages first"]); expect(r.heard).toEqual([]);
    r.answer('Tidy up.', ["I'll look at your pages first", 'Two are empty. Now']); expect(r.heard).toEqual(["I'll look at your pages first", 'Two are empty.']);
  });
  it('gives a word of life when it is quiet at work, and does not cut it off with the answer', async () => {
    const r = rig(); await r.talk.start(); await r.speak('Tidy', 'up.'); await vi.advanceTimersByTimeAsync(3_000); expect(r.heard).toHaveLength(1); await vi.advanceTimersByTimeAsync(5_000); expect(r.heard).toHaveLength(1); await vi.advanceTimersByTimeAsync(9_000); expect(r.heard).toHaveLength(2);
    r.answer('Tidy up.', ['All tidy.'], true); expect(r.heard.at(-1)).toBe('All tidy.');
  });
  it('joins what is said after a pause to the request it has not begun to answer, and drops the answer it took back', async () => {
    const r = rig(); await r.talk.start(); await r.speak('Add', 'a', 'task.'); await r.speak('For', 'Friday.'); expect(r.sent).toEqual(['Add a task.', 'For Friday.']); expect(r.joined).toEqual([false, true]); expect(r.held.n).toBe(1);
    r.answer('Add a task.', ['Which day?'], true); expect(r.heard).toEqual([]); r.answer('Add a task for Friday.', ['Added.'], true); expect(r.heard).toEqual(['Added.']);
    await r.speak('And', 'now?'); expect(r.joined.at(-1)).toBe(false);
  });
  it('says no more of an answer once it was talked over', async () => {
    const r = rig(); await r.talk.start(); await r.speak('Tell', 'me.'); r.answer('Tell me.', ['One is here. T']); r.talk.hush(); r.answer('Tell me.', ['One is here. Two is there. T']); r.answer('Tell me.', ['One is here. Two is there. Three.'], true); expect(r.heard).toEqual(['One is here.']);
    await r.speak('And', 'now?'); r.answer('And now?', ['Now it is.'], true); expect(r.heard).toEqual(['One is here.', 'Now it is.']);
  });
  it('goes on with what it stopped when nothing more came of it after all', async () => {
    const r = rig(); await r.talk.start(); await r.speak('Add', 'a', 'task.'); await r.speak('Hey', 'Parallax.'); expect(r.sent).toEqual(['Add a task.', '']); expect(r.joined.at(-1)).toBe(true);
    r.answer('Add a task.', [], true, 'old1'); expect(r.talk.state()).not.toBe('listening'); r.answer('Add a task.', ['Added.'], true, 'new'); expect(r.heard.at(-1)).toBe('Added.');
  });
  it('is done waiting when an answer ends without a word', async () => { const r = rig(); await r.talk.start(); await r.speak('Hi', 'there.'); r.answer('Hi there.', [], true); await vi.advanceTimersByTimeAsync(20_000); expect(r.heard).toEqual([]); expect(r.talk.state()).toBe('listening'); });
  it('leaves no microphone on when it is ended while one opens', async () => {
    const stops: string[] = []; let give: ((m: object) => void)[] = []; const t = createTalk({ openMic: () => new Promise((r) => give.push(r)), live: {}, turns: async () => 1, patience: () => 4, mouth: { stop: () => false, speaking: () => false }, spoken: () => [], run: async () => false, show() {}, send: async () => {}, hold: () => undefined, onState() {}, trouble() {}, reads: () => 'spoken' });
    const a = t.start(); t.stop(); give[0]({ stop: () => stops.push('a') }); await a; expect(stops).toEqual(['a']); expect(t.on()).toBe(false);
    give = []; const b = t.start(), c = t.start(); give[0]({ stop: () => stops.push('b') }); give[1]({ stop: () => stops.push('c') }); await b; await c; expect(stops).toEqual(['a', 'b']); expect(t.on()).toBe(true); t.dispose(); expect(stops).toEqual(['a', 'b', 'c']);
  });
  it('waits for its name, and shows nothing of what was not meant for it', async () => {
    const r = rig(); await r.talk.start({ needsName: true }); await r.speak('I', 'told', 'her.'); expect(r.shown).toEqual([]); expect(r.sent).toEqual([]);
    await r.speak('Parallax,', 'open', 'it.'); expect(r.sent).toEqual(['Open it.']);
  });
  it('runs a spoken command and sends nothing', async () => { const r = rig(); await r.talk.start(); await r.speak('Stop.'); expect(r.ran).toEqual(['x.stop']); expect(r.sent).toEqual([]); expect(r.shown).toEqual([]); });
  it('stays quiet when answers are not to be read', async () => { const r = rig('never'); await r.talk.start(); await r.speak('Hi.'); await vi.advanceTimersByTimeAsync(20_000); r.answer('Hi.', ['Hello.'], true); expect(r.heard).toEqual([]); });
});

describe('the voice', () => {
  it('says the sentences that are ready in one breath, up to a length', () => {
    const list = ['Oh, it is tight.', 'Mostly groceries.', `${'long '.repeat(40)}one.`, 'End.']; expect(nextBreath(list)).toBe('Oh, it is tight. Mostly groceries.'); expect(nextBreath(list)).toMatch(/^long .*one\.$/); expect(nextBreath(list)).toBe('End.'); expect(list).toEqual([]);
  });
  it('says amounts and hours as people do', () => { expect(asSaid('over the $500 limit')).toBe('over the 500 dollar limit'); expect(asSaid('It was $500.')).toBe('It was 500 dollars.'); expect(asSaid('at 10:00 AM')).toBe('at 10 AM'); });
  it('waits for a whole sentence once it is made slower than it is heard', async () => {
    vi.useFakeTimers(); const events: string[] = []; const make = async function* () { for (const n of [1, 2]) { await vi.advanceTimersByTimeAsync(2_000); events.push(`made ${n}`); yield new Float32Array(24_000); } };
    const say = createPieces(make); for (const _ of [1, 2]) for await (const s of say('x', () => false)) events.push(`heard ${s.length / 24_000}`); vi.useRealTimers();
    expect(events).toEqual(['made 1', 'heard 1', 'made 2', 'heard 1', 'made 1', 'made 2', 'heard 1', 'heard 1']);
  });
  it('cuts words into the pieces it was taught, and spells what it does not know by its bytes', () => { expect(piecesOf('Hello there.')).toEqual([2994, 310, 263]); expect(piecesOf('☃').length).toBeGreaterThan(2); });
  it('speaks in pieces from a held voice, and takes the voice up again when it had been put away', async () => {
    const [MAIN, FLOW, SOUND] = POCKET.map((m: { sha256: string }) => m.sha256); let step = 0, gone = true; const holds: string[] = [];
    const run = vi.fn(async (sha: string, x: Record<string, { data: Float32Array }>, o: { hold?: boolean; from?: string; stream?: string } = {}) => {
      if (sha === MAIN) { if (o.hold) { holds.push(o.stream!); return {}; } if (o.from) { if (gone) { gone = false; throw Object.assign(new Error('gone'), { code: 'NO_STREAM' }); } return {}; } return { c: { data: new Float32Array(1024), dims: [1, 1024] }, eos: { data: Float32Array.of(++step > 6 ? 1 : -9) } }; }
      if (sha === FLOW) return { f: { data: new Float32Array(32), dims: [1, 32] } }; if (sha === SOUND) return { a: { data: new Float32Array(x.latent.data.length / 32 * 1920) } }; return { e: { data: new Float32Array(1024) } };
    });
    const layer = (l: number, t = 2) => ({ [`transformer.layers.${l}.self_attn/cache`]: [t], [`transformer.layers.${l}.self_attn/offset`]: null }); let at = 0; const head: Record<string, object> = {};
    for (let l = 0; l < 6; l++) for (const k of Object.keys(layer(l))) { const cache = k.endsWith('cache'), size = cache ? 2 * 2 * 1024 * 4 : 8; head[k] = { dtype: cache ? 'F32' : 'I64', shape: cache ? [2, 1, 2, 16, 64] : [1], data_offsets: [at, at + size] }; at += size; }
    const h = new TextEncoder().encode(JSON.stringify(head)), file = new Uint8Array(8 + h.length + at); new DataView(file.buffer).setBigUint64(0, BigInt(h.length), true); file.set(h, 8);
    const out: number[] = []; for await (const s of createPocket(run, async () => file)('hello', 'alba')) out.push(s.length / 1920); expect(out[0]).toBe(2); expect(out.reduce((a, b) => a + b, 0)).toBe(11); expect(holds).toEqual(['v-alba', 'v-alba']);
  });
});

describe('withoutUms', () => {
  it.each([
    ['next month and um we should book', 'next month and we should book'], ['Um, we should book.', 'We should book.'], ['Book, um, the flights.', 'Book the flights.'], ['It is late. Uh can you check?', 'It is late. Can you check?'],
    ['I am not sure, um.', 'I am not sure.'], ['Um uh, erm, yes.', 'Yes.'], ['Um', ''], ['The umbrella is under her errand.', 'The umbrella is under her errand.'], ['Uh-huh, mm-hmm. Oh, ah!', 'Uh-huh, mm-hmm. Oh, ah!'], ['The ER is open.', 'The ER is open.'],
  ])('"%s"', (said, written) => expect(withoutUms(said)).toBe(written));
});

describe('createWriter', () => {
  it('writes no ums, and still knows someone who ends on one has more to say', async () => { const r = rig([]); await r.say('i want um'); expect(r.seen.at(-1)).toBe('i want'); expect(hangs(r.w.raw())).toBe(true); expect(await r.w.end()).toBe('i want'); });
  it('knows how many live words the careful ones stand for, however they were written, and when they are not all here yet', () => {
    const n = (live: string, careful: string, k: number) => covers(live.split(' '), careful.split(' '), k);
    expect(n('one two three four', 'One two three. Four', 3)).toBe(3); expect(n('one two', 'One two three. Four', 3)).toBe(-1); expect(n('it costs twenty eight dollars now and', 'It costs 28 dollars now. And', 5)).toBe(6);
  });
  it.each([
    ['i can go we should wait', "I can't go. We should wait.", 'I can go. We should wait.'], // a word heard otherwise stays as written
    ['send it to rugged o today', 'Send it to Ruggedo, today.', 'Send it to rugged o, today.'],
    ['it costs twenty eight then we go', 'It costs 28. Then we go.', 'It costs twenty eight. Then we go.'],
    ['we go then we eat', 'We go home. Then we eat.', 'We go. Then we eat.'], // a word it did not write is not added
    ['we do really go now', 'We do go now.', 'We do really go now.'], // nor one taken away
    ['tell us about Mr. Smith it is 50% off', 'Tell US about mister Smith. It is 50 off.', 'Tell us about Mr. Smith. It is 50% off.'],
    ["it is high for us let's start", "It is high for us. This let's start.", "It is high for us. Let's start."], // a sentence begins with a capital, whatever was heard before it
    ['we should go to town to go', 'We should go.', 'We should go to town to go'],
    ['I left it there and then', 'Guten Tag, wie geht es.', 'I left it there and then'], // it heard something else altogether
  ])('gives "%s" its marks and keeps its words', (live, careful, want) => { expect(punctuate(live.split(' '), careful).join(' ')).toBe(want); });
  it('never changes a word that was written, while someone speaks or after they stop', async () => {
    const r = rig(['You should not go, Ann.', 'You should not go, Ann. Tell him.']); await r.say('you should go and'); await r.pause(); expect(r.seen.at(-1)).toBe('You should go, and.'); await r.say('tell them');
    expect((await r.w.end()).toLowerCase().replace(/[.,]/g, '')).toBe('you should go and tell them');
  });
  /** Someone talking: `say` gives the live listener its words and a second of sound, `pause` silence; `careful` answers for each pass. */
  function rig(careful: string[]) {
    let words = '', on: () => void = () => {}; const seen: string[] = [], heard: number[] = [];
    const live = { begin: (f: () => void) => { on = f; return { hear() {}, words: () => words, end: async () => words, drop() {} }; } };
    const listen = Object.assign(async () => '', { timed: vi.fn(async (sound: Float32Array) => { heard.push(Math.round(sound.length / 16_000)); const text = careful.shift() ?? ''; const w = text.split(/(?=\s)|(?=[.?!])/); return { text, parts: w.map((x, i) => ({ at: i * 5, ends: /[.?!]/.test(x) })), spell: (a: number, b?: number) => w.slice(a, b).join('').trim() }; }) });
    const w = createWriter(live, listen).begin((t: string) => seen.push(t)); const feed = async (v: number, n: number) => { for (let i = 0; i < n; i++) { w.hear(new Float32Array(1024).fill(v)); await Promise.resolve(); } for (let i = 0; i < 9; i++) await Promise.resolve(); };
    return { w, seen, heard, say: async (t: string, seconds = 1) => { words = `${words} ${t}`.trim(); on(); await feed(.1, Math.round(seconds * 15.6)); }, pause: () => feed(.001, 8) };
  }
  it('puts sentences in at a pause, and goes on after them', async () => {
    const r = rig(['I think so. We should go.']); await r.say('i think so we should go'); expect(r.seen.at(-1)).toBe('i think so we should go'); await r.pause(); expect(r.seen.at(-1)).toBe('I think so. We should go.');
    await r.say('to town'); expect(r.seen.at(-1)).toBe('I think so. We should go to town'); await r.say('Then home'); expect(r.seen.at(-1)).toContain('go to town Then home');
  });
  it('keeps the full stop when a new sentence follows', async () => { const r = rig(['We should go.']); await r.say('we should go'); await r.pause(); await r.say('Can you'); expect(r.seen.at(-1)).toBe('We should go. Can you'); });
  it('settles what has clearly ended, so a long talk is not heard from the start again', async () => {
    const q = rig(['x', 'x', 'One is here. Two is there now.', 'Two is there now, and three.']); await q.say('one is here two is there now', 12); await q.pause(); await q.say('and three', 1); await q.pause(); expect(q.heard.at(-1)!).toBeLessThan(14); expect(q.seen.at(-1)).toMatch(/^One is here\. Two is there now, and three\.$/);
  });
  it('gives all of it at the end, gone over once more, or the live words when that takes too long', async () => {
    const r = rig(['Done now.']); await r.say('done now'); expect(await r.w.end()).toBe('Done now.');
    const slow = rig([]); await slow.say('done now'); expect(await slow.w.end({ within: 1 })).toBe('done now');
  });
});
