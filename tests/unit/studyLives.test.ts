/**
 * studyLives.test.ts: whole seasons gone badly, on Study's real record
 * (fixtures/studyLives.ts has the acts and the rules). A failure names its
 * seed: put it alone in the list to replay it. STUDY_LIVES=200 npx vitest run
 * tests/unit/studyLives.test.ts runs more of them, from STUDY_FROM on.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { studyLife } from './fixtures/studyLives';

const from = Number(process.env.STUDY_FROM) || 1; const many = Number(process.env.STUDY_LIVES) || 20;

const did = new Map<string, number>();

describe('a season gone badly, with phases of their own', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
  afterAll(() => { vi.useRealTimers(); });
  it.each(Array.from({ length: Math.ceil(many / 4) }, (_, i) => from + i * 4))('loses nothing, lays nothing on a day that cannot hold it, and can be taken back (seeds from %i)', async (first) => {
    let done = 0;
    for (let seed = first; seed < first + 4; seed++) {
      const r = await studyLife(seed, (d) => vi.setSystemTime(new Date(`${d}T08:00:00`)), many > 20 ? {} : { longest: 50, acts: 60 });
      expect(r.broken, `seed ${seed}`).toEqual([]); done += r.done; for (const [k, n] of r.did) did.set(k, (did.get(k) || 0) + n);
    }
    expect(done).toBeGreaterThan(20);
  }, 60_000);
  // An act behind a condition that is never true tests nothing, and looks as if it did.
  it('did every kind of thing at least once', () => {
    for (const k of ['tick', 'quiz', 'Replan', 'phases', 'break', 'unbreak', 'put-off', 'exam', 'hours', 'dayoff', 'dayhours', 'catchup', 'settings', 'material', 'add', 'untick', 'newplan', 'move', 'rework', 'remove', 'undo']) expect([k, (did.get(k) || 0) > 0]).toEqual([k, true]);
  });
});
