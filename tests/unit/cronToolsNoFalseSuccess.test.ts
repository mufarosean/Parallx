// cronToolsNoFalseSuccess.test.ts — a scheduled job is what the call said, or
// the call is refused: no empty mission, no time that has passed, no job that
// comes back after it was removed.

import { describe, expect, it, vi } from 'vitest';
import { createCronTools } from '../../src/built-in/chat/tools/cronTools';
import { CronService, parseAtTimestamp } from '../../src/openclaw/openclawCronService';

const token = { isCancellationRequested: false } as never;
function setup(turn: () => Promise<void> = async () => {}) {
  const cron = new CronService(turn, async () => []);
  const tools = new Map(createCronTools(cron).map((t) => [t.name, t]));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await tools.get(name)!.handler(args, token);
    return { ...JSON.parse(r.content), isError: r.isError === true };
  };
  return { cron, call };
}
const job = { name: 'Mail', schedule: { every: '1h' }, payload: { agentTurn: 'Check the mail' } };

describe('cron_add', () => {
  it('refuses a job that would do nothing or never run', async () => {
    const { cron, call } = setup();
    for (const bad of [
      { ...job, payload: {} }, { ...job, payload: { message: 'check' } }, { ...job, payload: 'check' },
      { ...job, schedule: { at: '2020-01-01T09:00' } }, { ...job, schedule: { at: '2090-02-31T09:00' } }, { ...job, schedule: { cron: '0 0 31 2 *' } },
      { ...job, schedule: { interval: '5m' } }, { ...job, enabled: 'off' }, { ...job, wakeMode: 'later' }, { ...job, contextMessages: 99 },
    ]) expect((await call('cron_add', bad)).isError, JSON.stringify(bad)).toBe(true);
    expect(cron.jobs).toHaveLength(0);
  });
  it('the same job sent twice is one job, and "false" is false', async () => {
    const { cron, call } = setup();
    expect((await call('cron_add', { ...job, enabled: 'false' })).job.enabled).toBe(false);
    const again = await call('cron_add', job);
    expect(again.error).toMatch(/already a job named "Mail" \(cron-1, off\)/);
    expect(cron.jobs).toHaveLength(1);
  });
});

describe('cron_update', () => {
  it('changes only what was sent and says from what to what', async () => {
    const { cron, call } = setup();
    await call('cron_add', job);
    expect((await call('cron_update', { id: 'cron-1', payload: { prompt: 'x' } })).isError).toBe(true);
    expect(cron.jobs[0].payload).toEqual(job.payload);
    expect((await call('cron_update', { id: 'cron-1', payload: { systemEvent: { a: 1 } } })).job.payload).toEqual({ ...job.payload, systemEvent: { a: 1 } });
    expect((await call('cron_update', { id: 'cron-1', enabled: 'false' })).changed).toEqual({ enabled: { from: true, to: false } });
    expect((await call('cron_update', { id: 'cron-1' })).isError).toBe(true);
    expect((await call('cron_update', { id: 'Mail', enabled: true })).error).toContain('cron-1 "Mail"');
  });
  it('a job that was off when the app started runs again once it is turned on', async () => {
    const { cron, call } = setup();
    const saved = cron.addJob({ ...job, enabled: false });
    cron.setPersistence({ load: async () => ({ jobs: [saved] }), save: async () => {} });
    await cron.loadFromPersistence();
    expect(cron.jobs[0].nextRunAt).toBeNull();
    const r = await call('cron_update', { id: 'cron-1', enabled: true });
    expect(r.job.nextRunAt).toBeGreaterThan(Date.now());
  });
});

describe('cron_remove and cron_run', () => {
  it('a wrong id and a run that failed are errors; a removed job is given back', async () => {
    const { call } = setup(async () => { throw new Error('model down'); });
    await call('cron_add', job);
    expect((await call('cron_remove', { id: 'Mail' })).isError).toBe(true);
    expect(await call('cron_run', { id: 'cron-1' })).toMatchObject({ isError: true, error: expect.stringContaining('model down') });
    expect((await call('cron_remove', { id: 'cron-1' })).removedJob).toMatchObject(job);
  });
});

describe('a job changed while its own turn runs', () => {
  it('stays removed', async () => {
    const box: { cron?: CronService } = {};
    box.cron = setup(async () => { box.cron!.removeJob('cron-1'); }).cron;
    box.cron.addJob(job);
    await box.cron.runJob('cron-1');
    expect(box.cron.jobs).toHaveLength(0);
  });
  it('stays removed when the turn fails, and keeps an edit', async () => {
    const box: { cron?: CronService; edit?: () => void } = {};
    box.cron = setup(async () => { box.edit!(); throw new Error('x'); }).cron;
    box.cron.addJob(job);
    box.edit = () => { box.cron!.updateJob('cron-1', { name: 'Post', schedule: { every: '2h' } }); };
    await box.cron.runJob('cron-1');
    expect(box.cron.jobs[0]).toMatchObject({ name: 'Post', schedule: { every: '2h' }, runCount: 1 });
    box.edit = () => { box.cron!.removeJob('cron-1'); };
    await box.cron.runJob('cron-1');
    expect(box.cron.jobs).toHaveLength(0);
  });
  it('a due job that an earlier one removed does not run', async () => {
    vi.useFakeTimers();
    try {
      const ran: string[] = [];
      const cron: CronService = new CronService(async (j) => { ran.push(j.id); cron.removeJob('cron-2'); }, async () => []);
      cron.addJob(job); cron.addJob({ ...job, name: 'Two' });
      vi.advanceTimersByTime(3_600_000);
      await cron.wake();
      expect(ran).toEqual(['cron-1']);
    } finally { vi.useRealTimers(); }
  });
});

it('a day the calendar does not have is no date', () => {
  expect(parseAtTimestamp('2027-02-31')).toBeNull();
  expect(parseAtTimestamp('2027-02-28T25:00')).toBeNull();
  expect(parseAtTimestamp('2027-02-28')).not.toBeNull();
});
