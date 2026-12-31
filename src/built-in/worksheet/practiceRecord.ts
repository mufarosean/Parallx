// practiceRecord.ts — Worksheets' record of practice, offered to the tool that keeps one from now on.
//
// The core's practice-record seam (services/practiceRecords.ts) over the
// ws_ tables, read only: problems with their sheets, every attempt, quizzes,
// time, stars, tags, notes, rewards and cash-outs, and what the work earned.
// XP is worked out by the campaign's own rules (campaign.ts, rewards.ts):
// each problem and its Easy bonus from the attempts themselves, and the full
// days as one fixed sum, because a full day is the campaign's word.
import type { IPracticeRecord, IRecordAttempt, IRecordMarks, IRecordProblem, IRecordQuiz } from '../../services/practiceRecords.js';
import { XP_FULL_DAY, campaignProgress, isCampaignProblem } from './campaign.js';
import { SOURCE_LABELS, normalizeRating, paperLabel } from './problemImport.js';
import { REWARDS, earnedRewards } from './rewards.js';
import { allRows, countFinishedQuizSessions, getCampaign, getRow, listAttemptHistory, listItems, listRewardUnlocks } from './worksheetData.js';
import type { IWorkEntry, IWorkProvider } from '../../services/workProviders.js';
import { dayKey } from './recordFacts.js';
import { getXpCashRate } from './state.js';
import { tagList } from './workbookFile.js';

type Row = Record<string, unknown>;
const num = (v: unknown): number => Number(v ?? 0) || 0;
const text = (v: unknown): string => String(v ?? '');
const place = (v: unknown): number => (v == null ? -1 : Number(v));
const ids = (raw: unknown): number[] => { try { const v = JSON.parse(text(raw) || '[]'); return Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : []; } catch { return []; } };

function problemOf(r: Row): IRecordProblem {
  return {
    id: num(r.id), title: text(r.title), question: text(r.question_md), notes: text(r.solution_notes_md),
    workbook: text(r.sheet_json), givens: text(r.givens_json), solution: text(r.solution_json),
    solutionColumn: place(r.solution_col), solutionRow: place(r.solution_row), workRow: place(r.work_row),
    group: text(r.paper), groupLabel: paperLabel(text(r.paper)), source: text(r.source), sourceLabel: SOURCE_LABELS[text(r.source)] ?? text(r.source),
    kind: text(r.kind), quadrant: num(r.quadrant), sheetName: text(r.sheet_name), points: r.points == null ? null : Number(r.points),
    recipe: text(r.recipe), recipeGroup: text(r.recipe_paper), uri: text(r.source_uri), uriLabel: text(r.source_label), page: num(r.source_page),
    tags: tagList(text(r.tags)), createdAt: num(r.created_at), changedAt: num(r.sheet_at),
  };
}

/** The last time anything happened to an attempt: saved, rated, worked or put aside. */
const TOUCHED = 'MAX(updated_at, worked_at, set_aside_at)';

function attemptOf(r: Row): IRecordAttempt {
  return {
    id: num(r.id), problemId: num(r.item_id), startedAt: num(r.started_at), updatedAt: num(r.touched), work: text(r.cells_json),
    rating: normalizeRating(text(r.self_grade)), completed: !!r.completed, seconds: num(r.seconds), quizId: text(r.session_id),
    imported: !!r.imported, workedAt: num(r.worked_at), setAsideAt: num(r.set_aside_at), review: text(r.ai_review_md),
  };
}

function quizOf(r: Row): IRecordQuiz {
  return {
    id: text(r.id), name: text(r.name), problemIds: ids(r.item_ids), position: num(r.position), skipped: ids(r.skipped), marked: ids(r.marked),
    startedAt: num(r.started_at), touchedAt: num(r.touched_at ?? r.started_at), finishedAt: num(r.finished_at), group: text(r.paper), minutes: num(r.minutes), workKey: text(r.work_key),
  };
}

/** What the work earned, as the dashboard works it out, with the full days as one sum. */
async function earned(): Promise<Pick<IRecordMarks, 'rewards' | 'earningIds' | 'earnsFrom' | 'fixedXp'>> {
  const [items, attempts, campaign, unlocks, quizzesFinished] = await Promise.all([listItems(), listAttemptHistory(), getCampaign(), listRewardUnlocks(), countFinishedQuizSessions()]);
  const progress = campaign ? campaignProgress(campaign, items, attempts) : null;
  // A reward earned since the dashboard was last open is earned all the same: it is dated by the last work.
  const last = attempts.reduce((a, x) => Math.max(a, x.at, x.workedAt), 0);
  for (const r of earnedRewards({ progress, attempts, quizzesFinished })) if (!unlocks.has(r.id)) unlocks.set(r.id, last);
  return {
    rewards: REWARDS.filter((r) => unlocks.has(r.id)).map((r) => ({ id: r.id, title: r.title, xp: r.xp, at: unlocks.get(r.id) ?? 0 })),
    earningIds: items.filter(isCampaignProblem).map((i) => i.id),
    earnsFrom: campaign?.startedAt ?? 0,
    fixedXp: (progress?.fullDays ?? 0) * XP_FULL_DAY,
  };
}

async function marks(): Promise<IRecordMarks> {
  const [items, attempts, stars, tags, notes, time, grades, history, cashOuts, xp] = await Promise.all([
    allRows('SELECT id, recipe, recipe_paper, points FROM ws_items ORDER BY id'),
    allRows('SELECT id FROM ws_attempts ORDER BY id'),
    allRows('SELECT item_id, starred_at FROM ws_star'),
    allRows('SELECT item_id, tag, added_at FROM ws_item_tag'),
    allRows('SELECT item_id, note, updated_at FROM ws_problem_note'),
    allRows('SELECT day, item_id, session_id, seconds FROM ws_study_time WHERE seconds > 0'),
    allRows('SELECT item_id, points, lost, cause, graded_at FROM ws_exam_grade'),
    allRows('SELECT day, attempted, score, source FROM ws_progress'),
    allRows('SELECT id, at, xp, cents FROM ws_xp_cashout'),
    earned(),
  ]);
  return {
    problems: items.map((r) => ({ id: num(r.id), recipe: text(r.recipe), recipeGroup: text(r.recipe_paper), points: r.points == null ? null : Number(r.points) })),
    attemptIds: attempts.map((r) => num(r.id)),
    stars: stars.map((r) => ({ problemId: num(r.item_id), at: num(r.starred_at) })),
    tags: tags.map((r) => ({ problemId: num(r.item_id), tag: text(r.tag), at: num(r.added_at) })),
    notes: notes.map((r) => ({ problemId: num(r.item_id), text: text(r.note), at: num(r.updated_at) })),
    time: time.map((r) => ({ day: text(r.day), problemId: num(r.item_id), quizId: text(r.session_id), seconds: num(r.seconds) })),
    grades: grades.map((r) => ({ problemId: num(r.item_id), points: num(r.points), lost: num(r.lost), cause: text(r.cause), at: num(r.graded_at) })),
    history: history.map((r) => ({ day: text(r.day), attempted: num(r.attempted), score: num(r.score), source: text(r.source) })),
    cashOuts: cashOuts.map((r) => ({ id: num(r.id), at: num(r.at), xp: num(r.xp), cents: num(r.cents) })),
    ...xp, cashRate: getXpCashRate(),
  };
}

/** Counts and latest moments of every table read here: anything he does moves one of them. */
const VERSION = `SELECT
  (SELECT COUNT(*) || ':' || COALESCE(MAX(id), 0) || ':' || COALESCE(MAX(sheet_at), 0) || ':' || COALESCE(SUM(LENGTH(recipe)), 0) || ':' || COALESCE(SUM(points), 0) FROM ws_items) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(MAX(${TOUCHED}), 0) FROM ws_attempts) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(MAX(COALESCE(touched_at, started_at)), 0) FROM ws_quiz_session) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(SUM(seconds), 0) FROM ws_study_time) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(MAX(starred_at), 0) FROM ws_star) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(MAX(added_at), 0) FROM ws_item_tag) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(MAX(updated_at), 0) FROM ws_problem_note) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(MAX(graded_at), 0) FROM ws_exam_grade) || '|' ||
  (SELECT COUNT(*) || ':' || COALESCE(SUM(attempted + score), 0) FROM ws_progress) || '|' ||
  (SELECT COUNT(*) FROM ws_reward) || '|' || (SELECT COUNT(*) FROM ws_xp_cashout) || '|' ||
  COALESCE((SELECT started_at || ':' || days || ':' || rest_days FROM ws_campaign), '') AS v`;

export function worksheetPracticeRecord(): IPracticeRecord {
  return {
    id: 'worksheets.practice',
    toolId: 'parallx.worksheet',
    groupsOf: 'worksheets.problems',
    version: async () => `${text((await getRow(VERSION))?.v)}|${getXpCashRate()}`,
    problems: async (after, limit, changedSince) => (await allRows(
      changedSince === undefined ? 'SELECT * FROM ws_items WHERE id > ? ORDER BY id LIMIT ?' : 'SELECT * FROM ws_items WHERE id > ? AND sheet_at > ? ORDER BY id LIMIT ?',
      changedSince === undefined ? [after, limit] : [after, changedSince, limit],
    )).map(problemOf),
    attempts: async (since, after, limit) => (await allRows(
      `SELECT *, ${TOUCHED} AS touched FROM ws_attempts WHERE ${TOUCHED} > ? OR (${TOUCHED} = ? AND id > ?) ORDER BY touched, id LIMIT ?`, [since, since, after, limit],
    )).map(attemptOf),
    quizzes: async () => (await allRows(`SELECT q.*, (SELECT minutes FROM ws_quiz_clock c WHERE c.session_id = q.id) AS minutes,
      (SELECT work_key FROM ws_quiz_work w WHERE w.session_id = q.id ORDER BY w.rowid DESC LIMIT 1) AS work_key FROM ws_quiz_session q ORDER BY q.started_at`)).map(quizOf),
    marks,
    // Nothing writes to it any more: it is as it was left.
    onDidChange: () => ({ dispose: () => {} }),
  };
}

// ── The time and the ratings of it, by day ──────────────────────────────────

/** One entry per day and paper: the minutes kept, and the problems rated that day, each once. PURE. */
export function practiceWorkEntries(time: readonly { day: string; paper: string; seconds: number }[], rated: readonly { itemId: number; paper: string; at: number }[], dayOf: (ms: number) => string = dayKey): IWorkEntry[] {
  const by = new Map<string, { day: string; paper: string; seconds: number; items: Set<number> }>();
  const at = (day: string, paper: string) => {
    const key = `${day}\u0000${paper}`;
    const e = by.get(key) ?? { day, paper, seconds: 0, items: new Set<number>() };
    by.set(key, e);
    return e;
  };
  for (const t of time) at(t.day, t.paper).seconds += Math.max(0, t.seconds);
  for (const r of rated) if (r.at > 0) at(dayOf(r.at), r.paper).items.add(r.itemId);
  return [...by.values()]
    .filter((e) => e.seconds > 0 || e.items.size > 0)
    .sort((a, b) => a.day.localeCompare(b.day) || a.paper.localeCompare(b.paper))
    .map((e) => ({ day: e.day, groups: e.paper ? [{ group: e.paper, label: paperLabel(e.paper) }] : [], minutes: e.seconds / 60, items: e.items.size }));
}

/** The work of the kept record, for the tool that keeps a log of work: the days it has not logged yet are not lost. */
export function practiceWorkProvider(): IWorkProvider {
  return {
    id: 'worksheets.problems', displayName: 'Worksheets', kind: 'Problems', toolId: 'parallx.worksheet',
    onDidChange: () => ({ dispose: () => {} }),
    async work() {
      const [time, rated] = await Promise.all([
        allRows("SELECT t.day AS day, COALESCE(i.paper, '') AS paper, SUM(t.seconds) AS seconds FROM ws_study_time t LEFT JOIN ws_items i ON i.id = t.item_id GROUP BY t.day, COALESCE(i.paper, '')"),
        allRows("SELECT a.item_id AS item_id, a.updated_at AS at, COALESCE(i.paper, '') AS paper FROM ws_attempts a JOIN ws_items i ON i.id = a.item_id WHERE a.completed = 1 AND a.imported = 0 AND a.self_grade != ''"),
      ]);
      return practiceWorkEntries(
        time.map((r) => ({ day: text(r.day), paper: text(r.paper), seconds: num(r.seconds) })),
        rated.map((r) => ({ itemId: num(r.item_id), paper: text(r.paper), at: num(r.at) })),
      );
    },
  };
}
