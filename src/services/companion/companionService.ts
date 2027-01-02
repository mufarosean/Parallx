// companionService.ts — the companion's one loop (docs/AUTONOMY.md).
//
// The companion is what persists between model calls: the Record and the
// expectations. This service holds both and runs the loop over them:
//   something is due → brief from what is kept → act → the app checks →
//   everything is in the Record as it happens.
//
// It knows no tool. A part of the app registers how its own outcomes are
// checked (registerCheck) and lends its background runs to the Record
// (beginRun). Routines and chat are attached late, like every other consumer.

import { Disposable, toDisposable, type IDisposable } from '../../platform/lifecycle.js';
import { Emitter, type Event } from '../../platform/events.js';
import { createServiceIdentifier } from '../../platform/types.js';
import { doneWhenOf, type WorkflowDoc, type WorkflowRun } from '../workflows/workflowTypes.js';
import { ACTS, agentTurnOf, beginTry, holdable, latestPeriod, scheduleNodeOf, type ICompanionChat, type ICompanionRoutines, type IRoutineTry } from './companionRoutine.js';
import { CompanionStore, type ICompanionDatabase } from './companionStore.js';
import { CompanionRunTap } from './companionRunTap.js';
import { CompanionNoticing, heldReasons, type IDuty, type INotice, type INoticeReason, type NoticeVerdict } from './companionNoticing.js';
import { CompanionUndo } from './companionUndo.js';
import { CompanionToolRegistry, beginToolRun, type IToolRun, type IFoundRecord, type IRecordSearchOptions, type IToolExpectationProvider, type IToolRecordSource } from './companionTools.js';
import type { IPeriod } from './companionSchedule.js';
import { describeProgress, lastFailure } from './companionProgress.js';
import type {
  ExpectationCheck,
  IAttempt,
  ICheckOffer,
  ICheckOutcome,
  IExpectation,
  IExpectationCheckSpec,
  IExpectationView,
  IRecordEntry,
  IRecordQuery,
  IRunBinding,
} from './companionTypes.js';

export type { ICompanionChat, ICompanionRoutines };

export interface ICompanionOptions {
  readonly now?: () => number;
  /** Waits before the loop tries an unmet expectation again by itself. */
  readonly retryDelaysMs?: readonly number[];
  /** How often the loop looks at what is due while anything is expected. */
  readonly tickMs?: number;
}

const DEFAULT_RETRY_DELAYS_MS = [5 * 60_000, 30 * 60_000];
const DEFAULT_TICK_MS = 30_000;
/** A chat that continues an attempt is listened to this long. */
const CHAT_CONTINUE_MS = 30 * 60_000;

const ROUTINE_PREFIX = 'routine:';

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export class CompanionService extends Disposable {
  private readonly _onDidChangeRecord = this._register(new Emitter<IRecordEntry>());
  /** An entry was added, or the words of one still being said changed. */
  readonly onDidChangeRecord: Event<IRecordEntry> = this._onDidChangeRecord.event;
  private readonly _onDidChangeExpectations = this._register(new Emitter<void>());
  readonly onDidChangeExpectations: Event<void> = this._onDidChangeExpectations.event;

  private readonly _now: () => number;
  private readonly _retryDelays: readonly number[];
  private readonly _tickMs: number;

  private _db: CompanionStore | undefined;
  private _routines: ICompanionRoutines | undefined;
  private _chat: ICompanionChat | undefined;
  private _routineSub: IDisposable | undefined;
  private readonly _checks = new Map<string, ExpectationCheck>();
  private readonly _offers = new Map<string, ICheckOffer>();
  private readonly _expectations = new Map<string, IExpectation>();
  private readonly _running = new Set<string>();
  private _overdueAtAttach = new Set<string>();
  private readonly _tap: CompanionRunTap;
  private readonly _tools = new CompanionToolRegistry();
  /** Taking back what a run did: one change, or the whole run. */
  readonly undo = new CompanionUndo({
    append: (draft) => this._append(draft),
    getRecord: (query) => this.getRecord(query),
    database: () => this._dbRaw,
    now: () => this._now(),
    voidAttempt: async (attemptId, why) => {
      const attempt = await this._db?.getAttemptById(attemptId);
      if (!attempt) return;
      await this._db!.saveAttempt({ ...attempt, state: 'void', reason: why, updatedAt: this._now(), endedAt: this._now() });
      this._onDidChangeExpectations.fire();
    },
  });
  /** Noticing, what it tells him and what he answers, and jobs of code on the loop. */
  readonly noticing = new CompanionNoticing({
    now: () => this._now(), database: () => this._dbRaw, append: (d) => this._append(d), getRecord: (q) => this.getRecord(q),
    getMark: (n) => this.getMark(n), setMark: (n, id) => this.setMark(n, id), reasons: () => this._reasons(), held: () => this._tools.listExpectations(this._now()),
    busy: () => this._running.size > 0, enqueue: (work) => this._enqueue(work), changed: () => { this._syncTimer(); this._onDidChangeExpectations.fire(); },
    get retryDelaysMs() { return DEFAULT_RETRY_DELAYS_MS; },
  });
  private _dbRaw: ICompanionDatabase | undefined;
  private _toolRuns = 0;

  private _queue: Promise<unknown> = Promise.resolve();
  private _timer: ReturnType<typeof setInterval> | null = null;
  private _started = false;
  private _loaded: Promise<void> = Promise.resolve();

  constructor(options: ICompanionOptions = {}) {
    super();
    this._now = options.now ?? (() => Date.now());
    this._retryDelays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this._tickMs = options.tickMs ?? DEFAULT_TICK_MS;
    this._tap = new CompanionRunTap({
      append: (draft) => this._append(draft),
      rewrite: (entry) => this._rewrite(entry),
      onChatProgress: (binding) => { void this._recheckFromChat(binding); },
      beginCapture: () => this.undo.begin(),
      endCapture: (id) => this.undo.end(id), onRunsChanged: () => this._onDidChangeExpectations.fire(),
    });
    this._tools.onDidChange(() => { this._syncTimer(); this._onDidChangeExpectations.fire(); });
    this._register(toDisposable(() => {
      this._tools.dispose();
      this.noticing.dispose();
      this.undo.dispose();
      this._stopTimer();
      this._routineSub?.dispose();
      this._routines?.setScheduleOwner(undefined);
      this._tap.dispose();
    }));
  }

  // ── Attaching what is built elsewhere ─────────────────────────────────────

  /** The workspace database is open: the Record and expectations live there. */
  attachDatabase(db: ICompanionDatabase): void {
    this._db = new CompanionStore(db, this._now);
    this._dbRaw = db;
    this._loaded = this._load().then(() => this.undo.prune());
  }

  /** The workspace database closed: the loop holds nothing until another opens. */
  detachDatabase(): void {
    this._db = undefined;
    this._dbRaw = undefined;
    this._expectations.clear();
    this._syncTimer();
    this._onDidChangeExpectations.fire();
  }

  attachRoutines(routines: ICompanionRoutines): void {
    this._routines = routines;
    // Read before the routine service moves its grid on: a routine whose slot
    // came while the app was closed is owed that slot; one whose slot was
    // already served is not.
    const now = this._now();
    this._overdueAtAttach = new Set(
      routines.workflows.filter((d) => { const at = routines.nextRunAt(d.id); return at !== null && at <= now; }).map((d) => d.id),
    );
    routines.setScheduleOwner({
      owns: (doc) => this._owns(doc),
      runNow: (doc) => this._runNow(doc),
    });
    this._routineSub?.dispose();
    this._routineSub = routines.onDidChangeWorkflows(() => { void this._syncRoutines(); });
    void this._loaded.then(() => this._syncRoutines());
  }

  attachChat(chat: ICompanionChat): void { this._chat = chat; }

  /**
   * A part of the app says how one kind of outcome is checked, by reading
   * its own state. Gone when that part is turned off.
   */
  registerCheck(kind: string, check: ExpectationCheck, offer?: ICheckOffer): IDisposable {
    this._checks.set(kind, check);
    if (offer) this._offers.set(kind, offer);
    return toDisposable(() => {
      if (this._checks.get(kind) === check) { this._checks.delete(kind); this._offers.delete(kind); }
    });
  }

  /** The ways a routine can say it is done, from the parts that are on: each with its kind. */
  listChecks(): Array<{ readonly kind: string; readonly offer: ICheckOffer }> {
    return [...this._offers].map(([kind, offer]) => ({ kind, offer })).sort((a, b) => a.offer.label.localeCompare(b.offer.label));
  }

  /** Is this so, looking from `since` on? */
  checkNow(spec: IExpectationCheckSpec, since: number): Promise<ICheckOutcome> {
    return this._runCheck(spec, { start: since, end: null, key: 'now' });
  }

  /** A try of a routine from its page: an attempt of its own in the Record, so what it does can be taken back. */
  beginTry(name: string): Promise<IRoutineTry> { return beginTry((d) => this._append(d), name, this._now()); }

  /** Begin looking at what is due. Called once execution can run a turn. */
  start(): void {
    if (this._started) return;
    this._started = true;
    this._syncTimer();
    void this._enqueue(async () => {
      await this._loaded;
      await this._syncRoutines();
      await this._drain('The app opened.', false);
    });
  }

  // ── The Record ────────────────────────────────────────────────────────────

  async getRecord(query: IRecordQuery = {}): Promise<IRecordEntry[]> {
    await this._loaded;
    if (!this._db?.isOpen) return [];
    try { return await this._db.readRecord(query); } catch { return []; }
  }

  /** Where a named reader last looked, and moving that mark on. */
  async getMark(name: string): Promise<number> {
    if (!this._db?.isOpen) return 0;
    try { return await this._db.getMark(name); } catch { return 0; }
  }

  async setMark(name: string, recordId: number): Promise<void> {
    if (!this._db?.isOpen) return;
    try { await this._db.setMark(name, recordId); } catch { /* a mark is a convenience */ }
  }

  // ── Runs lent to the Record (every background run, the loop's or not) ─────

  /** A background run began in this chat session: it is in the Record until disposed. */
  beginRun(sessionId: string, binding: IRunBinding): IDisposable {
    return this._tap.begin(sessionId, binding);
  }

  /** The seams the tool service and the model's loop call. */
  get tap(): CompanionRunTap { return this._tap; }

  // ── Expectations ──────────────────────────────────────────────────────────

  async listExpectations(): Promise<IExpectationView[]> {
    await this._loaded;
    const out: IExpectationView[] = [];
    for (const e of this._expectations.values()) out.push(await this._view(e));
    // What the tools that are on expect: held by them, read fresh, not run by the loop.
    for (const held of await this._tools.listExpectations(this._now())) out.push({ ...held, running: false });
    return [...out, ...await this.noticing.listDuties()];
  }

  // ── What the tools that are on tell it ────────────────────────────────────

  /** A tool says what it holds. Read fresh on every search; gone when the tool is turned off. */
  registerRecords(toolId: string, source: IToolRecordSource, toolName?: string): IDisposable {
    return this._tools.registerRecords(toolId, source, toolName);
  }

  /** A tool says what it expects to come true. Gone when the tool is turned off. */
  registerExpectations(toolId: string, provider: IToolExpectationProvider, toolName?: string): IDisposable {
    return this._tools.registerExpectations(toolId, provider, toolName);
  }

  listRecordSources(): Array<{ toolId: string; toolName: string; kind: string; label: string }> {
    return this._tools.listRecordSources();
  }

  searchRecords(query: string, opts?: IRecordSearchOptions): Promise<IFoundRecord[]> {
    return this._tools.searchRecords(query, opts);
  }

  /** Something happened in a tool's work, in its own terms: into the Record as that tool's. */
  async note(toolId: string, event: { verb: string; object: string; detail?: string; uri?: string }): Promise<void> {
    const verb = typeof event?.verb === 'string' ? event.verb.trim() : '';
    const object = typeof event?.object === 'string' ? event.object.trim() : '';
    if (!verb || !object) return;
    const detail = typeof event.detail === 'string' && event.detail.trim() ? event.detail.trim() : undefined;
    await this._append({
      kind: 'note',
      actor: toolId,
      text: `${verb} ${object}${detail ? `: ${detail}` : ''}`,
      data: { event: true, verb, object, origin: toolId, ...(detail ? { detail } : {}), ...(event.uri ? { uri: event.uri } : {}) },
    });
  }

  /**
   * A tool reports a run of its own AI work as it goes: each report is in
   * the Record when it is made, and the end says how it ended.
   */
  beginToolRun(toolId: string, label: string): IToolRun {
    return beginToolRun((draft) => { void this._append(draft); }, `${toolId}:${this._now()}:${++this._toolRuns}`, toolId, label, (id, name) => this._tools.trackRun(id, name));
  }
  liveRuns(): Array<{ label?: string; attemptId?: string; runId?: string; sessionId?: string }> { return [...this._tap.live(), ...this._tools.liveRuns()]; } // every run going now: in chat sessions, and the tools' own

  listNotices(): Promise<INotice[]> { return this.noticing.listNotices(); }
  /** The expectation a session's run is for, when the loop started it. */
  expectationOf(sessionId: string | undefined): string | undefined { return this._tap.bindingOf(sessionId)?.expectationId; }
  react(noticeId: number, verdict: NoticeVerdict): Promise<void> { return this.noticing.react(noticeId, verdict); }
  answer(noticeId: number, text: string): Promise<void> { return this.noticing.answer(noticeId, text); }
  registerDuty(duty: IDuty): IDisposable { return this.noticing.registerDuty(duty); }
  registerWatches(list: () => readonly string[] | Promise<readonly string[]>): IDisposable { return this.noticing.registerWatches(list); }

  /**
   * Look at what is due and do it. Resolves when the loop has finished what
   * was due. Asked for by hand, it does not wait out a retry's pause.
   */
  wake(reason?: string): Promise<void> {
    const why = typeof reason === 'string' && reason.trim() ? reason.trim() : 'A wake was asked for.';
    return this._enqueue(() => this._drain(why, true));
  }

  /** The owner speaks to a run: kept as his, and read at its next step. */
  async steer(attemptId: string, text: string): Promise<void> {
    const words = typeof text === 'string' ? text.trim() : '';
    if (!words || !this._db?.isOpen) return;
    const attempt = await this._db.getAttemptById(attemptId);
    await this._append({
      kind: 'said',
      actor: 'owner',
      text: words,
      ...(attempt ? { expectationId: attempt.expectationId, attemptId: attempt.id } : { attemptId }),
    });
    this._tap.deliver(attemptId, words);
  }

  /** Hand an unmet attempt to chat, with everything it has done so far. */
  async continueInChat(attemptId: string): Promise<void> {
    if (!this._db?.isOpen) return;
    const attempt = await this._db.getAttemptById(attemptId);
    if (!attempt) throw new Error('That attempt is not in the record.');
    const e = this._expectations.get(attempt.expectationId);
    if (!e) throw new Error('What that attempt was for is no longer expected.');
    if (!this._chat) throw new Error('Chat is not open, so there is nowhere to continue this.');

    const entries = await this._db.readRecord({ attemptId });
    const progress = describeProgress(entries);
    const task = this._taskOf(e);
    const text = [
      `Continue this with me: ${e.objective}`,
      progress || 'Nothing has been done on it yet.',
      task ? `The task, as it was given:\n${task}` : '',
      attempt.reason ? `Why it is not done: ${attempt.reason}` : '',
    ].filter(Boolean).join('\n\n');

    await this._append({
      kind: 'note', actor: 'owner', text: 'Continued in chat.',
      expectationId: e.id, attemptId,
    });
    const sessionId = await this._chat.submit(text);
    if (!sessionId) return;
    const binding = this._tap.begin(sessionId, {
      origin: 'chat', label: e.objective, expectationId: e.id, attemptId,
    }, { chat: true, quiet: true });
    setTimeout(() => binding.dispose(), CHAT_CONTINUE_MS);
  }

  /** Resolves when the loop has nothing in hand (what was queued is done). */
  idle(): Promise<void> {
    return this._queue.then(() => undefined, () => undefined);
  }

  // ── Internals: state ──────────────────────────────────────────────────────

  private async _load(): Promise<void> {
    this._expectations.clear();
    if (!this._db?.isOpen) return;
    try {
      for (const e of await this._db.listExpectations()) this._expectations.set(e.id, e);
    } catch (err) {
      console.warn('[Companion] could not read what is expected:', err);
    }
    this._onDidChangeExpectations.fire();
  }

  /** A routine the loop fires: one with a schedule and a turn for the model. */
  private _owns(doc: WorkflowDoc): boolean {
    return this._started && this._db?.isOpen === true && holdable(doc);
  }

  /** Hold each such routine as an expectation, and let go of those removed. */
  private async _syncRoutines(): Promise<void> {
    const store = this._db;
    const routines = this._routines;
    if (!store?.isOpen || !routines) return;
    const seen = new Set<string>();
    let changed = false;
    for (const doc of routines.workflows) {
      const trigger = scheduleNodeOf(doc);
      if (!trigger || !holdable(doc)) continue;
      const id = `${ROUTINE_PREFIX}${doc.id}`;
      seen.add(id);
      const had = this._expectations.get(id);
      const check = doneWhenOf(doc) as IExpectationCheckSpec | undefined;
      const also = doc.nodes.flatMap((n) => (n.kind === 'trigger.schedule' && n.id !== trigger.id ? [n.spec] : []));
      const condition = { schedule: trigger.spec, ...(also.length ? { also } : {}) };
      // Only slots from `since` on are owed. A routine first held here owes
      // the slot it missed while the app was closed and nothing older; one
      // turned back on, or given a new time, owes from now.
      const now = this._now();
      const since = !had ? (this._overdueAtAttach.has(doc.id) ? 0 : now)
        : (!had.enabled && doc.enabled) || !sameJson(had.condition, condition) ? now
        : typeof had.evidence['since'] === 'number' ? had.evidence['since'] as number : 0;
      const next: IExpectation = {
        id,
        objective: doc.name,
        owner: 'companion',
        condition,
        recurrence: [trigger.spec, ...also].every((x) => x.kind === 'once') ? 'once' : 'each',
        ...(check ? { check } : {}),
        evidence: { from: 'routine', routineId: doc.id, since },
        sourceRoutineId: doc.id,
        enabled: doc.enabled,
        createdAt: had?.createdAt ?? doc.createdAt ?? this._now(),
        updatedAt: this._now(),
      };
      const same = had
        && had.objective === next.objective && had.enabled === next.enabled
        && sameJson(had.condition, next.condition) && sameJson(had.check, next.check);
      if (same) continue;
      this._expectations.set(id, next);
      changed = true;
      try { await store.saveExpectation(next); } catch (err) { console.warn('[Companion] could not keep an expectation:', err); }
    }
    for (const id of [...this._expectations.keys()]) {
      if (!id.startsWith(ROUTINE_PREFIX) || seen.has(id)) continue;
      this._expectations.delete(id);
      changed = true;
      try { await store.deleteExpectation(id); } catch { /* it is gone from the loop either way */ }
    }
    if (changed) this._onDidChangeExpectations.fire();
    this._syncTimer();
  }

  private _period(e: IExpectation): IPeriod | null {
    const spec = e.condition.schedule;
    if (!spec) return null;
    const period = latestPeriod([spec, ...(e.condition.also ?? [])], this._now(), e.createdAt);
    // A slot from before it was expected (made, turned back on, retimed) is not owed.
    const since = typeof e.evidence['since'] === 'number' ? e.evidence['since'] as number : 0;
    if (!period || period.start < e.createdAt || (since > 0 && period.start <= since)) return null;
    return period;
  }

  private async _view(e: IExpectation): Promise<IExpectationView> {
    const base = {
      id: e.id,
      objective: e.objective,
      ...(e.sourceRoutineId ? { sourceRoutineId: e.sourceRoutineId } : {}),
      running: this._running.has(e.id),
    };
    if (!e.enabled) return { ...base, state: 'void' };
    const period = this._period(e);
    if (!period) return { ...base, state: 'pending' };
    let attempt: IAttempt | null = null;
    try { attempt = (await this._db?.getAttempt(e.id, period.key)) ?? null; } catch { attempt = null; }
    if (!attempt) return { ...base, state: 'due' };
    return {
      ...base,
      state: attempt.state,
      attemptId: attempt.id,
      ...(attempt.reason ? { reason: attempt.reason } : {}),
      ...(attempt.state === 'due' && attempt.nextTryAt === undefined && attempt.tries > this._retryDelays.length ? { waitsForYou: true } : {}),
    };
  }

  /** The task the model is given for an expectation, when a routine holds it. */
  private _taskOf(e: IExpectation): string {
    const doc = this._routines?.workflows.find((d) => d.id === e.sourceRoutineId);
    return doc ? (agentTurnOf(doc)?.prompt ?? '') : '';
  }

  // ── Internals: the Record ─────────────────────────────────────────────────

  private async _append(draft: Parameters<CompanionStore['append']>[0]): Promise<IRecordEntry | undefined> {
    if (!this._db?.isOpen) return undefined;
    try {
      const entry = await this._db.append(draft);
      this._onDidChangeRecord.fire(entry);
      return entry;
    } catch (err) {
      console.warn('[Companion] could not write to the record:', err);
      return undefined;
    }
  }

  private async _rewrite(entry: IRecordEntry): Promise<void> {
    this._onDidChangeRecord.fire(entry);
    try { await this._db?.rewrite(entry.id, entry.text); } catch { /* the next rewrite carries it */ }
  }

  // ── Internals: the loop ───────────────────────────────────────────────────

  /** One thing at a time: each piece of the loop waits for the one before. */
  private _enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = this._queue.then(work, work);
    this._queue = next.catch(() => undefined);
    return next;
  }

  private _syncTimer(): void {
    const want = this._started && (this.noticing.active || this._tools.expects || [...this._expectations.values()].some((e) => e.enabled));
    if (want && !this._timer) {
      this._timer = setInterval(() => { void this._enqueue(() => this._drain('The clock.', false)); }, this._tickMs);
    } else if (!want) {
      this._stopTimer();
    }
  }

  private _stopTimer(): void { if (this._timer) { clearInterval(this._timer); this._timer = null; } }

  private _ready(): boolean {
    return this._db?.isOpen === true && !!this._routines?.executionAttached && !this._routines.paused;
  }

  private async _drain(reason: string, asked: boolean): Promise<void> {
    await this._loaded;
    if (!this._started || !this._db?.isOpen) return;
    await this.noticing.runDuties(asked).catch((err) => console.warn('[Companion] a duty failed:', err)); // the app's own housekeeping: pausing the agents does not stop it
    if (!this._ready()) return;
    for (const e of [...this._expectations.values()]) {
      if (!e.enabled || !this._ready()) continue;
      try {
        await this._attend(e, reason, asked);
      } catch (err) {
        console.warn(`[Companion] "${e.objective}" could not be attended to:`, err);
      }
    }
    if (this._ready()) await this.noticing.notice(asked).catch((err) => console.warn('[Companion] noticing failed:', err));
  }

  /** What is past due or missed: what tools hold, and periods of its own that ended undone. A try that waits for him is in the bell. */
  private async _reasons(): Promise<INoticeReason[]> {
    const out = heldReasons(await this._tools.listExpectations(this._now()), this._now());
    for (const e of this._expectations.values()) {
      const v = e.enabled ? await this._view(e) : undefined;
      const attempt = v?.attemptId && !v.running ? await this._db?.getAttemptById(v.attemptId) : undefined;
      if (v && attempt && v.state === 'missed') out.push({ id: e.id, objective: e.objective, state: 'missed', periodKey: attempt.periodKey, ...(attempt.reason ? { detail: attempt.reason } : {}) });
    }
    return out;
  }

  /** One expectation, at one wake: is it owed, is it already true, else try. */
  private async _attend(e: IExpectation, reason: string, asked: boolean): Promise<void> {
    const store = this._db!;
    const period = this._period(e);
    if (!period) return;

    // A period that ended unmet is missed; nothing goes back to redo it.
    for (const old of await store.openAttemptsBefore(e.id, period.start)) {
      await store.saveAttempt({ ...old, state: 'missed', updatedAt: this._now(), endedAt: this._now() });
      await this._append({
        kind: 'check', actor: 'app', expectationId: e.id, attemptId: old.id,
        text: `${e.objective}: its period ended and it was not done.`,
        data: { met: false, missed: true },
      });
      this._onDidChangeExpectations.fire();
    }

    const attempt = await store.getAttempt(e.id, period.key);
    if (attempt && attempt.state !== 'due') return;
    if (attempt && !asked) {
      // Between tries the loop waits; out of tries it waits for him.
      if (attempt.nextTryAt === undefined || attempt.nextTryAt > this._now()) return;
    }

    // However it came true (a run he started, his own hand), true is met.
    if (e.check) {
      const already = await this._runCheck(e.check, period);
      if (already.met) {
        const base = attempt ?? this._newAttempt(e, period);
        await this._finish(base, 'met', undefined);
        await this._append({
          kind: 'check', actor: 'app', expectationId: e.id, attemptId: base.id,
          text: `Already done: ${already.detail}`, data: { met: true },
        });
        return;
      }
    }
    await this._try(e, period, attempt, reason);
  }

  private _newAttempt(e: IExpectation, period: IPeriod): IAttempt {
    const now = this._now();
    return {
      id: `${e.id}@${period.key}`,
      expectationId: e.id,
      periodKey: period.key,
      periodStart: period.start,
      state: 'due',
      tries: 0,
      startedAt: now,
      updatedAt: now,
    };
  }

  private async _finish(attempt: IAttempt, state: IAttempt['state'], reason: string | undefined): Promise<IAttempt> {
    const now = this._now();
    const ended = state === 'due' ? {} : { endedAt: now };
    const { reason: _was, nextTryAt: _next, endedAt: _ended, ...rest } = attempt;
    const delay = state === 'due' ? this._retryDelays[attempt.tries - 1] : undefined;
    const next: IAttempt = {
      ...rest,
      state,
      updatedAt: now,
      ...(reason ? { reason } : {}),
      ...(delay !== undefined ? { nextTryAt: now + delay } : {}),
      ...ended,
    };
    await this._db!.saveAttempt(next);
    this._onDidChangeExpectations.fire();
    return next;
  }

  private async _runCheck(spec: IExpectationCheckSpec, period: IPeriod): Promise<ICheckOutcome> {
    const check = this._checks.get(spec.kind);
    if (!check) {
      return { met: false, detail: `Nothing that is turned on can check "${spec.kind}", so this cannot be called done.` };
    }
    try {
      return await check(spec, { start: period.start, end: period.end });
    } catch (err) {
      return { met: false, detail: `The check could not be run: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  /** One try at an expectation: wake, brief, act, check, record. */
  private async _try(e: IExpectation, period: IPeriod, had: IAttempt | null, reason: string, asked = false): Promise<WorkflowRun | undefined> {
    const store = this._db!;
    const routines = this._routines!;
    if (!e.sourceRoutineId) return undefined;

    let attempt: IAttempt = { ...(had ?? this._newAttempt(e, period)) };
    const before = await store.readRecord({ attemptId: attempt.id });
    const { nextTryAt: _waited, ...carried } = attempt;
    attempt = { ...carried, tries: attempt.tries + 1, updatedAt: this._now() };
    await store.saveAttempt(attempt);
    this._running.add(e.id);
    this._onDidChangeExpectations.fire();

    const ids = { expectationId: e.id, attemptId: attempt.id };
    const since = new Date(period.start).toLocaleString();
    await this._append({
      kind: 'wake', actor: 'app', ...ids,
      text: `${e.objective} is due (since ${since}) and not done. ${reason} Try ${attempt.tries}.`,
      data: { reason, tries: attempt.tries, periodStart: period.start },
    });
    const preface = [describeProgress(before), await this.noticing.answersFor(e.id)].filter(Boolean).join('\n\n');
    await this._append({
      kind: 'brief', actor: 'app', ...ids,
      text: preface || 'A first try: nothing has been done on this yet in its period.',
    });

    const mark = (await store.readRecord({ attemptId: attempt.id, limit: 1 }))[0]?.id ?? 0;
    let verdict: IAttempt = attempt;
    let settled = false;
    const settle = async (run: WorkflowRun): Promise<WorkflowRun> => {
      settled = true;
      // A condition said there was nothing to do, before anything was done: that is a run that went as it should.
      if (run.status === 'cooldown' && !run.nodes.some((n) => n.status === 'ok' && ACTS.has(n.kind))) {
        const why = [...run.nodes].reverse().find((n) => n.status === 'gated')?.summary ?? 'it was not time yet';
        await this._append({ kind: 'check', actor: 'app', ...ids, text: `Done: there was nothing to do. ${why}`, data: { met: true, nothing: true } });
        verdict = await this._finish(attempt, 'met', undefined);
        return run;
      }
      const during = await store.readRecord({ attemptId: attempt.id, sinceId: mark });
      const runError = run.status === 'ok' || run.status === 'cooldown' ? undefined
        : run.status === 'gated' ? 'This routine is set to ask first, and nobody approved it.'
        : (run.error || `the run ended ${run.status}`);
      verdict = await this._conclude(e, period, attempt, runError, lastFailure(during));
      if (verdict.state === 'met' || verdict.state === 'unchecked') {
        return { ...run, status: 'ok', error: undefined };
      }
      return { ...run, status: 'error', error: verdict.reason ?? runError ?? 'It was not done.' };
    };

    try {
      const check = e.check;
      const run = await routines.fireForCompanion(e.sourceRoutineId, { ...ids, preface }, settle, reason, !asked, check ? () => this._runCheck(check, period) : undefined);
      // Held back before it could start (another run holds its group, or the
      // day's interruptions are spent): nothing was tried, so it is tried later.
      if (!settled) verdict = await this._heldBack(e, attempt, run.error || `the run was ${run.status}`);
      return run;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!settled) verdict = await this._conclude(e, period, attempt, message, undefined);
      return undefined;
    } finally {
      this._running.delete(e.id);
      this._onDidChangeExpectations.fire();
      if (verdict.state === 'due' && verdict.nextTryAt === undefined) {
        await this._append({
          kind: 'note', actor: 'app', ...ids,
          text: `${e.objective} is still not done after ${verdict.tries} tries. It waits for you: continue it in chat, or run it again.`,
        });
      }
    }
  }

  /** A try that never started is not a try: it is put back, to be tried after a pause. */
  private async _heldBack(e: IExpectation, attempt: IAttempt, why: string): Promise<IAttempt> {
    const now = this._now();
    await this._append({
      kind: 'note', actor: 'app', expectationId: e.id, attemptId: attempt.id,
      text: `It could not start: ${why}. It will be tried again.`,
    });
    const next: IAttempt = {
      ...attempt,
      tries: Math.max(0, attempt.tries - 1),
      reason: why,
      nextTryAt: now + (this._retryDelays[0] ?? 5 * 60_000),
      updatedAt: now,
    };
    await this._db!.saveAttempt(next);
    this._onDidChangeExpectations.fire();
    return next;
  }

  /** After a try: the app checks, and the period's state follows the check. */
  private async _conclude(
    e: IExpectation,
    period: IPeriod,
    attempt: IAttempt,
    runError: string | undefined,
    toolError: string | undefined,
  ): Promise<IAttempt> {
    const ids = { expectationId: e.id, attemptId: attempt.id };
    if (!e.check) {
      if (!runError) {
        await this._append({
          kind: 'check', actor: 'app', ...ids,
          text: 'No check is set for this, so it is recorded as run. Nothing here says it is done.',
          data: { met: false, unchecked: true },
        });
        return this._finish(attempt, 'unchecked', undefined);
      }
      await this._append({
        kind: 'check', actor: 'app', ...ids,
        text: `The run did not finish: ${runError}`, data: { met: false },
      });
      return this._finish(attempt, 'due', runError);
    }

    const outcome = await this._runCheck(e.check, period);
    await this._append({
      kind: 'check', actor: 'app', ...ids,
      text: outcome.met ? `Done: ${outcome.detail}` : `Not done: ${outcome.detail}`,
      data: { met: outcome.met },
    });
    if (outcome.met) return this._finish(attempt, 'met', undefined);
    const why = [
      outcome.detail,
      toolError ? `What failed: ${toolError}` : '',
      runError && runError !== toolError ? `The run ended with: ${runError}` : '',
    ].filter(Boolean).join(' ');
    return this._finish(attempt, 'due', why);
  }

  /** A chat continuing an attempt did something: is the expectation true now? */
  private async _recheckFromChat(binding: IRunBinding): Promise<void> {
    const store = this._db;
    if (!store?.isOpen || !binding.attemptId || !binding.expectationId) return;
    await this._enqueue(async () => {
      const attempt = await store.getAttemptById(binding.attemptId!);
      const e = this._expectations.get(binding.expectationId!);
      if (!attempt || !e?.check || attempt.state !== 'due') return;
      const outcome = await this._runCheck(e.check, { start: attempt.periodStart, end: null, key: attempt.periodKey });
      if (!outcome.met) return;
      await this._append({
        kind: 'check', actor: 'app', expectationId: e.id, attemptId: attempt.id,
        text: `Done, in chat: ${outcome.detail}`, data: { met: true },
      });
      await this._finish(attempt, 'met', undefined);
    });
  }

  /** Run Now on a routine the loop holds: it runs because he asked. */
  private _runNow(doc: WorkflowDoc): Promise<WorkflowRun> {
    return this._enqueue(async () => {
      await this._loaded;
      await this._syncRoutines();
      const e = this._expectations.get(`${ROUTINE_PREFIX}${doc.id}`);
      if (!e || !this._db?.isOpen || !this._routines) throw new Error(`"${doc.name}" cannot be run yet.`);
      const now = this._now();
      // Before its first slot there is no period yet: this run opens one of its own.
      const period = this._period(e) ?? { start: now, end: null, key: `asked-${now}` };
      const had = await this._db.getAttempt(e.id, period.key);
      const done = had && had.state !== 'due' ? had : null;
      const run = await this._try(e, period, done ? { ...done, state: 'due' } : had, 'You asked for it to run now.', true);
      if (!run) throw new Error(`"${doc.name}" could not be run.`);
      return run;
    });
  }
}

export const ICompanionService = createServiceIdentifier<CompanionService>('ICompanionService');
