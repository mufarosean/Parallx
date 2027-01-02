// store.js — the habits, their ticks, the goals and the XP, in Habits' own
// database.
//
// Everything is read once into memory (a year of six habits is two thousand
// small rows) and written through. A tick and what it does to the full days
// of its week and to its goal are one transaction, and writes run one after another, so two
// quick presses never read each other half done.

import { dayOf, isFull, isoOf, weekOf } from './model.js';
import { canCarry, eachOf, logged, settle, stepSet, takenOut } from './goals.js';

/** `settings()`: { rate, fullDayXp, start } as set now. `today()`: the person's day. */
export function createStore(database, { settings, today }) {
  let all = [], goals = [], goalXp = 0, fullDays = new Map(), cashedOut = 0, ready = false;
  const listeners = new Set();
  const changed = () => { for (const l of [...listeners]) l(); };

  const checked = (r) => { if (r?.error) throw new Error(r.error.message); return r; };
  const rows = async (sql, params) => checked(await database.all(sql, params)).rows ?? [];
  const run = async (sql, params) => checked(await database.run(sql, params));

  let queue = Promise.resolve();
  const inTurn = (work) => { const done = queue.then(work); queue = done.catch(() => {}); return done; };

  async function readGoals() {
    const [list, entries, steps, paid] = await Promise.all([
      rows('SELECT * FROM goals ORDER BY by_day, id'), rows('SELECT * FROM goal_entries ORDER BY day, id'),
      rows('SELECT * FROM goal_steps ORDER BY sort_order, id'), rows('SELECT goal_id, tenth, xp FROM goal_paid'),
    ]);
    goalXp = paid.reduce((total, p) => total + p.xp, 0);
    goals = list.filter((g) => g.removed_on === null).map((g) => ({
      id: g.id, name: g.name, icon: g.icon, color: g.color, kind: g.kind, start: g.start, target: g.target, unit: g.unit, by: dayOf(g.by_day), xp: g.xp, addedOn: dayOf(g.added_on),
      entries: entries.filter((e) => e.goal_id === g.id).map((e) => ({ id: e.id, day: dayOf(e.day), value: e.value, habitId: e.habit_id })),
      steps: steps.filter((t) => t.goal_id === g.id).map((t) => ({ id: t.id, name: t.name, doneOn: t.done_on ? dayOf(t.done_on) : null })),
      paid: new Map(paid.filter((p) => p.goal_id === g.id).map((p) => [p.tenth, p.xp])),
    }));
  }

  async function load() {
    const [habits, ticks, full, [out]] = await Promise.all([
      rows('SELECT * FROM habits ORDER BY sort_order, id'), rows('SELECT habit_id, day, xp FROM habit_ticks'),
      rows('SELECT day, xp FROM habit_full_days'), rows('SELECT COALESCE(SUM(xp), 0) AS xp FROM habit_cash_outs'), readGoals(),
    ]);
    const paid = new Map(habits.map((h) => [h.id, new Map()]));
    for (const t of ticks) paid.get(t.habit_id)?.set(dayOf(t.day), t.xp);
    all = habits.map((h) => ({
      id: h.id, name: h.name, icon: h.icon, color: h.color, perWeek: h.per_week, xp: h.xp,
      opens: h.opens_kind ? { kind: h.opens_kind, what: h.opens_what } : null, goal: h.goal_id ? { id: h.goal_id, each: h.goal_each } : null,
      addedOn: dayOf(h.added_on), removedOn: h.removed_on ? dayOf(h.removed_on) : null, days: paid.get(h.id),
    }));
    fullDays = new Map(full.map((f) => [dayOf(f.day), f.xp]));
    cashedOut = out.xp;
    ready = true;
    changed();
  }

  const kept = () => all.filter((h) => h.removedOn === null);
  const sum = (map) => { let total = 0; for (const xp of map.values()) total += xp; return total; };
  const find = (id) => { const habit = kept().find((h) => h.id === id); if (!habit) throw new Error('That habit was deleted.'); return habit; };
  const fields = ({ name, icon, color, perWeek, xp, opens }) => [name, icon, color, perWeek, xp, opens?.kind ?? null, opens?.what ?? null];

  const payFullDay = (n, xp) => ({ type: 'run', sql: 'INSERT INTO habit_full_days (day, xp) VALUES (?, ?)', params: [isoOf(n), xp] });

  /** A habit changed or deleted can leave today with nothing more to do: it is then the full day the page shows. */
  async function settleToday() {
    const { fullDayXp, start } = settings(), n = today();
    if (fullDayXp > 0 && !fullDays.has(n) && isFull(all, n, start)) { checked(await database.runTransaction([payFullDay(n, fullDayXp)])); await load(); }
  }

  const findGoal = (id) => { const goal = goals.find((g) => g.id === id); if (!goal) throw new Error('That goal was deleted.'); return goal; };
  const NOTHING = { ops: [], xp: 0, reached: false };
  /** What a habit's tick does to the goal it keeps up to date. */
  function goalTick(habit, n, on, value) {
    // Taken back from wherever it went: the habit may keep another goal by now, or none.
    if (!on) return goals.map((g) => takenOut(g, (e) => e.habitId === habit.id && e.day === n)).reduce((a, b) => ({ ops: [...a.ops, ...b.ops], xp: a.xp + b.xp, reached: false }), NOTHING);
    const goal = goals.find((g) => g.id === habit.goal?.id);
    if (!goal || goal.kind === 'steps') return NOTHING;
    const number = habit.goal.each === 'one' ? 1 : value;
    return Number.isFinite(number) ? logged(goal, n, number, habit.id) : NOTHING;
  }
  /** Write a change to a goal; the page is told. Returns { xp, reached }. */
  async function changeGoal({ ops, xp, reached }) {
    if (ops.length) { checked(await database.runTransaction(ops)); await readGoals(); changed(); }
    return { xp, reached };
  }

  /** Tick (or untick) a habit on a day, with the number its goal asks for. Returns the XP the day's bonus and the goal moved by. */
  const setTick = (id, n, on, value) => inTurn(async () => {
    const habit = find(id);
    if (habit.days.has(n) === on || n > today()) return { bonus: 0 };
    const { fullDayXp, start } = settings();
    const ops = [on
      ? { type: 'run', sql: 'INSERT INTO habit_ticks (habit_id, day, xp) VALUES (?, ?, ?)', params: [id, isoOf(n), habit.xp] }
      : { type: 'run', sql: 'DELETE FROM habit_ticks WHERE habit_id = ? AND day = ?', params: [id, isoOf(n)] }];
    // What the days would be with the change: this day and the ones after it in its week can turn full, or stop being so.
    const days = new Map(habit.days);
    if (on) days.set(n, habit.xp); else days.delete(n);
    const next = all.map((h) => (h === habit ? { ...h, days } : h));
    const full = new Map(fullDays);
    for (let d = n; d <= Math.min(weekOf(n, start) + 6, today()); d++) {
      const is = isFull(next, d, start);
      if (on && is && !full.has(d) && fullDayXp > 0) { full.set(d, fullDayXp); ops.push(payFullDay(d, fullDayXp)); }
      // Only a tick taken back takes a paid day back, and only one it had made full: a habit added or changed since does not.
      if (!on && !is && full.has(d) && (d === n || isFull(all, d, start))) { full.delete(d); ops.push({ type: 'run', sql: 'DELETE FROM habit_full_days WHERE day = ?', params: [isoOf(d)] }); }
    }
    const goal = goalTick(habit, n, on, value);
    checked(await database.runTransaction([...ops, ...goal.ops]));
    if (goal.ops.length) await readGoals();
    const bonus = sum(full) - sum(fullDays);
    habit.days = days;
    fullDays = full;
    changed();
    return goal.ops.length ? { bonus, goal: { xp: goal.xp, reached: goal.reached } } : { bonus };
  });

  const goalFields = (g) => [g.name, g.icon, g.color, g.kind, g.start, g.target, g.unit, isoOf(g.by), g.xp];
  const addHabit = (habit, goal = false) => ({
    type: 'run',
    sql: `INSERT INTO habits (name, icon, color, per_week, xp, opens_kind, opens_what, sort_order, added_on, goal_id, goal_each)
      SELECT ?, ?, ?, ?, ?, ?, ?, COALESCE(MAX(sort_order), 0) + 1, ?, ${goal ? '(SELECT MAX(id) FROM goals)' : 'NULL'}, ? FROM habits`,
    params: [...fields(habit), isoOf(today()), goal ? habit.each : null],
  });
  const addStep = (goalId, step, k) => ({ type: 'run', sql: `INSERT INTO goal_steps (goal_id, name, sort_order) VALUES (${goalId === null ? '(SELECT MAX(id) FROM goals)' : '?'}, ?, ?)`, params: [...(goalId === null ? [] : [goalId]), step.name, k + 1] });
  const carry = (habitId, goalId, each) => ({ type: 'run', sql: 'UPDATE habits SET goal_id = ?, goal_each = ? WHERE id = ?', params: [goalId, each, habitId] });


  return {
    load,
    get ready() { return ready; },
    /** The habits kept now, in their order. */
    get habits() { return kept(); },
    /** Every habit there has been: what a past day needed is read from these. */
    get everyHabit() { return all; },
    /** XP earned and not cashed out. Below zero when a tick already cashed out was taken back. */
    get balance() { return all.reduce((total, h) => total + sum(h.days), 0) + sum(fullDays) + goalXp - cashedOut; },
    onChange(listener) { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
    setTick,
    add: (habit) => inTurn(async () => {
      checked(await database.runTransaction([addHabit(habit)]));
      await load();
    }),
    update: (id, habit) => inTurn(async () => {
      const { goal } = find(id), { kind } = goals.find((g) => g.id === goal?.id) ?? {};
      // Given a journal it ticks itself and can ask for nothing: it counts one, or lets the goal go.
      const keeps = kind && canCarry({ ...habit, goal }, kind, goal.id) ? goal.id : null;
      await run('UPDATE habits SET name = ?, icon = ?, color = ?, per_week = ?, xp = ?, opens_kind = ?, opens_what = ?, goal_id = ?, goal_each = ? WHERE id = ?', [...fields(habit), keeps, keeps && eachOf(habit, kind, goal.each), id]);
      await load();
      await settleToday();
    }),
    remove: (id) => inTurn(async () => {
      find(id);
      await run('UPDATE habits SET removed_on = ? WHERE id = ?', [isoOf(today()), id]);
      await load();
      await settleToday();
    }),
    /** Put the habit at place `from` at place `to`. */
    move: (from, to) => inTurn(async () => {
      const order = kept();
      if (!order[from] || !order[to]) return;
      order.splice(to, 0, ...order.splice(from, 1));
      checked(await database.runTransaction(order.map((h, k) => ({ type: 'run', sql: 'UPDATE habits SET sort_order = ? WHERE id = ?', params: [k + 1, h.id] }))));
      await load();
    }),
    /** The goals kept now, the soonest due first. */
    get goals() { return goals; },
    /** Add a goal with its habits: `habits` are new ones, or ones he has (`id`); `each` ('one' or 'ask') on the one that keeps it up to date. Returns its id. */
    addGoal: (goal, habits = []) => inTurn(async () => {
      const id = '(SELECT MAX(id) FROM goals)';
      checked(await database.runTransaction([
        { type: 'run', sql: 'INSERT INTO goals (name, icon, color, kind, start, target, unit, by_day, xp, added_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', params: [...goalFields(goal), isoOf(today())] },
        ...goal.steps.map((step, k) => addStep(null, step, k)),
        ...habits.filter((h) => !h.id).map((h) => addHabit(h, !!h.each)),
        ...habits.filter((h) => h.id && h.each).map((h) => ({ type: 'run', sql: `UPDATE habits SET goal_id = ${id}, goal_each = ? WHERE id = ?`, params: [h.each, h.id] })),
      ]));
      await load();
      return Math.max(...goals.map((g) => g.id));
    }),
    /** `carrier`: { id, each } of the habit that keeps it up to date, or null for by hand. */
    updateGoal: (id, goal, carrier) => inTurn(async () => {
      const before = findGoal(id), keptSteps = new Set(goal.steps.map((t) => t.id));
      const steps = goal.steps.map((t) => before.steps.find((was) => was.id === t.id) ?? { doneOn: null });
      checked(await database.runTransaction([
        { type: 'run', sql: 'UPDATE goals SET name = ?, icon = ?, color = ?, kind = ?, start = ?, target = ?, unit = ?, by_day = ?, xp = ? WHERE id = ?', params: [...goalFields(goal), id] },
        ...before.steps.filter((t) => !keptSteps.has(t.id)).map((t) => ({ type: 'run', sql: 'DELETE FROM goal_steps WHERE id = ?', params: [t.id] })),
        ...goal.steps.map((t, k) => (t.id ? { type: 'run', sql: 'UPDATE goal_steps SET name = ?, sort_order = ? WHERE id = ?', params: [t.name, k + 1, t.id] } : addStep(id, t, k))),
        ...all.filter((h) => h.goal?.id === id && h.id !== carrier?.id).map((h) => carry(h.id, null, null)),
        ...(carrier ? [carry(carrier.id, id, carrier.each)] : []),
        // An edit pays what it makes reached and takes nothing back.
        ...settle(before, { ...before, ...goal, id, entries: before.entries, paid: before.paid, steps }).ops,
      ]));
      await load();
    }),
    removeGoal: (id) => inTurn(async () => {
      findGoal(id);
      checked(await database.runTransaction([
        { type: 'run', sql: 'UPDATE goals SET removed_on = ? WHERE id = ?', params: [isoOf(today()), id] },
        { type: 'run', sql: 'UPDATE habits SET goal_id = NULL, goal_each = NULL WHERE goal_id = ?', params: [id] },
      ]));
      await load();
    }),
    log: (id, value) => inTurn(() => changeGoal(logged(findGoal(id), today(), value))),
    removeEntry: (id, entryId) => inTurn(() => changeGoal(takenOut(findGoal(id), (e) => e.id === entryId))),
    setStep: (id, stepId, on) => inTurn(() => changeGoal(stepSet(findGoal(id), stepId, on ? today() : null))),
    cashOut: (xp, cents) => inTurn(async () => {
      await run('INSERT INTO habit_cash_outs (at, xp, cents) VALUES (?, ?, ?)', [Date.now(), xp, cents]);
      cashedOut += xp;
      changed();
    }),
    /** The page a habit opened for a day, or null. */
    entry: async (id, n) => (await rows('SELECT page_id AS pageId, words, written FROM habit_entries WHERE habit_id = ? AND day = ?', [id, isoOf(n)]))[0] ?? null,
    /** The habits still waiting for something to be written in a page (two may keep one journal). */
    entriesOfPage: async (pageId) => (await rows('SELECT habit_id AS habitId, day, words FROM habit_entries WHERE page_id = ? AND written = 0', [pageId]))
      .map((e) => ({ habitId: e.habitId, words: e.words, day: dayOf(e.day) })),
    keepEntry: (id, n, pageId, words) => run('INSERT OR REPLACE INTO habit_entries (habit_id, day, page_id, words, written) VALUES (?, ?, ?, ?, 0)', [id, isoOf(n), pageId, words]),
    entryWritten: (id, n) => run('UPDATE habit_entries SET written = 1 WHERE habit_id = ? AND day = ?', [id, isoOf(n)]),
  };
}
