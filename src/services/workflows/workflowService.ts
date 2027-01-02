// workflowService.ts — the workflow spine: documents, scheduling, event
// triggers, runs, and the cooldown ledger. docs/WORKFLOWS_BRIEF.md.
//
// Lifecycle follows CronService exactly (the proven autonomy pattern):
// CORE constructs and hydrates it (autonomyBootstrap) so workflows are
// visible from boot; chat attaches the execution half when its substrate
// is ready (attachExecution), and start() begins the schedule timer.
// Everything attachable is late-bound — the service never imports chat.
//
// Persistence is the cron.json pattern: one JSON snapshot in
// `<workspace>/.parallx/workflows.json` holding documents, runtime
// schedule state, the cooldown ledger, and the recent-run ring.

import type { IDisposable } from '../../platform/lifecycle.js';
import { appDayKey } from '../../services/localTime.js';
import { Emitter, type Event } from '../../platform/events.js';
import { createServiceIdentifier } from '../../platform/types.js';
import { computeNextRun, type ICronJob } from '../../openclaw/openclawCronService.js';
import { buildCronSchedule } from '../../openclaw/cronScheduleSpec.js';
import type { IActivityEvent } from '../activityJournalService.js';
import {
  MAX_RUNS_RETAINED,
  MAX_WORKFLOWS,
  isTriggerNode,
  type WorkflowDoc,
  type WorkflowNode,
  type WorkflowRun,
  type WorkflowTriggerContext,
} from './workflowTypes.js';
import { describeTriggerNode, validateWorkflow } from './workflowGraph.js';
import {
  executeWorkflowRun,
  type CooldownLedger,
  type WorkflowCompanionContext,
  type WorkflowExecutionDeps,
} from './workflowRunner.js';
import { WORKFLOW_TEMPLATES, cronJobToWorkflow, instantiateTemplate } from './workflowLibrary.js';

export const WORKFLOW_CHECK_INTERVAL_MS = 60_000;
/** Event-triggered firings per workflow are rate-limited to one a minute —
 *  a chatty journal must never turn a workflow into a machine gun. */
const EVENT_FIRE_MIN_GAP_MS = 60_000;

/** Whoever fires some routines in the service's place (the companion's loop). */
export interface IWorkflowScheduleOwner {
  /** True for a routine this owner fires and the service must not. */
  owns(doc: WorkflowDoc): boolean;
  /** Run Now on a routine it owns. */
  runNow(doc: WorkflowDoc): Promise<WorkflowRun>;
}

// ── Persistence ─────────────────────────────────────────────────────────────

export interface IWorkflowPersistedSnapshot {
  readonly version: 1;
  readonly docs: readonly WorkflowDoc[];
  readonly runs: readonly WorkflowRun[];
  readonly ledger: Readonly<Record<string, number>>;
  /** `${workflowId}:${nodeId}` → schedule runtime state. */
  readonly schedules: Readonly<Record<string, { anchorMs: number; nextRunAt: number | null }>>;
  /** Suggestion keys the user dismissed. A dismissed idea is never filed again. */
  readonly dismissedSuggestions?: readonly string[];
}

export interface IWorkflowPersistence {
  load(): Promise<IWorkflowPersistedSnapshot | null>;
  save(snapshot: IWorkflowPersistedSnapshot): Promise<void>;
}

// ── Observers (the log + audit seams, late-bound like cron's) ───────────────

export interface IWorkflowObservers {
  /** UX log (AutonomyLogService.append) — one entry per completed run. */
  readonly onRunRecorded?: (run: WorkflowRun) => void;
  /** Global pause — FLAG_PAUSED_GLOBAL. Automatic firings hold; manual runs pass. */
  readonly isPaused?: () => boolean;
  /** Attention budget: automatic runs of attention-class workflows allowed
   *  per day. Undefined uses the default. */
  readonly attentionBudgetPerDay?: () => number;
}

/** Default daily interruption budget across attention-class workflows. */
export const DEFAULT_ATTENTION_BUDGET_PER_DAY = 6;

export interface IWorkflowChangeEvent {
  readonly kind: 'added' | 'updated' | 'removed' | 'ran' | 'bulk';
  readonly workflowId?: string;
}

// ── The service ─────────────────────────────────────────────────────────────

export class WorkflowService implements IDisposable {
  private readonly _docs = new Map<string, WorkflowDoc>();
  private readonly _runs: WorkflowRun[] = [];
  private readonly _ledger = new Map<string, number>();
  /** `${workflowId}:${nodeId}` → schedule runtime state. */
  private readonly _schedules = new Map<string, { anchorMs: number; nextRunAt: number | null }>();
  private readonly _lastEventFire = new Map<string, number>();
  /** Mutex groups with a run currently in flight. */
  private readonly _busyGroups = new Set<string>();
  /** Suggestion keys (suggestedFrom) the user dismissed: never offered again. */
  private readonly _dismissedSuggestions = new Set<string>();

  private _timer: ReturnType<typeof setInterval> | null = null;
  /** start() was called: the minute check runs while an enabled routine has a schedule. */
  private _started = false;
  private _changeSub: { dispose(): void } | undefined;
  private _disposed = false;
  private _nextId = 1;
  private _deps: WorkflowExecutionDeps | undefined;
  private _scheduleOwner: IWorkflowScheduleOwner | undefined;
  private _observers: IWorkflowObservers = {};
  private _persistence: IWorkflowPersistence | undefined;
  private _journalSub: IDisposable | undefined;

  private readonly _onDidChangeWorkflows = new Emitter<IWorkflowChangeEvent>();
  readonly onDidChangeWorkflows: Event<IWorkflowChangeEvent> = this._onDidChangeWorkflows.event;
  private readonly _onDidRecordRun = new Emitter<WorkflowRun>();
  readonly onDidRecordRun: Event<WorkflowRun> = this._onDidRecordRun.event;
  private readonly _onDidStart = new Emitter<void>();
  /** Routines can run a turn now (execution is attached and started). */
  readonly onDidStart: Event<void> = this._onDidStart.event;

  // ── Late binding ──────────────────────────────────────────────────────────

  setPersistence(p: IWorkflowPersistence): void { this._persistence = p; }
  setObservers(o: IWorkflowObservers): void { this._observers = { ...o }; }

  attachExecution(deps: WorkflowExecutionDeps): void { this._deps = deps; }

  /** Subscribe event triggers to the activity journal's append feed. */
  attachJournalFeed(onDidAppend: Event<IActivityEvent>): void {
    this._journalSub?.dispose();
    this._journalSub = onDidAppend((e) => { void this._onJournalEvent(e); });
  }

  get executionAttached(): boolean { return this._deps !== undefined; }

  async loadFromPersistence(): Promise<void> {
    if (!this._persistence) return;
    let snap: Awaited<ReturnType<IWorkflowPersistence['load']>>;
    try {
      snap = await this._persistence.load();
    } catch (err) {
      // The file is there but could not be read: saving now would replace
      // the user's routines with this empty session's. Keep it; don't save.
      this._saveBlocked = true;
      console.error('[Workflows] could not read saved routines; changes this session will not be saved:', err);
      return;
    }
    try {
      if (!snap || !Array.isArray(snap.docs)) return;
      this._docs.clear();
      let maxId = 0;
      for (const doc of snap.docs) {
        if (!doc || typeof doc.id !== 'string') continue;
        this._docs.set(doc.id, doc);
        const m = /^wf-(\d+)$/.exec(doc.id);
        if (m) maxId = Math.max(maxId, parseInt(m[1], 10));
      }
      this._nextId = maxId + 1;
      this._runs.length = 0;
      for (const r of Array.isArray(snap.runs) ? snap.runs : []) this._runs.push(r);
      this._ledger.clear();
      for (const [k, v] of Object.entries(snap.ledger ?? {})) {
        if (Number.isFinite(v)) this._ledger.set(k, v);
      }
      this._schedules.clear();
      const now = Date.now();
      for (const [k, v] of Object.entries(snap.schedules ?? {})) {
        // Missed firings coalesce into one catch-up (cron's load semantics).
        this._schedules.set(k, {
          anchorMs: v.anchorMs,
          nextRunAt: v.nextRunAt !== null && v.nextRunAt <= now ? now : v.nextRunAt,
        });
      }
      this._dismissedSuggestions.clear();
      for (const k of Array.isArray(snap.dismissedSuggestions) ? snap.dismissedSuggestions : []) {
        if (typeof k === 'string' && k) this._dismissedSuggestions.add(k);
      }
      this._syncScheduleStates();
      this._onDidChangeWorkflows.fire({ kind: 'bulk' });
    } catch { /* corrupt persistence — start empty */ }
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────

  get workflows(): readonly WorkflowDoc[] { return [...this._docs.values()]; }
  getWorkflow(id: string): WorkflowDoc | undefined { return this._docs.get(id); }

  addWorkflow(doc: Omit<WorkflowDoc, 'id' | 'createdAt' | 'updatedAt'>): WorkflowDoc {
    if (this._disposed) throw new Error('WorkflowService is disposed');
    if (this._docs.size >= MAX_WORKFLOWS) {
      throw new Error(`Workflow limit reached (${MAX_WORKFLOWS}).`);
    }
    if (doc.source === 'suggested' && doc.suggestedFrom && this._dismissedSuggestions.has(doc.suggestedFrom)) {
      throw new Error('That suggestion was dismissed. It is not offered again.');
    }
    const now = Date.now();
    const full: WorkflowDoc = { ...doc, id: `wf-${this._nextId++}`, createdAt: now, updatedAt: now };
    this._assertValid(full);
    this._docs.set(full.id, full);
    this._syncScheduleStates();
    void this._save();
    this._onDidChangeWorkflows.fire({ kind: 'added', workflowId: full.id });
    return full;
  }

  updateWorkflow(id: string, patch: Partial<Omit<WorkflowDoc, 'id' | 'createdAt'>>): WorkflowDoc {
    const existing = this._docs.get(id);
    if (!existing) throw new Error(`Workflow not found: ${id}`);
    const updated: WorkflowDoc = { ...existing, ...patch, id, createdAt: existing.createdAt, updatedAt: Date.now() };
    this._assertValid(updated);
    this._docs.set(id, updated);
    // A trigger given another schedule starts over on it; its old next slot is not one of the new.
    for (const node of updated.nodes) {
      if (node.kind !== 'trigger.schedule') continue;
      const was = existing.nodes.find((n) => n.id === node.id);
      if (was?.kind === 'trigger.schedule' && JSON.stringify(was.spec) !== JSON.stringify(node.spec)) this._schedules.delete(`${id}:${node.id}`);
    }
    this._syncScheduleStates();
    // Turned back on: its schedule resumes from the next slot. Slots that
    // passed while it was off are not a missed run to catch up.
    if (!existing.enabled && updated.enabled) this._skipPassedSlots(id);
    void this._save();
    this._onDidChangeWorkflows.fire({ kind: 'updated', workflowId: id });
    return updated;
  }

  /** Has the user dismissed a suggestion filed under this key? */
  isSuggestionDismissed(key: string): boolean { return this._dismissedSuggestions.has(key); }

  removeWorkflow(id: string): boolean {
    const doc = this._docs.get(id);
    const removed = this._docs.delete(id);
    if (removed) {
      // Deleting a suggestion IS dismissing it: the key is remembered so the
      // same idea, from a habit or from the agent, is never filed again.
      if (doc?.source === 'suggested' && doc.suggestedFrom) this._dismissedSuggestions.add(doc.suggestedFrom);
      this._syncScheduleStates();
      void this._save();
      this._onDidChangeWorkflows.fire({ kind: 'removed', workflowId: id });
    }
    return removed;
  }

  setEnabled(id: string, enabled: boolean): WorkflowDoc {
    return this.updateWorkflow(id, { enabled });
  }

  installTemplate(key: string): WorkflowDoc {
    const t = WORKFLOW_TEMPLATES.find((x) => x.key === key);
    if (!t) throw new Error(`Unknown workflow template: ${key}`);
    const doc = instantiateTemplate(t, `wf-${this._nextId++}`);
    this._assertValid(doc);
    this._docs.set(doc.id, doc);
    this._syncScheduleStates();
    void this._save();
    this._onDidChangeWorkflows.fire({ kind: 'added', workflowId: doc.id });
    return doc;
  }

  /** The two-node cron migration. The original job is left in place —
   *  the caller decides when to retire it. */
  migrateCronJob(job: ICronJob): WorkflowDoc {
    const doc = cronJobToWorkflow(job, `wf-${this._nextId++}`);
    this._assertValid(doc);
    this._docs.set(doc.id, doc);
    this._syncScheduleStates();
    void this._save();
    this._onDidChangeWorkflows.fire({ kind: 'added', workflowId: doc.id });
    return doc;
  }

  private _assertValid(doc: WorkflowDoc): void {
    const v = validateWorkflow(doc);
    // Drafts and warning-bearing documents are storable (mid-edit truth);
    // structural corruption is not.
    if (v.errors.length > 0) {
      throw new Error(`Invalid workflow: ${v.errors.join(' ')}`);
    }
  }

  // ── Runs ──────────────────────────────────────────────────────────────────

  get runs(): readonly WorkflowRun[] { return [...this._runs]; }
  getRuns(workflowId: string): readonly WorkflowRun[] {
    return this._runs.filter((r) => r.workflowId === workflowId);
  }

  /**
   * The mission's compiled prompt, resolved LIVE (the editor's preview):
   * upstream context blocks in walk order, then the mission text with a
   * sample trigger context.
   */
  async compileMissionPreview(workflowId: string, nodeId: string): Promise<string> {
    const doc = this._docs.get(workflowId);
    const node = doc?.nodes.find((n) => n.id === nodeId);
    if (!doc || !node || node.kind !== 'action.agentTurn') {
      throw new Error('Pick an Agent Turn node to preview.');
    }
    const inbound = new Map<string, string[]>();
    for (const e of doc.edges) {
      const arr = inbound.get(e.to) ?? [];
      arr.push(e.from);
      inbound.set(e.to, arr);
    }
    const blocks: string[] = [];
    const seen = new Set<string>();
    const walk = async (id: string): Promise<void> => {
      for (const from of inbound.get(id) ?? []) {
        if (seen.has(from)) continue;
        seen.add(from);
        await walk(from);
        const ctx = doc.nodes.find((n) => n.id === from);
        if (!ctx) continue;
        if (ctx.kind === 'context.facts') {
          const text = await this._deps?.gatherFacts?.(ctx.include ?? {});
          if (text?.trim()) blocks.push(text.trim());
        } else if (ctx.kind === 'context.exemplar' && ctx.ref?.id) {
          const md = await this._deps?.getExemplar?.(ctx.ref);
          if (md?.trim()) blocks.push(`FORMAT EXEMPLAR (follow this structure for any page or report you produce):\n${md.trim()}`);
        }
      }
    };
    await walk(nodeId);
    const mission = node.prompt;
    return blocks.length > 0 ? `${blocks.join('\n\n')}\n\nTask: ${mission}` : mission;
  }

  /** Next scheduled firing for a workflow, or null. */
  nextRunAt(workflowId: string): number | null {
    let best: number | null = null;
    for (const [key, st] of this._schedules) {
      if (!key.startsWith(`${workflowId}:`)) continue;
      if (st.nextRunAt !== null && (best === null || st.nextRunAt < best)) best = st.nextRunAt;
    }
    return best;
  }

  /**
   * Run a workflow NOW, from its manual trigger if it has one, else from
   * its first trigger. User-initiated: bypasses the pause flag (M90 —
   * user-initiated means approved).
   */
  async runNow(id: string): Promise<WorkflowRun> {
    const doc = this._docs.get(id);
    if (!doc) throw new Error(`Workflow not found: ${id}`);
    // A routine the loop holds as an expectation is run through the loop, so
    // this run counts for its period and is checked like any other.
    if (this._scheduleOwner?.owns(doc)) return this._scheduleOwner.runNow(doc);
    const triggers = doc.nodes.filter(isTriggerNode);
    const trigger = triggers.find((t) => t.kind === 'trigger.manual') ?? triggers[0];
    if (!trigger) throw new Error(`"${doc.name}" is a draft. It has no trigger to fire.`);
    return this._fire(doc, trigger, {
      kind: trigger.kind,
      summary: 'run manually',
    }, { automatic: false });
  }

  /**
   * Hand the schedules of some routines to an owner (the companion's loop):
   * those are no longer fired from here by the clock, and their Run Now goes
   * through the owner.
   */
  setScheduleOwner(owner: IWorkflowScheduleOwner | undefined): void {
    this._scheduleOwner = owner;
  }

  /** True while background work is paused for the whole app. */
  get paused(): boolean { return this._observers.isPaused?.() === true; }

  /**
   * Run a routine for the loop, from its schedule trigger. `settle` gets the
   * finished run before it is recorded and gives back what to record: the
   * loop sets the status from its own check, so a run is never kept as ok on
   * the model's word.
   */
  async fireForCompanion(
    id: string,
    companion: WorkflowCompanionContext,
    settle: (run: WorkflowRun) => Promise<WorkflowRun>,
    summary = 'due',
    automatic = true,
  ): Promise<WorkflowRun> {
    const doc = this._docs.get(id);
    if (!doc) throw new Error(`Workflow not found: ${id}`);
    const trigger = doc.nodes.find((n) => n.kind === 'trigger.schedule') ?? doc.nodes.find(isTriggerNode);
    if (!trigger) throw new Error(`"${doc.name}" is a draft. It has no trigger to fire.`);
    return this._fire(doc, trigger, { kind: trigger.kind, summary }, { automatic, companion, settle });
  }

  // ── Scheduling ────────────────────────────────────────────────────────────

  start(): void {
    if (this._disposed || this._started) return;
    this._started = true;
    this._onDidStart.fire();
    void this._checkDue(); // catch-up (coalesced at load)
    // Nothing ticks for nothing: the minute check runs only while an enabled
    // routine has a schedule, and arms or stops itself as routines change.
    this._changeSub ??= this.onDidChangeWorkflows(() => this._syncTimer());
    this._syncTimer();
  }

  stop(): void {
    this._started = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  }

  /** True while the minute check is armed. */
  get isTicking(): boolean { return this._timer !== null; }

  private _syncTimer(): void {
    const scheduled = [...this._docs.values()].some((d) => d.enabled && d.nodes.some((n) => n.kind === 'trigger.schedule'));
    const want = this._started && !this._disposed && scheduled;
    if (want && !this._timer) {
      this._timer = setInterval(() => { void this._checkDue(); }, WORKFLOW_CHECK_INTERVAL_MS);
    } else if (!want && this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  private _skipPassedSlots(workflowId: string): void {
    const doc = this._docs.get(workflowId);
    if (!doc) return;
    const now = Date.now();
    for (const node of doc.nodes) {
      if (node.kind !== 'trigger.schedule') continue;
      const st = this._schedules.get(`${workflowId}:${node.id}`);
      if (!st || st.nextRunAt === null || st.nextRunAt > now) continue;
      try {
        const schedule = buildCronSchedule(node.spec);
        let next = computeNextRun(schedule, now, st.anchorMs);
        if (next !== null && next <= now) next = computeNextRun(schedule, next + 1, st.anchorMs);
        st.nextRunAt = next;
      } catch { st.nextRunAt = null; }
    }
  }

  dispose(): void {
    this._disposed = true;
    this.stop();
    this._changeSub?.dispose();
    this._journalSub?.dispose();
    this._onDidChangeWorkflows.dispose();
    this._onDidRecordRun.dispose();
  }

  /** Recompute the schedule-state map from the current documents. */
  private _syncScheduleStates(): void {
    const seen = new Set<string>();
    const now = Date.now();
    for (const doc of this._docs.values()) {
      for (const node of doc.nodes) {
        if (node.kind !== 'trigger.schedule') continue;
        const key = `${doc.id}:${node.id}`;
        seen.add(key);
        const existing = this._schedules.get(key);
        if (existing) {
          // Disabled workflows hold their state but never fire (_checkDue
          // filters); re-enabling resumes the same grid.
          continue;
        }
        try {
          const schedule = buildCronSchedule(node.spec);
          this._schedules.set(key, { anchorMs: now, nextRunAt: computeNextRun(schedule, now, now) });
        } catch {
          this._schedules.set(key, { anchorMs: now, nextRunAt: null });
        }
      }
    }
    for (const key of [...this._schedules.keys()]) {
      if (!seen.has(key)) this._schedules.delete(key);
    }
  }

  private async _checkDue(): Promise<void> {
    if (this._disposed || !this._deps) return;
    if (this._observers.isPaused?.()) return;
    let fired = false;
    const now = Date.now();
    // Arbiter: when several workflows come due in the same beat, higher
    // priority fires first (runs execute sequentially in this loop).
    const due = [...this._schedules.entries()]
      .filter(([, st]) => st.nextRunAt !== null && st.nextRunAt <= now)
      .sort(([a], [b]) => {
        const pa = this._docs.get(splitScheduleKey(a)[0])?.priority ?? 0;
        const pb = this._docs.get(splitScheduleKey(b)[0])?.priority ?? 0;
        return pb - pa;
      });
    for (const [key, st] of due) {
      const [workflowId, nodeId] = splitScheduleKey(key);
      const doc = this._docs.get(workflowId);
      const node = doc?.nodes.find((n) => n.id === nodeId);
      // Advance the grid FIRST — a throwing run must not wedge the slot.
      try {
        const schedule = node && node.kind === 'trigger.schedule' ? buildCronSchedule(node.spec) : null;
        let next = schedule ? computeNextRun(schedule, now, st.anchorMs) : null;
        // An exact-boundary `now` recomputes to the SAME slot — step past it.
        if (schedule && next !== null && next <= now) next = computeNextRun(schedule, next + 1, st.anchorMs);
        st.nextRunAt = next;
      } catch { st.nextRunAt = null; }
      if (!doc || !doc.enabled || !node || node.kind !== 'trigger.schedule') continue;
      // Its owner fires it, by period: here the grid only moves on.
      if (this._scheduleOwner?.owns(doc)) continue;
      await this._fire(doc, node, {
        kind: 'trigger.schedule',
        summary: describeTriggerNode(node),
      }, { automatic: true }).catch((err) => console.warn(`[Workflows] scheduled run of "${doc.name}" failed:`, err));
      fired = true;
    }
    if (fired) void this._save();
  }

  private async _onJournalEvent(e: IActivityEvent): Promise<void> {
    if (this._disposed || !this._deps) return;
    if (this._observers.isPaused?.()) return;
    const now = Date.now();
    for (const doc of this._docs.values()) {
      if (!doc.enabled) continue;
      for (const node of doc.nodes) {
        if (node.kind !== 'trigger.event') continue;
        if (node.actor !== undefined && node.actor !== e.actor) continue;
        if (node.verb !== undefined && node.verb !== e.verb) continue;
        if (node.source !== undefined && node.source !== e.source) continue;
        // Never react to the app's own workflow activity — echo guard.
        if (typeof e.detail === 'string' && e.detail.startsWith('workflow:')) continue;
        const gapKey = `${doc.id}:${node.id}`;
        const last = this._lastEventFire.get(gapKey) ?? 0;
        if (now - last < EVENT_FIRE_MIN_GAP_MS) continue;
        this._lastEventFire.set(gapKey, now);
        await this._fire(doc, node, {
          kind: 'trigger.event',
          summary: `${e.actor} ${e.verb} ${e.object}`,
          event: { actor: e.actor, verb: e.verb, object: e.object, source: e.source, detail: e.detail ?? '' },
        }, { automatic: true }).catch((err) => console.warn(`[Workflows] event run of "${doc.name}" failed:`, err));
        break; // one firing per doc per journal event
      }
    }
  }

  private async _fire(
    doc: WorkflowDoc,
    trigger: WorkflowNode,
    ctx: WorkflowTriggerContext,
    opts: { automatic: boolean; companion?: WorkflowCompanionContext; settle?: (run: WorkflowRun) => Promise<WorkflowRun> },
  ): Promise<WorkflowRun> {
    if (!this._deps) throw new Error('Workflow execution is not attached yet.');

    // ── The arbiter, before any node runs ──
    // Mutex: two workflows in one group never interleave — the later
    // firing is HELD and recorded, never silently dropped.
    const group = doc.mutexGroup?.trim();
    if (group && this._busyGroups.has(group)) {
      return this._recordHeldRun(doc, trigger, ctx, opts.automatic,
        `mutex "${group}" is busy: another workflow in the group is running`);
    }
    // Attention budget: the app interrupts only so many times a day,
    // across every attention-class workflow. The user's own Run Now is
    // never an interruption.
    if (opts.automatic && doc.class === 'attention') {
      const budget = this._observers.attentionBudgetPerDay?.() ?? DEFAULT_ATTENTION_BUDGET_PER_DAY;
      const spent = this._attentionRunsToday();
      if (spent >= budget) {
        return this._recordHeldRun(doc, trigger, ctx, opts.automatic,
          `attention budget spent (${spent}/${budget} today)`);
      }
    }

    const ledger: CooldownLedger = {
      sinceStamp: (k) => {
        const at = this._ledger.get(k);
        return at === undefined ? null : Date.now() - at;
      },
      stamp: (k) => { this._ledger.set(k, Date.now()); },
    };
    if (group) this._busyGroups.add(group);
    let run: WorkflowRun;
    try {
      run = await executeWorkflowRun(doc, trigger, ctx, this._deps, ledger, {
        automatic: opts.automatic,
        ...(opts.companion ? { companion: opts.companion } : {}),
      });
    } finally {
      if (group) this._busyGroups.delete(group);
    }
    run = { ...run, automatic: opts.automatic };
    if (opts.settle) run = await opts.settle(run);
    this._runs.push(run);
    if (this._runs.length > MAX_RUNS_RETAINED) {
      this._runs.splice(0, this._runs.length - MAX_RUNS_RETAINED);
    }
    void this._save();
    this._onDidChangeWorkflows.fire({ kind: 'ran', workflowId: doc.id });
    this._onDidRecordRun.fire(run);
    try { this._observers.onRunRecorded?.(run); } catch { /* observer failures never break runs */ }
    return run;
  }

  private _recordHeldRun(
    doc: WorkflowDoc,
    trigger: WorkflowNode,
    ctx: WorkflowTriggerContext,
    automatic: boolean,
    note: string,
  ): WorkflowRun {
    const now = Date.now();
    const run: WorkflowRun = {
      id: `wfrun-${now}-held-${Math.floor(Math.random() * 1e6)}`,
      workflowId: doc.id,
      workflowName: doc.name,
      startedAt: now,
      finishedAt: now,
      status: 'held',
      trigger: { nodeId: trigger.id, kind: trigger.kind, summary: ctx.summary },
      nodes: [],
      error: note,
      automatic,
    };
    this._runs.push(run);
    if (this._runs.length > MAX_RUNS_RETAINED) {
      this._runs.splice(0, this._runs.length - MAX_RUNS_RETAINED);
    }
    void this._save();
    this._onDidChangeWorkflows.fire({ kind: 'ran', workflowId: doc.id });
    this._onDidRecordRun.fire(run);
    try { this._observers.onRunRecorded?.(run); } catch { /* never breaks */ }
    return run;
  }

  /** Automatic attention-class runs today (held ones excluded — a held
   *  firing did not interrupt anyone). */
  private _attentionRunsToday(): number {
    // The user's today, in the app's Time Zone.
    const today = appDayKey(Date.now());
    let count = 0;
    for (const run of this._runs) {
      if (!run.automatic || run.status === 'held') continue;
      const doc = this._docs.get(run.workflowId);
      if (doc?.class !== 'attention') continue;
      if (appDayKey(run.startedAt) === today) count++;
    }
    return count;
  }

  private _saveBlocked = false;
  private _saving: Promise<void> = Promise.resolve();
  private _saveQueued = false;

  /**
   * Saves run one after another (two overlapping writes could land out of
   * order, the older last); a save asked for while one runs folds into the
   * next, which writes the state as it is then.
   */
  private _save(): Promise<void> {
    if (!this._persistence || this._saveBlocked) return this._saving;
    if (this._saveQueued) return this._saving;
    this._saveQueued = true;
    this._saving = this._saving.then(async () => {
      this._saveQueued = false;
      try {
        await this._persistence?.save({
          version: 1,
          docs: [...this._docs.values()],
          runs: [...this._runs],
          ledger: Object.fromEntries(this._ledger),
          schedules: Object.fromEntries(this._schedules),
          dismissedSuggestions: [...this._dismissedSuggestions],
        });
      } catch (err) {
        // In memory they stay true for this session; on disk they are not.
        console.error('[Workflows] could not save routines:', err);
      }
    });
    return this._saving;
  }
}

function splitScheduleKey(key: string): [string, string] {
  const i = key.indexOf(':');
  return [key.slice(0, i), key.slice(i + 1)];
}

export const IWorkflowService = createServiceIdentifier<WorkflowService>('IWorkflowService');
