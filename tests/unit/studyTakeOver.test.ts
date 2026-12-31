// studyTakeOver.test.ts — Study takes over the record of practice Worksheets kept, whole, and again for what is newer
// (Worksheets' own record over its real tables, Study's generated main.js over its own, both in SQLite).
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { studyHarness } from './fixtures/studyDoor';
import * as Read from '../../src/built-in/worksheet/worksheetData.js';
import * as Written from './fixtures/worksheetRecord';
import { campaignProgress } from '../../src/built-in/worksheet/campaign.js';
import { worksheetPracticeRecord } from '../../src/built-in/worksheet/practiceRecord.js';

const { addItemTag, removeItemTag, planCampaign, syncRewards } = Written;
const W = { ...Read, ...Written };
const DAY = 86400000;
const WS = join(__dirname, '../../src/built-in/worksheet/migrations');
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function worksheets() {
  const sql = new DatabaseSync(':memory:');
  for (const f of readdirSync(WS).filter((x) => x.endsWith('.sql')).sort()) sql.exec(readFileSync(join(WS, f), 'utf8'));
  const writes: string[] = [];
  const wrap = async (fn: () => object) => { try { return { error: null, ...fn() }; } catch (e) { return { error: { message: (e as Error).message } }; } };
  const door = {
    isOpen: async () => ({ isOpen: true }), migrate: async () => ({ error: null }),
    run: (q: string, p: Any[] = []) => { writes.push(q); return wrap(() => ({ lastInsertRowid: Number(sql.prepare(q).run(...p).lastInsertRowid) })); },
    get: (q: string, p: Any[] = []) => wrap(() => ({ row: sql.prepare(q).get(...p) ?? null })),
    all: (q: string, p: Any[] = []) => wrap(() => ({ rows: sql.prepare(q).all(...p) })),
  } as Any;
  W.attachWorksheetDatabase(door);
  W.attachRecordWriter(door);
  return { sql, writes };
}

/** A bank of 60 problems over three papers and an exam, a campaign, ten days of work, quizzes, and what he put on them. */
async function seed(sql: DatabaseSync) {
  const start = Date.now() - 12 * DAY;
  const papers = ['mack1994', 'clark', 'venter'];
  for (let i = 1; i <= 60; i++) {
    const exam = i > 55;
    await W.createItem({ title: `Problem ${i}`, questionMd: `Question ${i}`, sheetJson: JSON.stringify({ id: `s${i}`, sheetOrder: ['a'], sheets: { a: { id: 'a', cellData: { 0: { 0: { v: i } } } } } }), solutionCol: 9, paper: exam ? 'pe1' : papers[i % 3], source: exam ? 'exam' : 'rf', kind: i % 11 === 0 ? 'essay' : 'quant', sheetName: `P${String(i).padStart(2, '0')}`, tags: 'rf,quant', points: exam ? 2 : null, recipe: i === 3 ? 'Reserve' : '', recipePaper: 'clark' });
  }
  const c = planCampaign(50, 10, start);
  await W.startCampaign(c);
  const work = sql.prepare('INSERT INTO ws_attempts (item_id, started_at, updated_at, cells_json, self_grade, completed, seconds, session_id, imported, worked_at, set_aside_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const time = sql.prepare('INSERT INTO ws_study_time (day, item_id, session_id, seconds) VALUES (?, ?, ?, ?)');
  const day = (at: number) => new Date(at).toISOString().slice(0, 10);
  for (let i = 1; i <= 36; i++) {
    const at = start + Math.floor((i - 1) / 6) * DAY + i * 1000;
    const done = i % 7 !== 0;
    work.run(i, at - 500, at, `{"work":${i}}`, done ? ['easy', 'medium', 'hard'][i % 3] : '', done ? 1 : 0, 60 * i, i <= 6 ? 'q1' : '', 0, at - 100, i === 14 ? at : 0);
    time.run(day(at), i, i <= 6 ? 'q1' : '', 60 * i);
  }
  work.run(3, start + 9 * DAY, start + 9 * DAY, '{"work":"again"}', 'easy', 1, 30, '', 0, start + 9 * DAY - 5, 0); // rated again
  work.run(40, start + DAY, start + DAY, '', 'medium', 1, 0, '', 1, 0, 0); // a rating that came with the workbook
  work.run(41, start - 30 * DAY, start - 30 * DAY, '{}', 'easy', 1, 10, '', 0, 0, 0); // before the campaign
  time.run(day(start), 0, 'q1', 45);
  time.run(day(start), 1, 'deleted-1', 20);
  time.run(day(start), 1, 'deleted-2', 25);
  await W.saveQuizSession({ id: 'q1', name: 'First quiz', itemIds: [1, 2, 3, 4, 5, 6], position: 5, skipped: [2], marked: [4], startedAt: start, finishedAt: start + 5000, paper: '' });
  await W.saveQuizSession({ id: 'q2', name: 'Mack quiz', itemIds: [3, 6, 9], position: 1, skipped: [], marked: [], startedAt: start + DAY, finishedAt: null, paper: 'mack1994' });
  sql.prepare("INSERT INTO ws_quiz_clock (session_id, minutes) VALUES ('q2', 90)").run();
  sql.prepare("INSERT INTO ws_quiz_work (work_key, session_id) VALUES ('task:7', 'q2')").run();
  await W.setItemStarred(5, true);
  await addItemTag(5, 'Final Roster');
  await W.setProblemNote(6, 'Watch the tail');
  await W.recordXpCashout(120, 600);
  sql.prepare("INSERT INTO ws_progress (day, attempted, score, source) VALUES ('2026-11-01', 0.4, 0.6, 'workbook')").run();
  sql.prepare('INSERT INTO ws_exam_grade (item_id, points, lost, cause, graded_at) VALUES (56, 2, 0.5, ?, 1)').run('formula');
}

/** The figures as Worksheets gives them. */
async function oldFigures(sql: DatabaseSync) {
  const [items, attempts, campaign] = [await W.listItems(), await W.listAttemptHistory(), await W.getCampaign()];
  const { bonusXp } = await syncRewards(attempts, campaignProgress(campaign!, items, attempts));
  const p = campaignProgress(campaign!, items, attempts, Date.now(), bonusXp);
  const cash = await W.getXpCashouts(campaign!.startedAt);
  const grades = (g: string) => items.filter((i) => i.attemptState === g).length;
  return {
    problems: items.length, easy: grades('easy'), medium: grades('medium'), hard: grades('hard'), open: items.filter((i) => i.attemptState === 'open').length,
    minutes: Object.fromEntries([...(await W.getStudySecondsByDay())].sort()), xp: p.xp, level: p.level, done: p.done, left: p.xp - cash.xp,
    cashed: sql.prepare('SELECT COUNT(*) AS n, SUM(cents) AS cents FROM ws_xp_cashout').get(),
  };
}

/** The same, as Study gives them from what it took. */
async function newFigures(h: Any) {
  const T = h.S.__testables;
  const problems = await T.stListProblems();
  const xp = await T.stSheetXp();
  const grades = (g: string) => problems.filter((p: Any) => p.rating === g).length;
  return {
    problems: problems.length, easy: grades('easy'), medium: grades('medium'), hard: grades('hard'), open: problems.filter((p: Any) => !p.rating && p.open).length,
    minutes: Object.fromEntries([...(await T.stSheetSecondsByDay())].sort()), xp: xp.xp, level: xp.level, done: xp.problems, left: xp.left,
    cashed: h.one('SELECT COUNT(*) AS n, SUM(cents) AS cents FROM st_cashouts'),
  };
}

let ws: ReturnType<typeof worksheets>;
let h: Any;
let T: Any;
const take = () => T.stTakeOver(worksheetPracticeRecord());
const taken = (id: number) => h.one('SELECT question_id AS id FROM st_sheets WHERE src_id = ?', id).id;

beforeEach(async () => {
  ws = worksheets();
  await seed(ws.sql);
  h = studyHarness(['__testables']);
  T = h.S.__testables;
  h.sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (1, 'Exam 7', 1)").run();
  for (const [id, name] of [[1, 'Mack (1994)'], [2, 'Clark']] as const) h.sql.prepare('INSERT INTO st_papers (id, subject_id, name, ord, created_at) VALUES (?, 1, ?, ?, 1)').run(id, name, id);
});

describe('the record taken over', () => {
  it('comes to the same sums: problems, ratings, time by day, XP and level, cash-outs', async () => {
    const before = await oldFigures(ws.sql);
    expect(before.xp).toBeGreaterThan(600); // a level above the first, full days and rewards in it
    expect(await take()).toBe(true);
    expect(await newFigures(h)).toEqual(before);
    expect(h.one('SELECT fixed_xp FROM st_takeover').fixed_xp).toBeGreaterThan(0);
  });

  it('keeps what he put on problems, their work, and the quizzes', async () => {
    await take();
    const [five] = await T.stListProblems({ ids: [taken(5)] });
    expect(five).toMatchObject({ title: 'Problem 5', starred: true, hisTags: ['final-roster'], question: 'Question 5' });
    expect((await T.stListProblems({ ids: [taken(6)] }))[0]).toMatchObject({ note: 'Watch the tail' });
    expect((await T.stListProblems({ ids: [taken(40)] }))[0]).toMatchObject({ rating: 'medium', ratingImported: true });
    expect(JSON.parse((await T.stLatestSheetWork(taken(3))).work)).toEqual({ work: 'again' });
    expect((await T.stProblemSheet(taken(3))).solutionCol).toBe(9);
    expect(await T.stOpenSheetWork(taken(14))).toBeNull(); // put aside by a quiz
    expect(await T.stOpenSheetWork(taken(7))).toMatchObject({ completed: false });
    const [q2, q1] = await T.stListSessions({ taken: true });
    expect(q1.finishedAt).toBeGreaterThan(0);
    expect(q2).toMatchObject({ name: 'Mack quiz', finishedAt: 0, position: 1 });
    expect(h.one('SELECT minutes_limit, work_key, paper_id FROM st_sessions WHERE id = ?', q2.id)).toMatchObject({ minutes_limit: 90, work_key: 'task:7', paper_id: 1 });
    expect(h.all('SELECT question_id, status FROM st_session_items WHERE session_id = ? ORDER BY ord', q1.id).map((r: Any) => [r.question_id, r.status])).toEqual([1, 2, 3, 4, 5, 6].map((i) => [taken(i), i === 2 ? 'skipped' : 'pending']));
    expect(h.one('SELECT lost, cause FROM st_exam_marks WHERE question_id = ?', taken(56))).toMatchObject({ lost: 0.5, cause: 'formula' });
  });

  it('puts problems on their papers by name, or as he tied them, and on a paper added later', async () => {
    await take();
    const papers = () => Object.fromEntries(h.all('SELECT s.grp, MIN(q.paper_id) AS a, MAX(q.paper_id) AS b FROM st_sheets s JOIN st_questions q ON q.id = s.question_id GROUP BY s.grp').map((r: Any) => [r.grp, r.a === r.b ? r.a : 'split']));
    expect(papers()).toEqual({ mack1994: 1, clark: 2, venter: 0, pe1: 0 });
    h.sql.prepare("INSERT INTO st_papers (id, subject_id, name, ord, created_at) VALUES (3, 1, 'Factor Tests', 3, 1)").run();
    await T.stRecTieSet({ id: 3, subjectId: 1 }, 'worksheets.problems', 'venter');
    expect(await take()).toBe(true);
    expect(papers()).toMatchObject({ venter: 3 });
    expect(await take()).toBe(false);
  });

  it('writes nothing in the tables it reads, and changes none of the figures shown today', async () => {
    ws.writes.length = 0;
    const log = h.all('SELECT * FROM st_work_log');
    await take();
    expect(ws.writes).toEqual([]);
    expect(h.all('SELECT * FROM st_work_log')).toEqual(log);
    expect(h.all('SELECT * FROM st_answers')).toEqual([]);
    expect(await T.stListQuestions()).toEqual([]);
    expect(await T.stListMarkedQuestions()).toEqual([]);
    expect(await T.stListSessions()).toEqual([]);
    expect(await T.stListQuestions({ formats: ['sheet'] })).toHaveLength(60);
  });
});

describe('taken again', () => {
  it('does nothing when nothing changed', async () => {
    await take();
    const rows = () => ['st_questions', 'st_sheets', 'st_sheet_work', 'st_sheet_time', 'st_sessions', 'st_session_items', 'st_rewards', 'st_cashouts', 'st_question_tags'].map((t) => h.one(`SELECT COUNT(*) AS n FROM ${t}`).n);
    const before = rows();
    expect(await take()).toBe(false);
    h.sql.exec("UPDATE st_takeover SET version = ''"); // even read whole again
    await take();
    expect(rows()).toEqual(before);
  });

  it('goes on where it stopped', async () => {
    const record = worksheetPracticeRecord();
    let pages = 0;
    const cut = { ...record, problems: async (...a: [number, number, number?]) => { if (++pages > 2) throw new Error('the app closed'); return record.problems(...a); } };
    await expect(T.stTakeOver(cut)).rejects.toThrow('the app closed');
    expect(h.one('SELECT COUNT(*) AS n FROM st_sheets').n).toBe(40);
    const before = await oldFigures(ws.sql);
    await take();
    expect(await newFigures(h)).toEqual(before);
  });

  it('adds what he did since, and follows what he took away', async () => {
    await take();
    await W.saveAttemptCells(50, '{"new":1}', 40);
    await W.markAttemptWorked(50);
    await W.completeAttempt(50, 'easy', '{"new":2}', { sessionId: 'q2' });
    await W.addStudySeconds('2026-12-31', 50, 'q2', 300);
    await W.discardOpenAttempt(7);
    await W.setItemStarred(5, false);
    await W.setItemStarred(8, true);
    await removeItemTag(5, 'final-roster');
    await W.setProblemNote(6, '');
    await W.deleteItem(60);
    await new Promise((r) => setTimeout(r, 2));
    await W.finishQuizSession('q2');
    await W.replaceItemSheet(9, { title: 'Problem 9, corrected', questionMd: 'New', sheetJson: '{"v":2}', solutionCol: 4, workRow: -1, solutionRow: -1 });
    const nine = taken(9);
    const before = await oldFigures(ws.sql);
    await take();
    expect(await newFigures(h)).toEqual(before);
    expect((await T.stListProblems({ ids: [taken(5)] }))[0]).toMatchObject({ starred: false, hisTags: [] });
    expect((await T.stListProblems({ ids: [taken(8)] }))[0].starred).toBe(true);
    expect((await T.stListProblems({ ids: [taken(6)] }))[0].note).toBe('');
    expect(taken(9)).toBe(nine);
    expect(await T.stProblemSheet(nine)).toMatchObject({ workbook: '{"v":2}', solutionCol: 4 });
    expect(h.one("SELECT finished_at FROM st_sessions WHERE src_key = 'q2'").finished_at).toBeGreaterThan(0);
    expect((await T.stLatestSheetWork(taken(50))).sessionId).toBe(h.one("SELECT id FROM st_sessions WHERE src_key = 'q2'").id);
  });

  it('earns no less in the one XP than it did there, and takes over what XP was worth, once', async () => {
    const before = await oldFigures(ws.sql);
    const config: Any = {};
    const workspace = { ...h.api.workspace, getConfiguration: () => ({ get: (k: string, f: unknown) => config[k] ?? f, update: async (k: string, v: unknown) => { config[k] = v; } }) };
    T.__setApi({ ...h.api, workspace });
    const record = worksheetPracticeRecord();
    const worth = (cashRate: number, version: string) => ({ ...record, version: async () => version, marks: async () => ({ ...(await record.marks()), cashRate }) });
    await T.stTakeOver(worth(4, 'a'));
    expect((await T.stRecXp()).xp).toBeGreaterThanOrEqual(before.xp);
    expect(config.xpCashRate).toBe(4);
    // Turned off here since: it stays off.
    config.xpCashRate = 0;
    await T.stTakeOver(worth(4, 'b'));
    expect(config.xpCashRate).toBe(0);
  });

  it('leaves alone what he changed in Study since', async () => {
    await take();
    const seven = taken(7);
    await new Promise((r) => setTimeout(r, 2));
    await T.stSaveSheetWork(seven, { work: '{"study":1}', worked: true, rating: 'hard' });
    await T.stSetMarked(taken(5), false);
    await T.stSetTag(taken(5), 'My Own', true);
    await T.stSetQuestionNote(taken(6), 'Changed here');
    await W.saveAttemptCells(7, '{"old":1}');
    await W.setItemStarred(9, true);
    await take();
    expect((await T.stListProblems({ ids: [seven] }))[0]).toMatchObject({ rating: 'hard' });
    expect(JSON.parse((await T.stLatestSheetWork(seven)).work)).toEqual({ study: 1 });
    expect((await T.stListProblems({ ids: [taken(5)] }))[0]).toMatchObject({ starred: false, hisTags: expect.arrayContaining(['my-own', 'final-roster']) });
    expect((await T.stListProblems({ ids: [taken(6)] }))[0].note).toBe('Changed here');
  });
});

it('XP shown while the record is being taken over keeps no reward the finished record would not give', async () => {
  // All of it from before the work that earns.
  ws.sql.exec('UPDATE ws_attempts SET started_at = started_at - 9000000000, updated_at = updated_at - 9000000000, worked_at = CASE WHEN worked_at > 0 THEN worked_at - 9000000000 ELSE 0 END, set_aside_at = 0');
  const rec = worksheetPracticeRecord();
  await T.stTakeOver({ ...rec, marks: async () => { await T.stRecXp(); return rec.marks(); } });
  await T.stRecXp();
  expect(h.all('SELECT id FROM st_rewards')).toEqual([]);
});
