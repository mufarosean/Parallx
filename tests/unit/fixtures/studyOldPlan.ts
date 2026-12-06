// studyOldPlan.ts — a plan as Study made it before plans moved into its own
// record: a canvas page under the subject's page with four databases (Plan,
// Week, Phases, Days), a row in st_plans naming them, followed by the old
// plan code (ext/study/src/29-plan-carry.js). Study no longer makes one (New
// Plan writes the record, 64-new-plan.js), but it still follows the ones
// that exist until the record has taken them over, so the tests of that
// following and of the import build one here, through the same door, in the
// shape the old New Plan sheet gave it.

import type { Study } from './studyDoor';

/** The names of the bundle this fixture needs: spread into the harness's list. */
export const OLD_PLAN_NAMES = ['stPlanColumns', 'stRowToPlan', 'stPlanWatch', 'stActivation', '_emitDataChanged'] as const;

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
type Week = Record<string, number>;
export interface OldPlanForm {
  subjectId: number; name: string; start: string; exam: string; goal?: number;
  personal?: Week; work?: Week; less?: number; more?: number;
  /** Days off before the exam: a Rest phase "Days off" that follows the exam. */
  off?: number;
  /** Study phases, dated ({ name, start, end, work, items, minutes }); with none, one phase for the whole plan that follows its dates. */
  phases?: Array<{ name: string; start: string; end: string; work?: string; items?: number; minutes?: number }>;
  /** His breaks: each a dated Rest phase under its name. */
  breaks?: Array<{ name: string; start: string; end: string }>;
}

const hours = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
const addDays = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); };

function daysWords(days: string[]): string {
  const idx = days.map((d) => WEEKDAYS.indexOf(d));
  if (idx.length > 2 && idx.every((v, i) => i === 0 || v === idx[i - 1] + 1)) return `${days[0]} to ${days[days.length - 1]}`;
  return days.length > 1 ? `${days.slice(0, -1).join(', ')} and ${days[days.length - 1]}` : days[0] || '';
}

/** The usual week as Week rows: the weekdays with the same hours share a row; the Floor is `less` under the personal hours and the Stretch `more` over. */
export function oldPlanWeekRows({ personal = {}, work = {}, less = 1, more = 1 }: { personal?: Week; work?: Week; less?: number; more?: number }) {
  const rows: Array<{ title: string; values: Record<string, unknown> }> = [];
  for (const [account, hoursOf] of [['Personal', personal], ['Work', work]] as const) {
    const groups = new Map<string, { days: string[]; hours: number[] }>();
    for (const d of WEEKDAYS) {
      const h = hours(hoursOf[d]);
      if (!h) continue;
      const three = account === 'Work' ? [h, h, h] : [Math.max(0, hours(h - hours(less))), h, hours(h + hours(more))];
      const key = three.join('/');
      if (!groups.has(key)) groups.set(key, { days: [], hours: three });
      groups.get(key)!.days.push(d);
    }
    for (const g of groups.values()) rows.push({ title: `${account}, ${daysWords(g.days)}`, values: { Days: g.days, Account: account, Floor: g.hours[0], Standard: g.hours[1], Stretch: g.hours[2] } });
  }
  return rows;
}

/**
 * Make an old plan and have Study follow it. `h` is the harness (its bundle
 * `S` loaded with OLD_PLAN_NAMES, its SQLite `sql`, and the fake door at
 * `api.canvas.databases`). Returns the plan as Study reads its row.
 */
export async function makeOldPlan(h: { S: Study; sql: any; api: any }, form: OldPlanForm) {
  const { S, sql } = h;
  const door = h.api.canvas.databases;
  const subject = sql.prepare('SELECT * FROM st_subjects WHERE id = ?').get(form.subjectId) as any;
  if (!subject) throw new Error('That subject is no longer in Study.');
  const title = form.name.trim();
  const cols = S.stPlanColumns();
  const page = await door.createPage({ title, parentPageId: subject.page_id || null });
  const plan = await door.create({ title: 'Plan', parentPageId: page.id, columns: cols.plan });
  const week = await door.create({ title: 'Week', parentPageId: page.id, columns: cols.week });
  const phasesDb = await door.create({ title: 'Phases', parentPageId: page.id, columns: cols.phases });
  const days = await door.create({ title: 'Days', parentPageId: page.id, columns: cols.days });
  await door.addRow(plan.id, { title, values: { 'Start Date': form.start, 'Exam Date': form.exam, 'Hours Goal': hours(form.goal), Following: 'Standard' } });
  const weekRows = oldPlanWeekRows(form);
  if (weekRows.length) await door.addRows(week.id, weekRows);
  const last = addDays(form.exam, -1);
  const follows: Record<string, unknown> = {};
  if (form.phases && form.phases.length) {
    await door.addRows(phasesDb.id, form.phases.map((p) => ({ title: p.name.trim() || p.work || 'Study', values: { Kind: 'Study', Start: p.start, End: p.end, Work: p.work || '', Items: Number(p.items) || 0, 'Minutes per Item': Number(p.minutes) || 0 } })));
  } else {
    const whole = await door.addRow(phasesDb.id, { title: 'Start to exam', values: { Kind: 'Study', Start: form.start, End: last, Follows: 'Whole plan' } });
    if (whole && whole.pageId) follows[whole.pageId] = { follows: 'Whole plan', start: form.start, end: last };
  }
  if (form.off && form.off > 0) {
    const from = addDays(form.exam, -form.off);
    const rest = await door.addRow(phasesDb.id, { title: 'Days off', values: { Kind: 'Rest', Start: from, End: last, Follows: 'Before exam' } });
    if (rest && rest.pageId) follows[rest.pageId] = { follows: 'Before exam', start: from, end: last };
  }
  // His breaks, each a dated Rest phase under its name: they stay on their dates when the exam moves.
  if (form.breaks && form.breaks.length) await door.addRows(phasesDb.id, form.breaks.map((b) => ({ title: b.name, values: { Kind: 'Rest', Start: b.start, End: b.end } })));
  const res = sql.prepare('INSERT INTO st_plans (subject_id, name, page_id, plan_db, week_db, phases_db, days_db, written_json, follows_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(subject.id, title, page.id, plan.id, week.id, phasesDb.id, days.id, '{}', JSON.stringify(follows), 1);
  const made = S.stRowToPlan(sql.prepare('SELECT * FROM st_plans WHERE id = ?').get(Number(res.lastInsertRowid)));
  S.stPlanWatch(null, made, S.stActivation(), { ensure: false });
  S._emitDataChanged();
  return made;
}
