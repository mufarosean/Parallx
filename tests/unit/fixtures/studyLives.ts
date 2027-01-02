// studyLives.ts — a made-up person's whole season on Study's real record,
// with phases of their own: as many as they like, over any work, side by side
// or with gaps. Days worked, half worked and missed, weeks away, Replan,
// moves, breaks, another exam date, other hours from a day on, catch-up days,
// phases added, changed and taken off, new material in the middle, quizzes
// left open, a new plan, and Undo of it all, picked by a seed. After every act
// the rules below are held; what breaks one comes back as { rule, what, day,
// trail }. A failing seed replays the same season.
import { studyHarness } from './studyDoor';

type Any = any;

const DOORS = ['__testables', 'stRecReplanPreview', 'stRecReplanApply', 'stRecReplanUndo', 'stRecMoveRework', 'stRecMovePreview', 'stRecTaskMove', 'stRecTaskTick', 'stRecTaskUntick', 'stRecTaskRemove',
  'stRecTaskAdd', 'stRecBreakAdd', 'stRecBreakRemove', 'stRecPlanSet', 'stRecSettingsKeep', 'stRecSettingsLay', 'stRecPhasesSet', 'stRecPlanEdit', 'stRecCatchUp', 'stNewPlanMaterial', 'stRecDaySet', 'stRecDayOffToggle', 'stRecPhaseRemove', 'stRecPlanCarry', 'stNewPlanMake', 'stRecPlan', 'stRecTask',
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
    if (r() > 0.1) await X.stAddProblems(Array.from({ length: int(2, 30) }, (_, k) => ({ title: `P${i}.${k}`, workbook: '{}', paperId: i, source: k % 4 ? 'rf' : 'cas' })));
    if (r() > 0.1) for (let k = int(2, 25); k > 0; k--) h.sql.exec(`INSERT INTO st_questions (bank_id, paper_id, format, stem, answer, created_at) VALUES (5, ${i}, 'short', 'Q${i}.${k}', 'a', 1)`);
  }
  for (let i = int(0, 3); i > 0; i--) await X.stAddProblems(Array.from({ length: 4 }, (_, k) => ({ title: `E${i}Q${k}`, workbook: '{}', paperId: 0, source: 'exam', group: `pe${i}`, groupLabel: `Practice Exam ${i}` })));
  const week = () => { const o: Any = {}; for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) if (r() < 0.75) o[d] = pick([0.5, 1, 1, 2, 2, 3, 5]); return Object.keys(o).length ? o : { Sat: 3 }; };
  let exam = days(day, int(14, longest));
  // ── Their phases ──
  const WORK = ['read', 'read', 'notes', 'source', 'questions', 'questions|result:poor', 'problems', 'problems', 'problems|source:rf', 'problems|source:cas', 'problems|result:rest', 'problems|result:poor', 'problems|starred', 'cards', 'quizzes', 'exams', 'exams', 'due'];
  const rule = () => ({ do: Array.from({ length: int(1, 4) }, () => { const [what, from = ''] = pick(WORK).split('|'); return { what, from, ...(r() < 0.3 ? { minutes: pick([2, 5, 12, 25]) } : {}) }; }), how: pick(['paper', 'paper', 'mixed']), ...(r() < 0.15 ? { papers: [int(1, 3)] } : {}), ...(r() < 0.12 ? { perDay: int(1, 6) } : {}) });
  const span = (a: string, b: string) => { const n = Math.max(0, between(a, b) - 1); const x = int(0, n); return { start: days(a, x), end: days(a, int(x, n)) }; };
  /** Phases one after another, now and then with a gap, or one inside another. */
  const phasesOf = (a: string, b: string) => { const out: Any[] = []; let at = a; for (let n = int(1, 6); n > 0 && at < b; n--) { const end = [days(at, int(0, Math.max(1, Math.ceil(between(at, b) / n) + 3))), days(b, -1)].sort()[0]; out.push({ id: 0, name: `Phase ${out.length + 1}`, start: at, end, rule: rule() }); at = days(end, r() < 0.2 ? int(2, 5) : 1); } if (r() < 0.25) out.push({ id: 0, name: 'Within', ...span(a, b), rule: rule() }); return out; };
  const form = (o: Any = {}) => ({ subjectId: 1, name: 'Spring', start: day, exam, studyDays: week(), timeOff: [], phases: phasesOf(day, exam), hoursFrom: r() < 0.4 ? [{ from: days(day, int(3, 20)), week: week() }] : [], catchUp: r() < 0.4 ? [days(day, int(1, 9)), days(day, int(10, 30))] : [], pace: r() < 0.3 ? { page: pick([2, 5, 8, 15]), problem: pick([6, 9, 20]) } : {}, ...o });
  let plan: number = await S.stNewPlanMake(form());

  // ── The rules ──
  const rows = (): Any[] => h.all('SELECT * FROM st_tasks WHERE plan_id = ? ORDER BY id', plan);
  const state = () => JSON.stringify([rows().map((t) => ({ ...t, updated_at: 0 })), h.all('SELECT * FROM st_plan_phases WHERE plan_id = ? ORDER BY id', plan), h.all('SELECT exam_date, study_days_json, hours_from_json FROM st_plans WHERE id = ?', plan)]);
  const open = () => rows().filter((t) => !t.done_at);
  const as = (t: Any) => ({ id: t.id, kind: t.kind, paperId: t.paper_id, from: t.target_from, to: t.target_to, count: t.target_count, tag: t.target_tag, title: t.title, doneAt: t.done_at, own: t.placed_by === 'study' && !t.pinned });
  /** Every phase, after the plan is laid: what it asks for is on its days, waiting, his or done, each thing once and nothing left out. */
  async function whole(act: string, p: Any) {
    const m = await S.stNewPlanMaterial(1, p.paperOrder); const quizzes = new Set(h.all('SELECT work_key FROM st_sessions').map((x) => x.work_key));
    for (const ph of p.phases.filter((x: Any) => x.rule)) {
      const mine = rows().filter((t) => t.phase_id === ph.id).map(as); const all = [...mine, ...ph.skips];
      const units = m.units.filter((u: Any) => !ph.rule.papers || ph.rule.papers.includes(u.id));
      ph.rule.do.forEach((d: Any, i: number) => {
        const of = all.filter((t: Any) => X.stPhaseHas(ph.rule, i, t)); const laid = mine.filter((t) => X.stPhaseHas(ph.rule, i, t) && !t.doneAt);
        if (['read', 'notes'].includes(d.what)) for (const u of units) {
          const own = of.filter((t: Any) => t.paperId === u.id); if (!u.pages || own.some((t: Any) => !t.from)) { if (!own.length) fail('a paper left out of a phase', [act, ph.name, d.what, u.name]); continue; }
          const pages = own.flatMap((t: Any) => Array.from({ length: t.to - t.from + 1 }, (_, k) => t.from + k)); const set = new Set(pages);
          if (set.size !== u.pages) fail('pages left out of a phase', [act, ph.name, d.what, u.name, set.size, u.pages]);
          const fresh = laid.filter((t) => t.paperId === u.id).flatMap((t) => Array.from({ length: t.to - t.from + 1 }, (_, k) => t.from + k)); if (new Set(fresh).size !== fresh.length) fail('a page twice in a phase', [act, ph.name, u.name]);
        }
        if (d.what === 'exams') for (const name of m.exams) { const n = of.filter((t: Any) => t.title === `Practice exam: ${name}`).length; if (n < 1) fail('an exam left out of a phase', [act, ph.name, name]); }
        if (['problems', 'questions'].includes(d.what) && !X.stPhaseRefills(d)) {
          const want = X.stPhaseRows(m.rows, d, ph.rule).filter(() => d.from !== 'result:rest').length; const has = of.reduce((a: number, t: Any) => a + X.stPhaseCountOf(t, d.what), 0);
          if (d.from !== 'result:rest' && has < want) fail('work left out of a phase', [act, ph.name, d.what, d.from, has, want, JSON.stringify(ph.rule), of.map((t: Any) => `${t.doneAt ? 'done ' : ''}${t.title} @${t.paperId} ${t.tag}`).slice(0, 12)]);
          const fresh = laid.filter((t) => t.own && !quizzes.has(`task:${t.id}`)).reduce((a, t) => a + X.stPhaseCountOf(t, d.what), 0); if (d.from !== 'result:rest' && fresh > want) fail('more work than there is', [act, ph.name, d.what, d.from, fresh, want]);
        }
      });
    }
  }
  async function check(act: string, laid: boolean, before: Any[], his: Set<number>) {
    const now = rows(); const p = await S.stRecPlan(plan); const byId = new Map(now.map((t) => [t.id, t]));
    const quizzes = new Set(h.all('SELECT work_key FROM st_sessions').map((x) => x.work_key)); const begun = (t: Any) => quizzes.has(`task:${t.id}`);
    // A new plan leaves the old one's rows in the old plan.
    if (act !== 'newplan') for (const t of before) {
      const n: Any = byId.get(t.id);
      if (t.done_at && !his.has(t.id) && (!n || n.date !== t.date || n.title !== t.title || n.minutes_done !== t.minutes_done || !n.done_at)) fail('finished work changed', [act, t.title]);
      if (!t.done_at && t.placed_by === 'user' && !his.has(t.id) && !begun(t) && (!n || n.date !== t.date)) fail('a task he placed was moved or lost', [act, t.title, t.date, n && n.date]);
    }
    for (const t of now) {
      if (!t.title || /undefined|NaN|null|(^|\D)0 (problems|questions)/.test(t.title)) fail('a broken title', [act, t.title]);
      if (!(t.minutes_planned >= 0) || (t.minutes_planned > 1440 && t.date)) fail('a broken time', [act, t.title, t.minutes_planned]);
    }
    if (laid && day < p.exam) {
      await whole(act, p); const phase = new Map(p.phases.map((x: Any) => [x.id, x]));
      const by = new Map<string, Any[]>(); for (const t of now) if (!t.done_at && t.date >= day) by.set(t.date, [...(by.get(t.date) || []), t]);
      for (const t of now) if (!t.done_at && t.date && t.placed_by === 'study' && !t.pinned) {
        if (t.date < day || t.date >= p.exam) fail('work left on a day gone by, or past the exam', [act, t.title, t.date, t.phase_id, p.phases.map((x: Any) => `${x.id}:${x.start}..${x.end}${x.rule ? '' : ' no rule'}`)]);
        const ph: Any = phase.get(t.phase_id); if (ph && !begun(t) && t.date < ph.start) fail('work before its phase', [act, t.title, t.date, ph.start]);
        if (ph && t.kind === 'quiz' && !begun(t) && by.get(t.date)!.some((x) => x.kind === 'exam' && x.phase_id === ph.id)) fail('a quiz on an exam\'s day', [act, t.date]);
      }
      for (const [d, list] of by) {
        const mine = list.filter((t) => t.placed_by === 'study' && !begun(t)); if (!mine.length) continue;
        const room = S.stDayEffective(p, d).hours * 60; const sum = (l: Any[]) => l.reduce((a, t) => a + t.minutes_planned, 0);
        if (!room) fail('work on a day off', [act, d, mine[0].title]);
        // Each row is said to the five minutes: a day of many short ones may say a little more than it has.
        else if (sum(mine) > room + 5 + mine.length * 3 && !mine.some((t) => t.kind === 'exam')) fail('a day over its hours', [act, d, sum(mine), room]);
      }
    }
    for (const load of ['stHomeLoad', 'stPlanLoad']) if (!(await S[load](day, plan))) fail(`${load} gives nothing`, act);
    if (!(await S.stProgressLoad(1, day))) fail('Progress gives nothing', act);
  }
  const did = new Map<string, number>();
  async function act(name: string, f: () => Any, { laid = false, his = [] as number[] } = {}) {
    done++; trail.push(`${day} ${name}`); const kind = name.split(' ')[0]; did.set(kind, (did.get(kind) || 0) + 1); const before = rows(); let v: Any = null;
    try { v = await f(); await check(name, laid && !(v && v.problem), before, new Set(his)); } catch (e: Any) { fail('an error', [name, String(e.stack || e).slice(0, 500)]); }
    return v;
  }
  /** Something done, and sometimes taken back: then all is as it was. */
  async function undoable(name: string, f: () => Any, opts: Any, undo: (v: Any) => Any) {
    const was = state(); const v = await act(name, f, opts);
    if (r() < 0.4 && v && !v.problem && (await act(`undo of ${name}`, () => undo(v), { his: opts.his })) && state() !== was) { const a = JSON.parse(was); const b = JSON.parse(state()); fail('Undo does not put it back', [name, a.map((x: Any[], i: number) => [x.filter((y) => !b[i].some((z: Any) => JSON.stringify(z) === JSON.stringify(y))).slice(0, 2), b[i].filter((y: Any) => !x.some((z) => JSON.stringify(z) === JSON.stringify(y))).slice(0, 2)])]); }
  }
  /** The plan as they would read it. */
  const reads = () => rows().filter((t) => !t.done_at).map((t) => `${t.date} ${t.title} ${t.minutes_planned}`).sort();
  const back = () => S.stRecReplanUndo(plan);
  const replan = () => undoable('Replan', async () => { await S.stRecReplanPreview(plan, day); return S.stRecReplanApply(plan, day); }, { laid: true }, back);
  /** Replan pressed again changes nothing; the exam moved and moved back is the plan it was. */
  const roundTrip = async () => {
    const other = days(exam, pick([-14, -7, 7, 14, 30])); if (other <= days(day, 2)) return;
    await act('Replan', () => S.stRecReplanApply(plan, day), { laid: true });
    const was = reads(); await act('Replan again', () => S.stRecReplanApply(plan, day), { laid: true });
    const same = (rule: string, more: Any[] = []) => { const now = reads(); if (now.join() !== was.join()) fail(rule, [...more, was.filter((x) => !now.includes(x)).slice(0, 4), now.filter((x) => !was.includes(x)).slice(0, 4)]); };
    same('Replan pressed again gives another plan'); const home = exam;
    for (const e of [other, home]) { await act(`exam on ${e}`, async () => { if (!(await S.stRecPlanSet(plan, { exam: e }))) exam = e; }); await act('Replan', () => S.stRecReplanApply(plan, day), { laid: true }); }
    same('the exam there and back gives another plan', [home, other]);
  };
  /** The phases changed as the form changes them. */
  const phases = async () => {
    const p = await S.stRecPlan(plan); const list = p.phases.filter((x: Any) => x.rule).map((x: Any) => ({ id: x.id, name: x.name, start: x.start, end: x.end, rule: x.rule })); const k = r(); const last = days(p.exam, -1); const inside = (x: Any) => ({ ...x, start: x.start > last ? last : x.start, end: x.end > last ? last : x.end });
    if (k < 0.3 || !list.length) list.push({ id: 0, name: `Added ${int(1, 99)}`, ...span(p.start, p.exam), rule: rule() });
    else if (k < 0.5) list.splice(int(0, list.length - 1), 1);
    else if (k < 0.75) { const x = pick(list); Object.assign(x, span(p.start, p.exam)); } else pick(list).rule = rule();
    return S.stRecPhasesSet(plan, list.map(inside), { today: day });
  };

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
      const list = open(); const t = list.length ? pick(list) : null; const to = days(day, int(0, Math.max(1, between(day, exam) - 1)));
      const acts: Record<string, () => Any> = {
        'round trip': roundTrip, replan, 'replan again': replan, phases: () => undoable('phases', phases, { laid: true }, back), 'phases again': () => undoable('phases', phases, { laid: true }, back),
        break: () => { const a = days(day, int(0, 20)); return act('break', () => S.stRecBreakAdd(plan, { name: 'Trip', start: a, end: days(a, pick([0, 2, 6, 13, 27])) }, { moves: true, today: day })); },
        'remove break': async () => { const b = h.one('SELECT id FROM st_plan_breaks WHERE plan_id = ? LIMIT 1', plan); if (b) await act('unbreak', () => S.stRecBreakRemove(b.id)); },
        // The testing centre opens a later day: the exam moves four days to two weeks on, and the plan follows; sometimes taken back.
        'put off': async () => { const was = exam; const e = days(exam, int(4, 14)); const kept = await S.stRecSettingsKeep(plan); await undoable(`put-off to ${e}`, async () => { if (await S.stRecPlanSet(plan, { exam: e })) return null; exam = e; return S.stRecSettingsLay(plan, kept, day); }, { laid: true }, async () => { const n2 = await back(); if (n2) exam = was; return n2; }); },
        exam: async () => { const e = days(day, pick([1, 3, 8, 20, 45, 90])); await act(`exam on ${e}`, async () => { if (!(await S.stRecPlanSet(plan, { exam: e }))) exam = e; }); if (r() < 0.8) await replan(); },
        hours: async () => { const kept = await S.stRecSettingsKeep(plan); await undoable('hours', async () => { await S.stRecPlanSet(plan, { studyDays: week() }); return S.stRecSettingsLay(plan, kept, day); }, { laid: true }, back); },
        'day off': () => act(`dayoff ${to}`, () => S.stRecDayOffToggle(plan, to)), 'day hours': () => act(`dayhours of ${to}`, () => S.stRecDaySet(plan, to, { hours: pick([0.25, 1, 4, 8]) })),
        'catch up': async () => { await act(`catchup ${to}`, () => S.stRecCatchUp(plan, to, r() < 0.7)); await replan(); },
        settings: () => undoable('settings', async () => { const p = await S.stRecPlan(plan); return S.stRecPlanEdit(plan, { ...p, studyDays: week(), timeOff: p.breaks, catchUp: [to], phases: p.phases.filter((x: Any) => x.rule) }, day); }, { laid: true }, back),
        // A workbook that came late: the phases that ask for problems have them at the next Replan.
        material: async () => { await act('material', () => X.stAddProblems(Array.from({ length: int(1, 12) }, (_, k2) => ({ title: `N${done}.${k2}`, workbook: '{}', paperId: int(1, 3), source: 'rf' })))); await replan(); },
        'add task': () => act('add task', () => S.stRecTaskAdd(plan, to, { title: 'Call the proctor', kind: 'other', minutes: pick([15, 60, 240]) })),
        untick: async () => { const d = rows().filter((x) => x.done_at); if (d.length) { const u = pick(d); await act(`untick ${u.title}`, () => S.stRecTaskUntick(u.id), { his: [u.id] }); } },
        'new plan': () => act('newplan', async () => { const was = plan; const e = days(day, int(10, 80)); const from = exam; exam = e; const next = await S.stNewPlanMake(form({ name: 'Again', studyDays: (await S.stRecPlan(was)).studyDays })); await S.stRecPlanCarry(was, next); plan = next; void from; }),
        ...(t ? {
          move: () => act(`move ${t.title} to ${to}`, () => S.stRecTaskMove(t.id, to), { his: [t.id] }),
          rework: () => undoable(`rework ${t.title} to ${to}`, async () => { const task = await S.stRecTask(t.id); await S.stRecMovePreview(task, to, day); const n = await S.stRecMoveRework(task, to, day); await whole('rework', await S.stRecPlan(plan)); return n; }, { his: [t.id] }, back),
          remove: async () => { await act(`remove ${t.title}`, () => S.stRecTaskRemove(t.id), { his: [t.id] }); if (r() < 0.5) await replan(); },
        } : {}),
      };
      await acts[pick(Object.keys(acts))]();
    }
    day = days(day, r() < 0.8 ? 1 : pick([2, 4, 8, 15, 30]));
  }
  h.sql.close();
  return { broken, done, did };
}
