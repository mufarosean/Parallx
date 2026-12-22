// plannerHomeFeed.ts — the Planner's things on Home: its open tasks.
//
// Home's feed is the work last touched, from every tool that is on. The
// Planner's part of it is the tasks still open, the one last changed first:
// its title, its notes, its tags, when it is due, and a press that opens
// it. A task done or cancelled is no longer work to pick up and is left
// out. Gone when the Planner is turned off.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { HomeItem, HomeSource } from '../../services/homeSources.js';
import type { PlannerDataService } from './plannerDataService.js';
import type { PlannerTask } from './plannerTypes.js';
import { startOfLocalDay, addLocalDays } from './plannerToday.js';

/** When a task is due, in a word or a short date: "Today", "Tomorrow", "Overdue", "3 Jan". */
export function dueWord(dueAt: number, now: number): string {
  const today = startOfLocalDay(now);
  if (dueAt < today) return 'Overdue';
  if (dueAt < addLocalDays(today, 1)) return 'Today';
  if (dueAt < addLocalDays(today, 2)) return 'Tomorrow';
  const day = new Date(dueAt);
  return `${day.getDate()} ${day.toLocaleDateString('en-US', { month: 'short' })}`;
}

/** An open task as a thing for Home's feed. */
export function taskHomeItem(task: PlannerTask, now: number, open: (id: string) => void): HomeItem {
  const notes = (task.description ?? '').trim();
  return {
    id: task.id,
    title: task.title || 'Untitled',
    kind: 'Task',
    icon: 'px-planner',
    summary: notes ? notes.split('\n')[0] : undefined,
    preview: notes || undefined,
    tags: task.tags.length ? task.tags : undefined,
    touchedAt: task.updatedAt || task.createdAt,
    stat: task.dueAt != null ? { value: dueWord(task.dueAt, now), unit: 'due' } : undefined,
    open: () => open(task.id),
  };
}

const OPEN = ['planned', 'reviewing'] as const;

interface HomeApi {
  home?: { registerSource?(source: HomeSource): IDisposable };
}

/** Gives Home the Planner's open tasks while the Planner runs. */
export function registerPlannerHomeFeed(api: HomeApi, data: PlannerDataService, openTask: (id: string) => void): IDisposable | undefined {
  return api.home?.registerSource?.({
    id: 'tasks',
    label: 'Planner',
    listRecent: async (limit) => {
      const now = Date.now();
      return (await data.listTasks({ status: OPEN, includeUndated: true, orderBy: 'updated', limit })).map((t) => taskHomeItem(t, now, openTask));
    },
    // A pinned task stays on Home while it is open, however long ago it was changed.
    find: async (ids) => {
      const now = Date.now();
      const tasks = await Promise.all(ids.map((id) => data.getTask(id)));
      return tasks.filter((t): t is PlannerTask => !!t && (OPEN as readonly string[]).includes(t.status)).map((t) => taskHomeItem(t, now, openTask));
    },
    onDidChange: (listener) => data.onDidChange(() => listener()),
  });
}
