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
    markHeartbeatSession(sessionId: string): void;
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
  /** A line about the run itself, written into the run as one of its steps. */
  note?(sessionId: string, text: string): void;
  /** The run could not finish, and why. */
  couldNotFinish?(sessionId: string, why: string): void;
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
      note: (sid, text) => companion.tap.note(sid, text),
      couldNotFinish: (sid, why) => companion.tap.couldNotFinish(sid, why),
    },
  };
}

const _recorded = new Map<string, { dispose(): void }>();

/** A run that makes its own session (the heartbeat) is in the Record from here to endRecordedRun. */
export function recordRun(services: { has(id: unknown): boolean; get<T>(id: unknown): T }, sessionId: string, origin: string, label?: string): void {
  if (!services.has(ICompanionService) || _recorded.has(sessionId)) return;
  try {
    _recorded.set(sessionId, services.get<CompanionService>(ICompanionService).beginRun(sessionId, { origin, label: label ?? (origin === 'heartbeat' ? 'The heartbeat' : undefined) }));
  } catch { /* the record never stops a run */ }
}

/** A turn of a recorded run: one that ends in an error says why in the run. */
export async function recordedTurn<T>(services: { has(id: unknown): boolean; get<T>(id: unknown): T }, sessionId: string, turn: Promise<T>): Promise<T> {
  const failed = (why: string): void => { if (_recorded.has(sessionId)) services.get<CompanionService>(ICompanionService).tap.couldNotFinish(sessionId, why); };
  try {
    const result = await turn;
    const details = (result as { errorDetails?: { message?: string } } | undefined)?.errorDetails;
    if (details) failed(details.message ?? '');
    return result;
  } catch (err) { failed(err instanceof Error ? err.message : String(err)); throw err; }
}

/** The chat service for work that makes its own session: each session is a run in the Record, from its making to its end. */
export function recordedSessions<S extends { createEphemeralSession(p: string, seed?: { readonly label?: string }): { readonly sessionId: string }; purgeEphemeralSession(h: never): void; sendRequest(sid: string, msg: string, opts?: never): Promise<unknown> }>(services: { has(id: unknown): boolean; get<T>(id: unknown): T }, origin: string, chat: S): S {
  return {
    ...chat,
    createEphemeralSession: (parent: string, seed?: { readonly label?: string }) => {
      const handle = chat.createEphemeralSession(parent, seed);
      recordRun(services, handle.sessionId, origin, seed?.label);
      return handle;
    },
    sendRequest: (sid: string, msg: string, opts?: never) => recordedTurn(services, sid, chat.sendRequest(sid, msg, opts)),
    purgeEphemeralSession: (handle: { readonly sessionId: string }) => { endRecordedRun(handle.sessionId); chat.purgeEphemeralSession(handle as never); },
  } as S;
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
  readonly companion?: { readonly expectationId?: string; readonly attemptId: string };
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

/**
 * How many more rounds a run gets when a round uses every tool step it has
 * (the Max Iterations setting) before the work is done. Each round is a turn
 * of its own, with its own time limit. A run still unfinished after these is
 * reported as not finished, never as done.
 */
export const MAX_STEP_LIMIT_CONTINUES = 5;
const CONTINUE_PROMPT = 'You used every tool step this turn allows before the task was finished. '
  + 'Continue from where you left off: do not start again, and do not repeat work already done.';

/** The tool steps a turn had, when it stopped at that limit with the work unfinished. */
function stoppedAtStepLimit(result: unknown): number | undefined {
  const flag = (result as { metadata?: { stoppedAtStepLimit?: { steps?: unknown } } } | undefined)?.metadata?.stoppedAtStepLimit;
  if (!flag) return undefined;
  return typeof flag.steps === 'number' ? flag.steps : 0;
}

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


    // Whoever started it, nobody is watching it: once marked it has full
    // access (PermissionService.hasFullAccess). The mark says who to name.
    // Every run nobody started by hand is the companion's: a routine's turn
    // the loop fired, and a scheduled refresh alike. Without the companion
    // (it is not built in this window) the older marking stands.
    const initiator = req.initiator === 'user' ? 'user'
      : deps.companion ? 'companion'
      : 'autonomous';
    try {
      if (initiator === 'user') deps.permissionService?.markUserTaskSession(handle.sessionId);
      else if (initiator === 'companion') deps.companion?.mark(handle.sessionId);
      else deps.permissionService?.markHeartbeatSession(handle.sessionId);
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
      try { deps.companion?.couldNotFinish?.(handle.sessionId, error); } catch { /* the record never stops a run */ }
      return { ok: false, error, model };
    };

    inFlight++; // paired with the finally below
    try {
      // The runner owns its own timeout: cancel the turn and report a REAL
      // failure rather than racing past an orphaned request (the old
      // scheduler-side race left widgets spinning on turns nobody cancelled).
      // The limit counts working time: time spent waiting for the model
      // behind your chat does not use it up.
      // One round of the run: a turn, raced against its working-time limit.
      const runRound = async (message: string): Promise<{ result: unknown } | 'timeout'> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const startedAt = Date.now();
        const waitedBefore = deps.getWaitingMs?.(handle.sessionId) ?? 0;
        const timedOut = new Promise<'timeout'>((resolve) => {
          const check = () => {
            const used = Date.now() - startedAt - ((deps.getWaitingMs?.(handle.sessionId) ?? 0) - waitedBefore);
            if (used >= timeoutMs) { resolve('timeout'); return; }
            timer = setTimeout(check, Math.max(250, timeoutMs - used));
          };
          timer = setTimeout(check, timeoutMs);
        });
        const turn = deps.chatService.sendRequest(handle.sessionId, message)
          .then((r) => ({ result: r }));
        const outcome = await Promise.race([turn, timedOut]);
        if (timer) clearTimeout(timer);
        if (outcome === 'timeout') {
          try { deps.chatService.cancelRequest?.(handle.sessionId); } catch { /* best-effort */ }
          // Give the cancellation a moment to unwind so purge archives a
          // coherent transcript; never wait on a truly wedged turn.
          await Promise.race([turn.catch(() => undefined), new Promise((r) => setTimeout(r, 5_000))]);
        }
        return outcome;
      };
      const timeoutError = `timed out after ${Math.round(timeoutMs / 1000)}s, the request was cancelled`;
      // ChatService.sendRequest NEVER rejects on turn failure — provider
      // down, model missing, agent crash all come back as
      // result.errorDetails on a RESOLVED promise. Ignoring the result was
      // the black hole that reported every broken refresh as ok:true.
      const errorOf = (result: unknown): string | undefined => {
        const details = (result as { errorDetails?: { message?: string } } | undefined)?.errorDetails;
        return details ? (details.message || 'The turn failed with an unknown error.') : undefined;
      };

      // One message carried to its end: a round that used every tool step it
      // had stopped in the middle of the work; nothing is wrong, it needs
      // more steps. It goes on in the same session, by itself, and says so in
      // the run as it does. Gives the error that ended it, if one did.
      let continues = 0;
      const carry = async (message: string): Promise<string | undefined> => {
        let outcome = await runRound(message);
        for (let round = 0; ; round++) {
          if (outcome === 'timeout') return timeoutError;
          const failed = errorOf(outcome.result);
          if (failed) return failed;
          const stepsUsed = stoppedAtStepLimit(outcome.result);
          if (stepsUsed === undefined) return undefined;
          if (round >= MAX_STEP_LIMIT_CONTINUES) {
            return `it used all ${stepsUsed || 'its'} tool steps in each of ${round + 1} rounds and was still working. `
              + 'Raise Max Iterations in AI Settings, or make the task smaller.';
          }
          continues++;
          const line = `Used all ${stepsUsed || 'its'} tool steps before finishing; continuing (round ${round + 2} of ${MAX_STEP_LIMIT_CONTINUES + 1}).`;
          try { deps.companion?.note?.(handle.sessionId, line); } catch { /* the record never stops a run */ }
          deps.activity?.note({ actor: 'ai', source: `chat:${origin}`, verb: 'background task continued', object: label, detail: line });
          outcome = await runRound(CONTINUE_PROMPT);
        }
      };

      const failed = await carry(text);
      if (failed) return fail(failed);

      // What the owner said after the run's last step still gets a step,
      // carried to its end the same way.
      for (let more = 0; more < MAX_LATE_STEERS; more++) {
        const late = deps.companion?.takeInbox(handle.sessionId) ?? [];
        if (late.length === 0) break;
        const lateFailed = await carry(late.join('\n\n'));
        if (lateFailed) return fail(lateFailed);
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
        metadata: { background: true, sessionId: handle.sessionId, model, ...named, ...(continues > 0 ? { continues } : {}) },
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
