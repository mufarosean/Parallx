// model.js — days, weeks and what a day still needs (pure).
//
// A day is a whole number (days since 1970) inside Habits and "YYYY-MM-DD"
// where it is stored. A habit: { id, name, icon, color, perWeek, xp, opens,
// addedOn, removedOn (days, null while it is kept), days (a Set of days) }.

export const VIEWS = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }];

const DAY_MS = 864e5;
const date = (n) => new Date(n * DAY_MS);
export const dayOf = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
export const isoOf = (n) => date(n).toISOString().slice(0, 10);
export const isDay = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso ?? '') && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) && isoOf(dayOf(iso)) === iso;
const ymd = (y, m, d) => Math.round(Date.UTC(y, m, d) / DAY_MS);
export const partsOf = (n) => ({ year: date(n).getUTCFullYear(), month: date(n).getUTCMonth(), day: date(n).getUTCDate() });
export const say = (n, options) => date(n).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
export const longDay = (n) => say(n, { weekday: 'long', month: 'long', day: 'numeric' });

/** The first day of the week `n` is in. `start`: 1 for Monday, 0 for Sunday. */
export const weekOf = (n, start) => n - ((date(n).getUTCDay() - start + 7) % 7);
export const weekDays = (n, start) => Array.from({ length: 7 }, (_, k) => weekOf(n, start) + k);
export const monthSpan = (n) => { const { year, month } = partsOf(n); return [ymd(year, month, 1), ymd(year, month + 1, 0)]; };
export const yearSpan = (n) => { const { year } = partsOf(n); return [ymd(year, 0, 1), ymd(year, 11, 31)]; };

/** The day `steps` periods of `view` away; a month's last days stay in the month. */
export function moveBy(view, n, steps) {
  if (view === 'day') return n + steps;
  if (view === 'week') return n + 7 * steps;
  const { year, month, day } = partsOf(n);
  const to = (y, m) => Math.min(ymd(y, m, day), ymd(y, m + 1, 0));
  return view === 'month' ? to(year, month + steps) : to(year + steps, month);
}

/** The period `n` is in, in words. */
export function periodName(view, n, start) {
  if (view === 'day') return longDay(n);
  if (view === 'month') return say(n, { month: 'long', year: 'numeric' });
  if (view === 'year') return say(n, { year: 'numeric' });
  const first = weekOf(n, start);
  return `${say(first, { month: 'short', day: 'numeric' })} to ${say(first + 6, { month: 'short', day: 'numeric' })}`;
}

/** Whether `today` is in a later period than `n`. */
export function hasLater(view, n, today, start) {
  if (view === 'day') return n < today;
  if (view === 'week') return weekOf(n, start) < weekOf(today, start);
  return (view === 'month' ? monthSpan(n)[1] : yearSpan(n)[1]) < today;
}

/** Times done in `n`'s week, up to and including `through` (the week's end when left out). */
export function doneInWeek(habit, n, start, through = weekOf(n, start) + 6) {
  let count = 0;
  for (let d = weekOf(n, start); d <= through; d++) if (habit.days.has(d)) count++;
  return count;
}

const keptOn = (h, n) => h.addedOn <= n && (h.removedOn === null || n < h.removedOn);

/**
 * The habits day `n` counts, of the ones kept then: those done that day, and
 * those whose week was not yet met. A later tick never changes an earlier
 * day, and a tick put on a day before its habit was added pays itself alone.
 */
export function dueOn(habits, n, start) {
  return habits.filter((h) => keptOn(h, n) && (h.days.has(n) || doneInWeek(h, n, start, n) < h.perWeek));
}

/** How much of day `n` is done, 0 to 1. A day that needs nothing is done; a day before any habit, as much as was put on it. */
export function doneShare(habits, n, start) {
  const due = habits.some((h) => keptOn(h, n)) ? dueOn(habits, n, start) : habits.filter((h) => h.removedOn === null);
  return due.length ? due.filter((h) => h.days.has(n)).length / due.length : 1;
}

/** A full day: something was done, and nothing it needed is left. */
export function isFull(habits, n, start) {
  const due = dueOn(habits, n, start);
  return due.length > 0 && due.every((h) => h.days.has(n));
}

export const centsOf = (xp, rate) => Math.round(xp * rate);
/** "$12.40", or "1,240 XP" when XP is worth no money. */
export function worth(xp, rate) {
  if (!(rate > 0)) return `${xp.toLocaleString('en-US')} XP`;
  const cents = centsOf(xp, rate);
  return `${cents < 0 ? '-' : ''}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** The words of a page's own writing: its title and headings are not. */
export function wordsWritten(markdown) {
  const own = String(markdown ?? '').split('\n').filter((line) => !/^\s*#/.test(line)).join(' ');
  return (own.match(/[\p{L}\p{N}]+/gu) ?? []).length;
}

/** The template for day `n`: the one named for its weekday, else the database's default, else none. */
export function templateFor(templates, n) {
  const weekday = say(n, { weekday: 'long' }).toLowerCase();
  return templates.find((t) => t.title.toLowerCase().includes(weekday)) ?? templates.find((t) => t.isDefault) ?? null;
}
