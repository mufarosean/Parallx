// backgroundPromptRunner.ts — run a prompt as an isolated background agent
// turn on the ephemeral-session rail.
//
// Where `chat.submitPrompt` reveals the chat panel and streams into the
// user's ACTIVE session, this runner forks an ephemeral session (same
// substrate the heartbeat and cron executors use: createEphemeralSession →
// sendRequest → purge), runs one full agentic turn with the normal tools,
// and returns the outcome — the visible chat is never touched.
//
// Primary consumer: dashboard AI-widget refresh. A widget's prompt instructs
// the model to deliver its result via `dashboard_render_widget`, so the
// output lands in the widget cache mid-turn; the caller only needs ok/error.
// The runner is deliberately generic — any surface that wants headless AI
// work (automations, future extension points) can route through the same
// command.
//
// Every run is appended to the autonomy log (origin from the request,
// default 'dashboard') so background work stays auditable in one place.

import { extractFinalAssistantText } from '../../../openclaw/openclawSubagentExecutor.js';
import { ICompanionService, type CompanionService } from '../../../services/companion/companionService.js';
import { HEARTBEAT_PURPOSE_PATH, parseHeartbeatPurpose } from '../../../openclaw/heartbeatPurpose.js';
import type {
  IEphemeralSessionHandle,
  IEphemeralSessionSeed,
} from '../../../services/chatService.js';
import type {
  IChatContentPart,
  IChatSendRequestOptions,
} from '../../../services/chatTypes.js';

// ─── Narrow dependency surfaces (testable without the full chat service) ─────

export interface IBackgroundPromptChatService {
  createEphemeralSession(parentId: string, seed?: IEphemeralSessionSeed): IEphemeralSessionHandle;
  purgeEphemeralSession(handle: IEphemeralSessionHandle): void;
  /** Per-run model + context-window overrides (workflows pick both:
   *  Parallx runs local models, and num_ctx is a per-task VRAM budget). */
  updateSessionModel?(sessionId: string, modelId: string): void;
  updateSessionContextWindow?(sessionId: string, contextWindow: number | undefined): void;
  sendRequest(sessionId: string, message: string, options?: IChatSendRequestOptions): Promise<unknown>;
  getSession(sessionId: string): { messages: readonly { response: { parts: readonly IChatContentPart[] } }[] } | undefined;
  /** Cancel an in-flight request (used by the runner's own timeout). */
  cancelRequest?(sessionId: string): void;
}

export interface IBackgroundPromptAutonomyLog {
  append(input: {
    origin: string;
    requestText: string;
    content: string;
    metadata?: Readonly<Record<string, unknown>>;
  }): unknown;
}

export interface IBackgroundPromptDeps {
  readonly chatService: IBackgroundPromptChatService;
  /** Id of the active parent chat session to fork from, or undefined if none. */
  readonly getParentSessionId: () => string | undefined;
  /** Optional audit sink — every run (success or failure) is appended. */
  readonly autonomyLog?: IBackgroundPromptAutonomyLog;
  /**
   * Autonomous-session permission routing (2026-07-20 widget-refresh fix).
   * A background turn is NON-INTERACTIVE: without marking, an
   * approval-gated tool call appended a confirmation card to a chat panel
   * nobody was watching — the promise never resolved and the refresh hung
   * until the scheduler's timeout ("cycles forever, then stops with no
   * update"). Marked sessions defer gated calls to the autonomy log
   * instead, exactly like heartbeat/subagent turns.
   */
  readonly permissionService?: {
    markHeartbeatSession(sessionId: string, autonomyLevel?: unknown): void;
    unmarkHeartbeatSession(sessionId: string): void;
    markUserTaskSession(sessionId: string): void;
    unmarkUserTaskSession(sessionId: string): void;
  };
  /**
   * The companion (the loop and its Record). Every background run is written
   * into the Record as it happens; a run of the loop itself is marked so it
   * has full access; and what the owner says to a run after its last step is
   * given to it before it ends.
   */
  readonly companion?: IBackgroundPromptCompanion;
  /** Autonomy dial for autonomous-initiator sessions (heartbeat parity). */
  readonly getAutonomyLevel?: () => unknown;
  /**
   * The model that will serve this turn (the global active model — the turn
   * engine resolves it at send time). Recorded on every log entry so "which
   * model ran my refresh" is never a mystery again.
   */
  readonly getActiveModelId?: () => string | undefined;
  /**
   * Time a run's session has spent waiting for the model behind your chat
   * (the engine broker's count). Left out of the time limit, so giving way
   * to chat can never make a run time out.
   */
  readonly getWaitingMs?: (sessionId: string) => number;
  /** Activity journal — background failures must be narratable. */
  readonly activity?: {
    note(n: import('../../../services/activityJournalService.js').IActivityNote): void;
  };
}

export interface IBackgroundPromptCompanion {
  mark(sessionId: string): void;
  unmark(sessionId: string): void;
  beginRun(sessionId: string, run: {
    readonly origin: string;
    readonly label?: string;
    readonly expectationId?: string;
    readonly attemptId?: string;
  }): { dispose(): void };
  /** Words from the owner that no step of this run has read; reading takes them. */
  takeInbox(sessionId: string): readonly string[];
}

/** The companion's side of a background run, from the services that hold it. */
export function companionRunDeps(
  services: { has(id: unknown): boolean; get<T>(id: unknown): T },
  permissions: { markCompanionSession(id: string): void; unmarkCompanionSession(id: string): void } | undefined,
  readWorkspaceFile?: (relativePath: string) => Promise<string | null | undefined>,
): { companion?: IBackgroundPromptCompanion } {
  if (!permissions || !services.has(ICompanionService)) return {};
  const companion = services.get<CompanionService>(ICompanionService);
  // What he asked to be watched (the bullets under "Watch" in his watch file) is read by the loop when it looks.
  if (readWorkspaceFile) {
    companion.registerWatches(async () => {
      const content = await readWorkspaceFile(HEARTBEAT_PURPOSE_PATH).catch(() => undefined);
      return content ? parseHeartbeatPurpose(content).watches : [];
    });
  }
  return {
    companion: {
      mark: (sid) => permissions.markCompanionSession(sid),
      unmark: (sid) => permissions.unmarkCompanionSession(sid),
      beginRun: (sid, run) => companion.beginRun(sid, run),
      takeInbox: (sid) => companion.tap.takeInbox(sid),
    },
  };
}

const _recorded = new Map<string, { dispose(): void }>();

/** A run that makes its own session (the heartbeat) is in the Record from here to endRecordedRun. */
export function recordRun(services: { has(id: unknown): boolean; get<T>(id: unknown): T }, sessionId: string, origin: string): void {
  if (!services.has(ICompanionService) || _recorded.has(sessionId)) return;
  try {
    _recorded.set(sessionId, services.get<CompanionService>(ICompanionService).beginRun(sessionId, { origin, label: origin === 'heartbeat' ? 'The heartbeat' : undefined }));
  } catch { /* the record never stops a run */ }
}

export function endRecordedRun(sessionId: string): void {
  try { _recorded.get(sessionId)?.dispose(); } catch { /* best-effort */ }
  _recorded.delete(sessionId);
}

export interface IBackgroundPromptRequest {
  /** The task prompt. Required, non-empty. */
  readonly text: string;
  /** Autonomy-log origin tag. Default 'dashboard'. */
  readonly origin?: string;
  /** Human-readable label for the log — e.g. '[dashboard · Morning brief]'. */
  readonly originLabel?: string;
  /** Optional seed system framing. A sensible default is applied when omitted. */
  readonly systemMessage?: string;
  /**
   * M90 consent model — who triggered this run. 'user' = an explicit user
   * gesture (widget Refresh click): the run is consented, gated tools
   * proceed (belt defers). 'autonomous' = the AI scheduled it
   * (scheduled refresh): the autonomy dial governs. Default 'autonomous'
   * (safer: an unlabeled background run gets the stricter policy).
   */
  readonly initiator?: 'user' | 'autonomous' | 'companion';
  /** Set by the companion's loop: the expectation and attempt this run is for. */
  readonly companion?: { readonly expectationId: string; readonly attemptId: string };
  /**
   * Hard turn timeout (ms). The runner cancels the request and reports a
   * real failure instead of leaving an orphaned turn running behind a
   * scheduler race. Default 240s — under the dashboard scheduler's 300s
   * backstop, so the runner always settles first and single-flight
   * accounting stays truthful.
   */
  readonly timeoutMs?: number;
  /** Run on this model instead of the active one (local-model choice). */
  readonly modelId?: string;
  /** num_ctx override for this run (0/undefined = the model's default). */
  readonly contextWindow?: number;
}

export type IBackgroundPromptResult =
  | { readonly ok: true; readonly resultText: string; readonly model?: string }
  | { readonly ok: false; readonly error: string; readonly model?: string };

/**
 * Working time a background turn may use (waiting for the engine does not
 * count). A routine or AI widget is a whole agent turn on a local model:
 * read, look things up, deliver, several model calls each. Four minutes
 * failed such turns that were progressing; ten is the heartbeat's own limit.
 */
const DEFAULT_TIMEOUT_MS = 600_000;

/** Background turns running now (the heartbeat waits for them: see chat main). */
let inFlight = 0;
export function backgroundTurnsInFlight(): number {
  return inFlight;
}

// ─── Runner ──────────────────────────────────────────────────────────────────

const DEFAULT_SYSTEM_MESSAGE =
  'This is an automated background task turn — no user is watching it stream. '
  + 'Execute the task with your normal tools. If the task names a delivery '
  + 'channel (for example the dashboard_render_widget tool), deliver the '
  + 'finished result there. Keep any final summary text short.';

/** How many times a run is given words that arrived after its last step. */
const MAX_LATE_STEERS = 3;

export function createBackgroundPromptRunner(
  deps: IBackgroundPromptDeps,
): (req: IBackgroundPromptRequest) => Promise<IBackgroundPromptResult> {
  return async (req: IBackgroundPromptRequest): Promise<IBackgroundPromptResult> => {
    const text = typeof req?.text === 'string' ? req.text.trim() : '';
    if (!text) {
      return { ok: false, error: 'runBackgroundPrompt: a non-empty "text" prompt is required.' };
    }
    const origin = typeof req.origin === 'string' && req.origin.trim() ? req.origin.trim() : 'dashboard';
    const label = typeof req.originLabel === 'string' && req.originLabel.trim()
      ? req.originLabel.trim()
      : `[${origin}] ${text.slice(0, 80)}${text.length > 80 ? '…' : ''}`;

    const parentId = deps.getParentSessionId();
    if (!parentId) {
      return {
        ok: false,
        error: 'No chat session to run against yet. Open the chat panel once, then retry.',
      };
    }

    const handle = deps.chatService.createEphemeralSession(parentId, {
      systemMessage: req.systemMessage?.trim() || DEFAULT_SYSTEM_MESSAGE,
      firstUserMessage: text,
      // archive the run's transcript under its origin (e.g. 'dashboard')
      // so it's reopenable from the autonomy log like a chat session.
      archiveOrigin: origin,
      label: typeof req.originLabel === 'string' && req.originLabel.trim() ? req.originLabel.trim() : undefined,
      // A Refresh you clicked runs like a chat turn; a scheduled one waits its turn in the background.
      waitedOn: req.initiator === 'user',
    });
    if (req.modelId) {
      deps.chatService.updateSessionModel?.(handle.sessionId, req.modelId);
    }
    if (typeof req.contextWindow === 'number' && req.contextWindow > 0) {
      deps.chatService.updateSessionContextWindow?.(handle.sessionId, req.contextWindow);
    }


    // the initiator sets the session's consent policy. 'user' runs
    // (a Refresh click) are consented: gated tools proceed, the belt
    // defers. 'autonomous' runs follow the autonomy dial. Either way the
    // session is headless, so nothing can prompt — marking guarantees it.
    // A run of the companion's loop has full access: it is marked as such,
    // and no dial applies to it.
    // Every run nobody started by hand is the companion's: a routine's turn
    // the loop fired, and a scheduled refresh alike. Without the companion
    // (it is not built in this window) the older marking stands.
    const initiator = req.initiator === 'user' ? 'user'
      : deps.companion ? 'companion'
      : 'autonomous';
    try {
      if (initiator === 'user') deps.permissionService?.markUserTaskSession(handle.sessionId);
      else if (initiator === 'companion') deps.companion?.mark(handle.sessionId);
      else deps.permissionService?.markHeartbeatSession(handle.sessionId, deps.getAutonomyLevel?.());
    } catch { /* marking is best-effort */ }
    let recording: { dispose(): void } | undefined;
    try {
      recording = deps.companion?.beginRun(handle.sessionId, {
        origin: req.companion ? 'companion' : origin,
        label: typeof req.originLabel === 'string' && req.originLabel.trim() ? req.originLabel.trim() : undefined,
        ...(req.companion ? { expectationId: req.companion.expectationId, attemptId: req.companion.attemptId } : {}),
      });
    } catch { /* the record never stops a run */ }

    // Recorded on every log entry: the model the turn engine will resolve at
    // send time. "Which model ran my refresh" must never be a mystery.
    const model = req.modelId || deps.getActiveModelId?.() || undefined;
    const timeoutMs = typeof req.timeoutMs === 'number' && req.timeoutMs > 0
      ? req.timeoutMs
      : DEFAULT_TIMEOUT_MS;

    // Its name in the Agents panel (a card's title, a routine's name).
    const named = typeof req.originLabel === 'string' && req.originLabel.trim() ? { jobName: req.originLabel.trim() } : {};
    const fail = (error: string): IBackgroundPromptResult => {
      deps.autonomyLog?.append({
        origin,
        requestText: label,
        content: `Could not finish: ${error}`,
        metadata: { background: true, error: true, sessionId: handle.sessionId, model, ...named },
      });
      deps.activity?.note({
        actor: 'ai',
        source: `chat:${origin}`,
        verb: 'background task failed',
        object: label,
        detail: model ? `${error} (model: ${model})` : error,
      });
      return { ok: false, error, model };
    };

    inFlight++; // paired with the finally below
    try {
      // The runner owns its own timeout: cancel the turn and report a REAL
      // failure rather than racing past an orphaned request (the old
      // scheduler-side race left widgets spinning on turns nobody cancelled).
      // The limit counts working time: time spent waiting for the model
      // behind your chat does not use it up.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const startedAt = Date.now();
      const timedOut = new Promise<'timeout'>((resolve) => {
        const check = () => {
          const used = Date.now() - startedAt - (deps.getWaitingMs?.(handle.sessionId) ?? 0);
          if (used >= timeoutMs) { resolve('timeout'); return; }
          timer = setTimeout(check, Math.max(250, timeoutMs - used));
        };
        timer = setTimeout(check, timeoutMs);
      });
      const turn = deps.chatService.sendRequest(handle.sessionId, text)
        .then((r) => ({ kind: 'done' as const, result: r }));
      const outcome = await Promise.race([turn, timedOut]);
      if (timer) clearTimeout(timer);

      if (outcome === 'timeout') {
        try { deps.chatService.cancelRequest?.(handle.sessionId); } catch { /* best-effort */ }
        // Give the cancellation a moment to unwind so purge archives a
        // coherent transcript; never wait on a truly wedged turn.
        await Promise.race([turn.catch(() => undefined), new Promise((r) => setTimeout(r, 5_000))]);
        return fail(`timed out after ${Math.round(timeoutMs / 1000)}s, the request was cancelled`);
      }

      // ChatService.sendRequest NEVER rejects on turn failure — provider
      // down, model missing, agent crash all come back as
      // result.errorDetails on a RESOLVED promise. Ignoring the result was
      // the black hole that reported every broken refresh as ok:true.
      const details = (outcome.result as { errorDetails?: { message?: string } } | undefined)?.errorDetails;
      if (details) {
        return fail(details.message || 'The turn failed with an unknown error.');
      }

      // What the owner said after the run's last step still gets a step.
      for (let more = 0; more < MAX_LATE_STEERS; more++) {
        const late = deps.companion?.takeInbox(handle.sessionId) ?? [];
        if (late.length === 0) break;
        const again = await deps.chatService.sendRequest(handle.sessionId, late.join('\n\n'));
        const failed = (again as { errorDetails?: { message?: string } } | undefined)?.errorDetails;
        if (failed) return fail(failed.message || 'The turn failed with an unknown error.');
      }

      const session = deps.chatService.getSession(handle.sessionId);
      let resultText = '';
      if (session && session.messages.length > 0) {
        const lastPair = session.messages[session.messages.length - 1];
        resultText = extractFinalAssistantText(lastPair.response.parts);
      }
      deps.autonomyLog?.append({
        origin,
        requestText: label,
        content: resultText || '(no final text, the result was delivered via tools)',
        metadata: { background: true, sessionId: handle.sessionId, model, ...named },
      });
      return { ok: true, resultText, model };
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    } finally {
      try {
        if (initiator === 'user') deps.permissionService?.unmarkUserTaskSession(handle.sessionId);
        else if (initiator === 'companion') deps.companion?.unmark(handle.sessionId);
        else deps.permissionService?.unmarkHeartbeatSession(handle.sessionId);
      } catch { /* best-effort */ }
      try { recording?.dispose(); } catch { /* best-effort */ }
      // Always purge — scratch state never leaks (cron-executor parity).
      deps.chatService.purgeEphemeralSession(handle);
      inFlight--;
    }
  };
}
