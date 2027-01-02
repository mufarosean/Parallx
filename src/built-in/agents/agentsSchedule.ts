// agentsSchedule.ts — when a routine runs, in words and in the two columns the
// list has: the days, and the time on the app's clock. Pure.

import { appDateParts, appDateString, appTime, appTimeString } from '../../services/localTime.js';
import { parseAtTimestamp } from '../../openclaw/openclawCronService.js';
import type { AutomationScheduleSpec } from '../../openclaw/cronScheduleSpec.js';
import { isTriggerNode, type WorkflowDoc } from '../../services/workflows/workflowTypes.js';

export interface IScheduleWords { readonly days: string; readonly time: string; /** The schedule as written, when no words are made for it. */ readonly raw?: string }

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

/** "5:00 AM", as the rest of the app writes a time. */
export function clockWords(hour: number, minute: number): string {
  const today = appDateParts();
  return appTimeString(appTime(today.year, today.month, today.day, hour, minute), { hour: 'numeric', minute: '2-digit' });
}

export function dayWords(days: ReadonlySet<number>): string {
  if (days.size === 7) return 'Every day';
  if (days.size === 5 && !days.has(0) && !days.has(6)) return 'Weekdays';
  if (days.size === 2 && days.has(0) && days.has(6)) return 'Weekends';
  if (days.size === 1) return LONG[[...days][0]];
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => days.has(d)).map((d) => SHORT[d]).join(', ');
}

/** The days a cron line's last field names ("1-5", "1,3,5", "*"), or null for a shape this does not read. */
function cronDays(field: string): Set<number> | null {
  if (field === '*') return new Set([0, 1, 2, 3, 4, 5, 6]);
  const out = new Set<number>();
  for (const part of field.split(',')) {
    const m = /^([0-7])(?:-([0-7]))?$/.exec(part);
    if (!m || (m[2] && Number(m[2]) < Number(m[1]))) return null;
    for (let d = Number(m[1]); d <= Number(m[2] ?? m[1]); d++) out.add(d % 7);
  }
  return out;
}

export interface IWeekly { readonly days: ReadonlySet<number>; readonly hour: number; readonly minute: number }

/** A schedule as days of the week and one time, or null when it is not that. */
export function weeklyOf(spec: AutomationScheduleSpec): IWeekly | null {
  if (spec.kind === 'daily' || spec.kind === 'weekly') {
    const t = /^(\d{1,2}):(\d{2})$/.exec(spec.time.trim());
    return t ? { days: spec.kind === 'daily' ? cronDays('*')! : new Set([spec.day]), hour: Number(t[1]), minute: Number(t[2]) } : null;
  }
  if (spec.kind !== 'cron') return null;
  const m = /^(\d{1,2}) (\d{1,2}) \* \* ([\d,-]+|\*)$/.exec(spec.expr.trim());
  const days = m ? cronDays(m[3]) : null;
  return m && days ? { days, hour: Number(m[2]), minute: Number(m[1]) } : null;
}

/** "Every 30 min", "Every hour", "Every 2 days". */
export function everyWords(ms: number): string {
  if (ms < 60_000) return `Every ${Math.max(1, Math.round(ms / 1_000))} sec`;
  const min = Math.round(ms / 60_000);
  const [n, unit] = min < 60 || min % 60 ? [min, 'min'] : min % 1440 ? [min / 60, 'hour'] : [min / 1440, 'day'];
  return n === 1 ? `Every ${unit === 'min' ? 'minute' : unit}` : `Every ${n} ${unit}${unit === 'min' ? '' : 's'}`;
}

const UNIT: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

export function specWords(spec: AutomationScheduleSpec): IScheduleWords {
  const weekly = weeklyOf(spec);
  if (weekly) return { days: dayWords(weekly.days), time: clockWords(weekly.hour, weekly.minute) };
  if (spec.kind === 'interval') {
    const m = /^(\d+(?:\.\d+)?)([smhd])$/i.exec(spec.every.trim());
    return { days: m ? everyWords(Number(m[1]) * UNIT[m[2].toLowerCase()]) : `Every ${spec.every}`, time: '' };
  }
  if (spec.kind === 'once') {
    const at = parseAtTimestamp(spec.at);
    if (at === null) return { days: 'Once', time: '' };
    const year = appDateParts(at).year === appDateParts().year ? {} : { year: 'numeric' as const };
    return { days: appDateString(at, { month: 'short', day: 'numeric', ...year }), time: appTimeString(at, { hour: 'numeric', minute: '2-digit' }) };
  }
  if (spec.kind !== 'cron') return { days: 'Own schedule', time: '' };
  const cron = spec.expr.trim();
  const minutes = /^\*\/(\d+) \* \* \* \*$/.exec(cron);
  if (minutes && 60 % Number(minutes[1]) === 0) return { days: everyWords(Number(minutes[1]) * UNIT.m), time: '' };
  const hours = /^0 \*(?:\/(\d+))? \* \* \*$/.exec(cron);
  if (hours && 24 % Number(hours[1] ?? 1) === 0) return { days: everyWords(Number(hours[1] ?? 1) * UNIT.h), time: '' };
  const month = /^(\d{1,2}) (\d{1,2}) (\d{1,2}) \* \*$/.exec(cron);
  if (month) return { days: `Monthly, day ${month[3]}`, time: clockWords(Number(month[2]), Number(month[1])) };
  return { days: 'Own schedule', time: '', raw: cron }; // no words are made for it: the line's tooltip has it as written
}

/** When a routine runs. Of several ways it starts, the first, and that there are more. */
export function routineWhen(wf: Pick<WorkflowDoc, 'nodes'>): IScheduleWords {
  const triggers = wf.nodes.filter(isTriggerNode).filter((t, _i, all) => t.kind !== 'trigger.manual' || all.length === 1);
  const first = triggers[0];
  if (!first) return { days: 'No trigger yet', time: '' };
  const more = triggers.length > 1 ? ' +' : '';
  if (first.kind === 'trigger.schedule') { const w = specWords(first.spec); return { ...w, days: w.days + more }; }
  if (first.kind === 'trigger.manual') return { days: 'By hand', time: '' };
  return { days: `${[first.source, first.verb].filter(Boolean).join(' ') || 'Any event'}${more}`, time: '' };
}
