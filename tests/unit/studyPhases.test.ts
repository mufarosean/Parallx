/**
 * studyPhases.test.ts: a plan is the phases its person sets. Study names none;
 * it lays what each asks for on its days. The plan here is the owner's own,
 * from its file (fixtures/studyPlan.plan.json): six passes over the syllabus,
 * three versions of his hours, rest weekends and days for catching up.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { studyHarness } from './fixtures/studyDoor';

type Any = any;
const FILE = readFileSync(join(__dirname, 'fixtures/studyPlan.plan.json'), 'utf8');
const at = (d: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${d}T12:00:00`)); };
afterEach(() => { vi.useRealTimers(); });
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Fourteen papers, a cookbook of 5 problems each and a workbook of `book` each, questions, three practice exams. */
async function world({ book = 37, pages = 28, papers = 14 } = {}) {
  at('2027-01-02');
  const h = studyHarness(['__testables', 'stRecPlan', 'stRecPhasesSet', 'stRecPlanEdit', 'stRecPhaseRemove', 'stRecReplanApply', 'stRecReplanPreview', 'stRecReplanUndo', 'stRecTaskTick', 'stRecSoFar', 'stRecBreakAdd', 'stRecDaySet', 'stHomeCanOpen', 'stPlanWeekdaySet', 'stSaveSheetWork', 'stRecTaskMove', 'stRecTaskMoveBack', 'stRecTaskRemove', 'stRecTaskKeep', 'stRecTaskRestore', 'stRecSettingsKeep', 'stRecSettingsLay', 'stRecPlanSet', 'stRecCatchUp', 'stRecMoveRework', 'stRecAllTasks', 'stNewPlanMake', 'stNewPlanMaterial', 'stNewPlanPreview', 'stRecPlanCarry', 'stBankRows', 'stTaskQuizOf', 'stRecUndoOf', 'stRecTask']);
  const X: Any = { ...h.S, ...(h.S as Any).__testables };
  h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'E', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 8', 5, 1)");
  const add = (file: string, paper: number, n: number, more: Any = {}) => X.stAddProblems(Array.from({ length: n }, (_, k) => ({ title: `${file} ${paper}.${k}`, workbook: '{}', paperId: paper, source: 'rf', sourceUri: `/w/${file}.xlsx`, ...more })));
  for (let i = 1; i <= papers; i++) {
    h.sql.exec(`INSERT INTO st_papers (id, subject_id, name, ord, guide_pages, created_at) VALUES (${i}, 1, 'Paper${i} (2000)', ${i}, ${pages}, 1)`);
    await add('Cookbook', i, 5); if (book) await add('Problems Workbook', i, book);
    for (let k = 0; k < 20; k++) h.sql.exec(`INSERT INTO st_questions (bank_id, paper_id, format, stem, answer, created_at) VALUES (5, ${i}, 'short', 'Q${i}.${k}', 'a', 1)`);
  }
  for (let e = 1; e <= 3; e++) await add(`PE ${e}`, 0, 4, { source: 'exam', group: `pe${e}`, groupLabel: `Practice Exam ${e}` });
  const form = () => ({ subjectId: 1, ...X.stPlanFileRead(FILE, h.all('SELECT id, name FROM st_papers')).form });
  const tasks = (where = '1=1') => h.all(`SELECT * FROM st_tasks WHERE ${where} ORDER BY date, ord`);
  const phase = (name: string) => h.one('SELECT id FROM st_plan_phases WHERE name = ? ORDER BY id DESC', name).id;
  return { h, X, add, form, tasks, phase, make: (o: Any = {}) => X.stNewPlanMake({ ...form(), ...o }) as Promise<number> };
}

describe('his own plan, from its file', () => {
  it('is read whole: dates, hours in three versions, days off, catch-up days, six phases', async () => {
    const { form } = await world(); const f = form();
    expect([f.start, f.exam, f.version, f.versions.map((v: Any) => v.name)]).toEqual(['2027-01-04', '2027-04-20', 'Standard', ['Floor', 'Standard', 'Stretch']]);
    expect(f.phases.map((p: Any) => p.name)).toEqual(['Read only', 'Read and notes', 'Read, with the cookbook', 'Every problem, mixed', 'Hard ones and the sources', 'Practice exams and mixed quizzes']);
    expect(f.phases[2].rule).toEqual({ do: [{ what: 'read', minutes: 4 }, { what: 'problems', from: 'book:cookbook' }], how: 'paper' });
    expect([f.timeOff.length, f.catchUp.length]).toEqual([5, 4]);
  });

  it.each([['Floor', 357], ['Standard', 446], ['Stretch', 505]])('%s has the %i hours it was worked out to, and every one of its phases is laid', async (name, hours) => {
    const { X, form, h } = await world(); const f = form(); const v = f.versions.find((x: Any) => x.name === name);
    const w = X.stNewPlanPreview({ ...f, ...v }, await X.stNewPlanMaterial(1), '2027-01-04');
    expect(Math.round(w.spare.hours)).toBe(hours);
    expect(new Set(w.tasks.map((t: Any) => t.phase))).toEqual(new Set([0, 1, 2, 3, 4, 5]));
    for (const t of w.tasks) { const d = X.stDayEffective(w.plan, t.date); expect([t.date, d.hours > 0]).toEqual([t.date, true]); }
    void h;
  });

  it('what has a day only after its phase is over is said as late, what has none as over', async () => {
    const { X } = await world({ papers: 1 }); const p = [{ end: '2027-01-10' }]; const t = (date: string, minutes = 90) => ({ date, minutes, phase: 0 });
    expect([X.stFormFitWords({ tasks: [t('2027-01-09')], waiting: [] }, p), X.stFormFitWords({ tasks: [t('2027-01-12'), t('2027-01-13')], waiting: [] }, p), X.stFormFitWords({ tasks: [t('2027-01-12')], waiting: [t('', 600)] }, p)]).toEqual(['Fits', '3 h late', '10 h over']);
  });

  it('each phase holds its own work on its own days: a pass over every guide, again with notes, then the cookbook alone; the workbook is met in the fourth', async () => {
    const { X, h, make, tasks, phase } = await world(); const id = await make(); const plan = await X.stRecPlan(id);
    for (const [name, tag] of [['Read only', ''], ['Read and notes', 'notes'], ['Read, with the cookbook', '']]) {
      const pages = h.one("SELECT SUM(target_to - target_from + 1) AS n FROM st_tasks WHERE phase_id = ? AND kind = 'read' AND target_tag = ?", phase(name), tag).n; expect([name, pages]).toEqual([name, 14 * 28]);
    }
    expect(h.one("SELECT SUM(target_count) AS n FROM st_tasks WHERE kind = 'problems' AND target_tag = 'book:cookbook'").n).toBe(70);
    expect(h.one("SELECT SUM(target_count) AS n FROM st_tasks WHERE kind = 'problems' AND target_tag = 'book:workbook'").n).toBe(14 * 37);
    expect(tasks("kind = 'exam'").map((t) => t.title).sort()).toEqual([1, 2, 3].map((n) => `Practice exam: Practice Exam ${n}`));
    const spans = new Map(plan.phases.map((p: Any) => [p.id, p]));
    for (const t of tasks("date > ''")) expect([t.title, t.date >= (spans.get(t.phase_id) as Any).start]).toEqual([t.title, true]);
    // A phase's quiz is made of what the phase draws from.
    const rows = await X.stBankRows(1); const t = tasks("kind = 'problems' AND target_tag = 'book:cookbook'")[0];
    const ids = X.stTaskQuizOf(await X.stRecTask(t.id), { rows, phase: spans.get(t.phase_id) }).ids; expect(ids).toHaveLength(t.target_count);
    expect(new Set(ids.map((i: number) => rows.find((r: Any) => r.id === i).book))).toEqual(new Set(['Cookbook']));
  });

  it('rest weekends are empty, and a catch-up day has only what its phase had no room for', async () => {
    const { h, make, tasks, phase } = await world(); await make();
    for (const d of ['2027-01-29', '2027-01-30', '2027-01-31', '2027-02-20', '2027-03-21', '2027-04-03', '2027-04-19']) expect([d, tasks(`date = '${d}'`).length]).toEqual([d, 0]);
    expect(tasks("date = '2027-01-28'").every((t) => t.phase_id <= phase('Read and notes'))).toBe(true);
    const light = await world({ book: 5, pages: 10 }); await light.make();
    for (const d of ['2027-01-28', '2027-02-18', '2027-03-18', '2027-04-01']) expect([d, light.tasks(`date = '${d}'`).length]).toEqual([d, 0]);
    void h;
  });

  it('two weeks missed in the first phase: the other phases stay as they were, and what has no room waits by name', async () => {
    const { X, h, make, tasks, phase } = await world(); const id = await make(); const of = (name: string) => tasks(`phase_id = ${phase(name)} AND date >= '2027-02-22'`).filter((t) => t.kind !== 'read').map((t) => `${t.date} ${t.title}`);
    const before = of('Practice exams and mixed quizzes'); at('2027-01-18'); await X.stRecReplanApply(id, '2027-01-18');
    expect(of('Practice exams and mixed quizzes').filter((x) => /exam/.test(x))).toEqual(before.filter((x) => /exam/.test(x)));
    expect(tasks("date > '' AND date < '2027-01-18'")).toEqual([]);
    expect(h.one("SELECT SUM(target_to - target_from + 1) AS n FROM st_tasks WHERE phase_id = ? AND kind = 'read'", phase('Read only')).n).toBe(14 * 28);
  });

  it('written back to a file and read again it is the same plan', async () => {
    const { X, h, make, form } = await world(); const id = await make(); const papers = h.all('SELECT id, name FROM st_papers');
    const again = X.stPlanFileRead(X.stPlanFileWrite(await X.stRecPlan(id), papers), papers); const f = form();
    expect(again.notes).toEqual([]); const bare = (p: Any) => ({ ...p, rule: { ...p.rule, tail: undefined } });
    expect([again.form.phases.map(bare), again.form.versions, again.form.timeOff, again.form.catchUp, again.form.pace]).toEqual([f.phases.map(bare), f.versions, f.timeOff, f.catchUp, f.pace]);
  });
});

it('in a pass over the papers, Papers counts that pass: the one before it does not make them done, nor the ones after it undone', async () => {
  const { X, make, tasks } = await world({ papers: 2, book: 0 }); const phases = [['One', '2027-01-04', '2027-01-10'], ['Two', '2027-01-11', '2027-01-17']].map(([name, start, end]) => ({ id: 0, name, start, end, rule: { do: [{ what: 'read' }], how: 'paper' } }));
  const id = await make({ phases }); for (const t of tasks("date < '2027-01-11'")) { at(t.date); await X.stRecTaskTick(t.id, { today: t.date, minutes: 60 }); }
  at('2027-01-10'); expect((await X.stRecSoFar(id)).papersDone).toBe(2); at('2027-01-11'); expect((await X.stRecSoFar(id)).papersDone).toBe(0);
});

describe('a plan file', () => {
  it('that is not one is said in words; work and papers it does not know are named and left out', async () => {
    const { X } = await world({ papers: 2 }); const papers = [{ id: 1, name: 'Paper1 (2000)' }];
    expect(X.stPlanFileRead('{ nope').problem).toMatch(/could not be read/); expect(X.stPlanFileRead('{"a":1}').problem).toMatch(/not a plan file/);
    const r = X.stPlanFileRead(JSON.stringify({ phases: [{ name: 'A', from: '2027-01-04', to: '2027-01-10', work: ['read', 'juggle'], papers: ['Paper1 (2000)', 'Nobody (1900)'] }] }), papers);
    expect(r.notes).toEqual(['A: "juggle" is not work Study knows.', 'Nobody (1900) is not among the papers.']); expect(r.form.phases[0].rule).toEqual({ do: [{ what: 'read' }], how: 'paper', papers: [1] });
  });
  it('says a part of the problems as a person would', async () => {
    const { X } = await world({ papers: 1 }); const from = (w: string) => X.stPlanFileRead(JSON.stringify({ phases: [{ name: 'A', work: [{ do: 'problems', from: w }] }] })).form.phases[0].rule.do[0].from;
    expect(['hard', 'new', 'starred', 'due', 'tag: reserving', 'cookbook'].map(from)).toEqual(['result:poor', 'result:rest', 'starred', 'result:due', 'tag:reserving', 'book:cookbook']);
  });
});

describe('the phases are theirs', () => {
  const phases = (...l: Any[]) => l.map(([name, start, end, what, how = 'paper', more = {}]) => ({ id: 0, name, start, end, rule: { do: [].concat(what).map((w: Any) => (typeof w === 'string' ? { what: w } : w)), how, ...more } }));
  it('a plan of one phase, or of a dozen, or with a phase inside another, is laid as it is; a day outside every phase is left alone', async () => {
    const { X, make, tasks } = await world({ papers: 3, book: 6 });
    await make({ phases: phases(['Only', '2027-01-04', '2027-04-19', ['read', 'problems']]) }); expect(tasks("date > ''").length).toBeGreaterThan(5);
    const b = await make({ phases: phases(['Long', '2027-01-04', '2027-02-28', 'read'], ['Within', '2027-01-10', '2027-01-16', [{ what: 'questions' }], 'mixed']) });
    expect(tasks(`plan_id = ${b} AND kind = 'questions' AND (date < '2027-01-10' OR date > '2027-01-16')`)).toEqual([]); expect(tasks(`plan_id = ${b} AND date > '2027-02-28'`)).toEqual([]);
    expect(X.stPhasesCan(await X.stRecPlan(b), '2027-01-04')).toBe(true);
  });
  it('a phase can be of some papers, at so many a day, and as long a problem as they say', async () => {
    const { make, tasks } = await world({ papers: 4, book: 10 });
    await make({ phases: phases(['Two papers', '2027-01-04', '2027-02-14', [{ what: 'problems', minutes: 20 }], 'mixed', { papers: [2, 3], perDay: 3 }]) });
    const t = tasks("kind = 'problems' AND date > ''"); expect(t.every((x) => x.target_count <= 3 && x.minutes_planned === x.target_count * 20)).toBe(true); expect(t.reduce((a, x) => a + x.target_count, 0)).toBe(30);
  });
  it('coverage quizzes are as long as the days hold, and together go over every problem once', async () => {
    const { make, tasks } = await world({ papers: 2, book: 15 }); const quizzes = async (hours: number) => { const id = await make({ timeOff: [], catchUp: [], hoursFrom: [], versions: [], studyDays: Object.fromEntries(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => [d, hours])), phases: phases(['Q', '2027-02-01', '2027-02-14', 'quizzes', 'mixed']) }); return tasks(`plan_id = ${id} AND kind = 'quiz'`); };
    for (const [hours, n, size] of [[1, 7, 6], [2, 4, 10], [5, 2, 20]]) { const q = await quizzes(hours); expect([q.length, Math.max(...q.map((t) => t.target_count)), q.every((t) => t.date && t.minutes_planned <= hours * 60 + 5)]).toEqual([n, size, true]); expect(q.reduce((a, t) => a + t.target_count, 0)).toBeGreaterThanOrEqual(40); }
  });
  it('changed while it runs, a phase asks only for what is not done of it; one Undo puts back the phases and every task', async () => {
    const { X, h, make, tasks } = await world({ papers: 3, book: 6 }); const id = await make({ phases: phases(['A', '2027-01-04', '2027-01-31', ['read', 'problems']]) });
    for (const t of tasks("date <= '2027-01-06'")) { at(t.date); await X.stRecTaskTick(t.id, { today: t.date, minutes: 30 }); }
    at('2027-01-07'); const done = h.one("SELECT SUM(target_count) AS n FROM st_tasks WHERE done_at > 0 AND kind = 'problems'").n || 0; const state = () => JSON.stringify([h.all('SELECT * FROM st_plan_phases'), h.all('SELECT * FROM st_tasks ORDER BY id').map((t) => ({ ...t, updated_at: 0 }))]); const was = state();
    const p = (await X.stRecPlan(id)).phases[0];
    const r = await X.stRecPhasesSet(id, [{ ...p, end: '2027-02-20', rule: { ...p.rule, do: [{ what: 'problems' }] } }, ...phases(['B', '2027-02-21', '2027-03-10', 'questions', 'mixed'])], { today: '2027-01-07' });
    expect(r.problem).toBeUndefined(); expect(h.one("SELECT SUM(target_count) AS n FROM st_tasks WHERE kind = 'problems'").n).toBe(33); expect(tasks("done_at = 0 AND kind = 'read'")).toEqual([]); expect(done).toBeGreaterThanOrEqual(0);
    await X.stRecReplanUndo(id); expect(state()).toBe(was);
  });
  it('what is wrong with one is said with its name, and nothing is changed', async () => {
    const { X, h, make } = await world({ papers: 1 }); const id = await make({ phases: phases(['A', '2027-01-04', '2027-01-31', 'read']) }); const was = JSON.stringify(h.all('SELECT * FROM st_tasks')); const p = (await X.stRecPlan(id)).phases[0];
    for (const [d, words] of [[{ name: ' ' }, /name/], [{ end: '2027-01-01' }, /A: its last day is before its first/], [{ end: '2027-09-01' }, /before the exam/], [{ rule: { do: [] } }, /what you work on/]] as Any) expect((await X.stRecPhasesSet(id, [{ ...p, ...d }])).problem.words).toMatch(words);
    expect(JSON.stringify(h.all('SELECT * FROM st_tasks'))).toBe(was);
  });
  it('a task taken away is not asked for again, and put back it is', async () => {
    const { X, h, make, tasks } = await world({ papers: 2, book: 0 }); const id = await make({ phases: phases(['A', '2027-01-04', '2027-01-31', 'read']) }); const pages = () => h.one("SELECT SUM(target_to - target_from + 1) AS n FROM st_tasks WHERE kind = 'read'").n;
    const t = tasks()[0]; const n = t.target_to - t.target_from + 1; const kept = await X.stRecTaskKeep(t.id); await X.stRecTaskRemove(t.id); await X.stRecReplanApply(id, '2027-01-04'); expect(pages()).toBe(56 - n);
    await X.stRecTaskRestore(kept); await X.stRecReplanApply(id, '2027-01-04'); expect(pages()).toBe(56);
  });
  it('a lump that had no day, put on one, gives it what the day holds and goes on waiting for the rest; Undo makes it one again', async () => {
    const { X, h, make, tasks } = await world({ papers: 2, book: 60 }); await make({ catchUp: [], hoursFrom: [], studyDays: { Mon: 2, Tue: 2 }, phases: phases(['A', '2027-01-04', '2027-01-12', [{ what: 'problems', from: 'book:workbook' }], 'mixed']), exam: '2027-01-15', timeOff: [] });
    const lump = tasks("date = ''")[0]; expect(lump.target_count).toBeGreaterThan(50); const sum = () => h.one("SELECT SUM(target_count) AS n FROM st_tasks").n; const all = sum(); const row = () => ({ ...h.one('SELECT * FROM st_tasks WHERE id = ?', lump.id), updated_at: 0 }); const was = row();
    await X.stRecTaskMove(lump.id, '2027-01-13'); expect(row()).toMatchObject({ date: '2027-01-13', target_count: 4, minutes_planned: 60 }); expect([sum(), tasks("date = ''")[0].target_count]).toEqual([all, lump.target_count - 4]);
    await X.stRecTaskMoveBack({ ...was }); expect([sum(), row()]).toEqual([all, was]);
  });
  it('a workbook brought in later is in the phases that ask for it, at the next Replan', async () => {
    const { X, h, add, make } = await world({ papers: 2, book: 0 }); const id = await make({ phases: phases(['A', '2027-01-04', '2027-01-31', 'read'], ['B', '2027-02-01', '2027-03-20', [{ what: 'problems', from: 'book:workbook' }], 'mixed']) });
    expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE kind = 'problems'").n).toBe(0); await add('Problems Workbook', 1, 25); await X.stRecReplanApply(id, '2027-01-04');
    expect(h.one("SELECT SUM(target_count) AS n, MIN(date) AS d FROM st_tasks WHERE kind = 'problems'")).toMatchObject({ n: 25, d: '2027-02-01' });
  });
  it('a new plan over a running one does not ask again for what is done of a phase of the same name', async () => {
    const { X, h, make, tasks } = await world({ papers: 3, book: 0 }); const a = await make({ phases: phases(['Read', '2027-01-04', '2027-01-31', 'read']) });
    const t = tasks()[0]; at('2027-01-04'); await X.stRecTaskTick(t.id, { today: '2027-01-04', minutes: 30 }); const b = await make({ name: 'Again', start: '2027-01-05', phases: phases(['Read', '2027-01-05', '2027-01-31', 'read']) }); await X.stRecPlanCarry(a, b);
    expect(h.one("SELECT SUM(target_to - target_from + 1) AS n FROM st_tasks WHERE plan_id = ? AND kind = 'read'", b).n).toBe(84 - (t.target_to - t.target_from + 1));
  });
});

describe('the exam moved, and days kept', () => {
  it('put off a week, the phase that runs up to the exam runs up to it still, no day of it empty; Undo brings back the date, the phase and the day off before it', async () => {
    const { X, h, make, tasks } = await world(); const id = await make(); at('2027-04-12');
    for (const t of tasks("date < '2027-04-12' AND date > ''")) await X.stRecTaskTick(t.id, { today: t.date, minutes: t.minutes_planned });
    const state = () => JSON.stringify([h.all('SELECT * FROM st_plan_phases'), h.all('SELECT * FROM st_plan_breaks ORDER BY id'), h.all('SELECT exam_date FROM st_plans'), h.all('SELECT * FROM st_tasks ORDER BY id').map((t) => ({ ...t, updated_at: 0 }))]); const was = state(); const kept = await X.stRecSettingsKeep(id);
    expect(await X.stRecPlanSet(id, { exam: '2027-04-27' })).toBe(''); expect(await X.stRecSettingsLay(id, kept, '2027-04-12')).toMatchObject({ exam: true });
    const plan = await X.stRecPlan(id); expect(plan.phases.at(-1).end).toBe('2027-04-25'); expect(plan.breaks.at(-1)).toMatchObject({ start: '2027-04-26', end: '2027-04-26' });
    for (let d = '2027-04-12'; d < '2027-04-26'; d = plus(d, 1)) if (X.stDayEffective(plan, d).hours) expect([d, tasks(`date = '${d}' AND done_at = 0`).length > 0]).toEqual([d, true]);
    await X.stRecReplanUndo(id); expect(state()).toBe(was);
  });
  it('a day kept for catching up gives its work to the phase\'s other days, and takes what was missed', async () => {
    const { X, make, tasks } = await world({ papers: 3, book: 0 }); const id = await make({ catchUp: [], phases: [{ id: 0, name: 'Read', start: '2027-01-04', end: '2027-01-10', rule: { do: [{ what: 'read' }], how: 'paper' } }] });
    await X.stRecCatchUp(id, '2027-01-07', true); await X.stRecReplanApply(id, '2027-01-04'); expect(tasks("date = '2027-01-07'")).toEqual([]);
    at('2027-01-07'); await X.stRecReplanApply(id, '2027-01-07'); expect(tasks("date = '2027-01-07'").length).toBeGreaterThan(0);
  });
});

describe('what a closer look found', () => {
  const read = (more: Any = {}) => ({ id: 0, name: 'Read', start: '2027-01-04', end: '2027-01-24', rule: { do: [{ what: 'read' }], how: 'paper' }, ...more });
  const problems = (from = '', more: Any = {}) => ({ id: 0, name: 'Problems', start: '2027-01-04', end: '2027-01-31', rule: { do: [{ what: 'problems', from }], how: 'mixed' }, ...more });
  const plain = { catchUp: [], timeOff: [], hoursFrom: [], versions: [], version: '', studyDays: { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Sat: 3 } };
  it('the plan\'s own file put back into it asks for nothing that is done', async () => {
    const { X, h, make, tasks } = await world({ papers: 1, book: 0, pages: 40 }); const id = await make({ ...plain, phases: [read()] }); const t = tasks()[0]; at(t.date); await X.stRecTaskTick(t.id, { today: t.date, minutes: 60 });
    const papers = h.all('SELECT id, name FROM st_papers'); const f = X.stPlanFileRead(X.stPlanFileWrite(await X.stRecPlan(id), papers), papers).form; expect((await X.stRecPlanEdit(id, f, t.date)).problem).toBeUndefined();
    expect(h.one("SELECT SUM(target_to - target_from + 1) AS n FROM st_tasks WHERE kind = 'read'").n).toBe(40); expect(h.one('SELECT COUNT(*) AS n FROM st_plan_phases').n).toBe(1);
  });
  it('problems never tried are the ones not tried yet: none is lost when some are', async () => {
    const { X, h, make, tasks } = await world({ papers: 1, book: 35 }); const id = await make({ ...plain, phases: [problems('result:rest')] }); const t = tasks("date > ''")[0]; at(t.date);
    const ids = X.stTaskQuizOf(await X.stRecTask(t.id), { rows: await X.stBankRows(1), phase: (await X.stRecPlan(id)).phases[0] }).ids; for (const q of ids) await X.stSaveSheetWork(q, { work: '{"a":1}', worked: true, rating: 'easy', seconds: 60 });
    await X.stRecTaskTick(t.id, { today: t.date, minutes: 60 }); await X.stRecReplanApply(id, t.date); const left = (await X.stBankRows(1)).filter((r: Any) => r.kind === 'problem' && !r.exam && r.state === 'rest').length;
    expect(left).toBe(40 - ids.length); expect(h.one("SELECT SUM(target_count) AS n FROM st_tasks WHERE kind = 'problems' AND done_at = 0").n).toBe(left);
  });
  it('flashcards gone through in mixed practice are done', async () => {
    const { X } = await world({ papers: 1 }); const phase = { id: 1, rule: { do: [{ what: 'cards' }], how: 'mixed' } }; const units = [{ id: 1, name: 'A', cards: 5 }, { id: 2, name: 'B', cards: 5 }];
    expect(X.stPhaseLoad(phase, { units, rows: [], exams: [] }).atoms).toHaveLength(2); expect(X.stPhaseLoad(phase, { units, rows: [], exams: [] }, [{ kind: 'cards', paperId: 0, count: 2, doneAt: 1 }]).atoms).toHaveLength(0);
  });
  it('one phase taken off leaves the others as they are, one with no work and one past a nearer exam too', async () => {
    const { X, h, make } = await world({ papers: 1, book: 5 }); const id = await make({ ...plain, phases: [read(), problems('', { start: '2027-02-01', end: '2027-02-20' })] });
    h.sql.exec(`INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord, rule_json) VALUES (${id}, 'Old', 'Other', '2027-01-04', '2027-02-25', 0, 9, '')`); await X.stRecPlanSet(id, { exam: '2027-02-10' });
    expect(await X.stRecPhaseRemove(h.one("SELECT id FROM st_plan_phases WHERE name = 'Read'").id)).toMatchObject({ name: 'Read' }); expect(h.all('SELECT name FROM st_plan_phases ORDER BY name').map((p) => p.name)).toEqual(['Old', 'Problems']);
  });
  it('Undo of the settings keeps the time off and the hours he gave days since', async () => {
    const { X, h, make } = await world({ papers: 1, book: 0 }); const id = await make({ ...plain, phases: [read()] }); const p = await X.stRecPlan(id);
    await X.stRecPlanEdit(id, { ...p, studyDays: { Mon: 4 }, timeOff: [], catchUp: [], phases: p.phases }, '2027-01-04'); await X.stRecBreakAdd(id, { name: 'Trip', start: '2027-04-01', end: '2027-04-03' }); await X.stRecDaySet(id, '2027-04-08', { hours: 1 });
    await X.stRecReplanUndo(id); const q = await X.stRecPlan(id); expect([q.studyDays.Tue, q.breaks.map((b: Any) => b.name), q.days.get('2027-04-08')?.hours]).toEqual([2, ['Trip'], 1]);
  });
  it('a new plan has the catch-up days its form says, with the hours he had given days', async () => {
    const { X, make } = await world({ papers: 1, book: 0 }); const a = await make({ ...plain, catchUp: ['2027-01-06'], phases: [read()] }); await X.stRecDaySet(a, '2027-01-12', { hours: 3 });
    const b = await make({ ...plain, catchUp: ['2027-01-12'], phases: [read()] }); await X.stRecPlanCarry(a, b); const d = (await X.stRecPlan(b)).days;
    expect([!!d.get('2027-01-06')?.catchUp, d.get('2027-01-12')?.catchUp, d.get('2027-01-12')?.hours]).toEqual([false, true, 3]);
  });
  it('the hours of a weekday are changed in the hours in force and after, in its version too', async () => {
    const { X, h, make } = await world({ papers: 1, book: 0 }); const id = await make(); at('2027-02-16'); const plan = await X.stRecPlan(id); expect(X.stDayEffective(plan, '2027-02-22').hours).toBe(6);
    expect(await X.stRecPlanSet(id, X.stPlanWeekdaySet(plan, 'Mon', 1, '2027-02-16'))).toBe(''); const q = await X.stRecPlan(id);
    expect(['2027-02-01', '2027-02-22', '2027-04-12'].map((d) => X.stDayEffective(q, d).hours)).toEqual([5, 1, 1]); expect(q.versions.find((v: Any) => v.name === 'Standard').hoursFrom).toEqual(q.hoursFrom); void h;
  });
  it('a source to read opens the source, and can without a guide', async () => {
    const { X } = await world({ papers: 1 }); const t = { kind: 'read', tag: 'source' }; expect([X.stHomeCanOpen(t, { source: true }), X.stHomeCanOpen(t, { guide: true }), X.stHomeCanOpen({ kind: 'read', tag: 'notes' }, { guide: true })]).toEqual([true, false, true]);
  });
});

describe('dates that fit', () => {
  it('give every phase the same share of time for its work, in order, to the day before the exam, an exam\'s phase with days to sit them', async () => {
    const { X, form } = await world(); const f = form(); const m = await X.stNewPlanMaterial(1); const plan = X.stFormPlan(f); const dates = X.stPhaseDates(plan, f.phases, m, f.pace);
    expect(dates[0].start).toBe('2027-01-04'); expect(dates.at(-1).end).toBe('2027-04-19'); for (let i = 1; i < dates.length; i++) expect(dates[i].start).toBe(plus(dates[i - 1].end, 1));
    const fit = (p: Any[]) => X.stPhaseLay(plan, p.map((x, i) => ({ ...x, id: i + 1 })), { ...m }).fit.map((x: Any) => x.need / x.have); const worst = (l: number[]) => Math.max(...l);
    expect(worst(fit(f.phases.map((p: Any, i: number) => ({ ...p, ...dates[i] }))))).toBeLessThan(worst(fit(f.phases)));
  });
});

describe('a plan made before phases were his to set', () => {
  it('keeps its phases, each with the work it had as its own to change; what is done stays, and it can be laid again', async () => {
    const { DatabaseSync } = await import('node:sqlite'); const { readdirSync } = await import('node:fs'); const dir = join(__dirname, '../../ext/study/db/migrations');
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort(); const last = files.findIndex((f) => f.startsWith('study_023')); const db = new DatabaseSync(':memory:');
    for (const f of files.slice(0, last)) db.exec(readFileSync(join(dir, f), 'utf8'));
    db.exec(`INSERT INTO st_subjects (id, name, created_at) VALUES (1, 'E', 1);
      INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, study_days_json, imported_at) VALUES (1, 1, 'Old', 1, '2027-01-04', '2027-03-01', '{"Mon":2}', 1);
      INSERT INTO st_plan_phases (id, plan_id, name, work, start_date, end_date, ord) VALUES (1, 1, 'Learn the papers', 'Learn', '2027-01-04', '2027-01-31', 0), (2, 1, 'Everything, mixed', 'Mixed', '2027-02-01', '2027-02-14', 1), (3, 1, 'Practice exams', 'Practice Exams', '2027-02-15', '2027-02-28', 2), (4, 1, 'Mine', 'Read', '2027-01-04', '2027-01-05', 3);
      INSERT INTO st_tasks (plan_id, date, kind, title, phase_id, done_at, placed_by, updated_at) VALUES (1, '2027-01-04', 'read', 'Read A', 1, 5, 'study', 1), (1, '2027-01-11', 'read', 'Read B', 1, 0, 'study', 1);
      INSERT INTO st_plan_phases (id, plan_id, name, work, start_date, end_date, ord, pick_json, per_day) VALUES (5, 1, 'Cook', 'Campaign', '2027-01-11', '2027-01-20', 4, '{"kind":"problem","from":"source:rf","paperId":0}', 4);
      INSERT INTO st_tasks (plan_id, date, kind, title, target_count, phase_id, done_at, placed_by, pinned, updated_at) VALUES (1, '2027-01-11', 'campaign', '4 problems, Cook', 4, 5, 7, 'study', 1, 1);`);
    db.exec(readFileSync(join(dir, files[last]), 'utf8'));
    const rules = db.prepare('SELECT name, rule_json AS r FROM st_plan_phases ORDER BY id').all() as Any[]; const { X } = await world({ papers: 1, book: 0 });
    for (const p of rules.slice(0, 3)) expect([p.name, X.stPhaseRuleOf(JSON.parse(p.r)) !== null]).toEqual([p.name, true]);
    expect(db.prepare('SELECT title, done_at FROM st_tasks ORDER BY id').all().map((t: Any) => t.title)).toEqual(['Read A', 'Read B', '4 problems, Cook']);
    // A campaign's work that is done counts for its phase; the phase that runs up to the exam says so.
    expect(db.prepare('SELECT kind, target_tag FROM st_tasks WHERE phase_id = 5').get()).toEqual({ kind: 'problems', target_tag: 'source:rf' }); expect(JSON.parse(rules[2].r).tail).toBe(1); expect(JSON.parse(rules[0].r).tail).toBeUndefined(); db.close();
  });
});
