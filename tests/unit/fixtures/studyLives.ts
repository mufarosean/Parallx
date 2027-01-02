// studyLives.ts — a made-up person's whole season on Study's real record:
// days worked, half worked and missed, weeks away, Replan, moves, breaks,
// another exam date, other hours, campaigns, quizzes left open, a new plan,
// and Undo of it all, picked by a seed. After every act the rules below are
// held; what breaks one comes back as { rule, what, day, trail }. A failing
// seed replays the same season.
import { studyHarness } from './studyDoor';

type Any = any;

const DOORS = ['__testables', 'stRecReplanPreview', 'stRecReplanApply', 'stRecReplanUndo', 'stRecMoveRework', 'stRecMovePreview', 'stRecTaskMove', 'stRecTaskTick', 'stRecTaskUntick', 'stRecTaskRemove',
  'stRecTaskAdd', 'stRecBreakAdd', 'stRecBreakRemove', 'stRecPlanSet', 'stRecSettingsKeep', 'stRecSettingsLay', 'stRecDaySet', 'stRecDayOffToggle', 'stRecCampaignSave', 'stRecPhaseRemove', 'stRecPlanCarry', 'stNewPlanMake', 'stRecPlan', 'stRecTask',
  'stHomeLoad', 'stPlanLoad', 'stProgressLoad', 'stTaskQuizOpen', 'stTaskQuizHas', 'stBankRows', 'stDayEffective', 'stPlanAddDays', 'stListSessionItems', 'stAnswerItem', 'stIsQuizTask', 'stQuizOfKey'];

/** The same numbers for the same seed. */
function dice(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** One season. `setClock(date)` puts the clock on a day. */
export async function studyLife(seed: number, setClock: (date: string) => void, { longest = 90, acts = 400 } = {}) {
  const r = dice(seed); const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1)); const pick = (l: Any[]) => l[Math.floor(r() * l.length)];
  const h = studyHarness(DOORS); const S: Any = h.S; const X: Any = S.__testables;
  const broken: { rule: string; what: Any; day: string; trail: string[] }[] = []; const trail: string[] = []; let done = 0;
  X.__setApi({ ...h.api, window: { showInformationMessage: async () => {}, showQuickPick: async () => undefined }, editors: { openEditor: async () => undefined, openEditors: [] } });
  let day = '2027-01-04'; setClock(day);
  const fail = (rule: string, what: Any = '') => { broken.push({ rule, what, day, trail: trail.slice(-4) }); };
  const days = (d: string, n: number): string => S.stPlanAddDays(d, n);
  const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

  // ── What there is to learn ──
  h.sql.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'E', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1)");
  for (let i = 1, n = int(2, 9); i <= n; i++) {
    h.sql.exec(`INSERT INTO st_papers (id, subject_id, name, ord, guide_pages, created_at) VALUES (${i}, 1, 'Paper${i}', ${i}, ${r() < 0.12 ? 0 : int(4, 60)}, 1)`);
    if (r() > 0.1) await X.stAddProblems(Array.from({ length: int(2, 30) }, (_, k) => ({ title: `P${i}.${k}`, workbook: '{}', paperId: i, source: 'rf' })));
    if (r() > 0.1) for (let k = int(2, 25); k > 0; k--) h.sql.exec(`INSERT INTO st_questions (bank_id, paper_id, format, stem, answer, created_at) VALUES (5, ${i}, 'short', 'Q${i}.${k}', 'a', 1)`);
  }
  for (let i = int(0, 3); i > 0; i--) await X.stAddProblems(Array.from({ length: 4 }, (_, k) => ({ title: `E${i}Q${k}`, workbook: '{}', paperId: 0, source: 'exam', group: `pe${i}`, groupLabel: `Practice Exam ${i}` })));
  const week = () => { const o: Any = {}; for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) if (r() < 0.75) o[d] = pick([0.5, 1, 1, 2, 2, 3, 5]); return Object.keys(o).length ? o : { Sat: 3 }; };
  let exam = days(day, int(14, longest));
  let plan: number = await S.stNewPlanMake({ subjectId: 1, name: 'Spring', start: day, exam, studyDays: week(), timeOff: [] });

  // ── The rules ──
  const rows = (): Any[] => h.all('SELECT * FROM st_tasks WHERE plan_id = ? ORDER BY id', plan);
  const state = () => JSON.stringify([rows().map((t) => ({ ...t, updated_at: 0 })), h.all('SELECT * FROM st_plan_phases ORDER BY id')]);
  const open = () => rows().filter((t) => !t.done_at);
  const LEARN = ['read', 'questions', 'problems'];
  /** What the plan holds of each paper, laid, ticked or waiting. */
  const learning = () => { const o: Record<string, number> = {}; for (const t of rows()) if (t.paper_id && LEARN.includes(t.kind)) { const k = `${t.paper_id}:${t.kind}`; o[k] = (o[k] || 0) + (t.kind === 'read' ? (t.target_to ? t.target_to - t.target_from + 1 : 1) : t.target_count); } return o; };
  /** The practice exams of the plan, by name. */
  const sits = () => rows().filter((t) => t.kind === 'exam').map((t) => t.title).sort().join('|');
  const sorted = (o: Any) => JSON.stringify(Object.entries(o).sort());
  let holds = learning(); let exams = sits();
  async function check(act: string, laid: boolean, before: Any[], his: Set<number>) {
    const now = rows(); const p = await S.stRecPlan(plan); const byId = new Map(now.map((t) => [t.id, t]));
    const quizzes = new Set(h.all('SELECT work_key FROM st_sessions').map((x) => x.work_key)); const begun = (t: Any) => quizzes.has(`task:${t.id}`);
    for (const t of before) {
      const n: Any = byId.get(t.id);
      if (t.done_at && !his.has(t.id) && (!n || n.date !== t.date || n.title !== t.title || n.minutes_done !== t.minutes_done || !n.done_at)) fail('finished work changed', [act, t.title]);
      if (!t.done_at && t.placed_by === 'user' && t.kind !== 'campaign' && !his.has(t.id) && !begun(t) && (!n || n.date !== t.date)) fail('a task he placed was moved or lost', [act, t.title, t.date, n && n.date]);
    }
    const pages = now.filter((t) => t.kind === 'read' && t.target_to).flatMap((t) => Array.from({ length: t.target_to - t.target_from + 1 }, (_, k) => `${t.paper_id}:${t.target_from + k}`));
    if (new Set(pages).size !== pages.length) fail('a page twice', act);
    if (sorted(holds) !== sorted(learning())) { fail('learning lost or added', [act, sorted(holds), sorted(learning())]); holds = learning(); }
    if (exams !== sits()) { fail('an exam lost or doubled', [act, exams, sits()]); exams = sits(); }
    for (const t of now) {
      if (!t.title || /undefined|NaN|(^|\D)0 (problems|questions)/.test(t.title)) fail('a broken title', [act, t.title]);
      if (!(t.minutes_planned >= 0) || (t.minutes_planned > 900 && !(t.kind === 'campaign' && !t.date))) fail('a broken time', [act, t.title, t.minutes_planned]);
    }
    const phases = p.phases.filter((x: Any) => !x.pick).sort((a: Any, b: Any) => (a.start < b.start ? -1 : 1));
    phases.forEach((x: Any, i: number) => { if (x.end < x.start) fail('a phase ends before it starts', [act, x.name]); if (i && x.start <= phases[i - 1].end) fail('phases overlap', [act, phases[i - 1].name, x.name]); });
    if (laid && day < p.exam) {
      for (const t of now) if (t.kind === 'campaign' && !t.done_at && t.date && t.date < day && !begun(t)) fail('a campaign left on a day gone by', [act, t.title, t.date]);
      const cooked = (l: Any[]) => l.filter((t) => t.kind === 'campaign' && !t.done_at).reduce((a, t) => a + t.target_count, 0);
      if (act.startsWith('Replan') && cooked(before) !== cooked(now)) fail('a campaign lost or gained work', [act, cooked(before), cooked(now)]);
      for (const t of now) if (!t.done_at && t.date && t.placed_by === 'study' && !t.pinned && (t.date < day || t.date >= p.exam)) fail('work left on a day gone by, or past the exam', [act, t.title, t.date]);
      const by = new Map<string, Any[]>(); for (const t of now) if (!t.done_at && t.date >= day) by.set(t.date, [...(by.get(t.date) || []), t]);
      for (const [d, list] of by) {
        const mine = list.filter((t) => t.placed_by === 'study' && !begun(t)); if (!mine.length || mine.some((t) => t.kind === 'exam')) continue;
        const room = S.stDayEffective(p, d).hours * 60; const sum = (l: Any[]) => l.reduce((a, t) => a + t.minutes_planned, 0);
        if (!room) fail('work on a day off', [act, d, mine[0].title]);
        else if (sum(list) > room + 10 && sum(list) - sum(mine) < room) fail('a day over its hours', [act, d, sum(list), room]);
        const takes = mine.reduce((a, t) => a + (t.kind === 'read' ? (t.target_to ? (t.target_to - t.target_from + 1) * 8 : 60) : t.kind === 'questions' ? t.target_count * 3 : t.kind === 'problems' ? t.target_count * 15 : t.minutes_planned), 0);
        if (room >= 60 && takes > room * 2) fail('a day asked for twice its hours', [act, d, takes, room]);
      }
    }
    for (const load of ['stHomeLoad', 'stPlanLoad']) if (!(await S[load](day, plan))) fail(`${load} gives nothing`, act);
    if (!(await S.stProgressLoad(1, day))) fail('Progress gives nothing', act);
  }
  async function act(name: string, f: () => Any, { laid = false, his = [] as number[], learns = false } = {}) {
    done++; trail.push(`${day} ${name}`); const before = rows(); let v: Any = null;
    try { v = await f(); if (learns) { holds = learning(); exams = sits(); } await check(name, laid, before, new Set(his)); } catch (e: Any) { fail('an error', [name, String(e.stack || e).slice(0, 400)]); }
    return v;
  }
  /** Something done, and sometimes taken back: then all is as it was. */
  async function undoable(name: string, f: () => Any, opts: Any, undo: (v: Any) => Any) {
    const was = state(); const v = await act(name, f, opts);
    if (r() < 0.4 && (await act(`undo of ${name}`, () => undo(v), { his: opts.his })) && state() !== was) fail('Undo does not put it back', name);
  }
  /** The plan as he would read it: each day's work. */
  const reads = () => rows().filter((t) => !t.done_at).map((t) => `${t.date} ${t.title} ${t.minutes_planned}`).sort();
  /** What a person holds a plan to: the practice exams on days, and the minutes that have none. */
  const sums = () => { const open = rows().filter((t) => !t.done_at); return { exams: open.filter((t) => t.kind === 'exam' && t.date).length, waits: open.filter((t) => !t.date).reduce((a, t) => a + t.minutes_planned, 0) }; };
  /** Replan pressed again changes nothing; the exam moved and moved back is the plan it was, strands no work and costs no practice exam. */
  const roundTrip = async () => {
    const other = days(exam, pick([-14, -7, 7, 14, 30])); if (other <= days(day, 2)) return;
    await act('Replan', () => S.stRecReplanApply(plan, day), { laid: true });
    const was = reads(); await act('Replan again', () => S.stRecReplanApply(plan, day), { laid: true });
    if (reads().join() !== was.join()) { const now = reads(); fail('Replan pressed again gives another plan', [was.filter((x) => !now.includes(x)).slice(0, 4), now.filter((x) => !was.includes(x)).slice(0, 4)]); }
    const back = exam; const before = sums();
    for (const e of [other, back]) { await act(`exam on ${e}`, async () => { if (!(await S.stRecPlanSet(plan, { exam: e }))) exam = e; }); await act('Replan', () => S.stRecReplanApply(plan, day), { laid: true }); }
    if (reads().join() !== was.join()) { const now = reads(); fail('the exam there and back gives another plan', [back, other, was.filter((x) => !now.includes(x)).slice(0, 5), now.filter((x) => !was.includes(x)).slice(0, 5)]); }
    const after = sums();
    if (after.exams < before.exams || after.waits > before.waits * 1.1 + 120) fail('the exam there and back costs work', [back, other, before, after]);
  };
  const replan = () => undoable('Replan', async () => { await S.stRecReplanPreview(plan, day); return S.stRecReplanApply(plan, day); }, { laid: true }, () => S.stRecReplanUndo(plan));

  // ── The season ──
  await check('New Plan', true, [], new Set());
  while (day < days(exam, 2) && done < acts && broken.length < 5) {
    setClock(day);
    const how = r(); // nothing, some of it, all of it
    if (how > 0.45) for (const t of open().filter((x) => x.date === day)) {
      if (how < 0.75 && r() < 0.5) continue;
      if (S.stIsQuizTask(t.kind) && r() < 0.35) {
        await act(`quiz ${t.title}`, async () => {
          const p = await S.stRecPlan(plan); const task = await S.stRecTask(t.id);
          if (!(await S.stTaskQuizOpen(task, p))) { if (S.stTaskQuizHas(task, await S.stBankRows(1), p)) fail('a quiz that should open does not', t.title); return; }
          const items = await S.stListSessionItems((await S.stQuizOfKey(`task:${t.id}`)).id); if (!items.length) fail('an empty quiz', t.title);
          for (const x of items.slice(0, int(1, items.length))) await S.stAnswerItem(x.id, { status: pick(['right', 'wrong']), typed: 'x' }, Date.now()).catch(() => {});
        });
        if (r() < 0.5) continue; // left open
      }
      await act(`tick ${t.title}`, () => S.stRecTaskTick(t.id, { today: day, minutes: int(1, 200) }), { his: [t.id] });
    }
    for (let n = r() < 0.5 ? 0 : int(1, 3); n > 0 && day < exam; n--) {
      const list = open(); const t = list.length ? pick(list) : null; const k = r(); const to = days(day, int(0, Math.max(1, between(day, exam) - 1)));
      if (k < 0.08) await roundTrip();
      else if (k < 0.28 || !t) await replan();
      else if (k < 0.42) await act(`move ${t.title} to ${to}`, () => S.stRecTaskMove(t.id, to), { his: [t.id] });
      else if (k < 0.54) await undoable(`rework ${t.title} to ${to}`, async () => { const task = await S.stRecTask(t.id); await S.stRecMovePreview(task, to, day); return S.stRecMoveRework(task, to, day); }, { his: [t.id] }, () => S.stRecReplanUndo(plan));
      else if (k < 0.62) { const a = days(day, int(0, 20)); await act('break', () => S.stRecBreakAdd(plan, { name: 'Trip', start: a, end: days(a, pick([0, 2, 6, 13, 27])) }, { moves: true, today: day })); }
      else if (k < 0.65) { const b = h.one('SELECT id FROM st_plan_breaks WHERE plan_id = ? LIMIT 1', plan); if (b) await act('remove break', () => S.stRecBreakRemove(b.id)); }
      else if (k < 0.64) {
        // The testing centre opens a later day: the exam moves four days to two weeks on, and the plan follows; sometimes taken back.
        const was = exam; const to = days(exam, int(4, 14)); const kept = await S.stRecSettingsKeep(plan);
        await undoable(`exam put off to ${to}`, async () => { if (await S.stRecPlanSet(plan, { exam: to })) return null; exam = to; return S.stRecSettingsLay(plan, kept, day); }, { laid: true }, async (v: Any) => { if (!v) return false; const n = await S.stRecReplanUndo(plan); if (n) exam = was; return n; });
      } else if (k < 0.71) { const e = days(day, pick([1, 3, 8, 20, 45, 90])); await act(`exam on ${e}`, async () => { if (!(await S.stRecPlanSet(plan, { exam: e }))) exam = e; }); if (r() < 0.8) await replan(); }
      else if (k < 0.77) { await act('other hours', () => S.stRecPlanSet(plan, { studyDays: week() })); if (r() < 0.7) await replan(); }
      else if (k < 0.82) await act(`day off ${to}`, () => S.stRecDayOffToggle(plan, to));
      else if (k < 0.85) await act(`hours of ${to}`, () => S.stRecDaySet(plan, to, { hours: pick([0.25, 1, 4, 8]) }));
      else if (k < 0.89) { const a = days(day, int(0, 15)); const v = await act('campaign', () => S.stRecCampaignSave(plan, { name: 'Cook', start: a, end: days(a, int(0, 30)), pick: { kind: pick(['problem', 'question', '']), from: pick(['', 'result:poor', 'result:due']), paperId: 0 }, perDay: int(1, 15) }, day)); if (v && v.undo && r() < 0.3) await act('undo of campaign', () => v.undo()); }
      else if (k < 0.91) { const c = h.one("SELECT id FROM st_plan_phases WHERE plan_id = ? AND work = 'Campaign' LIMIT 1", plan); if (c) await act('remove campaign', () => S.stRecPhaseRemove(c.id), { his: list.filter((x) => x.kind === 'campaign').map((x) => x.id) }); }
      else if (k < 0.94) await act('add task', () => S.stRecTaskAdd(plan, to, { title: 'Call the proctor', kind: 'other', minutes: pick([15, 60, 240]) }));
      else if (k < 0.96) await act(`remove ${t.title}`, () => S.stRecTaskRemove(t.id), { his: [t.id], learns: true });
      else if (k < 0.98) { const d = rows().filter((x) => x.done_at); if (d.length) { const u = pick(d); await act(`untick ${u.title}`, () => S.stRecTaskUntick(u.id), { his: [u.id] }); } }
      else await act('New Plan over it', async () => { const was = plan; const e = days(day, int(10, 80)); const next = await S.stNewPlanMake({ subjectId: 1, name: 'Again', start: day, exam: e, studyDays: (await S.stRecPlan(was)).studyDays, timeOff: [] }); await S.stRecPlanCarry(was, next); plan = next; exam = e; if (new Set(sits().split('|')).size !== sits().split('|').length) fail('an exam twice', sits()); }, { his: rows().map((x) => x.id), learns: true });
    }
    day = days(day, r() < 0.8 ? 1 : pick([2, 4, 8, 15, 30]));
  }
  h.sql.close();
  return { broken, done };
}
