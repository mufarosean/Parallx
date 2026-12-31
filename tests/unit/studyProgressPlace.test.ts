// studyProgressPlace.test.ts — Progress: the hours studied, the weeks, the papers, the quizzes and Cash Out
import { describe, expect, it } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const pure: Any = studyHarness(['__testables']).S.__testables;
const TASKS = 'study:tasks';
const plan = (more: Any = {}) => ({ id: 1, subjectId: 1, start: '2027-01-04', exam: '2027-02-01', studyDays: { Mon: 2, Tue: 2 }, breaks: [], phases: [], days: new Map(), ...more });

describe('the hours studied', () => {
  const row = (day: string, source: string, minutes: number, slot = '') => ({ day, source, slot, minutes });

  it('adds up everything measured, a quiz and the task that opened it once, the larger of the two', () => {
    const log = [row('2027-01-04', TASKS, 30, 'task:7'), row('2027-01-04', 'study:session', 45, 'session:3'), row('2027-01-04', 'study:session', 10, 'session:4'), row('2027-01-05', 'tool:x', 25)];
    const by = pure.stStudiedByDay(log, { taskOfQuiz: new Map([[3, 7]]) });
    expect([...by]).toEqual([['2027-01-04', 55], ['2027-01-05', 25]]);
    // The quiz's task not ticked: the quiz stands for itself.
    expect(pure.stStudiedByDay(log.slice(1), { taskOfQuiz: new Map([[3, 7]]) }).get('2027-01-04')).toBe(55);
  });

  it('counts a plan\'s days from its start to its exam, and its own tasks done before the start', () => {
    const log = [row('2027-01-02', 'tool:x', 60), row('2027-01-02', TASKS, 20, 'task:7'), row('2027-01-02', TASKS, 20, 'task:8'), row('2027-01-04', 'tool:x', 5), row('2027-02-02', 'tool:x', 60)];
    expect(pure.stStudiedIn(pure.stStudiedByDay(log, { start: '2027-01-04', exam: '2027-02-01', taskIds: new Set([7]) }))).toBe(25);
  });

  it('is the figure of So Far, of the week, of Plan\'s rows and of the day strip alike', () => {
    const p = plan({ studied: new Map([['2027-01-04', 60], ['2027-01-12', 30]]) });
    expect(pure.stDaySoFar(p, [], []).hoursDone).toBe(1.5);
    expect(pure.stDayHoursThisWeek(p, [], '2027-01-05').minutes).toBe(60);
    expect(pure.stPlanWeeks(p, [], '2027-01-12').slice(0, 2).map((w: Any) => w.done)).toEqual([1, 0.5]);
    expect(pure.stHomeStrip(p, '2027-01-04', new Map(), () => '')[0].progress).toBe(0.5);
  });

  it('a ticked quiz takes from the problems and questions a tool measured that day, and a task of no paper from any paper\'s', () => {
    const units = [{ name: 'Mack', rowId: '1' }, { name: 'Clark', rowId: '2' }];
    const rows = () => [{ day: 'd', unitRow: '1', kind: 'Problems', minutes: 20 }, { day: 'd', unitRow: '2', kind: 'Problems', minutes: 20 }, { day: 'd', unitRow: '1', kind: 'Reading', minutes: 20 }];
    const left = (ticks: Any) => pure.stWorkTicksLeft(rows(), ticks, units).map((r: Any) => r.minutes);
    expect(left([{ day: 'd', unit: '', kind: 'Quiz', minutes: 30 }])).toEqual([0, 10, 20]);
    expect(left([{ day: 'd', unit: 'Clark', kind: 'Practice Exam', minutes: 30 }])).toEqual([20, 0, 20]);
    expect(left([{ day: 'd', unit: '', kind: 'Problems', minutes: 25 }])).toEqual([0, 15, 20]);
    expect(left([{ day: 'e', unit: '', kind: 'Problems', minutes: 25 }])).toEqual([20, 20, 20]);
  });
});

describe('what Progress shows', () => {
  it('the weeks to today with their hours, problems and questions; with no plan, from the first work on', () => {
    const o = { studied: new Map([['2027-01-05', 93]]), problems: ['2027-01-05', '2027-01-05', '2027-01-12'], questions: ['2027-01-11'], today: '2027-01-13' };
    expect(pure.stProgressWeeks({ plan: plan(), ...o }).map((w: Any) => [w.label, w.hours, w.problems, w.questions])).toEqual([['Week 1', 1.6, 2, 0], ['Week 2', 0, 1, 1]]);
    expect(pure.stProgressWeeks({ plan: null, ...o }).map((w: Any) => w.label)).toEqual(['4 January', '11 January']);
    expect(pure.stProgressWeeks({ plan: plan(), ...o, today: '2026-12-31' })).toHaveLength(1);
  });

  it('the papers of one kind in their order, what has no paper last, a practice exam left out', () => {
    const r = (paperId: number, state: string, more: Any = {}) => ({ paperId, state, kind: 'problem', exam: '', ...more });
    const rows = [r(2, 'poor'), r(1, 'good'), r(1, 'rest'), r(0, 'middling'), r(1, 'good', { exam: 'PE1' }), r(1, 'good', { kind: 'question' })];
    const papers = [{ id: 1, name: 'Mack' }, { id: 2, name: 'Clark' }, { id: 3, name: 'Venter' }];
    expect(pure.stProgressPapers(papers, rows, 'problem').map((x: Any) => [x.name, x.counts, x.total])).toEqual([['Mack', [1, 0, 0, 1], 2], ['Clark', [0, 0, 1, 0], 1], ['No paper', [0, 1, 0, 0], 1]]);
  });

  it('the quizzes, open ones first, an exam in points once every question of it is marked', () => {
    const s = (id: number, more: Any) => ({ id, name: `Q${id}`, startedAt: id, finishedAt: 0, total: 4, done: 1, good: 1, points: null, lost: null, ...more });
    const list = pure.stProgressQuizzes([s(1, { finishedAt: 5, good: 3 }), s(2, {}), s(3, { finishedAt: 9, points: 12, lost: 2.5 }), s(4, { total: 0 })]);
    expect(list).toEqual([{ id: 2, name: 'Q2', open: true, figure: '1 of 4' }, { id: 3, name: 'Q3', open: false, figure: '9.5 of 12 points' }, { id: 1, name: 'Q1', open: false, figure: '3 of 4' }]);
  });
});

describe('Progress from the record', () => {
  async function world(rate = 0) {
    const h = studyHarness(['__testables']);
    const T: Any = h.S.__testables;
    const asked: string[] = [];
    const config: Any = { xpCashRate: rate };
    T.__setApi({ ...h.api, editors: { openEditor: async () => undefined, openEditors: [] }, places: undefined,
      window: { showConfirmModal: async (o: Any) => { asked.push(o.message); return true; } },
      workspace: { ...h.api.workspace, getConfiguration: () => ({ get: (k: string, f: unknown) => config[k] ?? f, update: async (k: string, v: unknown) => { config[k] = v; } }) } });
    h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'Exam 7', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1)");
    h.sql.exec("INSERT INTO st_papers (id, subject_id, name, created_at) VALUES (1, 1, 'Mack', 1), (2, 1, 'Clark', 1)");
    await T.stAddProblems([1, 2, 3].map((i) => ({ title: `P${i}`, workbook: '{}', paperId: i < 3 ? 1 : 2, source: 'rf', group: i < 3 ? 'mack' : 'clark' })));
    return { h, T, asked, config };
  }

  it('reads the problems worked, the results, what is due and the XP, and Home\'s XP is the same sum', async () => {
    const { h, T } = await world();
    const rows = await T.stBankRows(1);
    const quiz = await T.stStartQuiz({ subjectId: 1, questionIds: rows.map((r: Any) => r.id), name: 'Mixed' }, { open: false });
    await T.stSaveSheetWork(rows[0].id, { work: '{}', worked: true, rating: 'easy', sessionId: quiz.id });
    await T.stSaveSheetWork(rows[1].id, { work: '{}', worked: true, rating: 'hard', sessionId: quiz.id });
    h.sql.prepare("UPDATE st_sheet_work SET updated_at = updated_at - 4 * 86400000 WHERE rating = 'hard'").run();
    const today = new Date().toISOString().slice(0, 10);
    const data = await T.stProgressLoad(1, today);
    expect(data.quizzes).toEqual([{ id: quiz.id, name: 'Mixed', open: true, figure: '2 of 3' }]);
    expect(data.due.map((r: Any) => r.id)).toEqual([rows[1].id]);
    expect(data.weeks.reduce((a: number, w: Any) => a + w.problems, 0)).toBe(2);
    // Two problems, one Easy, the first step and a paper cleared (Mack's two are worked).
    expect(data.xp.xp).toBe(25 + 25 + 150);
    expect((await T.stRecXp()).xp).toBe(data.xp.xp);
    expect(h.all('SELECT id FROM st_rewards').map((r: Any) => r.id).sort()).toEqual(['first-step', 'paper-1']);
    // Read again: a reward pays once.
    expect((await T.stProgressLoad(1, today)).xp.xp).toBe(data.xp.xp);
    h.sql.close();
  });

  it('Cash Out asks, notes what was paid, and leaves the level; with no rate there is nothing to cash', async () => {
    const { h, T, asked, config } = await world(5);
    await T.stSaveSheetWork((await T.stBankRows(1)).find((r: Any) => r.title === 'P3').id, { work: '{}', worked: true, rating: 'medium' });
    const before = await T.stRecXp();
    expect(before.left).toBe(10 + 25 + 150);
    expect(await T.stCmdCashOut()).toBe(true);
    expect(asked).toEqual(['Cash out 185 XP for $9.25?']);
    expect(h.one('SELECT xp, cents FROM st_cashouts')).toEqual({ xp: 185, cents: 925 });
    expect(await T.stRecXp()).toMatchObject({ xp: before.xp, level: before.level, left: 0 });
    config.xpCashRate = 0;
    expect(await T.stCmdCashOut()).toBe(false);
    h.sql.close();
  });
});
