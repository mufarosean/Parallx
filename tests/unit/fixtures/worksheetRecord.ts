// worksheetRecord.ts — writes the tables Worksheets kept its practice in, as that practice wrote them, for the tests of
// what is still read from them (practiceRecord.ts) and of the tool that took it over. The app itself only reads them.
import { dayKey, type InsightAttempt } from '../../../src/built-in/worksheet/recordFacts.js';
import { workingDays, type Campaign, type CampaignProgress } from '../../../src/built-in/worksheet/campaign.js';
import { REWARDS, earnedRewards } from '../../../src/built-in/worksheet/rewards.js';
import { listRewardUnlocks, countFinishedQuizSessions, type CampaignRow } from '../../../src/built-in/worksheet/worksheetData.js';

type Bridge = { run(sql: string, params?: unknown[]): Promise<{ error: { message: string } | null; lastInsertRowid?: number | bigint }>; get(sql: string, params?: unknown[]): Promise<{ error: { message: string } | null; row?: Record<string, unknown> | null }>; all(sql: string, params?: unknown[]): Promise<{ error: { message: string } | null; rows?: Record<string, unknown>[] }> };
let bridge: Bridge;
export function attachRecordWriter(b: Bridge): void { bridge = b; }
async function run(sql: string, params: unknown[] = []): Promise<{ lastInsertRowid?: number | bigint }> { const r = await bridge.run(sql, params); if (r.error) throw new Error(r.error.message); return r; }
async function getRow(sql: string, params: unknown[] = []): Promise<Record<string, unknown> | null> { const r = await bridge.get(sql, params); if (r.error) throw new Error(r.error.message); return r.row ?? null; }
async function allRows(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> { const r = await bridge.all(sql, params); if (r.error) throw new Error(r.error.message); return r.rows ?? []; }

export interface CreateItemInput {
  title: string;
  questionMd?: string;
  givensJson?: string;
  solutionJson?: string;
  solutionNotesMd?: string;
  sourceUri?: string;
  sourceLabel?: string;
  sourcePage?: number;
  tags?: string;
  sheetJson?: string;
  solutionCol?: number;
  workRow?: number;
  solutionRow?: number;
  paper?: string;
  source?: string;
  kind?: string;
  quadrant?: number;
  sheetName?: string;
  points?: number | null;
  /** The recipe the solution names; omitted = not read yet (filled on activation). */
  recipe?: string;
  recipePaper?: string;
}

export async function createItem(input: CreateItemInput): Promise<number | null> {
  const res = await run(`
    INSERT INTO ws_items (title, question_md, givens_json, solution_json,
      solution_notes_md, source_uri, source_label, source_page, tags, created_at,
      sheet_json, solution_col, work_row, paper, source, kind, quadrant, sheet_name, solution_row, points, recipe, recipe_paper)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    input.title.trim(),
    input.questionMd ?? '',
    input.givensJson ?? '',
    input.solutionJson ?? '',
    input.solutionNotesMd ?? '',
    input.sourceUri ?? '',
    input.sourceLabel ?? '',
    Number.isInteger(input.sourcePage) && (input.sourcePage as number) > 0 ? (input.sourcePage as number) : 0,
    input.tags ?? '',
    Date.now(),
    input.sheetJson ?? '',
    Number.isInteger(input.solutionCol) ? (input.solutionCol as number) : -1,
    Number.isInteger(input.workRow) ? (input.workRow as number) : -1,
    input.paper ?? '',
    input.source ?? '',
    input.kind ?? '',
    Number.isInteger(input.quadrant) ? (input.quadrant as number) : 0,
    input.sheetName ?? '',
    Number.isInteger(input.solutionRow) ? (input.solutionRow as number) : -1,
    typeof input.points === 'number' && Number.isFinite(input.points) ? input.points : null,
    input.recipe === undefined ? null : input.recipe.trim(),
    input.recipe === undefined ? '' : (input.recipePaper ?? ''),
  ]);
  return res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : null;
}

export interface ReplaceSheetInput {
  title: string;
  questionMd: string;
  sheetJson: string;
  solutionCol: number;
  workRow: number;
  solutionRow: number;
  points?: number | null;
}

/**
 * A problem's sheet replaced by a newer version of its workbook sheet. Only
 * what the sheet itself defines changes; ratings, stars, notes, time and the
 * attempt history stay with the problem. sheet_at marks the change so work
 * saved on the old layout is not laid over the new one.
 */
export async function replaceItemSheet(id: number, input: ReplaceSheetInput): Promise<void> {
  const points = typeof input.points === 'number' && Number.isFinite(input.points) ? input.points : null;
  await run(
    `UPDATE ws_items SET title = ?, question_md = ?, sheet_json = ?, solution_col = ?, work_row = ?, solution_row = ?,
       points = COALESCE(?, points), sheet_at = ? WHERE id = ?`,
    [input.title.trim(), input.questionMd, input.sheetJson, input.solutionCol, input.workRow, input.solutionRow, points, Date.now(), id],
  );
}

export async function deleteItem(id: number): Promise<void> {
  await run('DELETE FROM ws_attempts WHERE item_id = ?', [id]);
  await run('DELETE FROM ws_star WHERE item_id = ?', [id]);
  await run('DELETE FROM ws_items WHERE id = ?', [id]);
}

export interface WorksheetAttempt {
  readonly id: number;
  readonly itemId: number;
  readonly startedAt: number;
  readonly updatedAt: number;
  readonly cellsJson: string;
  readonly selfGrade: string;
  readonly aiReviewMd: string;
  readonly completed: boolean;
  readonly seconds: number;
  readonly sessionId: string;
  /** The grade came from the workbook's own self-rating, not from work done here. */
  readonly imported: boolean;
  /** When a cell on the sheet was first changed (0 = never): the student worked this problem, rated or not. */
  readonly workedAt: number;
}

function rowToAttempt(row: Record<string, unknown>): WorksheetAttempt {
  return {
    id: Number(row.id),
    itemId: Number(row.item_id),
    startedAt: Number(row.started_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
    cellsJson: String(row.cells_json ?? ''),
    selfGrade: String(row.self_grade ?? ''),
    aiReviewMd: String(row.ai_review_md ?? ''),
    completed: !!row.completed,
    seconds: Number(row.seconds ?? 0),
    sessionId: String(row.session_id ?? ''),
    imported: !!row.imported,
    workedAt: Number(row.worked_at ?? 0),
  };
}

/** The single in-progress attempt for an item, when one exists. */
export async function getOpenAttempt(itemId: number): Promise<WorksheetAttempt | null> {
  const row = await getRow(
    'SELECT * FROM ws_attempts WHERE item_id = ? AND completed = 0 AND set_aside_at = 0 ORDER BY started_at DESC LIMIT 1',
    [itemId],
  );
  return row ? rowToAttempt(row) : null;
}

/**
 * The newest attempt that holds work, open or completed. A rating completes
 * the attempt but the sheet is still his work; the problem tab reopens on it
 * rather than on the pristine sheet. Imported ratings carry no cells and are
 * never returned.
 */
export async function getLatestWork(itemId: number): Promise<WorksheetAttempt | null> {
  const row = await getRow(
    "SELECT * FROM ws_attempts WHERE item_id = ? AND imported = 0 AND cells_json != '' ORDER BY updated_at DESC LIMIT 1",
    [itemId],
  );
  return row ? rowToAttempt(row) : null;
}

/** The newest attempt for an item, open OR completed (chat-tool reads). */
export async function getLatestAttempt(itemId: number): Promise<WorksheetAttempt | null> {
  const row = await getRow(
    'SELECT * FROM ws_attempts WHERE item_id = ? ORDER BY updated_at DESC LIMIT 1',
    [itemId],
  );
  return row ? rowToAttempt(row) : null;
}

/** Upsert the open attempt's working cells (autosave path — no change event).
 *  `seconds`, when given, is the running time on the attempt so far. */
export async function saveAttemptCells(itemId: number, cellsJson: string, seconds?: number): Promise<void> {
  const now = Date.now();
  const open = await getOpenAttempt(itemId);
  const secs = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds as number)) : null;
  if (open) {
    if (secs === null) await run('UPDATE ws_attempts SET cells_json = ?, updated_at = ? WHERE id = ?', [cellsJson, now, open.id]);
    else await run('UPDATE ws_attempts SET cells_json = ?, updated_at = ?, seconds = ? WHERE id = ?', [cellsJson, now, secs, open.id]);
  } else {
    await run(
      'INSERT INTO ws_attempts (item_id, started_at, updated_at, cells_json, seconds) VALUES (?, ?, ?, ?, ?)',
      [itemId, now, now, cellsJson, secs ?? 0],
    );
  }
}

/**
 * The student changed a cell on this problem's sheet. That is the campaign's
 * proof of work, independent of the rating: a problem that arrives carrying
 * its workbook rating still counts for the day once it has been worked.
 * Marked once per attempt; the announce keeps the dashboard honest live.
 */
export async function markAttemptWorked(itemId: number, seconds?: number): Promise<void> {
  const now = Date.now();
  const secs = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds as number)) : 0;
  const open = await getOpenAttempt(itemId);
  if (open) {
    if (open.workedAt > 0) return;
    await run('UPDATE ws_attempts SET worked_at = ?, updated_at = ? WHERE id = ?', [now, now, open.id]);
  } else {
    await run(
      'INSERT INTO ws_attempts (item_id, started_at, updated_at, cells_json, seconds, worked_at) VALUES (?, ?, ?, ?, ?, ?)',
      [itemId, now, now, '', secs, now],
    );
  }
}

/** Reset Sheet: discard the open attempt's work entirely. */
export async function discardOpenAttempt(itemId: number): Promise<void> {
  await run('DELETE FROM ws_attempts WHERE item_id = ? AND completed = 0 AND set_aside_at = 0', [itemId]);
}

export interface CompleteAttemptOptions {
  readonly seconds?: number;
  readonly sessionId?: string;
}

/** Close the open attempt with a self grade (reveal flow). */
export async function completeAttempt(itemId: number, selfGrade: string, cellsJson: string, opts: CompleteAttemptOptions = {}): Promise<void> {
  const now = Date.now();
  const open = await getOpenAttempt(itemId);
  const secs = Number.isFinite(opts.seconds) ? Math.max(0, Math.round(opts.seconds as number)) : null;
  const sessionId = opts.sessionId ?? '';
  if (open) {
    await run(
      'UPDATE ws_attempts SET cells_json = ?, self_grade = ?, completed = 1, updated_at = ?, seconds = COALESCE(?, seconds), session_id = CASE WHEN ? != \'\' THEN ? ELSE session_id END WHERE id = ?',
      [cellsJson, selfGrade, now, secs, sessionId, sessionId, open.id],
    );
  } else {
    await run(
      'INSERT INTO ws_attempts (item_id, started_at, updated_at, cells_json, self_grade, completed, seconds, session_id) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
      [itemId, now, now, cellsJson, selfGrade, secs ?? 0, sessionId],
    );
  }
}

/** One campaign at a time; starting a new one forgets the old draws. */
export async function startCampaign(c: CampaignRow): Promise<void> {
  await run(
    `INSERT INTO ws_campaign (id, start_day, days, daily_target, started_at, rest_days) VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET start_day = excluded.start_day, days = excluded.days, daily_target = excluded.daily_target, started_at = excluded.started_at, rest_days = excluded.rest_days`,
    [c.startDay, c.days, c.dailyTarget, c.startedAt, JSON.stringify([...c.restDays])],
  );
  await run('DELETE FROM ws_daily_draw');
}

export interface QuizSessionRow {
  readonly id: string;
  readonly name: string;
  readonly itemIds: number[];
  readonly position: number;
  readonly skipped: number[];
  /** Mark For Later: problems flagged inside this quiz to come back to (migration 011). Only the student clears one. */
  readonly marked: number[];
  readonly startedAt: number;
  readonly touchedAt: number;
  readonly finishedAt: number | null;
  readonly paper?: string; // the paper (ws_items.paper) it was made on, '' when on no one paper
}

/** Upsert; every save is a touch. `announce` tells open panes (the Dashboard's Resume Quiz) when a quiz begins. */
export async function saveQuizSession(s: Omit<QuizSessionRow, 'touchedAt'>): Promise<void> {
  await run(
    `INSERT INTO ws_quiz_session (id, name, item_ids, position, skipped, marked, started_at, touched_at, finished_at, paper) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, item_ids = excluded.item_ids, position = excluded.position, skipped = excluded.skipped, marked = excluded.marked, touched_at = excluded.touched_at, finished_at = excluded.finished_at, paper = CASE WHEN excluded.paper <> '' THEN excluded.paper ELSE ws_quiz_session.paper END`,
    [s.id, s.name, JSON.stringify(s.itemIds), s.position, JSON.stringify(s.skipped), JSON.stringify(s.marked), s.startedAt, Date.now(), s.finishedAt, s.paper ?? ''],
  );
}

/** Complete Quiz: the one and only way a quiz finishes. */
export async function finishQuizSession(id: string): Promise<void> {
  await run('UPDATE ws_quiz_session SET finished_at = ?, touched_at = ? WHERE id = ? AND finished_at IS NULL', [Date.now(), Date.now(), id]);
}

export async function addStudySeconds(day: string, itemId: number, sessionId: string, seconds: number): Promise<void> {
  const delta = Math.round(seconds);
  if (delta !== 0) {
    await run(
      `INSERT INTO ws_study_time (day, item_id, session_id, seconds) VALUES (?, ?, ?, MAX(0, ?))
       ON CONFLICT(day, item_id, session_id) DO UPDATE SET seconds = MAX(0, seconds + ?)`,
      [day, itemId, sessionId, delta, delta],
    );
  }
}

/** Every day's study seconds, problems and quiz screens together. */
export async function getStudySecondsByDay(): Promise<Map<string, number>> {
  const rows = await allRows('SELECT day, SUM(seconds) AS s FROM ws_study_time GROUP BY day');
  return new Map(rows.map((r) => [String(r.day), Number(r.s ?? 0)]));
}

// XP is worth cash at worksheet.xpCashRate (dollars per 100 XP). A cash-out
// records what the student paid themself; what is left to cash out is the
// campaign's XP minus the cash-outs since it began.
export async function recordXpCashout(xp: number, cents: number): Promise<void> {
  await run('INSERT INTO ws_xp_cashout (at, xp, cents) VALUES (?, ?, ?)', [Date.now(), Math.max(0, Math.round(xp)), Math.max(0, Math.round(cents))]);
}

export async function getXpCashouts(sinceMs = 0): Promise<{ xp: number; cents: number; count: number }> {
  const row = await getRow('SELECT COALESCE(SUM(xp), 0) AS xp, COALESCE(SUM(cents), 0) AS cents, COUNT(*) AS n FROM ws_xp_cashout WHERE at >= ?', [sinceMs]);
  return { xp: Number(row?.xp ?? 0), cents: Number(row?.cents ?? 0), count: Number(row?.n ?? 0) };
}

export async function setProblemNote(itemId: number, note: string): Promise<void> {
  if (note.trim() === '') await run('DELETE FROM ws_problem_note WHERE item_id = ?', [itemId]);
  else await run('INSERT INTO ws_problem_note (item_id, note, updated_at) VALUES (?, ?, ?) ON CONFLICT(item_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at', [itemId, note, Date.now()]);
}

/** Stars: the student's bookmark on a problem, kept across quizzes; every pane listens. A real change
 *  is logged first (worksheet_018), so a roster can tell what was starred on which day. */
export async function setItemStarred(itemId: number, starred: boolean): Promise<void> {
  await run('INSERT INTO ws_star_log (item_id, starred, at) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM ws_star WHERE item_id = ?) <> ?', [itemId, starred ? 1 : 0, Date.now(), itemId, starred ? 1 : 0]);
  if (starred) await run('INSERT OR IGNORE INTO ws_star (item_id, starred_at) VALUES (?, ?)', [itemId, Date.now()]);
  else await run('DELETE FROM ws_star WHERE item_id = ?', [itemId]);
}

export async function unlockRewards(ids: string[], at: number = Date.now()): Promise<void> {
  for (const id of ids) await run('INSERT OR IGNORE INTO ws_reward (id, unlocked_at) VALUES (?, ?)', [id, at]);
}

/** One way to write a tag: lower case, words joined by hyphens, no commas. "Final Roster" is final-roster. */
export function normalizeTag(raw: string): string {
  return raw.trim().toLowerCase().replace(/[,\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

export async function addItemTag(itemId: number, raw: string): Promise<void> {
  const tag = normalizeTag(raw);
  if (!tag || !Number.isFinite(itemId)) return;
  await run('INSERT OR IGNORE INTO ws_item_tag (item_id, tag, added_at) VALUES (?, ?, ?)', [itemId, tag, Date.now()]);
}

export async function removeItemTag(itemId: number, tag: string): Promise<void> {
  await run('DELETE FROM ws_item_tag WHERE item_id = ? AND tag = ?', [itemId, tag]);
}

/** Valid weekdays only, Monday first; all seven off means none off. */
export function normalizeRestDays(restDays: readonly number[]): number[] {
  const set = new Set(restDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (set.size >= 7) return [];
  return [...set].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

export function planCampaign(total: number, days: number, startedAt: number = Date.now(), restDays: readonly number[] = []): Campaign {
  const d = Math.max(1, Math.round(days));
  const startDay = dayKey(startedAt);
  const rest = normalizeRestDays(restDays);
  const working = Math.max(1, workingDays(startDay, d, rest));
  return { startDay, days: d, dailyTarget: Math.max(1, Math.ceil(Math.max(0, total) / working)), startedAt, restDays: rest };
}

/** Note the milestones reached and when, as the campaign did; what all of them are worth. */
export async function syncRewards(attempts: readonly InsightAttempt[], progress: CampaignProgress | null, now: number = Date.now()): Promise<{ bonusXp: number }> {
  const [unlocks, quizzesFinished] = await Promise.all([listRewardUnlocks(), countFinishedQuizSessions()]);
  const fresh = earnedRewards({ progress, attempts, quizzesFinished }).filter((r) => !unlocks.has(r.id));
  if (fresh.length) await unlockRewards(fresh.map((r) => r.id), now);
  for (const r of fresh) unlocks.set(r.id, now);
  return { bonusXp: REWARDS.filter((r) => unlocks.has(r.id)).reduce((a, r) => a + r.xp, 0) };
}
