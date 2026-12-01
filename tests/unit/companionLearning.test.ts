// companionLearning.test.ts — what the companion learns from watching: his
// usual time for something a tool holds as due, and what he said back.

import { describe, expect, it } from 'vitest';
import { realSqlite } from './realSqlite';
import { CompanionService } from '../../src/services/companion/companionService';
import type { ICompanionDatabase } from '../../src/services/companion/companionStore';
import { HABIT_K, habitFrom, minuteWords } from '../../src/services/companion/companionLearning';

function database(): ICompanionDatabase {
  const { db } = realSqlite();
  const p = (params?: unknown[]) => (params ?? []) as never[];
  return {
    isOpen: true,
    run: async (sql, params) => { const r = db.prepare(sql).run(...p(params)); return { lastInsertRowid: Number(r.lastInsertRowid), changes: Number(r.changes) }; },
    get: async (sql, params) => (db.prepare(sql).get(...p(params)) ?? null) as never,
    all: async (sql, params) => db.prepare(sql).all(...p(params)) as never,
  };
}

const DAY = 24 * 3_600_000;
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, 1 + day, hour, minute, 0).getTime();

function rig() {
  let now = at(0, 8);
  const companion = new CompanionService({ now: () => now });
  companion.attachDatabase(database());
  const turns: string[] = [];
  companion.noticing.attachTurn(async (turn) => { turns.push(turn.text); return { ok: true, text: '' }; });
  // Cards fall due each midnight; `reviewed` says whether he has done today's.
  let reviewedDay = -1;
  const dayNow = () => Math.floor((now - at(0, 0)) / DAY);
  companion.registerExpectations('ext.cards', {
    list: async () => [{ id: 'review', objective: 'Review the cards that are due', dueAt: reviewedDay === dayNow() ? at(dayNow() + 1, 0) : at(dayNow(), 0) }],
  }, 'Flashcards');
  return {
    companion, turns,
    go: (ms: number) => { now = ms; },
    review: () => { reviewedDay = dayNow(); },
    look: (asked = false) => companion.noticing.notice(asked),
  };
}

describe('a habit, from the times something was done', () => {
  it('is his middle time, with a weight that grows with the days seen', () => {
    expect(habitFrom([1260, 1270, 1250, 1265])).toEqual({ usualMinute: 1263, spreadMinutes: 5, weight: 4 / (4 + HABIT_K) });
    expect(habitFrom([600, 610]).weight).toBeCloseTo(2 / 6);
    // One odd day does not move it far or widen it.
    const odd = habitFrom([1260, 1262, 1258, 1261, 1259, 1260, 300]);
    expect([odd.usualMinute, odd.spreadMinutes <= 5]).toEqual([1260, true]);
    expect(minuteWords(1260)).toMatch(/9:00/);
  });
});

describe('learning by watching', () => {
  it('sees him clear what was due, one day at a time, and holds his usual time once it has seen enough', async () => {
    const r = rig();
    for (let day = 0; day < 5; day++) {
      r.go(at(day, 20, 50)); await r.look(true);   // due, seen as due
      r.review();
      r.go(at(day, 21, day)); await r.look(true);  // cleared around 9 PM
    }
    const [habit] = await r.companion.noticing.learning.listHabits();
    expect(habit).toMatchObject({ key: 'tool:ext.cards:review', objective: 'Review the cards that are due', toolName: 'Flashcards', seen: 5, used: true });
    expect(habit.usualMinute).toBe(21 * 60 + 2);
    expect(habit.weight).toBeCloseTo(5 / 9);
    r.companion.dispose();
  });

  it('does not count a tool being turned off as him doing the work', async () => {
    const r = rig();
    const companion = r.companion;
    const other = companion.registerExpectations('ext.tasks', { list: async () => [{ id: 't', objective: 'Send the memo', dueAt: at(0, 7) }] }, 'Planner');
    await r.look(true);
    other.dispose();
    r.go(at(0, 9)); await r.look(true);
    expect((await companion.noticing.learning.listHabits()).map((h) => h.key)).toEqual([]);
    companion.dispose();
  });

  it('does not count a thing as done when its due time moved to another time that has also passed', async () => {
    const companion = new CompanionService({ now: () => at(0, 12) });
    companion.attachDatabase(database());
    companion.noticing.attachTurn(async () => ({ ok: true, text: '' }));
    let due = at(0, 7);
    companion.registerExpectations('ext.tasks', { list: async () => [{ id: 't', objective: 'Send the memo', dueAt: due }] }, 'Planner');
    await companion.noticing.notice(true);
    due = at(0, 9);
    await companion.noticing.notice(true);
    expect(await companion.noticing.learning.listHabits()).toEqual([]);
    const db = (companion as unknown as { _dbRaw: ICompanionDatabase })._dbRaw;
    expect(await db.all('SELECT key FROM companion_observations')).toEqual([]);
    companion.dispose();
  });

  it('once it knows his usual time, a due thing is not looked at before he is past it, and the brief says what it knows', async () => {
    const r = rig();
    for (let day = 0; day < 5; day++) {
      r.go(at(day, 20, 50)); await r.look(true);
      r.review();
      r.go(at(day, 21, 0)); await r.look(true);
    }
    const before = r.turns.length;
    r.go(at(6, 9, 0)); await r.look(true);       // due since midnight, but he does it at 9 PM
    r.go(at(6, 20, 0)); await r.look(true);
    expect(r.turns.length).toBe(before);
    r.go(at(6, 21, 45)); await r.look(true);     // past his usual time, still due
    expect(r.turns.length).toBe(before + 1);
    expect(r.turns.at(-1)).toMatch(/He usually does this by 9:00.* \(seen on 5 of the last 21 days\)/);
    r.companion.dispose();
  });

  it('forgets a habit when asked: what was seen is dropped, and new days are shown but no longer used', async () => {
    const r = rig();
    for (let day = 0; day < 5; day++) { r.go(at(day, 20)); await r.look(true); r.review(); r.go(at(day, 21)); await r.look(true); }
    await r.companion.noticing.learning.forget('tool:ext.cards:review');
    expect(await r.companion.noticing.learning.listHabits()).toEqual([]);
    for (let day = 6; day < 11; day++) { r.go(at(day, 20)); await r.look(true); r.review(); r.go(at(day, 21)); await r.look(true); }
    const [again] = await r.companion.noticing.learning.listHabits();
    expect([again.seen, again.used]).toEqual([5, false]);
    r.companion.dispose();
  });
});

describe('what he said back', () => {
  it('is kept by the thing it was about, and "not now" three times running leaves it alone for a week', async () => {
    const r = rig();
    const tell = () => r.companion.noticing.raise('notice', { text: 'Cards are due.', about: 'tool:ext.cards:review' });
    for (let day = 0; day < 3; day++) {
      r.go(at(day, 22));
      const id = await tell();
      await r.companion.react(id!, 'not-now');
    }
    expect(await r.companion.noticing.learning.listVerdicts()).toEqual([
      { about: 'tool:ext.cards:review', doIt: 0, notNow: 3, stop: 0, notNowRunning: 3, lastAt: at(2, 22) },
    ]);
    const before = r.turns.length;
    r.go(at(4, 22)); await r.look(true);
    expect(r.turns.length).toBe(before);
    r.go(at(10, 22)); await r.look(true);        // more than a week after the last "not now"
    expect(r.turns.length).toBe(before + 1);
    r.companion.dispose();
  });
});
