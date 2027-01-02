/**
 * studyMoveRework.test.ts: a task moved with Rework the Plan. Every kind of
 * task of a whole plan is moved to many days, and the same rules are held
 * each time: nothing lost or asked twice, a paper in its order, the exams
 * where they were, every other day inside its hours, and one Undo.
 */
import { describe, expect, it } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';
import { usual } from './fixtures/studyUsual';

type Any = any;
const week = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Sat: 5, Sun: 4 };
const today = '2027-01-05';

async function world() {
  const h = studyHarness(['__testables']); const X: Any = h.S.__testables;
  const asked: Any[] = []; let answer = 'rework';
  X.__setApi({ ...h.api, window: { ...(h.api as Any).window, showInformationMessage: async () => undefined, showQuickPick: async (items: Any[], o: Any) => { asked.push({ items, o }); return items.find((i) => i.id === answer); } }, editors: { openEditor: async () => undefined, openEditors: [] }, ui: { ...(h.api as Any).ui, showUndoToast: () => {} } });
  h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'E', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1)");
  for (let i = 1; i <= 5; i++) {
    h.sql.exec(`INSERT INTO st_papers (id, subject_id, name, ord, guide_pages, created_at) VALUES (${i}, 1, 'Paper${i}', ${i}, ${20 + i * 6}, 1)`);
    await X.stAddProblems(Array.from({ length: 8 + i * 2 }, (_, k) => ({ title: `P${i}.${k}`, workbook: '{}', paperId: i, source: 'rf' })));
  }
  for (let i = 1; i <= 3; i++) await X.stAddProblems([{ title: `E${i}`, workbook: '{}', paperId: 0, source: 'exam', group: `pe${i}`, groupLabel: `Practice Exam ${i}` }]);
  const id = await X.stNewPlanMake({ subjectId: 1, name: 'Spring', start: '2027-01-04', exam: '2027-04-05', studyDays: week, timeOff: [{ name: 'Trip', start: '2027-01-29', end: '2027-02-01' }], phases: usual('2027-01-04', '2027-04-05') });
  h.sql.exec("UPDATE st_tasks SET done_at = 1, done_on = date WHERE date < '2027-01-05'");
  return { h, X, id, asked, say: (a: string) => { answer = a; } };
}
const hours = (X: Any, plan: Any, d: string) => X.stDayEffective(plan, d).hours * 60;

describe('moving a task and reworking the plan round it', () => {
  it('holds its rules wherever a reading goes', async () => {
    const { h, X, id } = await world();
    const plan = await X.stRecPlan(id);
    const rows = () => h.all('SELECT * FROM st_tasks ORDER BY id').map((r: Any) => ({ ...r, updated_at: 0 }));
    const before = rows(); const phasesBefore = h.all('SELECT * FROM st_plan_phases ORDER BY id');
    const sum = (k: string) => h.one(`SELECT SUM(${k === 'read' ? 'target_to - target_from + 1' : 'target_count'}) AS n FROM st_tasks WHERE kind = '${k}'`).n;
    const totals = { read: sum('read'), problems: sum('problems') };
    const exams = h.all("SELECT date, title FROM st_tasks WHERE kind = 'exam' ORDER BY title");
    const learnEnd = phasesBefore.find((p: Any) => p.name === 'Learn').end_date;
    const reads = before.filter((t: Any) => t.kind === 'read' && !t.done_at);
    expect(reads.length).toBeGreaterThan(12);
    let moved = 0; let local = 0;
    for (const [i, t] of reads.entries()) for (const by of [1, 2, 5, 12, -2]) {
      const to = X.stPlanAddDays(t.date, by);
      if (to < today || to > learnEnd || (i + Math.abs(by)) % 2 || !hours(X, plan, to)) continue;
      const at = `${t.title} -> ${to}`;
      await X.stRecMoveRework(await X.stRecTask(t.id), to, today); moved += 1;
      const now = rows(); const open = now.filter((r: Any) => !r.done_at);
      expect({ read: sum('read'), problems: sum('problems') }, at).toEqual(totals);
      // No page twice.
      const pages = now.filter((r: Any) => r.kind === 'read').flatMap((r: Any) => Array.from({ length: r.target_to - r.target_from + 1 }, (_, k) => `${r.paper_id}:${r.target_from + k}`));
      expect(new Set(pages).size, at).toBe(pages.length);
      // It stays where he put it, and the pages after it come on that day or later.
      expect(open.find((r: Any) => r.id === t.id).date, at).toBe(to);
      for (const r of open) if (r.kind === 'read' && r.paper_id === t.paper_id && r.target_from > t.target_to) expect(r.date >= to, `${at}: ${r.title} on ${r.date}`).toBe(true);
      // No practice on a paper before any of it is read.
      for (const r of open) if (['problems', 'questions'].includes(r.kind) && r.paper_id) expect(r.date >= now.filter((x: Any) => x.kind === 'read' && x.paper_id === r.paper_id).map((x: Any) => x.date).sort()[0], `${at}: ${r.title}`).toBe(true);
      expect(h.all("SELECT date, title FROM st_tasks WHERE kind = 'exam' ORDER BY title"), at).toEqual(exams);
      // Every other day is inside its hours, none is a day off.
      const by2 = new Map<string, number>(); for (const r of open) if (r.kind !== 'exam') by2.set(r.date, (by2.get(r.date) ?? 0) + r.minutes_planned);
      for (const [d, m] of by2) if (d !== to) expect(m, `${at}: ${d}`).toBeLessThanOrEqual(hours(X, plan, d) + 5);
      // The phases follow one another, and each holds its own tasks.
      const ph = h.all('SELECT * FROM st_plan_phases ORDER BY start_date'); const own = new Map(ph.map((p: Any) => [p.id, p]));
      for (let k = 1; k < ph.length; k++) expect(ph[k].start_date > ph[k - 1].end_date, `${at}: ${ph[k].name}`).toBe(true);
      for (const r of open) if (r.placed_by === 'study') { const p: Any = own.get(r.phase_id); expect(r.date >= p.start_date, `${at}: ${r.title} on ${r.date}`).toBe(true); }
      // Days before both of them, and every phase but the learning's own stretch, are as they were.
      const first = to < t.date ? to : t.date; const same = (l: Any[]) => l.filter((r: Any) => r.date < first).map((r: Any) => [r.id, r.date, r.title]);
      if (ph.every((p: Any, k: number) => p.end_date === phasesBefore.find((x: Any) => x.id === p.id).end_date || k > 9)) { expect(same(now), at).toEqual(same(before)); local += 1; }
      // No crumbs: one reading and one quiz of a kind for a paper on a day, unless one is his.
      const keys = open.filter((r: Any) => r.placed_by === 'study' && ['questions', 'problems'].includes(r.kind)).map((r: Any) => [r.date, r.kind, r.paper_id].join());
      expect(new Set(keys).size, at).toBe(keys.length);
      await X.stRecReplanUndo(id);
      expect(rows(), at).toEqual(before);
      expect(h.all('SELECT * FROM st_plan_phases ORDER BY id'), at).toEqual(phasesBefore);
    }
    expect(moved).toBeGreaterThan(25);
    // Most moves are settled within a stretch of the plan, not by laying all of it again.
    expect(local / moved).toBeGreaterThan(0.8);
  });

  it('holds a reading sent past its phase: nothing of its paper is lost, the phases and the exams stay where he put them', async () => {
    const { h, X, id } = await world();
    const phases = h.all('SELECT * FROM st_plan_phases ORDER BY id'); const exams = h.all("SELECT date, title FROM st_tasks WHERE kind = 'exam' ORDER BY title"); const learn = phases.find((p: Any) => p.name === 'Learn').end_date;
    const pages = () => h.one("SELECT SUM(target_to - target_from + 1) AS n FROM st_tasks WHERE paper_id = 4 AND kind = 'read'").n; const all = pages();
    const t = await X.stRecTask(h.one("SELECT id FROM st_tasks WHERE kind = 'read' AND paper_id = 4 AND done_at = 0 ORDER BY date LIMIT 1").id);
    let to = X.stPlanAddDays(learn, 4); while (!hours(X, await X.stRecPlan(id), to)) to = X.stPlanAddDays(to, 1);
    await X.stRecMoveRework(t, to, today);
    expect(pages()).toBe(all); expect(h.one('SELECT date FROM st_tasks WHERE id = ?', t.id).date).toBe(to);
    for (const r of h.all("SELECT date FROM st_tasks WHERE paper_id = 4 AND kind = 'read' AND target_from > ?", t.to)) expect(!r.date || r.date >= to).toBe(true);
    expect(h.all('SELECT * FROM st_plan_phases ORDER BY id')).toEqual(phases); expect(h.all("SELECT date, title FROM st_tasks WHERE kind = 'exam' ORDER BY title")).toEqual(exams);
  });

  it('an exam moved within its weeks leaves the other exams alone; the practice between them is laid round it', async () => {
    const { h, X, id } = await world();
    const plan = await X.stRecPlan(id);
    const e = h.all("SELECT id, date FROM st_tasks WHERE kind = 'exam' ORDER BY date");
    const to = X.stPlanAddDays(e[1].date, 1);
    await X.stRecMoveRework(await X.stRecTask(e[1].id), to, today);
    expect(h.all("SELECT date FROM st_tasks WHERE kind = 'exam' ORDER BY date").map((r: Any) => r.date)).toEqual([e[0].date, to, e[2].date]);
    expect(h.all("SELECT kind FROM st_tasks WHERE date = ? AND kind <> 'exam'", to).length * (hours(X, plan, to) > 240 ? 0 : 1)).toBe(0);
    expect(h.one('SELECT COUNT(*) AS n FROM st_tasks WHERE date = ?', e[1].date).n).toBeGreaterThan(0);
  });
});

describe('the smallest change that holds', () => {
  it('mixed practice and a coverage quiz moved within their phase change only the days between, and nothing is lost', async () => {
    const { h, X, id } = await world(); const plan = await X.stRecPlan(id);
    for (const kind of ["kind = 'problems' AND paper_id = 0", "kind = 'quiz'"]) {
      const all = h.all(`SELECT id, date FROM st_tasks WHERE ${kind} AND date > '' ORDER BY date`); expect([kind, all.length > 1]).toEqual([kind, true]); const a = all[1]; let to = X.stPlanAddDays(a.date, 1); while (!hours(X, plan, to)) to = X.stPlanAddDays(to, 1);
      const out = () => h.all('SELECT id, date, title FROM st_tasks WHERE date < ? OR date > ? ORDER BY id', a.date, X.stPlanAddDays(to, 7)); const n = () => h.one(`SELECT SUM(target_count) AS n FROM st_tasks WHERE ${kind}`).n; const before = [out(), n()];
      await X.stRecMoveRework(await X.stRecTask(a.id), to, today);
      expect(h.one('SELECT date FROM st_tasks WHERE id = ?', a.id).date, kind).toBe(to); expect([out(), n()], kind).toEqual(before);
    }
  });

  it('a reading missed on a day gone by, done today: the days ahead make room, and what is ticked is untouched', async () => {
    const { h, X } = await world();
    const now = '2027-01-07';
    const t = h.one("SELECT id FROM st_tasks WHERE kind = 'read' AND done_at = 0 AND date < ? ORDER BY date LIMIT 1", now).id;
    const done = h.all('SELECT id, date FROM st_tasks WHERE done_at > 0');
    await X.stRecMoveRework(await X.stRecTask(t), now, now);
    expect(h.one('SELECT date FROM st_tasks WHERE id = ?', t).date).toBe(now);
    expect(h.one("SELECT SUM(minutes_planned) AS m FROM st_tasks WHERE date = ? AND done_at = 0", now).m).toBeLessThanOrEqual(125);
    expect(h.all('SELECT id, date FROM st_tasks WHERE done_at > 0')).toEqual(done);
  });
});

describe('the choice', () => {
  it('is asked each time, says what each does, and moves nothing when it is let go', async () => {
    const { h, X, id, asked, say } = await world();
    const t = h.one("SELECT id, date, title FROM st_tasks WHERE kind = 'read' AND done_at = 0 ORDER BY date LIMIT 1");
    const to = X.stPlanAddDays(t.date, 2);
    const all = () => h.all('SELECT id, date FROM st_tasks ORDER BY id');
    const before = all();
    say('none'); expect(await X.stHomeMoveTask(t.id, to)).toBe(false); expect(all()).toEqual(before);
    expect(asked[0].items.map((i: Any) => i.label)).toEqual(['Only This Task', 'Rework the Plan']);
    expect(asked[0].items[1].description).toMatch(/^\d+ tasks? change, none after \d+ January$/);
    say('only'); expect(await X.stHomeMoveTask(t.id, to)).toBe(true);
    expect(all()).toEqual(before.map((r: Any) => (r.id === t.id ? { ...r, date: to } : r)));
    expect(asked.length).toBe(2);
    void id;
  });
});
