/**
 * A confirmed habit becomes a suggested workflow: disabled, source
 * 'suggested', stamped with the action so it is never proposed twice, and
 * doing the action itself at that time with the command the action carried.
 */

import { describe, it, expect } from 'vitest';
import { habitToWorkflow, habitWords, minutesToClock } from '../../src/services/workflows/workflowSuggestions';
import { validateWorkflow } from '../../src/services/workflows/workflowGraph';

describe('habitWords', () => {
  it('drops the source from the action', () => {
    expect(habitWords('dashboard:refresh AI News')).toBe('refresh AI News');
    expect(habitWords('refresh')).toBe('refresh');
  });
});

describe('minutesToClock', () => {
  it('formats and clamps', () => {
    expect(minutesToClock(485)).toBe('08:05');
    expect(minutesToClock(0)).toBe('00:00');
    expect(minutesToClock(99_999)).toBe('23:59');
  });
});

describe('habitToWorkflow', () => {
  const repeat = { commandId: 'dashboard.refreshWidget', args: ['w-1'] };
  const habit = { action: 'dashboard:refresh AI News', typicalTime: '05:25', typicalMinuteOfDay: 325, daysObserved: 6, repeat };

  it('is a disabled suggested document stamped with its habit', () => {
    const wf = habitToWorkflow(habit);
    expect(wf.enabled).toBe(false);
    expect(wf.source).toBe('suggested');
    expect(wf.suggestedFrom).toBe('dashboard:refresh AI News@05:25');
    expect(wf.name).toBe('Daily At 05:25: Refresh AI News');
    expect(wf.description).toContain('6 days');
  });

  it('does the action itself at the typical time: a schedule, then the command, and no agent turn', () => {
    const wf = habitToWorkflow(habit);
    expect(wf.nodes.map((n) => n.kind)).toEqual(['trigger.schedule', 'action.command']);
    expect((wf.nodes[0] as { spec: unknown }).spec).toEqual({ kind: 'daily', time: '05:25' });
    expect(wf.nodes[1]).toMatchObject({ commandId: 'dashboard.refreshWidget', args: ['w-1'] });
    expect(wf.edges).toEqual([{ from: 't', to: 'a' }]);
  });

  it('keeps the detector key when one is given, and stamps the bare action when there is no time', () => {
    expect(habitToWorkflow({ ...habit, key: 'dashboard:refresh AI News@05:27' }).suggestedFrom).toBe('dashboard:refresh AI News@05:27');
    expect(habitToWorkflow({ ...habit, typicalTime: null, typicalMinuteOfDay: null }).suggestedFrom).toBe('dashboard:refresh AI News');
  });

  it('falls back to the minute-of-day clock when no label exists', () => {
    const wf = habitToWorkflow({ ...habit, typicalTime: null, typicalMinuteOfDay: 9 * 60 + 30 });
    expect(wf.name.startsWith('Daily At 09:30:')).toBe(true);
  });

  it('passes the graph validator the runner uses', () => {
    const result = validateWorkflow({ ...habitToWorkflow(habit), id: 'wf-test', createdAt: 0, updatedAt: 0 });
    expect(result.errors ?? []).toEqual([]);
  });
});
