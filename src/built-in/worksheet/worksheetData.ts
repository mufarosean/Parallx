// worksheetData.ts — the tables Worksheets kept practice problems in, read only.
//
// Practice is another tool's now. What was kept here stays in the workspace's
// database exactly as it was; practiceRecord.ts reads it for the tool that
// takes it over, and nothing writes to it.

import type { InsightItem } from './recordFacts.js';

interface DatabaseBridge {
  isOpen(): Promise<{ isOpen: boolean }>;
  migrate(dir: string): Promise<{ error: { code: string; message: string } | null }>;
  run(sql: string, params?: unknown[]): Promise<{ error: { message: string } | null; lastInsertRowid?: number | bigint }>;
  get(sql: string, params?: unknown[]): Promise<{ error: { message: string } | null; row?: Record<string, unknown> | null }>;
  all(sql: string, params?: unknown[]): Promise<{ error: { message: string } | null; rows?: Record<string, unknown>[] }>;
}

/** Injected at activation: the IDatabaseService tool bridge, so writes
 *  land on the unified data stream. Raw preload bridge stays as the
 *  fallback (tests, pre-DI activation). */
let _attachedDb: DatabaseBridge | undefined;

export function attachWorksheetDatabase(bridge: DatabaseBridge): void {
  _attachedDb = bridge;
}

function db(): DatabaseBridge {
  if (_attachedDb) return _attachedDb;
  const electron = (window as { parallxElectron?: { database?: DatabaseBridge } }).parallxElectron;
  if (!electron?.database) throw new Error('[WorksheetData] window.parallxElectron.database not available');
  return electron.database;
}

export async function getRow(sql: string, params: unknown[] = []): Promise<Record<string, unknown> | null> {
  const res = await db().get(sql, params);
  if (res.error) throw new Error(`[WorksheetData] ${res.error.message}`);
  return res.row ?? null;
}

export async function allRows(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const res = await db().all(sql, params);
  if (res.error) throw new Error(`[WorksheetData] ${res.error.message}`);
  return res.rows ?? [];
}

/** Every problem as the sums read it. */
export async function listItems(): Promise<InsightItem[]> {
  return (await allRows(`
    SELECT i.id, i.paper, i.source, i.kind,
      (SELECT a.self_grade FROM ws_attempts a WHERE a.item_id = i.id AND a.completed = 1 ORDER BY a.updated_at DESC LIMIT 1) AS last_grade,
      EXISTS(SELECT 1 FROM ws_attempts a WHERE a.item_id = i.id AND a.completed = 0 AND a.cells_json != '') AS has_open
    FROM ws_items i ORDER BY i.paper, i.sheet_name, i.created_at DESC
  `)).map((r) => ({
    id: Number(r.id), paper: String(r.paper ?? ''), source: String(r.source ?? ''), kind: String(r.kind ?? ''),
    attemptState: String(r.last_grade ?? '') || (r.has_open ? 'open' : ''),
  }));
}

export interface CampaignRow { readonly startDay: string; readonly days: number; readonly dailyTarget: number; readonly startedAt: number; readonly restDays: readonly number[] }

function parseRestDays(raw: unknown): number[] {
  try {
    const parsed = JSON.parse(String(raw ?? '[]'));
    return Array.isArray(parsed) ? parsed.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  } catch { return []; }
}

export async function getCampaign(): Promise<CampaignRow | null> {
  const row = await getRow('SELECT start_day, days, daily_target, started_at, rest_days FROM ws_campaign WHERE id = 1');
  return row ? { startDay: String(row.start_day), days: Number(row.days), dailyTarget: Number(row.daily_target), startedAt: Number(row.started_at), restDays: parseRestDays(row.rest_days) } : null;
}

export async function countFinishedQuizSessions(): Promise<number> {
  const row = await getRow('SELECT count(*) AS n FROM ws_quiz_session WHERE finished_at IS NOT NULL');
  return Number(row?.n ?? 0);
}

/**
 * Every attempt that is evidence of work, newest first: the completed ones,
 * which carry a rating, and the open ones a cell was changed on. The
 * campaign credits either; the score and the timeline read ratings only, so
 * a worked-but-unrated row is invisible to them.
 */
export async function listAttemptHistory(): Promise<{ itemId: number; selfGrade: string; at: number; seconds: number; sessionId: string; imported: boolean; workedAt: number }[]> {
  const rows = await allRows('SELECT item_id, self_grade, updated_at, seconds, session_id, imported, worked_at FROM ws_attempts WHERE completed = 1 OR worked_at > 0 ORDER BY updated_at DESC');
  return rows.map((r) => ({ itemId: Number(r.item_id), selfGrade: String(r.self_grade ?? ''), at: Number(r.updated_at ?? 0), seconds: Number(r.seconds ?? 0), sessionId: String(r.session_id ?? ''), imported: !!r.imported, workedAt: Number(r.worked_at ?? 0) }));
}

/** Rewards: id to the time first earned. */
export async function listRewardUnlocks(): Promise<Map<string, number>> {
  const rows = await allRows('SELECT id, unlocked_at FROM ws_reward');
  return new Map(rows.map((r) => [String(r.id), Number(r.unlocked_at)]));
}

/** Is there a record at all: a workspace made since practice moved away has none of its tables. */
export async function hasPracticeTables(): Promise<boolean> {
  return !!(await getRow("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ws_items'"));
}
