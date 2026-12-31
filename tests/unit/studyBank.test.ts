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
    expect(T.stBankPick(rows, { count: 7, held: new Set([5]) }).at(-1)).toBe(5);
  });
});

describe('a quiz', () => {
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
