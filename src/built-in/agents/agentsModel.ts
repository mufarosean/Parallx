// agentsModel.ts — what is running on its own now, in plain words.
//
// Pure: the services are read in agentsServices.ts and drawn elsewhere, so
// this can be tested without either.

export interface ILiveRun {
  readonly runId: string;
  readonly origin?: string;
  readonly label?: string;
  readonly startedAt: number;
  /** waiting = queued for the model; working = on it, or running tools. */
  readonly engine?: 'waiting' | 'working';
  /** Your chat holds the model right now. */
  readonly behindChat?: boolean;
  /** Times it gave way to your chat. */
  readonly preemptions?: number;
}

const ORIGIN_NAMES: Record<string, string> = {
  heartbeat: 'Heartbeat',
  cron: 'Scheduled job',
  workflow: 'Routine',
  subagent: 'Helper',
  dashboard: 'Dashboard refresh',
};

/** What a live run is doing, in words. Test seam. */
export function liveRunStep(run: ILiveRun): string {
  if (run.engine === 'waiting') return run.behindChat ? 'Waiting for the model, behind your chat' : 'Waiting for the model';
  const gaveWay = run.preemptions ? ` (paused ${run.preemptions === 1 ? 'once' : `${run.preemptions} times`} for you)` : '';
  return `Working${gaveWay}`;
}

export interface IRunningItem {
  readonly runId: string;
  readonly name: string;
  readonly step: string;
  readonly state: 'working' | 'waiting';
}

export interface IAgentsSnapshot {
  readonly paused: boolean;
  readonly running: readonly IRunningItem[];
}

export function shorten(text: string, max = 64): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
}

/** The background runs going now, the longest going first. */
export function buildAgentsSnapshot(input: { readonly paused: boolean; readonly live: readonly ILiveRun[] }): IAgentsSnapshot {
  const running = [...input.live].sort((a, b) => a.startedAt - b.startedAt).map((run): IRunningItem => ({
    runId: run.runId,
    name: run.label ? shorten(run.label, 60) : ORIGIN_NAMES[run.origin ?? ''] ?? 'Background task',
    step: liveRunStep(run),
    state: run.engine === 'waiting' ? 'waiting' : 'working',
  }));
  return { paused: input.paused, running };
}
