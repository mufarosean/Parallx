// companionUndo.ts — taking back what a run did.
//
// While a tool call of a followed run is under way, what it changes is
// noted: rows in the workspace's databases (by the database layer, which
// also keeps how to reverse each) and files (what they held before). The
// call's entry in the Record carries the capture's id. Undo replays a
// capture backwards. Anything that has changed again since is a conflict:
// it is said and left alone, unless he asks for it anyway.
//
// What left the machine (a command run, a page fetched, a message sent) is
// not something this can take back; the Record still shows it.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { ICompanionDatabase } from './companionStore.js';
import type { IRecordDraft, IRecordEntry, IRecordQuery } from './companionTypes.js';

/** The database layer's undo door (electron/undoLog.cjs through the bridge). */
export interface IUndoBridge {
  undo(op: 'begin' | 'end' | 'count' | 'undo' | 'check' | 'describe' | 'prune' | 'ensure', captureId: string | number, opts?: { force?: boolean; with?: readonly string[] }): Promise<{
    error: { message: string } | null;
    workspace?: unknown;
    extensions?: Array<{ extensionId: string; result?: unknown; error?: string }>;
  }>;
}

/** Files, as the checkpoint service knows them. */
export interface IUndoFiles {
  onDidRecordCheckpoint(listener: (entry: { path: string; priorContent: string | null; tool: string }) => void): IDisposable;
  readFileNow(path: string): Promise<string | null>;
  restoreFile(path: string, priorContent: string | null): Promise<{ ok: boolean; message: string }>;
}

export interface IUndoConflict {
  /** A table and row, or a file's path. */
  readonly what: string;
  readonly why: string;
}

export interface IUndoResult {
  readonly undone: number;
  readonly conflicts: readonly IUndoConflict[];
}

export interface IChange {
  readonly entryId: number;
  readonly capture: string;
  readonly tool: string;
  readonly changes: number;
  readonly undone: boolean;
  readonly attemptId?: string;
  readonly runId?: string;
}

export interface IUndoHost {
  append(draft: IRecordDraft): Promise<IRecordEntry | undefined>;
  getRecord(query: IRecordQuery): Promise<IRecordEntry[]>;
  /** He took a run back: its expectation is not owed again this period. */
  voidAttempt(attemptId: string, why: string): Promise<void>;
  database(): ICompanionDatabase | undefined;
  now(): number;
}

/** How long what a run changed can still be taken back. */
export const UNDO_KEPT_MS = 30 * 24 * 3_600_000;
/** How long a part is given to finish its writing before a capture closes without it. */
const SETTLE_MS = 2_000;

function hash(text: string | null): string {
  if (text === null) return 'absent';
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${h}`;
}

interface DbUndo { undone?: number; conflicts?: Array<{ table: string; row: number; why: string; label?: string }> }

export class CompanionUndo {
  private _bridge: IUndoBridge | undefined;
  private _files: IUndoFiles | undefined;
  private _fileSub: IDisposable | undefined;
  /** The capture that is open: one tool call at a time is followed. */
  private _open: { id: string; files: Map<string, string | null> } | undefined;
  private _seq = 0;
  /** Parts that write a moment after they are asked to: each finishes its writing before a capture closes. */
  private readonly _settlers = new Set<() => Promise<void>>();

  constructor(private readonly _host: IUndoHost) {}

  attach(bridge: IUndoBridge | undefined, files: IUndoFiles | undefined): void {
    this._bridge = bridge;
    this._files = files;
    this._fileSub?.dispose();
    this._fileSub = files?.onDidRecordCheckpoint((entry) => {
      // The first state seen in a capture is the one to go back to.
      if (this._open && !this._open.files.has(entry.path)) this._open.files.set(entry.path, entry.priorContent);
    });
  }

  dispose(): void { this._fileSub?.dispose(); this._open = undefined; this._settlers.clear(); }

  /**
   * A part that saves a moment after a change (an editor that waits for a
   * pause) registers how to save now. It is asked before a call's capture
   * closes, so its late write counts as the call's and not as his.
   */
  registerSettle(settle: () => Promise<void>): IDisposable {
    this._settlers.add(settle);
    return { dispose: () => { this._settlers.delete(settle); } };
  }

  private async _settle(): Promise<void> {
    await Promise.all([...this._settlers].map((settle) => Promise.race([
      Promise.resolve().then(settle).catch(() => { /* a part that cannot save now is not waited for */ }),
      new Promise<void>((done) => setTimeout(done, SETTLE_MS)),
    ])));
  }

  /** Forget what is too old to take back. Called when a workspace opens. */
  async prune(): Promise<void> {
    try { await this._bridge?.undo('prune', this._host.now() - UNDO_KEPT_MS); } catch { /* nothing to forget */ }
  }

  // ── Capturing, around one tool call ───────────────────────────────────────

  /** Start noting changes. Undefined when another call is already being followed, or there is nowhere to note them. */
  async begin(): Promise<string | undefined> {
    if (this._open || !this._bridge) return undefined;
    const id = `cap-${this._host.now()}-${++this._seq}`;
    this._open = { id, files: new Map() };
    try {
      const res = await this._bridge.undo('begin', id);
      if (res?.error) { this._open = undefined; return undefined; }
      return id;
    } catch {
      this._open = undefined;
      return undefined;
    }
  }

  /** Stop noting. Gives how many things the call changed (rows and files). */
  async end(captureId: string): Promise<number> {
    const open = this._open?.id === captureId ? this._open : undefined;
    if (!this._bridge) { if (open) this._open = undefined; return 0; }
    let rows = 0;
    try {
      // The capture stays the open one until it is closed in the database: a
      // call beginning in this wait is not followed, and is never cut short by this one's end.
      await this._settle();
      const res = await this._bridge.undo('end', captureId);
      rows = Number(res?.workspace ?? 0) + (res?.extensions ?? []).reduce((n, e) => n + (Number(e.result) || 0), 0);
    } catch { rows = 0; }
    if (open) this._open = undefined;
    const db = this._host.database();
    let files = 0;
    if (open && db?.isOpen && this._files) {
      for (const [path, prior] of open.files) {
        const after = await this._files.readFileNow(path);
        if (hash(after) === hash(prior) && after === prior) continue;
        try {
          await db.run(
            `INSERT INTO companion_undo (capture, tbl, row, op, undo, after) VALUES (?, '@file', 0, ?, ?, ?)`,
            [captureId, prior === null ? 'create' : 'write', prior ?? '', JSON.stringify({ path, after: hash(after) })],
          );
          files++;
        } catch { /* a file that cannot be noted is not undoable, and is not counted */ }
      }
    }
    return rows + files;
  }

  // ── Reading what can be taken back ────────────────────────────────────────

  /** The calls that changed something, oldest first. */
  async list(query: { attemptId?: string; runId?: string; entryId?: number } = {}): Promise<IChange[]> {
    const entries = await this._host.getRecord(query.attemptId ? { attemptId: query.attemptId } : {});
    const undone = new Set<string>();
    for (const e of entries) {
      const took = e.data?.['undid'];
      if (Array.isArray(took)) for (const c of took) undone.add(String(c));
    }
    const out: IChange[] = [];
    for (const e of entries) {
      if (e.kind !== 'result') continue;
      const capture = e.data?.['capture'];
      const changes = Number(e.data?.['changes'] ?? 0);
      if (typeof capture !== 'string' || !(changes > 0)) continue;
      if (query.entryId !== undefined && e.id !== query.entryId) continue;
      const runId = typeof e.data?.['runId'] === 'string' ? e.data['runId'] as string : undefined;
      if (query.runId && runId !== query.runId) continue;
      out.push({
        entryId: e.id,
        capture,
        tool: typeof e.data?.['tool'] === 'string' ? e.data['tool'] as string : e.actor,
        changes,
        undone: undone.has(capture),
        ...(e.attemptId ? { attemptId: e.attemptId } : {}),
        ...(runId ? { runId } : {}),
      });
    }
    return out;
  }

  // ── Taking it back ────────────────────────────────────────────────────────

  /** Take back what one call changed. */
  async entry(entryId: number, opts: { force?: boolean } = {}): Promise<IUndoResult> {
    const [change] = await this.list({ entryId });
    if (!change) return { undone: 0, conflicts: [{ what: `entry ${entryId}`, why: 'it changed nothing that can be taken back' }] };
    if (change.undone) return { undone: 0, conflicts: [] };
    return this._undo([change], opts, `what ${change.tool} changed`, { entryId });
  }

  /** Take back everything a run changed, newest first. All or nothing, unless forced. */
  async run(target: { attemptId?: string; runId?: string }, opts: { force?: boolean } = {}): Promise<IUndoResult> {
    if (!target.attemptId && !target.runId) return { undone: 0, conflicts: [{ what: 'the run', why: 'no run was named' }] };
    const changes = (await this.list(target)).filter((c) => !c.undone).reverse();
    if (changes.length === 0) return { undone: 0, conflicts: [] };
    const result = await this._undo(changes, opts, 'the run', target.attemptId ? { attemptId: target.attemptId } : { runId: target.runId });
    if (target.attemptId && result.undone > 0) {
      await this._host.voidAttempt(target.attemptId, 'You took back what this run did.');
    }
    return result;
  }

  private async _undo(changes: readonly IChange[], opts: { force?: boolean }, what: string, asked: Record<string, unknown>): Promise<IUndoResult> {
    if (!this._bridge) return { undone: 0, conflicts: [{ what, why: 'undo is not available in this window' }] };
    const force = opts.force === true;
    // Look first: with a conflict and no force, nothing at all is changed.
    if (!force) {
      const conflicts: IUndoConflict[] = [];
      const together = changes.map((c) => c.capture);
      for (const c of changes) conflicts.push(...await this._conflictsOf(c.capture, together));
      if (conflicts.length > 0) {
        await this._host.append({
          kind: 'note', actor: 'app', ...(changes[0].attemptId ? { attemptId: changes[0].attemptId } : {}),
          text: `Nothing was taken back: ${conflicts.length} ${conflicts.length === 1 ? 'thing has' : 'things have'} changed since (${conflicts.slice(0, 3).map((x) => `${x.what}: ${x.why}`).join('; ')}).`,
          data: { undoRefused: true, conflicts: conflicts.length, asked },
        });
        return { undone: 0, conflicts };
      }
    }
    let undone = 0;
    const conflicts: IUndoConflict[] = [];
    const took: string[] = [];
    const counts: Record<string, number> = {};
    // What earlier, partial takings-back of these calls already undid.
    const done = new Map<string, number>();
    const madeAt = new Map<string, number>();
    for (const e of await this._host.getRecord({})) {
      if (typeof e.data?.['capture'] === 'string') madeAt.set(e.data['capture'] as string, e.ts);
      const had = e.data?.['counts'];
      if (had && typeof had === 'object') for (const [c, n] of Object.entries(had as Record<string, unknown>)) done.set(c, (done.get(c) ?? 0) + (Number(n) || 0));
    }
    const all = changes.map((c) => c.capture);
    for (const c of changes) {
      // Forced: a call with anything changed since is left whole, as it is now.
      // Half of a call taken back (a row's link gone, its page kept) is worse than none.
      const held = force ? await this._conflictsOf(c.capture, all) : [];
      if (held.length > 0) { conflicts.push(...held); continue; }
      const r = await this._undoCapture(c.capture);
      undone += r.undone;
      conflicts.push(...r.conflicts);
      if (r.undone > 0) counts[c.capture] = r.undone;
      // Fewer taken back than the call changed, with nothing in the way: the
      // rest is in the data of a tool that is off now. It is said and stays listed.
      const short = r.conflicts.length === 0 && (done.get(c.capture) ?? 0) + r.undone < c.changes;
      // What was noted is kept 30 days: after that there is nothing left to take back, and it is no longer offered.
      const tooOld = short && this._host.now() - (madeAt.get(c.capture) ?? this._host.now()) > UNDO_KEPT_MS;
      if (short) conflicts.push(tooOld
        ? { what: `what ${c.tool} changed`, why: 'it is more than 30 days old, and can no longer be taken back' }
        : { what: `part of what ${c.tool} changed`, why: 'it is kept by a tool that is turned off now: turn it on and take this back again' });
      // A change with something left as it is now is not taken back: it stays listed.
      if ((r.conflicts.length === 0 && !short) || tooOld) took.push(c.capture);
    }
    await this._host.append({
      kind: 'note', actor: 'owner', ...(changes[0].attemptId ? { attemptId: changes[0].attemptId } : {}),
      text: `Took back ${what}: ${undone} ${undone === 1 ? 'change' : 'changes'} undone${conflicts.length ? `, ${conflicts.length} left as they are now` : ''}.`,
      data: { undid: took, undone, counts, ...(changes[0].runId ? { runId: changes[0].runId } : {}) },
    });
    return { undone, conflicts };
  }

  private _dbResults(res: { workspace?: unknown; extensions?: Array<{ extensionId: string; result?: unknown; error?: string }> } | undefined): Array<{ where: string; r: DbUndo }> {
    const out: Array<{ where: string; r: DbUndo }> = [];
    if (res?.workspace && typeof res.workspace === 'object') out.push({ where: '', r: res.workspace as DbUndo });
    for (const e of res?.extensions ?? []) {
      if (e.result && typeof e.result === 'object') out.push({ where: `${e.extensionId}: `, r: e.result as DbUndo });
      // A tool's database that could not be worked on holds its changes still: that is said, never passed over.
      else if (e.error) out.push({ where: `${e.extensionId}: `, r: { undone: 0, conflicts: [{ table: 'its data', row: 0, why: `it could not be reached (${e.error})`, label: `${e.extensionId}: its data` }] } });
    }
    return out;
  }

  private async _fileRows(capture: string): Promise<Array<{ id: number; prior: string | null; path: string; after: string }>> {
    const db = this._host.database();
    if (!db?.isOpen) return [];
    try {
      const rows = await db.all<{ id: number; op: string; undo: string; after: string }>(
        `SELECT id, op, undo, after FROM companion_undo WHERE capture = ? AND tbl = '@file' AND undone = 0 ORDER BY id DESC`, [capture]);
      return rows.map((r) => {
        const meta = JSON.parse(r.after) as { path: string; after: string };
        return { id: Number(r.id), prior: r.op === 'create' ? null : r.undo, path: meta.path, after: meta.after };
      });
    } catch { return []; }
  }

  /** What stands in the way of taking a capture back, without changing anything. */
  private async _conflictsOf(capture: string, together: readonly string[]): Promise<IUndoConflict[]> {
    const out: IUndoConflict[] = [];
    for (const f of await this._fileRows(capture)) {
      const now = await this._files?.readFileNow(f.path) ?? null;
      if (hash(now) !== f.after) out.push({ what: f.path, why: now === null ? 'it has been deleted since' : 'it has been changed since' });
    }
    const res = await this._bridge!.undo('check', capture, { with: together }).catch(() => undefined);
    for (const { where, r } of this._dbResults(res)) {
      for (const c of r.conflicts ?? []) out.push({ what: c.label ? `“${c.label}”` : `${where}${c.table} row ${c.row}`, why: c.why });
    }
    return out;
  }

  /** Take one call's changes back. Whatever has changed since is reported and left. */
  private async _undoCapture(capture: string): Promise<IUndoResult> {
    const conflicts: IUndoConflict[] = [];
    let undone = 0;
    const res = await this._bridge!.undo('undo', capture);
    if (res?.error) return { undone: 0, conflicts: [{ what: 'the database', why: res.error.message }] };
    for (const { where, r } of this._dbResults(res)) {
      undone += Number(r.undone ?? 0);
      for (const c of r.conflicts ?? []) conflicts.push({ what: c.label ? `“${c.label}”` : `${where}${c.table} row ${c.row}`, why: c.why });
    }
    const db = this._host.database();
    for (const f of await this._fileRows(capture)) {
      const now = await this._files?.readFileNow(f.path) ?? null;
      const changed = hash(now) !== f.after;
      if (changed) { conflicts.push({ what: f.path, why: now === null ? 'it has been deleted since' : 'it has been changed since' }); continue; }
      const restored = await this._files?.restoreFile(f.path, f.prior);
      if (restored?.ok) {
        undone++;
        try { await db?.run(`UPDATE companion_undo SET undone = 1 WHERE id = ?`, [f.id]); } catch { /* it is undone either way */ }
      } else {
        conflicts.push({ what: f.path, why: restored?.message ?? 'it could not be written' });
      }
    }
    return { undone, conflicts };
  }
}
