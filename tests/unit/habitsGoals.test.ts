// Habits' goals: how far one is, what it pays, a habit that keeps it up to
// date, and the reading of a goal said in a sentence.
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { dayOf, isoOf } from '../../ext/habits/model.js';
// @ts-expect-error plain JS module
import * as g from '../../ext/habits/goals.js';
// @ts-expect-error plain JS module
import { createStore } from '../../ext/habits/store.js';
// @ts-expect-error plain JS module
import { readDraft, readGoal } from '../../ext/habits/goal-reader.js';

const DAY = dayOf('2027-01-08'), END = dayOf('2027-12-31');
const look = { icon: 'scale', color: 'teal', by: END, xp: 500, steps: [] as any[] };
const weight = { ...look, name: 'Lose 50 Pounds', kind: 'reach', start: 230, target: 180, unit: 'pounds' };
const books = { ...look, name: 'Read 24 Books', kind: 'add', start: null, target: 24, unit: 'books' };
const exam = { ...look, name: 'Pass the Exam', kind: 'steps', start: null, target: null, unit: '', xp: 1000, steps: ['Read', 'Practice', 'Sit It'].map((name) => ({ name })) };
const weighIn = { name: 'Weigh In', icon: 'scale', color: 'teal', perWeek: 1, xp: 10, opens: null, each: 'ask' };

describe('Goals: the store', () => {
  let store: any, today: number, fresh: () => any;
  const goal = () => store.goals[0], tick = (on: boolean, value?: number) => store.setTick(store.habits[0].id, today, on, value);
  const log = (value: number) => store.log(goal().id, value);

  beforeEach(async () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const db = new DatabaseSync(':memory:'), dir = path.resolve(__dirname, '../../ext/habits/db/migrations');
    db.exec('PRAGMA foreign_keys = ON;' + readdirSync(dir).sort().map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n'));
    const safe = (work: () => any) => { try { return { error: null, ...work() }; } catch (e) { return { error: { code: 'X', message: String(e) } }; } };
    const bridge = {
      all: async (q: string, p: any[] = []) => safe(() => ({ rows: db.prepare(q).all(...p) })),
      run: async (q: string, p: any[] = []) => safe(() => { db.prepare(q).run(...p); return {}; }),
      runTransaction: async (ops: any[]) => safe(() => { db.exec('BEGIN'); try { for (const o of ops) db.prepare(o.sql).run(...o.params); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return {}; }),
    };
    today = DAY;
    fresh = () => createStore(bridge, { settings: () => ({ rate: 1, fullDayXp: 0, start: 1 }), today: () => today });
    store = fresh();
    await store.load();
  });

  it('a habit\'s number moves its goal, pays a tenth at each tenth, and is all there after a restart', async () => {
    await store.addGoal(weight, [weighIn, { ...weighIn, name: 'Walk', each: null }]);
    expect(store.habits.map((h: any) => h.goal)).toEqual([{ id: goal().id, each: 'ask' }, null]);
    expect((await tick(true, 227.5)).goal).toMatchObject({ xp: 0 });
    expect([g.gotText(goal()), g.ofText(goal())]).toEqual(['2.5', 'of 50 pounds']);
    today += 7;
    expect((await tick(true, 219)).goal).toMatchObject({ xp: 100, reached: false }); // 11 pounds: two tenths
    store = fresh(); await store.load();
    expect([g.gotText(goal()), store.balance]).toEqual(['11', 120]);
  });

  it('a bad week takes the goal back and not the XP, which is not paid twice', async () => {
    await store.addGoal(weight, []);
    await log(220); today += 7;
    expect(await log(226)).toMatchObject({ xp: 0 });
    expect([g.gotText(goal()), store.balance]).toEqual(['4', 100]);
    today += 7;
    expect(await log(220)).toMatchObject({ xp: 0 });
  });

  it('a slip put right pays nothing: a tick taken back, an entry deleted, the same day said again', async () => {
    await store.addGoal(weight, [weighIn]);
    await tick(true, 180);
    expect(store.balance).toBe(510);
    await tick(false);
    expect([store.balance, goal().entries.length]).toEqual([0, 0]);
    await log(180); await log(229);
    expect([store.balance, goal().entries.map((e: any) => e.value)]).toEqual([0, [229]]);
    await log(200);
    await store.removeEntry(goal().id, goal().entries[0].id);
    expect(store.balance).toBe(0);
  });

  it('adds up, by one a tick, and says when it is reached', async () => {
    await store.addGoal({ ...books, target: 2 }, [{ ...weighIn, name: 'Read', each: 'one' }]);
    expect((await tick(true)).goal).toMatchObject({ xp: 250, reached: false });
    expect(await log(1)).toMatchObject({ xp: 250, reached: true });
    expect(await log(1)).toMatchObject({ xp: 0, reached: false });
    expect(g.partOf(goal())).toBe(1);
  });

  it('steps: one ticked and taken back; an edit keeps what is done', async () => {
    await store.addGoal(exam, []);
    const [first, second] = goal().steps;
    expect(await store.setStep(goal().id, first.id, true)).toMatchObject({ xp: 300 });
    await store.updateGoal(goal().id, { ...goal(), steps: [second, first, { name: 'Celebrate' }] }, null);
    expect(goal().steps.map((s: any) => [s.name, s.doneOn !== null])).toEqual([['Practice', false], ['Read', true], ['Celebrate', false]]);
    await store.setStep(goal().id, first.id, false);
    expect(store.balance).toBe(0);
  });

  it('an edit can move it to another habit; deleted, its habits and its XP stay', async () => {
    await store.addGoal(weight, [weighIn, { ...weighIn, name: 'Scale', each: null }]);
    await tick(true, 180);
    let [one, two] = store.habits;
    await store.updateGoal(goal().id, { ...goal(), target: 130 }, { id: two.id, each: 'ask' });
    [one, two] = store.habits;
    expect([store.balance, store.habits.map((h: any) => h.goal?.id ?? null)]).toEqual([510, [null, goal().id]]);
    expect([g.canCarry(two, 'add'), g.canCarry(two, 'add', goal().id), g.canCarry(one, 'reach')]).toEqual([false, true, true]);
    await store.removeGoal(goal().id);
    expect([store.goals.length, store.habits.length, store.habits[1].goal, store.balance]).toEqual([0, 2, null, 510]);
  });

  it('a tick taken back is taken out of the goal it went to, though another keeps the goal now', async () => {
    await store.addGoal({ ...books, target: 10 }, [{ ...weighIn, each: 'one' }]);
    await tick(true);
    await store.updateGoal(goal().id, goal(), null);
    await tick(false);
    expect([store.balance, goal().entries.length]).toEqual([0, 0]);
  });
  it('a tick taken back leaves the number he put in himself that day', async () => {
    await store.addGoal(weight, [weighIn]);
    await log(220); await tick(true, 219);
    expect(g.gotText(goal())).toBe('11');
    await tick(false);
    expect([store.balance, goal().entries.map((e: any) => e.value)]).toEqual([100, [220]]);
  });
  it('a habit given a journal counts one, or lets go of a goal it can no longer ask for', async () => {
    const journal = { kind: 'database', what: 'x' }, one = () => store.habits[0];
    await store.addGoal({ ...books, unit: 'miles' }, [weighIn]);
    await store.update(one().id, { ...one(), opens: journal });
    expect(one().goal).toMatchObject({ each: 'one' });
    await store.removeGoal(goal().id);
    await store.update(one().id, { ...one(), opens: null });
    await store.addGoal(weight, [{ id: one().id, each: 'ask' }]);
    await store.update(one().id, { ...one(), name: 'Scale' });
    expect(one().goal).toMatchObject({ each: 'ask' });
    await store.update(one().id, { ...one(), opens: journal });
    expect(one().goal).toBe(null);
  });

  it('whatever the XP, ten tenths pay all of it', () => {
    for (const xp of [0, 7, 55, 500, 999]) expect(Array.from({ length: 10 }, (_, k) => g.tenthXp(xp, k + 1)).reduce((a, b) => a + b)).toBe(xp);
  });
  it('a goal the other way, from low to high', () => {
    const lift = { ...weight, start: 185, target: 225, entries: [{ id: 1, day: DAY, value: 205 }] };
    expect([g.gotOf(lift), g.partOf(lift)]).toEqual([20, 0.5]);
    expect(g.wrongWith({ ...lift, target: 185 })).toMatch(/already/);
  });
});

describe('Goals: read from a sentence', () => {
  const about = { today: DAY, year: 2027, habits: ['Paint'] };
  const habit = (name: string, each_time: string) => ({ name, icon: 'scale', times_a_week: 9, each_time });
  const said = { name: 'Lose 50 Pounds', icon: 'scale', kind: 'measure', unit: 'pounds', amount: 50, amount_is: 'change_down', now: 0, question: 'What do you weigh today?', by: '2027-12-31', steps: [], habits: [habit('Walk', 'does_not_update'), habit('Weigh In', 'asks_number')] };

  it('50 pounds to lose asks for the one number missing, and the habit that measures carries it', () => {
    const d = readDraft(said, about);
    expect(d).toMatchObject({ kind: 'reach', change: -50, start: null, target: null, by: END, question: 'What do you weigh today?' });
    expect(d.habits.map((h: any) => [h.name, h.each, h.perWeek])).toEqual([['Weigh In', 'ask', 7], ['Walk', null, 7]]);
    expect(readDraft({ ...said, now: 230 }, about)).toMatchObject({ start: 230, target: 180 });
  });
  it('miles are asked for, whatever the model said; a book is one', () => {
    const total = (unit: string) => readDraft({ ...said, kind: 'total', amount_is: 'end_value', unit, habits: [habit('Do It', 'adds_one')] }, about).habits[0].each;
    expect([total('miles'), total('books')]).toEqual(['ask', 'one']);
  });
  it('a habit he has counts toward a total only when it is that thing', () => {
    const first = (name: string) => readDraft({ ...said, name, kind: 'total', amount_is: 'end_value', unit: 'times', habits: [habit('Paint', 'adds_one')] }, about).habits;
    expect([first('Paint 100 Times').map((h: any) => [h.has, h.each]), first('Save 100 Dollars')]).toEqual([[['Paint', 'one']], []]);
  });
  it('savings go up, whatever the model said', () => {
    expect(readDraft({ ...said, name: 'Save 10000 Dollars', amount: 10000 }, about).change).toBe(10000);
  });
  it('what makes no sense is mended or refused', () => {
    expect(isoOf(readDraft({ ...said, by: '2020-02-31' }, about).by)).toBe('2027-12-31');
    expect(readDraft({ ...said, icon: 'rm -rf', habits: null }, about)).toMatchObject({ icon: 'target', habits: [] });
    expect([readDraft({ ...said, amount: 0 }, about), readDraft(null, about), readDraft({}, about)]).toEqual([null, null, null]);
  });
  it('no model: nothing is read, and nothing is asked', async () => {
    expect(await readGoal(undefined, 'x', about)).toBe(null);
    expect(await readGoal({ getActiveModel: () => undefined, getModels: async () => [] }, 'x', about)).toBe(null);
  });
});
