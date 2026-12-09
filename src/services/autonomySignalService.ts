// autonomySignalService.ts — the app-wide bus for "autonomy signals".
//
// A signal is something an extension or background process noticed in the data
// it processes and wants the heartbeat to be aware of (a budget exceeded, a sync
// failed, a feed updated). Extensions publish via `api.autonomy.signal(...)` or
// the `parallx.autonomy.signal` command; the chat extension forwards each
// accepted signal onto the heartbeat's review queue. This is the first-class
// realization of OpenClaw's per-extension `system-events`: the app's subsystems
// are the heartbeat's senses.
//
// Pure normalize + a tiny event service so the contract is testable and the
// wiring (heartbeat sink) stays in chat/main.ts.

import { createServiceIdentifier } from '../platform/types.js';
import { Disposable } from '../platform/lifecycle.js';
import { Emitter, type Event } from '../platform/events.js';

/** Rough importance of a signal — influences how the model treats it. */
export type AutonomySignalSeverity = 'info' | 'warn' | 'urgent';

/** A noteworthy thing an extension/subsystem wants the heartbeat to know about. */
export interface IAutonomySignal {
  /** Origin — the extension/tool id or subsystem name (e.g. "budget", "web-research"). */
  readonly source: string;
  /** Short machine-ish kind (e.g. "budget-exceeded", "sync-failed"). */
  readonly kind: string;
  /** One-line human summary shown to the model. Required. */
  readonly title: string;
  /** Optional longer detail. */
  readonly detail?: string;
  /** Importance. Defaults to "info". */
  readonly severity: AutonomySignalSeverity;
  /**
   * Who caused the underlying event, when the publisher can tell. The signal
   * bus is otherwise actor-blind, and consumers that measure HUMAN behavior
   * (habit detection, the capability meter's human denominator, journal
   * attribution) must not count agent-caused events as the user's. Absent
   * means unknown — consumers should treat unknown per their own bias
   * (perception: include; human-metrics: include only for sources that are
   * user-gesture surfaces).
   */
  readonly actor?: 'user' | 'agent';
  /**
   * false: ongoing work (editing a page), not a discrete action, so habit
   * detection does not learn it ("you edit X every morning" is not a task to
   * automate). Absent means it may be learned.
   */
  readonly habit?: boolean;
  /**
   * How to do this action again: a command, with its arguments, that repeats
   * it exactly (refresh this widget, say). Only an action that carries one
   * can become a habit the app suggests automating, because only it can be
   * run on a schedule as it is. Absent means it is not learned as a habit.
   */
  readonly repeat?: IAutonomySignalRepeat;
}

export interface IAutonomySignalRepeat {
  readonly commandId: string;
  readonly args?: readonly unknown[];
}

function coerceRepeat(v: unknown): IAutonomySignalRepeat | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  const commandId = typeof r.commandId === 'string' ? r.commandId.trim() : '';
  if (!commandId) return undefined;
  if (r.args === undefined) return { commandId };
  if (!Array.isArray(r.args)) return undefined;
  try {
    // Stored with the habit and in a routine: plain data only.
    return { commandId, args: JSON.parse(JSON.stringify(r.args)) as unknown[] };
  } catch { return undefined; }
}

function coerceString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

/**
 * Validate + coerce a raw payload into an IAutonomySignal. Returns null when
 * there's nothing meaningful to surface (no title), so a malformed call from a
 * third-party extension can never crash or spam the heartbeat.
 */
export function normalizeAutonomySignal(raw: unknown): IAutonomySignal | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const title = coerceString(r.title).trim();
  if (!title) return null;
  const severity = r.severity === 'urgent' || r.severity === 'warn' ? r.severity : 'info';
  const detail = coerceString(r.detail).trim();
  const actor = r.actor === 'user' || r.actor === 'agent' ? r.actor : undefined;
  const habit = r.habit === false ? false : undefined;
  const repeat = coerceRepeat(r.repeat);
  return {
    source: coerceString(r.source, 'extension').trim() || 'extension',
    kind: coerceString(r.kind, 'signal').trim() || 'signal',
    title: title.slice(0, 200),
    detail: detail ? detail.slice(0, 1000) : undefined,
    severity,
    actor,
    ...(habit === false ? { habit } : {}),
    ...(repeat ? { repeat } : {}),
  };
}

/**
 * Who caused a signal's event: the publisher's stamp, or for an unstamped
 * signal from the canvas (a core, user-gesture surface) the user. A tool's
 * signal counts as the user's only when the tool stamps `actor: 'user'`
 * itself; the core assumes nothing about a tool's signals.
 */
export function resolveSignalActor(sig: Pick<IAutonomySignal, 'source' | 'actor'>): 'user' | 'agent' | undefined {
  if (sig.actor) return sig.actor;
  return sig.source === 'canvas' ? 'user' : undefined;
}

export interface IAutonomySignalService {
  /** Publish a raw signal payload. Returns true if accepted, false if dropped (malformed). */
  signal(raw: unknown): boolean;
  /** Fires once per accepted signal. */
  readonly onDidSignal: Event<IAutonomySignal>;
}

export const IAutonomySignalService = createServiceIdentifier<IAutonomySignalService>('IAutonomySignalService');

export class AutonomySignalService extends Disposable implements IAutonomySignalService {
  private readonly _onDidSignal = this._register(new Emitter<IAutonomySignal>());
  readonly onDidSignal: Event<IAutonomySignal> = this._onDidSignal.event;

  signal(raw: unknown): boolean {
    const sig = normalizeAutonomySignal(raw);
    if (!sig) return false;
    this._onDidSignal.fire(sig);
    return true;
  }
}
