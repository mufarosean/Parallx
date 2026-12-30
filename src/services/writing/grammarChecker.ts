// grammarChecker.ts — the one way the app asks about grammar.
//
// Starts the worker on the first question, never before, and lets it go when
// nothing has been asked for a while: the checker keeps about 250 MB while it
// runs. Answers are kept by text, so a block that comes back (an undo, a page
// opened again) costs nothing.

import type { GrammarAnswer, GrammarRequest } from './grammarWorker.js';
import { fullChecker, joinIssues, type FullChecker } from './fullChecker.js';
import type { GrammarIssue } from './grammarRules.js';
import { mixedUp } from './mixedUpWords.js';

/** Quiet this long, and the worker is let go. It takes about a second to come back. */
const IDLE_MS = 10 * 60_000;
/** Blocks whose answers are kept. */
const KEPT = 4000;

type Waiting = { readonly resolve: (a: GrammarAnswer) => void; readonly reject: (e: Error) => void };
type Ask = GrammarRequest extends infer R ? R extends GrammarRequest ? Omit<R, 'id'> : never : never;

export class GrammarChecker {
  private _worker: Worker | undefined;
  private _next = 1;
  private readonly _waiting = new Map<number, Waiting>();
  private _idle: ReturnType<typeof setTimeout> | undefined;
  /** Set when the worker cannot run (the package is not installed): nothing asks again. */
  private _broken = false;
  private _worked = false;
  private _answers = new Map<string, GrammarIssue[]>();
  private _rulesKey = '';

  constructor(private readonly _start: () => Worker = () => new Worker('./dist/renderer/grammar-worker.js', { type: 'module' }), private readonly _full?: FullChecker) {}

  /** Forget what was found: there is more to find it with. */
  forget(): void { this._answers.clear(); }

  /** Whether the worker is running now (for tests and probes). */
  get running(): boolean { return this._worker !== undefined; }

  /** The findings for each text, in the same order. Empty lists when the checker cannot run. */
  async check(texts: readonly string[], rulesOff: readonly string[]): Promise<readonly GrammarIssue[][]> {
    const key = [...rulesOff].sort().join(' ');
    if (key !== this._rulesKey) { this._rulesKey = key; this._answers.clear(); }
    const ask = [...new Set(texts.filter((t) => !this._answers.has(t)))];
    if (ask.length > 0) {
      const [answer, full] = await Promise.all([this._ask({ kind: 'check', texts: ask, rulesOff }), this._full?.check(ask, rulesOff) ?? null]);
      if (!full && (!answer || !('issues' in answer))) {
        // A text it failed on is not asked again: it would fail the same way.
        ask.forEach((t) => this._keep(t, []));
        return texts.map((t) => this._answers.get(t) ?? []);
      }
      const found = ask.map((t, i) => joinIssues(full?.[i] ?? [], [...(answer && 'issues' in answer ? answer.issues[i] ?? [] : []), ...mixedUp(t, new Set(rulesOff))]));
      if (key === this._rulesKey) ask.forEach((t, i) => this._keep(t, found[i]));
      else { const now = new Map(ask.map((t, i) => [t, found[i]])); return texts.map((t) => now.get(t) ?? []); }
    }
    return texts.map((t) => this._answers.get(t) ?? []);
  }

  /** For each word, the common word it is one slip from, or null. */
  async meant(words: readonly string[]): Promise<readonly (string | null)[]> {
    if (words.length === 0) return [];
    const answer = await this._ask({ kind: 'meant', words });
    return answer && 'meant' in answer ? answer.meant : words.map(() => null);
  }

  dispose(): void {
    clearTimeout(this._idle);
    this._worker?.terminate();
    this._worker = undefined;
    for (const w of this._waiting.values()) w.reject(new Error('stopped'));
    this._waiting.clear();
  }

  private _keep(text: string, issues: GrammarIssue[]): void {
    if (this._answers.size >= KEPT) {
      const oldest = this._answers.keys().next().value;
      if (oldest !== undefined) this._answers.delete(oldest);
    }
    this._answers.set(text, issues);
  }

  private async _ask(request: Ask): Promise<GrammarAnswer | undefined> {
    if (this._broken) return undefined;
    const id = this._next++;
    try {
      return await new Promise<GrammarAnswer>((resolve, reject) => {
        this._waiting.set(id, { resolve, reject });
        this._ensure().postMessage({ ...request, id });
      });
    } catch {
      return undefined;
    } finally {
      this._waiting.delete(id);
      clearTimeout(this._idle);
      this._idle = setTimeout(() => { if (this._waiting.size === 0) this.dispose(); }, IDLE_MS);
    }
  }

  private _ensure(): Worker {
    if (this._worker) return this._worker;
    const worker = this._start();
    worker.onmessage = (event: MessageEvent<GrammarAnswer>) => {
      const waiting = this._waiting.get(event.data.id);
      if (!waiting) return;
      if ('error' in event.data) {
        // The program may be left in a bad state: the next question starts a new one.
        console.warn('[grammar]', event.data.error);
        waiting.reject(new Error(event.data.error));
        this.dispose();
      } else {
        this._worked = true;
        waiting.resolve(event.data);
      }
    };
    worker.onerror = () => {
      console.warn('[grammar] The grammar checker could not start. Run `npm install` if a pull added it.');
      this._broken = !this._worked;
      this.dispose();
    };
    this._worker = worker;
    return worker;
  }
}

/** The window's one checker. */
export const grammarChecker = new GrammarChecker(undefined, fullChecker);
fullChecker.onDidSetUp(() => grammarChecker.forget());
