// plannerCompanion.ts — what the Planner tells the companion while it runs:
// its tasks (found by search and read by the AI), and each open task with a
// time as something expected. Turned off, both are gone.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { Event } from '../../platform/events.js';
import type { CompanionService } from '../../services/companion/companionService.js';
import type { PlannerTask, TaskQuery } from './plannerTypes.js';

const TOOL_ID = 'parallx.planner';
const TOOL_NAME = 'Planner';
const OPEN: readonly PlannerTask['status'][] = ['reviewing', 'planned'];

interface PlannerTasks {
  listTasks(query?: TaskQuery): Promise<PlannerTask[]>;
  readonly onDidChange: Event<unknown>;
}

function wordsOf(task: PlannerTask): string {
  return [
    task.status === 'done' ? 'Done.' : task.status === 'cancelled' ? 'Cancelled.' : 'Open.',
    task.dueAt ? `Due ${new Date(task.dueAt).toLocaleString()}.` : 'No due time.',
    task.tags.length ? `Tags: ${task.tags.join(', ')}.` : '',
    task.description ?? '',
  ].filter(Boolean).join(' ');
}

export function registerPlannerWithCompanion(
  companion: CompanionService,
  data: PlannerTasks,
  openTask: (id: string) => void,
): IDisposable[] {
  const record = (task: PlannerTask) => ({
    id: task.id,
    title: task.title,
    text: wordsOf(task),
    updatedAt: task.updatedAt,
    open: () => openTask(task.id),
  });
  const all = (): Promise<PlannerTask[]> =>
    data.listTasks({ status: ['reviewing', 'planned', 'done', 'cancelled'], includeUndated: true, orderBy: 'updated' });

  return [
    companion.registerRecords(TOOL_ID, {
      kind: 'task',
      label: 'Tasks',
      search: async (query, limit) => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const tasks = await all();
        const hit = (t: PlannerTask): boolean => {
          const hay = `${t.title} ${t.description ?? ''} ${t.tags.join(' ')}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        };
        return tasks.filter(hit).slice(0, limit).map(record);
      },
      recent: async (limit) => (await all()).slice(0, limit).map(record),
    }, TOOL_NAME),
    companion.registerExpectations(TOOL_ID, {
      // An open task with a time is expected done by then; a done one is no longer held.
      list: async () => (await data.listTasks({ status: OPEN }))
        .filter((t) => typeof t.dueAt === 'number')
        .map((t) => ({ id: t.id, objective: t.title, dueAt: t.dueAt as number })),
      onDidChange: (listener) => data.onDidChange(() => listener()),
    }, TOOL_NAME),
  ];
}
