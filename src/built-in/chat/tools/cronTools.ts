// cronTools.ts — 8 cron tool actions
//
// Upstream parity:
//   - cron-tool.ts:1-541 @ github.com/openclaw/openclaw — exposes 8 actions:
//     status, list, add, update, remove, run, runs, wake
//   - CronService (openclawCronService.ts) — D4 17/17 ALIGNED, 77 unit tests
//
// Parallx adaptation:
//   - One tool per action (matches M11 tool surface; upstream had one tool
//     with a union "action" field)
//   - Approval gating (cron_add / cron_update / cron_remove = requires-approval;
//     cron_status / cron_list / cron_runs / cron_run / cron_wake = free) is
//     sourced from `cronToolPermissionLevel` in openclawToolPolicy.ts so both
//     registration and introspection share the same rule
//   - Outputs are shallow JSON summaries suitable for direct model consumption
//     — ICronJob / ICronRunResult already carry only JSON-safe fields
//
// Ship-thin scope: the cron executor itself emits surface
// deliveries only (no LLM call). These tools fully drive the scheduler —
// add/update/remove/list/etc. work end-to-end today. Only the *effect of
// firing* is thin until M59's isolated-turn substrate lands.

import type {
  IChatTool,
  ICancellationToken,
  IToolResult,
} from '../../../services/chatTypes.js';
import { answering, BadArgument, flagArg, numberArg, objectArg, oneOfArg, wordsArg } from './toolArgs.js';
import type {
  CronService,
  ICronJob,
  ICronJobCreateParams,
  ICronJobUpdateParams,
  ICronPayload,
  ICronRunResult,
  ICronSchedule,
} from '../../../openclaw/openclawCronService.js';
import { computeNextRun } from '../../../openclaw/openclawCronService.js';
import { cronToolPermissionLevel } from '../../../openclaw/openclawToolPolicy.js';

// Type-only re-export so test + documentation consumers can pin to the real
// scheduler class via this module when desired.
export type { CronService };

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/**
 * Narrow view of the scheduler this tool surface needs. Keeping it narrow
 * lets tests pass a fake without recreating the whole CronService.
 */
export interface ICronToolHost {
  addJob(params: ICronJobCreateParams): ICronJob;
  updateJob(id: string, params: ICronJobUpdateParams): ICronJob;
  removeJob(id: string): boolean;
  getJob(id: string): ICronJob | undefined;
  runJob(id: string): Promise<ICronRunResult>;
  wake(): Promise<void>;
  readonly jobs: readonly ICronJob[];
  readonly runHistory: readonly ICronRunResult[];
  getJobRuns(jobId: string): readonly ICronRunResult[];
  status(): { jobCount: number; runningJobs: number; timerActive: boolean; totalRuns: number };
}

function failure(message: string): IToolResult {
  return { content: JSON.stringify({ ok: false, error: message }), isError: true };
}

function success(payload: Record<string, unknown>): IToolResult {
  return { content: JSON.stringify({ ok: true, ...payload }) };
}

// Models misread raw epoch ms — attach local human-readable times to every
// job/run the model sees so it reports schedules instead of (mis)computing
// them (same contract as the planner tools' localTimes echo).
function fmtLocal(ms: number): string {
  const d = new Date(ms);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function jobWithLocalTimes(job: ICronJob): Record<string, unknown> {
  return {
    ...job,
    nextRunAtLocal: job.nextRunAt !== null ? fmtLocal(job.nextRunAt) : null,
    lastRunAtLocal: job.lastRunAt !== null ? fmtLocal(job.lastRunAt) : null,
  };
}

type Args = Record<string, unknown>;

function readSchedule(args: Args): ICronSchedule | undefined {
  const raw = objectArg(args, 'schedule', ['at', 'every', 'cron']);
  return raw && { at: wordsArg(raw, 'at'), every: wordsArg(raw, 'every'), cron: wordsArg(raw, 'cron') };
}

/** What the job does: only what was sent, and never an empty one, which would fire and do nothing. */
function readPayload(args: Args): ICronPayload | undefined {
  const raw = objectArg(args, 'payload', ['agentTurn', 'systemEvent']);
  if (!raw) return undefined;
  const agentTurn = wordsArg(raw, 'agentTurn');
  const systemEvent = objectArg(raw, 'systemEvent');
  if (!agentTurn && !(systemEvent && Object.keys(systemEvent).length)) {
    throw new BadArgument('`payload` says what the job does and is empty. Set payload.agentTurn to the instruction to run each time, e.g. {"agentTurn": "Remind the user to water the plants."}. Nothing was done.');
  }
  return { ...(agentTurn ? { agentTurn } : {}), ...(systemEvent ? { systemEvent } : {}) };
}

function readSettings(args: Args) {
  const contextMessages = numberArg(args, 'contextMessages', { min: 0, max: 10 });
  return {
    wakeMode: oneOfArg(args, 'wakeMode', ['now', 'next-heartbeat']),
    contextMessages,
    enabled: flagArg(args, 'enabled'),
    description: wordsArg(args, 'description'),
    deleteAfterRun: flagArg(args, 'deleteAfterRun'),
  };
}

/** Why a job on this schedule would never run, or null. A schedule that is not valid is the scheduler's to refuse. */
function neverRuns(schedule: ICronSchedule): string | null {
  let next: number | null;
  try { next = computeNextRun(schedule, Date.now(), Date.now()); } catch { return null; }
  if (next !== null) return null;
  if (schedule.at) return Number.isFinite(computeNextRun({ at: schedule.at }, 0) ?? NaN)
    ? `schedule.at "${schedule.at}" has already passed (it is ${fmtLocal(Date.now())} now), so the job would never run. Nothing was done.` : null;
  return schedule.cron ? `No day in the next year fits the cron expression "${schedule.cron}", so the job would never run. Nothing was done.` : null;
}

const jobNames = (host: ICronToolHost): string => host.jobs.map((j) => `${j.id} "${j.name}"`).join(', ') || 'none';
const noSuchJob = (host: ICronToolHost, id: string): IToolResult => failure(`There is no job with id "${id}". Nothing was done. The jobs: ${jobNames(host)}.`);

/** The fields an update changed, before and after. */
function changesOf(before: ICronJob, after: ICronJob): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of ['name', 'schedule', 'payload', 'wakeMode', 'contextMessages', 'enabled', 'description', 'deleteAfterRun'] as const) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) out[key] = { from: before[key] ?? null, to: after[key] ?? null };
  }
  return out;
}

function missingHost(): IToolResult {
  return failure('Cron service not available');
}

// ---------------------------------------------------------------------------
// Shared JSON schema fragments
// ---------------------------------------------------------------------------

const SCHEDULE_SCHEMA = {
  type: 'object',
  description: 'Exactly one of at / every / cron must be set.',
  properties: {
    at: { type: 'string', description: 'One-shot datetime. Zone-less ISO like "2026-07-20T09:00" is the user\'s LOCAL time (preferred — do NOT append "Z", that means UTC and fires hours off); "YYYY-MM-DD" = local midnight.' },
    every: { type: 'string', description: 'Repeat interval (e.g. "5m", "1h").' },
    cron: { type: 'string', description: '5-field cron expression, evaluated in the user\'s LOCAL timezone ("0 9 * * *" = 9am on their wall clock).' },
  },
};

const PAYLOAD_SCHEMA = {
  type: 'object',
  properties: {
    agentTurn: { type: 'string', description: 'Agent turn message to run on fire.' },
    systemEvent: { type: 'object', description: 'Structured system event to emit.' },
  },
};

// ---------------------------------------------------------------------------
// cron_status
// ---------------------------------------------------------------------------

export function createCronStatusTool(host: ICronToolHost | undefined): IChatTool {
  const name = 'cron_status';
  return {
    name,
    description: 'Cron scheduler status.',
    parameters: { type: 'object', properties: {} },
    requiresConfirmation: false,
    permissionLevel: cronToolPermissionLevel(name),
    category: 'cron',
    source: 'built-in',
    handler: async (_args, _token: ICancellationToken): Promise<IToolResult> => {
      if (!host) return missingHost();
      return success({ status: host.status() });
    },
  };
}

// ---------------------------------------------------------------------------
// cron_list
// ---------------------------------------------------------------------------

export function createCronListTool(host: ICronToolHost | undefined): IChatTool {
  const name = 'cron_list';
  return {
    name,
    description: 'List scheduled cron jobs.',
    parameters: { type: 'object', properties: {} },
    requiresConfirmation: false,
    permissionLevel: cronToolPermissionLevel(name),
    category: 'cron',
    source: 'built-in',
    handler: async (_args, _token): Promise<IToolResult> => {
      if (!host) return missingHost();
      return success({ now: fmtLocal(Date.now()), jobs: host.jobs.map(jobWithLocalTimes) });
    },
  };
}

// ---------------------------------------------------------------------------
// cron_add
// ---------------------------------------------------------------------------

export function createCronAddTool(host: ICronToolHost | undefined): IChatTool {
  const name = 'cron_add';
  return {
    name,
    description: 'Schedule a cron job. Exactly one of schedule.at/every/cron.',
    parameters: {
      type: 'object',
      required: ['name', 'schedule', 'payload'],
      properties: {
        name: { type: 'string', description: 'Job name.' },
        schedule: SCHEDULE_SCHEMA,
        payload: PAYLOAD_SCHEMA,
        wakeMode: { type: 'string', enum: ['now', 'next-heartbeat'] },
        contextMessages: { type: 'number', description: 'Recent messages to include on fire (0–10).' },
        enabled: { type: 'boolean' },
        description: { type: 'string' },
        deleteAfterRun: { type: 'boolean', description: 'Auto-remove after first successful run.' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: cronToolPermissionLevel(name),
    category: 'cron',
    source: 'built-in',
    handler: answering(async (args): Promise<IToolResult> => {
      if (!host) return missingHost();
      const jobName = wordsArg(args, 'name');
      if (!jobName) return failure('Missing required argument: name');
      const schedule = readSchedule(args);
      if (!schedule) return failure('Missing required argument: schedule');
      const payload = readPayload(args);
      if (!payload) return failure('Missing required argument: payload');
      const settings = readSettings(args);
      const same = host.jobs.find((j) => j.name.trim().toLowerCase() === jobName.toLowerCase());
      if (same) return failure(`There is already a job named "${same.name}" (${same.id}${same.enabled ? '' : ', off'}). Nothing was added. Change it with cron_update, or give this one another name.`);
      const never = neverRuns(schedule);
      if (never) return failure(never);
      try {
        const job = host.addJob({
          name: jobName,
          schedule,
          payload,
          ...settings,
        });
        return success({ job: jobWithLocalTimes(job) });
      } catch (err) {
        return failure(err instanceof Error ? err.message : String(err));
      }
    }, failure),
  };
}

// ---------------------------------------------------------------------------
// cron_update
// ---------------------------------------------------------------------------

export function createCronUpdateTool(host: ICronToolHost | undefined): IChatTool {
  const name = 'cron_update';
  return {
    name,
    description: 'Change a cron job. Only what you send changes; the rest of the job stays as it is.',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Job id.' },
        name: { type: 'string' },
        schedule: SCHEDULE_SCHEMA,
        payload: PAYLOAD_SCHEMA,
        wakeMode: { type: 'string', enum: ['now', 'next-heartbeat'] },
        contextMessages: { type: 'number' },
        enabled: { type: 'boolean' },
        description: { type: 'string' },
        deleteAfterRun: { type: 'boolean' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: cronToolPermissionLevel(name),
    category: 'cron',
    source: 'built-in',
    handler: answering(async (args): Promise<IToolResult> => {
      if (!host) return missingHost();
      const id = wordsArg(args, 'id');
      if (!id) return failure('Missing required argument: id');
      const before = host.getJob(id);
      if (!before) return noSuchJob(host, id);
      const payload = readPayload(args);
      const patch: ICronJobUpdateParams = {
        name: wordsArg(args, 'name'),
        schedule: readSchedule(args),
        payload: payload && { ...before.payload, ...payload },
        ...readSettings(args),
      };
      if (Object.values(patch).every((v) => v === undefined)) return failure('Nothing to change was sent. Send the fields that should change.');
      if (patch.schedule || patch.enabled === true) {
        const never = (patch.enabled ?? before.enabled) ? neverRuns(patch.schedule ?? before.schedule) : null;
        if (never) return failure(never);
      }
      try {
        const job = host.updateJob(id, patch);
        const changed = changesOf(before, job);
        if (Object.keys(changed).length === 0) return failure('The job already has exactly these values, so nothing was changed.');
        return success({ changed, job: jobWithLocalTimes(job) });
      } catch (err) {
        return failure(err instanceof Error ? err.message : String(err));
      }
    }, failure),
  };
}

// ---------------------------------------------------------------------------
// cron_remove
// ---------------------------------------------------------------------------

export function createCronRemoveTool(host: ICronToolHost | undefined): IChatTool {
  const name = 'cron_remove';
  return {
    name,
    description: 'Remove a cron job.',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Job id.' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: cronToolPermissionLevel(name),
    category: 'cron',
    source: 'built-in',
    handler: answering(async (args): Promise<IToolResult> => {
      if (!host) return missingHost();
      const id = wordsArg(args, 'id');
      if (!id) return failure('Missing required argument: id');
      const job = host.getJob(id);
      if (!job || !host.removeJob(id)) return noSuchJob(host, id);
      // The whole job is given back, so cron_add can make it again.
      const { name: jobName, schedule, payload, wakeMode, contextMessages, enabled, description, deleteAfterRun } = job;
      return success({ removed: true, id, removedJob: { name: jobName, schedule, payload, wakeMode, contextMessages, enabled, description, deleteAfterRun }, jobsLeft: host.jobs.length });
    }, failure),
  };
}

// ---------------------------------------------------------------------------
// cron_run
// ---------------------------------------------------------------------------

export function createCronRunTool(host: ICronToolHost | undefined): IChatTool {
  const name = 'cron_run';
  return {
    name,
    description: 'Fire a cron job immediately.',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Job id.' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: cronToolPermissionLevel(name),
    category: 'cron',
    source: 'built-in',
    handler: answering(async (args): Promise<IToolResult> => {
      if (!host) return missingHost();
      const id = wordsArg(args, 'id');
      if (!id) return failure('Missing required argument: id');
      if (!host.getJob(id)) return noSuchJob(host, id);
      try {
        const result = await host.runJob(id);
        if (!result.success) return failure(`The job "${result.jobName}" was started and failed: ${result.error ?? 'no reason was given'}`);
        return success({ result });
      } catch (err) {
        return failure(err instanceof Error ? err.message : String(err));
      }
    }, failure),
  };
}

// ---------------------------------------------------------------------------
// cron_runs
// ---------------------------------------------------------------------------

export function createCronRunsTool(host: ICronToolHost | undefined): IChatTool {
  const name = 'cron_runs';
  return {
    name,
    description: 'List cron fire history.',
    parameters: {
      type: 'object',
      properties: {
        jobId: { type: 'string', description: 'Filter to one job.' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: cronToolPermissionLevel(name),
    category: 'cron',
    source: 'built-in',
    handler: answering(async (args): Promise<IToolResult> => {
      if (!host) return missingHost();
      const jobId = wordsArg(args, 'jobId');
      const runs = jobId ? host.getJobRuns(jobId) : host.runHistory;
      if (jobId && runs.length === 0 && !host.getJob(jobId)) return noSuchJob(host, jobId);
      return success({ runs });
    }, failure),
  };
}

// ---------------------------------------------------------------------------
// cron_wake
// ---------------------------------------------------------------------------

export function createCronWakeTool(host: ICronToolHost | undefined): IChatTool {
  const name = 'cron_wake';
  return {
    name,
    description: 'Check for due cron jobs now.',
    parameters: { type: 'object', properties: {} },
    requiresConfirmation: false,
    permissionLevel: cronToolPermissionLevel(name),
    category: 'cron',
    source: 'built-in',
    handler: async (_args, _token): Promise<IToolResult> => {
      if (!host) return missingHost();
      await host.wake();
      return success({ waked: true });
    },
  };
}

// ---------------------------------------------------------------------------
// Registration bundle
// ---------------------------------------------------------------------------

/**
 * Build all 8 cron tool definitions in a single array. Order matches the
 * upstream cron-tool.ts action enum for easy diff review.
 */
export function createCronTools(host: ICronToolHost | undefined): IChatTool[] {
  return [
    createCronStatusTool(host),
    createCronListTool(host),
    createCronAddTool(host),
    createCronUpdateTool(host),
    createCronRemoveTool(host),
    createCronRunTool(host),
    createCronRunsTool(host),
    createCronWakeTool(host),
  ];
}
