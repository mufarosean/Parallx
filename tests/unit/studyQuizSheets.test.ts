// studyQuizSheets.test.ts — a problem in a quiz: which work it opens on, his rating, its time on the log, points, and what the chat is told
import { describe, expect, it } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

async function world() {
  const h = studyHarness(['__testables']);
  const T: Any = h.S.__testables;
  T.__setApi({ ...h.api, editors: { openEditor: async () => undefined, openEditors: [] }, places: undefined });
  h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'Exam 7', 'subject', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1)");
  h.sql.exec("INSERT INTO st_papers (id, subject_id, name, created_at) VALUES (1, 1, 'Mack', 1), (2, 1, 'Clark', 1)");
  await T.stAddProblems([{ title: 'Reserve', workbook: '{}', paperId: 1, points: 2 }, { title: 'Curve', workbook: '{}', paperId: 2, points: 1.5 }, { title: 'Tail', workbook: '{}', paperId: 1 }]);
  h.sql.exec("INSERT INTO st_questions (id, format, stem, answer, bank_id, paper_id, provider_id, origin, created_at) VALUES (100, 'short', 'Three assumptions', 'a', 5, 1, 'subject:1', 'bank', 1)");
  const ids = h.all("SELECT id FROM st_questions WHERE format = 'sheet' ORDER BY id").map((r: Any) => r.id) as number[];
  const quiz = async (questionIds: number[], more: Any = {}) => {
    const s = await T.stStartQuiz({ subjectId: 1, questionIds, name: 'Q', ...more }, { open: false });
    return { s, items: await T.stListSessionItems(s.id) as Any[] };
  };
  return { h, T, ids, quiz };
}

describe('the work a problem opens on', () => {
  it('inside a quiz only the quiz\'s own; unfinished work from before is set aside', () => {
    const T: Any = studyHarness(['__testables']).S.__testables;
    const own = { id: 1 }; const other = { id: 2 };
    expect(T.stWorkForQuiz(own, own)).toEqual({ attempt: own, aside: null });
    expect(T.stWorkForQuiz(own, other)).toEqual({ attempt: own, aside: other });
    expect(T.stWorkForQuiz(null, other)).toEqual({ attempt: null, aside: other });
    expect(T.stWorkForQuiz(null, null)).toEqual({ attempt: null, aside: null });
    // Opened by itself, it goes on with what is unfinished.
    expect(T.stWorkForQuiz(null, other, true)).toEqual({ attempt: other, aside: null });
  });

  it('two quizzes with one problem keep their own work', async () => {
    const { T, ids, quiz } = await world();
    const a = await quiz([ids[0]]); const b = await quiz([ids[0]]);
    const first = await T.stSaveSheetWork(ids[0], { work: 'first', worked: true, sessionId: a.s.id });
    await T.stSetSheetWorkAside(first);
    await T.stSaveSheetWork(ids[0], { work: 'second', worked: true, sessionId: b.s.id });
    expect((await T.stSheetWorkOfQuiz(ids[0], a.s.id)).work).toBe('first');
    expect((await T.stSheetWorkOfQuiz(ids[0], b.s.id)).work).toBe('second');
    expect(await T.stSheetWorkOfQuiz(ids[0], 0)).toBeNull();
  });
});

describe('his rating', () => {
  it('Easy is right, Medium answered but not right, Hard a miss; rated again, the same rows change', async () => {
    const { h, T, ids, quiz } = await world();
    const { s, items } = await quiz([ids[0], ids[1]]);
    const q = { id: ids[0] };
    await T.stRateSheetItem(s, items[0], q, 'medium');
    expect(h.one('SELECT status, chosen, format_used FROM st_session_items WHERE id = ?', items[0].id)).toEqual({ status: 'right', chosen: 'medium', format_used: 'sheet' });
    expect(T.stItemRight(items[0])).toBe(false);
    await T.stRateSheetItem(s, items[0], q, 'easy');
    expect(T.stItemRight(items[0])).toBe(true);
    await T.stRateSheetItem(s, items[0], q, 'hard');
    expect(items[0].status).toBe('wrong');
    expect(h.all('SELECT correct, rating FROM st_answers')).toEqual([{ correct: 0, rating: 1 }]);
    expect(await T.stQuizProgress(s.id)).toEqual({ answered: 1, total: 2, finished: false, seconds: 0 });
  });

  it('changes a rated attempt in place, and says nothing of one that is gone', async () => {
    const { h, T, ids } = await world();
    const id = await T.stSaveSheetWork(ids[0], { work: 'a', worked: true, rating: 'hard' });
    expect(await T.stKeepSheetAttempt(id, { work: 'b', rating: 'easy', seconds: 61 })).toBe(true);
    expect(h.all('SELECT work, rating, completed, seconds FROM st_sheet_work')).toEqual([{ work: 'b', rating: 'easy', completed: 1, seconds: 61 }]);
    expect(await T.stKeepSheetAttempt(999, { work: 'c' })).toBe(false);
  });

  it('of a quiz taken over is read from the work itself, and writes nothing until he changes something', async () => {
    const { h, T, ids, quiz } = await world();
    const { s, items } = await quiz([ids[0], ids[1]]);
    await T.stSaveSheetWork(ids[0], { work: 'a', worked: true, rating: 'medium', sessionId: s.id });
    await T.stFollowSheetRatings(s, items, new Map([[ids[0], { format: 'sheet' }], [ids[1], { format: 'sheet' }]]));
    expect(items.map((i: Any) => [i.status, i.chosen])).toEqual([['right', 'medium'], ['pending', '']]);
    expect(h.one('SELECT status FROM st_session_items WHERE id = ?', items[0].id).status).toBe('pending');
  });
});

describe('the time and the problems on the work log', () => {
  it('a problem\'s seconds are its paper\'s, and the quiz\'s own row leaves them out', async () => {
    const { h, T, ids, quiz } = await world();
    const { s, items } = await quiz([ids[0], 100]);
    await T.stAddSheetSeconds('2026-01-04', ids[0], s.id, 600);
    await T.stSaveSheetWork(ids[0], { work: 'a', worked: true, rating: 'easy', sessionId: s.id });
    const report = await T.stSheetWorkReport();
    expect(report.find((e: Any) => e.minutes)).toMatchObject({ day: '2026-01-04', subjectId: 1, unitRow: '1', minutes: 10 });
    expect(report.filter((e: Any) => e.items)).toEqual([expect.objectContaining({ unitRow: '1', items: 1, right: 1 })]);
    h.sql.prepare("UPDATE st_sessions SET seconds = 780 WHERE id = ?").run(s.id);
    h.sql.prepare("UPDATE st_session_items SET status = 'right', answered_at = 1 WHERE id = ?").run(items[1].id);
    await T.stQuestionsReconcile(s.id);
    expect(h.one("SELECT minutes, items, right_n, kind FROM st_work_log WHERE source = 'study:session'")).toEqual({ minutes: 3, items: 1, right_n: 1, kind: 'Questions' });
  });
});

describe('the clock, the points and the words', () => {
  it('counts up with no limit, down with one, and says Time when it is out', () => {
    const T: Any = studyHarness(['__testables']).S.__testables;
    expect(T.stQuizClockWords({ seconds: 760 }).words).toBe('12:40');
    expect(T.stQuizClockWords({ startedAt: 0, minutes: 90, now: 60000 })).toEqual({ words: '1:29:00', over: false });
    expect(T.stQuizClockWords({ startedAt: 0, minutes: 1, now: 60000 })).toEqual({ words: 'Time', over: true });
  });

  it('adds up an exam\'s points from what he lost', async () => {
    const { T, ids } = await world();
    const problems = await T.stListProblems({ ids });
    expect(T.stExamPoints(problems.filter((p: Any) => p.title === 'Tail'), new Map())).toBeNull();
    await T.stSetExamPoints(ids[0], 2, 1.25);
    await T.stSetExamPoints(ids[1], 1.5, 9);
    expect(T.stExamPoints(problems, await T.stExamMarks(ids))).toEqual({ got: 2.75, of: 3.5, marked: 2, total: 2 });
  });

  it('gives the chat his cells by their names, and says what it left out', () => {
    const T: Any = studyHarness(['__testables']).S.__testables;
    const book = JSON.stringify({ sheetOrder: ['a'], sheets: { a: { name: 'S', cellData: { 1: { 27: { v: 5, f: '=A1*5' } }, 0: { 0: { v: 1 }, 1: {} } } } } });
    expect(T.stSheetCellsText(book)).toBe('A1: 1\nAB2: 5 (=A1*5)');
    expect(T.stSheetCellsText(book, 1)).toBe('A1: 1\n[1 more filled cells]');
    expect(T.stSheetCellsText('')).toBe('');
    expect(T.stMissedName(T.stMissedName('Mack'))).toBe('Mack · missed');
  });

  it('opens a problem by itself as a quiz of one, the open one again until it is over', async () => {
    const { h, T, ids } = await world();
    const a = await T.stOpenProblem(ids[0]);
    expect((await T.stOpenProblem(ids[0])).id).toBe(a.id);
    h.sql.prepare('UPDATE st_sessions SET finished_at = 5 WHERE id = ?').run(a.id);
    expect((await T.stOpenProblem(ids[0])).id).not.toBe(a.id);
    expect(await T.stOpenProblem(100)).toBeNull();
  });
});
