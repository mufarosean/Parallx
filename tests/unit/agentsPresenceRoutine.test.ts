import { describe, expect, it } from 'vitest';
import { presenceLine } from '../../src/built-in/agents/agentsPresence';
import { routineCron, routinePrompt } from '../../src/built-in/agents/agentsRoutine';

const base = { paused: false, needsYou: [], running: [], upcoming: [], done: [] };

describe('agents presence line', () => {
  it('says nothing when nothing is going on', () => {
    expect(presenceLine(base)).toBeNull();
  });
  it('puts what needs you before what is running', () => {
    const line = presenceLine({
      ...base,
      needsYou: [{ taskId: 't', requestId: 'r', who: 'Inbox Tidy', what: 'Move notes', detail: '' }],
      running: [{ taskId: 't', name: 'Inbox Tidy', step: 'Reading', done: 0, total: 2, state: 'working', action: 'pause' }],
    });
    expect(line).toMatchObject({ text: 'Inbox Tidy needs your OK', tone: 'needs' });
  });
  it('names the running agent and its step, and says when paused', () => {
    expect(presenceLine({ ...base, running: [{ taskId: 't', name: 'Morning Brief', step: 'Reading three notes', done: 1, total: 3, state: 'working', action: 'pause' }] }))
      .toMatchObject({ text: 'Morning Brief: Reading three notes', tone: 'working' });
    expect(presenceLine({ ...base, paused: true })).toMatchObject({ text: 'Agents paused', tone: 'paused' });
  });
});

describe('new routine helpers', () => {
  it('builds a cron line for the chosen days', () => {
    expect(routineCron(new Set([1, 2, 3, 4, 5]), 7, 45)).toBe('45 7 * * 1,2,3,4,5');
    expect(routineCron(new Set([0, 1, 2, 3, 4, 5, 6]), 18, 0)).toBe('0 18 * * *');
  });
  it('tells the agent where to write when a page is given', () => {
    expect(routinePrompt('Sum up the day', '')).toBe('Sum up the day');
    expect(routinePrompt('Sum up the day', 'Daily Brief')).toContain('canvas page "Daily Brief"');
  });
});

import { formOf, routineDoc, withForm } from '../../src/built-in/agents/agentsRoutine';
import { routineWhen } from '../../src/built-in/agents/agentsSchedule';
import { isConvertibleJob } from '../../src/built-in/agents/agentsServices';
import { validateWorkflow } from '../../src/services/workflows/workflowGraph';

describe('one routine model', () => {
  it('New Routine makes a valid two-step workflow', () => {
    const doc = routineDoc({ name: 'Evening Review', task: 'Sum up the day', page: 'Daily Brief', cron: '0 18 * * 1,2,3,4,5' });
    expect(doc.source).toBe('user');
    expect(doc.nodes.map((n) => n.kind)).toEqual(['trigger.schedule', 'action.agentTurn']);
    expect(validateWorkflow({ ...doc, id: 'x', createdAt: 0, updatedAt: 0 }).errors).toEqual([]);
    expect(routineWhen(doc)).toEqual({ days: 'Weekdays', time: '6:00 PM' });
  });

  it('a routine opens in the form as it was made, and keeps what he did not touch', () => {
    const made = routineDoc({ name: 'Evening Review', task: 'Sum up the day', page: 'Daily Brief', cron: '0 18 * * 1,2,3,4,5' });
    expect(formOf(made)).toEqual({ name: 'Evening Review', task: 'Sum up the day', page: 'Daily Brief', days: new Set([1, 2, 3, 4, 5]), hour: 18, minute: 0 });
    const quoted = routineDoc({ name: 'A', task: 'Sum up', page: 'My "Best" Quotes', cron: '0 5 * * *' });
    expect(formOf(quoted)).toMatchObject({ task: 'Sum up', page: 'My "Best" Quotes' });
    const expect_ = { kind: 'canvas.databaseRowAdded', databaseId: 'x' };
    const kept = { description: 'Mine', edges: made.edges, name: made.name, nodes: [{ ...made.nodes[0], spec: { kind: 'daily' as const, time: '05:00' } } as never, { ...made.nodes[1], expect: expect_ } as never] };
    const same = withForm(kept, { name: 'Renamed', task: 'Sum up the day', page: 'Daily Brief', cron: '0 5 * * *' });
    expect([same.name, same.description]).toEqual(['Renamed', 'Mine']);
    expect(same.nodes).toEqual(kept.nodes); // the schedule is not written anew: that would count as a new one
    const moved = withForm(kept, { name: 'Renamed', task: 'Sum up the week', page: '', cron: '0 6 * * *' });
    expect(moved.nodes).toMatchObject([{ spec: { kind: 'cron', expr: '0 6 * * *' } }, { prompt: 'Sum up the week', expect: expect_ }]);
    expect(moved.description).toBe('Sum up the week');
  });

  it('one with more than the form holds is for the step editor', () => {
    const made = routineDoc({ name: 'A', task: 'b', page: '', cron: '0 18 * * *' });
    const spec = (s: object) => ({ ...made, nodes: [{ ...made.nodes[0], spec: s } as never, made.nodes[1]] });
    expect(formOf(spec({ kind: 'interval', every: '2h' }))).toBeUndefined();
    expect(formOf(spec({ kind: 'cron', expr: '0 9 1 * *' }))).toBeUndefined();
    expect(formOf({ ...made, nodes: [...made.nodes, { id: 'n', label: 'N', kind: 'action.notify', message: 'x' } as never] })).toBeUndefined();
  });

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
