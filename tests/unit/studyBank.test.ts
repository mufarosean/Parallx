// studyBank.test.ts — every question of a subject as one list, and a quiz made of chosen ones
import { describe, expect, it } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const DAY = 86400000;
const row = (id: number, more: Any = {}) => ({ id, title: `Q${id}`, kind: 'problem', paperId: 1, state: 'rest', at: 0, started: false, starred: false, tags: [], source: 'rf', exam: '', recipe: '', ...more });

async function world() {
  const h = studyHarness(['__testables']);
  const T: Any = h.S.__testables;
  T.__setApi({ ...h.api, editors: { openEditor: async () => undefined, openEditors: [] }, places: undefined });
  h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'Exam 7', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1), (2, 'Other', 0, 2)");
  h.sql.exec("INSERT INTO st_papers (id, subject_id, name, created_at) VALUES (1, 1, 'Mack', 1), (2, 1, 'Clark', 1), (9, 2, 'Elsewhere', 1)");
  await T.stAddProblems([
    { title: 'Reserve', workbook: '{}', paperId: 1, source: 'rf', tags: ['triangles'] }, { title: 'Growth curve', workbook: '{}', paperId: 2, source: 'rf' },
    { title: 'No paper', workbook: '{}', paperId: 0, source: 'rf' }, { title: 'Theirs', workbook: '{}', paperId: 9, source: 'rf' }, { title: 'Exam one', workbook: '{}', paperId: 0, source: 'exam', group: 'pe1', groupLabel: 'Practice Exam 1' },
  ]);
  h.sql.exec("INSERT INTO st_questions (id, format, stem, answer, bank_id, paper_id, attempts, last_result, last_answered_at, origin, created_at) VALUES (100, 'short', 'Three assumptions', 'a', 5, 1, 2, 'Wrong', 5, 'bank', 1), (101, 'short', 'No answer yet', '', 5, 1, 0, '', 0, 'bank', 1)");
  return { h, T };
}

describe('the bank', () => {
  it('holds problems and conceptual questions of the subject, and those of no paper, never another subject\'s', async () => {
    const { h, T } = await world();
    const rows = await T.stBankRows(1);
    expect(rows.map((r: Any) => r.title).sort()).toEqual(['Exam one', 'Growth curve', 'No paper', 'Reserve', 'Three assumptions']);
    expect(rows.find((r: Any) => r.title === 'Three assumptions')).toMatchObject({ kind: 'question', state: 'poor', at: 5, paperId: 1 });
    expect(rows.find((r: Any) => r.title === 'Reserve')).toMatchObject({ kind: 'problem', state: 'rest', tags: ['triangles'] });
    const id = rows.find((r: Any) => r.title === 'Reserve').id;
    await T.stSaveSheetWork(id, { work: '{}', worked: true, rating: 'hard' });
    expect((await T.stBankRows(1)).find((r: Any) => r.id === id)).toMatchObject({ state: 'poor' });
    h.sql.close();
  });

  it('has a problem of the same paper in another subject, with its history, and puts one of no paper on the paper its workbook names', async () => {
    const { h, T } = await world();
    h.sql.exec("INSERT INTO st_papers (id, subject_id, name, created_at) VALUES (10, 2, 'Mack', 1)");
    await T.stAddProblems([{ title: 'By label', workbook: '{}', paperId: 0, source: 'rf', group: 'elsewhere', groupLabel: 'Elsewhere' }]);
    const reserve = (await T.stBankRows(1)).find((r: Any) => r.title === 'Reserve').id;
    await T.stSaveSheetWork(reserve, { work: '{}', worked: true, rating: 'easy' });
    const theirs = await T.stBankRows(2);
    expect(theirs.find((r: Any) => r.title === 'Reserve')).toMatchObject({ paperId: 10, state: 'good' });
    expect(theirs.find((r: Any) => r.title === 'By label')).toMatchObject({ paperId: 9 });
    expect(theirs.some((r: Any) => r.title === 'Growth curve')).toBe(false);
  });

  it('narrows by paper, kind, result, tag, star and words; a practice exam stays unseen until it is asked for', () => {
    const { S } = studyHarness(['__testables']);
    const T: Any = S.__testables;
    const now = 100 * DAY;
    const rows = [row(1, { state: 'poor', at: now - 3 * DAY }), row(2, { state: 'middling', at: now - 6 * DAY, paperId: 2, starred: true }), row(3, { state: 'middling', at: now - 7 * DAY, tags: ['tail'] }),
      row(4, { kind: 'question', title: 'Lognormal interval', state: 'good', at: 1 }), row(5, { exam: 'Practice Exam 1' })];
    const ids = (f: Any) => T.stBankFilter(rows, f, now).map((r: Any) => r.id);
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ exam: 'Practice Exam 1' })).toEqual([5]);
    expect(ids({ result: 'due' })).toEqual([1, 3]);
    expect(ids({ paperId: 2 })).toEqual([2]);
    expect(ids({ starred: true })).toEqual([2]);
    expect(ids({ tag: 'tail' })).toEqual([3]);
    expect(ids({ kind: 'question', search: 'interval log' })).toEqual([4]);
  });

  it('picks: mixed goes round the papers and kinds, untried first, steady for a seed; weakest first; what another quiz holds last', () => {
    const { S } = studyHarness(['__testables']);
    const T: Any = S.__testables;
    const rows = [1, 2, 3, 4].map((i) => row(i)).concat([row(5, { paperId: 2 }), row(6, { paperId: 2, kind: 'question' }), row(7, { state: 'poor', at: 2 })]);
    const a = T.stBankPick(rows, { count: 3, seed: 's' });
    expect(a).toEqual(T.stBankPick(rows, { count: 3, seed: 's' }));
    expect(new Set(a.map((id: number) => (id === 6 ? 'q2' : id === 5 ? 'p2' : 'p1'))).size).toBe(3);
    expect(a).not.toContain(7);
    expect(T.stBankPick(rows, { count: 1, order: 'weak' })).toEqual([7]);
    expect(T.stBankPick(rows, { count: 2, order: 'listed' })).toEqual([1, 2]);
    expect(T.stBankPick([row(1, { state: 'good', at: 9 }), row(2, { state: 'good', at: 3 }), row(3), row(4)], { count: 3, order: 'next' })).toEqual([3, 4, 2]);
    expect(T.stBankPick(rows, { count: 7, held: new Set([5]) }).at(-1)).toBe(5);
  });
});

describe('what he does to questions', () => {
  it('moves them to a paper and says where each was; tags go on and off all of them; hidden ones leave the list and come back', async () => {
    const { h, T } = await world();
    const rows = await T.stBankRows(1);
    const [a, b] = ['Reserve', 'No paper'].map((t) => rows.find((r: Any) => r.title === t).id);
    const was = await T.stBankSetPaper([a, b], 2);
    expect(was).toEqual({ [a]: 1, [b]: 0 });
    expect((await T.stBankRows(1)).filter((r: Any) => r.paperId === 2).map((r: Any) => r.title).sort()).toEqual(['Growth curve', 'No paper', 'Reserve']);
    await T.stBankSetTags([a, b], ['Tail Factor'], ['triangles']);
    expect((await T.stBankRows(1)).filter((r: Any) => r.id === a || r.id === b).map((r: Any) => r.tags)).toEqual([['tail-factor'], ['tail-factor']]);
    await T.stBankHide([a]);
    expect((await T.stBankRows(1)).some((r: Any) => r.id === a)).toBe(false);
    await T.stBankHide([a], false);
    expect((await T.stBankRows(1)).some((r: Any) => r.id === a)).toBe(true);
    h.sql.close();
  });

  it('a question from an imported file is in the list, on the paper the file names, with how its last answer went; another tool\'s bank is not', async () => {
    const { h, T } = await world();
    h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (6, 'essays', 'file', 1), (7, 'Cards', 'provider', 1)");
    h.sql.exec(`INSERT INTO st_questions (id, format, stem, answer, bank_id, provider_ref, origin, created_at) VALUES (200, 'essay', 'From a file', 'a', 6, '{"paper":"CLARK"}', 'imported', 1), (201, 'short', 'A card', 'a', 7, '', 'provider', 1)`);
    h.sql.exec("INSERT INTO st_answers (question_id, concept_id, session_id, format_used, correct, rating, at) VALUES (200, 0, 0, 'type', 1, 0, 50), (200, 0, 0, 'type', 0, 0, 90)");
    // Before it is put there, its own row says which paper.
    expect((await T.stBankRows(1)).find((r: Any) => r.id === 200).paperId).toBe(2);
    expect(await T.stPlaceBankQuestions(6, 1)).toBe(1);
    const rows = await T.stBankRows(1);
    expect(rows.find((r: Any) => r.id === 200)).toMatchObject({ paperId: 2, state: 'poor', at: 90, started: true });
    expect(rows.some((r: Any) => r.id === 201)).toBe(false);
    expect((await T.stBankRows(2)).some((r: Any) => r.id === 200)).toBe(false);
  });
});

describe('a workbook read in', () => {
  const sheet = (name: string, more: Any = {}) => ({ name, title: `T ${name}`, question: 'q', group: 'mack1994', groupLabel: 'Mack', source: 'rf', sourceLabel: 'Rising Fellow', kind: 'quant', quadrant: 1, rating: '', recipe: '', recipeGroup: '', points: null, tags: [], workbook: `{"n":"${name}"}`, solution: { column: 5, row: -1 }, solutionWorkbook: '', ...more });
  async function read(T: Any, h: Any, sheets: Any[], path = '/ws/Book.xlsx') {
    T.__setApi({ ...h.api, sheets: { available: true, readFile: async () => ({ sheets, history: [{ day: '2026-11-02', attempted: 0.1, score: 0.5 }] }) } });
    return T.stImportWorkbook(path, { subjectId: 1 });
  }

  it('puts each problem on its paper, keeps the file\'s ratings and days, and says what is on no paper; a practice exam is not', async () => {
    const { h, T } = await world();
    const r = await read(T, h, [sheet('M1', { rating: 'hard', points: 2, recipe: 'Chain ladder' }), sheet('M2'), sheet('C1', { group: 'clark', groupLabel: 'Clark' }), sheet('X1', { group: 'other', groupLabel: 'Other' }), sheet('Q1', { group: 'pe1', groupLabel: 'Practice Exam 1', source: 'exam' })]);
    expect({ ...r, byPaper: [...r.byPaper] }).toEqual({ added: 5, updated: 0, byPaper: [[1, 2], [2, 1]], unplaced: 1 });
    const rows = await T.stBankRows(1);
    expect(rows.find((x: Any) => x.title === 'T M1')).toMatchObject({ paperId: 1, state: 'poor', points: 2, recipe: 'Chain ladder' });
    expect(h.one("SELECT source FROM st_progress_days WHERE day = '2026-11-02'").source).toBe('workbook');
  });

  it('read again: nothing doubles, a changed sheet takes the old one\'s place, and his own rating stands', async () => {
    const { h, T } = await world();
    await read(T, h, [sheet('M1', { rating: 'hard' }), sheet('M2')]);
    const id = (await T.stBankRows(1)).find((x: Any) => x.title === 'T M1').id;
    await T.stSaveSheetWork(id, { work: 'mine', worked: true, rating: 'easy' });
    const r = await read(T, h, [sheet('M1', { rating: 'hard', workbook: '{"n":"new"}' }), sheet('M2'), sheet('M3')], '/elsewhere/book.XLSX');
    expect([r.added, r.updated]).toEqual([1, 1]);
    expect(h.one('SELECT COUNT(*) AS n FROM st_sheets WHERE sheet_name = ?', 'M1').n).toBe(1);
    expect((await T.stProblemSheet(id)).workbook).toBe('{"n":"new"}');
    expect((await T.stBankRows(1)).find((x: Any) => x.id === id).state).toBe('good');
    expect((await T.stLatestSheetWork(id)).work).toBe('mine');
  });

  it('knows a problem again when the file has another name, and never doubles it', async () => {
    const { h, T } = await world();
    await read(T, h, [sheet('M1'), sheet('M2')]);
    const n = (await T.stBankRows(1)).length;
    expect(await read(T, h, [sheet('M1'), sheet('M2'), sheet('M3')], '/ws/Book 2027.xlsx')).toMatchObject({ added: 1 });
    expect((await T.stBankRows(1)).length).toBe(n + 1);
  });

  it('a quiz takes another name, and keeps its own when none is given', async () => {
    const { h, T } = await world();
    h.sql.exec("INSERT INTO st_sessions (id, name, scope_json, mode, answer_format, size, model, num_ctx, started_at) VALUES (77, 'Mixed', '{}', 'practice', 'type', 1, '', 0, 1)");
    expect(await T.stRenameQuiz(77, '  Friday   drill ')).toBe('Friday drill');
    expect(await T.stRenameQuiz(77, ' ')).toBe('');
    expect(h.one('SELECT name FROM st_sessions WHERE id = 77').name).toBe('Friday drill');
  });

  it('says so when no tool shows sheets', async () => {
    const { h, T } = await world();
    T.__setApi({ ...h.api, sheets: { available: false } });
    await expect(T.stImportWorkbook('/ws/a.xlsx', { subjectId: 1 })).rejects.toThrow('none is on');
  });
});

describe('what New Quiz makes', () => {
  const rows = Array.from({ length: 23 }, (_, i) => row(i + 1, { paperId: i < 15 ? 1 : 2 }));
  it('deals every question once over the quizzes before any comes twice, each with both papers', () => {
    const { S } = studyHarness(['__testables']);
    const T: Any = S.__testables;
    const qs = T.stBankDeal(rows, 4, 6, 's');
    expect(qs.map((q: number[]) => q.length)).toEqual([6, 6, 6, 6]);
    expect(new Set(qs.flat()).size).toBe(23);
    for (const q of qs) { expect(new Set(q).size).toBe(6); expect(q.some((id: number) => id > 15)).toBe(true); expect(q.some((id: number) => id <= 15)).toBe(true); }
  });

  it('one a study day from the day chosen; too few days left is said; an exam is whole and in its order', () => {
    const { S } = studyHarness(['__testables']);
    const T: Any = S.__testables;
    const days = ['2027-01-04', '2027-01-05', '2027-01-07'];
    const form = { rows, count: 8, quizzes: 3, seed: 's' };
    expect(T.stQuizPlanOf(form, days, '2027-01-04').dates).toEqual(days);
    expect(T.stQuizPlanOf({ ...form, date: '2027-01-05' }, days, '2027-01-04').problem).toBe('Only 2 study days are left before the exam.');
    const exam = T.stBankExamOrder([row(1, { title: 'Q 10' }), row(2, { title: 'Q 2' }), row(3, { title: 'Q1' })]);
    expect(T.stQuizPlanOf({ rows: exam, count: 3, exam: 'Practice Exam 1' }, days, '2027-01-04')).toEqual({ quizzes: [[3, 2, 1]], dates: [''] });
    expect(T.stQuizPlanOf({ rows, count: 0 }, days, '2027-01-04').problem).toBeTruthy();
  });

  it('an address and a filter say the same; the words name what is kept', () => {
    const { S } = studyHarness(['__testables']);
    const T: Any = S.__testables;
    for (const f of [{ paperId: 7, result: 'due', starred: true }, { paperId: 'none' }, { exam: 'Practice Exam 1' }, { source: 'rf', kind: 'problem', tag: 'tail', search: 'mean' }]) {
      const { view: _v, subjectId: _s, ...params } = T.stQuestionsRouteOf(3, f);
      expect(T.stQuestionsFilterOf(params)).toEqual(f);
    }
    expect(T.stBankFilterWords({ paperId: 7, result: 'poor', starred: true }, { paperName: 'Mack (1994)' })).toBe('on Mack (1994), hard or wrong, starred');
    expect(T.stBankFilter([row(1, { paperId: 0 }), row(2)], { paperId: 'none' }).map((r: Any) => r.id)).toEqual([1]);
    expect(T.stQuestionsPaperChoices([{ id: 1, name: 'Mack' }], [row(1, { paperId: 0 }), row(2, { exam: 'Practice Exam 2', paperId: 0 })]).map((c: Any) => c.value)).toEqual(['', '1', 'none', 'exam:Practice Exam 2']);
  });
});

describe('a quiz', () => {
  it('put on a day waits: it is a task\'s, and not among the sessions going on until something is answered', async () => {
    const { h, T } = await world();
    const rows = (await T.stBankRows(1)).filter((r: Any) => r.paperId === 1);
    h.sql.exec("INSERT INTO st_plans (id, subject_id, name, page_id, created_at) VALUES (4, 1, 'Plan', '', 1)");
    const task = await T.stQuizOnDay({ planId: 4, date: '2027-01-05', subjectId: 1, name: 'Mack, mixed', rows, paperId: 1 });
    expect(h.one('SELECT kind, date, target_count, minutes_planned FROM st_tasks WHERE id = ?', task)).toEqual({ kind: 'quiz', date: '2027-01-05', target_count: rows.length, minutes_planned: rows.reduce((a: number, r: Any) => a + (r.kind === 'problem' ? 15 : 3), 0) });
    const session = await T.stQuizOfKey(`task:${task}`);
    expect([...(await T.stWaitingQuizzes())]).toEqual([session.id]);
    h.sql.prepare('UPDATE st_session_items SET answered_at = 1 WHERE session_id = ? AND ord = 0').run(session.id);
    expect((await T.stWaitingQuizzes()).size).toBe(0);
    h.sql.prepare('UPDATE st_sessions SET finished_at = 9 WHERE id = ?').run(session.id);
    expect((await T.stStartQuiz({ questionIds: [100], key: `task:${task}` }, { open: false })).id).toBe(session.id);
    expect((await T.stStartQuiz({ questionIds: [100], key: `task:${task}` }, { open: false, fresh: true })).id).not.toBe(session.id);
  });

  it('holds the chosen questions in their order, its limit and paper, and a key opens the same one again', async () => {
    const { h, T } = await world();
    const rows = await T.stBankRows(1);
    const ids = [100, rows.find((r: Any) => r.title === 'Reserve').id];
    const q = await T.stStartQuiz({ subjectId: 1, questionIds: ids, name: 'Mack, mixed', exam: true, minutes: 30, paperId: 1, key: 'task:7' }, { open: false });
    expect(h.all('SELECT question_id FROM st_session_items WHERE session_id = ? ORDER BY ord', q.id).map((r: Any) => r.question_id)).toEqual(ids);
    expect(h.one('SELECT mode, minutes_limit, paper_id, name FROM st_sessions WHERE id = ?', q.id)).toEqual({ mode: 'test', minutes_limit: 30, paper_id: 1, name: 'Mack, mixed' });
    const again = await T.stStartQuiz({ subjectId: 1, questionIds: [100], key: 'task:7' }, { open: false });
    expect(again.id).toBe(q.id);
    expect([...(await T.stHeldByQuizzes())].sort((a: Any, b: Any) => a - b)).toEqual([...ids].sort((a, b) => a - b));
    expect(await T.stStartQuiz({ subjectId: 1, questionIds: [] }, { open: false })).toBeNull();
  });
});
