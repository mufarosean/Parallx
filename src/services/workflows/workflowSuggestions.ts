// workflowSuggestions.ts — a habit becomes a workflow the user can read.
//
// The mind notices that most days around 05:25 the user refreshes a widget by
// hand. That becomes a SUGGESTED WORKFLOW: a disabled document in the
// Workflows panel that does that same action at that time each day, with the
// command the action itself carried (its `repeat`). Nothing runs until the
// user adds it. Only actions that can be repeated as they are become habits;
// moving around the app never does.
//
// Pure: no services, no clock of its own.

import type { WorkflowDoc } from './workflowTypes.js';
import { titleCase } from '../../ui/format.js';
import { habitKey } from '../../openclaw/mind/habitDetector.js';

/** The slice of a habit reading this builder needs (see mind/habitDetector). */
export interface HabitLike {
  /** The habit's dedupe key ("action@HH:MM"); derived from the time when absent. */
  readonly key?: string;
  /** The observed action: "source:title", e.g. "dashboard:refresh AI News". */
  readonly action: string;
  /** "08:05"-style typical time, or null. */
  readonly typicalTime: string | null;
  /** Minutes since midnight, or null. */
  readonly typicalMinuteOfDay: number | null;
  readonly daysObserved?: number;
  /** The command that repeats the action. */
  readonly repeat: { readonly commandId: string; readonly args?: readonly unknown[] };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function minutesToClock(minuteOfDay: number): string {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minuteOfDay)));
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

/** What the user did, in words: the action without its source ("refresh AI News"). */
export function habitWords(action: string): string {
  const i = action.indexOf(':');
  return (i >= 0 ? action.slice(i + 1) : action).trim() || action;
}

/**
 * The suggested workflow for a habit: a daily schedule at the typical time
 * and one step, the command that does the action. Disabled, source
 * 'suggested', and stamped with the habit's key (action plus session time)
 * so the same habit is never suggested twice while a second session of the
 * same action still can be.
 */
export function habitToWorkflow(habit: HabitLike): Omit<WorkflowDoc, 'id' | 'createdAt' | 'updatedAt'> {
  const time = habit.typicalTime ?? minutesToClock(habit.typicalMinuteOfDay ?? 9 * 60);
  const doing = habitWords(habit.action);
  const title = titleCase(doing);
  const days = habit.daysObserved && habit.daysObserved > 1 ? `${habit.daysObserved} days` : 'most days';
  return {
    name: `Daily At ${time}: ${title}`,
    description: `On ${days} around ${time} you did this by hand (${doing}). Add it and it is done for you at ${time} each day.`,
    class: 'quiet',
    enabled: false,
    source: 'suggested',
    suggestedFrom: habit.key
      ?? (habit.typicalMinuteOfDay !== null && habit.typicalMinuteOfDay !== undefined
        ? habitKey(habit.action, habit.typicalMinuteOfDay)
        : habit.action),
    nodes: [
      { id: 't', label: `Daily At ${time}`, kind: 'trigger.schedule', spec: { kind: 'daily', time }, x: 40, y: 80 },
      { id: 'a', label: title, kind: 'action.command', commandId: habit.repeat.commandId, ...(habit.repeat.args ? { args: habit.repeat.args } : {}), x: 280, y: 80 },
    ],
    edges: [{ from: 't', to: 'a' }],
  };
}
