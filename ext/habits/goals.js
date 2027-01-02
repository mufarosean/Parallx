// goals.js — a goal's numbers (pure): how far it is, what it has paid, and the
// changes to the database that an entry, a step or an edit makes.
//
// A goal: { id, name, icon, color, kind, start, target, unit, by, xp, addedOn
// (days), entries: [{ id, day, value, habitId }] by day, steps: [{ id, name,
// doneOn }], paid: Map(tenth -> xp) }.
//
// It pays a tenth of its XP at each tenth of the way, once. A number that goes
// back takes nothing back; an entry or a step taken out does (a slip of the
// finger pays nothing).

import { isoOf, partsOf, say } from './model.js';

const num = (v, digits = 1) => v.toLocaleString('en-US', { maximumFractionDigits: digits });
export const numberOf = (v) => num(v, 2);

const way = (goal, value) => (goal.start - value) * Math.sign(goal.start - goal.target);

/** How far it has come, in its own unit. Below zero when a 'reach' goal is further off than it began. */
export function gotOf(goal) {
  if (goal.kind === 'steps') return goal.steps.filter((s) => s.doneOn !== null).length;
  if (goal.kind === 'add') return goal.entries.reduce((sum, e) => sum + e.value, 0);
  return goal.entries.length ? way(goal, goal.entries.at(-1).value) : 0;
}
export const allOf = (goal) => (goal.kind === 'steps' ? goal.steps.length : goal.kind === 'add' ? goal.target : Math.abs(goal.start - goal.target));
const share = (got, goal) => Math.min(1, Math.max(0, got / (allOf(goal) || 1)));
/** From 0 to 1. */
export const partOf = (goal) => share(gotOf(goal), goal);
export const gotText = (goal) => num(Math.max(0, gotOf(goal)));
export const ofText = (goal) => `of ${num(allOf(goal))} ${goal.kind === 'steps' ? (goal.steps.length === 1 ? 'step' : 'steps') : goal.unit}`;
export const byText = (goal) => `by ${say(goal.by, { month: 'short', day: 'numeric' })}`;
export const yearOf = (goal) => partsOf(goal.by).year;

/** Tenths of the way at the furthest it has been: a bad week does not lower it. */
export function tenthsOf(goal) {
  let best = partOf(goal);
  // The last number of a day is that day's: one put right the same day does not count.
  if (goal.kind === 'reach') for (const value of new Map(goal.entries.map((e) => [e.day, e.value])).values()) best = Math.max(best, share(way(goal, value), goal));
  return Math.floor(best * 10 + 1e-9);
}
/** What tenth `k` of `xp` pays: whole numbers that add up to all of it. */
export const tenthXp = (xp, k) => Math.floor((xp * k) / 10) - Math.floor((xp * (k - 1)) / 10);

/** The entries in the order they count: by day, then as they were put in. */
export const inOrder = (entries) => [...entries].sort((a, b) => a.day - b.day || a.id - b.id);

/** The pay of a goal that went from `before` to `after`. `takeBack`: something was taken out of it. */
export function settle(before, after, { takeBack = false } = {}) {
  const ops = [], was = tenthsOf(before), is = tenthsOf(after);
  let xp = 0;
  for (let k = 1; k <= is; k++) {
    if (after.paid.has(k)) continue;
    const pays = tenthXp(after.xp, k);
    xp += pays;
    ops.push({ type: 'run', sql: 'INSERT INTO goal_paid (goal_id, tenth, xp) VALUES (?, ?, ?)', params: [after.id, k, pays] });
  }
  for (let k = is + 1; takeBack && k <= was; k++) {
    if (!after.paid.has(k)) continue;
    xp -= after.paid.get(k);
    ops.push({ type: 'run', sql: 'DELETE FROM goal_paid WHERE goal_id = ? AND tenth = ?', params: [after.id, k] });
  }
  return { ops, xp, reached: was < 10 && is === 10 };
}

/**
 * A number put in on a day. By hand, a 'reach' goal's number for a day takes the
 * place of the last one there; a habit's is its own, so a tick taken back leaves
 * what he had put in himself. Returns { ops, xp, reached }.
 */
export function logged(goal, day, value, habitId = null) {
  const there = goal.kind === 'reach' ? goal.entries.findLast((e) => e.day === day && (habitId === null || e.habitId === habitId)) : null;
  const entry = { id: there?.id ?? Infinity, day, value, habitId: habitId ?? there?.habitId ?? null };
  const after = { ...goal, entries: inOrder([...goal.entries.filter((e) => e !== there), entry]) };
  const op = there
    ? { type: 'run', sql: 'UPDATE goal_entries SET value = ?, habit_id = ? WHERE id = ?', params: [value, entry.habitId, there.id] }
    : { type: 'run', sql: 'INSERT INTO goal_entries (goal_id, day, value, habit_id) VALUES (?, ?, ?, ?)', params: [goal.id, isoOf(day), value, entry.habitId] };
  const pay = settle(goal, after, { takeBack: goal.kind === 'reach' && goal.entries.some((e) => e.day === day) });
  return { ...pay, ops: [op, ...pay.ops] };
}

/** The entries `gone (entry)` taken out. */
export function takenOut(goal, gone) {
  const out = goal.entries.filter(gone);
  if (!out.length) return { ops: [], xp: 0, reached: false };
  const pay = settle(goal, { ...goal, entries: goal.entries.filter((e) => !out.includes(e)) }, { takeBack: true });
  return { ...pay, ops: [...out.map((e) => ({ type: 'run', sql: 'DELETE FROM goal_entries WHERE id = ?', params: [e.id] })), ...pay.ops] };
}

export function stepSet(goal, stepId, doneOn) {
  const pay = settle(goal, { ...goal, steps: goal.steps.map((s) => (s.id === stepId ? { ...s, doneOn } : s)) }, { takeBack: true });
  return { ...pay, ops: [{ type: 'run', sql: 'UPDATE goal_steps SET done_on = ? WHERE id = ?', params: [doneOn === null ? null : isoOf(doneOn), stepId] }, ...pay.ops] };
}

/** What is wrong with a goal's numbers, in words, or null. */
export function wrongWith(goal) {
  if (!goal.name) return 'Give it a name.';
  if (goal.kind === 'steps') return goal.steps.length ? null : 'Give it at least one step.';
  if (goal.kind === 'add') return goal.target > 0 ? null : 'Give the number to add up to.';
  if (!Number.isFinite(goal.start) || goal.start === null) return 'Give the number today.';
  if (!Number.isFinite(goal.target) || goal.target === null) return 'Give the number to reach.';
  if (goal.target < 0 || goal.start < 0) return 'A number here cannot be below zero.';
  return goal.start === goal.target ? 'It is already there: give a different number to reach.' : null;
}

/** Whether a habit can keep a goal of this kind up to date: one free to, and a journal, which ticks itself, cannot ask for a number. */
export const canCarry = (habit, kind, goalId = null) => kind !== 'steps' && (!habit.goal || habit.goal.id === goalId) && !(kind === 'reach' && habit.opens?.kind === 'database');
/** What the carrier's tick does: 'ask' or 'one'. */
export const eachOf = (habit, kind, wanted) => (kind === 'reach' ? 'ask' : habit?.opens?.kind === 'database' ? 'one' : wanted ?? 'one');
