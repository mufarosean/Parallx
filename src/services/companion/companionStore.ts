// companionStore.ts — the companion's tables, read and written in one place.
//
// One writer: every write is queued behind the one before it, so the Record
// is in the order things were said, and an entry that was awaited is on disk
// before its caller goes on.

import type {
  IAttempt,
  IExpectation,
  IExpectationCheckSpec,
  IExpectationCondition,
  IRecordDraft,
  IRecordEntry,
  IRecordQuery,
  PeriodState,
  RecordKind,
} from './companionTypes.js';

/** The part of the database service the store uses. */
export interface ICompanionDatabase {
  readonly isOpen: boolean;
  run(sql: string, params?: unknown[]): Promise<{ lastInsertRowid?: number | bigint; changes?: number }>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

interface RecordRow {
  id: number; ts: number; kind: string; actor: string; text: string;
  expectation_id: string | null; attempt_id: string | null; data: string | null;
}

interface ExpectationRow {
  id: string; objective: string; owner: string; condition: string; recurrence: string;
  check_spec: string | null; evidence: string; source_routine_id: string | null;
  enabled: number; created_at: number; updated_at: number;
}

interface AttemptRow {
  id: string; expectation_id: string; period_key: string; period_start: number; state: string;
  reason: string | null; tries: number; next_try_at: number | null;
  started_at: number; updated_at: number; ended_at: number | null;
}

function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try { return JSON.parse(text) as T; } catch { return fallback; }
}

function toEntry(row: RecordRow): IRecordEntry {
  const data = parseJson<Record<string, unknown> | undefined>(row.data, undefined);
  return {
    id: Number(row.id),
    ts: row.ts,
    kind: row.kind as RecordKind,
    actor: row.actor,
    text: row.text,
    ...(row.expectation_id ? { expectationId: row.expectation_id } : {}),
    ...(row.attempt_id ? { attemptId: row.attempt_id } : {}),
    ...(data ? { data } : {}),
  };
}

function toExpectation(row: ExpectationRow): IExpectation {
  const check = parseJson<IExpectationCheckSpec | undefined>(row.check_spec, undefined);
  return {
    id: row.id,
    objective: row.objective,
    owner: (row.owner as IExpectation['owner']) || 'companion',
    condition: parseJson<IExpectationCondition>(row.condition, {}),
    recurrence: row.recurrence === 'once' ? 'once' : 'each',
    ...(check && typeof check.kind === 'string' ? { check } : {}),
    evidence: parseJson<Record<string, unknown>>(row.evidence, {}),
    ...(row.source_routine_id ? { sourceRoutineId: row.source_routine_id } : {}),
    enabled: row.enabled !== 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toAttempt(row: AttemptRow): IAttempt {
  return {
    id: row.id,
    expectationId: row.expectation_id,
    periodKey: row.period_key,
    periodStart: row.period_start,
    state: row.state as PeriodState,
    ...(row.reason ? { reason: row.reason } : {}),
    tries: row.tries,
    ...(row.next_try_at !== null ? { nextTryAt: row.next_try_at } : {}),
    startedAt: row.started_at,
    updatedAt: row.updated_at,
    ...(row.ended_at !== null ? { endedAt: row.ended_at } : {}),
  };
}

export class CompanionStore {
  private _tail: Promise<unknown> = Promise.resolve();
  private _lastTs = 0;

  constructor(
    private readonly _db: ICompanionDatabase,
    private readonly _now: () => number = () => Date.now(),
  ) {}

  get isOpen(): boolean { return this._db.isOpen; }

  /** Run after everything already queued, whether or not that succeeded. */
  private _queue<T>(work: () => Promise<T>): Promise<T> {
    const next = this._tail.then(work, work);
    this._tail = next.catch(() => undefined);
    return next;
  }

  /** A time that never goes back, so the Record reads in order. */
  private _stamp(): number {
    this._lastTs = Math.max(this._lastTs + 1, this._now());
    return this._lastTs;
  }

  // ── The Record ────────────────────────────────────────────────────────────

  append(draft: IRecordDraft): Promise<IRecordEntry> {
    const ts = this._stamp();
    return this._queue(async () => {
      const data = draft.data && Object.keys(draft.data).length > 0 ? JSON.stringify(draft.data) : null;
      const res = await this._db.run(
        'INSERT INTO companion_record (ts, kind, actor, text, expectation_id, attempt_id, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [ts, draft.kind, draft.actor, draft.text, draft.expectationId ?? null, draft.attemptId ?? null, data],
      );
      return {
        id: Number(res.lastInsertRowid ?? 0),
        ts,
        kind: draft.kind,
        actor: draft.actor,
        text: draft.text,
        ...(draft.expectationId ? { expectationId: draft.expectationId } : {}),
        ...(draft.attemptId ? { attemptId: draft.attemptId } : {}),
        ...(draft.data && Object.keys(draft.data).length > 0 ? { data: draft.data } : {}),
      };
    });
  }

  /** Replace the words of an entry still being said (a reply as it streams). */
  rewrite(id: number, text: string): Promise<void> {
    return this._queue(async () => {
      await this._db.run('UPDATE companion_record SET text = ? WHERE id = ?', [text, id]);
    });
  }

  readRecord(query: IRecordQuery = {}): Promise<IRecordEntry[]> {
    return this._queue(async () => {
      const where: string[] = [];
      const params: unknown[] = [];
      if (query.attemptId) { where.push('attempt_id = ?'); params.push(query.attemptId); }
      if (query.expectationId) { where.push('expectation_id = ?'); params.push(query.expectationId); }
      if (typeof query.sinceId === 'number') { where.push('id > ?'); params.push(query.sinceId); }
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      if (typeof query.limit === 'number' && query.limit > 0) {
        // The newest `limit`, handed back oldest first.
        const rows = await this._db.all<RecordRow>(
          `SELECT * FROM (SELECT * FROM companion_record ${clause} ORDER BY id DESC LIMIT ?) ORDER BY id ASC`,
          [...params, Math.floor(query.limit)],
        );
        return rows.map(toEntry);
      }
      const rows = await this._db.all<RecordRow>(`SELECT * FROM companion_record ${clause} ORDER BY id ASC`, params);
      return rows.map(toEntry);
    });
  }

  // ── Marks: where a reader last looked ─────────────────────────────────────

  getMark(name: string): Promise<number> {
    return this._queue(async () => {
      const row = await this._db.get<{ record_id: number }>('SELECT record_id FROM companion_marks WHERE name = ?', [name]);
      return row ? Number(row.record_id) : 0;
    });
  }

  setMark(name: string, recordId: number): Promise<void> {
    return this._queue(async () => {
      await this._db.run(
        'INSERT INTO companion_marks (name, record_id) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET record_id = excluded.record_id',
        [name, recordId],
      );
    });
  }

  // ── Expectations ──────────────────────────────────────────────────────────

  listExpectations(): Promise<IExpectation[]> {
    return this._queue(async () => {
      const rows = await this._db.all<ExpectationRow>('SELECT * FROM companion_expectations ORDER BY created_at ASC, id ASC');
      return rows.map(toExpectation);
    });
  }

  saveExpectation(e: IExpectation): Promise<void> {
    return this._queue(async () => {
      await this._db.run(
        `INSERT INTO companion_expectations
           (id, objective, owner, condition, recurrence, check_spec, evidence, source_routine_id, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           objective = excluded.objective, owner = excluded.owner, condition = excluded.condition,
           recurrence = excluded.recurrence, check_spec = excluded.check_spec, evidence = excluded.evidence,
           source_routine_id = excluded.source_routine_id, enabled = excluded.enabled, updated_at = excluded.updated_at`,
        [
          e.id, e.objective, e.owner, JSON.stringify(e.condition), e.recurrence,
          e.check ? JSON.stringify(e.check) : null, JSON.stringify(e.evidence),
          e.sourceRoutineId ?? null, e.enabled ? 1 : 0, e.createdAt, e.updatedAt,
        ],
      );
    });
  }

  deleteExpectation(id: string): Promise<void> {
    return this._queue(async () => {
      await this._db.run('DELETE FROM companion_expectations WHERE id = ?', [id]);
    });
  }

  // ── Attempts ──────────────────────────────────────────────────────────────

  getAttempt(expectationId: string, periodKey: string): Promise<IAttempt | null> {
    return this._queue(async () => {
      const row = await this._db.get<AttemptRow>(
        'SELECT * FROM companion_attempts WHERE expectation_id = ? AND period_key = ?',
        [expectationId, periodKey],
      );
      return row ? toAttempt(row) : null;
    });
  }

  getAttemptById(id: string): Promise<IAttempt | null> {
    return this._queue(async () => {
      const row = await this._db.get<AttemptRow>('SELECT * FROM companion_attempts WHERE id = ?', [id]);
      return row ? toAttempt(row) : null;
    });
  }

  /** Attempts of earlier periods that never ended: they are missed now. */
  openAttemptsBefore(expectationId: string, periodStart: number): Promise<IAttempt[]> {
    return this._queue(async () => {
      const rows = await this._db.all<AttemptRow>(
        `SELECT * FROM companion_attempts WHERE expectation_id = ? AND period_start < ? AND state = 'due'`,
        [expectationId, periodStart],
      );
      return rows.map(toAttempt);
    });
  }

  saveAttempt(a: IAttempt): Promise<void> {
    return this._queue(async () => {
      await this._db.run(
        `INSERT INTO companion_attempts
           (id, expectation_id, period_key, period_start, state, reason, tries, next_try_at, started_at, updated_at, ended_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           state = excluded.state, reason = excluded.reason, tries = excluded.tries,
           next_try_at = excluded.next_try_at, updated_at = excluded.updated_at, ended_at = excluded.ended_at`,
        [
          a.id, a.expectationId, a.periodKey, a.periodStart, a.state, a.reason ?? null, a.tries,
          a.nextTryAt ?? null, a.startedAt, a.updatedAt, a.endedAt ?? null,
        ],
      );
    });
  }
}
