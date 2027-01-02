// companionRoutineRuns.ts — a routine's run that no turn of the model tells
// of, written into the Record as the run ends.
//
// A turn that ran is in the Record already, and so is every try the loop
// makes at a routine it holds. What is left: a routine of only commands,
// tools and notices; one whose turn was never reached; one that went wrong
// after its turn; and one held back for his approval.

import type { WorkflowRun } from '../workflows/workflowTypes.js';
import type { CompanionService } from './companionService.js';

/** The steps of a run that are told nowhere else, or nothing when all of it is. Test seam. */
export function untoldSteps(run: Pick<WorkflowRun, 'status' | 'nodes'>): WorkflowRun['nodes'] | undefined {
  if (run.status !== 'ok' && run.status !== 'error' && run.status !== 'gated') return undefined; // held back by a pause: it did not run
  const turns = run.nodes.filter((n) => n.kind === 'action.agentTurn' && (n.status === 'ok' || n.status === 'error'));
  // A turn that failed says so itself; one that worked leaves only what went wrong after it.
  if (turns.length > 0 && (run.status === 'ok' || turns.some((n) => n.status === 'error'))) return undefined;
  return run.nodes.filter((n) => !turns.includes(n) && !!(n.error ?? n.summary));
}

export async function recordRoutineRun(companion: CompanionService | undefined, run: WorkflowRun): Promise<void> {
  const steps = companion ? untoldSteps(run) : undefined;
  if (!companion || !steps) return;
  const held = (await companion.listExpectations()).some((v) => v.sourceRoutineId === run.workflowId);
  if (held && run.nodes.some((n) => n.kind === 'action.agentTurn')) return; // the loop says how its own try ended
  const mine = companion.beginToolRun('workflow', run.workflowName);
  for (const n of steps) mine.report(`${n.label}: ${n.error ?? n.summary}`, { isError: !!n.error });
  mine.end(run.status === 'gated' ? 'It was held back and did not finish.' : run.error ?? (run.status === 'ok' ? 'Finished.' : 'It did not finish.'), { ok: run.status === 'ok' });
}
