// studyPlanRecord.test.ts — what Plan and New Plan write to Study's record
// (ext/study/src/21-record.js), through the generated main.js against SQLite
// with every migration: a plan made with its phases and tasks and no canvas
// page; a break added and removed; Day Off pressed and pressed again; a paper
// put on a day; Replan applied and undone exactly. No canvas database is read
// or written: the fake door counts its writes and they stay at none. `today`
// is handed in everywhere.

import { describe, it, expect } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

const TODAY = '2027-01-06';
const WEEK = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 3 };

function record() {
  const h = studyHarness(['__testables']);
  const T = h.S.__testables;
  h.sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (1, 'Exam 7', 1)").run();
  h.sql.prepare("INSERT INTO st_papers (id, subject_id, name, ord, guide_pages, created_at) VALUES (11, 1, 'Mack (1994)', 1, 30, 1), (12, 1, 'Venter (1998)', 2, 7, 1)").run();
  h.sql.prepare("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, 1, 'Spring', 1, '2027-01-04', '2027-02-01', 13, ?, 1)").run(JSON.stringify(WEEK));
  const add = (date: string, more: Record<string, unknown> = {}, by = 'study') => T.stRecTaskAdd(1, date, { title: 'Read Mack (1994)', kind: 'read', paperId: 11, minutes: 120, ...more }, { by });
  const placed = () => h.all('SELECT id, date, ord, placed_by, pinned, carried_from FROM st_tasks ORDER BY id');
  return { ...h, T, add, placed };
}

describe('New Plan in the record', () => {
  it('makes the plan, its phases and its tasks together, Study\'s and not pinned, and no canvas page', async () => {
    const { T, all, one, writes } = record();
    const plan = { subjectId: 1, name: '  Summer   Sitting ', start: '2027-03-01', exam: '2027-03-15', studyDays: { ...WEEK, Sun: 0 }, paperOrder: [11, 12] };
    const units = [{ id: 11, name: 'Mack (1994)', pages: 30 }, { id: 12, name: 'Venter (1998)', pages: 7 }];
    const phases = [{ name: 'My reading', start: plan.start, end: '2027-03-14', rule: { do: [{ what: 'read' }], how: 'paper' } }];
    const { tasks } = T.stNewPlanPreview({ ...plan, studyDays: WEEK, timeOff: [], phases }, { units, rows: [], exams: [] }, plan.start);
    const id = await T.stRecPlanCreate(plan, phases, tasks);
    expect(one('SELECT subject_id, name, page_id, plan_db, week_db, phases_db, days_db, start_date, exam_date, hours_week, study_days_json, paper_order_json FROM st_plans WHERE id = ?', id)).toEqual({ subject_id: 1, name: 'Summer Sitting', page_id: '', plan_db: '', week_db: '', phases_db: '', days_db: '', start_date: '2027-03-01', exam_date: '2027-03-15', hours_week: 13, study_days_json: JSON.stringify(WEEK), paper_order_json: '[11,12]' });
    expect(one('SELECT imported_at > 0 AS kept FROM st_plans WHERE id = ?', id).kept).toBe(1);
    const ph = all('SELECT id, name, rule_json, start_date, end_date, ord FROM st_plan_phases WHERE plan_id = ? ORDER BY ord', id);
    expect(ph.map((p: any) => [p.name, JSON.parse(p.rule_json).do])).toEqual([['My reading', [{ what: 'read' }]]]);
    const rows = all('SELECT date, kind, paper_id, target_from, target_to, minutes_planned, ord, placed_by, pinned, phase_id FROM st_tasks WHERE plan_id = ? ORDER BY date, ord', id);
    expect(rows.length).toBe(tasks.length);
    expect(rows.every((t: any) => t.placed_by === 'study' && t.pinned === 0)).toBe(true);
    expect(rows[0]).toMatchObject({ date: '2027-03-01', kind: 'read', paper_id: 11, target_from: 1, phase_id: ph[0].id });
    expect(new Set(rows.map((t: any) => t.phase_id))).toEqual(new Set(ph.map((p: any) => p.id)));
    expect(all("SELECT state FROM st_import WHERE key = ?", `plan:${id}`)).toEqual([{ state: 'done' }]);
    // Home and the column name it at once, and nothing went to the canvas.
    expect((await T.stRecPlans()).map((p: any) => p.id)).toContain(id);
    expect(T.stPlansAll().some((st: any) => st.plan.id === id && st.kept)).toBe(true);
    expect(writes).toEqual([]);
  });

  it('refuses a plan whose exam is not after its start, and writes nothing', async () => {
    const { T, one } = record();
    await expect(T.stRecPlanCreate({ subjectId: 1, name: 'X', start: '2027-03-01', exam: '2027-03-01', studyDays: WEEK })).rejects.toThrow(/exam date after its start/);
    expect(one('SELECT COUNT(*) AS n FROM st_plans').n).toBe(1);
  });
});

describe('a break', () => {
  it('is added as his and takes its days\' hours; removed, they are back; no task moves for it', async () => {
    const { T, add, placed, all } = record();
    await add('2027-01-11');
    const before = placed();
    const id = await T.stRecBreakAdd(1, { name: 'Okapi trip', start: '2027-01-11', end: '2027-01-13' });
    expect(all('SELECT name, start_date, end_date, source FROM st_plan_breaks')).toEqual([{ name: 'Okapi trip', start_date: '2027-01-11', end_date: '2027-01-13', source: 'user' }]);
    expect((await T.stRecDay(1, '2027-01-12'))).toMatchObject({ hours: 0, off: true, breakName: 'Okapi trip' });
    expect(placed()).toEqual(before);
    expect(await T.stRecBreakAdd(1, { name: 'Back to front', start: '2027-01-13', end: '2027-01-11' })).toBe(0);
    expect(all('SELECT COUNT(*) AS n FROM st_plan_breaks')[0].n).toBe(1);
    expect(await T.stRecBreakRemove(id)).toBe(true);
    expect((await T.stRecDay(1, '2027-01-12')).hours).toBe(2);
    expect(placed()).toEqual(before);
    expect(await T.stRecBreakRemove(id)).toBe(false);
  });
});

describe('Day Off', () => {
  it('takes a day off as his and gives its hours back when pressed again', async () => {
    const { T, all } = record();
    expect(await T.stRecDayOffToggle(1, '2027-01-09')).toMatchObject({ hours: 0, off: true, pinned: true });
    expect(all('SELECT date, hours, off, pinned FROM st_plan_days')).toEqual([{ date: '2027-01-09', hours: null, off: 1, pinned: 1 }]);
    expect(await T.stRecDayOffToggle(1, '2027-01-09')).toMatchObject({ hours: 3, off: false });
    expect(all('SELECT COUNT(*) AS n FROM st_plan_days')[0].n).toBe(0);
  });

  it('keeps the hours he set under the day off, and gives a day with none some when it is put on', async () => {
    const { T, all } = record();
    await T.stRecDaySet(1, '2027-01-08', { hours: 5 });
    await T.stRecDayOffToggle(1, '2027-01-08');
    expect((await T.stRecDay(1, '2027-01-08')).hours).toBe(0);
    expect((await T.stRecDayOffToggle(1, '2027-01-08')).hours).toBe(5);
    // Sunday has no hours by the week rule: Day Off pressed puts it on, at the hours handed in.
    expect(await T.stRecDayOffToggle(1, '2027-01-10', 1.5)).toMatchObject({ hours: 1.5, off: false, pinned: true });
    expect(await T.stRecDayOffToggle(1, '2027-01-10')).toMatchObject({ hours: 0, off: true });
    expect(all("SELECT hours, off FROM st_plan_days WHERE date = '2027-01-10'")).toEqual([{ hours: 1.5, off: 1 }]);
  });
});

describe('a paper put on a day', () => {
  it('names the paper on the day, brings its next work there as his, and can be taken off again', async () => {
    const { T, add, all } = record();
    const a = await add('2027-01-18', { paperId: 12, title: 'Read Venter (1998), pages 1 to 7', minutes: 60 });
    const b = await add('2027-01-19', { paperId: 11 });
    expect(await T.stRecPinPaper(1, '2027-01-14', 12, TODAY)).toEqual({ pinned: 0, moved: 1, added: 0 });
    expect(all("SELECT paper_id, pinned FROM st_plan_days WHERE date = '2027-01-14'")).toEqual([{ paper_id: 12, pinned: 1 }]);
    expect(all('SELECT id, date, placed_by, pinned, carried_from FROM st_tasks ORDER BY id')).toEqual([{ id: a.id, date: '2027-01-14', placed_by: 'user', pinned: 1, carried_from: '2027-01-18' }, { id: b.id, date: '2027-01-19', placed_by: 'study', pinned: 0, carried_from: '' }]);
    // With the paper's work already there: it is pinned where it is. With none anywhere: a task is made.
    expect(await T.stRecPinPaper(1, '2027-01-19', 11, TODAY)).toEqual({ pinned: 1, moved: 0, added: 0 });
    expect(await T.stRecPinPaper(1, '2027-01-21', 12, TODAY)).toEqual({ pinned: 0, moved: 0, added: 1 });
    expect(all("SELECT title, minutes_planned, placed_by, pinned FROM st_tasks WHERE date = '2027-01-21'")).toEqual([{ title: 'Work on Venter (1998)', minutes_planned: 120, placed_by: 'user', pinned: 1 }]);
    expect(await T.stRecPinPaper(1, '2027-01-21', 0, TODAY)).toEqual({ pinned: 0, moved: 0, added: 0 });
    expect(all("SELECT paper_id FROM st_plan_days WHERE date = '2027-01-21'")).toEqual([{ paper_id: 0 }]);
    expect(await T.stRecPinPaper(1, '2027-01-21', 999, TODAY)).toBe(null);
  });
});

describe('Replan in the record', () => {
  it('previews without writing, applies with what Undo needs, and Undo puts every task back exactly', async () => {
    const { T, add, placed, all } = record();
    await add('2027-01-11'); await add('2027-01-12'); await add('2027-01-13', {}, 'user'); await add('2027-01-14');
    await T.stRecBreakAdd(1, { name: 'Trip', start: '2027-01-11', end: '2027-01-13' });
    const before = placed();
    const p = await T.stRecReplanPreview(1, TODAY);
    expect(p.moves.map((m: any) => [m.from, m.to])).toEqual([['2027-01-11', '2027-01-14'], ['2027-01-12', '2027-01-15'], ['2027-01-14', '2027-01-16']]);
    expect(placed()).toEqual(before);
    expect(await T.stRecUndoOf(1)).toBe(null);
    expect(await T.stRecReplanApply(1, TODAY)).toBe(3);
    const after = placed();
    expect(after.map((t: any) => [t.date, t.placed_by, t.pinned])).toEqual([['2027-01-14', 'study', 0], ['2027-01-15', 'study', 0], ['2027-01-13', 'user', 1], ['2027-01-16', 'study', 0]]);
    expect(await T.stRecUndoOf(1)).toMatchObject({ label: 'Replan of 6 January', tasks: 3 });
    expect(all('SELECT COUNT(*) AS n FROM st_plan_undo')[0].n).toBe(1);
    expect(await T.stRecReplanUndo(1)).toBe(3);
    expect(placed()).toEqual(before);
    expect(await T.stRecUndoOf(1)).toBe(null);
    expect(await T.stRecReplanUndo(1)).toBe(null);
  });

  it('with nothing to move keeps nothing for Undo, and a second replan replaces what the first kept', async () => {
    const { T, add, all } = record();
    await add('2027-01-11');
    expect(await T.stRecReplanApply(1, TODAY)).toBe(0);
    expect(all('SELECT COUNT(*) AS n FROM st_plan_undo')[0].n).toBe(0);
    await T.stRecDayOffToggle(1, '2027-01-11');
    expect(await T.stRecReplanApply(1, TODAY)).toBe(1);
    await T.stRecDayOffToggle(1, '2027-01-12');
    expect(await T.stRecReplanApply(1, TODAY)).toBe(1);
    expect(all('SELECT COUNT(*) AS n FROM st_plan_undo')[0].n).toBe(1);
    // Undo of the second puts the task back on the 12th, where the second found it.
    await T.stRecReplanUndo(1);
    expect(all('SELECT date FROM st_tasks')).toEqual([{ date: '2027-01-12' }]);
  });

  it('leaves a task he moved after the replan where he put it when the replan is undone', async () => {
    const { T, add, all } = record();
    const a = await add('2027-01-11'); const b = await add('2027-01-12');
    await T.stRecBreakAdd(1, { start: '2027-01-11', end: '2027-01-12' });
    await T.stRecReplanApply(1, TODAY);
    await T.stRecTaskMove(a.id, '2027-01-20');
    expect(await T.stRecReplanUndo(1)).toBe(1);
    expect(all('SELECT id, date, placed_by FROM st_tasks ORDER BY id')).toEqual([{ id: a.id, date: '2027-01-20', placed_by: 'user' }, { id: b.id, date: '2027-01-12', placed_by: 'study' }]);
  });
});
