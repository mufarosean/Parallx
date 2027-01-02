// agentsServices.ts — how the Agents built-in reaches the autonomy services.
//
// Shared by the view (main.ts) and the presence layer (agentsPresence.ts).
// The services can register after this built-in activates, so they are
// resolved again on every read; a found instance is never dropped.

import type { IDisposable } from '../../platform/lifecycle.js';
import {
  IAutonomyFeatureFlagsService,
  IAutonomyLogService,
  IUnifiedAIConfigService,
} from '../../services/serviceTypes.js';
import type { AutonomyLogService } from '../../services/autonomyLogService.js';
import type { IUnifiedAIConfigService as IUnifiedConfig } from '../../aiSettings/unifiedConfigTypes.js';
import { IWorkflowService, type WorkflowService } from '../../services/workflows/workflowService.js';
import { FLAG_PAUSED_GLOBAL, type AutonomyFeatureFlagsService } from '../../services/autonomyFeatureFlags.js';
import { ICronService, type CronService, type ICronJob } from '../../openclaw/openclawCronService.js';
import { buildAgentsSnapshot, type IAgentsSnapshot, type ILiveRun } from './agentsModel.js';
import { IChatService, ILanguageModelsService } from '../../services/chatTypes.js';
import type { ILanguageModelsService as ILms } from '../../services/chatTypes.js';
import type { Event } from '../../platform/events.js';
import type { IActiveBackgroundRun } from '../../services/chatService.js';

/** The part of the chat service that knows which background runs are going. */
export interface IAgentsChatRuns {
  readonly onDidChangeRuns?: Event<void>;
  getActiveRuns?(): readonly IActiveBackgroundRun[];
  cancelRequest(sessionId: string): void;
}

export interface ParallxApi {
  views: {
    registerViewProvider(
      viewId: string,
      provider: { createView(container: HTMLElement): IDisposable },
      options?: { name?: string; icon?: string },
    ): IDisposable;
    setBadge(containerId: string, badge: { count?: number; dot?: boolean } | undefined): void;
  };
  editors: {
    registerEditorProvider(
      typeId: string,
      provider: { createEditorPane(container: HTMLElement, input?: unknown): IDisposable },
    ): IDisposable;
    openEditor(options: { typeId: string; title: string; icon?: string; instanceId: string }): Promise<unknown>;
  };
  commands: {
    registerCommand(commandId: string, handler: (...args: unknown[]) => unknown): IDisposable;
    executeCommand<T = unknown>(id: string, ...args: unknown[]): Promise<T>;
  };
  services: {
    has(id: unknown): boolean;
    get<T>(id: unknown): T;
  };
  window: {
    showWarningMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showInformationMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showErrorMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    createStatusBarItem(alignment?: number, priority?: number): {
      text: string;
      tooltip: string | undefined;
      command: string | undefined;
      name: string | undefined;
      htmlElement: HTMLElement | undefined;
      show(): void;
      hide(): void;
      dispose(): void;
    };
  };
}

export interface IAgentsServices {
  flags?: AutonomyFeatureFlagsService;
  cron?: CronService;
  log?: AutonomyLogService;
  workflows?: WorkflowService;
  config?: IUnifiedConfig;
  chat?: IAgentsChatRuns;
  models?: ILms;
}

export const svc: IAgentsServices = {};

export function resolveServices(api: ParallxApi): void {
  const get = <T>(id: unknown): T | undefined => (api.services.has(id) ? api.services.get<T>(id) : undefined);
  svc.flags ??= get<AutonomyFeatureFlagsService>(IAutonomyFeatureFlagsService);
  svc.cron ??= get<CronService>(ICronService);
  svc.log ??= get<AutonomyLogService>(IAutonomyLogService);
  svc.workflows ??= get<WorkflowService>(IWorkflowService);
  svc.config ??= get<IUnifiedConfig>(IUnifiedAIConfigService);
  svc.chat ??= get<IAgentsChatRuns>(IChatService);
  svc.models ??= get<ILms>(ILanguageModelsService);
}

/**
 * Background runs going now, with where each stands with the model: queued
 * behind your chat, queued behind another run, or working.
 */
export function readLiveRuns(): readonly ILiveRun[] {
  const runs = svc.chat?.getActiveRuns?.() ?? [];
  const broker = svc.models?.getEngineBroker?.();
  const held = new Set((broker?.snapshot() ?? []).filter((e) => e.held).map((e) => e.engine));
  return runs.map((r) => {
    const state = broker?.getRunState(r.runId);
    return {
      runId: r.runId,
      origin: r.origin,
      label: r.label,
      startedAt: r.startedAt,
      engine: state,
      behindChat: state === 'waiting' && held.size > 0,
      preemptions: broker?.preemptions(r.runId) ?? 0,
    };
  });
}

/** Subscribe to every source of change; returns one disposable. */
export function onAnyChange(listener: () => void): IDisposable {
  const subs: IDisposable[] = [];
  if (svc.flags) subs.push(svc.flags.onDidChange(() => listener()));
  if (svc.cron) subs.push(svc.cron.onDidChangeJobs(() => listener()));
  if (svc.log) subs.push(svc.log.onDidChange(() => listener()));
  if (svc.workflows) subs.push(svc.workflows.onDidChangeWorkflows(() => listener()));
  if (svc.config) subs.push(svc.config.onDidChangeConfig(() => listener()));
  if (svc.chat?.onDidChangeRuns) subs.push(svc.chat.onDidChangeRuns(() => listener()));
  // The broker changes on every model call, your chat's included. Only a
  // change in where a background run stands is news here (and a read of the
  // run history on each of your chat's steps would be waste).
  const broker = svc.models?.getEngineBroker?.();
  if (broker) {
    let last = '';
    const key = () => readLiveRuns().map((r) => `${r.runId}:${r.engine ?? ''}:${r.behindChat ? 1 : 0}:${r.preemptions ?? 0}`).join('|');
    last = key();
    subs.push(broker.onDidChange(() => {
      const next = key();
      if (next !== last) { last = next; listener(); }
    }));
  }
  return { dispose: () => { for (const d of subs) d.dispose(); } };
}

/**
 * Whether a scheduled job is one the user made and a routine can express:
 * a recurring agent turn. Jobs extensions own (dotted ids such as
 * `flashcards.daily`), one-shots, self-deleting jobs and system events stay
 * on the internal scheduler. Test seam.
 */
export function isConvertibleJob(job: Pick<ICronJob, 'name' | 'schedule' | 'payload' | 'deleteAfterRun'>): boolean {
  if (!job.payload.agentTurn?.trim() || job.payload.systemEvent) return false;
  if (job.deleteAfterRun || job.schedule.at) return false;
  if (/^[\w-]+(\.[\w-]+)+$/.test(job.name)) return false;
  return true;
}

/**
 * One model for routines: a scheduled job the user made becomes a routine
 * (a workflow) and the job is removed in the same step, so it can never run
 * twice. Jobs already converted earlier (by Open As Workflow, which used to
 * leave the job running) lose their leftover job. Safe to call repeatedly.
 */
export function convertScheduledJobs(): number {
  const cron = svc.cron;
  const wf = svc.workflows;
  if (!cron || !wf) return 0;
  const converted = new Set(wf.workflows.map((w) => w.migratedFromCronId).filter((x): x is string => !!x));
  let n = 0;
  for (const job of [...cron.jobs]) {
    if (converted.has(job.id)) { cron.removeJob(job.id); n++; continue; }
    if (!isConvertibleJob(job)) continue;
    try {
      wf.migrateCronJob(job);
      cron.removeJob(job.id);
      n++;
    } catch (err) {
      console.warn('[Agents] could not convert a scheduled job:', job.name, err);
    }
  }
  return n;
}

export function isPaused(): boolean {
  return svc.flags?.isEnabled(FLAG_PAUSED_GLOBAL) ?? false;
}

export async function setPaused(paused: boolean): Promise<void> {
  await svc.flags?.setEnabled(FLAG_PAUSED_GLOBAL, paused);
}

export function readSnapshot(api: ParallxApi): IAgentsSnapshot {
  resolveServices(api);
  return buildAgentsSnapshot({ paused: isPaused(), live: readLiveRuns() });
}

