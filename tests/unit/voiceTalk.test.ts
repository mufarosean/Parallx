// voiceTalk.test.ts — Voice in a conversation: what is read aloud (ext/voice/speak.js) and who was meant (ext/voice/ears.js).
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { asSaid, createSpeaker, firstBite, forTheEar, sentences } from '../../ext/voice/speak.js';
// @ts-expect-error a plain-JS extension module
import { createEars, isEcho, understand } from '../../ext/voice/ears.js';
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
  it('says the opening of a long sentence first', () => {
    expect(firstBite('I looked through your planner, and there are three things due on Friday.')).toEqual(['I looked through your planner,', 'and there are three things due on Friday.']);
    expect(firstBite('Yes, it is done.')).toEqual(['Yes, it is done.']);
  });
});
describe('sentences', () => {
  it('does not cut inside a number or a file name', () => { expect(sentences('It is 3.5 percent. Open notes.md now!')).toEqual(['It is 3.5 percent.', 'Open notes.md now!']); });
  it('cuts a very long one at a comma, and loses nothing', () => { const long = `${'some words that go on, '.repeat(30)}end.`; const s = sentences(long); expect(s.every((x: string) => x.length <= 260)).toBe(true); expect(s.join(' ')).toBe(long); });
});
describe('asSaid', () => {
  it.each([['$1,250.50 due', '1250 dollars and 50 cents due'], ['at 14:05', 'at 14 oh 5'], ['in 1998 and 2027', 'in 19 98 and 20 27'], ['up 3.5%', 'up 3 point 5 percent'], ['Dr. Who', 'Doctor Who']])('%s', (a, b) => { expect(asSaid(a)).toBe(b); });
});
describe('createSpeaker', () => {
  it('keeps the punctuation between the sounds, and gives the row for the length', async () => {
    const run = vi.fn(async (_s: string, _i: Record<string, { data: ArrayLike<number | bigint>; dims: number[] }>) => ({ waveform: { data: new Float32Array(9) } }));
    const say = createSpeaker(run, async (t: string) => [t.toLowerCase()]); const rows = new Int16Array(510 * 256); rows.fill(32767, 256 * 5, 256 * 6);
    await say('Hi, a.', { rows: Buffer.from(rows.buffer).toString('base64'), peak: 2 });
    const i = run.mock.calls[0][1]; expect(i.input_ids.dims).toEqual([1, 8]); expect(Array.from(i.style.data).slice(0, 2)).toEqual([0, 0]); expect(i.style.dims).toEqual([1, 256]);
  });
});

describe('createEars', () => {
  const noise = (v: number) => new Float32Array(1024).fill(v);
  const rig = () => { const on = { onBegin: vi.fn(), onMore: vi.fn(), onEnd: vi.fn() }; const e = createEars(on); return { on, feed: (v: number, n: number) => { for (let i = 0; i < n; i++) e.hear(noise(v)); } }; };
  it('begins with what came just before, goes on while they speak, and ends after a pause', () => {
    const r = rig(); r.feed(.002, 20); expect(r.on.onBegin).not.toHaveBeenCalled(); r.feed(.1, 10);
    expect(r.on.onBegin).toHaveBeenCalledOnce(); expect(r.on.onBegin.mock.calls[0][0].length).toBe(9); expect(r.on.onMore).toHaveBeenCalledTimes(7); expect(r.on.onEnd).not.toHaveBeenCalled();
    r.feed(.002, 11); expect(r.on.onEnd).toHaveBeenCalledWith(true);
  });
  it('says a cough was not enough', () => { const r = rig(); r.feed(.3, 3); r.feed(.002, 20); expect(r.on.onEnd).toHaveBeenCalledWith(false); });
  it('learns a noisy room', () => { const r = rig(); r.feed(.0075, 600); r.feed(.012, 80); expect(r.on.onBegin).not.toHaveBeenCalled(); });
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
  /** A conversation with made-up ears, mouth and chat. `speak(words…)`: someone says it, a word at a time. */
  function rig(reads = 'spoken') {
    let block: (b: Float32Array) => void = () => {}, onWords: (t: string) => void = () => {}, whole = ''; const heard: string[] = [], shown: string[] = [], sent: string[] = [], ran: string[] = []; let speaking = false, over: () => void = () => {};
    const mouth = { open: () => { speaking = true; let r: (v: boolean) => void; const done = new Promise<boolean>((x) => { r = x; }); over = () => { speaking = false; r(false); }; return { add: (s: string) => heard.push(s), end: () => {}, done }; }, stop: () => { const was = speaking; over(); return was; }, speaking: () => speaking };
    const live = { begin: (f: typeof onWords) => { onWords = f; return { hear() {}, end: async () => whole, drop() {} }; } };
    const talk = createTalk({ openMic: async (_l: unknown, b: typeof block) => { block = b; return { stop() {} }; }, live, mouth, spoken: () => [{ id: 'x.stop', words: ['stop'] }], run: async (id: string) => { ran.push(id); return true; }, show: (t: string) => shown.push(t), send: async (t: string) => { sent.push(t); }, onState() {}, trouble: (m: string) => { throw new Error(m); }, reads: () => reads });
    const feed = (v: number, n: number) => { for (let i = 0; i < n; i++) block(new Float32Array(1024).fill(v)); };
    const speak = async (...w: string[]) => { feed(.002, 10); feed(.1, 6); await Promise.resolve(); w.forEach((_, i) => { whole = w.slice(0, i + 1).join(' '); onWords(whole); }); feed(.002, 12); await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0)); };
    return { talk, speak, heard, shown, sent, ran };
  }
  it('shows words as they are said, sends them, and speaks the answer while it is written', async () => {
    const r = rig(); await r.talk.start(); await r.speak('Add', 'a', 'task.'); expect(r.shown.slice(0, 3)).toEqual(['Add', 'Add a', 'Add a task.']); expect(r.sent).toEqual(['Add a task.']);
    r.talk.answer('Done. I add', false); expect(r.heard).toEqual(['Done.']); r.talk.answer('Done. I added it.', true); expect(r.heard).toEqual(['Done.', 'I added it.']);
  });
  it('says no more of an answer once it was talked over', async () => {
    const r = rig(); await r.talk.start(); await r.speak('Tell', 'me.'); r.talk.answer('One is here.', false); r.talk.hush(); r.talk.answer('One is here. Two is there.', false); r.talk.answer('One is here. Two is there. Three.', true); expect(r.heard).toEqual(['One is here.']);
    await r.speak('And', 'now?'); r.talk.answer('Now it is.', true); expect(r.heard).toEqual(['One is here.', 'Now it is.']);
  });
  it('waits for its name, and shows nothing of what was not meant for it', async () => {
    const r = rig(); await r.talk.start({ needsName: true }); await r.speak('I', 'told', 'her.'); expect(r.shown).toEqual([]); expect(r.sent).toEqual([]);
    await r.speak('Parallax,', 'open', 'it.'); expect(r.sent).toEqual(['Open it.']);
  });
  it('runs a spoken command and sends nothing', async () => { const r = rig(); await r.talk.start(); await r.speak('Stop.'); expect(r.ran).toEqual(['x.stop']); expect(r.sent).toEqual([]); expect(r.shown).toEqual([]); });
  it('stays quiet when answers are not to be read', async () => { const r = rig('never'); await r.talk.start(); await r.speak('Hi.'); r.talk.answer('Hello.', true); expect(r.heard).toEqual([]); });
});
