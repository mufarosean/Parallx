// voiceHear.test.ts — Voice's listener (ext/voice/hear.js): pieces to words, long recordings, and the loop over what was heard.
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { LISTENING, RATE, createListener, cuts, spell } from '../../ext/voice/hear.js';
// @ts-expect-error a plain-JS extension module
import { PIECES } from '../../ext/voice/parakeet-words.js';

const id = (p: string) => PIECES.indexOf(p) as number;

describe('spell', () => {
  it('joins pieces into words and leaves out the marks', () => { expect(spell([id('▁I'), id('▁have'), id('<unk>'), id('.')])).toBe('I have.'); });
});

describe('cuts', () => {
  it('leaves a short recording whole', () => { expect(cuts(new Float32Array(5 * RATE))).toEqual([[0, 5 * RATE]]); });
  it('cuts a long one where it is quiet, and loses nothing', () => {
    const s = new Float32Array(50 * RATE).fill(.5); s.fill(0, 24 * RATE, 24.5 * RATE);
    const c = cuts(s); expect(c).toHaveLength(2); expect(c[0][1]).toBeGreaterThanOrEqual(24 * RATE); expect(c[0][1]).toBeLessThanOrEqual(24.5 * RATE); expect(c[1]).toEqual([c[0][1], s.length]);
  });
});

describe('createListener', () => {
  /** A made-up model: says `said` one piece a moment, then silence. `stay`: never says to move on. */
  const model = (said: number[], stay = false) => { let n = 0; return vi.fn(async (sha: string, _in: object) => {
    if (sha === LISTENING[2].sha256) return { features: { data: new Float32Array(128), dims: [1, 128, 1] }, features_lens: { data: Float32Array.of(1), dims: [1] } };
    if (sha === LISTENING[0].sha256) return { outputs: { data: new Float32Array(1024 * 6), dims: [1, 1024, 6] }, encoded_lengths: { data: Float32Array.of(6), dims: [1] } };
    const out = new Float32Array(PIECES.length + 5); out[n < said.length ? said[n++] : PIECES.length - 1] = 1; if (!stay) out[PIECES.length + 1] = 1;
    return { outputs: { data: out, dims: [1, 1, 1, out.length] }, output_states_1: { data: new Float32Array(1280) }, output_states_2: { data: new Float32Array(1280) } };
  }); };
  it('writes what the model says', async () => { expect(await createListener(model([id('▁I'), id('▁have')]))(new Float32Array(RATE))).toBe('I have'); });
  it('ends even when the model never says to move on', async () => { const run = model(Array(500).fill(id('▁I')), true); await createListener(run)(new Float32Array(RATE)); expect(run.mock.calls.length).toBeLessThan(6 * 10 + 3); });
  it('does not ask about a click too short to be speech', async () => { const run = model([]); expect(await createListener(run)(new Float32Array(RATE / 10))).toBe(''); expect(run).not.toHaveBeenCalled(); });
  it('stops when told to', async () => { const run = model([id('▁I')]); const over = new AbortController(); over.abort(); expect(await createListener(run)(new Float32Array(RATE), over.signal)).toBe(''); });
});
