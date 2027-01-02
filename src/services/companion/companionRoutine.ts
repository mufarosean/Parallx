// companionRoutine.ts — what the companion's loop reads of a routine: whether
// it can hold it, when it falls due, and a try of one from its page.

import type { AutomationScheduleSpec } from '../../openclaw/cronScheduleSpec.js';
import type { Event } from '../../platform/events.js';
import { doneWhenOf, type WorkflowDoc, type WorkflowRun } from '../workflows/workflowTypes.js';
import type { IWorkflowScheduleOwner } from '../workflows/workflowService.js';
import type { IWorkflowRunOptions, WorkflowCompanionContext } from '../workflows/workflowRunner.js';
import { currentPeriod, type IPeriod } from './companionSchedule.js';
import type { CompanionStore } from './companionStore.js';

export function scheduleNodeOf(doc: WorkflowDoc) {
  const node = doc.nodes.find((n) => n.kind === 'trigger.schedule');
  return node && node.kind === 'trigger.schedule' ? node : undefined;
}

/** The part of the routine service the loop uses. */
export interface ICompanionRoutines {
  readonly workflows: readonly WorkflowDoc[];
  readonly onDidChangeWorkflows: Event<unknown>;
  readonly paused: boolean;
  readonly executionAttached: boolean;
  setScheduleOwner(owner: IWorkflowScheduleOwner | undefined): void;
  fireForCompanion(
    id: string,
    companion: WorkflowCompanionContext,
    settle: (run: WorkflowRun) => Promise<WorkflowRun>,
    summary?: string,
    automatic?: boolean,
    done?: IWorkflowRunOptions['done'],
  ): Promise<WorkflowRun>;
  /** When the routine service itself would next fire it, or null. */
  nextRunAt(id: string): number | null;
}

/** What chat lends the companion: a way to put a turn in front of the owner. */
export interface ICompanionChat {
  /** Send `text` as a turn in the chat panel; gives the session it runs in. */
  submit(text: string): Promise<string | undefined>;
}

/** What does work, as against reading, waiting and telling. */
export const ACTS: ReadonlySet<string> = new Set(['action.agentTurn', 'action.tool', 'action.command']);

/** A routine the loop can hold: due at a time, and with work to see done: the model's, or any that a check looks up. One that only tells him something is sent when it is due, and is done by that. */
export function holdable(doc: WorkflowDoc): boolean {
  return !!scheduleNodeOf(doc) && (!!agentTurnOf(doc) || (!!doneWhenOf(doc) && doc.nodes.some((n) => ACTS.has(n.kind))));
}

export function agentTurnOf(doc: WorkflowDoc) {
  const node = doc.nodes.find((n) => n.kind === 'action.agentTurn');
  return node && node.kind === 'action.agentTurn' ? node : undefined;
}

/** The period now falls in, of a routine due at several times: from the latest of them, to the next of any. */
export function latestPeriod(specs: readonly AutomationScheduleSpec[], now: number, anchorMs: number): IPeriod | undefined {
  const periods = specs.map((x) => currentPeriod(x, now, anchorMs)).filter((p): p is IPeriod => !!p);
  const latest = [...periods].sort((a, b) => b.start - a.start)[0];
  const ends = periods.flatMap((p) => (p.end === null ? [] : [p.end]));
  return latest && { ...latest, end: ends.length ? Math.min(...ends) : null };
}

export interface IRoutineTry {
  readonly attemptId: string;
  readonly since: number;
  end(outcome: { met: boolean; text: string }): Promise<void>;
}

/** A try is an attempt of its own in the Record: how it began, and how it ended. */
export async function beginTry(append: (draft: Parameters<CompanionStore['append']>[0]) => Promise<unknown>, name: string, since: number): Promise<IRoutineTry> {
  const attemptId = `try:${since.toString(36)}`;
  await append({ kind: 'wake', actor: 'app', attemptId, text: `${name} began (a try).`, data: { label: name, trying: true } });
  return {
    attemptId, since,
    end: async ({ met, text }) => { await append({ kind: 'check', actor: 'app', attemptId, text: met ? `Done: ${text}` : text, data: { met } }); },
  };
}
