// studyRecordImport.test.ts — what was kept before, carried into Study's own
// record (ext/study/src/21-record-import.js), through the generated main.js
// against SQLite with every migration and the in-memory door of
// tests/unit/fixtures/studyDoor.ts, which counts every write Study makes.
//
// What is held here: a subject's papers, files and Work Log and a plan made
// the old way (its dates, week, phases, breaks, the day he changed, every
// task with the ticks and moves kept the old way) come over; a second run
// changes nothing; a task line that does not parse is kind other, not
// dropped; a moved task is pinned on its new day; with databases in the
// Trash or gone the import is partial and the ticks still come over, and
// whole once they are back, nothing doubled; the import writes no canvas
// database.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeOldPlan, OLD_PLAN_NAMES } from './fixtures/studyOldPlan';
import { studyHarness, type Study } from './fixtures/studyDoor';

const NAMES = ['__testables', '_stSubjects', '_stPlans', 'stCreateSubject', ...OLD_PLAN_NAMES, 'stPlanEnqueue', 'stPlanFlush', 'stSubjectEnqueue', 'stSubjectFlush', 'stSubjectsReset', 'stPlansReset', 'stRecordImportReset', 'stRemoveSubject'];

let live: Study | null = null;
// The plan runs from 2027-01-04; the clock is held before it, so the old plan works every day out. Only Date is faked.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 23, 12, 0, 0) }); });
afterEach(() => { live?.stRecordImportReset(); live?.stPlansReset(); live?.stSubjectsReset(); live = null; vi.useRealTimers(); });

const TODAY = '2027-01-06';
const WEEK = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 0, Sat: 0, Sun: 0 };
const mark = 'INSERT INTO st_task_marks (plan_id, date, task, done_at, minutes, on_day, words, subject_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';

/** A subject with two papers (one with files and a notes page), a Work Log with two rows, and a plan made the old way. */
async function made() {
  const h = studyHarness(NAMES);
  live = h.S;
  const T = h.S.__testables;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      for (const st of [...h.S._stSubjects.values()]) { st.dirty = true; await h.S.stSubjectEnqueue(st, () => h.S.stSubjectFlush(st)); }
      for (const st of [...h.S._stPlans.values()]) await h.S.stPlanEnqueue(st, () => h.S.stPlanFlush(st));
    }
  };
  const subject = await h.S.stCreateSubject({ name: 'Exam 7' });
  const units = h.byTitle('Units'); const log = h.byTitle('Work Log');
  h.person.add(units, 'Mack (1994)', { Order: 1, Section: 'A', 'Guide Pages': 8, Material: [{ name: 'Mack Guide.pdf', src: 'parallx-media://workspace/RF/Mack%20Guide.pdf' }, { name: 'Mack 1994.pdf', src: 'parallx-media://workspace/Papers/Mack%201994.pdf' }, { name: 'My notes', src: 'parallx-page:pg1' }] });
  h.person.add(units, 'Venter (1998)', { Order: 2, 'Guide Pages': 4 });
  const mack = () => units.rows.find((r) => r.title === 'Mack (1994)')!;
  h.person.add(log, 'An evening', { Date: '2027-01-02T19:00', Minutes: 50, Unit: [mack().pageId], Tool: 'Study', Kind: 'Reading', Origin: 'Manual' });
  await settle();
  const plan = await makeOldPlan(h, { subjectId: subject.id, name: 'Spring', start: '2027-01-04', exam: '2027-01-18', personal: WEEK, phases: [{ name: 'Reading', work: 'Read', start: '2027-01-04', end: '2027-01-17' }], breaks: [{ name: 'Trip', start: '2027-01-12', end: '2027-01-13' }] });
  await settle();
  const db = (t: string) => [...h.dbs.values()].find((d) => d.title === t && d.parentPageId === plan.pageId)!;
  const day = (date: string) => db('Days').rows.find((r) => r.values.Date === date)!;
  const run = () => T.stRecordImport(T.stActivation(), { today: TODAY });
  const dump = () => Object.fromEntries(['st_papers', 'st_paper_files', 'st_plan_phases', 'st_plan_breaks', 'st_plan_days', 'st_tasks', 'st_work_log', 'st_import'].map((t) => [t, h.all(`SELECT * FROM ${t} ORDER BY 1, 2`).map((r) => { const { at: _a, updated_at: _u, ...rest } = r; return rest; })]));
  return { ...h, T, settle, subject, plan, db, day, run, dump, units, log, mack };
}

describe('the plan as the old way wrote it', () => {
  it('is what the fixture stands on: readings of two papers over the study days', async () => {
    const h = await made();
    expect(h.day('2027-01-04').values.Tasks).toBe('Read Mack (1994), pages 1 to 2');
    expect(h.day('2027-01-05').values.Tasks).toBe('Read Mack (1994), pages 3 to 4');
    expect(h.day('2027-01-12').values.Type).toBe('Rest');
  });
});

/** The old way's own records, written as the old Home and the old Work Log writer left them. */
function oldRecords(h: Awaited<ReturnType<typeof made>>) {
  const p = h.plan.id; const s = h.subject.id;
  // Monday's reading ticked (35 minutes), with its row in the Work Log; Tuesday's moved to Wednesday; a tick of a task the plan no longer holds.
  h.sql.prepare(mark).run(p, '2027-01-04', 'read|Mack (1994)', 111, 35, '2027-01-04', 'Read Mack (1994), pages 1 to 2', s);
  h.sql.prepare(mark).run(p, '2027-01-03', 'Old thing', 99, 20, '2027-01-03', 'Old thing', s);
  h.sql.prepare('INSERT INTO st_task_moves (plan_id, date, task, to_date) VALUES (?, ?, ?, ?)').run(p, '2027-01-05', 'read|Mack (1994)', '2027-01-06');
  const values = { Date: '2027-01-04T00:00', Minutes: 35, Unit: [h.mack().pageId], Tool: 'Study', Kind: 'Reading', Items: 0, Confirmed: true, Origin: 'App' };
  h.person.add(h.log, 'Study · Read Mack (1994), pages 1 to 2', values);
  const row = h.log.rows[h.log.rows.length - 1];
  h.sql.prepare("INSERT INTO st_work_rows (subject_id, source, unit_row, day, row_id, written_json, pending_json, his) VALUES (?, 'study:tasks', ?, '2027-01-04', ?, ?, '', 0)").run(s, `task:${p}|2027-01-04|read|Mack (1994)`, row.pageId, JSON.stringify(values));
}

describe('a subject and a plan made the old way', () => {
  it('come over whole: papers, files, the log, the plan\'s dates, week, phases, breaks and the day he changed', async () => {
    const h = await made();
    // He changed Thursday: its Tasks hold a line Study cannot read.
    h.person.edit(h.db('Days'), h.day('2027-01-07').title, { values: { Edited: true, Tasks: 'Read Mack (1994), pages 7 to 8; Call the tutor' } });
    oldRecords(h);
    await h.settle();
    const writes = h.writes.length;
    const pages = [...h.dbs.values()].map((d) => [d.id, d.rows.length, !!d.trashed]);
    const r = await h.run();
    expect([r.changed, r.partial, r.waiting]).toEqual([true, [], false]);

    expect(h.all('SELECT name, section, ord, guide_pages, removed, src_row FROM st_papers ORDER BY ord')).toEqual([
      { name: 'Mack (1994)', section: 'A', ord: 1, guide_pages: 8, removed: 0, src_row: h.mack().pageId },
      { name: 'Venter (1998)', section: '', ord: 2, guide_pages: 4, removed: 0, src_row: h.units.rows[1].pageId },
    ]);
    const mackId = h.one("SELECT id FROM st_papers WHERE name = 'Mack (1994)'").id;
    expect(h.all('SELECT paper_id, kind, path, page_id, label, pages FROM st_paper_files ORDER BY ord')).toEqual([
      { paper_id: mackId, kind: 'guide', path: 'RF/Mack Guide.pdf', page_id: '', label: 'Mack Guide.pdf', pages: 8 },
      { paper_id: mackId, kind: 'source', path: 'Papers/Mack 1994.pdf', page_id: '', label: 'Mack 1994.pdf', pages: 0 },
      { paper_id: mackId, kind: 'notes', path: '', page_id: 'pg1', label: 'My notes', pages: 0 },
    ]);

    const plan = await h.T.stRecPlan(h.plan.id);
    expect([plan.start, plan.exam, plan.hoursWeek, plan.studyDays, plan.importedAt > 0]).toEqual(['2027-01-04', '2027-01-18', 8, { Mon: 2, Tue: 2, Wed: 2, Thu: 2 }, true]);
    expect(plan.phases.map((p: any) => [p.name, p.work, p.start, p.end])).toEqual([['Reading', 'Read', '2027-01-04', '2027-01-17']]);
    expect(plan.breaks.map((b: any) => [b.name, b.start, b.end])).toEqual([['Trip', '2027-01-12', '2027-01-13']]);
    // Only the day he changed has a row, pinned; every other day is what the week rule and the break give.
    expect(h.all('SELECT date, hours, off, pinned FROM st_plan_days')).toEqual([{ date: '2027-01-07', hours: 2, off: 0, pinned: 1 }]);
    expect((await h.T.stRecDay(h.plan.id, '2027-01-12'))).toMatchObject({ hours: 0, breakName: 'Trip' });
    expect(plan.paperOrder).toEqual([mackId, h.one("SELECT id FROM st_papers WHERE name = 'Venter (1998)'").id]);
    expect(h.all('SELECT key, state, note FROM st_import ORDER BY key')).toEqual([{ key: `plan:${h.plan.id}`, state: 'done', note: '' }, { key: `subject:${h.subject.id}`, state: 'done', note: '' }]);

    // Nothing of the canvas was written, made, trashed or removed by it.
    expect(h.writes.length).toBe(writes);
    expect([...h.dbs.values()].map((d) => [d.id, d.rows.length, !!d.trashed])).toEqual(pages);
  });

  it('bring every task: one a line, ticked as it was ticked, a moved one pinned on its new day, a line that does not parse kept as kind other', async () => {
    const h = await made();
    h.person.edit(h.db('Days'), h.day('2027-01-07').title, { values: { Edited: true, Tasks: 'Read Mack (1994), pages 7 to 8; Call the tutor' } });
    oldRecords(h);
    await h.settle();
    await h.run();
    const mackId = h.one("SELECT id FROM st_papers WHERE name = 'Mack (1994)'").id;
    const venterId = h.one("SELECT id FROM st_papers WHERE name = 'Venter (1998)'").id;
    const phase = h.one('SELECT id FROM st_plan_phases').id;
    const rows = h.all('SELECT date, title, kind, paper_id, target_from, target_to, minutes_planned, minutes_done, done_at, done_on, placed_by, pinned, carried_from, phase_id, legacy_key FROM st_tasks ORDER BY date, ord, id');
    const p = h.plan.id;
    const t = (date: string, title: string, more: Record<string, unknown> = {}) => ({ date, title, kind: 'read', paper_id: mackId, target_from: 0, target_to: 0, minutes_planned: 120, minutes_done: null, done_at: 0, done_on: '', placed_by: 'study', pinned: 0, carried_from: '', phase_id: phase, legacy_key: `${p}|${date}|read|Mack (1994)`, ...more });
    expect(rows).toEqual([
      // A tick whose task the plan no longer holds: its own words, done on its day.
      { date: '2027-01-03', title: 'Old thing', kind: 'other', paper_id: 0, target_from: 0, target_to: 0, minutes_planned: 20, minutes_done: 20, done_at: 99, done_on: '2027-01-03', placed_by: 'study', pinned: 0, carried_from: '', phase_id: 0, legacy_key: `${p}|2027-01-03|Old thing` },
      t('2027-01-04', 'Read Mack (1994), pages 1 to 2', { target_from: 1, target_to: 2, minutes_done: 35, done_at: 111, done_on: '2027-01-04' }),
      // Wednesday: its own reading, then Tuesday's, moved there by him.
      t('2027-01-06', 'Read Mack (1994), pages 5 to 6', { target_from: 5, target_to: 6 }),
      t('2027-01-06', 'Read Mack (1994), pages 3 to 4', { target_from: 3, target_to: 4, placed_by: 'user', pinned: 1, carried_from: '2027-01-05', legacy_key: `${p}|2027-01-05|read|Mack (1994)` }),
      // Thursday as he left it: the reading (its share of two hours by its pages), and the line Study cannot read.
      t('2027-01-07', 'Read Mack (1994), pages 7 to 8', { target_from: 7, target_to: 8, minutes_planned: 60 }),
      { ...t('2027-01-07', 'Call the tutor', { minutes_planned: 60 }), kind: 'other', paper_id: 0, legacy_key: `${p}|2027-01-07|Call the tutor` },
      { ...t('2027-01-11', 'Read Venter (1998), pages 1 to 2', { target_from: 1, target_to: 2 }), paper_id: venterId, legacy_key: `${p}|2027-01-11|read|Venter (1998)` },
      { ...t('2027-01-14', 'Read Venter (1998), pages 3 to 4', { target_from: 3, target_to: 4 }), paper_id: venterId, legacy_key: `${p}|2027-01-14|read|Venter (1998)` },
    ]);
    // Tuesday's task is carried no more (he sent it to Wednesday); on Thursday what is undone before it is carried.
    expect((await h.T.stRecCarried(p, TODAY)).map((x: any) => x.title)).toEqual([]);
    expect((await h.T.stRecCarried(p, '2027-01-07')).map((x: any) => x.title)).toEqual(['Read Mack (1994), pages 5 to 6', 'Read Mack (1994), pages 3 to 4']);

    // The log: his evening, and the tick's row once, as the Work Log had it, now the task's own.
    const ticked = h.one("SELECT id FROM st_tasks WHERE date = '2027-01-04'").id;
    const old = h.one("SELECT id FROM st_tasks WHERE date = '2027-01-03'").id;
    expect(h.all('SELECT day, source, slot, paper_id, minutes, kind, his FROM st_work_log ORDER BY day, id')).toEqual([
      { day: '2027-01-02', source: 'manual', slot: `row:${h.log.rows[0].pageId}`, paper_id: mackId, minutes: 50, kind: 'Reading', his: 1 },
      { day: '2027-01-03', source: 'study:tasks', slot: `task:${old}`, paper_id: 0, minutes: 20, kind: 'Tasks', his: 0 },
      { day: '2027-01-04', source: 'study:tasks', slot: `task:${ticked}`, paper_id: mackId, minutes: 35, kind: 'Reading', his: 0 },
    ]);
    // The record's own untick takes the tick's row out, and the next import does not bring it back from the canvas.
    await h.T.stRecTaskUntick(ticked);
    await h.run();
    expect(h.all("SELECT slot FROM st_work_log WHERE source = 'study:tasks'")).toEqual([{ slot: `task:${old}` }]);
    expect(h.one('SELECT done_at FROM st_tasks WHERE id = ?', ticked).done_at).toBe(0);
  });

  it('a second run changes nothing, and neither does a plan that goes on being worked out', async () => {
    const h = await made();
    oldRecords(h);
    await h.settle();
    await h.run();
    const first = h.dump();
    const again = await h.run();
    expect(again).toEqual({ changed: false, partial: [], waiting: false });
    expect(h.dump()).toEqual(first);
    // The old plan places its work anew (a page count changed): the record's tasks are the record's now.
    h.person.edit(h.units, 'Venter (1998)', { values: { 'Guide Pages': 40 } });
    await h.settle();
    await h.run();
    expect(h.dump().st_tasks).toEqual(first.st_tasks);
    // The papers are still pulled: the count is the canvas's to say until Papers is Study's own.
    expect(h.one("SELECT guide_pages FROM st_papers WHERE name = 'Venter (1998)'").guide_pages).toBe(40);
  });

  it('follow the canvas one way for papers and the log: renamed, removed, a row changed or taken out', async () => {
    const h = await made();
    await h.run();
    const id = h.one("SELECT id FROM st_papers WHERE name = 'Venter (1998)'").id;
    h.person.edit(h.units, 'Venter (1998)', { title: 'Venter (1998a)' });
    h.person.remove(h.units, 'Mack (1994)');
    h.person.edit(h.log, 'An evening', { values: { Minutes: 75 } });
    await h.settle();
    expect((await h.run()).changed).toBe(true);
    expect(h.all('SELECT id, name, removed FROM st_papers ORDER BY ord')).toEqual([{ id: h.one("SELECT id FROM st_papers WHERE name = 'Mack (1994)'").id, name: 'Mack (1994)', removed: 1 }, { id, name: 'Venter (1998a)', removed: 0 }]);
    expect(h.all('SELECT minutes FROM st_work_log')).toEqual([{ minutes: 75 }]);
    h.person.remove(h.log, 'An evening');
    await h.settle();
    await h.run();
    expect(h.all('SELECT * FROM st_work_log')).toEqual([]);
  });

  it('wait for a plan that is not read yet, and take it when it is', async () => {
    const h = studyHarness(NAMES); live = h.S;
    const T = h.S.__testables;
    const subject = await h.S.stCreateSubject({ name: 'Exam 7' });
    await makeOldPlan(h, { subjectId: subject.id, name: 'Spring', start: '2027-01-04', exam: '2027-01-18', personal: WEEK });
    // Made a moment ago: the plan is not read yet.
    expect(await T.stRecordImport(T.stActivation(), { today: TODAY })).toMatchObject({ partial: [], waiting: true });
    expect(h.one('SELECT COUNT(*) AS n FROM st_import WHERE key LIKE \'plan:%\'').n).toBe(0);
    expect(h.one('SELECT imported_at FROM st_plans').imported_at).toBe(0);
    for (let i = 0; i < 4; i++) {
      for (const st of [...h.S._stSubjects.values()]) await h.S.stSubjectEnqueue(st, () => h.S.stSubjectFlush(st));
      for (const st of [...h.S._stPlans.values()]) await h.S.stPlanEnqueue(st, () => h.S.stPlanFlush(st));
    }
    expect(await T.stRecordImport(T.stActivation(), { today: TODAY })).toEqual({ changed: true, partial: [], waiting: false });
    expect(h.one('SELECT imported_at > 0 AS done, start_date FROM st_plans')).toEqual({ done: 1, start_date: '2027-01-04' });
  });
});

describe('databases in the Trash or gone', () => {
  it('give a partial import that still brings the ticks and the moves, then a whole one when they are back, nothing doubled', async () => {
    const h = await made();
    oldRecords(h);
    await h.settle();
    h.person.trash(h.db('Days'));
    h.person.trash(h.units);
    h.person.trash(h.log);
    await h.settle();
    const writes = h.writes.length;
    const r = await h.run();
    expect(r.partial).toEqual([`subject:${h.subject.id}`, `plan:${h.plan.id}`]);
    expect(h.all('SELECT key, state, note FROM st_import ORDER BY key')).toEqual([
      { key: `plan:${h.plan.id}`, state: 'partial', note: 'Its Days database is in the Trash. Restore it and the plan follows again; nothing is written meanwhile.' },
      { key: `subject:${h.subject.id}`, state: 'partial', note: 'Its Units database is in the Trash. Its Work Log is in the Trash.' },
    ]);
    expect(h.one('SELECT imported_at FROM st_plans').imported_at).toBe(0);
    // The ticks with their words and minutes, and the move by what the task was.
    expect(h.all('SELECT date, title, kind, minutes_done, done_at > 0 AS done, done_on, pinned, carried_from FROM st_tasks ORDER BY date, ord, id')).toEqual([
      { date: '2027-01-03', title: 'Old thing', kind: 'other', minutes_done: 20, done: 1, done_on: '2027-01-03', pinned: 0, carried_from: '' },
      { date: '2027-01-04', title: 'Read Mack (1994), pages 1 to 2', kind: 'read', minutes_done: 35, done: 1, done_on: '2027-01-04', pinned: 0, carried_from: '' },
      { date: '2027-01-06', title: 'Read Mack (1994)', kind: 'read', minutes_done: null, done: 0, done_on: '', pinned: 1, carried_from: '2027-01-05' },
    ]);
    // The log from what Study last wrote of it: the tick's row, once.
    expect(h.all('SELECT day, source, minutes FROM st_work_log ORDER BY day, id')).toEqual([{ day: '2027-01-03', source: 'study:tasks', minutes: 20 }, { day: '2027-01-04', source: 'study:tasks', minutes: 35 }]);
    // A tick made on the record meanwhile stays; nothing of the canvas is written, made or deleted.
    const moved = h.one("SELECT id FROM st_tasks WHERE date = '2027-01-06'").id;
    await h.T.stRecTaskTick(moved, { today: TODAY, minutes: 15 });
    expect(await h.run()).toMatchObject({ partial: [`subject:${h.subject.id}`, `plan:${h.plan.id}`] });
    expect(h.writes.length).toBe(writes);
    expect(h.one('SELECT COUNT(*) AS n FROM st_tasks').n).toBe(3);

    h.person.restore(h.db('Days'));
    h.person.restore(h.units);
    h.person.restore(h.log);
    await h.settle();
    const whole = await h.run();
    expect([whole.partial, whole.waiting]).toEqual([[], false]);
    expect(h.all('SELECT state FROM st_import')).toEqual([{ state: 'done' }, { state: 'done' }]);
    const tasks = h.all('SELECT date, title, done_at > 0 AS done, minutes_done, pinned FROM st_tasks ORDER BY date, ord, id');
    // The three from before as they were left (the moved one ticked on the record, not replaced by the plan's line), and the plan's other days.
    expect(tasks.map((x) => [x.date, x.title, x.done])).toEqual([
      ['2027-01-03', 'Old thing', 1], ['2027-01-04', 'Read Mack (1994), pages 1 to 2', 1],
      ['2027-01-06', 'Read Mack (1994), pages 5 to 6', 0], ['2027-01-06', 'Read Mack (1994), pages 3 to 4', 1],
      ['2027-01-07', 'Read Mack (1994), pages 7 to 8', 0], ['2027-01-11', 'Read Venter (1998), pages 1 to 2', 0], ['2027-01-14', 'Read Venter (1998), pages 3 to 4', 0],
    ]);
    // The moved one was known only by what it was; the plan's line now gives it its pages and its minutes, and his day, his tick and its 15 minutes stand.
    const upgraded = h.one("SELECT title, target_from, target_to, minutes_planned, minutes_done, date, carried_from, placed_by, pinned, done_on, phase_id > 0 AS phased FROM st_tasks WHERE carried_from = '2027-01-05'");
    expect(upgraded).toEqual({ title: 'Read Mack (1994), pages 3 to 4', target_from: 3, target_to: 4, minutes_planned: 120, minutes_done: 15, date: '2027-01-06', carried_from: '2027-01-05', placed_by: 'user', pinned: 1, done_on: TODAY, phased: 1 });
    // A third run changes nothing more.
    const settled = JSON.stringify(h.dump());
    await h.run();
    expect(JSON.stringify(h.dump())).toBe(settled);
    // Each tick has one row in the log, and his evening has come over now.
    expect(h.all('SELECT day, source, minutes FROM st_work_log ORDER BY day, id')).toEqual([
      { day: '2027-01-02', source: 'manual', minutes: 50 }, { day: '2027-01-03', source: 'study:tasks', minutes: 20 }, { day: '2027-01-04', source: 'study:tasks', minutes: 35 }, { day: TODAY, source: 'study:tasks', minutes: 15 },
    ]);
    // The papers known by their questions' names or not at all now have their rows.
    expect(h.all('SELECT name, src_row <> \'\' AS tied FROM st_papers ORDER BY ord')).toEqual([{ name: 'Mack (1994)', tied: 1 }, { name: 'Venter (1998)', tied: 1 }]);
  });

  it('a plan whose database is gone is partial too, and its tick comes over', async () => {
    const h = await made();
    h.sql.prepare(mark).run(h.plan.id, '2027-01-04', 'read|Mack (1994)', 111, null, '', '', 0);
    await h.settle();
    h.dbs.delete(h.db('Phases').id);
    for (const st of [...h.S._stPlans.values()]) { st.dirty = true; await h.S.stPlanEnqueue(st, () => h.S.stPlanFlush(st)); }
    const r = await h.run();
    expect(r.partial).toEqual([`plan:${h.plan.id}`]);
    expect(h.one("SELECT note FROM st_import WHERE key LIKE 'plan:%'").note).toMatch(/^Its Phases database is gone/);
    // A tick older than minutes and words: known by what it was.
    expect(h.all('SELECT date, title, kind, done_at, paper_id > 0 AS paper FROM st_tasks')).toEqual([{ date: '2027-01-04', title: 'Read Mack (1994)', kind: 'read', done_at: 111, paper: 1 }]);
  });

  it('a subject Study forgets takes its part of the record with it', async () => {
    const h = await made();
    await h.run();
    expect(h.one('SELECT COUNT(*) AS n FROM st_tasks').n).toBeGreaterThan(0);
    await h.S.stRemoveSubject(h.subject.id);
    await h.run();
    expect(['st_papers', 'st_paper_files', 'st_tasks', 'st_plan_phases', 'st_plan_breaks', 'st_plan_days', 'st_work_log', 'st_import'].map((t) => h.one(`SELECT COUNT(*) AS n FROM ${t}`).n)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('a plan the record holds is the record\'s', () => {
  it('is no longer followed by the old plan code: its databases are not read or written again', async () => {
    const h = await made();
    await h.settle();
    expect(h.S._stPlans.has(h.plan.id)).toBe(true);
    await h.run();
    expect(h.S._stPlans.has(h.plan.id)).toBe(false);
    const writes = h.writes.length;
    const tasks = h.all('SELECT date, title FROM st_tasks ORDER BY date, ord, id');
    // The old Days database changed afterwards: nothing of Study follows it any more.
    h.person.edit(h.db('Days'), h.day('2027-01-07').title, { values: { Edited: true, Tasks: 'Something else' } });
    await h.settle();
    await h.run();
    expect(h.S._stPlans.has(h.plan.id)).toBe(false);
    expect(h.writes.length).toBe(writes);
    expect(h.all('SELECT date, title FROM st_tasks ORDER BY date, ord, id')).toEqual(tasks);
  });

  it('run by itself, the import waits until the old plan has been left alone a while: its tasks are placed again as the tools\' counts arrive', async () => {
    const h = await made();
    await h.settle();
    const st = h.S._stPlans.get(h.plan.id);
    // The tools' counts touched the plan just now, and it was read again.
    st.touchedAt = Date.now(); st.readAt = Date.now();
    const early = await h.T.stRecordImport(h.T.stActivation(), { today: TODAY, quiet: 2500 });
    expect(early.waiting).toBe(true);
    expect(h.one('SELECT imported_at FROM st_plans').imported_at).toBe(0);
    expect(h.one('SELECT COUNT(*) AS n FROM st_tasks').n).toBe(0);
    vi.setSystemTime(Date.now() + 2499);
    expect((await h.T.stRecordImport(h.T.stActivation(), { today: TODAY, quiet: 2500 })).waiting).toBe(true);
    vi.setSystemTime(Date.now() + 1);
    const later = await h.T.stRecordImport(h.T.stActivation(), { today: TODAY, quiet: 2500 });
    expect(later.waiting).toBe(false);
    expect(h.one('SELECT imported_at > 0 AS done FROM st_plans').done).toBe(1);
    expect(h.one('SELECT COUNT(*) AS n FROM st_tasks').n).toBeGreaterThan(0);
  });
});
