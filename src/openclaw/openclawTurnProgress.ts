// openclawTurnProgress.ts: what one turn has done so far, kept outside the
// attempt that did it.
//
// An attempt can end early (the model server drops the connection, the prompt
// outgrows the window) after its tools already changed something. The next
// attempt goes on from here instead of starting over, so nothing runs twice.
// The ledger is the short form of the same record: it stands in for tool
// results that had to be dropped, and it is what the answer is checked against.

import type { IChatMessage } from '../services/chatTypes.js';
import { ChatToolLoopSafety, toolCallSignature } from '../services/chatToolLoopSafety.js';
import { shrinkForRetention } from './openclawContextEngine.js';

interface ILedgerEntry {
  readonly tool: string;
  readonly signature: string;
  /** What the call was about: its paths, ids and names. */
  readonly targets: readonly string[];
  readonly label: string;
  /** The arguments that are not targets: what was to be written there. */
  readonly content: Record<string, unknown>;
  /** Not run because the person, the policy or a cancel said no: that is an answer, not a failure. */
  readonly declined: boolean;
  readonly writes: boolean;
  readonly ok: boolean;
  readonly result: string;
}

const PATH_KEY = /^(path|file|filePath|scriptPath|slug)$/;
const ID_KEY = /^ids?$|Ids?$|_id$/;
const NAME_KEY = /^(name|title|character|category|key)$/;
/** Most calls the ledger lists for the model; older ones are counted. */
const LISTED = 40;
const RESULT_CHARS = 160;

/** The arguments that say what a call is about, most telling kind first. */
function targetsOf(args: Record<string, unknown>): Array<readonly [string, string]> {
  const out: Array<readonly [string, string]> = [];
  for (const kind of [PATH_KEY, ID_KEY, NAME_KEY]) {
    for (const [key, value] of Object.entries(args)) {
      if (!kind.test(key)) continue;
      for (const v of Array.isArray(value) ? value : [value]) {
        if ((typeof v === 'string' && v.trim()) || typeof v === 'number') out.push([key, String(v).trim()]);
      }
    }
  }
  return out;
}

/** One spelling for a path or an id, whichever way the model wrote it. */
const sameThing = (value: string): string => value.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();

const isTarget = (key: string): boolean => [PATH_KEY, ID_KEY, NAME_KEY].some((kind) => kind.test(key));

/** The answers a call gets when it was not allowed to run (languageModelToolsService.ts, openclawUnofferedTool.ts). */
const DECLINED = /^(?:Tool execution (?:rejected by user|cancelled)|Tool "[^"]*"(?:: command is blocked| blocked: | is not allowed| is not available in this session| was not run: it needs your approval| was cancelled ))/;

/** Text long enough that two calls carrying it are the same change tried again. */
const TELLING_CHARS = 12;

/** Whether a later change did what the failed one was to do. */
function makesGood(failed: ILedgerEntry, later: ILedgerEntry): boolean {
  if (!later.writes || !later.ok) return false;
  if (failed.targets.length === 0) return later.tool === failed.tool;
  // The same thing, or the whole that holds it (a block's page).
  if (failed.targets.every((t) => later.targets.includes(t))) return true;
  if (later.targets.length > 0 && later.targets.every((t) => failed.targets.includes(t))) return true;
  // The same change, sent to where it belongs once the model had the right id.
  if (later.tool !== failed.tool) return false;
  const was = Object.entries(failed.content);
  const now = Object.values(later.content);
  if (was.some(([, v]) => typeof v === 'string' && v.trim().length >= TELLING_CHARS && now.includes(v))) return true;
  return was.length > 0 && toolCallSignature('', failed.content) === toolCallSignature('', later.content);
}

export interface IUnmadeChanges {
  /** Changes that failed and that nothing later made good. */
  readonly failed: readonly { readonly label: string; readonly why: string }[];
  /** Changes that worked after the first of those. */
  readonly worked: readonly string[];
}

const oneLine = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > RESULT_CHARS ? `${line.slice(0, RESULT_CHARS)}...` : line;
};

/** Every tool call of a turn: what it was about and whether it worked. */
export class TurnLedger {
  private readonly _entries: ILedgerEntry[] = [];

  record(call: { readonly tool: string; readonly args: Record<string, unknown>; readonly writes: boolean; readonly ok: boolean; readonly result: string }): void {
    const targets = targetsOf(call.args);
    this._entries.push({
      tool: call.tool,
      signature: toolCallSignature(call.tool, call.args),
      targets: targets.map(([, value]) => sameThing(value)),
      content: Object.fromEntries(Object.entries(call.args).filter(([key]) => !isTarget(key))),
      declined: !call.ok && DECLINED.test(call.result),
      label: `${call.tool}${targets.length > 0 ? ` (${targets.slice(0, 3).map(([k, v]) => `${k}: ${v.slice(0, 80)}`).join(', ')})` : ''}`,
      writes: call.writes,
      ok: call.ok,
      result: call.result,
    });
  }

  /** The result of the last call, when this one is the same change asked for again right after it. */
  alreadyDone(tool: string, args: Record<string, unknown>): string | undefined {
    const last = this._entries[this._entries.length - 1];
    return last?.writes && last.ok && last.signature === toolCallSignature(tool, args) ? last.result : undefined;
  }

  /** What was to be changed and, as far as the record shows, was not. */
  unmade(): IUnmadeChanges {
    const at: number[] = [];
    this._entries.forEach((e, i) => {
      if (e.writes && !e.ok && !e.declined && !this._entries.slice(i + 1).some((later) => makesGood(e, later))) at.push(i);
    });
    const failed = new Map(at.map((i) => [this._entries[i].label, { label: this._entries[i].label, why: oneLine(this._entries[i].result) }]));
    const worked = at.length > 0 ? this._entries.slice(at[0] + 1).filter((e) => e.writes && e.ok).map((e) => e.label) : [];
    return { failed: [...failed.values()], worked: [...new Set(worked)] };
  }

  /** The calls so far, for a model that no longer has their results in front of it. */
  describe(): string {
    if (this._entries.length === 0) return '';
    const listed = this._entries.slice(-LISTED);
    const earlier = this._entries.length - listed.length;
    return [
      '[Tool calls you already made in this turn. Their full results were dropped to save room. Do not repeat a change that worked; read something again if you need what it says.]',
      ...(earlier > 0 ? [`- ${earlier} earlier calls`] : []),
      ...listed.map((e) => `- ${e.label}: ${e.ok ? 'done' : 'FAILED'}. ${oneLine(e.result)}`),
    ].join('\n');
  }
}

export class TurnProgress {
  readonly ledger = new TurnLedger();
  readonly loopSafety = new ChatToolLoopSafety();
  /** Messages that carry tool images; only the newest keep them. */
  readonly toolImageMessages = new Set<IChatMessage>();
  /** What was said after the user's message: tool calls, their results, notes to the model. */
  exchange: readonly IChatMessage[] = [];
  /** Part of the exchange was dropped, so the model is given the ledger. */
  folded = false;
  toolCallCount = 0;
  iterations = 0;

  /** Keep the last round only, long texts shortened, for a prompt that did not fit. */
  shrink(): void {
    if (this.exchange.length === 0) return;
    let from = this.exchange.length - 1;
    while (from > 0 && !this.exchange[from].toolCalls?.length) from--;
    this.exchange = this.exchange.slice(from).map(shrinkForRetention);
    this.folded = true;
  }

  /** The user's message, with the ledger under it once something was dropped. */
  withLedger(userContent: string): string {
    const ledger = this.folded ? this.ledger.describe() : '';
    return ledger ? `${userContent}\n\n${ledger}` : userContent;
  }
}

// ── An answer that calls a failed change done ───────────────────────────────

const ADMITS_FAILURE = new RegExp([
  "\\b(?:failed|failure|fails|unable|unsuccessful|refused|rejected|declined|cancelled|error)\\b",
  "\\b(?:could ?n[o']t|cannot|can[’']t|couldn[’']t|won[’']t)\\b",
  "\\b(?:did|was|were|has|have)(?: not|n[’']t)(?: \\w+){0,2} (?:go|gone|work|worked|save|saved|change|changed|update|updated|apply|applied|made|succeed|succeeded|run|happen|happened|complete|completed|created?|added|removed|deleted)\\b",
].join('|'), 'i');

/** Whether an answer says that something did not work. */
export function admitsFailure(answer: string): boolean {
  return ADMITS_FAILURE.test(answer);
}

const DONE_WORDS = '(?:updated|added|created|changed|edited|saved|written|wrote|made|removed|deleted|moved|renamed|replaced|inserted|set|put|fixed|rewritten|rewrote|scheduled|applied)';
const CLAIMS_DONE = new RegExp([
  `\\b(?:I|we)(?:[’']ve| have)?(?: \\w+ly| now| also| just)* ${DONE_WORDS}\\b`,
  `\\b(?:is|are|was|were|has been|have been)(?: \\w+ly| now| all| both)* (?:${DONE_WORDS}|done|complete|in place)\\b`,
  `^\\W*(?:all )?(?:done|finished|completed?|${DONE_WORDS})\\b`,
].join('|'), 'im');

/** Whether an answer says that a change was made. What it only asks is not a claim. */
export function claimsDone(answer: string): boolean {
  return CLAIMS_DONE.test(answer.replace(/[^.!?\n]*\?/g, ''));
}

/** An answer that calls work done while a change failed, and does not mention it. */
export function hidesFailure(answer: string, unmade: IUnmadeChanges): boolean {
  return unmade.failed.length > 0 && !admitsFailure(answer) && claimsDone(answer);
}

/** The note that sends an answer back when nothing at all was changed after the failure. */
export function buildFailureCorrection({ failed }: IUnmadeChanges): string {
  return [
    `Before this answer is shown: it says the work is done, but ${failed.length === 1 ? 'this failed' : 'these failed'} and no change worked afterwards.`,
    ...failed.map((f) => `- ${f.label}: ${f.why}`),
    'Tell the user plainly what was done and what was not. If the change still needs doing, finish it first.',
  ].join('\n');
}

/** What the user is shown under an answer that does not say it: what failed, and what worked after. */
export function failureWarning({ failed, worked }: IUnmadeChanges): string {
  const after = worked.length > 0 ? ` These worked afterwards: ${worked.slice(0, 5).join('; ')}${worked.length > 5 ? ` and ${worked.length - 5} more` : ''}.` : '';
  return `${failed.length === 1 ? 'One change' : `${failed.length} changes`} failed, and the answer does not mention it: ${failed.map((f) => `${f.label}: ${f.why.replace(/[.\s]+$/, '')}`).join('; ')}.${after}`;
}
