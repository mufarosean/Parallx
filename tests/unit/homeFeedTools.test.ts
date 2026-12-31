// homeFeedTools.test.ts — what the Planner puts among Home's things, and
// its first step.

import { describe, expect, it } from 'vitest';
import { dueWord, taskHomeItem } from '../../src/built-in/planner/plannerHomeFeed';
import { PLANNER_FIRST_STEP } from '../../src/built-in/planner/plannerHomeCard';

const now = new Date(2026, 11, 22, 9, 0).getTime();
const day = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();

describe('a Planner task on Home', () => {
  const task = { id: 't1', title: 'File the return', description: 'Forms first.\nThen the receipts.', status: 'planned', dueAt: day(23), tags: ['tax'], createdAt: day(1), updatedAt: day(21) } as never;

  it('says when it is due in a word', () => {
    expect([day(21), day(22, 23), day(23), day(25)].map((d) => dueWord(d, now))).toEqual(['Overdue', 'Today', 'Tomorrow', '25 Dec']);
  });

  it('is a thing with its notes, tags, due word, and a press that opens it', () => {
    const opened: string[] = [];
    const item = taskHomeItem(task, now, (id) => opened.push(id));
    expect(item).toMatchObject({ id: 't1', title: 'File the return', kind: 'Task', summary: 'Forms first.', preview: 'Forms first.\nThen the receipts.', tags: ['tax'], touchedAt: day(21), stat: { value: 'Tomorrow', unit: 'due' } });
    item.open();
    expect(opened).toEqual(['t1']);
  });

  it('with no date, notes or tags says none of them', () => {
    const item = taskHomeItem({ id: 't2', title: '', description: null, status: 'reviewing', dueAt: null, tags: [], createdAt: day(2), updatedAt: 0 } as never, now, () => undefined);
    expect(item).toMatchObject({ title: 'Untitled', touchedAt: day(2) });
    expect([item.summary, item.tags, item.stat]).toEqual([undefined, undefined, undefined]);
  });
});

describe('first steps', () => {
  it('are cards with no number and one action', () => {
    for (const step of [PLANNER_FIRST_STEP]) {
      expect(step.number).toBeUndefined();
      expect(step.line.length).toBeGreaterThan(10);
      expect(step.action.command).toMatch(/^planner\./);
    }
  });
});
