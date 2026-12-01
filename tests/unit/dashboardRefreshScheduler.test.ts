// dashboardRefreshScheduler.test.ts — M86 C4 admission control.
//
// The scheduler is the single gate every refresh passes through (scheduled
// AND manual since C4): single-flight per instance, AI fan-out capped by the
// live `dashboard.aiRefreshConcurrency` setting, FIFO queue for the rest.

import { describe, it, expect, vi } from 'vitest';
import { DashboardRefreshScheduler, type HeldRefresh } from '../../src/built-in/dashboard/dashboardRefreshScheduler.js';
import { scheduleOfPolicy } from '../../src/built-in/dashboard/dashboardLoop.js';
import type { WidgetTypeRegistration } from '../../src/built-in/dashboard/dashboardTypes.js';

function makeType(category: 'static' | 'query' | 'ai'): WidgetTypeRegistration<Record<string, unknown>> {
  return {
    typeId: `parallx.dashboard.test-${category}`,
    displayName: 'Test',
    category,
    defaultSize: { colSpan: 4, rowSpan: 3 },
    defaultConfig: {},
    createWidget: () => ({ dispose() { /* noop */ } }),
    // A type that can refresh; a static one cannot.
    ...(category === 'static' ? {} : { refresh: async () => null }),
  } as WidgetTypeRegistration<Record<string, unknown>>;
}

/** A controllable async gate: resolve it from the outside. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

describe('DashboardRefreshScheduler — AI admission (M86 C4)', () => {
  it('caps concurrent AI refreshes at the live getter value and queues the rest FIFO', async () => {
    const scheduler = new DashboardRefreshScheduler(() => 2);
    const aiType = makeType('ai');

    const gates = [deferred(), deferred(), deferred(), deferred()];
    let running = 0;
    let maxRunning = 0;
    const order: number[] = [];

    const promises: Promise<void>[] = [];
    for (let i = 0; i < 4; i++) {
      const id = `w${i}`;
      scheduler.schedule(id, aiType, { kind: 'manual' }, async () => { /* unused */ });
      promises.push(scheduler.runOnce(id, async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        order.push(i);
        await gates[i].promise;
        running--;
      }));
    }

    await tick();
    expect(maxRunning).toBe(2);
    expect(order).toEqual([0, 1]);

    gates[0].resolve();
    await tick();
    expect(order).toEqual([0, 1, 2]);

    gates[1].resolve(); gates[2].resolve(); gates[3].resolve();
    await Promise.all(promises);
    expect(order).toEqual([0, 1, 2, 3]);
    expect(maxRunning).toBe(2);
    scheduler.dispose();
  });

  it('reads the cap live — raising the setting drains more of the queue', async () => {
    let cap = 1;
    const scheduler = new DashboardRefreshScheduler(() => cap);
    const aiType = makeType('ai');

    const gates = [deferred(), deferred(), deferred()];
    let maxRunning = 0;
    let running = 0;

    const promises: Promise<void>[] = [];
    for (let i = 0; i < 3; i++) {
      const id = `w${i}`;
      scheduler.schedule(id, aiType, { kind: 'manual' }, async () => { /* unused */ });
      promises.push(scheduler.runOnce(id, async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await gates[i].promise;
        running--;
      }));
    }
    await tick();
    expect(maxRunning).toBe(1);

    // User raises the setting mid-run; the next drain admits two at once.
    cap = 3;
    gates[0].resolve();
    await tick();
    expect(running).toBe(2);

    gates[1].resolve(); gates[2].resolve();
    await Promise.all(promises);
    scheduler.dispose();
  });

  it('clamps a bogus cap into 1-8', async () => {
    const scheduler = new DashboardRefreshScheduler(() => 0);
    const aiType = makeType('ai');
    const gate = deferred();
    let started = 0;

    scheduler.schedule('a', aiType, { kind: 'manual' }, async () => { /* unused */ });
    const p = scheduler.runOnce('a', async () => { started++; await gate.promise; });
    await tick();
    expect(started).toBe(1); // clamped to ≥ 1, so it still runs
    gate.resolve();
    await p;
    scheduler.dispose();
  });

  it('non-AI refreshes run in parallel, unaffected by the AI cap', async () => {
    const scheduler = new DashboardRefreshScheduler(() => 1);
    const queryType = makeType('query');

    const gates = [deferred(), deferred(), deferred()];
    let running = 0;
    let maxRunning = 0;

    const promises: Promise<void>[] = [];
    for (let i = 0; i < 3; i++) {
      const id = `q${i}`;
      scheduler.schedule(id, queryType, { kind: 'manual' }, async () => { /* unused */ });
      promises.push(scheduler.runOnce(id, async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await gates[i].promise;
        running--;
      }));
    }
    await tick();
    expect(maxRunning).toBe(3);
    for (const g of gates) g.resolve();
    await Promise.all(promises);
    scheduler.dispose();
  });

  it('single-flight: overlapping runOnce for the same instance shares one invoke', async () => {
    const scheduler = new DashboardRefreshScheduler(() => 2);
    const aiType = makeType('ai');
    const gate = deferred();
    let invokes = 0;

    scheduler.schedule('one', aiType, { kind: 'manual' }, async () => { /* unused */ });
    const invoke = async () => { invokes++; await gate.promise; };
    // runOnce is async, so promise identity can't be asserted — the
    // guarantee is that overlapping calls share ONE underlying invoke.
    const p1 = scheduler.runOnce('one', invoke);
    const p2 = scheduler.runOnce('one', invoke);
    gate.resolve();
    await Promise.all([p1, p2]);
    expect(invokes).toBe(1);
    scheduler.dispose();
  });
});

describe('DashboardRefreshScheduler — AI refreshes keep their own time', () => {
  it('an AI refresh still running after many minutes is not failed by a wall clock (its runner limits working time)', async () => {
    vi.useFakeTimers();
    try {
      const scheduler = new DashboardRefreshScheduler(() => 1);
      const aiType = makeType('ai');
      scheduler.schedule('w', aiType, { kind: 'manual' }, async () => { /* unused */ });
      const gate = deferred();
      let outcome: 'ok' | 'failed' | undefined;
      const run = scheduler.runOnce('w', () => gate.promise).then(() => { outcome = 'ok'; }, () => { outcome = 'failed'; });
      await vi.advanceTimersByTimeAsync(15 * 60_000); // waiting behind other runs
      expect(outcome).toBeUndefined();
      gate.resolve();
      await run;
      expect(outcome).toBe('ok');
      expect(scheduler.isBackedOff('w')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('DashboardRefreshScheduler — schedules kept by a holder (the companion\'s loop)', () => {
  it('hands a scheduled refresh to the holder with its name and schedule, keeps no timer of its own, and takes it back on cancel', async () => {
    vi.useFakeTimers();
    try {
      const scheduler = new DashboardRefreshScheduler(() => 2);
      const jobs: HeldRefresh[] = [];
      let released = 0;
      scheduler.setHolder((job) => { jobs.push(job); return { dispose: () => { released++; } }; });
      let ran = 0;
      let cachedAt: number | undefined;
      scheduler.schedule('w1', makeType('query'), { kind: 'cron', cron: '0 5 * * *' }, async () => { ran++; cachedAt = Date.now(); },
        { title: 'Quote Of The Day', lastDoneAt: () => cachedAt });
      scheduler.schedule('w2', makeType('query'), { kind: 'manual' }, async () => { ran++; });
      expect(jobs.map((j) => [j.id, j.objective, j.policy])).toEqual([['w1', 'Refresh Quote Of The Day', { kind: 'cron', cron: '0 5 * * *' }]]);
      // No timer of the scheduler's own fires it.
      await vi.advanceTimersByTimeAsync(3 * 24 * 3_600_000);
      expect(ran).toBe(0);
      expect(await jobs[0].run()).toEqual({ ok: true, detail: 'It was refreshed.' });
      expect(ran).toBe(1);
      scheduler.cancel('w1');
      expect(released).toBe(1);
      scheduler.dispose();
    } finally { vi.useRealTimers(); }
  });

  it('says a refresh was not done when it threw, or ran and showed nothing new', async () => {
    const scheduler = new DashboardRefreshScheduler(() => 2);
    const jobs: HeldRefresh[] = [];
    scheduler.setHolder((job) => { jobs.push(job); return { dispose: () => undefined }; });
    scheduler.schedule('bad', makeType('query'), { kind: 'interval', ms: 3_600_000 }, async () => { throw new Error('no model'); });
    scheduler.schedule('quiet', makeType('query'), { kind: 'interval', ms: 3_600_000 }, async () => undefined, { lastDoneAt: () => 5 });
    expect(await jobs[0].run()).toEqual({ ok: false, detail: 'no model' });
    expect(await jobs[1].run()).toEqual({ ok: false, detail: 'The refresh ran, and nothing new was shown.' });
    expect(jobs[0].objective).toBe('Refresh Test');
    scheduler.dispose();
  });

  it('schedules nothing for a widget whose type cannot refresh, and still holds a page\'s schedule', () => {
    const scheduler = new DashboardRefreshScheduler(() => 2);
    const jobs: HeldRefresh[] = [];
    scheduler.setHolder((job) => { jobs.push(job); return { dispose: () => undefined }; });
    scheduler.schedule('notes', makeType('static'), { kind: 'interval', ms: 60_000 }, async () => undefined, { title: 'Notes', lastDoneAt: () => undefined });
    scheduler.schedule('page:p1', makeType('query'), { kind: 'cron', cron: '0 5 * * *' }, async () => undefined, { title: 'Morning' });
    expect(jobs.map((j) => j.id)).toEqual(['page:p1']);
    scheduler.dispose();
  });

  it('keeps its own timer when the holder cannot take a refresh', async () => {
    vi.useFakeTimers();
    try {
      const scheduler = new DashboardRefreshScheduler(() => 2);
      scheduler.setHolder(() => undefined);
      let ran = 0;
      scheduler.schedule('w', makeType('query'), { kind: 'interval', ms: 60_000 }, async () => { ran++; });
      await vi.advanceTimersByTimeAsync(61_000);
      expect(ran).toBe(1);
      scheduler.dispose();
    } finally { vi.useRealTimers(); }
  });
});

describe('a refresh policy as the loop reads it', () => {
  it('is the same cron, or the interval in minutes', () => {
    expect(scheduleOfPolicy({ kind: 'cron', cron: '0 5 * * *' })).toEqual({ kind: 'cron', expr: '0 5 * * *' });
    expect(scheduleOfPolicy({ kind: 'interval', ms: 4 * 3_600_000 })).toEqual({ kind: 'interval', every: '240m' });
  });
});
