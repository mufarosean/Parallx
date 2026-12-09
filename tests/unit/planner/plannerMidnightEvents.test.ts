// @vitest-environment jsdom
// plannerMidnightEvents.test.ts — a timed event that crosses midnight is a
// timed block, not an all-day one: the all-day band takes only events flagged
// all-day, and the time grid draws the event in each day it touches, cut and
// marked at midnight, with no resize handle on the cut edge.

import { describe, it, expect } from 'vitest';
import { PlannerEventBars } from '../../../src/built-in/planner/plannerEventBars';
import { PlannerAllDay } from '../../../src/built-in/planner/plannerAllDay';
import { isAllDayLike } from '../../../src/built-in/planner/plannerToday';
import { atTime, startOfDay, endOfDay, addDays, formatTimeRange } from '../../../src/built-in/planner/plannerDates';
import type { PlannerEvent } from '../../../src/built-in/planner/plannerTypes';

const MON = startOfDay(new Date(2026, 9, 5, 12));
const TUE = addDays(MON, 1);
const WED = addDays(MON, 2);

function event(id: string, startAt: number, endAt: number, allDay = false): PlannerEvent {
  return {
    id, title: id, description: null, startAt, endAt, allDay, location: null,
    calendarId: 'cal', color: null, recurrence: null, sourceProvider: null,
    sourceId: null, createdAt: 0, updatedAt: 0,
  };
}

const late = event('late', atTime(MON, 22), atTime(TUE, 2));
const toMidnight = event('to-midnight', atTime(MON, 22), TUE.getTime());
const flagged = event('holiday', MON.getTime(), TUE.getTime(), true);

function layDay(day: Date, events: PlannerEvent[]): HTMLElement {
  const bars = new PlannerEventBars({} as never);
  const col = document.createElement('div');
  bars.layoutTimedItems(col, 'week', day.getTime(), endOfDay(day).getTime(), events, [], () => 'red');
  return col;
}

describe('a timed event that crosses midnight', () => {
  it('stays out of the all-day band; only the all-day flag puts an event there', () => {
    const band = new PlannerAllDay({} as never);
    expect(band.isAllDayLike(late)).toBe(false);
    expect(band.isAllDayLike(flagged)).toBe(true);
    expect(isAllDayLike(late)).toBe(false);
    expect(isAllDayLike(flagged)).toBe(true);
  });

  it('is drawn in both days, cut at midnight, with the cut edge marked and not resizable', () => {
    const mon = layDay(MON, [late]).querySelector('.planner-week__event') as HTMLElement;
    const tue = layDay(TUE, [late]).querySelector('.planner-week__event') as HTMLElement;
    expect(mon).not.toBeNull();
    expect(tue).not.toBeNull();

    // Monday's piece runs from 10 PM to the bottom of the day; it goes on.
    expect(parseFloat(mon.style.top.replace('calc(', ''))).toBeCloseTo((22 / 24) * 100, 3);
    expect(mon.classList.contains('planner-evt--continues-after')).toBe(true);
    expect(mon.classList.contains('planner-evt--continues-before')).toBe(false);
    expect(mon.querySelector('.planner-evt-handle--top')).not.toBeNull();
    expect(mon.querySelector('.planner-evt-handle--bottom')).toBeNull();

    // Tuesday's piece runs from the top of the day to 2 AM; it came from Monday.
    expect(parseFloat(tue.style.top.replace('calc(', ''))).toBe(0);
    expect(parseFloat(tue.style.height.replace('calc(', ''))).toBeCloseTo((2 / 24) * 100, 3);
    expect(tue.classList.contains('planner-evt--continues-before')).toBe(true);
    expect(tue.classList.contains('planner-evt--continues-after')).toBe(false);
    expect(tue.querySelector('.planner-evt-handle--top')).toBeNull();
    expect(tue.querySelector('.planner-evt-handle--bottom')).not.toBeNull();
  });

  it('names its days in its time, so each piece reads right', () => {
    const range = formatTimeRange(late);
    expect(range).toMatch(/^Mon .+ – Tue /);
    expect(formatTimeRange(toMidnight)).not.toMatch(/Mon|Tue/);
  });

  it('ending at midnight exactly leaves nothing on the next day and is not cut', () => {
    const mon = layDay(MON, [toMidnight]).querySelector('.planner-week__event') as HTMLElement;
    expect(mon.classList.contains('planner-evt--continues-after')).toBe(false);
    expect(layDay(TUE, [toMidnight]).querySelector('.planner-week__event')).toBeNull();
  });

  it('a timed event across a whole day fills that day, cut at both ends', () => {
    const long = event('offsite', atTime(MON, 9), atTime(WED, 17));
    const tue = layDay(TUE, [long]).querySelector('.planner-week__event') as HTMLElement;
    expect(tue.classList.contains('planner-evt--continues-before')).toBe(true);
    expect(tue.classList.contains('planner-evt--continues-after')).toBe(true);
    expect(tue.querySelector('.planner-evt-handle')).toBeNull();
  });
});

describe('a midnight-crossing piece on a 25-hour day', () => {
  it('never runs below the bottom of its column', () => {
    const bars = new PlannerEventBars({} as never);
    const col = document.createElement('div');
    const dayStart = 0;
    const dayEnd = 25 * 3_600_000 - 1; // a clock-change day one hour long
    const ev = event('late', 22 * 3_600_000, 27 * 3_600_000);
    bars.layoutTimedItems(col, 'week', dayStart, dayEnd, [ev], [], () => 'red');
    const bar = col.querySelector('.planner-week__event') as HTMLElement;
    const top = parseFloat(bar.style.top.replace('calc(', ''));
    const height = parseFloat(bar.style.height.replace('calc(', ''));
    expect(top + height).toBeLessThanOrEqual(100.0001);
  });
});
