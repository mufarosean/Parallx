// canvasPageSettle.test.ts — a page's save lands before a call's changes are
// counted (src/built-in/canvas/ai/databaseTools.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPageSettle } from '../../src/built-in/canvas/ai/databaseTools';

function saves() {
  const listeners: Array<() => void> = [];
  let flushed = 0;
  return {
    onDidChangePage: (l: () => void) => { listeners.push(l); return { dispose: () => { listeners.splice(listeners.indexOf(l), 1); } }; },
    onDidChangeSaveState: (l: () => void) => { listeners.push(l); return { dispose: () => { listeners.splice(listeners.indexOf(l), 1); } }; },
    flushPendingSaves: async () => { flushed++; },
    write: () => { for (const l of [...listeners]) l(); },
    flushed: () => flushed,
    listening: () => listeners.length,
  };
}

describe('the canvas settle step', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
  afterEach(() => { vi.useRealTimers(); });

  it('does not wait, or save, when no page was written lately', async () => {
    const s = saves();
    const settle = createPageSettle(s);
    s.write();
    vi.advanceTimersByTime(5_000);
    await settle.settle();
    expect(s.flushed()).toBe(0);
  });

  it('waits for the editor to go quiet after a page was written, then saves what it holds', async () => {
    const s = saves();
    const settle = createPageSettle(s);
    s.write();
    let done = false;
    const waiting = settle.settle().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(false);
    s.write(); // the editor's late write: the wait starts over
    await vi.advanceTimersByTimeAsync(300);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await waiting;
    expect([done, s.flushed()]).toEqual([true, 1]);
  });

  it('gives up waiting on an editor that never goes quiet, and still saves', async () => {
    const s = saves();
    const settle = createPageSettle(s);
    s.write();
    const busy = setInterval(() => s.write(), 100);
    let done = false;
    const waiting = settle.settle().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1_700);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(300);
    await waiting;
    clearInterval(busy);
    expect(s.flushed()).toBe(1);
    settle.dispose();
    expect(s.listening()).toBe(0);
  });
});
