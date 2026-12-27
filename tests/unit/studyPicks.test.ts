// studyPicks.test.ts — Study's tasks whose problems a tool chooses, and a task put on many days
// (through the generated main.js, over SQLite with every migration).
import { describe, it, expect } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

function record() {
  const h = studyHarness(['__testables']);
  const T = h.S.__testables;
  h.sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (1, 'Exam 7', 1)").run();
  h.sql.prepare("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, 1, 'Spring', 1, '2027-01-04', '2027-02-01', 12, ?, 1)").run(JSON.stringify({ Mon: 3, Tue: 3, Wed: 3, Thu: 3 }));
  h.sql.prepare("INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (1, 'Problems', 'Problems', '2027-01-04', '2027-01-13', 0, 1)").run();
  h.sql.prepare("INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date) VALUES (1, 'Away', '2027-01-19', '2027-01-20')").run();
  const undo: { run: null | (() => Promise<void>) } = { run: null };
  h.api.ui = { showUndoToast: (o: any) => { undo.run = o.undo; } };
  return { ...h, T, undo };
}
const { T: P } = record();

describe('the words of such a task', () => {
  it('say how many, of what tag and paper, and are read back as they were meant', () => {
    for (const [words, back] of [
      ['12 new problems', { kind: 'new', count: 12, unit: '', tag: '' }],
      ['1 new problem, Mack (1994)', { kind: 'new', count: 1, unit: 'Mack (1994)', tag: '' }],
      ['Every starred problem tagged final', { kind: 'starred', count: 0, unit: '', tag: 'final' }],
      ['8 problems due again', { kind: 'due', count: 8, unit: '', tag: '' }],
    ] as const) {
      expect(P.stPickWords(back.kind, { count: back.count, paper: back.unit, tag: back.tag })).toBe(words);
      expect(P.stPickOfWords(words)).toEqual(back);
      expect(P.stTodayTarget(words)).toMatchObject({ kind: back.kind, unit: back.unit, count: back.count });
    }
    expect(P.stPickOfWords('12 mixed problems')).toBeNull();
    expect(P.stTodayTarget('Clark, problems 1 to 3')).toMatchObject({ kind: 'problems' });
  });
  it('are written for him when he gives no title, with minutes from the count until he gives his own', () => {
    expect(P.stHomeDraftTask({ kind: 'new', count: '12' })).toEqual({ title: '12 new problems', kind: 'new', paperId: 0, minutes: 180, count: 12, tag: '' });
    expect(P.stHomeDraftTask({ kind: 'starred', tag: '#final', minutes: 60 })).toMatchObject({ title: 'Every starred problem tagged final', minutes: 60, tag: 'final' });
    expect(P.stHomeDraftTask({ kind: 'read', count: 4 })).toBeNull();
  });
});

describe('a task on each study day', () => {
  const plan = async (T: any) => T.stRecPlan(1);
  it('reaches a week, the end of the phase or the day before the exam, on days with hours only', async () => {
    const { T } = record();
    const p = await plan(T);
    expect(T.stRepeatDays(p, '2027-01-06', '')).toEqual(['2027-01-06']);
    expect(T.stRepeatDays(p, '2027-01-06', 'week')).toEqual(['2027-01-06', '2027-01-07', '2027-01-11', '2027-01-12']);
    expect(T.stRepeatDays(p, '2027-01-11', 'phase')).toEqual(['2027-01-11', '2027-01-12', '2027-01-13']);
    const all = T.stRepeatDays(p, '2027-01-18', 'exam');
    expect(all).toEqual(['2027-01-18', '2027-01-21', '2027-01-25', '2027-01-26', '2027-01-27', '2027-01-28']);
    expect(T.stRepeatChoices(p, '2027-01-20').map((c: any) => c.value)).toEqual(['', 'week', 'exam']);
  });
  it('is one row a day of one series, taken off again by Undo', async () => {
    const { T, all, undo } = record();
    expect(await T.stHomeAddOn(1, '2027-01-11', T.stHomeDraftTask({ kind: 'starred', tag: 'final' }), 'phase')).toBe(3);
    const rows = all('SELECT date, kind, target_tag, series, placed_by, pinned FROM st_tasks ORDER BY date');
    expect(rows.map((r: any) => r.date)).toEqual(['2027-01-11', '2027-01-12', '2027-01-13']);
    expect(new Set(rows.map((r: any) => r.series)).size).toBe(1);
    expect(rows[0]).toMatchObject({ kind: 'starred', target_tag: 'final', placed_by: 'user', pinned: 1 });
    await undo.run!();
    expect(all('SELECT id FROM st_tasks')).toEqual([]);
  });
  it('Remove This and Later Ones leaves the days before and the ones ticked; Undo puts the rest back as they were', async () => {
    const { T, all, undo } = record();
    await T.stHomeAddOn(1, '2027-01-04', T.stHomeDraftTask({ kind: 'new', count: 5 }), 'phase');
    const before = all('SELECT id, date, series, target_count FROM st_tasks ORDER BY id');
    const at = (d: string) => before.find((r: any) => r.date === d)!.id;
    await T.stRecTaskTick(at('2027-01-12'), { today: '2027-01-12', minutes: 30 });
    expect(await T.stHomeRemoveSeries(at('2027-01-07'))).toBe(true);
    expect(all('SELECT date FROM st_tasks ORDER BY date').map((r: any) => r.date)).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-12']);
    await undo.run!();
    expect(all('SELECT id, date, series, target_count FROM st_tasks ORDER BY id')).toEqual(before);
  });
});

describe('starting one', () => {
  it('asks the tool for its pick on every paper, or on the task\'s own, under a key and a name of its day', async () => {
    const { T, sql } = record();
    const calls: any[] = [];
    const group = (g: string) => ({ group: g, label: g, total: 3, good: 0, middling: 0, poor: 0 });
    const provider = { id: 'a.problems', workKinds: ['problems', 'exam'], openWork: async (w: any) => { calls.push(w); return true; } };
    for (const [id, n] of [[7, 'Mack'], [8, 'Clark']] as const) sql.prepare('INSERT INTO st_papers (id, subject_id, name, ord, created_at) VALUES (?, 1, ?, ?, 1)').run(id, n, id);
    T._stProgressProviders.set('a.problems', { provider, groups: [group('Mack'), group('Clark')], exams: ['Practice Exam 1'] });
    try {
      const all = await T.stRecTaskAdd(1, '2027-01-05', T.stHomeDraftTask({ kind: 'new', count: 6 }));
      const one = await T.stRecTaskAdd(1, '2027-01-05', T.stHomeDraftTask({ kind: 'starred', paperId: 8, paperName: 'Clark', tag: 'final' }));
      const exam = await T.stRecTaskAdd(1, '2027-01-06', { title: 'Practice exam: Practice Exam 1', kind: 'exam', minutes: 240 });
      const gone = await T.stRecTaskAdd(1, '2027-01-06', { title: 'Practice exam: Practice Exam 9', kind: 'exam', minutes: 240 });
      for (const t of [all, one, exam]) expect(await T.stHomeOpenTaskNow(t)).toBe(true);
      expect(await T.stHomeOpenTaskNow(gone)).toBe(false);
      expect(calls).toEqual([
        { what: 'problems', groups: ['Mack', 'Clark'], key: `study:task:${all.id}`, title: '6 new problems, 5 January', count: 6, pick: 'new' },
        { what: 'problems', groups: ['Clark'], key: `study:task:${one.id}`, title: 'Every starred problem tagged final, Clark, 5 January', pick: 'starred', tag: 'final' },
        { what: 'exam', title: 'Practice Exam 1', minutes: 240, key: `study:task:${exam.id}` },
      ]);
    } finally { T._stProgressProviders.clear(); }
  });

  it('never takes a tool\'s practice exam for another subject\'s, in Start or in New Plan', async () => {
    const { T, sql } = record();
    const provider = { id: 'a.problems', workKinds: ['problems', 'exam'], openWork: async () => true };
    const entry = { provider, groups: [{ group: 'Mack', label: 'Mack', total: 3, good: 0, middling: 0, poor: 0 }], exams: ['Practice Exam 1'] };
    sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (2, 'Pottery', 1)").run();
    sql.prepare("INSERT INTO st_papers (id, subject_id, name, ord, created_at) VALUES (7, 1, 'Mack', 1, 1), (9, 2, 'Chapter 1', 1, 1)").run();
    T._stProgressProviders.set('a.problems', entry);
    try {
      expect(T.stExamHolder('Practice Exam 1', [{ id: 7, subjectId: 1, name: 'Mack' }], [entry])).toBe(entry);
      expect(T.stExamHolder('Practice Exam 1', [{ id: 9, subjectId: 2, name: 'Chapter 1' }], [entry])).toBeNull();
      expect((await T.stNewPlanMaterial(1)).exams).toEqual(['Practice Exam 1']);
      expect((await T.stNewPlanMaterial(2)).exams).toEqual([]);
      sql.prepare("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, label, ord) VALUES (1, 0, 'exam', 'Exams/RF Exam 1.pdf', 'RF Exam 1', 1)").run();
      expect((await T.stNewPlanMaterial(1)).exams).toEqual(['RF Exam 1']);
    } finally { T._stProgressProviders.clear(); }
  });

  it('a repeat it does not know is this day only', async () => {
    const { T, all } = record();
    expect(await T.stHomeAddTask({ kind: 'new', count: 3, planId: 1, date: '2027-01-11', repeat: 'daily' })).toBeGreaterThan(0);
    expect(all('SELECT date FROM st_tasks')).toEqual([{ date: '2027-01-11' }]);
  });
});
