// studyHomeFixes.test.ts — what the review of Study's record and new Home
// found, each held here (through the generated main.js, over SQLite with
// every migration): when a press of Study's icon opens Home; which tool a
// task's Start goes to; Undo after Remove; a plan the record holds being
// found by Open Plan; the hours of the week and a row's minutes in words;
// each phase's name under its own weeks.

import { describe, it, expect } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

const NAMES = ['__testables'];

function record() {
  const h = studyHarness(NAMES);
  const T = h.S.__testables;
  h.sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (1, 'Exam 7', 1)").run();
  h.sql.prepare("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, 1, 'Spring', 1, '2027-01-04', '2027-02-01', 12, ?, 1)").run(JSON.stringify({ Mon: 3, Tue: 3, Wed: 3, Thu: 3 }));
  return { ...h, T };
}

describe('Study\'s icon pressed in the activity bar', () => {
  const { T } = record();
  it('opens Home when no tab of Study\'s is in front and no sheet of its is showing', () => {
    expect(T.stLandsOnHome({ sheet: false, activeEditor: '' })).toBe(true);
    expect(T.stLandsOnHome({ sheet: false, activeEditor: 'parallx.canvas:canvas:page-1' })).toBe(true);
  });

  it('leaves him where he is in Study: on Progress, a unit, a session, a sheet\'s tab, or with a sheet showing', () => {
    expect(T.stLandsOnHome({ sheet: false, activeEditor: 'parallx-community.study:study-place:main' })).toBe(false);
    expect(T.stLandsOnHome({ sheet: false, activeEditor: 'parallx-community.study:study:session-4' })).toBe(false);
    expect(T.stLandsOnHome({ sheet: false, activeEditor: 'parallx-community.study:study:setup' })).toBe(false);
    expect(T.stLandsOnHome({ sheet: true, activeEditor: '' })).toBe(false);
    expect(T.stIsStudyEditor('parallx.worksheet:worksheet:bank')).toBe(false);
  });
});

describe('the tool a task\'s work opens in', () => {
  const group = (label: string, total: number) => ({ group: label.toLowerCase(), label, total, good: 0, middling: 0, poor: 0 });
  const tools = () => {
    const calls: any[] = [];
    const problems = { id: 'a.problems', displayName: 'Problems', workKinds: ['problems', 'quiz'], openWork: async (w: any) => { calls.push(['problems.openWork', w]); return w.what === 'problems' || w.what === 'quiz'; }, open: async (g: string[], s: string) => { calls.push(['problems.open', g, s]); return true; } };
    const cards = { id: 'b.cards', displayName: 'Cards', workKinds: ['cards'], open: async (g: string[], s: string) => { calls.push(['cards.open', g, s]); return true; } };
    const mute = { id: 'c.drills', displayName: 'Drills', openWork: async (w: any) => { calls.push(['drills.openWork', w]); return true; } };
    const list = [
      { provider: problems, groups: [group('Mack', 6), group('Venter', 0)] },
      { provider: cards, groups: [group('Mack', 12)] },
      { provider: mute, groups: [group('Mack', 3)] },
    ];
    return { calls, list, problems, cards };
  };
  const mack = [{ name: 'Mack', also: '' }];
  const data = { papers: [{ id: 7, name: 'Mack', alsoCalled: '' }, { id: 8, name: 'Venter', alsoCalled: '' }, { id: 9, name: 'Clark', alsoCalled: '' }], files: new Map() };

  it('a task of cards goes to the tool that holds cards, never to another tool\'s problems', async () => {
    const { T } = record();
    const { calls, list } = tools();
    expect(T.stWorkHolders('cards', mack, list).map((x: any) => x.id)).toEqual(['b.cards']);
    expect(await T.stWorkOpen('cards', mack, { title: 'Mack, cards' }, list)).toBe(true);
    // No openWork there: the tool's open on the paper's group.
    expect(calls).toEqual([['cards.open', ['mack'], 'rest']]);
  });

  it('a task of problems goes to the tool that holds problems, with the paper\'s groups, its range and its words', async () => {
    const { T } = record();
    const { calls, list } = tools();
    expect(await T.stWorkOpen('problems', mack, { title: 'Mack, problems 1 to 3', from: 1, to: 3 }, list)).toBe(true);
    expect(calls).toEqual([['problems.openWork', { what: 'problems', groups: ['mack'], title: 'Mack, problems 1 to 3', from: 1, to: 3 }]]);
  });

  it('a tool that says a task is not its work is not opened on all its groups instead: the next tool is asked, and with none nothing opens', async () => {
    const { T } = record();
    const calls: any[] = [];
    const refuses = { id: 'a.problems', displayName: 'Problems', workKinds: ['problems'], openWork: async (w: any) => { calls.push(['a.openWork', w.from, w.to, w.count]); return false; }, open: async () => { calls.push(['a.open']); return true; } };
    const takes = { id: 'b.problems', displayName: 'More Problems', workKinds: ['problems'], openWork: async (w: any) => { calls.push(['b.openWork', w.from, w.to, w.count]); return true; } };
    const plain = { id: 'c.problems', displayName: 'Plain Problems', workKinds: ['problems'], open: async (g: string[], s: string) => { calls.push(['c.open', g, s]); return true; } };
    const of = (...ps: any[]) => ps.map((provider) => ({ provider, groups: [group('Mack', 6)] }));
    // A range: the first refuses, the second takes it; the first's open is never called.
    expect(await T.stWorkOpen('problems', mack, { title: 'Mack, problems 4 to 6', from: 4, to: 6 }, of(refuses, takes))).toBe(true);
    expect(calls).toEqual([['a.openWork', 4, 6, undefined], ['b.openWork', 4, 6, undefined]]);
    // A count, and no other tool: nothing opens (Home then says so in words).
    calls.length = 0;
    expect(await T.stWorkOpen('problems', mack, { title: 'Mack, 5 problems', count: 5 }, of(refuses))).toBe(false);
    expect(calls).toEqual([['a.openWork', undefined, undefined, 5]]);
    // A tool with no openWork is still opened on the paper's groups.
    calls.length = 0;
    expect(await T.stWorkOpen('problems', mack, { title: 'Mack, problems 4 to 6', from: 4, to: 6 }, of(refuses, plain))).toBe(true);
    expect(calls).toEqual([['a.openWork', 4, 6, undefined], ['c.open', ['mack'], 'rest']]);
  });

  it('a tool that does not say what kind of work it holds is sent no task, and one with nothing for the paper is not asked', async () => {
    const { T } = record();
    const { calls, list } = tools();
    expect(await T.stWorkOpen('problems', [{ name: 'Venter', also: '' }], {}, list)).toBe(false);
    expect(await T.stWorkOpen('cards', [{ name: 'Clark', also: '' }], {}, list)).toBe(false);
    expect(calls).toEqual([]);
  });

  it('Start is there only when a tool holds work of the task\'s kind for its paper', () => {
    const { T } = record();
    const { list } = tools();
    const can = (task: any, providers = list) => T.stHomeCanOpen(task, T.stHomeHas(data, task, providers));
    expect(can({ kind: 'problems', paperId: 7, title: 'Problems' })).toBe(true);
    expect(can({ kind: 'cards', paperId: 7, title: 'Cards' })).toBe(true);
    // Venter has no problems (a group of none) and no cards; Clark is in no tool.
    expect(can({ kind: 'problems', paperId: 8, title: 'Problems' })).toBe(false);
    expect(can({ kind: 'cards', paperId: 8, title: 'Cards' })).toBe(false);
    expect(can({ kind: 'problems', paperId: 9, title: 'Problems' })).toBe(false);
    // A paper named only in the task's words is found by them.
    expect(can({ kind: 'problems', paperId: 0, title: 'Mack, problems 1 to 3' })).toBe(true);
    // Mixed and hard problems are of every paper of the subject; a quiz is the tool's own series.
    expect(can({ kind: 'mixed', paperId: 0, title: 'Mixed problems' })).toBe(true);
    expect(can({ kind: 'quiz', paperId: 0, title: 'Quiz 2 of 5' })).toBe(true);
    // With only the cards tool on, problems and quizzes have nowhere to open.
    const onlyCards = list.filter((x) => x.provider.id === 'b.cards');
    expect(can({ kind: 'problems', paperId: 7, title: 'Problems' }, onlyCards)).toBe(false);
    expect(can({ kind: 'quiz', paperId: 0, title: 'Quiz 2 of 5' }, onlyCards)).toBe(false);
    expect(can({ kind: 'cards', paperId: 7, title: 'Cards' }, [])).toBe(false);
  });

  it('a task opened from Home follows its kind', async () => {
    const { T, sql } = record();
    const { calls, list } = tools();
    sql.prepare("INSERT INTO st_papers (id, subject_id, name, ord, created_at) VALUES (7, 1, 'Mack', 1, 1)").run();
    for (const x of list) T._stProgressProviders.set(x.provider.id, x);
    try {
      const cardsTask = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Cards on Mack', kind: 'cards', paperId: 7 });
      expect(await T.stHomeOpenTaskNow(cardsTask)).toBe(true);
      const hard = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Hard problems', kind: 'hard' });
      expect(await T.stHomeOpenTaskNow(hard)).toBe(true);
      expect(calls).toEqual([
        ['cards.open', ['mack'], 'rest'],
        ['problems.openWork', { what: 'problems', groups: ['mack'], title: 'Hard problems', state: 'poor', key: `study:task:${hard.id}` }],
      ]);
    } finally { T._stProgressProviders.clear(); }
  });
});

describe('Undo after Remove', () => {
  it('brings the task back exactly: who placed it, pinned, carried from, its order, minutes and range, and its tick', async () => {
    const { T, all, api } = record();
    let undo: (() => Promise<void>) | null = null;
    api.ui = { showUndoToast: (o: any) => { undo = o.undo; } };
    const a = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Read Mack (1994), pages 1 to 9', kind: 'read', paperId: 3, minutes: 40, from: 1, to: 9 }, { by: 'study' });
    const b = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Problems', kind: 'problems', count: 6, minutes: 35 }, { by: 'study' });
    const c = await T.stRecTaskAdd(1, '2027-01-04', { title: 'Notes', kind: 'notes', minutes: 25 });
    await T.stRecTaskMove(c.id, '2027-01-05');
    await T.stRecTaskTick(c.id, { today: '2027-01-06', minutes: 30 });
    const rows = () => all('SELECT * FROM st_tasks ORDER BY id').map(({ updated_at: _u, ...r }: any) => r);
    const log = () => all('SELECT subject_id, paper_id, day, source, slot, kind, tool, minutes, items, his FROM st_work_log ORDER BY id');
    const before = { rows: rows(), log: log() };
    expect(before.rows.map((r: any) => [r.placed_by, r.pinned, r.carried_from, r.ord])).toEqual([['study', 0, '', 1], ['study', 0, '', 2], ['user', 1, '2027-01-04', 3]]);
    for (const id of [a.id, b.id, c.id]) {
      undo = null;
      expect(await T.stHomeRemoveTask(id)).toBe(true);
      expect(rows().length).toBe(2);
      await undo!();
      expect(rows()).toEqual(before.rows);
      expect(log()).toEqual(before.log);
    }
  });

  it('a work-log row he changed stays through Remove and is not doubled by Undo', async () => {
    const { T, all, one, api } = record();
    let undo: (() => Promise<void>) | null = null;
    api.ui = { showUndoToast: (o: any) => { undo = o.undo; } };
    const a = await T.stRecTaskAdd(1, '2027-01-05', { title: 'Read', kind: 'read', minutes: 40 });
    await T.stRecTaskTick(a.id, { today: '2027-01-05' });
    await T.stRecLogSetMinutes(one('SELECT id FROM st_work_log').id, 55);
    await T.stHomeRemoveTask(a.id);
    expect(all('SELECT minutes, his FROM st_work_log')).toEqual([{ minutes: 55, his: 1 }]);
    await undo!();
    expect(all('SELECT slot, minutes, his FROM st_work_log')).toEqual([{ slot: `task:${a.id}`, minutes: 55, his: 1 }]);
    expect(one('SELECT done_on, minutes_done FROM st_tasks WHERE id = ?', a.id)).toEqual({ done_on: '2027-01-05', minutes_done: 40 });
  });
});

describe('a plan the record holds', () => {
  it('is one of its subject\'s plans once read: Open Plan and the column\'s row find it', async () => {
    const { T } = record();
    expect(T.stPlansOfSubject(1, '2027-01-06').all).toEqual([]);
    expect(await T.stRecKeptRead()).toBe(true);
    expect(await T.stRecKeptRead()).toBe(false);
    const { all, shown } = T.stPlansOfSubject(1, '2027-01-06');
    expect(all.map((st: any) => [st.plan.id, st.plan.name, st.plan.subjectId, st.rules.exam])).toEqual([[1, 'Spring', 1, '2027-02-01']]);
    expect(shown.plan.id).toBe(1);
    expect(T.stPlansAll().length).toBe(1);
    // Past its exam it is still the subject's plan, though not the one shown.
    expect(T.stPlansOfSubject(1, '2027-03-01')).toMatchObject({ shown: null, all: [{ plan: { id: 1 } }] });
    expect(T.stPlansOfSubject(2, '2027-01-06').all).toEqual([]);
  });

  it('Open Plan opens Plan on it, named or not, and says nothing', async () => {
    const { T, api, sql } = record();
    const said: string[] = []; const opened: any[] = [];
    api.window = { showInformationMessage: async (m: string) => { said.push(m); } };
    api.editors = { openEditors: [], openEditor: async (o: any) => { opened.push(o.instanceId); }, focusEditor: async () => true };
    sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (2, 'Exam 8', 2)").run();
    await T.stRecKeptRead();
    await T.stCmdOpenPlan({ planId: 1 });
    expect(said).toEqual([]);
    expect(opened).toEqual(['plan-1']);
    await T.stCmdOpenPlan();
    expect(said).toEqual([]);
    expect(opened).toEqual(['plan-1', 'plan-1']);
  });
});

describe('words on Home', () => {
  const { T } = record();
  it('the hours of the week are whole hours and minutes, never a fraction', () => {
    expect(T.stHomeWeekHours({ done: 0.83, planned: 12 })).toBe('50 min of 12 h');
    expect(T.stHomeWeekHours({ done: 1.5, planned: 12 })).toBe('1 h 30 min of 12 h');
    expect(T.stHomeWeekHours({ done: 2, planned: 12 })).toBe('2 h of 12 h');
    expect(T.stHomeWeekHours({ done: 0, planned: 9.5 })).toBe('0 h of 9.5 h');
    expect(T.stHomeWeekHours(null)).toBe('0 h of 0 h');
    // The minutes done, when given, are said as they are: 8.52 min is 0.14 h, which read back as 8.
    expect(T.stHomeWeekHours({ done: 0.14, minutes: 8.52, planned: 14 })).toBe('9 min of 14 h');
  });

  it('a row\'s minutes are text, and the button that changes them is named for them', () => {
    expect(T.stHomeMinutesWords(45)).toEqual({ text: '45 min', label: '45 minutes, change' });
    expect(T.stHomeMinutesWords(1)).toEqual({ text: '1 min', label: '1 minute, change' });
    expect(T.stHomeMinutesWords(null)).toEqual({ text: '0 min', label: '0 minutes, change' });
  });

  it('each phase\'s name sits under its own weeks of the line', () => {
    const w = {
      weeks: [{ phase: 'Reading' }, { phase: 'Reading' }, { phase: 'Reading' }, { phase: 'Problems' }, { phase: '' }],
      phases: [{ name: 'Reading', weeks: 3, now: true }, { name: 'Problems', weeks: 1, now: false }, { name: 'Review', weeks: 1, now: false }],
    };
    expect(T.stHomePhaseSpans(w, (name: string) => (name === 'Review' ? 4 : 1))).toEqual([
      { from: 1, span: 3, now: true, phases: [{ name: 'Reading', now: true }] },
      // A phase that is no week's own is named beside the phase of the week it starts in.
      { from: 4, span: 1, now: false, phases: [{ name: 'Problems', now: false }, { name: 'Review', now: false }] },
    ]);
    // In a week that is nobody's, it has the place under that week to itself.
    expect(T.stHomePhaseSpans(w, () => 5)[2]).toEqual({ from: 5, span: 1, now: false, phases: [{ name: 'Review', now: false }] });
  });
});

describe('a task the import took from its tick or its move alone', () => {
  const { T } = record();
  const stub = { title: 'Read Mack (1994)', kind: 'read', from: 0, to: 0, count: 0, minutes: 0 };
  const full = { title: 'Read Mack (1994), pages 3 to 4', kind: 'read', from: 3, to: 4, count: 0, minutes: 120, paperId: 7, phase: 'Reading' };
  const row = (more: Record<string, unknown> = {}) => ({ id: 5, title: 'Read Mack (1994)', kind: 'read', target_from: 0, target_to: 0, target_count: 0, minutes_planned: 0, paper_id: 0, phase_id: 0, ...more });

  it('is given what the plan says of it: its words, pages, minutes, paper and phase', () => {
    const op = T.stRecImportUpgradeOp(1, row(), stub, full);
    expect(op.sql).toMatch(/^UPDATE st_tasks SET title = \?, target_from = \?, target_to = \?, minutes_planned = \?, paper_id = \?, phase_id = COALESCE/);
    expect(op.sql.split(' WHERE id')[0]).not.toMatch(/\b(date|ord|placed_by|pinned|done_at|done_on|carried_from|minutes_done) = /);
    expect(op.params.slice(0, 5)).toEqual(['Read Mack (1994), pages 3 to 4', 3, 4, 120, 7]);
  });

  it('keeps what he changed since: his words and his minutes stand', () => {
    const op = T.stRecImportUpgradeOp(1, row({ title: 'Read Mack, the hard part', minutes_planned: 45, paper_id: 7, phase_id: 2 }), stub, full);
    expect(op.sql).toMatch(/^UPDATE st_tasks SET target_from = \?, target_to = \?, updated_at/);
  });

  it('a row that already says what the plan says is left alone', () => {
    expect(T.stRecImportUpgradeOp(1, row({ title: full.title, target_from: 3, target_to: 4, minutes_planned: 120, paper_id: 7, phase_id: 2 }), stub, full)).toBe(null);
  });
});
