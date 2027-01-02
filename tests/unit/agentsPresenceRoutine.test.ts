import { describe, expect, it } from 'vitest';
import { presenceLine } from '../../src/built-in/agents/agentsPresence';

const base = { paused: false, running: [] };

describe('agents presence line', () => {
  it('says nothing when nothing is going on', () => {
    expect(presenceLine(base)).toBeNull();
  });
  it('names the running agent and its step, and says when paused', () => {
    expect(presenceLine({ ...base, running: [{ runId: 't', name: 'Morning Brief', step: 'Reading three notes', state: 'working' }] }))
      .toMatchObject({ text: 'Morning Brief: Reading three notes', tone: 'working' });
    expect(presenceLine({ ...base, paused: true })).toMatchObject({ text: 'Agents paused', tone: 'paused' });
  });
});

import { routineWhen } from '../../src/built-in/agents/agentsSchedule';
import { isConvertibleJob } from '../../src/built-in/agents/agentsServices';

describe('one routine model', () => {
  it('says when it runs in two columns, never as a cron line', () => {
    const when = (s: object) => routineWhen({ nodes: [{ id: 't', label: 'T', kind: 'trigger.schedule', spec: s } as never] });
    expect([
      when({ kind: 'cron', expr: '45 7 * * 1-5' }), when({ kind: 'daily', time: '05:00' }), when({ kind: 'weekly', day: 0, time: '17:00' }),
      when({ kind: 'cron', expr: '30 12 * * 1,3,5' }), when({ kind: 'cron', expr: '0 9 * * 0,6' }), when({ kind: 'interval', every: '30m' }), when({ kind: 'interval', every: '1h' }), when({ kind: 'cron', expr: '0 9 1 * *' }), when({ kind: 'cron', expr: '*/15 * * * *' }), when({ kind: 'cron', expr: '0 */2 * * *' }), when({ kind: 'interval', every: '20s' }), when({ kind: 'once', at: '2031-03-05T09:00' }), when({ kind: 'cron', expr: '*/7 9-17 * * *' }),
    ].map((w) => [w.days, w.time])).toEqual([
      ['Weekdays', '7:45 AM'], ['Every day', '5:00 AM'], ['Sundays', '5:00 PM'], ['Mon, Wed, Fri', '12:30 PM'], ['Weekends', '9:00 AM'], ['Every 30 min', ''], ['Every hour', ''], ['Monthly, day 1', '9:00 AM'], ['Every 15 min', ''], ['Every 2 hours', ''], ['Every 20 sec', ''], ['Mar 5, 2031', '9:00 AM'], ['Own schedule', ''],
    ]);
    expect(routineWhen({ nodes: [] })).toEqual({ days: 'No trigger yet', time: '' });
    expect(routineWhen({ nodes: [{ id: 'm', label: 'M', kind: 'trigger.manual' } as never] })).toEqual({ days: 'By hand', time: '' });
  });

  it('converts only recurring agent turns the user made', () => {
    const job = (o: Record<string, unknown>) => ({ name: 'Evening Review', schedule: { cron: '0 18 * * *' }, payload: { agentTurn: 'Sum up' }, ...o }) as never;
    expect(isConvertibleJob(job({}))).toBe(true);
    expect(isConvertibleJob(job({ name: 'flashcards.daily' }))).toBe(false);
    expect(isConvertibleJob(job({ schedule: { at: '2026-10-03T09:00' } }))).toBe(false);
    expect(isConvertibleJob(job({ deleteAfterRun: true }))).toBe(false);
    expect(isConvertibleJob(job({ payload: { systemEvent: { kind: 'x' } } }))).toBe(false);
    expect(isConvertibleJob(job({ payload: {} }))).toBe(false);
  });
});
