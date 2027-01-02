// companionRunTap.ts — a run, written into the Record as it happens.
//
// A background run is a chat session. While one is lent to the Record
// (begin), every tool call it makes and every word the model says in it is
// written here: what it means to do before it does it, the call, the result,
// and its words as they stream. What the owner says to a run waits here until
// the model's next step reads it.

import type { IToolCallWords } from '../toolCallWords.js';
import type { IDisposable } from '../../platform/lifecycle.js';
import type { IRecordDraft, IRecordEntry, IRunBinding } from './companionTypes.js';

export interface IRunTapHost {
  append(draft: IRecordDraft): Promise<IRecordEntry | undefined>;
  rewrite(entry: IRecordEntry): Promise<void>;
  /** A chat that continues an attempt did something worth a fresh check. */
  onChatProgress(binding: IRunBinding): void;
  /** Start noting what the next tool call changes; undefined when it cannot be noted. */
  beginCapture?(): Promise<string | undefined>;
  /** Stop noting; gives how many things the call changed. */
  endCapture?(captureId: string): Promise<number>;
  /** A run began or stopped being followed. */
  onRunsChanged?(): void;
}

interface LiveEntry {
  text: string;
  entry?: IRecordEntry;
  creating?: Promise<void>;
  timer?: ReturnType<typeof setTimeout>;
}

interface Bound {
  readonly binding: IRunBinding;
  readonly chat: boolean;
  readonly live: Map<'said' | 'thought', LiveEntry>;
  /** What the owner said to this run, each after the message that was last then. */
  readonly spoken: Array<{ after: number; content: string; sent: boolean }>;
  /** The run's own name, for one that belongs to no attempt: what it changed is taken back under it. */
  readonly runId?: string;
  /** The capture open for the tool call under way, when its changes are being noted. */
  capture?: string;
  /** Ends the record of a cancelled call whose tool is still working. */
  endLate?: () => Promise<void>;
  /** How long the conversation was at the run's latest model call. */
  callLength: number;
  recheck?: ReturnType<typeof setTimeout>;
}

const RESULT_MAX = 4_000;
const ARGS_MAX = 2_000;
const REWRITE_EVERY_MS = 200;
const RECHECK_AFTER_MS = 300;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Arguments small enough to keep; a huge one is kept as its start. */
function keepArgs(args: Readonly<Record<string, unknown>>): Record<string, unknown> {
  try {
    const json = JSON.stringify(args);
    if (json.length <= ARGS_MAX) return JSON.parse(json) as Record<string, unknown>;
    return { clipped: clip(json, ARGS_MAX) };
  } catch {
    return {};
  }
}

function shortArgs(args: Readonly<Record<string, unknown>>): string {
  try { return clip(JSON.stringify(args), 240); } catch { return ''; }
}

export class CompanionRunTap {
  private readonly _bound = new Map<string, Bound>();
  private _runs = 0;

  constructor(private readonly _host: IRunTapHost) {}

  /** Is anything in this session being written to the Record? */
  isBound(sessionId: string | undefined): boolean {
    return !!sessionId && this._bound.has(sessionId);
  }

  /** What a session's run is for, while it is written to the Record. */
  bindingOf(sessionId: string | undefined): IRunBinding | undefined {
    return sessionId ? this._bound.get(sessionId)?.binding : undefined;
  }

  begin(sessionId: string, binding: IRunBinding, opts: { chat?: boolean; quiet?: boolean } = {}): IDisposable {
    const bound: Bound = {
      binding, chat: opts.chat === true, live: new Map(), spoken: [], callLength: 0,
      ...(binding.attemptId ? {} : { runId: `run:${sessionId}:${Date.now().toString(36)}:${++this._runs}` }),
    };
    this._bound.set(sessionId, bound);
    this._host.onRunsChanged?.();
    if (!opts.quiet && !binding.attemptId) {
      // A run the loop did not start still says it began, and whose it is.
      void this._host.append({
        kind: 'wake', actor: 'app',
        text: `${binding.label || 'A background run'} began (${binding.origin}).`,
        data: { origin: binding.origin, ...(binding.label ? { label: binding.label } : {}), ...(bound.runId ? { runId: bound.runId } : {}) },
      });
    }
    return {
      dispose: () => {
        if (this._bound.get(sessionId) !== bound) return;
        this.onModelCallEnd(sessionId);
        if (bound.recheck) clearTimeout(bound.recheck);
        // A call still under way when the run stops being followed: its capture is closed, never left noting.
        if (bound.capture) { const open = bound.capture; bound.capture = undefined; void this._host.endCapture?.(open)?.catch(() => undefined); }
        void bound.endLate?.().catch(() => undefined);
        this._bound.delete(sessionId);
        this._host.onRunsChanged?.();
      },
    };
  }

  /** The runs being followed now: which chat session each is in, and the attempt or run it is. */
  live(): Array<{ sessionId: string; origin: string; label?: string; attemptId?: string; runId?: string }> {
    return [...this._bound].filter(([, b]) => !b.chat).map(([sessionId, b]) => ({
      sessionId, origin: b.binding.origin,
      ...(b.binding.label ? { label: b.binding.label } : {}),
      ...(b.binding.attemptId ? { attemptId: b.binding.attemptId } : {}),
      ...(b.runId ? { runId: b.runId } : {}),
    }));
  }

  dispose(): void {
    for (const bound of this._bound.values()) {
      if (bound.recheck) clearTimeout(bound.recheck);
      for (const live of bound.live.values()) if (live.timer) clearTimeout(live.timer);
    }
    this._bound.clear();
  }

  private _ids(bound: Bound): Pick<IRecordDraft, 'expectationId' | 'attemptId'> {
    return {
      ...(bound.binding.expectationId ? { expectationId: bound.binding.expectationId } : {}),
      ...(bound.binding.attemptId ? { attemptId: bound.binding.attemptId } : {}),
    };
  }

  /** Whose run an entry is of: where it came from, and the run's own id when no attempt holds it. */
  private _of(bound: Bound): { origin: string; runId?: string } {
    return { origin: bound.binding.origin, ...(bound.runId ? { runId: bound.runId } : {}) };
  }

  // ── Tool calls ────────────────────────────────────────────────────────────

  /**
   * Before a tool runs: what the run means to do is written, and on disk,
   * before this resolves. Then the call itself is noted.
   */
  async toolWillRun(sessionId: string | undefined, tool: string, args: Readonly<Record<string, unknown>>, intent?: string): Promise<void> {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    // One call is noted at a time: a cancelled one still working ends here, so nothing of this call is put under it.
    await bound.endLate?.();
    this.onModelCallEnd(sessionId!);
    const kept = keepArgs(args);
    const data = { tool, args: kept, ...this._of(bound) };
    await this._host.append({
      kind: 'intent', actor: 'companion', ...this._ids(bound),
      text: intent?.trim() || `Use ${tool} with ${shortArgs(args)}`,
      data,
    });
    await this._host.append({
      kind: 'action', actor: 'companion', ...this._ids(bound),
      text: `${tool} ${shortArgs(args)}`.trim(),
      data,
    });
    // The check waits for the call's result: it is asked for again once that is written.
    if (bound.recheck) { clearTimeout(bound.recheck); bound.recheck = undefined; }
  }

  /**
   * The call was allowed and its tool runs next: from here until its result,
   * what the call changes is noted so it can be taken back. Not from before
   * the wait for approval: what he changes while he is asked is his.
   */
  async toolStarts(sessionId: string | undefined): Promise<void> {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    let capture: string | undefined;
    try { capture = await this._host.beginCapture?.(); } catch { capture = undefined; }
    if (!capture) return;
    // The run was let go while the capture opened: nobody is left to close it.
    if (this._bound.get(sessionId!) !== bound) { void this._host.endCapture?.(capture).catch(() => { /* nothing was noted */ }); return; }
    bound.capture = capture;
  }

  /**
   * A call that was answered without running (the tool was not offered):
   * the call and its answer go in together, so nothing later comes between.
   */
  toolRefused(sessionId: string | undefined, tool: string, args: Readonly<Record<string, unknown>>, result: { content: string; isError?: boolean }): void {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    this.onModelCallEnd(sessionId!);
    const data = { tool, args: keepArgs(args), ...this._of(bound) };
    void this._host.append({ kind: 'intent', actor: 'companion', ...this._ids(bound), text: `Use ${tool} with ${shortArgs(args)}`, data });
    void this._host.append({ kind: 'action', actor: 'companion', ...this._ids(bound), text: `${tool} ${shortArgs(args)}`.trim(), data });
    void this._host.append({
      kind: 'result', actor: tool, ...this._ids(bound),
      text: clip(String(result.content ?? ''), RESULT_MAX),
      data: { tool, isError: result.isError === true, refused: true, ...this._of(bound) },
    });
  }

  /**
   * After a tool ran, or was stopped before it could: what came back. With
   * `stillWorking`, the turn went on without a cancelled tool: what it changes
   * is noted until it ends, or until the next call of the run begins.
   */
  async toolDidRun(sessionId: string | undefined, tool: string, result: { content: string; isError?: boolean }, stillWorking?: Promise<unknown>, words?: IToolCallWords): Promise<void> {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    // The capture belongs to this call from here on, whenever it ends.
    const capture = bound.capture;
    bound.capture = undefined;
    if (!stillWorking) { await this._ended(bound, tool, result, capture, words); return; }
    let ending: Promise<void> | undefined;
    const end = (): Promise<void> => {
      if (bound.endLate === end) bound.endLate = undefined;
      return ending ??= this._ended(bound, tool, result, capture, words);
    };
    bound.endLate = end;
    void stillWorking.then(end, end).catch(() => { /* the record never breaks a turn */ });
  }

  /** What a call changed, so it can be taken back later, and what it answered. */
  private async _ended(bound: Bound, tool: string, result: { content: string; isError?: boolean }, capture: string | undefined, words?: IToolCallWords): Promise<void> {
    let changes = 0;
    if (capture) { try { changes = (await this._host.endCapture?.(capture)) ?? 0; } catch { changes = 0; } }
    await this._host.append({
      kind: 'result', actor: tool, ...this._ids(bound),
      text: clip(String(result.content ?? ''), RESULT_MAX),
      data: {
        tool, isError: result.isError === true, ...this._of(bound),
        ...(capture && changes > 0 ? { capture, changes } : {}),
        ...(words ? { words } : {}),
      },
    });
    if (bound.chat) this._scheduleRecheck(bound);
  }

  private _scheduleRecheck(bound: Bound): void {
    if (bound.recheck) clearTimeout(bound.recheck);
    bound.recheck = setTimeout(() => {
      bound.recheck = undefined;
      this._host.onChatProgress(bound.binding);
    }, RECHECK_AFTER_MS);
  }

  // ── The model's words, as they stream ─────────────────────────────────────

  onModelDelta(sessionId: string | undefined, delta: { content?: string; thinking?: string }): void {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    if (delta.thinking) this._grow(bound, 'thought', delta.thinking);
    if (delta.content) this._grow(bound, 'said', delta.content);
  }

  private _grow(bound: Bound, kind: 'said' | 'thought', more: string): void {
    let live = bound.live.get(kind);
    if (!live) { live = { text: '' }; bound.live.set(kind, live); }
    live.text += more;
    if (!live.text.trim()) return;
    const mine = live;
    if (!mine.entry && !mine.creating) {
      mine.creating = this._host.append({
        kind, actor: 'companion', ...this._ids(bound),
        text: mine.text, data: this._of(bound),
      }).then((entry) => {
        mine.entry = entry;
        mine.creating = undefined;
        if (entry && entry.text !== mine.text) this._flush(mine);
      });
      return;
    }
    if (!mine.timer) {
      mine.timer = setTimeout(() => { mine.timer = undefined; this._flush(mine); }, REWRITE_EVERY_MS);
    }
  }

  private _flush(live: LiveEntry): void {
    if (!live.entry) return;
    if (live.entry.text === live.text) return;
    live.entry = { ...live.entry, text: live.text };
    void this._host.rewrite(live.entry);
  }

  /**
   * A reply ended: its words are final, and the next reply starts new entries.
   * `cut` when it was stopped before it finished; the entry says so.
   */
  onModelCallEnd(sessionId: string | undefined, cut?: boolean): void {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    for (const live of bound.live.values()) {
      if (live.timer) { clearTimeout(live.timer); live.timer = undefined; }
      if (cut && live.text.trim()) live.text = `${live.text.trimEnd()} … (stopped before it finished)`;
      if (live.creating) void live.creating.then(() => this._flush(live));
      else this._flush(live);
    }
    bound.live.clear();
    if (bound.chat) this._scheduleRecheck(bound);
  }

  // ── What the owner says to a run ──────────────────────────────────────────

  /**
   * The messages for a model call of this run: what was given, with what the
   * owner said to the run put in as his, each where the conversation stood
   * when he said it. His words stay in every later call of the same run.
   */
  messagesFor<M extends { role: string; content: string }>(sessionId: string | undefined, messages: readonly M[]): readonly M[] {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound || bound.chat) return messages;
    bound.callLength = messages.length;
    if (bound.spoken.length === 0) return messages;
    const out: M[] = [];
    let next = 0;
    for (let i = 0; i <= messages.length; i++) {
      while (next < bound.spoken.length && Math.min(bound.spoken[next].after, messages.length) === i) {
        bound.spoken[next].sent = true;
        out.push({ role: 'user', content: bound.spoken[next].content } as M);
        next++;
      }
      if (i < messages.length) out.push(messages[i]);
    }
    return out;
  }

  /** Keep his words for the run on this attempt, if one is going: where the conversation stands now. */
  deliver(attemptId: string, text: string): void {
    for (const bound of this._bound.values()) {
      if (bound.chat || bound.binding.attemptId !== attemptId) continue;
      bound.spoken.push({
        // Before the run's first call there is nowhere to stand yet: after everything.
        after: bound.callLength > 0 ? bound.callLength : Number.MAX_SAFE_INTEGER,
        content: `A message from the owner, sent while you work on this: ${text}`,
        sent: false,
      });
      return;
    }
  }

  /** A line about the run itself, from the one running it (it goes on past its step limit, say): a step of the run. */
  note(sessionId: string | undefined, text: string): void {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    this.onModelCallEnd(sessionId!);
    void this._host.append({ kind: 'note', actor: 'companion', ...this._ids(bound), text, data: this._of(bound) });
  }

  /** The run could not finish: said as its end. A try of the loop's own is concluded by the loop. */
  couldNotFinish(sessionId: string | undefined, why: string): void {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound || bound.chat || bound.binding.attemptId) return;
    this.onModelCallEnd(sessionId!);
    void this._host.append({ kind: 'check', actor: 'app', text: `It could not finish: ${why.trim() || 'no reason was given.'}`, data: { ok: false, ...this._of(bound) } });
  }

  /**
   * His words that no model call of this run has carried yet (the run's last
   * call was already under way, or over, when he spoke). Taking them hands
   * them to the caller to give the run as a step of their own.
   */
  takeInbox(sessionId: string | undefined): readonly string[] {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return [];
    const late = bound.spoken.filter((s) => !s.sent);
    if (late.length === 0) return [];
    for (const s of late) bound.spoken.splice(bound.spoken.indexOf(s), 1);
    return late.map((s) => s.content);
  }
}
