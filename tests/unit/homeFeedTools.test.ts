// homeFeedTools.test.ts — what the Planner and Worksheets put among Home's
// things, and their first steps.

import { describe, expect, it } from 'vitest';
import { dueWord, taskHomeItem } from '../../src/built-in/planner/plannerHomeFeed';
import { PLANNER_FIRST_STEP } from '../../src/built-in/planner/plannerHomeCard';
import { quizHomeItem, WORKSHEET_FIRST_STEP } from '../../src/built-in/worksheet/homeCard';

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

describe('a Worksheets quiz on Home', () => {
  const quiz = { id: 'q1', name: 'Tail factors', itemIds: [1, 2, 3, 4], position: 1, skipped: [], marked: [], startedAt: day(20), touchedAt: day(21), finishedAt: null, paper: 'Friedland' };

  it('left open, says where it stands', () => {
    expect(quizHomeItem(quiz, () => undefined)).toMatchObject({ id: 'q1', title: 'Tail factors', kind: 'Quiz', where: 'Friedland', summary: 'Left open on problem 2 of 4.', stat: { value: '4', unit: 'problems' }, touchedAt: day(21) });
  });

  it('completed, says so, at the time it was completed', () => {
    expect(quizHomeItem({ ...quiz, name: '', itemIds: [9], finishedAt: day(22, 8), paper: '' }, () => undefined)).toMatchObject({ title: 'Quiz', summary: 'Completed.', stat: { value: '1', unit: 'problem' }, touchedAt: day(22, 8) });
  });
});

describe('first steps', () => {
  it('are cards with no number and one action', () => {
    for (const step of [PLANNER_FIRST_STEP, WORKSHEET_FIRST_STEP]) {
      expect(step.number).toBeUndefined();
      expect(step.line.length).toBeGreaterThan(10);
      expect(step.action.command).toMatch(/^(planner|worksheet)\./);
    }
  });
});
