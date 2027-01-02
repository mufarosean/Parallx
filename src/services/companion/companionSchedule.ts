// companionSchedule.ts — a schedule read as periods, not clock ticks.
//
// "Daily at 05:00" means once per day, at or after 05:00. The period an
// expectation is in starts at the latest slot that has passed and ends at the
// next one. Nothing here keeps state: both are worked out from the schedule
// and the time, so they cannot disagree with what happened.

import { buildCronSchedule, type AutomationScheduleSpec } from '../../openclaw/cronScheduleSpec.js';
import { computeNextRun, parseAtTimestamp, parseDuration } from '../../openclaw/openclawCronService.js';

export interface IPeriod {
  /** The slot that opened it. */
  readonly start: number;
  /** The next slot, or null when there is none (a one-time schedule). */
  readonly end: number | null;
  readonly key: string;
}

const HOUR = 3_600_000;
/** How far back a slot is looked for, widening until one is found. */
const LOOKBACKS = [HOUR, 24 * HOUR, 8 * 24 * HOUR, 32 * 24 * HOUR, 400 * 24 * HOUR];
/** A schedule that fires more often than this many times in a window is walked no further. */
const MAX_STEPS = 5_000;

/**
 * The period `now` falls in, or null when no slot has come yet. `anchorMs` is
 * where an "every N" schedule counts from (when the expectation was made).
 */
export function currentPeriod(spec: AutomationScheduleSpec, now: number, anchorMs: number): IPeriod | null {
  // One time, read as it is: building a schedule from it refuses a time that has come, which is when it is due.
  let schedule;
  try { schedule = spec.kind === 'once' ? { at: spec.at } : buildCronSchedule(spec); } catch { return null; }

  if (schedule.at) {
    const at = parseAtTimestamp(schedule.at);
    if (at === null || at === undefined || !Number.isFinite(at) || at > now) return null;
    return { start: at, end: null, key: String(at) };
  }

  if (schedule.every) {
    let interval: number;
    try { interval = parseDuration(schedule.every); } catch { return null; }
    if (!(interval > 0)) return null;
    const steps = Math.floor((now - anchorMs) / interval);
    if (steps < 1) return null;
    const start = anchorMs + steps * interval;
    return { start, end: start + interval, key: String(start) };
  }

  for (const back of LOOKBACKS) {
    let slot = computeNextRun(schedule, now - back, anchorMs);
    if (slot === null || slot > now) continue;
    for (let i = 0; i < MAX_STEPS; i++) {
      const next = computeNextRun(schedule, slot + 1, anchorMs);
      if (next === null || next > now) return { start: slot, end: next, key: String(slot) };
      slot = next;
    }
    return { start: slot, end: computeNextRun(schedule, slot + 1, anchorMs), key: String(slot) };
  }
  return null;
}
