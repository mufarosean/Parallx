// studyRecord.test.ts — Study's own record (ext/study/src/21-record.js),
// through the generated main.js against SQLite with every migration. No
// canvas database is read or written here: the fake door counts its writes
// and they stay at none.
//
// What is held here: a task added, changed, ticked and unticked with its
// minutes in the work log; reordered; moved to another day as his (pinned,
// carried_from); the tasks carried from the days before; a day he set over
// the week rule; papers taken in once and only what differs written; "so
// far" and the hours of the week. `today` is handed in everywhere.

import { describe, it, expect } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

const NAMES = ['__testables'];

function record() {
  const h = studyHarness(NAMES);
  const T = h.S.__testables;
  h.sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (1, 'Exam 7', 1)").run();
  h.sql.prepare("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, 1, 'Spring', 1, '2027-01-04', '2027-02-01', 12, ?, 1)").run(JSON.stringify({ Mon: 3, Tue: 3, Wed: 3, Thu: 3 }));
  const events: string[] = [];
  T.onRecordChanged((what: string) => events.push(what));
  return { ...h, T, events };
}

describe('a task', () => {
  it('is added last in its day as his, and its words, kind and minutes change', async () => {
    const { T, events, all } = record();
    const a = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Read Mack (1994), pages 1 to 9', kind: 'read', paperId: 3, minutes: 40, from: 1, to: 9 });
    const b = await T.stRecTaskAdd(1, '2027-01-05', { title: ' Call the tutor ', kind: 'no such kind' });
    expect([a.ord, a.placedBy, a.pinned, a.kind, a.paperId, a.minutesPlanned, a.from, a.to]).toEqual([1, 'user', true, 'read', 3, 40, 1, 9]);
    expect([b.ord, b.title, b.kind]).toEqual([2, 'Call the tutor', 'other']);
    expect(await T.stRecTaskAdd(1, '2027-01-05', { title: '  ' })).toBe(null);
    expect(await T.stRecTaskAdd(1, 'not a date', { title: 'x' })).toBe(null);
    const c = await T.stRecTaskUpdate(b.id, { title: 'Call the tutor at noon', kind: 'notes', minutes: 15 });
    expect([c.title, c.kind, c.minutesPlanned, c.minutesDone]).toEqual(['Call the tutor at noon', 'notes', 15, null]);
    expect((await T.stRecTasks(1, '2027-01-05')).map((t: any) => t.id)).toEqual([a.id, b.id]);
    expect(all('SELECT COUNT(*) AS n FROM st_work_log')[0].n).toBe(0);
    expect(events).toEqual(['tasks', 'tasks', 'tasks']);
    // A task the plan places is not pinned.
    const s = await T.stRecTaskAdd(1, '2027-01-06', { title: 'Read Venter (1998)', kind: 'read' }, { by: 'study' });
    expect([s.placedBy, s.pinned]).toEqual(['study', false]);
  });

  it('ticked has its minutes in the work log on the day it was ticked; unticked, the row is gone', async () => {
    const { T, all, one, writes } = record();
    const a = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Read Mack (1994), pages 1 to 9', kind: 'read', paperId: 3, minutes: 40 });
    const done = await T.stRecTaskTick(a.id, { today: '2027-01-06' });
    expect([done.doneAt > 0, done.doneOn, done.minutesDone]).toEqual([true, '2027-01-06', 40]);
    expect(all('SELECT subject_id, paper_id, day, source, slot, kind, tool, minutes, his FROM st_work_log')).toEqual([{ subject_id: 1, paper_id: 3, day: '2027-01-06', source: 'study:tasks', slot: `task:${a.id}`, kind: 'Reading', tool: 'Study', minutes: 40, his: 0 }]);
    // Ticked again: nothing changes. Its minutes changed: the row follows.
    await T.stRecTaskTick(a.id, { today: '2027-01-09' });
    expect(one('SELECT done_on FROM st_tasks WHERE id = ?', a.id).done_on).toBe('2027-01-06');
    await T.stRecTaskUpdate(a.id, { minutes: 55 });
    expect(all('SELECT day, minutes FROM st_work_log')).toEqual([{ day: '2027-01-06', minutes: 55 }]);
    expect(one('SELECT minutes_planned, minutes_done FROM st_tasks WHERE id = ?', a.id)).toEqual({ minutes_planned: 40, minutes_done: 55 });
    const off = await T.stRecTaskUntick(a.id);
    expect([off.doneAt, off.doneOn, off.minutesDone]).toEqual([0, '', null]);
    expect(all('SELECT * FROM st_work_log')).toEqual([]);
    // Toggle ticks and unticks; the minutes given with a tick are what it took.
    expect((await T.stRecTaskToggle(a.id, { today: '2027-01-07' })).doneOn).toBe('2027-01-07');
    expect((await T.stRecTaskToggle(a.id, { today: '2027-01-07' })).doneAt).toBe(0);
    expect((await T.stRecTaskTick(a.id, { today: '2027-01-07', minutes: 25 })).minutesDone).toBe(25);
    // The old tick table is not written, and no canvas database is.
    expect(one('SELECT COUNT(*) AS n FROM st_task_marks').n).toBe(0);
    expect(writes).toEqual([]);
  });

  it('whose log row he changed keeps that row over an untick, and a new tick makes no second one', async () => {
    const { T, all } = record();
    const a = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Notes on Mack (1994)', kind: 'notes', minutes: 20 });
    await T.stRecTaskTick(a.id, { today: '2027-01-05' });
    const row = (await T.stRecLog(1))[0];
    await T.stRecLogSetMinutes(row.id, 90);
    await T.stRecTaskUntick(a.id);
    expect(all('SELECT minutes, his FROM st_work_log')).toEqual([{ minutes: 90, his: 1 }]);
    await T.stRecTaskTick(a.id, { today: '2027-01-06' });
    expect(all('SELECT day, minutes, his FROM st_work_log')).toEqual([{ day: '2027-01-05', minutes: 90, his: 1 }]);
  });

  it('is put at another place in its day, by a place or one step, and that order is his', async () => {
    const { T } = record();
    const ids: number[] = [];
    for (const title of ['One', 'Two', 'Three']) ids.push((await T.stRecTaskAdd(1, '2027-01-05', { title }, { by: 'study' })).id);
    const order = async () => (await T.stRecTasks(1, '2027-01-05')).map((t: any) => t.title);
    expect(await T.stRecTaskReorder(ids[2], 0)).toBe(true);
    expect(await order()).toEqual(['Three', 'One', 'Two']);
    expect(await T.stRecTaskMoveBy(ids[2], -1)).toBe(false); // already first
    expect(await T.stRecTaskMoveBy(ids[0], 1)).toBe(true);
    expect(await order()).toEqual(['Three', 'Two', 'One']);
    expect(await T.stRecTaskMoveBy(ids[0], 1)).toBe(false); // already last
    expect(await T.stRecTaskReorder(ids[0], 2)).toBe(false); // where it is
    const moved = await T.stRecTask(ids[2]);
    expect([moved.placedBy, moved.pinned]).toEqual(['user', true]);
    expect((await T.stRecTask(ids[1])).pinned).toBe(false);
  });

  it('moved to another day is his there: pinned, last in that day, the day it came from kept', async () => {
    const { T } = record();
    const a = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Read Mack (1994)', kind: 'read' }, { by: 'study' });
    await T.stRecTaskAdd(1, '2027-01-07', { title: 'There already' }, { by: 'study' });
    const m = await T.stRecTaskMove(a.id, '2027-01-07');
    expect([m.date, m.placedBy, m.pinned, m.carriedFrom, m.ord]).toEqual(['2027-01-07', 'user', true, '2027-01-05', 2]);
    expect((await T.stRecTasks(1, '2027-01-05')).length).toBe(0);
    // Moved on: the day it was first on stays. Moved back there: not carried from anywhere.
    expect((await T.stRecTaskMove(a.id, '2027-01-08')).carriedFrom).toBe('2027-01-05');
    const back = await T.stRecTaskMove(a.id, '2027-01-05');
    expect([back.date, back.carriedFrom, back.pinned]).toEqual(['2027-01-05', '', true]);
    expect((await T.stRecTaskMove(a.id, 'tomorrow')).date).toBe('2027-01-05');
  });

  it('left undone before today is carried, oldest first: not dropped, not moved; sent somewhere it is carried no more', async () => {
    const { T } = record();
    const a = await T.stRecTaskAdd(1, '2027-01-04', { title: 'A' }, { by: 'study' });
    const b = await T.stRecTaskAdd(1, '2027-01-05', { title: 'B' });
    const c = await T.stRecTaskAdd(1, '2027-01-05', { title: 'C' });
    await T.stRecTaskAdd(1, '2027-01-06', { title: 'Today' });
    await T.stRecTaskTick(c.id, { today: '2027-01-05' });
    expect((await T.stRecCarried(1, '2027-01-06')).map((t: any) => [t.title, t.date])).toEqual([['A', '2027-01-04'], ['B', '2027-01-05']]);
    // Read again: the same, each still on its own day.
    expect((await T.stRecCarried(1, '2027-01-06')).map((t: any) => t.date)).toEqual(['2027-01-04', '2027-01-05']);
    await T.stRecTaskMove(a.id, '2027-01-06');
    await T.stRecTaskMove(b.id, '2027-01-07');
    expect(await T.stRecCarried(1, '2027-01-06')).toEqual([]);
    expect((await T.stRecTasks(1, '2027-01-06')).map((t: any) => t.title)).toEqual(['Today', 'A']);
    expect((await T.stRecTasksBetween(1, '2027-01-05', '2027-01-07')).map((t: any) => t.title)).toEqual(['C', 'Today', 'A', 'B']);
  });

  it('removed takes its work-log row with it', async () => {
    const { T, one } = record();
    const a = await T.stRecTaskAdd(1, '2027-01-05', { title: 'A', minutes: 10 });
    await T.stRecTaskTick(a.id, { today: '2027-01-05' });
    expect(await T.stRecTaskRemove(a.id)).toBe(true);
    expect([one('SELECT COUNT(*) AS n FROM st_tasks').n, one('SELECT COUNT(*) AS n FROM st_work_log').n]).toEqual([0, 0]);
    expect(await T.stRecTaskRemove(a.id)).toBe(false);
  });
});

describe('a plan and its days', () => {
  it('is read with its settings, phases and breaks, and a day he set stands over the rule', async () => {
    const { T, sql } = record();
    sql.prepare("INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (1, 'Reading', 'Read', '2027-01-04', '2027-01-31', 0, 1)").run();
    sql.prepare("INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date) VALUES (1, 'Trip', '2027-01-12', '2027-01-13')").run();
    const p = await T.stRecPlan(1);
    expect([p.start, p.exam, p.hoursWeek, p.studyDays.Mon, p.phases[0].name, p.breaks[0].name, p.days.size]).toEqual(['2027-01-04', '2027-02-01', 12, 3, 'Reading', 'Trip', 0]);
    expect((await T.stRecDay(1, '2027-01-05')).hours).toBe(3);
    expect((await T.stRecDay(1, '2027-01-12')).breakName).toBe('Trip');
    await T.stRecDaySet(1, '2027-01-05', { hours: 5 });
    await T.stRecDaySet(1, '2027-01-05', { paperId: 4 });
    expect(await T.stRecDay(1, '2027-01-05')).toMatchObject({ hours: 5, paperId: 4, pinned: true, set: true });
    await T.stRecDaySet(1, '2027-01-06', { off: true });
    expect((await T.stRecDay(1, '2027-01-06')).off).toBe(true);
    await T.stRecDayClear(1, '2027-01-06');
    expect(await T.stRecDay(1, '2027-01-06')).toMatchObject({ hours: 3, set: false });
    expect((await T.stRecPlanOfSubject(1, '2027-01-05')).id).toBe(1);
    expect((await T.stRecPlanOfSubject(1, '2027-03-01')).id).toBe(1); // its exam past: still the one to show
    expect(await T.stRecPlanOfSubject(2, '2027-01-05')).toBe(null);
    expect(await T.stRecPlan(9)).toBe(null);
  });

  it('says so far and the hours of the week from the tasks ticked', async () => {
    const { T } = record();
    const mack = (await T.stRecPaperUpsert(1, { srcRow: 'r1', name: 'Mack (1994)', ord: 1 })).id;
    const venter = (await T.stRecPaperUpsert(1, { srcRow: 'r2', name: 'Venter (1998)', ord: 2 })).id;
    const a = await T.stRecTaskAdd(1, '2027-01-04', { title: 'Read Mack (1994)', paperId: mack, minutes: 90 });
    await T.stRecTaskAdd(1, '2027-01-05', { title: 'Read Venter (1998)', paperId: venter, minutes: 60 });
    const old = await T.stRecTaskAdd(1, '2026-12-30', { title: 'From before', minutes: 30 });
    await T.stRecTaskTick(a.id, { today: '2027-01-05' });
    await T.stRecTaskTick(old.id, { today: '2027-01-05' });
    // Four weeks of four three-hour days.
    // No XP yet: ticked tasks count no problems or cards, and two hours on a three-hour day is not a full day.
    expect(await T.stRecSoFar(1)).toEqual({ papers: 2, papersDone: 1, hours: 48, hoursDone: 2, tasks: 3, tasksDone: 2, xp: { xp: 0, level: 1, into: 0, toNext: 300, parts: { problems: 0, cards: 0, turned: 0, fullDays: 0 } } });
    // The week's own tasks ticked: the one of last week ticked today counts in last week, as Plan's row of the week counts it.
    expect(await T.stRecHoursThisWeek(1, '2027-01-05')).toEqual({ planned: 12, done: 1.5, minutes: 90 });
    expect(await T.stRecHoursThisWeek(1, '2027-01-12')).toEqual({ planned: 12, done: 0, minutes: 0 });
  });
});

describe('papers', () => {
  it('are taken in by their source row, only what differs written, and marked removed when the row is gone', async () => {
    const { T, one } = record();
    const row = { srcRow: 'r1', name: 'Mack (1994)', section: 'A', ord: 1, weight: 2, guidePages: 40, alsoCalled: 'Mack', sourceUrl: 'https://example.org/mack', notesPageId: 'n1' };
    const first = await T.stRecPaperUpsert(1, row);
    expect(first.changed).toBe(true);
    expect(await T.stRecPaperUpsert(1, row)).toEqual({ id: first.id, changed: false });
    // Renamed in its row: the same paper. A page count no longer given: the one read before stays.
    expect(await T.stRecPaperUpsert(1, { ...row, name: 'Mack (1994a)', guidePages: 0 })).toEqual({ id: first.id, changed: true });
    expect(await T.stRecPaper(first.id)).toMatchObject({ name: 'Mack (1994a)', guidePages: 40, section: 'A', notesPageId: 'n1', removed: false });
    // A paper known by name only (its database could not be read) takes its row when the row is read.
    const byName = await T.stRecPaperUpsert(1, { name: 'Venter (1998)', ord: 2 });
    expect((await T.stRecPaperUpsert(1, { srcRow: 'r2', name: 'venter (1998)', ord: 2 })).id).toBe(byName.id);
    expect(one('SELECT COUNT(*) AS n FROM st_papers').n).toBe(2);
    expect((await T.stRecPaperByName(1, 'VENTER (1998)')).srcRow).toBe('r2');
    expect(await T.stRecPapersRemovedExcept(1, ['r2'])).toBe(1);
    expect((await T.stRecPapers(1)).map((p: any) => p.name)).toEqual(['venter (1998)']);
    expect((await T.stRecPapers(1, { removed: true })).length).toBe(2);
    await T.stRecPaperUpsert(1, row);
    expect((await T.stRecPapers(1)).length).toBe(2);
  });

  it('keep their files in order, and a file that stays keeps the page he reached', async () => {
    const { T } = record();
    const files = [{ kind: 'guide', path: 'RF/Mack Guide.pdf', label: 'Mack Guide.pdf', pages: 40 }, { kind: 'source', path: 'Papers/Mack 1994.pdf', label: 'Mack 1994.pdf' }, { kind: 'notes', pageId: 'p1', label: 'My notes' }];
    expect(await T.stRecPaperFilesSet(1, 5, files)).toBe(true);
    expect(await T.stRecPaperFilesSet(1, 5, files)).toBe(false);
    const guide = (await T.stRecPaperFiles(1, 5))[0];
    await T.stRecFileReached(guide.id, 11);
    expect(await T.stRecPaperFilesSet(1, 5, [files[2], files[0]])).toBe(true);
    expect((await T.stRecPaperFiles(1, 5)).map((f: any) => [f.kind, f.path || f.pageId, f.pageReached, f.pages])).toEqual([['notes', 'p1', 0, 0], ['guide', 'RF/Mack Guide.pdf', 11, 40]]);
    expect(await T.stRecPaperFiles(1, 0)).toEqual([]);
  });
});

describe('the work log', () => {
  it('holds one row a source, paper, slot and day; a row that is his is not written over', async () => {
    const { T } = record();
    const e = { subjectId: 1, paperId: 2, day: '2027-01-05', source: 'tool:worksheets', kind: 'Problems', tool: 'Worksheets', minutes: 30, items: 4, right: 3 };
    expect(await T.stRecLogUpsert(e)).toBe('added');
    expect(await T.stRecLogUpsert(e)).toBe('same');
    expect(await T.stRecLogUpsert({ ...e, minutes: 45 })).toBe('updated');
    const row = (await T.stRecLog(1, { from: '2027-01-05', to: '2027-01-05' }))[0];
    expect([row.minutes, row.items, row.right, row.his]).toEqual([45, 4, 3, false]);
    await T.stRecLogSetMinutes(row.id, 50);
    expect(await T.stRecLogUpsert({ ...e, minutes: 10 })).toBe('his');
    expect(await T.stRecLogRemove({ subjectId: 1, source: 'tool:worksheets' })).toBe(0);
    expect((await T.stRecLog(1))[0].minutes).toBe(50);
    expect(await T.stRecLogUpsert({ ...e, day: '2027-01-06' })).toBe('added');
    expect(await T.stRecLogRemove({ subjectId: 1, source: 'tool:worksheets', day: '2027-01-06' })).toBe(1);
    expect(await T.stRecLog(1, { from: '2027-01-06' })).toEqual([]);
  });
});

describe('what Study no longer has', () => {
  it('leaves the record with it: a plan forgotten takes its days and tasks', async () => {
    const { T, sql, one } = record();
    await T.stRecTaskAdd(1, '2027-01-05', { title: 'A' });
    await T.stRecDaySet(1, '2027-01-05', { hours: 1 });
    expect(await T.stRecSweep()).toBe(false);
    sql.prepare('DELETE FROM st_plans WHERE id = 1').run();
    expect(await T.stRecSweep()).toBe(true);
    expect([one('SELECT COUNT(*) AS n FROM st_tasks').n, one('SELECT COUNT(*) AS n FROM st_plan_days').n]).toEqual([0, 0]);
  });
});
