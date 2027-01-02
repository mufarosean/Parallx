/**
 * studyBehind.test.ts: what a plan does when it has fallen behind, one find
 * of the bad seasons (studyLives) and their reviewers at a time.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

type Any = any;
const at = (d: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${d}T12:00:00`)); };
afterEach(() => { vi.useRealTimers(); });

async function world({ papers = 2, exams = 3, exam = '2027-04-05', week = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Sat: 5, Sun: 4 } as Any, pages = 30, problems = 20 } = {}) {
  at('2027-01-04');
  const h = studyHarness(['__testables', 'stRecPlanCarry', 'stRecPlanTakeBack', 'stRecReplanPreview', 'stRecSoFar', 'stRecAllTasks', 'stPaperStanding', 'stRecCampaignSave', 'stRecBreakAdd', 'stRecBreakRemove', 'stRecPlan', 'stRecReadPart', 'stRecReadJoin']);
  const S: Any = h.S; const X: Any = { ...S, ...S.__testables };
  h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'E', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1)");
  for (let i = 1; i <= papers; i++) {
    h.sql.exec(`INSERT INTO st_papers (id, subject_id, name, ord, guide_pages, created_at) VALUES (${i}, 1, 'Paper${i}', ${i}, ${pages}, 1)`);
    await X.stAddProblems(Array.from({ length: problems }, (_, k) => ({ title: `P${i}.${k}`, workbook: '{}', paperId: i, source: 'rf' })));
  }
  for (let i = 1; i <= exams; i++) await X.stAddProblems([{ title: `E${i}`, workbook: '{}', paperId: 0, source: 'exam', group: `pe${i}`, groupLabel: `Practice Exam ${i}` }]);
  const make = (o: Any = {}) => X.stNewPlanMake({ subjectId: 1, name: 'Spring', start: '2027-01-04', exam, studyDays: week, timeOff: [], ...o });
  const id = await make();
  const sits = () => h.all("SELECT title, date, done_at > 0 AS done FROM st_tasks WHERE kind = 'exam' ORDER BY title");
  return { h, X, id, make, sits };
}

describe('practice exams', () => {
  it('with no day left for them wait under Did Not Fit, and come back with the days', async () => {
    const { X, id, sits } = await world();
    const b = await X.stRecBreakAdd(id, { name: 'Away', start: '2027-03-13', end: '2027-04-04' }, { moves: true, today: '2027-01-04' });
    await X.stRecReplanApply(id, '2027-01-04');
    expect(sits()).toHaveLength(3);
    await X.stRecBreakRemove(b); await X.stRecReplanApply(id, '2027-01-04');
    expect(sits().map((t: Any) => t.date > '2027-01-04')).toEqual([true, true, true]);
  });
  it('are sat on days with the hours for one, never on an hour', async () => {
    const { X, h, id } = await world({ week: { Mon: 1, Tue: 1, Wed: 1, Thu: 1, Sat: 5, Sun: 4 } });
    const days = async () => { const plan = await X.stRecPlan(id); return h.all("SELECT date FROM st_tasks WHERE kind = 'exam' AND date > ''").map((t: Any) => X.stDayEffective(plan, t.date).hours); };
    expect(Math.min(...await days())).toBeGreaterThanOrEqual(4);
    at('2027-03-20'); await X.stRecReplanApply(id, '2027-03-20');
    expect(Math.min(4, ...await days())).toBe(4);
  });
  it('one sat from Did Not Fit is on the day it was sat, and is never laid again', async () => {
    const { X, h, id, sits } = await world({ papers: 6, exam: '2027-01-20' });
    const waiting = h.one("SELECT id, title FROM st_tasks WHERE kind = 'exam' AND date = ''");
    await X.stRecTaskTick(waiting.id, { today: '2027-01-06' });
    await X.stRecPlanSet(id, { exam: '2027-05-01' }); await X.stRecReplanApply(id, '2027-01-06');
    expect(sits().filter((t: Any) => t.title === waiting.title)).toEqual([{ title: waiting.title, date: '2027-01-06', done: 1 }]);
    expect(sits()).toHaveLength(3);
  });
  it('all sat early leave the days after them their practice', async () => {
    const { X, h, id } = await world({ exam: '2027-04-20' });
    const from = h.one("SELECT start_date AS d FROM st_plan_phases WHERE work = 'Practice Exams'").d;
    h.sql.exec(`UPDATE st_tasks SET done_at = 1, done_on = date WHERE kind = 'exam' OR date < '${from}'`);
    const day = X.stPlanAddDays(from, 1); at(day); await X.stRecReplanApply(id, day);
    expect(h.one('SELECT COUNT(*) AS n FROM st_tasks WHERE done_at = 0 AND date > ?', day).n).toBeGreaterThan(3);
  });
});

describe('what is his', () => {
  it('a reading he placed comes back whole when a new plan is taken back', async () => {
    const { X, h, id, make } = await world();
    const t = h.one("SELECT id FROM st_tasks WHERE kind = 'read' ORDER BY id LIMIT 1").id;
    await X.stRecTaskMove(t, '2027-03-10');
    await X.stRecCampaignSave(id, { name: 'Cook', start: '2027-01-10', end: '2027-02-20', pick: { kind: 'problem', from: '', paperId: 0 }, perDay: 3 }, '2027-01-04');
    const was = h.all('SELECT * FROM st_tasks WHERE plan_id = ? ORDER BY id', id);
    const next = await make({ name: 'Again', exam: '2027-02-01' });
    const carried = await X.stRecPlanCarry(id, next);
    await X.stRecReplanApply(next, '2027-01-04');
    expect(await X.stRecPlanTakeBack(next, carried)).toBe(true);
    expect(h.all('SELECT * FROM st_tasks WHERE plan_id = ? ORDER BY id', id)).toEqual(was);
  });
  it('an evening that is done gets no more when the plan is laid again', async () => {
    const { X, h, id } = await world();
    h.sql.exec("UPDATE st_tasks SET done_at = 1, done_on = date, minutes_done = 30 WHERE date = '2027-01-04'");
    await X.stRecBreakAdd(id, { name: 'Trip', start: '2027-01-20', end: '2027-01-23' }, { moves: true, today: '2027-01-04' });
    await X.stRecReplanApply(id, '2027-01-04');
    expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE date = '2027-01-04' AND done_at = 0").n).toBe(0);
  });
  it('a reading done short of its end keeps the pages not reached, on the day and through a Replan; taken back, it is whole', async () => {
    const { X, h, id } = await world();
    const t = h.one("SELECT * FROM st_tasks WHERE kind = 'read' ORDER BY date, ord LIMIT 1"); const pages = () => h.one("SELECT SUM(target_to - target_from + 1) AS n FROM st_tasks WHERE kind = 'read'").n;
    const all = pages(); const was = h.all('SELECT id, title, target_to, minutes_planned FROM st_tasks ORDER BY id');
    const part = await X.stRecReadPart(t.id, t.target_from + 2);
    expect(h.one('SELECT title, target_from AS a, target_to AS b, date FROM st_tasks WHERE id = ?', part.rest)).toMatchObject({ a: t.target_from + 3, b: t.target_to, date: t.date });
    expect(pages()).toBe(all);
    await X.stRecReadJoin(part);
    expect(h.all('SELECT id, title, target_to, minutes_planned FROM st_tasks ORDER BY id')).toEqual(was);
    await X.stRecReadPart(t.id, t.target_from + 2); await X.stRecTaskTick(t.id, { today: t.date, minutes: 20 });
    at('2027-01-07'); await X.stRecReplanApply(id, '2027-01-07');
    expect(pages()).toBe(all);
    expect(await X.stRecReadPart(t.id, t.target_to)).toBeNull();
  });
  it('the weeks gone by keep the phase they had', async () => {
    const { X, h, id } = await world();
    const mixed = h.one("SELECT start_date AS s FROM st_plan_phases WHERE work = 'Mixed'").s; const day = X.stPlanAddDays(mixed, 9);
    at(day); await X.stRecReplanApply(id, day);
    const on = async (d: string) => X.stRecPlan(id).then((p: Any) => p.phases.find((x: Any) => x.start <= d && x.end >= d).work);
    expect(await on(X.stPlanAddDays(mixed, 2))).toBe('Mixed');
    expect(await on(day)).toBe('Learn');
  });
});

describe('work that waits', () => {
  it('keeps its paper from being done, and is in the plan\'s count', async () => {
    const { X, h, id } = await world({ papers: 6, pages: 60, exam: '2027-01-20' });
    h.sql.exec("UPDATE st_tasks SET done_at = 1, done_on = date WHERE date > ''");
    const waits = h.one("SELECT paper_id AS p FROM st_tasks WHERE date = '' AND paper_id > 0");
    expect(X.stPaperStanding(waits.p, await X.stRecAllTasks(id)).state).not.toBe('done');
    expect((await X.stRecSoFar(id)).papersDone).toBeLessThan(h.one('SELECT COUNT(DISTINCT paper_id) AS n FROM st_tasks WHERE paper_id > 0').n);
  });
  it('a campaign missed goes through what is left of its pool, and what its days cannot hold waits', async () => {
    const { X, h, id } = await world({ problems: 30 });
    await X.stRecCampaignSave(id, { name: 'Cook', start: '2027-01-11', end: '2027-02-07', pick: { kind: 'problem', from: '', paperId: 0 }, perDay: 4 }, '2027-01-04');
    const count = () => h.one("SELECT SUM(target_count) AS n FROM st_tasks WHERE kind = 'campaign'").n;
    const all = count(); expect(all).toBe(60);
    at('2027-01-24'); await X.stRecReplanApply(id, '2027-01-24');
    expect(count()).toBe(all);
    at('2027-02-06'); await X.stRecReplanApply(id, '2027-02-06');
    // What its last days cannot hold waits, as one task with no day; nothing of it is dropped.
    const most = () => h.one("SELECT MAX(minutes_planned) AS m FROM st_tasks WHERE kind = 'campaign' AND date > ''").m;
    const waits = () => h.all("SELECT target_count AS n FROM st_tasks WHERE kind = 'campaign' AND date = ''");
    expect(most()).toBeLessThanOrEqual(300); expect(count()).toBe(all); expect(waits()).toHaveLength(1);
    // Over: all of it waits, none is left on a day gone by, and Replan again changes nothing.
    at('2027-02-10'); await X.stRecReplanApply(id, '2027-02-10');
    expect(waits()).toEqual([{ n: all }]); await X.stRecReplanApply(id, '2027-02-10'); expect(waits()).toEqual([{ n: all }]);
  });
});
