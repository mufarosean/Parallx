// @vitest-environment jsdom
/**
 * studyRecordSafety.test.ts: nothing he did in Study is lost, counted twice
 * or repeated by what comes after it: a file read again, an old quiz looked
 * at, Replan and its Undo, a campaign, a new plan. Over the real record.
 */
import { describe, expect, it, vi } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

type Any = any;

const week = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Sat: 4, Sun: 3 };
const el = (p: Any, tag = 'div') => { const e = document.createElement(tag); if (p?.appendChild) p.appendChild(e); return e; };

function world(papers = 1) {
  const h = studyHarness(['__testables', 'stSheetCard', 'stWorkSync', 'stActivation', 'stRecStudied', 'stFlushSheets']);
  const X: Any = h.S.__testables; const mounts: Any[] = [];
  const kit: Any = { createBlock: (p: Any, tag: string) => el(p, tag), createSegmented: (p: Any, o: Any) => ({ element: el(p), value: o.value }) };
  const ui = new Proxy(kit, { get: (t, k) => t[k] ?? ((p: Any) => el(p, 'button')) });
  const sheets: Any = { available: true, onDidChange: () => ({ dispose() {} }), mount: async (_e: Any, o: Any) => { const m: Any = { o, text: o.workbook, read: () => m.text, load: async () => {}, dispose() {} }; mounts.push(m); return m; } };
  X.__setApi({ ...h.api, ui, icons: { createIconHtml: () => '' }, editors: { openEditor: async () => undefined, openEditors: [] }, sheets });
  h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'E', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1)");
  for (let i = 1; i <= papers; i++) h.sql.exec(`INSERT INTO st_papers (id, subject_id, name, guide_pages, created_at) VALUES (${i}, 1, 'Mack${i}', 40, 1)`);
  return { h, X, S: h.S as Any, mounts, sheets };
}
const add = (X: Any, n: number, more: Any = {}) => X.stAddProblems(Array.from({ length: n }, (_, i) => ({ title: `P${i}`, workbook: '{"o":1}', paperId: 1, source: 'rf', ...more })));
async function planned(exams = 0) {
  const w = world(); await add(w.X, 40);
  for (let i = 1; i <= exams; i++) await add(w.X, 1, { title: `E${i}`, paperId: 0, source: 'exam', group: `pe${i}`, groupLabel: `Practice Exam ${i}` });
  const id = await w.X.stNewPlanMake({ subjectId: 1, name: 'Spring', start: '2027-01-04', exam: '2027-03-01', studyDays: week, timeOff: [] });
  return { ...w, id };
}
const today = '2027-01-08';
const sheet = (name: string, v: string, id = 1) => ({ name, title: name, question: v, group: '', groupLabel: '', source: 'other', sourceLabel: '', kind: 'quant', quadrant: 0, rating: '', recipe: '', recipeGroup: '', points: null, tags: [], workbook: `{"id":"ws-xlsx-${id}-${id}","n":"${v}"}`, solution: { column: -1, row: -1 }, solutionWorkbook: '' });

describe('work on a problem', () => {
  it('is still there when its file is read again unchanged, and typed on, never over', async () => {
    const { h, X, S, mounts, sheets } = world();
    sheets.readFile = async () => ({ sheets: [sheet('Q1', 'one', 1)], history: [] });
    await X.stImportWorkbook('/ws/B.xlsx', { subjectId: 1 });
    const q = h.one('SELECT id FROM st_questions').id;
    const s = await X.stStartQuiz({ subjectId: 1, questionIds: [q], name: 'Q' }, { open: false });
    await X.stSaveSheetWork(q, { work: '{"MY":"WORK"}', worked: true, seconds: 1500, sessionId: s.id });
    // The reader gives the same sheet another id each time.
    sheets.readFile = async () => ({ sheets: [sheet('Q1', 'one', 2)], history: [] });
    expect(await X.stImportWorkbook('/ws/B.xlsx', { subjectId: 1 })).toMatchObject({ added: 0, updated: 0 });
    // The sheet itself changed: his work on the old one is kept, and what he does now is an attempt of its own.
    h.sql.exec('UPDATE st_sheets SET sheet_at = 9e15');
    const item = (await X.stListSessionItems(s.id))[0];
    const card = S.stSheetCard(document.body.appendChild(document.createElement('div')), { q: { id: q, stem: 'Q1' }, session: s, item, onRate() {} });
    await card.ready;
    mounts[0].text = '{"one":"cell"}'; mounts[0].o.onEdited(); await card.close();
    expect(h.all('SELECT work FROM st_sheet_work ORDER BY id').map((r: Any) => r.work)).toEqual(['{"MY":"WORK"}', '{"one":"cell"}']);
  });

  it('typed right before the app closes is kept', async () => {
    const { h, X, S, mounts } = world(); await add(X, 1);
    const q = h.one('SELECT id FROM st_questions').id;
    const s = await X.stStartQuiz({ subjectId: 1, questionIds: [q], name: 'Q' }, { open: false });
    const card = S.stSheetCard(document.body.appendChild(document.createElement('div')), { q: { id: q, stem: 'P0' }, session: s, item: (await X.stListSessionItems(s.id))[0], onRate() {} });
    await card.ready;
    mounts[0].text = '{"a":1}'; mounts[0].o.onEdited(); mounts[0].text = '{"a":2}'; mounts[0].o.onChanged();
    await S.stFlushSheets();
    expect(h.one('SELECT work FROM st_sheet_work').work).toBe('{"a":2}');
    card.dispose();
  });

  it('two files with a sheet of one name are two problems', async () => {
    const { h, X, sheets } = world();
    for (const [file, v] of [['/ws/Mack/Problems.xlsx', 'mack'], ['/ws/Clark/Problems.xlsx', 'clark']]) { sheets.readFile = async () => ({ sheets: [sheet('Q1', v)], history: [] }); await X.stImportWorkbook(file, { subjectId: 1 }); }
    expect(h.all('SELECT question FROM st_sheets ORDER BY question_id').map((r: Any) => r.question)).toEqual(['mack', 'clark']);
  });

  it('looking at an old quiz changes no rating, date or XP', async () => {
    const { h, X, S } = world(); await add(X, 1);
    const q = h.one('SELECT id FROM st_questions').id;
    const old = await X.stStartQuiz({ subjectId: 1, questionIds: [q], name: 'Old' }, { open: false });
    await X.stSaveSheetWork(q, { work: '{"w":1}', worked: true, rating: 'hard', sessionId: old.id });
    h.sql.exec('UPDATE st_sheet_work SET updated_at = updated_at - 5e8; UPDATE st_sessions SET finished_at = 1');
    const later = await X.stStartQuiz({ subjectId: 1, questionIds: [q], name: 'New' }, { open: false });
    await X.stSaveSheetWork(q, { work: '{"w":2}', worked: true, rating: 'easy', sessionId: later.id });
    h.sql.exec(`UPDATE st_sheet_work SET updated_at = updated_at - 1e8 WHERE session_id = ${later.id}`);
    const state = async () => [h.all('SELECT rating, updated_at FROM st_sheet_work ORDER BY id'), (await X.stBankRows(1))[0].state, (await X.stSheetXp()).xp];
    const before = await state();
    const card = S.stSheetCard(document.body.appendChild(document.createElement('div')), { q: { id: q, stem: 'P0' }, session: old, item: (await X.stListSessionItems(old.id))[0], over: true, onRate() {} });
    await card.ready; card.count(30); await card.close();
    expect(await state()).toEqual(before);
  });

  it('a task\'s quiz of problems counts its hour once', async () => {
    const { h, X, S } = world(); await add(X, 3);
    const day = new Date().toISOString().slice(0, 10);
    h.sql.exec(`INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, study_days_json, imported_at) VALUES (4, 1, 'Plan', 1, '${X.stPlanAddDays(day, -7)}', '${X.stPlanAddDays(day, 60)}', '{"Mon":2}', 1)`);
    const t = await X.stRecTaskAdd(4, day, { kind: 'problems', title: '3 problems on Mack1', count: 3, paperId: 1, minutes: 45 }, { by: 'study' });
    await X.stTaskQuizOpen(t, await X.stRecPlan(4));
    const s = await X.stQuizOfKey(`task:${t.id}`);
    for (const i of await X.stListSessionItems(s.id)) await X.stAddSheetSeconds(day, i.questionId, s.id, 1200);
    h.sql.exec(`UPDATE st_sessions SET seconds = 3600, finished_at = 5 WHERE id = ${s.id}`);
    await X.stTaskQuizDone({ key: `task:${t.id}`, seconds: 3600, items: 3 });
    await S.stWorkSync(S.stActivation());
    expect([...(await S.stRecStudied(await X.stRecPlan(4))).values()].reduce((a: number, m: Any) => a + m, 0)).toBe(60);
  });
});

describe('Replan', () => {
  it('its Undo keeps what he added or unticked since, and is not offered once he has gone on with it', async () => {
    const { h, X, id } = await planned();
    const first = h.one('SELECT id FROM st_tasks ORDER BY date LIMIT 1').id;
    await X.stRecTaskTick(first, { today: '2027-01-04' });
    await X.stRecReplanApply(id, today);
    await X.stRecTaskAdd(id, '2027-01-20', { kind: 'other', title: 'Call the proctor', minutes: 10 });
    await X.stRecTaskUntick(first);
    expect(await X.stRecReplanUndo(id)).toBeGreaterThan(0);
    expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE title = 'Call the proctor'").n).toBe(1);
    expect(h.one('SELECT COUNT(*) AS n FROM st_tasks WHERE id = ?', first).n).toBe(1);
    await X.stRecReplanApply(id, today);
    await X.stRecTaskTick(h.one("SELECT id FROM st_tasks WHERE date >= ? AND kind = 'read' ORDER BY date LIMIT 1", today).id, { today });
    const now = h.all('SELECT id FROM st_tasks ORDER BY id');
    expect(await X.stRecUndoOf(id)).toBeNull();
    expect(await X.stRecReplanUndo(id)).toBeNull();
    expect(h.all('SELECT id FROM st_tasks ORDER BY id')).toEqual(now);
  });

  it('with hardly a study day left before the exams no paper loses anything and no day is asked more than it has; the repeats give way, and come back with time', async () => {
    for (const back of [0, 1, 2]) {
      const { h, X, id } = await planned(2);
      const exams = h.one("SELECT start_date AS d FROM st_plan_phases WHERE work = 'Practice Exams'").d;
      const day = X.stPlanAddDays(exams, -Math.max(1, back));
      if (!back) await X.stRecDaySet(id, day, { hours: 0, off: true });
      // The series may be sized anew for the days there are: whole, each quiz once.
      const count = () => ({ quiz: h.all("SELECT target_from AS k, target_to AS n FROM st_tasks WHERE kind = 'quiz' ORDER BY target_from").every((q: Any, i: number, l: Any[]) => q.k === i + 1 && q.n === l.length) && h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE kind = 'quiz'").n > 0, problems: h.one("SELECT SUM(target_count) AS n FROM st_tasks WHERE kind = 'problems'").n, read: h.one("SELECT SUM(target_to - target_from + 1) AS n FROM st_tasks WHERE kind = 'read'").n });
      const before = count(); expect(before.quiz).toBe(true);
      await X.stRecReplanApply(id, day);
      expect({ ...count(), quiz: true }, String(back)).toEqual(before);
      const plan = await X.stRecPlan(id);
      for (const r of h.all("SELECT date, SUM(minutes_planned) AS m FROM st_tasks WHERE done_at = 0 AND date > '' GROUP BY date HAVING SUM(kind = 'exam') = 0")) expect(r.m, `${back}: ${r.date}`).toBeLessThanOrEqual(X.stDayEffective(plan, r.date).hours * 60 + 5);
      await X.stRecPlanSet(id, { exam: '2027-05-10' }); await X.stRecReplanApply(id, day);
      expect(count()).toEqual(before);
      expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE date = ''").n).toBe(0);
      expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE kind = 'exam' AND date >= ?", day).n).toBe(2);
    }
  });

  it('again and again leaves the coverage quizzes as long as their problems take', async () => {
    const { h, X, id } = await planned(2);
    const minutes = () => h.one("SELECT SUM(minutes_planned) AS m FROM st_tasks WHERE kind = 'quiz'").m;
    const numbers = () => { const r = h.all("SELECT target_from AS k, target_to AS n FROM st_tasks WHERE kind = 'quiz' ORDER BY date, ord"); return r.map((x: Any) => x.k).join() === Array.from({ length: r[0].n }, (_, i) => i + 1).join(); };
    const first = minutes(); expect(first).toBeGreaterThan(0);
    for (let i = 0; i < 4; i++) await X.stRecReplanApply(id, X.stPlanAddDays('2027-01-04', i));
    expect(minutes()).toBeGreaterThanOrEqual(first * 0.9);
    expect(numbers()).toBe(true);
  });

  it('keeps the cards of a paper with nothing else left, never asks for a page he has read, and keeps a quiz begun but not rated', async () => {
    const { h, X, id } = await planned();
    const reads = h.all("SELECT id, date, target_from AS f, target_to AS t FROM st_tasks WHERE kind = 'read' ORDER BY date");
    await X.stRecTaskTick(reads[1].id, { today: reads[1].date });
    const t = await X.stRecTask(h.one("SELECT id FROM st_tasks WHERE kind = 'problems' AND date < ? ORDER BY date LIMIT 1", today).id);
    await X.stTaskQuizOpen(t, await X.stRecPlan(id));
    const quiz = await X.stQuizOfKey(`task:${t.id}`);
    await X.stSaveSheetWork(h.one('SELECT question_id AS q FROM st_session_items WHERE session_id = ? ORDER BY ord LIMIT 1', quiz.id).q, { work: '{"a":1}', worked: true, seconds: 3000, sessionId: quiz.id });
    await X.stRecReplanApply(id, today);
    for (const r of h.all("SELECT title, target_from AS f, target_to AS t FROM st_tasks WHERE kind = 'read' AND done_at = 0")) expect(r.t < reads[1].f || r.f > reads[1].t, r.title).toBe(true);
    expect(await X.stRecTask(t.id)).toBeTruthy();
    expect([...(await X.stWaitingQuizzes())]).not.toContain(quiz.id);

    const w = await planned();
    const learn = w.h.one("SELECT id, end_date AS e FROM st_plan_phases WHERE work = 'Learn'");
    w.h.sql.exec(`UPDATE st_tasks SET done_at = 1, done_on = date WHERE phase_id = ${learn.id}; INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, minutes_planned, ord, placed_by, pinned, phase_id, updated_at) VALUES (${w.id}, '${learn.e}', 1, 'cards', 'Cards on Mack1', 20, 9, 'study', 0, ${learn.id}, 1)`);
    await w.X.stRecReplanApply(w.id, w.X.stPlanAddDays(learn.e, 1));
    expect(w.h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE kind = 'cards' AND done_at = 0").n).toBe(1);
  });
});

describe('a campaign and a new plan', () => {
  const cook = { name: 'Cook', start: '2027-02-01', end: '2027-02-14', pick: { kind: 'problem', from: '', paperId: 0 }, perDay: 4 };

  it('added over the coverage quizzes, crowds no day: what it displaces is laid round it', async () => {
    const { h, X, id } = await planned(2);
    const q = h.one("SELECT MIN(date) AS a, MAX(date) AS b FROM st_tasks WHERE kind = 'quiz'");
    const r = await X.stRecCampaignSave(id, { ...cook, start: q.a, end: q.b, perDay: 6 }, '2027-01-03');
    const worst = h.one("SELECT MAX(m) AS m FROM (SELECT SUM(minutes_planned) AS m FROM st_tasks WHERE kind <> 'exam' GROUP BY date)").m;
    expect(worst).toBeLessThanOrEqual(4 * 60 + 5);
    expect(h.all("SELECT id FROM st_tasks WHERE kind = 'quiz'").length).toBeGreaterThan(0);
    await r.undo();
    expect(h.one("SELECT MIN(date) AS a, MAX(date) AS b FROM st_tasks WHERE kind = 'quiz'")).toEqual(q);
  });

  it('changing a campaign adds no second part to a day whose part is ticked, and takes no quiz he has begun', async () => {
    const { h, X, id } = await planned();
    const t = await X.stRecTask(h.one("SELECT id FROM st_tasks WHERE kind = 'mixed' AND date = '2027-02-02'").id);
    await X.stTaskQuizOpen(t, await X.stRecPlan(id));
    h.sql.exec(`UPDATE st_session_items SET answered_at = 5 WHERE session_id = ${(await X.stQuizOfKey(`task:${t.id}`)).id} AND ord < 2`);
    const c = await X.stRecCampaignSave(id, { ...cook, perDay: 8 }, today);
    expect(await X.stRecTask(t.id)).toBeTruthy();
    await X.stRecTaskTick(h.one("SELECT id FROM st_tasks WHERE kind = 'campaign' ORDER BY date LIMIT 1").id, { today: '2027-02-01' });
    await X.stRecCampaignSave(id, { ...cook, id: c.id, name: 'Cookbook' }, '2027-02-01');
    expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE kind = 'campaign' AND date = '2027-02-01'").n).toBe(1);
  });

  it('a new plan lays only what is not learned, and brings his quizzes, days and campaigns; taken back, all is as it was', async () => {
    const { h, X, id } = await planned();
    h.sql.exec("UPDATE st_tasks SET done_at = 1, done_on = date WHERE kind = 'read' AND date <= '2027-01-06'");
    const read = h.one("SELECT MAX(target_to) AS p FROM st_tasks WHERE kind = 'read' AND done_at > 0").p;
    const chosen = (await X.stBankRows(1)).slice(30, 33);
    const own = await X.stQuizOnDay({ planId: id, date: '2027-02-20', subjectId: 1, name: 'My three', rows: chosen });
    await X.stRecDaySet(id, '2027-02-13', { hours: 3, off: false });
    await X.stRecCampaignSave(id, cook, today);
    const all = () => h.all('SELECT * FROM st_tasks ORDER BY id').map((r: Any) => ({ ...r, updated_at: 0 }));
    const before = all();
    const next = await X.stNewPlanMake({ ...(await X.stRecPlanBefore(1, today)), subjectId: 1 });
    const carried = await X.stRecPlanCarry(id, next);
    const pages = h.all("SELECT target_from AS f, target_to AS t FROM st_tasks WHERE plan_id = ? AND kind = 'read'", next);
    expect(Math.min(...pages.map((p: Any) => p.f))).toBe(read + 1);
    expect(h.one('SELECT plan_id FROM st_tasks WHERE id = ?', own).plan_id).toBe(next);
    const quiz = await X.stQuizOfKey(`task:${own}`);
    expect(h.all('SELECT question_id AS q FROM st_session_items WHERE session_id = ? ORDER BY ord', quiz.id).map((r: Any) => r.q)).toEqual(chosen.map((r: Any) => r.id));
    expect(h.one('SELECT hours FROM st_plan_days WHERE plan_id = ?', next).hours).toBe(3);
    expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE plan_id = ? AND kind = 'campaign'", next).n).toBeGreaterThan(0);
    expect(await X.stRecPlanTakeBack(next, carried)).toBe(true);
    expect(all()).toEqual(before);
  });
});

it('one paper in two subjects pays its problems once', async () => {
  const { h, X } = world(); await add(X, 20);
  h.sql.exec("INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (2, 'Fall', 0, 1); INSERT INTO st_papers (id, subject_id, name, created_at) VALUES (9, 2, 'Mack1', 1)");
  for (const [sid, pid] of [[1, 1], [2, 9]]) await X.stRecLogUpsert({ subjectId: sid, paperId: pid, day: '2027-01-05', source: 'tool:sheets', slot: '', kind: 'Problems', tool: 'T', minutes: 100, items: 20, right: 0, origin: 'App' });
  const x = await X.stRecXp();
  expect(x.xp - x.parts.rewards - x.parts.fixed).toBe(200);
});

it('as the next task begins, the tabs of finished quizzes go; one being worked, unrated, in front or not a task\'s stays', async () => {
  const { h, X } = world(); await add(X, 6);
  const closed: string[] = [];
  const tab = (id: number, isActive = false) => ({ id: `x:study:session-${id}`, isActive });
  h.sql.exec("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, study_days_json, imported_at) VALUES (4, 1, 'Plan', 1, '2027-01-01', '2027-04-01', '{\"Mon\":2}', 1)");
  const made: number[] = [];
  for (let i = 0; i < 5; i++) {
    const q = h.all('SELECT id FROM st_questions ORDER BY id')[i].id;
    const t = await X.stRecTaskAdd(4, '2027-01-04', { kind: 'problems', title: `T${i}`, count: 1, paperId: 1, minutes: 15 });
    const s = await X.stStartQuiz({ subjectId: 1, questionIds: [q], name: `T${i}`, key: i === 4 ? '' : `task:${t.id}` }, { open: false });
    made.push(s.id);
    if (i !== 1) h.sql.exec(`UPDATE st_sessions SET finished_at = 5 WHERE id = ${s.id}; UPDATE st_tasks SET done_at = 5 WHERE id = ${t.id}; UPDATE st_session_items SET status = '${i === 2 ? 'answered' : 'right'}', answered_at = 5 WHERE session_id = ${s.id}`);
  }
  X.__setApi({ ...h.api, editors: { openEditors: made.map((id, i) => tab(id, i === 3)), closeEditor: async (id: string) => { closed.push(id); return true; } } });
  await X.stCloseDoneQuizzes();
  expect(closed).toEqual([`x:study:session-${made[0]}`]);
});

it('other hours are for the days to come: the weeks gone by keep the hours they had', async () => {
  const { X, id } = await planned();
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2027-01-20T12:00:00'));
  try {
    const at = async (d: string) => X.stDayEffective(await X.stRecPlan(id), d).hours;
    expect(await at('2027-01-05')).toBe(2);
    expect(await X.stRecPlanSet(id, { studyDays: { Mon: 1, Tue: 1 } })).toBe('');
    expect([await at('2027-01-05'), await at('2027-01-09'), await at('2027-01-08')]).toEqual([2, 4, 0]);
    expect([await at('2027-01-26'), await at('2027-01-30')]).toEqual([1, 0]);
  } finally { vi.useRealTimers(); }
});
