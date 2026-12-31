// store.js — the habits, their ticks and the XP, in Habits' own database.
//
// Everything is read once into memory (a year of six habits is two thousand
// small rows) and written through. A tick and what it does to the full days
// of its week are one transaction, and writes run one after another, so two
// quick presses never read each other half done.

import { dayOf, isFull, isoOf, weekOf } from './model.js';

/** `settings()`: { rate, fullDayXp, start } as set now. `today()`: the person's day. */
export function createStore(database, { settings, today }) {
  let all = [], fullDays = new Map(), cashedOut = 0, ready = false;
  const listeners = new Set();
  const changed = () => { for (const l of [...listeners]) l(); };

  const checked = (r) => { if (r?.error) throw new Error(r.error.message); return r; };
  const rows = async (sql, params) => checked(await database.all(sql, params)).rows ?? [];
  const run = async (sql, params) => checked(await database.run(sql, params));

  let queue = Promise.resolve();
  const inTurn = (work) => { const done = queue.then(work); queue = done.catch(() => {}); return done; };

  async function load() {
    const [habits, ticks, full, [out]] = await Promise.all([
      rows('SELECT * FROM habits ORDER BY sort_order, id'), rows('SELECT habit_id, day, xp FROM habit_ticks'),
      rows('SELECT day, xp FROM habit_full_days'), rows('SELECT COALESCE(SUM(xp), 0) AS xp FROM habit_cash_outs'),
    ]);
    const paid = new Map(habits.map((h) => [h.id, new Map()]));
    for (const t of ticks) paid.get(t.habit_id)?.set(dayOf(t.day), t.xp);
    all = habits.map((h) => ({
      id: h.id, name: h.name, icon: h.icon, color: h.color, perWeek: h.per_week, xp: h.xp,
      opens: h.opens_kind ? { kind: h.opens_kind, what: h.opens_what } : null,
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

  /** Tick (or untick) a habit on a day. Returns the XP the day's bonus moved by. */
  const setTick = (id, n, on) => inTurn(async () => {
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
    checked(await database.runTransaction(ops));
    const bonus = sum(full) - sum(fullDays);
    habit.days = days;
    fullDays = full;
    changed();
    return { bonus };
  });

  return {
    load,
    get ready() { return ready; },
    /** The habits kept now, in their order. */
    get habits() { return kept(); },
    /** Every habit there has been: what a past day needed is read from these. */
    get everyHabit() { return all; },
    /** XP earned and not cashed out. Below zero when a tick already cashed out was taken back. */
    get balance() { return all.reduce((total, h) => total + sum(h.days), 0) + sum(fullDays) - cashedOut; },
    onChange(listener) { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
    setTick,
    add: (habit) => inTurn(async () => {
      await run(`INSERT INTO habits (name, icon, color, per_week, xp, opens_kind, opens_what, sort_order, added_on)
        SELECT ?, ?, ?, ?, ?, ?, ?, COALESCE(MAX(sort_order), 0) + 1, ? FROM habits`, [...fields(habit), isoOf(today())]);
      await load();
    }),
    update: (id, habit) => inTurn(async () => {
      find(id);
      await run('UPDATE habits SET name = ?, icon = ?, color = ?, per_week = ?, xp = ?, opens_kind = ?, opens_what = ? WHERE id = ?', [...fields(habit), id]);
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
