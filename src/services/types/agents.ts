// agents.ts — service identifiers for what runs on its own: the autonomy log, flags and the task rail.
//
// One file of services/types/; serviceTypes.ts re-exports them all, so import
// from '../serviceTypes.js' as before.

import { createServiceIdentifier } from '../../platform/types.js';
import type { IAutonomyFeatureFlagsService as IAutonomyFeatureFlagsServiceType } from '../autonomyFeatureFlags.js';
import type { IAutonomyEventLog as IAutonomyEventLogType } from '../autonomyEventLog.js';
import type { IAutonomyTaskRailService as IAutonomyTaskRailServiceType } from '../autonomyTaskRailService.js';

// ── Autonomy Log Service ────────────────────
//
// Dedicated dedicated log for heartbeat / cron / subagent results so the
// chat transcript stays clean. Identifier only here — the concrete class
// lives in src/services/autonomyLogService.ts to avoid importing UI
// boilerplate into this type-surface file.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type IAutonomyLogService = import('../autonomyLogService.js').AutonomyLogService;
export const IAutonomyLogService = createServiceIdentifier<IAutonomyLogService>('IAutonomyLogService');

// ─── IAutonomyFeatureFlagsService ────────────────────────────────
//
// Live-toggleable boolean flags that gate autonomy entry points, with the
// defaults the autonomy plan set. Followup runner + SurfaceRouter consult
// this service on every autonomous-trigger hot path.

export type IAutonomyFeatureFlagsService = IAutonomyFeatureFlagsServiceType;
export const IAutonomyFeatureFlagsService =
  createServiceIdentifier<IAutonomyFeatureFlagsServiceType>('IAutonomyFeatureFlagsService');

// ─── IAutonomyEventLog ──────────────────────────────────────────
//
// Structured ndjson event log for autonomous turns. One record per
// followup / cron firing / heartbeat tick / subagent spawn / surface route.
// Bodies, message contents, file contents — never logged. Hashes only.

export type IAutonomyEventLog = IAutonomyEventLogType;
export const IAutonomyEventLog =
  createServiceIdentifier<IAutonomyEventLogType>('IAutonomyEventLog');

// ─── IAutonomyTaskRailService ────────────────────────
//
// Read-only viewmodel that merges live in-memory autonomy log entries with
// persisted ndjson history into a single rail feed (filterable + paginated).

export type IAutonomyTaskRailService = IAutonomyTaskRailServiceType;
export const IAutonomyTaskRailService =
  createServiceIdentifier<IAutonomyTaskRailServiceType>('IAutonomyTaskRailService');
