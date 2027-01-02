// studyLay.test.ts — a new plan's work laid on its days, campaigns, and the quiz a task is
import { describe, expect, it } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const { S } = studyHarness(['__testables']);
const T: Any = S.__testables;

const week = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Sat: 4, Sun: 3 };
const plan = (more: Any = {}) => ({ start: '2027-01-04', exam: '2027-04-27', studyDays: week, breaks: [], days: new Map(), phases: [], ...more });
const units = [
  { id: 1, name: 'Mack (1994)', pages: 117, questions: 31, problems: 52, hard: 0, cards: 40 },
  { id: 2, name: 'Venter (1998)', pages: 60, questions: 28, problems: 44, hard: 0, cards: 0 },
  { id: 3, name: 'Clark (2003)', pages: 90, questions: 64, problems: 78, hard: 0, cards: 45 },
];
const material = { units, loose: 6, exams: ['Practice Exam 1', 'Practice Exam 2'] };
const laid = (p = plan(), m: Any = material) => { const phases = T.stLayPhases(p, T.stLayCounts(m)); return { phases, ...T.stLayTasks(p, phases, m) }; };
const sum = (list: Any[], f: (t: Any) => number) => list.reduce((a, t) => a + f(t), 0);

describe('a new plan', () => {
  it('opens with learning the papers, then everything mixed, coverage quizzes and the practice exams, with no gap', () => {
    const { phases } = laid();
    expect(phases.map((p: Any) => p.name)).toEqual(['Learn the papers', 'Everything, mixed', 'Coverage quizzes', 'Practice exams']);
    expect(phases[0].start).toBe('2027-01-04');
    expect(phases.at(-1).end).toBe('2027-04-26');
    for (let i = 1; i < phases.length; i++) expect(new Date(phases[i].start).getTime() - new Date(phases[i - 1].end).getTime()).toBe(86400000);
  });

  it('puts a paper\'s reading, questions, problems and cards on the paper\'s own days, all of each, mostly reading first', () => {
    const { tasks } = laid();
    const learn = tasks.filter((t: Any) => t.phase === 0);
    for (const u of units) {
      const mine = learn.filter((t: Any) => t.paperId === u.id);
      expect(sum(mine.filter((t: Any) => t.kind === 'read'), (t) => t.to - t.from + 1)).toBe(u.pages);
      expect(sum(mine.filter((t: Any) => t.kind === 'questions'), (t) => t.count)).toBe(u.questions);
      expect(sum(mine.filter((t: Any) => t.kind === 'problems'), (t) => t.count)).toBe(u.problems);
      expect(mine.filter((t: Any) => t.kind === 'cards').length).toBe(u.cards ? 1 : 0);
    }
    // Never a quiz of one or two questions.
    expect(Math.min(...learn.filter((t: Any) => t.kind === 'questions').map((t: Any) => t.count))).toBeGreaterThanOrEqual(3);
    // No paper's work falls among another's, and the first day of a paper has more pages than its last.
    const order = learn.map((t: Any) => t.paperId);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const mack = learn.filter((t: Any) => t.paperId === 1 && t.kind === 'read');
    const pages = (t: Any) => t.to - t.from + 1;
    expect(pages(mack[0])).toBeGreaterThan(pages(mack.at(-1)));
    expect(learn[0].title).toMatch(/^Read Mack \(1994\), pages 1 to \d+$/);
  });

  it('keeps every day inside its hours, a practice exam apart, and lays none on a day off', () => {
    const { tasks, need } = laid();
    const byDay = new Map<string, number>();
    for (const t of tasks) if (t.kind !== 'exam') byDay.set(t.date, (byDay.get(t.date) || 0) + t.minutes);
    for (const [d, m] of byDay) { const wd = new Date(`${d}T12:00:00Z`).getUTCDay(); expect(wd, d).not.toBe(5); expect(m, d).toBeLessThanOrEqual((wd === 6 ? 4 : wd === 0 ? 3 : 2) * 60 + 10); }
    expect(need).toBeGreaterThan(0);
    // An exam wants a whole sitting: it is on a long day.
    for (const e of tasks.filter((t: Any) => t.kind === 'exam')) expect([0, 6]).toContain(new Date(`${e.date}T12:00:00Z`).getUTCDay());
  });

  it('goes through every problem and question again, mixed, those of no paper too', () => {
    const { tasks } = laid();
    const mixed = tasks.filter((t: Any) => t.kind === 'mixed');
    // Whole times through, as many as the hours allow.
    const times = sum(mixed, (t) => t.from) / (52 + 44 + 78 + 6);
    expect([1, 2, 3]).toContain(times);
    expect(sum(mixed, (t) => t.to)).toBe(times * (31 + 28 + 64));
  });

  it('sits one practice exam a week in the last weeks, not on the last two days, with the hard ones and what is due again between and no study day empty', () => {
    const { phases, tasks } = laid(plan(), { ...material, exams: ['A', 'B', 'C'] });
    const at = phases.length - 1;
    expect(phases[at]).toMatchObject({ work: 'Practice Exams', start: '2027-04-06', end: '2027-04-26' });
    const exams = tasks.filter((t: Any) => t.kind === 'exam');
    expect(exams.map((t: Any) => t.date)).toEqual(['2027-04-10', '2027-04-17', '2027-04-24']);
    const days = new Set(tasks.filter((t: Any) => t.phase === at).map((t: Any) => t.date));
    expect(days.size).toBe(18);
    expect(sum(tasks.filter((t: Any) => t.kind === 'hard'), (t) => t.count)).toBe(45);
  });

  it('makes coverage quizzes that fit the shortest study day, and leaves no day of those weeks empty', () => {
    const { phases, tasks } = laid();
    const at = phases.findIndex((p: Any) => p.work === 'Quizzes');
    const mine = tasks.filter((t: Any) => t.phase === at);
    const quizzes = mine.filter((t: Any) => t.kind === 'quiz');
    expect(quizzes.length).toBe(phases[at].items);
    expect(Math.max(...quizzes.map((t: Any) => t.minutes))).toBeLessThanOrEqual(120);
    const days = T.stNewPlanStudyDays(plan()).filter((d: Any) => d.date >= phases[at].start && d.date <= phases[at].end);
    expect(new Set(mine.map((t: Any) => t.date)).size).toBe(days.length);
    for (const d of days) expect(sum(mine.filter((t: Any) => t.date === d.date), (t) => t.minutes), d.date).toBeLessThanOrEqual(d.hours * 60 + 5);
    expect(quizzes.map((t: Any) => t.from)).toEqual(quizzes.map((_: Any, i: number) => i + 1));
  });

  it('with more hours than work, goes through everything again instead of stretching the reading', () => {
    const small = { units: [{ id: 1, name: 'Mack', pages: 40, questions: 20, problems: 20, hard: 0, cards: 0 }], exams: [] };
    const { phases, tasks } = laid(plan(), small);
    const mixed = tasks.filter((t: Any) => t.kind === 'mixed');
    expect(sum(mixed, (t) => t.from) % 20).toBe(0);
    expect(sum(mixed, (t) => t.from)).toBeGreaterThan(20 * 5);
    expect(phases[0].end < '2027-01-24').toBe(true);
  });

  it('learns papers with nothing counted yet, has no series of quizzes for a handful of problems, and is one phase with nothing at all', () => {
    const bare = laid(plan(), { units: [{ id: 1, name: 'A', pages: 0, questions: 0, problems: 0 }, { id: 2, name: 'B', pages: 0, questions: 0, problems: 5 }], exams: [] });
    expect(bare.phases.map((p: Any) => p.work)).toEqual(['Learn', 'Mixed', 'Hard Ones']);
    expect(bare.tasks.some((t: Any) => t.title === 'Read A')).toBe(true);
    expect(laid(plan(), { units: [], exams: [] }).phases.map((p: Any) => p.name)).toEqual(['Study']);
  });

  it('an exam a week off still leaves days to learn on before the practice exams', () => {
    for (const exam of ['2027-01-10', '2027-01-12']) {
      const p = plan({ exam }); const { phases } = laid(p);
      const learn = phases.filter((x: Any) => x.work === 'Learn');
      expect(T.stNewPlanStudyDays(p).filter((d: Any) => d.date >= learn[0].start && d.date <= learn[0].end).length, exam).toBeGreaterThan(1);
    }
  });

  it('gives every day of learning its hours\' worth: no paper is squeezed into days too few for it', () => {
    const sizes = [[38, 20, 30], [24, 21, 22], [42, 23, 28], [26, 15, 14], [30, 20, 16], [28, 17, 18], [24, 15, 14], [30, 17, 18], [42, 22, 20], [22, 15, 12], [34, 19, 16], [30, 22, 24], [24, 15, 20], [34, 22, 10]];
    const many = sizes.map(([pages, questions, problems], i) => ({ id: i + 1, name: `P${i + 1}`, pages, questions, problems, hard: 0, cards: i < 4 ? 20 : 0 }));
    const p = plan({ exam: '2027-04-27' }); const m = { units: many, exams: ['a', 'b', 'c'], loose: 0 };
    const phases = T.stLayPhases(p, T.stLayCounts(m));
    const days = T.stNewPlanStudyDays(p).filter((d: Any) => d.date <= phases[0].end);
    // What the work takes by itself, before a day's tasks are fitted to its hours.
    const takes: Any = { read: (t: Any) => (t.to - t.from + 1) * 8, questions: (t: Any) => t.count * 3, problems: (t: Any) => t.count * 15, cards: () => 20 };
    const load = days.map((d: Any) => sum(T.stLayTasks(p, phases, m).tasks.filter((t: Any) => t.date === d.date && takes[t.kind]), (t) => takes[t.kind](t)) / (d.hours * 60));
    const mean = load.reduce((a: number, b: number) => a + b, 0) / load.length;
    expect(Math.max(...load) / mean).toBeLessThan(1.3);
    expect(Math.min(...load) / mean).toBeGreaterThan(0.75);
  });

  it('makes mixed practice shorter on a short day instead of calling the same work less time', () => {
    const mixed = { kind: 'mixed', title: '8 problems and 20 questions, mixed', from: 8, to: 20, count: 28, minutes: 140 };
    const [read, fit] = T.stLayFit([{ kind: 'read', title: 'Read', minutes: 40 }, mixed], 2);
    expect(read.minutes).toBe(40);
    expect(fit.minutes).toBe(80);
    expect(fit.from * 10 + fit.to * 3).toBeLessThanOrEqual(85);
    expect(fit.title).toBe(`${fit.from} problems and ${fit.to} questions, mixed`);
    expect(T.stLayFit([{ ...mixed }], 3)[0].count).toBe(28);
  });

  it('fills the time of what is due again: short questions take their own minutes, not a problem\'s; and the cards come back with it', () => {
    const counts = T.stLayCounts({ units: [{ ...units[0] }], exams: [], loose: 0 });
    const day = T.stLayDue({ date: '2027-04-06', hours: 2 }, 60, counts);
    expect(day.map((t: Any) => [t.kind, t.minutes])).toEqual([['cards', 10], ['due', 50]]);
    expect(T.stLayDue({ date: '2027-04-06', hours: 2 }, 60, { ...counts, cards: false }).map((t: Any) => t.minutes)).toEqual([60]);
    expect(T.stLayDue({ date: '2027-04-06', hours: 2 }, 105, counts)).toEqual([]);
    const row = (id: number, kind: string, state: string) => ({ id, kind, state, at: 1, paperId: 1, started: true });
    const rows = [...Array.from({ length: 40 }, (_, i) => row(i + 1, 'question', 'poor')), ...Array.from({ length: 10 }, (_, i) => row(i + 101, 'problem', 'poor'))];
    const now = Date.parse('2027-04-06T08:00:00');
    const got = T.stTaskQuizOf({ id: 1, kind: 'due', count: 0, minutesPlanned: 60 }, { rows, now }).ids;
    const takes = sum(got, (id: Any) => (id > 100 ? 10 : 3));
    expect(takes).toBeGreaterThan(55);
    expect(takes).toBeLessThan(67);
    expect(T.stTaskQuizOf({ id: 1, kind: 'due', count: 6, minutesPlanned: 60 }, { rows, now }).ids).toHaveLength(6);
  });

  it('a day of hard problems is full: the hard ones, then the weakest of the rest', () => {
    const rows = ['good', 'middling', 'poor', 'middling', 'poor'].map((state, i) => ({ id: i + 1, kind: 'problem', state, at: 9 - i, paperId: 1, started: true }));
    expect(T.stTaskQuizOf({ id: 1, kind: 'hard', count: 4 }, { rows, now: 10 }).ids).toEqual([5, 3, 4, 2]);
  });

  it('cards with no paper named open the cards of every paper', () => {
    const papers = [{ id: 1, name: 'A', subjectId: 1 }, { id: 2, name: 'B', subjectId: 1 }];
    expect(T.stHomeUnitsOf({ kind: 'cards', title: 'Cards', paperId: 0 }, papers)).toHaveLength(2);
    expect(T.stHomeUnitsOf({ kind: 'cards', title: 'Cards on A', paperId: 1 }, papers)).toHaveLength(1);
  });

  it('with a campaign on, a coverage quiz goes only on a day that can hold it, and the series is as many as fit while the campaign has the rest', () => {
    const p0 = plan({ studyDays: { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Sat: 5, Sun: 4 } });
    const m = { units: [{ id: 1, name: 'A', pages: 160, questions: 60, problems: 130, hard: 0, cards: 0 }, { id: 2, name: 'B', pages: 160, questions: 60, problems: 130, hard: 0, cards: 0 }], exams: ['a', 'b', 'c'], loose: 0 };
    const laidOut = T.stLayPhases(p0, T.stLayCounts(m)).map((x: Any, i: number) => ({ ...x, id: i + 1, pick: null }));
    const tasks = T.stLayTasks(p0, laidOut, m).tasks.map((t: Any, i: number) => ({ ...t, id: i + 1, phaseId: laidOut[t.phase].id, minutesPlanned: t.minutes, doneAt: 0, placedBy: 'study', pinned: false }));
    const camp = { id: 9, name: 'C', work: '', start: '2027-03-01', end: '2027-04-04', pick: { kind: 'problem', from: '', paperId: 0 } };
    const day = (d: Any) => Math.floor((d.hours * 60) / 15);
    const own = T.stNewPlanStudyDays(p0).filter((d: Any) => d.date >= camp.start && d.date <= camp.end).map((d: Any, i: number) => { const n = Math.max(1, day(d) - (d.hours > 2 ? 1 : 0)); return { id: 900 + i, date: d.date, kind: 'campaign', title: 'c', count: n, from: 0, to: 0, paperId: 0, minutesPlanned: n * 15, doneAt: 0, placedBy: 'study', pinned: false, phaseId: 9 }; });
    const r = T.stRelay({ ...p0, phases: [...laidOut, camp] }, [...tasks, ...own], '2027-01-04', { units: m.units, loose: 0, questions: 120, problems: 260, exams: m.exams });
    const quizzes = r.tasks.filter((t: Any) => t.kind === 'quiz');
    expect(quizzes.length).toBeGreaterThan(2);
    expect(quizzes.length).toBe(quizzes[0].to);
    // The quizzes the campaign stands in for are not time the plan is short of.
    // (1810 minutes with them counted.)
    expect(r.over).toBeLessThan(1000);
    // A day with an hour, too short for a quiz, is not left empty.
    const hour = T.stRelay({ ...p0, studyDays: { ...p0.studyDays, Fri: 1 }, phases: [...laidOut.map((x: Any) => (['Learn', 'Mixed', 'Hard Ones'].includes(x.work) ? { ...x, end: '2027-03-01' } : x)), camp] }, [...tasks.map((t: Any) => (t.kind === 'quiz' || t.date >= '2027-04-05' ? t : { ...t, doneAt: 1 })), ...own], '2027-03-02', { units: m.units, loose: 0, questions: 120, problems: 260, exams: m.exams });
    expect(hour.tasks.filter((t: Any) => t.date === '2027-03-05').map((t: Any) => [t.kind, t.minutes])).toEqual([['due', 60]]);
    for (const t of quizzes) {
      const taken = sum(own.filter((x: Any) => x.date === t.date), (x) => x.minutesPlanned);
      const hours = T.stNewPlanStudyDays(p0).find((d: Any) => d.date === t.date).hours;
      expect(t.minutes).toBeGreaterThanOrEqual(80);
      expect(taken + sum(r.tasks.filter((x: Any) => x.date === t.date), (x) => x.minutes)).toBeLessThanOrEqual(hours * 60 + 5);
    }
  });

  it('with fewer days than papers, lets papers share a day and leaves none out', () => {
    const { tasks } = laid(plan({ exam: '2027-01-06' }));
    expect(new Set(tasks.filter((t: Any) => t.kind === 'read').map((t: Any) => t.paperId)).size).toBeGreaterThanOrEqual(2);
  });
});

describe('a campaign', () => {
  const phase = { name: 'Cookbook Campaign', start: '2027-02-15', end: '2027-03-28', pick: { kind: 'problem', from: '', paperId: 0 }, perDay: 9 };
  it('is so many a study day until all of it has been gone through, and says so', () => {
    const tasks = T.stLayCampaign(plan(), phase, 312);
    expect(sum(tasks, (t) => t.count)).toBe(312);
    // Nine take 135 minutes: a two-hour day has eight, and the longer days have the rest.
    const hours = new Map(T.stNewPlanStudyDays(plan()).map((d: Any) => [d.date, d.hours]));
    for (const t of tasks) expect(t.minutes, t.date).toBeLessThanOrEqual((hours.get(t.date) as number) * 60 + 5);
    expect(tasks[0].title).toBe('8 problems, Cookbook Campaign');
    // More than the days hold is shared out all the same, none of it dropped.
    expect(sum(T.stLayCampaign(plan(), { ...phase, perDay: 40 }, 1000), (t) => t.count)).toBe(1000);
    expect(T.stCampaignCover(plan(), phase, 312)).toBe('All 312 problems, over 36 study days');
    expect(T.stCampaignCover(plan(), { ...phase, perDay: 5 }, 312)).toBe('180 of 312 problems, over 36 study days');
    expect(T.stCampaignPerDay(plan(), phase, 312)).toBe(9);
  });
  it('of what is due or hard goes on to its last day, whatever is there now', () => {
    expect(T.stLayCampaign(plan(), { ...phase, pick: { kind: '', from: 'result:due', paperId: 0 } }, 3).length).toBe(36);
  });
  it('a phase it leaves nothing on its days gives them up, cut in two when they lie inside it', () => {
    const phases = [{ id: 1, name: 'Learn the papers', work: 'Learn', start: '2027-01-04', end: '2027-02-20' }, { id: 2, name: 'Everything, mixed', work: 'Mixed', start: '2027-02-21', end: '2027-04-10' }, { id: 3, name: 'Practice exams', work: 'Practice Exams', start: '2027-04-11', end: '2027-04-26' }];
    const r = T.stCampaignCuts(phases, { start: '2027-03-01', end: '2027-03-14' }, new Set([2]));
    expect(r.names).toEqual(['Everything, mixed']);
    expect(r.cuts).toEqual([{ id: 2, start: '2027-02-21', end: '2027-02-28' }, { id: 2, split: { start: '2027-03-15', end: '2027-04-10' } }]);
    expect(T.stCampaignCuts(phases, { start: '2027-02-01', end: '2027-04-26' }, new Set([2])).cuts).toEqual([{ id: 2, gone: true }]);
  });
});

describe('the quiz a task is', () => {
  const row = (id: number, more: Any = {}) => ({ id, title: `Q${id}`, kind: 'problem', paperId: 1, state: 'rest', at: 0, started: false, starred: false, tags: [], source: 'rf', exam: '', recipe: '', ...more });
  const rows = [1, 2, 3, 4].map((i) => row(i)).concat([row(5, { kind: 'question' }), row(6, { kind: 'question', paperId: 2 }), row(7, { state: 'poor', at: 1, paperId: 2 }), row(8, { exam: 'Practice Exam 1', title: 'Q2' }), row(9, { exam: 'Practice Exam 1', title: 'Q1' })]);
  const quiz = (t: Any, phase: Any = null) => T.stTaskQuizOf({ id: 1, planId: 1, paperId: 0, count: 0, from: 0, to: 0, ...t }, { rows, phase, now: 1e12 });
  it('is of its kind and paper, as many as it says', () => {
    expect(quiz({ kind: 'questions', paperId: 1, count: 4 }).ids).toEqual([5]);
    expect(quiz({ kind: 'problems', paperId: 1, count: 2 }).ids).toHaveLength(2);
    // An older plan's "problems 2 to 4".
    expect(quiz({ kind: 'problems', paperId: 1, from: 2, to: 4 }).ids).toHaveLength(3);
    const mixed = quiz({ kind: 'mixed', from: 3, to: 2, count: 5 }).ids;
    expect(mixed.filter((i: number) => i >= 5 && i <= 6)).toHaveLength(2);
    expect(mixed).toHaveLength(5);
    expect(quiz({ kind: 'hard', count: 1 }).ids).toEqual([7]);
  });
  it('a practice exam is whole, in its order, under exam conditions with its clock', () => {
    expect(quiz({ kind: 'exam', title: 'Practice exam: Practice Exam 1', minutesPlanned: 240 })).toEqual({ ids: [9, 8], exam: true, minutes: 240 });
  });
  it('a series deals every problem once', () => {
    const all = [1, 2, 3].flatMap((k) => quiz({ kind: 'quiz', from: k, to: 3 }).ids).sort((a: number, b: number) => a - b);
    expect(all).toEqual([1, 2, 3, 4, 7]);
  });
  it('a campaign draws from its own choice', () => {
    expect(quiz({ kind: 'campaign', count: 3 }, { pick: { kind: 'question', from: '', paperId: 0 } }).ids.sort()).toEqual([5, 6]);
    expect(quiz({ kind: 'campaign', count: 3 }, { pick: { kind: '', from: 'result:poor', paperId: 0 } }).ids).toEqual([7]);
  });
});

describe('a campaign on the record', () => {
  async function world(exams = 0) {
    const h = studyHarness(['__testables']);
    const X: Any = h.S.__testables;
    X.__setApi({ ...h.api, editors: { openEditor: async () => undefined, openEditors: [] } });
    h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'Exam 7', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1); INSERT INTO st_papers (id, subject_id, name, guide_pages, created_at) VALUES (1, 1, 'Mack', 40, 1)");
    await X.stAddProblems(Array.from({ length: 40 }, (_, i) => ({ title: `P${i}`, workbook: '{}', paperId: 1, source: 'rf' })));
    if (exams) await X.stAddProblems(Array.from({ length: exams }, (_, i) => ({ title: `E${i}`, workbook: '{}', paperId: 0, source: 'exam', group: `pe${i}`, groupLabel: `Practice Exam ${i + 1}` })));
    const id = await X.stNewPlanMake({ subjectId: 1, name: 'Spring', start: '2027-01-04', exam: '2027-03-01', studyDays: week, timeOff: [] });
    return { h, X, id };
  }
  const draft = { name: 'Cookbook Campaign', start: '2027-02-01', end: '2027-02-14', pick: { kind: 'problem', from: '', paperId: 0 }, perDay: 4 };
  const open = (h: Any, id: number) => h.all('SELECT * FROM st_tasks WHERE plan_id = ? ORDER BY id', id);

  it('is added, its days laid, and Undo puts everything back as it was', async () => {
    const { h, X, id } = await world();
    const before = { tasks: open(h, id), phases: h.all('SELECT * FROM st_plan_phases ORDER BY id') };
    const r = await X.stRecCampaignSave(id, draft, '2027-01-04');
    expect(r.tasks).toBe(10);
    const mine = h.all("SELECT * FROM st_tasks WHERE kind = 'campaign' ORDER BY date");
    expect(mine.reduce((a: number, t: Any) => a + t.target_count, 0)).toBe(40);
    expect(mine.every((t: Any) => t.phase_id === r.id && t.pinned === 1)).toBe(true);
    // Each day is inside its hours: the mixed practice keeps what the campaign leaves.
    for (const day of h.all("SELECT date, SUM(minutes_planned) AS m, SUM(kind = 'mixed') AS mixed FROM st_tasks WHERE date BETWEEN '2027-02-01' AND '2027-02-14' GROUP BY date")) {
      const wd = new Date(`${day.date}T12:00:00Z`).getUTCDay();
      expect(day.m, day.date).toBeLessThanOrEqual((wd === 6 ? 4 : wd === 0 ? 3 : 2) * 60 + 5);
      if (wd === 6) expect(day.mixed).toBe(1);
    }
    // Every task is in the phase whose dates it is on.
    expect(h.all('SELECT t.id FROM st_tasks t JOIN st_plan_phases p ON p.id = t.phase_id WHERE t.date NOT BETWEEN p.start_date AND p.end_date')).toEqual([]);
    await r.undo();
    expect({ tasks: open(h, id), phases: h.all('SELECT * FROM st_plan_phases ORDER BY id') }).toEqual(before);
  });

  it('changed, its open days are laid anew and what he ticked stays; renamed and removed, its tasks follow', async () => {
    const { h, X, id } = await world();
    const r = await X.stRecCampaignSave(id, draft, '2027-01-04');
    const first = h.one("SELECT id FROM st_tasks WHERE kind = 'campaign' ORDER BY date LIMIT 1").id;
    h.sql.exec(`UPDATE st_tasks SET done_at = 1, done_on = '2027-02-01' WHERE id = ${first}`);
    const again = await X.stRecCampaignSave(id, { ...draft, id: r.id, perDay: 8 }, '2027-02-02');
    expect(again.id).toBe(r.id);
    const mine = h.all("SELECT * FROM st_tasks WHERE kind = 'campaign' ORDER BY date");
    expect(mine[0].id).toBe(first);
    expect(mine[1].target_count).toBe(8);
    expect(mine[1].date).toBe('2027-02-02');
    await X.stRecPhaseRename(r.id, 'Workbook');
    expect(h.one("SELECT title FROM st_tasks WHERE kind = 'campaign' AND done_at = 0 LIMIT 1").title).toBe('8 problems, Workbook');
    const gone = await X.stRecPhaseRemove(r.id);
    expect(h.all("SELECT id FROM st_tasks WHERE kind = 'campaign'").map((t: Any) => t.id)).toEqual([first]);
    await gone.undo();
    expect(h.all("SELECT id FROM st_tasks WHERE kind = 'campaign'").length).toBe(mine.length);
  });

  it('refuses dates outside the plan, in words, and changes nothing', async () => {
    const { h, X, id } = await world();
    const n = open(h, id).length;
    expect((await X.stRecCampaignSave(id, { ...draft, end: '2027-03-01' }, '2027-01-04')).problem.field).toBe('end');
    expect((await X.stRecCampaignSave(id, { ...draft, name: ' ' }, '2027-01-04')).problem.field).toBe('name');
    expect(open(h, id).length).toBe(n);
  });

  it('a task\'s quiz is made once, opened again, and ticks its task with its minutes when it is finished', async () => {
    const { h, X, id } = await world();
    const t = await X.stRecTask(h.one("SELECT id FROM st_tasks WHERE plan_id = ? AND kind = 'problems' ORDER BY date LIMIT 1", id).id);
    const p = await X.stRecPlan(id);
    expect(await X.stTaskQuizOpen(t, p)).toBe(true);
    const s = await X.stQuizOfKey(`task:${t.id}`);
    expect(h.one('SELECT COUNT(*) AS n FROM st_session_items WHERE session_id = ?', s.id).n).toBe(t.count);
    await X.stTaskQuizOpen(t, p);
    expect(h.one('SELECT COUNT(*) AS n FROM st_sessions').n).toBe(1);
    expect(await X.stTaskQuizDone({ key: `task:${t.id}`, seconds: 25 * 60 + 10 })).toBe(true);
    expect(h.one('SELECT minutes_done, done_at > 0 AS done FROM st_tasks WHERE id = ?', t.id)).toEqual({ minutes_done: 25, done: 1 });
    expect(await X.stTaskQuizDone({ key: `task:${t.id}`, seconds: 60 })).toBe(false);
    // Ended with nothing answered, it ticks nothing, and Start begins it again.
    const u = await X.stRecTask(h.one("SELECT id FROM st_tasks WHERE plan_id = ? AND kind = 'problems' AND done_at = 0 ORDER BY date LIMIT 1", id).id);
    await X.stTaskQuizOpen(u, p);
    const first = await X.stQuizOfKey(`task:${u.id}`);
    h.sql.exec(`UPDATE st_sessions SET finished_at = 1 WHERE id = ${first.id}`);
    expect(await X.stTaskQuizDone({ key: `task:${u.id}`, seconds: 5, items: 0 })).toBe(false);
    await X.stTaskQuizOpen(u, p);
    expect((await X.stQuizOfKey(`task:${u.id}`)).id).not.toBe(first.id);
  });

  it('Replan lays what is left again, what he missed with it, every day inside its hours, and Undo puts all of it back', async () => {
    const { h, X, id } = await world();
    const today = '2027-01-08';
    h.sql.exec("UPDATE st_tasks SET done_at = 1, done_on = date WHERE date < '2027-01-06'");
    const before = h.all('SELECT * FROM st_tasks ORDER BY id');
    const missed = before.filter((t: Any) => t.date < today && !t.done_at);
    expect(missed.length).toBeGreaterThan(1);
    expect(await X.stRecReplanApply(id, today)).toBeGreaterThan(0);
    expect(h.all('SELECT id FROM st_tasks WHERE date < ? AND done_at = 0', today)).toEqual([]);
    // Not a page or a problem of what was left to learn is lost, or asked twice.
    const amount = (rows: Any[], kind: string, f: (t: Any) => number) => rows.filter((t: Any) => t.kind === kind && !t.done_at).reduce((n: number, t: Any) => n + f(t), 0);
    const after = h.all('SELECT * FROM st_tasks');
    for (const [kind, f] of [['read', (t: Any) => t.target_to - t.target_from + 1], ['problems', (t: Any) => t.target_count]] as [string, (t: Any) => number][]) expect(amount(after, kind, f), kind).toBe(amount(before, kind, f));
    expect(h.all('SELECT t.id FROM st_tasks t JOIN st_plan_phases p ON p.id = t.phase_id WHERE t.done_at = 0 AND t.date NOT BETWEEN p.start_date AND p.end_date')).toEqual([]);
    // What he ticked is untouched.
    expect(h.all('SELECT id, date FROM st_tasks WHERE done_at > 0 ORDER BY id')).toEqual(before.filter((t: Any) => t.done_at).map((t: Any) => ({ id: t.id, date: t.date })));
    for (const day of h.all("SELECT date, SUM(minutes_planned) AS m FROM st_tasks WHERE date >= ? AND kind <> 'exam' GROUP BY date", today)) {
      const wd = new Date(`${day.date}T12:00:00Z`).getUTCDay();
      expect(day.m, day.date).toBeLessThanOrEqual((wd === 6 ? 4 : wd === 0 ? 3 : 2) * 60 + 5);
    }
    await X.stRecReplanUndo(id);
    const strip = (r: Any) => ({ ...r, updated_at: 0 });
    expect(h.all('SELECT * FROM st_tasks ORDER BY id').map(strip)).toEqual(before.map(strip));
  });

  it('a break lays the plan again around it in one step, no question before its page, and Undo takes both back', async () => {
    const { h, X, id } = await world();
    const today = '2027-01-05';
    const strip = (r: Any) => ({ ...r, updated_at: 0 });
    const before = h.all('SELECT * FROM st_tasks ORDER BY id').map(strip);
    expect(await X.stRecBreakAdd(id, { name: 'Trip', start: '2027-01-13', end: '2027-01-17' }, { moves: true, today })).toBeGreaterThan(0);
    expect(h.all("SELECT title FROM st_tasks WHERE date BETWEEN '2027-01-13' AND '2027-01-17'")).toEqual([]);
    for (const p of h.all("SELECT DISTINCT paper_id AS id FROM st_tasks WHERE kind = 'read' AND done_at = 0")) {
      const first = (kind: string) => (h.one('SELECT MIN(date) AS d FROM st_tasks WHERE paper_id = ? AND kind = ? AND done_at = 0', p.id, kind) || {}).d;
      for (const kind of ['questions', 'problems']) if (first(kind)) expect(first(kind) >= first('read'), `${p.id} ${kind}`).toBe(true);
    }
    await X.stRecReplanUndo(id);
    expect(h.all('SELECT * FROM st_tasks ORDER BY id').map(strip)).toEqual(before);
    expect(h.all('SELECT id FROM st_plan_breaks')).toEqual([]);
  });

  it('a new exam date takes the practice exams with it, each once, none after the exam', async () => {
    const { h, X, id } = await world(2);
    const today = '2027-01-08';
    const names = () => h.all("SELECT title FROM st_tasks WHERE kind = 'exam' ORDER BY title").map((r: Any) => r.title);
    const was = names(); expect(was.length).toBeGreaterThan(0);
    for (const exam of ['2027-02-23', '2027-03-16']) {
      expect(await X.stRecPlanSet(id, { exam })).toBe('');
      await X.stRecReplanApply(id, today);
      expect(names()).toEqual(was);
      const last = h.one('SELECT MAX(date) AS d FROM st_tasks').d;
      expect(last < exam, exam).toBe(true);
      expect((Date.parse(exam) - Date.parse(last)) / 864e5, exam).toBeLessThanOrEqual(3);
      expect(h.one("SELECT end_date FROM st_plan_phases WHERE work = 'Practice Exams'").end_date).toBe(X.stPlanAddDays(exam, -1));
    }
  });

  it('a quiz he has begun is not laid again: Replan brings it to today, his answers with it', async () => {
    const { h, X, id } = await world();
    const today = '2027-01-08';
    const p = await X.stRecPlan(id);
    const t = await X.stRecTask(h.one("SELECT id FROM st_tasks WHERE plan_id = ? AND kind = 'problems' AND target_count > 1 AND date < ? ORDER BY date LIMIT 1", id, today).id);
    await X.stTaskQuizOpen(t, p);
    const quiz = await X.stQuizOfKey(`task:${t.id}`);
    h.sql.exec(`UPDATE st_session_items SET answered_at = 5 WHERE session_id = ${quiz.id} AND ord = (SELECT MIN(ord) FROM st_session_items WHERE session_id = ${quiz.id})`);
    const problems = () => h.one("SELECT SUM(target_count) AS n FROM st_tasks WHERE kind = 'problems'").n;
    const before = problems();
    await X.stRecReplanApply(id, today);
    expect(h.one('SELECT date FROM st_tasks WHERE id = ?', t.id)).toEqual({ date: today });
    expect((await X.stQuizOfKey(`task:${t.id}`)).id).toBe(quiz.id);
    expect(problems()).toBe(before);
    await X.stRecReplanUndo(id);
    expect(h.one('SELECT date FROM st_tasks WHERE id = ?', t.id)).toEqual({ date: t.date });
  });

  it('nothing is left to finish once the exam has come', async () => {
    const { X, id } = await world();
    expect((await X.stRecCarried(id, '2027-02-28')).length).toBeGreaterThan(0);
    expect(await X.stRecCarried(id, '2027-03-01')).toEqual([]);
  });

  it('a new plan takes the place of the running one: what Study knows is not asked again, his own tasks come along, and taking it back brings the old one', async () => {
    const { h, X, id } = await world();
    const today = '2027-01-08';
    await X.stRecBreakAdd(id, { name: 'Trip', start: '2027-01-30', end: '2027-02-02' });
    await X.stRecTaskAdd(id, '2027-01-20', { kind: 'other', title: 'Call the proctor', minutes: 10 });
    const before = await X.stRecPlanBefore(1, today);
    expect(before).toMatchObject({ id, exam: '2027-03-01', studyDays: week, start: today, timeOff: [{ name: 'Trip', start: '2027-01-30', end: '2027-02-02' }] });
    const next = await X.stNewPlanMake({ ...before, subjectId: 1 });
    await X.stRecPlanCarry(id, next);
    expect(h.all("SELECT title, placed_by FROM st_tasks WHERE plan_id = ? AND title = 'Call the proctor'", next)).toEqual([{ title: 'Call the proctor', placed_by: 'user' }]);
    expect((await X.stRecPlanBefore(1, today)).id).toBe(next);
    expect(await X.stRecPlanTakeBack(next)).toBe(true);
    expect((await X.stRecPlanBefore(1, today)).id).toBe(id);
  });
});
