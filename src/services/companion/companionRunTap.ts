// companionRunTap.ts — a run, written into the Record as it happens.
//
// A background run is a chat session. While one is lent to the Record
// (begin), every tool call it makes and every word the model says in it is
// written here: what it means to do before it does it, the call, the result,
// and its words as they stream. What the owner says to a run waits here until
// the model's next step reads it.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { IRecordDraft, IRecordEntry, IRunBinding } from './companionTypes.js';

export interface IRunTapHost {
  append(draft: IRecordDraft): Promise<IRecordEntry | undefined>;
  rewrite(entry: IRecordEntry): Promise<void>;
  /** A chat that continues an attempt did something worth a fresh check. */
  onChatProgress(binding: IRunBinding): void;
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
  readonly spoken: Array<{ after: number; content: string }>;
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
  /** attemptId → what the owner said that no step has read yet. */
  private readonly _inbox = new Map<string, string[]>();

  constructor(private readonly _host: IRunTapHost) {}

  /** Is anything in this session being written to the Record? */
  isBound(sessionId: string | undefined): boolean {
    return !!sessionId && this._bound.has(sessionId);
  }

  begin(sessionId: string, binding: IRunBinding, opts: { chat?: boolean; quiet?: boolean } = {}): IDisposable {
    const bound: Bound = { binding, chat: opts.chat === true, live: new Map(), spoken: [] };
    this._bound.set(sessionId, bound);
    if (!opts.quiet && !binding.attemptId) {
      // A run the loop did not start still says it began, and whose it is.
      void this._host.append({
        kind: 'wake', actor: 'app',
        text: `${binding.label || 'A background run'} began (${binding.origin}).`,
        data: { origin: binding.origin },
      });
    }
    return {
      dispose: () => {
        if (this._bound.get(sessionId) !== bound) return;
        this.onModelCallEnd(sessionId);
        if (bound.recheck) clearTimeout(bound.recheck);
        this._bound.delete(sessionId);
      },
    };
  }

  dispose(): void {
    for (const bound of this._bound.values()) {
      if (bound.recheck) clearTimeout(bound.recheck);
      for (const live of bound.live.values()) if (live.timer) clearTimeout(live.timer);
    }
    this._bound.clear();
    this._inbox.clear();
  }

  private _ids(bound: Bound): Pick<IRecordDraft, 'expectationId' | 'attemptId'> {
    return {
      ...(bound.binding.expectationId ? { expectationId: bound.binding.expectationId } : {}),
      ...(bound.binding.attemptId ? { attemptId: bound.binding.attemptId } : {}),
    };
  }

  // ── Tool calls ────────────────────────────────────────────────────────────

  /**
   * Before a tool runs: what the run means to do is written, and on disk,
   * before this resolves. Then the call itself is noted.
   */
  async toolWillRun(sessionId: string | undefined, tool: string, args: Readonly<Record<string, unknown>>, intent?: string): Promise<void> {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    this.onModelCallEnd(sessionId!);
    const kept = keepArgs(args);
    const data = { tool, args: kept, origin: bound.binding.origin };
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
  }

  /** After a tool ran, or was stopped before it could: what came back. */
  async toolDidRun(sessionId: string | undefined, tool: string, result: { content: string; isError?: boolean }): Promise<void> {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    await this._host.append({
      kind: 'result', actor: tool, ...this._ids(bound),
      text: clip(String(result.content ?? ''), RESULT_MAX),
      data: { tool, isError: result.isError === true, origin: bound.binding.origin },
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
        text: mine.text, data: { origin: bound.binding.origin },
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

  /** A reply ended: its words are final, and the next reply starts new entries. */
  onModelCallEnd(sessionId: string | undefined): void {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound) return;
    for (const live of bound.live.values()) {
      if (live.timer) { clearTimeout(live.timer); live.timer = undefined; }
      if (live.creating) void live.creating.then(() => this._flush(live));
      else this._flush(live);
    }
    bound.live.clear();
    if (bound.chat) this._scheduleRecheck(bound);
  }

  // ── What the owner says to a run ──────────────────────────────────────────

  /** Keep his words for the run on this attempt, if one is going. */
  deliver(attemptId: string, text: string): void {
    const going = [...this._bound.values()].some((b) => b.binding.attemptId === attemptId && !b.chat);
    if (!going) return;
    const list = this._inbox.get(attemptId) ?? [];
    list.push(text);
    this._inbox.set(attemptId, list);
  }

  /**
   * The messages for a model call of this run: what was given, with what the
   * owner said to the run put in as his, each where the conversation stood
   * when he said it. His words stay in every later call of the same run.
   */
  messagesFor<M extends { role: string; content: string }>(sessionId: string | undefined, messages: readonly M[]): readonly M[] {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    if (!bound || bound.chat) return messages;
    for (const content of this.takeInbox(sessionId)) bound.spoken.push({ after: messages.length, content });
    if (bound.spoken.length === 0) return messages;
    const out: M[] = [];
    let next = 0;
    for (let i = 0; i <= messages.length; i++) {
      while (next < bound.spoken.length && Math.min(bound.spoken[next].after, messages.length) === i) {
        out.push({ role: 'user', content: bound.spoken[next].content } as M);
        next++;
      }
      if (i < messages.length) out.push(messages[i]);
    }
    return out;
  }

  /** The model's next step asks: has the owner said anything to this run? */
  takeInbox(sessionId: string | undefined): readonly string[] {
    const bound = sessionId ? this._bound.get(sessionId) : undefined;
    const attemptId = bound?.binding.attemptId;
    if (!attemptId) return [];
    const list = this._inbox.get(attemptId);
    if (!list?.length) return [];
    this._inbox.delete(attemptId);
    return list.map((t) => `A message from the owner, sent while you work on this: ${t}`);
  }
}
