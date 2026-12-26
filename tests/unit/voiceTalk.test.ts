// voiceTalk.test.ts — Voice in a conversation: what is read aloud (ext/voice/speak.js) and who was meant (ext/voice/ears.js).
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { asSaid, createSpeaker, forTheEar, sentences } from '../../ext/voice/speak.js';
// @ts-expect-error a plain-JS extension module
import { createEars, isEcho, understand } from '../../ext/voice/ears.js';

describe('forTheEar', () => {
  it('reads the words and leaves out what only the eye can use', () => {
    expect(forTheEar('## Plan\n\n**Two** things [here](https://x.y) [1]:\n\n- First\n- Second')).toEqual(['Plan.', 'Two things here :', 'First.', 'Second.']);
  });
  it('says when the rest is on the screen', () => {
    expect(forTheEar('Here it is:\n\n```js\nlet a;\n```')).toEqual(['Here it is:', 'The rest is on the screen.']);
    expect(forTheEar(Array(40).fill('Five words in this one.').join(' '), 20)).toHaveLength(5);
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
  const noise = (v: number) => new Float32Array(2048).fill(v);
  it('hands on what was said, from just before it began, after a pause', () => {
    const said = vi.fn(); const e = createEars(said); for (let i = 0; i < 10; i++) e.hear(noise(.002)); for (let i = 0; i < 8; i++) e.hear(noise(.1)); expect(said).not.toHaveBeenCalled();
    for (let i = 0; i < 9; i++) e.hear(noise(.002)); expect(said).toHaveBeenCalledOnce(); expect(said.mock.calls[0][0].length).toBeGreaterThan(8 * 2048);
  });
  it('takes a click for nothing', () => { const said = vi.fn(); const e = createEars(said); e.hear(noise(.3)); for (let i = 0; i < 20; i++) e.hear(noise(.002)); expect(said).not.toHaveBeenCalled(); });
  it('learns a noisy room', () => { const said = vi.fn(); const e = createEars(said); for (let i = 0; i < 300; i++) e.hear(noise(.0075)); for (let i = 0; i < 40; i++) e.hear(noise(.012)); expect(said).not.toHaveBeenCalled(); });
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
