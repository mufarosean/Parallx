// Budget: a page refresh never overlaps itself (an older read cannot paint
// over a newer one).
import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/budget/main.js';

const { serialRefresh } = __testables;
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('budget serialRefresh', () => {
  it('runs one at a time and reruns once with the latest state', async () => {
    let state = 0;
    const painted: number[] = [];
    let release: (() => void) | null = null;
    let running = 0, maxRunning = 0;
    const draw = serialRefresh(async () => {
      running++; maxRunning = Math.max(maxRunning, running);
      const seen = state;
      if (!release) await new Promise<void>((r) => { release = r; });
      painted.push(seen);
      running--;
    });
    const first = draw();          // slow read of state 0
    state = 1; void draw();        // ledger changed twice while it runs
    state = 2; void draw();
    await tick();
    release!();
    await first;
    await tick(); await tick();
    expect(maxRunning).toBe(1);
    expect(painted).toEqual([0, 2]); // the last paint is the latest state
  });
});
