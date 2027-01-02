import { describe, expect, it } from 'vitest';
import { buildAgentsSnapshot, type ILiveRun } from '../../src/built-in/agents/agentsModel';

const run = (runId: string, startedAt: number, extra: Partial<ILiveRun> = {}): ILiveRun => ({ runId, startedAt, ...extra });

describe('what runs on its own now', () => {
  it('is the background runs, the longest going first, each by its name or what started it', () => {
    const s = buildAgentsSnapshot({ paused: false, live: [run('b', 2, { origin: 'heartbeat' }), run('a', 1, { label: 'Morning Brief', origin: 'workflow' }), run('c', 3)] });
    expect(s.running.map((r) => [r.runId, r.name])).toEqual([['a', 'Morning Brief'], ['b', 'Heartbeat'], ['c', 'Background task']]);
    expect(s.paused).toBe(false);
  });

  it('says where each stands with the model', () => {
    const s = buildAgentsSnapshot({ paused: true, live: [run('a', 1, { engine: 'waiting', behindChat: true }), run('b', 2, { engine: 'waiting' }), run('c', 3, { engine: 'working', preemptions: 2 })] });
    expect(s.running.map((r) => [r.state, r.step])).toEqual([['waiting', 'Waiting for the model, behind your chat'], ['waiting', 'Waiting for the model'], ['working', 'Working (paused 2 times for you)']]);
    expect(s.paused).toBe(true);
  });
});
