// Habits: what a week and a full day are, and the XP kept in its own database.
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import * as m from '../../ext/habits/model.js';
// @ts-expect-error plain JS module
import { createStore } from '../../ext/habits/store.js';
// @ts-expect-error plain JS module
import { createOpener, makeJournal } from '../../ext/habits/opens.js';

const THU = m.dayOf('2026-12-31'), MON = THU - 3;
const habit = (perWeek: number, days: number[] = [], more = {}) => ({ perWeek, days: new Set(days), addedOn: 0, removedOn: null, ...more });

describe('Habits: days and weeks', () => {
  it('a week starts on the day set, and a month\'s last day stays in the month', () => {
    expect(m.isoOf(m.weekOf(THU, 1))).toBe('2026-12-28');
    expect(m.isoOf(m.weekOf(THU, 0))).toBe('2026-12-27');
    expect(m.isoOf(m.moveBy('month', m.dayOf('2027-03-31'), -1))).toBe('2027-02-28');
    expect(m.isoOf(m.moveBy('year', m.dayOf('2028-02-29'), 1))).toBe('2029-02-28');
    expect(m.isDay('2026-02-30')).toBe(false);
  });
  it('a habit that has met its week does not count against the day, and one not kept then does not either', () => {
    const daily = habit(7, [THU]), thrice = habit(3, [MON, MON + 1, MON + 2]);
    expect(m.isFull([daily, thrice], THU, 1)).toBe(true);
    expect(m.isFull([daily, habit(3, [MON])], THU, 1)).toBe(false);
    expect(m.isFull([daily, habit(7, [], { addedOn: THU + 1 }), habit(7, [], { removedOn: THU })], THU, 1)).toBe(true);
    expect(m.isFull([thrice], THU, 1)).toBe(false); // nothing was needed and nothing done: a rest, not a full day
    expect(m.doneShare([thrice], THU, 1)).toBe(1);
  });
  it('a later tick never makes an earlier day full', () => {
    const daily = habit(7, [MON]), thrice = habit(3, [MON + 1, MON + 2, THU]);
    expect(m.isFull([daily, thrice], MON, 1)).toBe(false);
  });
  it('says money at the rate, or XP when it is worth none', () => {
    expect([m.worth(1240, 1), m.worth(1240, 0), m.worth(-10, 1), m.worth(125000, 2.5)]).toEqual(['$12.40', '1,240 XP', '-$0.10', '$3,125.00']);
  });
  it('counts a page\'s own words, not its headings, and finds the weekday\'s template', () => {
    expect(m.wordsWritten('# Thursday\n\n## What happened today?\n\n')).toBe(0);
    expect(m.wordsWritten('# Thursday\n\n## What happened?\n\nPainted the harbour.')).toBe(3);
    const t = [{ title: 'Blank', isDefault: true }, { title: 'thursday page' }];
    expect(m.templateFor(t, THU).title).toBe('thursday page');
    expect(m.templateFor(t, MON).title).toBe('Blank');
    expect(m.templateFor([{ title: 'x' }], MON)).toBe(null);
  });
});

describe('Habits: the store', () => {
  let store: any, set: any, today: number, fresh: () => any;
  const water = { name: 'Water', icon: 'droplet', color: 'teal', perWeek: 7, xp: 10, opens: null };
  const paint = { name: 'Paint', icon: 'palette', color: 'red', perWeek: 1, xp: 20, opens: { kind: 'web', what: 'https://example.com' } };
  const id = (name: string) => store.habits.find((h: any) => h.name === name).id;

  beforeEach(async () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;' + readFileSync(path.resolve(__dirname, '../../ext/habits/db/migrations/habits_001_initial.sql'), 'utf8'));
    const safe = (work: () => any) => { try { return { error: null, ...work() }; } catch (e) { return { error: { code: 'X', message: String(e) } }; } };
    const bridge = {
      all: async (q: string, p: any[] = []) => safe(() => ({ rows: db.prepare(q).all(...p) })),
      run: async (q: string, p: any[] = []) => safe(() => { db.prepare(q).run(...p); return {}; }),
      runTransaction: async (ops: any[]) => safe(() => { db.exec('BEGIN'); try { for (const o of ops) db.prepare(o.sql).run(...o.params); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return {}; }),
    };
    today = THU; set = { rate: 1, fullDayXp: 50, start: 1 };
    fresh = () => createStore(bridge, { settings: () => set, today: () => today });
    store = fresh();
    await store.load();
    await store.add(water); await store.add(paint);
  });

  it('pays a tick its XP and a full day its bonus once, and takes both back', async () => {
    expect(await store.setTick(id('Water'), THU, true)).toEqual({ bonus: 0 });
    expect(await store.setTick(id('Paint'), THU, true)).toEqual({ bonus: 50 });
    expect(await store.setTick(id('Paint'), THU, true)).toEqual({ bonus: 0 });
    expect(store.balance).toBe(80);
    await store.setTick(id('Water'), THU, false);
    expect(store.balance).toBe(20);
  });
  it('two presses at once never pay twice', async () => {
    await Promise.all([store.setTick(id('Water'), THU, true), store.setTick(id('Water'), THU, true), store.setTick(id('Paint'), THU, true)]);
    expect(store.balance).toBe(80);
  });
  it('never ticks a day that has not come', async () => {
    await store.setTick(id('Water'), THU + 1, true);
    expect(store.balance).toBe(0);
  });
  it('what was cashed out is gone from the balance, and XP earned keeps its price when the habit changes', async () => {
    await store.setTick(id('Paint'), THU, true);
    await store.cashOut(20, 20);
    expect(store.balance).toBe(0);
    await store.update(id('Paint'), { ...paint, xp: 100 });
    expect(store.balance).toBe(0);
    await store.setTick(id('Paint'), THU, false);
    expect(store.balance).toBe(-20);
  });
  it('a deleted habit leaves the lists and its XP stays; a restart reads the same', async () => {
    await store.setTick(id('Paint'), THU, true);
    await store.remove(id('Paint'));
    expect(store.habits.map((h: any) => h.name)).toEqual(['Water']);
    expect(store.balance).toBe(20);
    const again = fresh(); await again.load();
    expect([again.balance, again.habits.map((h: any) => h.name)]).toEqual([20, ['Water']]);
  });
  it('a past tick that fills the week frees the days after it', async () => {
    today = THU; // Water was added today; make both kept since Monday
    await store.setTick(id('Water'), THU, true);
    expect(store.balance).toBe(10); // Paint is still needed today
    expect(await store.setTick(id('Paint'), MON, true)).toEqual({ bonus: 50 }); // today is now full; Monday was before any habit
    expect(store.balance).toBe(80);
    await store.setTick(id('Paint'), MON, false);
    expect(store.balance).toBe(10);
  });
  it('a tick never takes a paid full day back, whatever was added or changed since', async () => {
    await store.setTick(id('Water'), THU, true); await store.setTick(id('Paint'), THU, true);
    await store.add({ ...water, name: 'Walk' }); await store.add({ ...water, name: 'Read' });
    expect(await store.setTick(id('Walk'), THU, true)).toEqual({ bonus: 0 });
    expect(store.balance).toBe(90);
    await store.update(id('Paint'), { ...paint, perWeek: 7 });
    expect(await store.setTick(id('Read'), MON, true)).toEqual({ bonus: 0 });
    expect(store.balance).toBe(100);
  });
  it('days before the habits began pay their ticks and no full day', async () => {
    for (const d of [MON, MON + 1, MON + 2]) await store.setTick(id('Water'), d, true);
    expect(store.balance).toBe(30);
  });
  it('deleting the last habit left to do makes the day full', async () => {
    await store.setTick(id('Water'), THU, true);
    await store.remove(id('Paint'));
    expect(store.balance).toBe(60);
  });
  it('keeps the order he puts them in, and what a habit opens', async () => {
    await store.move(1, 0);
    const again = fresh(); await again.load();
    expect(again.habits.map((h: any) => h.name)).toEqual(['Paint', 'Water']);
    expect(again.habits[0].opens).toEqual({ kind: 'web', what: 'https://example.com' });
  });
  it('a page an entry kept is found until it has ticked the habit', async () => {
    await store.keepEntry(id('Water'), THU, 'page-1', 4);
    await store.keepEntry(id('Paint'), THU, 'page-1', 4); // two habits may keep one journal
    expect((await store.entriesOfPage('page-1')).map((e: any) => e.habitId)).toEqual([id('Water'), id('Paint')]);
    await store.entryWritten(id('Water'), THU);
    expect(await store.entriesOfPage('page-1')).toEqual([{ habitId: id('Paint'), day: THU, words: 4 }]);
  });
});

describe('Habits: the journal', () => {
  const setUp = (opens: any) => {
    const ticks: number[] = [], entries = [{ habitId: 1, day: THU, words: 0 }, { habitId: 2, day: THU, words: 0 }];
    const habits = [1, 2].map((id) => ({ id, name: `H${id}`, days: new Map(), opens }));
    const store = {
      habits, entriesOfPage: async () => entries, entryWritten: async () => {},
      setTick: async (id: number) => { ticks.push(id); return { bonus: 0 }; },
    };
    const api = {
      commands: { executeCommand: async () => ({ markdown: '# Thursday\n\nWritten today.' }) },
      canvas: { databases: { getRow: async (db: string) => (db === 'journals' ? { pageId: 'p' } : null) } },
    };
    return { opener: createOpener(api, store), ticks };
  };
  it('something written ticks every habit that keeps the page', async () => {
    const { opener, ticks } = setUp({ kind: 'database', what: 'journals' });
    await opener.tickIfWritten('p');
    expect(ticks).toEqual([1, 2]);
  });
  it('and none that opens something else now', async () => {
    for (const opens of [null, { kind: 'web', what: 'https://example.com' }, { kind: 'database', what: 'another' }]) {
      const { opener, ticks } = setUp(opens);
      await opener.tickIfWritten('p');
      expect(ticks).toEqual([]);
    }
  });
  it('making it again after a failure goes on with the same database', async () => {
    const made: any = {}, templates: string[] = []; let created = 0, fail = true;
    const api = { canvas: { databases: {
      create: async () => ({ id: `db${++created}` }), listTemplates: async () => templates.map((title) => ({ title })),
      addTemplate: async (_: string, t: any) => { if (fail && templates.length === 3) throw new Error('no'); templates.push(t.title); },
    } } };
    await expect(makeJournal(api, made)).rejects.toThrow('no');
    fail = false;
    expect(await makeJournal(api, made)).toBe('db1');
    expect([created, templates.length, new Set(templates).size]).toEqual([1, 7, 7]);
  });
});
