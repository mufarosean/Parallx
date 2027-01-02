// @vitest-environment jsdom
// studyPlanView.test.ts — Plan (ext/study/src/66-plan.js), New Plan
// (64-new-plan.js), Papers (62-papers.js) and the day's rows Home and Plan share (61-task-rows.js),
// drawn for real: the generated main.js over SQLite with every migration,
// the app's own kit as api.ui, and its commands run as the app runs them.
// The date is held (Wednesday 6 January 2027), so nothing here depends on
// the day or the zone it is run in; waits are bounded by turns, not seconds.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';
import { createUiApi } from '../../src/api/bridges/uiBridge';
import { installKitCommands, createSurface } from '../../src/ui/kit';
import { closeDialogCommand } from '../../src/commands/viewCommands';
import { createCalendarRegistry } from '../../src/services/calendarSources';

const NAMES = ['injectStyles', 'stCalAttach', 'stCalRead', 'stCalReset', '__testables', 'renderPlan', 'renderHome', 'renderPapers', 'registerPapers', 'stPapersFileMenuItems', 'stPapersWholeName', 'stPapersSetPages', 'stRunWholeFileAction', 'registerPlan', 'registerHome', 'stNewPlanAsk', 'stCmdNewPlan', 'stChatPlanNewAsk', 'stTaskView', '_stTaskViews', '_emitDataChanged'];
const TODAY = '2027-01-06';
type Any = any;

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
async function waitFor<V>(fn: () => V, what: string, rounds = 400): Promise<NonNullable<V>> {
  for (let i = 0; i < rounds; i++) {
    let v: V | undefined;
    try { v = fn(); } catch { v = undefined; }
    if (v) return v as NonNullable<V>;
    await tick(5);
  }
  throw new Error(`Timed out waiting for ${what}`);
}
const text = (n: Element | null | undefined) => (n?.textContent || '').replace(/\s+/g, ' ').trim();
/** What a line says, part by part (its children's words, a space between). */
const parts = (n: Element | null | undefined) => (n ? Array.from(n.children).map(text).filter(Boolean).join(' ') : '');
const nameOf = (n: Element) => n.getAttribute('aria-label') || text(n);
const buttons = (root: ParentNode, name: string | RegExp) => Array.from(root.querySelectorAll<HTMLElement>('button, [role="switch"]')).filter((b) => (typeof name === 'string' ? nameOf(b) === name : name.test(nameOf(b))));
const button = (root: ParentNode, name: string | RegExp) => buttons(root, name)[0] || null;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const typeIn = (input: HTMLInputElement, value: string) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
const enter = (input: HTMLElement) => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
/** A kit date field (a button named "Label, date"), and a date typed into it as he would: the field pressed, its typed field filled, Enter. */
const dateField = (root: ParentNode, label: string) => Array.from(root.querySelectorAll<HTMLButtonElement>('button.px-pickfield')).find((b) => (b.getAttribute('aria-label') || '').startsWith(label)) || null;
const typeDate = (btn: HTMLElement, ymd: string) => {
  btn.click();
  const input = document.querySelector<HTMLInputElement>('.px-datepicker__input')!;
  input.value = ymd;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
};
const field = (root: ParentNode, label: string) => Array.from(root.querySelectorAll<HTMLInputElement>('input')).find((i) => (i.getAttribute('aria-label') || '').startsWith(label)) || null;

let hosts: HTMLElement[] = [];
let disposers: Array<() => void> = [];

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 6, 12, 0, 0) }); });
afterEach(() => {
  for (const d of disposers.splice(0)) d();
  for (const h of hosts.splice(0)) h.remove();
  (closeDialogCommand.handler as () => unknown)();
  // A menu a test looked at and left open goes with it.
  for (const m of Array.from(document.querySelectorAll('.context-menu'))) m.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  document.querySelectorAll('.px-toast, .parallx-toast').forEach((n) => n.remove());
  vi.useRealTimers();
});

/**
 * Study with a subject of two papers and (unless `plan: false`) a plan in the
 * record: Monday 4 January to the exam on Monday 1 February 2027, three
 * hours Monday to Thursday, two phases, and Study's own readings on today
 * and on next week's Tuesday.
 */
async function study({ plan = true } = {}) {
  const h = studyHarness(NAMES);
  const S = h.S; const T = S.__testables;
  const handlers = new Map<string, (...a: Any[]) => Any>();
  const opened: string[] = []; const toasts: Any[] = []; const messages: string[] = [];
  let pick: (items: Any[]) => Any = (items) => items[0];
  const ui = { ...createUiApi(), showUndoToast: (o: Any) => { toasts.push(o); return { dismiss() {} }; } };
  Object.assign(h.api, {
    ui,
    commands: {
      registerCommand(id: string, fn: (...a: Any[]) => Any) { handlers.set(id, fn); return { dispose: () => { handlers.delete(id); } }; },
      async executeCommand(id: string, ...args: Any[]) {
        if (id === closeDialogCommand.id) return (closeDialogCommand.handler as () => unknown)();
        const fn = handlers.get(id);
        if (!fn) throw new Error(`command '${id}' not found`);
        return fn(...args);
      },
      async getCommands() { return [...handlers.keys()]; },
    },
    window: { showQuickPick: async (items: Any[]) => pick(items), showInformationMessage: async (m: string) => { messages.push(m); return undefined; } },
    editors: { openEditors: [], openEditor: async (o: Any) => { opened.push(o.instanceId); }, focusEditor: async () => true },
  });
  installKitCommands({ executeCommand: (id: string, ...args: unknown[]) => h.api.commands.executeCommand(id, ...args) });
  const context = { subscriptions: [] as Any[] };
  S.registerHome(context);
  S.registerPlan(context);
  S.registerPapers(context);
  context.subscriptions.push(h.api.commands.registerCommand('study.newPlan', (arg: Any, more: Any) => S.stCmdNewPlan(arg, more)));
  disposers.push(() => { for (const d of context.subscriptions.splice(0)) d.dispose(); });

  h.sql.prepare("INSERT INTO st_subjects (id, name, created_at) VALUES (1, 'Exam 7', 1)").run();
  h.sql.prepare("INSERT INTO st_papers (id, subject_id, name, ord, guide_pages, created_at) VALUES (7, 1, 'Mack (1994)', 1, 30, 1), (8, 1, 'Clark (2003)', 2, 20, 1)").run();
  const ids: Record<string, number> = {};
  if (plan) {
    h.sql.prepare("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, 1, 'Spring', 1, '2027-01-04', '2027-02-01', 12, ?, 1)").run(JSON.stringify({ Mon: 3, Tue: 3, Wed: 3, Thu: 3 }));
    h.sql.prepare("INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (1, 'First Pass', 'Read', '2027-01-04', '2027-01-17', 50, 0), (1, 'Problem Drill', 'Problems', '2027-01-18', '2027-01-31', 0, 1)").run();
    const add = async (key: string, date: string, title: string, minutes: number, paperId = 7) => { ids[key] = (await T.stRecTaskAdd(1, date, { title, kind: 'read', paperId, minutes }, { by: 'study' })).id; };
    await add('today', TODAY, 'Mack (1994): read pages 1 to 10', 60);
    await add('today2', TODAY, 'Mack (1994): read pages 11 to 20', 60);
    await add('tue', '2027-01-12', 'Clark (2003): read pages 1 to 20', 120, 8);
  }
  const ctxOf = () => {
    const owned: Any[] = []; let gone = false;
    disposers.push(() => { gone = true; for (const d of owned.splice(0)) { try { d.dispose(); } catch { /* gone */ } } });
    return { add: (d: Any) => { owned.push(d); }, disposed: () => gone, rerender: () => {}, closeTab: async () => {} };
  };
  const mount = async (view: 'plan' | 'home' | 'papers', planId = 0) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    hosts.push(host);
    // Each pane is a surface of its own, as an editor's tab is in the app.
    const surface = createSurface(host, { id: 'study.test.pane', owner: 'test', instance: String(hosts.length), label: 'Study' });
    disposers.push(() => surface.dispose());
    if (view === 'papers') await S.renderPapers(host, { view, subjectId: 1 }, ctxOf());
    else await (view === 'plan' ? S.renderPlan : S.renderHome)(host, { view, planId }, ctxOf());
    return host;
  };
  const exec = (id: string, ...args: Any[]) => h.api.commands.executeCommand(id, ...args);
  const tasks = () => h.all('SELECT id, date, ord, placed_by, pinned, carried_from, title FROM st_tasks ORDER BY id');
  return { ...h, S, T, ids, opened, toasts, messages, mount, exec, tasks, setPick: (fn: (items: Any[]) => Any) => { pick = fn; } };
}

// This week's button is named "Week n, this week" (round two: the current week said to a screen reader).
const weekButtons = (host: HTMLElement) => buttons(host, /^Week \d+(, this week)?$/);
const days = (host: HTMLElement) => Array.from(host.querySelectorAll<HTMLElement>('.px-day-strip__day'));
const day = (host: HTMLElement, date: string) => days(host).find((d) => d.dataset.value === date)!;
// The menus (drawn again 2026-12-31): the page's More Actions, the day's, a break's.
const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('.context-menu [role^="menuitem"]'));
const choose = async (button: HTMLElement | null | undefined, name: string) => {
  button!.click();
  const item = await waitFor(() => menuItems().find((i) => text(i) === name), `${name} in the menu`);
  item.click();
};
const pageMore = (host: HTMLElement) => host.querySelector<HTMLElement>('.st-home__side [aria-label="More Actions"]');
const dayMore = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-px-id="study.plan.day.more"]');
const breakRow = (host: HTMLElement, name: string) => Array.from(host.querySelectorAll<HTMLElement>('.st-plan__break')).find((x) => text(x).includes(name));
const rowTitles = (host: HTMLElement) => Array.from(host.querySelectorAll('.st-home__task')).map((r) => r.getAttribute('data-name'));

describe('Plan', () => {
  it('lists the weeks to the exam, this week open: its seven days with their hours or off, today said in words, and each week\'s phases and hours', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    expect(weekButtons(host).map((b) => [text(b), b.getAttribute('aria-expanded')])).toEqual([['Week 1', 'true'], ['Week 2', 'false'], ['Week 3', 'false'], ['Week 4', 'false'], ['Week 5', 'false']]);
    // Each week's button names the block it opens.
    for (const b of weekButtons(host)) expect(host.querySelector(`#${b.getAttribute('aria-controls')}`)).not.toBeNull();
    expect(days(host).map((d) => d.getAttribute('aria-label'))).toEqual([
      'Monday 4 January, 3 h', 'Tuesday 5 January, 3 h', 'Wednesday 6 January, today, 3 h, Mack (1994)', 'Thursday 7 January, 3 h', 'Friday 8 January, off', 'Saturday 9 January, off', 'Sunday 10 January, off',
    ]);
    // Today is said in the day's words; which day is pressed says which is shown, and only that.
    expect(days(host).filter((d) => d.getAttribute('aria-pressed') === 'true').map((d) => d.dataset.value)).toEqual([TODAY]);
    // Round two: today is marked by the strip itself (aria-current="date", its name underlined), not only in words.
    expect(days(host).filter((d) => d.getAttribute('aria-current') === 'date').map((d) => d.dataset.value)).toEqual([TODAY]);
    expect(day(host, TODAY).classList.contains('px-day-strip__day--today')).toBe(true);
    const heads = Array.from(host.querySelectorAll('.st-plan__weekhead')).map(parts);
    // 12 h a week; two hours of work this week, two next week.
    // Round two: a week names its papers, this week reads done of planned, and its work against its hours from today on.
    expect(heads[0]).toBe('Week 1 4 to 10 January First Pass 0 of 12 h');
    expect(heads[1]).toBe('Week 2 11 to 17 January First Pass 12 h');
    expect(heads[2]).toBe('Week 3 18 to 24 January Problem Drill 12 h');
    expect(heads[4]).toBe('Week 5 1 to 7 February Exam on 1 February');
    // Each fact once: nothing of hours to spare, no list of papers, no empty Time off.
    expect(text(host)).not.toMatch(/to spare|not ticked|Time off|The whole plan/);
    expect(text(host.querySelector('.px-page-header__subtitle'))).toBe('26 days to go');
    expect(button(host, 'Add Task')).not.toBeNull();
    pageMore(host)!.click();
    await waitFor(() => menuItems().length, 'the menu');
    expect(menuItems().map(text)).toEqual(['Replan…', 'Add Phase…', 'Add Time Off…', 'Plan Settings…', 'Save Plan File…', 'New Plan…']);
  });

  it('shows one day at a time under its week: today to begin with, another when it is pressed, in a region named for it', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    const region = () => host.querySelector<HTMLElement>('.st-plan__day')!;
    expect(region().getAttribute('aria-label')).toBe('Wednesday 6 January');
    expect(rowTitles(host)).toEqual(['Mack (1994): read pages 1 to 10', 'Mack (1994): read pages 11 to 20']);
    weekButtons(host)[1].click();
    await waitFor(() => day(host, '2027-01-12'), 'week 2 open');
    expect(weekButtons(host)[1].getAttribute('aria-expanded')).toBe('true');
    day(host, '2027-01-12').click();
    await waitFor(() => rowTitles(host)[0] === 'Clark (2003): read pages 1 to 20', 'Tuesday\'s task');
    expect(region().getAttribute('aria-label')).toBe('Tuesday 12 January');
    expect(rowTitles(host)).toEqual(['Clark (2003): read pages 1 to 20']);
    expect(region().closest('.st-plan__week')).toBe(weekButtons(host)[1].closest('.st-plan__week'));
    expect(days(host).filter((d) => d.getAttribute('aria-pressed') === 'true').map((d) => d.dataset.value)).toEqual(['2027-01-12']);
  });

  it('a day\'s hours set, and Day Off, are his: written to the day, pinned, and no task moves', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    const before = s.tasks();
    await choose(dayMore(host), 'Change Hours…');
    const hours = field(await waitFor(dialog, 'the dialog'), 'Hours for this day')!;
    expect(hours.value).toBe('3');
    typeIn(hours, '5');
    enter(hours);
    await waitFor(() => s.one('SELECT hours, off, pinned FROM st_plan_days WHERE plan_id = 1 AND date = ?', TODAY), 'the day written');
    expect(s.one('SELECT hours, off, pinned FROM st_plan_days WHERE plan_id = 1 AND date = ?', TODAY)).toEqual({ hours: 5, off: 0, pinned: 1 });
    await waitFor(() => day(host, TODAY).getAttribute('aria-label')!.includes('5 h'), 'the day saying 5 h');
    // 14 h in the week now, two of work.
    // Round two: this week reads done of planned.
    expect(parts(host.querySelector('.st-plan__weekhead'))).toContain('0 of 14 h');
    expect(dialog()).toBeNull();
    await choose(dayMore(host), 'Day Off');
    await waitFor(() => s.one('SELECT off FROM st_plan_days WHERE plan_id = 1 AND date = ?', TODAY).off === 1, 'the day off');
    await waitFor(() => /, off\b/.test(day(host, TODAY).getAttribute('aria-label')!), 'the day saying off');
    expect(day(host, TODAY).getAttribute('aria-label')).not.toContain('5 h');
    expect(s.one('SELECT pinned FROM st_plan_days WHERE plan_id = 1 AND date = ?', TODAY).pinned).toBe(1);
    dayMore(host)!.click();
    const off = await waitFor(() => menuItems().find((i) => text(i) === 'Day Off'), 'Day Off in the menu');
    expect(off.getAttribute('aria-checked')).toBe('true');
    off.click();
    await waitFor(() => day(host, TODAY).getAttribute('aria-label')!.includes('5 h'), 'the day with its hours back');
    expect(s.tasks()).toEqual(before);
  });

  it('Add Task on the day shown, and a task sent to another day, are his and pinned', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    button(host, 'Add Task')!.click();
    const title = await waitFor(() => field(host, 'Task title'), 'the form');
    typeIn(title, 'Zebra drill');
    typeIn(field(host, 'Minutes')!, '45');
    button(host, 'Add')!.click();
    await waitFor(() => s.tasks().length === 4, 'the task added');
    expect(s.one("SELECT date, placed_by, pinned, minutes_planned FROM st_tasks WHERE title = 'Zebra drill'")).toEqual({ date: TODAY, placed_by: 'user', pinned: 1, minutes_planned: 45 });
    await waitFor(() => rowTitles(host).includes('Zebra drill'), 'its row');
    // Move to… lists the days from today to the day before the exam, each with its weekday.
    let offered: Any[] = [];
    s.setPick((items) => { offered = items; return items.find((i: Any) => i.id === '2027-01-14'); });
    await s.exec('study.home.moveTask', s.ids.today);
    expect(offered[0].label).toBe('Tomorrow, Thursday 7 January');
    expect(offered.find((i: Any) => i.id === '2027-01-14').label).toBe('Thursday 14 January');
    expect(offered[offered.length - 1].id).toBe('2027-01-31');
    expect(s.one('SELECT date, placed_by, pinned FROM st_tasks WHERE id = ?', s.ids.today)).toEqual({ date: '2027-01-14', placed_by: 'user', pinned: 1 });
    await waitFor(() => !rowTitles(host).includes('Mack (1994): read pages 1 to 10'), 'the task gone from today');
  });

  it('a task dragged by its words onto a day is put there, his and pinned', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    const words = host.querySelector<HTMLElement>(`.st-home__task[data-task-id="${s.ids.today}"] .st-home__words`)!;
    const to = day(host, '2027-01-07');
    const at = document.elementFromPoint;
    (document as Any).elementFromPoint = () => to;
    try {
      words.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 60, clientY: 40 }));
      expect(to.classList.contains('st-drop')).toBe(true);
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 60, clientY: 40 }));
    } finally { (document as Any).elementFromPoint = at; }
    expect(to.classList.contains('st-drop')).toBe(false);
    await waitFor(() => s.one('SELECT date FROM st_tasks WHERE id = ?', s.ids.today).date === '2027-01-07', 'the task on Thursday');
    expect(s.one('SELECT placed_by, pinned FROM st_tasks WHERE id = ?', s.ids.today)).toEqual({ placed_by: 'user', pinned: 1 });
    // A press let go without a move puts nothing anywhere.
    const other = host.querySelector<HTMLElement>(`.st-home__task[data-task-id="${s.ids.today2}"] .st-home__words`)!;
    other.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 10, clientY: 10 }));
    await tick(20);
    expect(s.one('SELECT date, placed_by FROM st_tasks WHERE id = ?', s.ids.today2)).toEqual({ date: TODAY, placed_by: 'study' });
  });

  it('a paper put on a day names the day\'s paper, pinned, and brings a task of it there as his', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    let offered: Any[] = [];
    s.setPick((items) => { offered = items; return items.find((i: Any) => i.label === 'Clark (2003)'); });
    await choose(dayMore(host), 'Choose Paper…');
    await waitFor(() => s.one('SELECT paper_id, pinned FROM st_plan_days WHERE plan_id = 1 AND date = ?', TODAY), 'the paper on the day');
    expect(offered.map((i: Any) => i.label)).toEqual(['Mack (1994)', 'Clark (2003)']);
    expect(s.one('SELECT paper_id, pinned FROM st_plan_days WHERE plan_id = 1 AND date = ?', TODAY)).toEqual({ paper_id: 8, pinned: 1 });
    await waitFor(() => s.all("SELECT id FROM st_tasks WHERE paper_id = 8 AND date = ? AND placed_by = 'user' AND pinned = 1", TODAY).length > 0, 'a task of the paper on the day');
    await waitFor(() => day(host, TODAY).getAttribute('aria-label')!.includes('Clark (2003)'), 'the day naming the paper');
  });

  it('Add Break… refuses a break that ends before it starts, in words, and adds a good one; Remove takes it off', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    await choose(pageMore(host), 'Add Time Off…');
    const d = await waitFor(dialog, 'the dialog');
    expect(d.getAttribute('aria-modal')).toBe('true');
    typeIn(field(d, 'Name')!, 'Okapi trip');
    // Round two: the days are the kit's date fields, typed into as well as picked.
    typeDate(dateField(d, 'First day')!, '2027-01-13');
    typeDate(dateField(d, 'Last day')!, '2027-01-11');
    button(d, 'Add')!.click();
    await waitFor(() => text(d.querySelector('[role="alert"]')), 'the refusal');
    expect(text(d.querySelector('[role="alert"]'))).toBe('The last day is before the first.');
    expect(dateField(d, 'Last day')!.getAttribute('aria-invalid')).toBe('true');
    expect(s.all('SELECT id FROM st_plan_breaks')).toEqual([]);
    expect(dialog()).toBe(d);
    typeDate(dateField(d, 'First day')!, '2027-01-11');
    typeDate(dateField(d, 'Last day')!, '2027-01-13');
    // Round two: before anything is saved, the dialog shows where Study's task on those days would go.
    await waitFor(() => text(d.querySelector('[aria-label="Tasks the break would move"]')).includes('Clark (2003): read pages 1 to 20'), 'the preview of the moves');
    expect(text(d.querySelector('[aria-label="Tasks the break would move"]'))).not.toContain('Mack');
    expect(text(d.querySelector('.st-ask__previewwords'))).toMatch(/^One of Study's tasks goes to another day:/);
    expect(s.all('SELECT id FROM st_plan_breaks')).toEqual([]);
    button(d, 'Add')!.click();
    await waitFor(() => s.all('SELECT name, start_date, end_date, source FROM st_plan_breaks').length === 1, 'the break');
    expect(s.all('SELECT name, start_date, end_date, source FROM st_plan_breaks')).toEqual([{ name: 'Okapi trip', start_date: '2027-01-11', end_date: '2027-01-13', source: 'user' }]);
    expect(dialog()).toBeNull();
    const row = await waitFor(() => breakRow(host, 'Okapi trip'), 'the break listed');
    // A row at its dates, after the week it is in.
    expect(parts(row.querySelector('.st-plan__weekhead'))).toContain('Okapi trip 11 to 13 January Time off');
    expect(row.previousElementSibling).toBe(weekButtons(host)[1].closest('.st-plan__week'));
    // Its three days have no hours: 3 h left in week 2.
    await waitFor(() => parts(host.querySelectorAll('.st-plan__week:not(.st-plan__break) .st-plan__weekhead')[1]).endsWith(' 3 h'), 'the week\'s hours');
    // Round two: Study's task on those days went to a day of the plan with room, and is still Study's; Undo is offered.
    const moved = s.one('SELECT date, placed_by FROM st_tasks WHERE id = ?', s.ids.tue);
    expect(moved.placed_by).toBe('study');
    expect(moved.date < '2027-01-11' || moved.date > '2027-01-13').toBe(true);
    expect(s.toasts.map((x) => x.message)).toEqual(['Okapi trip: 11 to 13 January off; 1 task moved.']);
    await choose(row.querySelector('button'), 'Remove');
    await waitFor(() => s.all('SELECT id FROM st_plan_breaks').length === 0, 'the break removed');
    await waitFor(() => parts(host.querySelectorAll('.st-plan__weekhead')[1]).endsWith(' 12 h'), 'the week with its hours back');
  });

  it('a day off from the calendar wraps its parts whole in a narrow column: the calendar\'s name is words of its own, not the days\' unbreakable figure', async () => {
    const s = await study();
    await s.T.stRecPlanSet(1, { timeoffSource: 'leave' });
    const registry = createCalendarRegistry();
    registry.registerSource({
      id: 'cal', name: 'Cal',
      listBusy: async () => [{ id: 'trip', title: 'Christmas trip', startAt: new Date(2027, 0, 12).getTime(), endAt: new Date(2027, 0, 12, 23, 59).getTime(), allDay: true, calendarId: 'leave' }],
      listCalendars: async () => [{ id: 'leave', name: 'Kestrel Leave' }],
      putEntries: async () => {},
      onDidChange: () => ({ dispose() {} }),
    });
    s.S.stCalAttach(registry);
    disposers.push(() => s.S.stCalReset());
    await s.S.stCalRead();
    s.S.injectStyles();
    const host = await s.mount('plan', 1);
    const row = await waitFor(() => breakRow(host, 'Christmas trip'), 'the calendar\'s day off');
    expect(parts(row.querySelector('.st-plan__weekhead'))).toContain('Christmas trip 12 January Time off · From Kestrel Leave');
    // It is removed in the calendar; here its menu moves Study's task that is on it.
    row.querySelector<HTMLElement>('button')!.click();
    await waitFor(() => menuItems().length, 'the menu');
    expect(menuItems().map(text)).toEqual(['Move Its Tasks…']);
    // jsdom lays nothing out: what the page's rules declare is read from its style sheets. Every part wraps inside its own column.
    const declared = (el: Element, prop: string) => {
      let v = '';
      for (const sheet of Array.from(document.styleSheets)) for (const r of Array.from(sheet.cssRules) as CSSStyleRule[]) {
        if (r.selectorText && r.style && el.matches(r.selectorText) && r.style.getPropertyValue(prop)) v = r.style.getPropertyValue(prop);
      }
      return v;
    };
    for (const c of ['.st-plan__breakname', '.st-plan__weekdates', '.st-plan__weekphases']) {
      expect(declared(row.querySelector(c)!, 'overflow-wrap')).toBe('anywhere');
      expect(declared(row.querySelector(c)!, 'min-width')).toMatch(/^0(px)?$/);
      expect(declared(row.querySelector(c)!, 'white-space')).not.toBe('nowrap');
    }
  });

  it('Replan… shows what would move and changes nothing until confirmed; Undo puts every task back exactly', async () => {
    const s = await study();
    // Today takes far more than its three hours: Study's second reading has to go on.
    const big = await s.T.stRecTaskAdd(1, TODAY, { title: 'Long mock', kind: 'other', minutes: 170 });
    const host = await s.mount('plan', 1);
    const before = s.tasks();
    await choose(pageMore(host), 'Replan…');
    const d = await waitFor(dialog, 'the preview');
    const moves = Array.from(d.querySelectorAll('.st-plan__move')).map(parts);
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) expect(m).toMatch(/^Mack \(1994\): read pages \d+ to \d+ From Wednesday 6 January to (Thursday 7|Monday 11|Tuesday 12) January$/);
    expect(text(d)).toContain('Nothing you placed, pinned or ticked moves');
    // Open, and closed without confirming: nothing changed, nothing kept for Undo.
    expect(s.tasks()).toEqual(before);
    await s.exec(closeDialogCommand.id);
    expect(dialog()).toBeNull();
    expect(s.tasks()).toEqual(before);
    expect(s.all('SELECT plan_id FROM st_plan_undo')).toEqual([]);
    await choose(pageMore(host), 'Replan…');
    const d2 = await waitFor(dialog, 'the preview again');
    button(d2, 'Replan')!.click();
    await waitFor(() => s.all('SELECT plan_id FROM st_plan_undo').length === 1, 'the replan done');
    expect(dialog()).toBeNull();
    const after = s.tasks();
    const moved = after.filter((t, i) => t.date !== before[i].date);
    expect(moved.length).toBe(moves.length);
    // Only Study's own tasks moved, and they are still Study's; his stayed.
    for (const t of moved) expect([t.placed_by, t.pinned, t.date > TODAY]).toEqual(['study', 0, true]);
    expect(after.find((t) => t.id === big.id)).toEqual(before.find((t) => t.id === big.id));
    expect(after.length).toBe(before.length);
    // Undo is offered in a notice, and puts every task back as it was.
    await waitFor(() => s.toasts.length === 1, 'Undo offered');
    expect(s.toasts[0].message).toBe(`${moved.length} ${moved.length === 1 ? 'task' : 'tasks'} moved.`);
    await s.toasts[0].undo();
    expect(s.all('SELECT plan_id FROM st_plan_undo')).toEqual([]);
    expect(s.tasks()).toEqual(before);
    await tick(20);
    pageMore(host)!.click();
    await waitFor(() => menuItems().length, 'the menu');
    expect(menuItems().map(text).filter((x) => /^Undo/.test(x))).toEqual([]);
  });

  it('Undo is still offered on a Plan drawn afresh (the app closed and opened)', async () => {
    const s = await study();
    await s.T.stRecTaskAdd(1, TODAY, { title: 'Long mock', kind: 'other', minutes: 170 });
    const before = s.tasks();
    expect(await s.T.stRecReplanApply(1, TODAY)).toBeGreaterThan(0);
    const host = await s.mount('plan', 1);
    await choose(pageMore(host), 'Undo Last Replan');
    await waitFor(() => s.all('SELECT plan_id FROM st_plan_undo').length === 0, 'the undo done');
    expect(s.tasks()).toEqual(before);
  });

  it('with no plan it says so and offers New Plan…', async () => {
    const s = await study({ plan: false });
    const host = await s.mount('plan', 0);
    expect(text(host.querySelector('.st-home__emptywords'))).toMatch(/^No plan yet\./);
    expect(nameOf(button(host, 'New Plan…')!)).toBe('New Plan…');
    expect(weekButtons(host)).toEqual([]);
  });
});

describe('New Plan…', () => {
  it('asks the name, the exam date, the start and the hours of each weekday; refuses an exam on or before the start; Create makes the plan in the record and no canvas page', async () => {
    const s = await study({ plan: false });
    const host = await s.mount('plan', 0);
    s.S.stNewPlanAsk({ id: 1, name: 'Exam 7' });
    const d = await waitFor(dialog, 'the dialog');
    // Round two: the exam and the start are the kit's date fields (the exam empty until chosen, the start today).
    expect(['Name', 'Monday hours', 'Tuesday hours', 'Wednesday hours', 'Thursday hours', 'Friday hours', 'Saturday hours', 'Sunday hours'].map((l) => !!field(d, l))).toEqual(Array(8).fill(true));
    expect(dateField(d, 'Exam date')!.getAttribute('aria-label')).toBe('Exam date, none chosen');
    // The date's words follow the machine's locale; that a day is chosen, and its year, do not.
    expect(dateField(d, 'First day')!.getAttribute('aria-label')).not.toContain('none chosen');
    expect(dateField(d, 'First day')!.getAttribute('aria-label')).toContain('2027');
    typeIn(field(d, 'Name')!, 'Summer Sitting');
    typeDate(dateField(d, 'Exam date')!, TODAY);
    for (const [label, hours] of [['Monday', '2'], ['Tuesday', '2'], ['Saturday', '3']]) typeIn(field(d, `${label} hours`)!, hours);
    button(d, 'Create')!.click();
    await waitFor(() => text(d.querySelector('[role="alert"]')), 'the refusal');
    expect(text(d.querySelector('[role="alert"]'))).toBe('The exam date must be after the start date.');
    expect(dateField(d, 'Exam date')!.getAttribute('aria-invalid')).toBe('true');
    expect(s.all('SELECT id FROM st_plans')).toEqual([]);
    const writes = s.writes.length;
    typeDate(dateField(d, 'Exam date')!, '2027-02-15');
    // No phase is made for him: with none it is said, and Suggest gives some to begin from.
    button(d, 'Create')!.click(); await waitFor(() => /^Add a phase/.test(text(d.querySelector('[role="alert"]'))), 'no phase'); expect(s.all('SELECT id FROM st_plans')).toEqual([]);
    button(d, 'Suggest')!.click(); await waitFor(() => field(d, 'Phase 1'), 'phases');
    button(d, 'Create')!.click();
    // The plan's row is written first, its phases and tasks together after it.
    await waitFor(() => s.all('SELECT id FROM st_plan_phases').length > 0, 'the plan and its phases');
    const made = s.one('SELECT * FROM st_plans');
    expect([made.subject_id, made.name, made.start_date, made.exam_date, made.hours_week, JSON.parse(made.study_days_json), made.page_id, made.plan_db, made.days_db]).toEqual([1, 'Summer Sitting', TODAY, '2027-02-15', 7, { Mon: 2, Tue: 2, Sat: 3 }, '', '', '']);
    expect(made.imported_at).toBeGreaterThan(0);
    // Nothing went through the canvas's door.
    expect(s.writes.slice(writes)).toEqual([]);
    // Its phases run one after another from the start to the day before the exam.
    const phases = s.all('SELECT name, start_date, end_date FROM st_plan_phases WHERE plan_id = ? ORDER BY ord', made.id);
    expect([phases[0].start_date, phases[phases.length - 1].end_date]).toEqual([TODAY, '2027-02-14']);
    // The first paper's guide is read once, in order; every task is Study's, on a day with hours.
    const reads = s.all("SELECT date, target_from, target_to FROM st_tasks WHERE plan_id = ? AND kind = 'read' AND target_tag = '' AND paper_id = 7 ORDER BY date, ord", made.id);
    let next = 1;
    for (const r of reads) { expect(r.target_from).toBe(next); next = r.target_to + 1; }
    expect(next).toBe(31);
    const laid = s.all('SELECT date, placed_by, pinned FROM st_tasks WHERE plan_id = ?', made.id);
    expect(laid.length).toBeGreaterThan(0);
    for (const t of laid) expect([t.placed_by, t.pinned, ['Mon', 'Tue', 'Sat'].includes(s.T.stPlanWeekday(t.date)), t.date >= TODAY && t.date < '2027-02-15']).toEqual(['study', 0, true, true]);
    // The dialog is gone, Plan is asked for on the new plan, and the page that said "No plan yet" now lists its weeks.
    expect(dialog()).toBeNull();
    expect(s.opened).toEqual([`plan-${made.id}`]);
    await waitFor(() => weekButtons(host).length === 7, 'the weeks of the new plan');
  });

  it('given the answers, makes the plan without the dialog; the older personal and work hours of a day are added up', async () => {
    const s = await study({ plan: false });
    expect(s.T.stNewPlanWeekOf({ personal: { Mon: 2, Sat: 4 }, work: { Mon: 1, Fri: 2 } })).toEqual({ Mon: 3, Fri: 2, Sat: 4 });
    expect(s.T.stNewPlanWeekOf({ studyDays: { Tue: 2, Wed: 0 } })).toEqual({ Tue: 2 });
    const id = await s.exec('study.newPlan', { subjectId: 1, name: 'Direct', start: TODAY, exam: '2027-02-01', studyDays: { Mon: 3, Thu: 3 } });
    expect(s.one('SELECT name, start_date, exam_date, page_id FROM st_plans WHERE id = ?', id)).toEqual({ name: 'Direct', start_date: TODAY, exam_date: '2027-02-01', page_id: '' });
    expect(dialog()).toBeNull();
    // An exam on or before the start makes nothing.
    expect(await s.exec('study.newPlan', { subjectId: 1, name: 'Wrong', start: TODAY, exam: TODAY, studyDays: { Mon: 3 } })).toBeNull();
    expect(s.all('SELECT id FROM st_plans').length).toBe(1);
  });
});

describe('Home, with Plan beside it', () => {
  it('says nothing of the week to spare (Plan does), and Plan is one press away', async () => {
    const s = await study();
    const host = await s.mount('home', 1);
    expect(text(host)).not.toMatch(/to spare|not ticked|Drag a task/);
    // Replan… is in its More Actions, not on the page.
    expect(button(host, 'Replan…')).toBeNull();
    expect(nameOf(button(host, 'Plan')!)).toBe('Plan');
    button(host, 'Plan')!.click();
    await waitFor(() => s.opened.length === 1, 'Plan asked for');
    expect(s.opened).toEqual(['plan-1']);
  });

  it('two panes are two lists: a row\'s minutes open in the pane its button is in, and Add Task goes to the plan of its own pane', async () => {
    const s = await study();
    s.sql.prepare("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (2, 1, 'Autumn', 2, '2027-01-04', '2027-03-01', 6, ?, 1)").run(JSON.stringify({ Wed: 3, Thu: 3 }));
    const other = await s.T.stRecTaskAdd(2, TODAY, { title: 'Autumn reading', kind: 'read', minutes: 30 }, { by: 'study' });
    const a = await s.mount('home', 1);
    const b = await s.mount('home', 2);
    expect(rowTitles(a)).toEqual(['Mack (1994): read pages 1 to 10', 'Mack (1994): read pages 11 to 20']);
    expect(rowTitles(b)).toEqual(['Autumn reading']);
    // The minutes button of a row of the first pane, pressed after the second pane was made: the field opens in the first.
    button(a.querySelector(`.st-home__task[data-task-id="${s.ids.today}"]`)!, /^60 min/)!.click();
    await waitFor(() => field(a, 'Minutes for Mack (1994): read pages 1 to 10'), 'the field in its own pane');
    expect(b.querySelector('.px-number-field')).toBeNull();
    // Named by nothing (the keys, the assistant): the pane that lists the task.
    await s.exec('study.home.taskMinutes', other.id);
    await waitFor(() => field(b, 'Minutes for Autumn reading'), 'the field in the pane that lists it');
    // Add Task from each pane's own button lands on that pane's plan.
    button(a, 'Add Task')!.click();
    typeIn(await waitFor(() => field(a, 'Task title'), 'the form in the first pane'), 'For Spring');
    button(a, 'Add')!.click();
    await waitFor(() => s.one("SELECT plan_id FROM st_tasks WHERE title = 'For Spring'"), 'the task');
    expect(s.one("SELECT plan_id FROM st_tasks WHERE title = 'For Spring'").plan_id).toBe(1);
    button(b, 'Add Task')!.click();
    typeIn(await waitFor(() => field(b, 'Task title'), 'the form in the second pane'), 'For Autumn');
    button(b, 'Add')!.click();
    await waitFor(() => s.one("SELECT plan_id FROM st_tasks WHERE title = 'For Autumn'"), 'the task');
    expect(s.one("SELECT plan_id FROM st_tasks WHERE title = 'For Autumn'").plan_id).toBe(2);
  });

  it('a minutes field open and untouched outlives the list drawn again, the keys still in it; the focus never falls to the page', async () => {
    const s = await study();
    const host = await s.mount('home', 1);
    button(host.querySelector(`.st-home__task[data-task-id="${s.ids.today}"]`)!, /^60 min/)!.click();
    const first = await waitFor(() => field(host, 'Minutes for Mack (1994): read pages 1 to 10'), 'the field');
    expect(document.activeElement).toBe(first);
    // Another row is ticked elsewhere (a tool's report, the assistant): the list is drawn again.
    await s.T.stRecTaskToggle(s.ids.today2);
    await waitFor(() => host.querySelector(`.st-home__task[data-task-id="${s.ids.today2}"]`)!.classList.contains('st-home__task--done'), 'the list drawn again');
    const again = field(host, 'Minutes for Mack (1994): read pages 1 to 10');
    expect(again).not.toBeNull();
    expect(again).not.toBe(first);
    expect(document.activeElement).toBe(again);
    expect(again!.value).toBe('60');
    // The row it was open on goes (moved to another day): the keys land on a control of the day, not on the page.
    await s.T.stRecTaskMove(s.ids.today, '2027-01-07');
    await waitFor(() => !host.querySelector(`.st-home__task[data-task-id="${s.ids.today}"]`), 'the row gone');
    expect(document.activeElement).not.toBe(document.body);
    expect(host.querySelector('.st-home__day')!.contains(document.activeElement)).toBe(true);
  });
});

/** What a page has said to a screen reader last (its standing live region). */
const said = (host: HTMLElement) => text(host.querySelector('.st-sr[role="status"]'));

describe('Round two: one header, his own told apart, refusals and moves said', () => {
  it('Home, Plan and Papers share one header whose views are a set: the one shown is current, the arrow keys walk them, Plan reaches Home', async () => {
    const s = await study();
    const home = await s.mount('home', 1);
    const plan = await s.mount('plan', 1);
    for (const [host, current] of [[home, 'Home'], [plan, 'Plan']] as const) {
      const nav = host.querySelector<HTMLElement>('[role="navigation"][aria-label="Study views"]')!;
      expect(nav).not.toBeNull();
      const views = Array.from(nav.querySelectorAll<HTMLElement>('button'));
      expect(views.map(text)).toEqual(['Home', 'Plan', 'Papers', 'Questions', 'Progress']);
      expect(views.filter((b) => b.getAttribute('aria-current') === 'page').map(text)).toEqual([current]);
      // The same header: the subject, one line under it; the views and the actions (⋯) one group beside it, none of them inside the title block.
      const titleBlock = host.querySelector<HTMLElement>('.px-page-header')!;
      expect(text(titleBlock.querySelector('.px-page-header__title'))).toBe('Exam 7');
      expect(text(titleBlock.querySelector('.px-page-header__subtitle'))).toBe(current === 'Home' ? '26 days to go · Week 1 of 5 · First Pass' : '26 days to go');
      expect(titleBlock.querySelector('button, [role="navigation"]')).toBeNull();
      const side = host.querySelector<HTMLElement>('.st-home__head > .st-home__side')!;
      expect(side.contains(nav)).toBe(true);
      expect(side.querySelector('[aria-label="More Actions"]')).not.toBeNull();
      views[0].focus();
      views[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(views[1]);
      views[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(views[2]);
      // From the last, round to the first.
      const lastView = views[views.length - 1];
      lastView.focus();
      lastView.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(views[0]);
    }
    // Home's way to Plan has an id of its own.
    expect(home.querySelector('[data-px-id="study.view.plan"]')).not.toBeNull();
    const asked: Any[] = [];
    s.api.commands.registerCommand('study.openHome', (...a: Any[]) => { asked.push(a); });
    button(plan.querySelector('[aria-label="Study views"]')!, 'Home')!.click();
    await waitFor(() => asked.length === 1, 'Home asked for');
    expect(asked[0]).toEqual([1]);
  });

  it('a task he placed is a row like any other, and how it moves is not explained on the page', async () => {
    const s = await study();
    s.sql.prepare("UPDATE st_tasks SET placed_by = 'user' WHERE id = ?").run(s.ids.today2);
    const host = await s.mount('home', 1);
    const row = (id: number) => host.querySelector<HTMLElement>(`.st-home__task[data-task-id="${id}"]`)!;
    await waitFor(() => row(s.ids.today2), 'the rows');
    expect(nameOf(row(s.ids.today2).querySelector('.st-home__tick')!)).toBe('Mack (1994): read pages 11 to 20');
    expect(text(row(s.ids.today2))).not.toContain('Yours');
    expect(nameOf(row(s.ids.today).querySelector('.st-home__tick')!)).toBe('Mack (1994): read pages 1 to 10');
    expect(row(s.ids.today).querySelector('.st-home__words')!.hasAttribute('title')).toBe(false);
    expect(text(host)).not.toContain('Drag a task');
  });

  it('a move to a day that cannot take work is refused in words and moves nothing; a move is said, and the keys go to the row\'s neighbour', async () => {
    const s = await study();
    const host = await s.mount('home', 1);
    await waitFor(() => host.querySelector(`[data-st-key="tick:${s.ids.today}"]`), 'the rows');
    const before = s.tasks();
    for (const [to, words] of [['2027-02-01', 'is the exam day'], ['2027-02-03', 'is after the exam'], ['2027-01-05', 'has gone by'], ['2027-01-02', 'is before the plan starts']]) {
      expect(await s.exec('study.home.moveTask', s.ids.today, to)).toBe(false);
      expect(s.messages[s.messages.length - 1]).toContain(words);
      await waitFor(() => said(host).includes(words), `"${words}" said`);
    }
    expect(s.tasks()).toEqual(before);
    host.querySelector<HTMLElement>(`[data-st-key="tick:${s.ids.today}"]`)!.focus();
    expect(await s.exec('study.home.moveTask', s.ids.today, 'tomorrow')).toBe(true);
    await waitFor(() => said(host) === 'Moved Mack (1994): read pages 1 to 10 to Thursday 7 January.', 'the move said');
    await waitFor(() => !host.querySelector(`[data-st-key="tick:${s.ids.today}"]`), 'the row gone from today');
    expect(s.toasts.map((t) => t.message)).toEqual(['Moved to Tomorrow']);
    expect(document.activeElement).toBe(host.querySelector(`[data-st-key="tick:${s.ids.today2}"]`));
    // Undo: the day, the place in it, and Study's own placing, as if it had not been moved.
    await s.toasts[0].undo();
    const plain = (list: Any[]) => list.map(({ updated_at: _u, ...t }) => t);
    expect(plain(s.tasks())).toEqual(plain(before));
  });

  it('a day outside the plan takes no hours, no day off and no paper: each refused in words', async () => {
    const s = await study();
    for (const arg of [{ planId: 1, date: '2027-02-01', hours: 4 }, { planId: 1, date: '2027-02-01', off: true }, { planId: 1, date: '2027-01-02', hours: 2 }]) {
      expect(await s.exec('study.plan.setDay', arg)).toBe(false);
    }
    expect(s.messages.filter((m) => /exam day|before the plan starts/.test(m)).length).toBe(3);
    expect(s.all('SELECT date FROM st_plan_days')).toEqual([]);
    const pinned = await s.exec('study.plan.pinPaper', { planId: 1, date: '2027-02-01', paperId: 7 });
    expect(pinned.refused).toContain('is the exam day');
    expect(s.all('SELECT date FROM st_plan_days')).toEqual([]);
    // Plan's own day card on the exam's day has no hours, Day off or paper to set.
    const host = await s.mount('plan', 1);
    weekButtons(host)[4].click();
    await waitFor(() => day(host, '2027-02-01'), 'the exam week open');
    day(host, '2027-02-01').click();
    await waitFor(() => host.querySelector('.st-plan__day')!.getAttribute('aria-label') === 'Monday 1 February', 'the exam day shown');
    expect(dayMore(host)).toBeNull();
    expect(button(host, 'Add Task')).toBeNull();
    expect(await s.exec('study.plan.changeHours', { planId: 1, date: '2027-02-01' })).toBe(false);
    expect(dialog()).toBeNull();
    expect(text(host.querySelector('.st-plan__day'))).toContain('The exam.');
  });

  it('Plan Settings changes nothing until Save; then the exam, the hours and the phases are as the form says, in one step that Undo takes back', async () => {
    const s = await study();
    const host = await s.mount('plan', 1); const before = s.tasks(); const phases = () => s.all('SELECT name, start_date, end_date FROM st_plan_phases ORDER BY ord');
    await choose(pageMore(host), 'Plan Settings…');
    const d = await waitFor(dialog, 'Plan Settings');
    // The work of phases with none of their own is in the plan's count, not put away.
    await waitFor(() => /h to study, \d+(\.\d+)? h to spare\./.test(text(d.querySelector('.st-ask__previewwords'))), 'the hours to spare');
    expect(await s.exec('study.plan.setExam', { planId: 1, exam: '2027-01-02' })).toBe(false);
    expect(s.messages[s.messages.length - 1]).toContain('must be after the plan starts');
    typeIn(field(d, 'Friday hours')!, '2'); await tick(200);
    expect(JSON.parse(s.one('SELECT study_days_json FROM st_plans WHERE id = 1').study_days_json)).toEqual({ Mon: 3, Tue: 3, Wed: 3, Thu: 3 }); expect(s.tasks()).toEqual(before);
    // The two he has are there by name; one of his own is added.
    expect(field(d, 'Phase 1')!.value).toBe('First Pass'); button(d, 'Phase')!.click(); await waitFor(() => field(d, 'Phase 3'), 'a third phase'); button(d, 'Save')!.click();
    await waitFor(() => text(d.querySelector('[role="alert"]')), 'the refusal'); expect(dialog()).toBe(d); expect(s.tasks()).toEqual(before);
    typeIn(field(d, 'Phase 3')!, 'Cookbook'); typeDate(dateField(d, 'Phase 3: first day')!, '2027-01-28'); typeDate(dateField(d, 'Phase 3: last day')!, '2027-01-31');
    s.setPick((items: Any[]) => items.filter((i) => i.id === 'read|')); button(d, 'Work in Phase 3: none yet')!.click(); await waitFor(() => button(d, 'Work in Phase 3: Guides'), 'its work'); button(d, 'Save')!.click();
    await waitFor(() => !dialog(), 'the plan saved');
    expect(JSON.parse(s.one('SELECT study_days_json FROM st_plans WHERE id = 1').study_days_json)).toEqual({ Mon: 3, Tue: 3, Wed: 3, Thu: 3, Fri: 2 }); expect(phases().map((p) => p.name)).toEqual(['First Pass', 'Problem Drill', 'Cookbook']);
    await s.toasts[s.toasts.length - 1].undo(); expect(phases().map((p) => p.name)).toEqual(['First Pass', 'Problem Drill']); expect(s.tasks()).toEqual(before);
  });

  it('Plan Settings shows a day of the week with no hours as 0, not an empty box', async () => {
    const s = await study();
    await s.mount('plan', 1);
    await s.exec('study.plan.settings', { planId: 1 });
    const settings = await waitFor(dialog, 'Plan Settings');
    await waitFor(() => field(settings, 'Monday hours')!.value === '3', 'the week shown');
    expect([field(settings, 'Sunday hours')!.value, field(settings, 'Friday hours')!.value]).toEqual(['0', '0']);
  });

  it('Replan… on a week over with his own work says, in words, that it stays over and why', async () => {
    const s = await study();
    // His 15 h on Thursday the 14th (3 h): week 2 holds 17 h of work in 12 h.
    await s.T.stRecTaskAdd(1, '2027-01-14', { title: 'Zebra drill', kind: 'other', minutes: 900 });
    const host = await s.mount('plan', 1);
    await choose(pageMore(host), 'Replan…');
    const d = await waitFor(dialog, 'the preview');
    expect(text(d)).toContain('Week 2 (11 to 17 January) stays 5 h over: the days over their hours hold your own work (added, moved or pinned), which Replan never moves.');
  });

  it('Replan… names one task as one of its tasks', async () => {
    const s = await study();
    await s.T.stRecTaskAdd(1, TODAY, { title: 'Long mock', kind: 'other', minutes: 120 });
    const host = await s.mount('plan', 1);
    await choose(pageMore(host), 'Replan…');
    const d = await waitFor(dialog, 'the preview');
    expect(d.querySelectorAll('.st-plan__move').length).toBe(1);
    expect(text(d)).toContain('Study would move one of its own tasks to days of the plan that have room');
  });

  it('a right-click on a day opens its menu, the day shown staying as it is; its hours are typed in a dialog that refuses what is no day', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    day(host, '2027-01-07').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 40, clientY: 40 }));
    const item = await waitFor(() => menuItems().find((i) => text(i) === 'Change Hours…'), 'the menu');
    expect(host.querySelector('.st-plan__day')!.getAttribute('aria-label')).toBe('Wednesday 6 January');
    item.click();
    const d = await waitFor(dialog, 'the dialog');
    expect(text(d)).toContain('Hours on Thursday 7 January');
    typeIn(field(d, 'Hours for this day')!, '');
    button(d, 'Save')!.click();
    await waitFor(() => text(d.querySelector('[role="alert"]')) === 'Give the hours of the day, from 0 to 24.', 'the refusal');
    expect(s.all('SELECT date FROM st_plan_days')).toEqual([]);
    typeIn(field(d, 'Hours for this day')!, '1.5');
    button(d, 'Save')!.click();
    await waitFor(() => s.one("SELECT hours FROM st_plan_days WHERE date = '2027-01-07'"), 'the hours written');
    expect(s.one("SELECT hours, pinned FROM st_plan_days WHERE date = '2027-01-07'")).toEqual({ hours: 1.5, pinned: 1 });
    expect(dialog()).toBeNull();
  });

  it('Replan… started from Home offers Undo where he is, though a Plan tab of the plan is open behind', async () => {
    const s = await study();
    const plan = await s.mount('plan', 1);
    plan.hidden = true;
    const home = await s.mount('home', 1);
    await s.T.stRecTaskAdd(1, TODAY, { title: 'Long mock', kind: 'other', minutes: 1200 });
    // As Home's More Actions asks for it.
    home.querySelector<HTMLElement>('button')!.focus();
    void s.exec('study.plan.replan', { planId: 1, from: 'home' });
    const d = await waitFor(dialog, 'the preview');
    button(d, 'Replan')!.click();
    await waitFor(() => s.toasts.length === 1, 'Undo offered');
    expect(s.toasts[0].message).toMatch(/moved/);
    await s.toasts[0].undo();
    expect(s.one('SELECT label FROM st_plan_undo WHERE plan_id = 1')).toBeUndefined();
  });

  it('Add Break… pressed twice adds one break', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    await choose(pageMore(host), 'Add Time Off…');
    const d = await waitFor(dialog, 'the dialog');
    typeIn(field(d, 'Name')!, 'Okapi trip');
    typeDate(dateField(d, 'First day')!, '2027-01-18');
    typeDate(dateField(d, 'Last day')!, '2027-01-19');
    button(d, 'Add')!.click();
    button(d, 'Add')!.click();
    await waitFor(() => dialog() === null, 'the dialog closed');
    await tick(20);
    expect(s.all('SELECT name FROM st_plan_breaks')).toEqual([{ name: 'Okapi trip' }]);
  });

  it('a break removed is said and can be put back', async () => {
    const s = await study();
    s.sql.prepare("INSERT INTO st_plan_breaks (id, plan_id, name, start_date, end_date, source, source_ref) VALUES (5, 1, 'Okapi trip', '2027-01-18', '2027-01-19', 'user', '')").run();
    const host = await s.mount('plan', 1);
    const row = await waitFor(() => breakRow(host, 'Okapi trip'), 'the break listed');
    await choose(row.querySelector('button'), 'Remove');
    await waitFor(() => s.toasts.length === 1, 'Undo offered');
    expect(s.all('SELECT id FROM st_plan_breaks')).toEqual([]);
    await waitFor(() => said(host).startsWith('Okapi trip removed'), 'the removal said');
    await waitFor(() => !breakRow(host, 'Okapi trip'), 'the break gone');
    await s.toasts[0].undo();
    expect(s.all('SELECT id, name, start_date, end_date FROM st_plan_breaks')).toEqual([{ id: 5, name: 'Okapi trip', start_date: '2027-01-18', end_date: '2027-01-19' }]);
  });
});

describe('Round two: the companion', () => {
  it('Study\'s exam expectation is told of a change to the record (a plan\'s exam date), not only of Study\'s data', async () => {
    const s = await study();
    let provider: Any = null;
    s.api.companion = { registerExpectations: (p: Any) => { provider = p; return { dispose() {} }; } };
    const context = { subscriptions: [] as Any[] };
    s.T.registerCompanion(context);
    disposers.push(() => { for (const d of context.subscriptions.splice(0)) d.dispose(); });
    let told = 0;
    const sub = provider.onDidChange(() => { told += 1; });
    await s.exec('study.plan.setExam', { planId: 1, exam: '2027-02-08' });
    expect(told).toBeGreaterThan(0);
    const list = await provider.list();
    expect(list.find((e: Any) => e.id === 'exam-1').detail).toBe('Exam date 2027-02-08');
    sub.dispose();
  });
});

describe('Round two: New Plan\'s form', () => {
  it('takes time off as ranges and the papers\' order, shows the plan as it would be made, refuses a plan with no study day in words, and makes it in that order', async () => {
    const s = await study({ plan: false });
    await s.S.stNewPlanAsk({ id: 1, name: 'Exam 7' });
    const d = await waitFor(dialog, 'the dialog');
    typeDate(dateField(d, 'Exam date')!, '2027-01-11');
    typeIn(field(d, 'Thursday hours')!, '2'); await tick(200); button(d, 'Suggest')!.click();
    // The plan as it would be made: its weeks, and its hours to spare.
    await waitFor(() => d.querySelector('.st-ask__previewweeks .st-plan__weekhead'), 'the preview');
    expect(text(d.querySelector('.st-ask__previewwords'))).toMatch(/h to study|more than the plan/);
    // Time off over the only study day before the exam: refused in words, nothing made.
    button(d, 'Time Off')!.click();
    typeDate(dateField(d, 'First day off')!, '2027-01-07');
    typeDate(dateField(d, 'Last day off')!, '2027-01-07');
    button(d, 'Create')!.click();
    await waitFor(() => text(d.querySelector('[role="alert"]')), 'the refusal');
    expect(text(d.querySelector('[role="alert"]'))).toMatch(/^No day from .* has hours to study/);
    expect(s.all('SELECT id FROM st_plans')).toEqual([]);
    button(d, 'Remove time off 1')!.click();
    expect(dateField(d, 'First day off')).toBeNull();
    // The papers' order, by keys: Clark first.
    const clark = await waitFor(() => d.querySelector<HTMLElement>('.st-ask__paper[data-paper-id="8"] button'), 'the papers listed');
    clark.focus();
    clark.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }));
    await waitFor(() => d.querySelector('.st-ask__paper')!.getAttribute('data-paper-id') === '8', 'Clark first');
    button(d, 'Create')!.click();
    await waitFor(() => s.all('SELECT id FROM st_plans').length === 1, 'the plan');
    expect(JSON.parse(s.one('SELECT paper_order_json FROM st_plans').paper_order_json)).toEqual([8, 7]);
  });

  it('asked for by the assistant, its weeks are counted in the answer and nothing is made', async () => {
    const s = await study({ plan: false });
    const answer = await s.S.stChatPlanNewAsk({ name: 'Spring Sitting', exam: '2027-02-01', hours: { Mon: 2, Sat: 3 } }, { id: 1, name: 'Exam 7' });
    expect(answer.isError).toBeFalsy();
    expect(answer.content).toContain('As it would be made: 5 weeks');
    expect(answer.content).toContain('Nothing is made yet');
    expect(s.all('SELECT id FROM st_plans')).toEqual([]);
  });

  it('is not lost to a press outside it', async () => {
    const s = await study({ plan: false });
    await s.S.stNewPlanAsk({ id: 1, name: 'Exam 7' });
    const d = await waitFor(dialog, 'the dialog');
    const outside = d.parentElement!;
    outside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await tick(10);
    expect(dialog()).toBe(d);
  });
});

describe('Fix round: the day shown, Enter, Settings said', () => {
  it('the exam put off in Plan Settings takes the phase that runs up to it along, and brought nearer ends it before the exam', async () => {
    const s = await study(); const host = await s.mount('plan', 1); const end = () => s.one("SELECT end_date FROM st_plan_phases WHERE name = 'Problem Drill'").end_date;
    s.sql.exec("UPDATE st_plan_phases SET rule_json = '{\"do\":[{\"what\":\"read\"}],\"how\":\"paper\"}'");
    for (const [exam, want] of [['2027-02-08', '2027-02-07'], ['2027-01-25', '2027-01-24']]) {
      await choose(pageMore(host), 'Plan Settings…'); const d = await waitFor(dialog, 'Plan Settings'); await waitFor(() => button(d, 'Work in Phase 2: Guides'), 'the phases'); await tick(300);
      typeDate(dateField(d, 'Exam date')!, exam); await tick(50); button(d, 'Save')!.click(); await waitFor(() => !dialog(), `saved for ${exam}`); expect([s.one('SELECT exam_date FROM st_plans').exam_date, end()]).toEqual([exam, want]);
    }
  });
  it('a form closed with answers in it is offered back as it was; one closed untouched is not', async () => {
    const s = await study({ plan: false });
    await s.S.stNewPlanAsk({ id: 1, name: 'Exam 7' }); button(dialog()!, 'Cancel')!.click(); await waitFor(() => !dialog(), 'it closed'); expect(s.toasts).toEqual([]);
    await s.S.stNewPlanAsk({ id: 1, name: 'Exam 7' }); const d = dialog()!;
    typeDate(dateField(d, 'Exam date')!, '2027-02-15'); typeIn(field(d, 'Monday hours')!, '2'); await tick(200); button(d, 'Phase')!.click(); await waitFor(() => field(d, 'Phase 1'), 'a phase'); typeIn(field(d, 'Phase 1')!, 'My first pass');
    button(d, 'Cancel')!.click(); await waitFor(() => !dialog(), 'it closed'); expect(s.toasts).toHaveLength(1); expect(s.all('SELECT id FROM st_plans')).toEqual([]);
    await s.toasts[0].undo(); const again = dialog()!;
    expect([field(again, 'Phase 1')!.value, field(again, 'Monday hours')!.value, dateField(again, 'Exam date')!.getAttribute('aria-label')!.includes('2027')]).toEqual(['My first pass', '2', true]);
  });

  const shownIs = (host: HTMLElement, name: string) => host.querySelector('.st-plan__day')!.getAttribute('aria-label') === name;

  it('the day\'s Hours and Day off follow each day pressed, though two days in a row have the same hours, words and off', async () => {
    const s = await study();
    const host = await s.mount('plan', 1);
    const hours = async () => {
      await choose(dayMore(host), 'Change Hours…');
      const v = field(await waitFor(dialog, 'the dialog'), 'Hours for this day')!.value;
      await s.exec(closeDialogCommand.id);
      return v;
    };
    const offOn = async () => {
      dayMore(host)!.click();
      const v = (await waitFor(() => menuItems().find((i) => text(i) === 'Day Off'), 'Day Off')).getAttribute('aria-checked') === 'true';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await tick(10);
      return v;
    };
    expect(await hours()).toBe('3');
    day(host, '2027-01-07').click();
    await waitFor(() => shownIs(host, 'Thursday 7 January'), 'Thursday shown');
    expect(await hours()).toBe('3');
    day(host, '2027-01-04').click();
    await waitFor(() => shownIs(host, 'Monday 4 January'), 'Monday shown');
    expect(await hours()).toBe('3');
    await s.exec('study.plan.setDay', { planId: 1, date: '2027-01-08', off: true });
    await s.exec('study.plan.setDay', { planId: 1, date: '2027-01-09', off: true });
    await waitFor(() => /, off\b/.test(day(host, '2027-01-09').getAttribute('aria-label')!) && /hours set by you|off by you|, off\b/i.test(day(host, '2027-01-08').getAttribute('aria-label')!), 'Friday and Saturday off');
    day(host, '2027-01-08').click();
    await waitFor(() => shownIs(host, 'Friday 8 January'), 'Friday shown');
    expect(await offOn()).toBe(true);
    day(host, '2027-01-09').click();
    await waitFor(() => shownIs(host, 'Saturday 9 January'), 'Saturday shown');
    expect(await offOn()).toBe(true);
    day(host, '2027-01-07').click();
    await waitFor(() => shownIs(host, 'Thursday 7 January'), 'Thursday again');
    expect([await hours(), await offOn()]).toEqual(['3', false]);
  });

  it('Enter in an hours field of New Plan takes the hours and makes no plan; Enter in the name field makes it', async () => {
    const s = await study({ plan: false });
    await s.S.stNewPlanAsk({ id: 1, name: 'Exam 7' });
    const d = await waitFor(dialog, 'the dialog');
    typeDate(dateField(d, 'Exam date')!, '2027-02-01');
    const mon = field(d, 'Monday hours')!;
    typeIn(mon, '2');
    enter(mon);
    await tick(30);
    expect(s.all('SELECT id FROM st_plans')).toEqual([]);
    expect(dialog()).toBe(d);
    typeIn(field(d, 'Tuesday hours')!, '2');
    enter(field(d, 'Tuesday hours')!); await tick(200); button(d, 'Suggest')!.click(); await waitFor(() => field(d, 'Phase 1'), 'phases');
    enter(field(d, 'Name')!);
    await waitFor(() => s.all('SELECT id FROM st_plans').length === 1, 'the plan made from the name field');
    expect(JSON.parse(s.one('SELECT study_days_json FROM st_plans').study_days_json)).toMatchObject({ Mon: 2, Tue: 2 });
  });
});

describe('Papers, drawn with the kit', () => {
  const rows = (host: HTMLElement) => Array.from(host.querySelectorAll<HTMLElement>('.st-papers__row')).map((r) => r.getAttribute('data-name'));
  const open = (host: HTMLElement) => host.querySelector<HTMLElement>('.st-papers__row [aria-current="true"]');
  const pick = (host: HTMLElement, name: string) => host.querySelector<HTMLElement>(`.st-papers__row[data-name="${name}"] .st-papers__pick`)!;
  const door = (host: HTMLElement, name: string) => Array.from(host.querySelectorAll<HTMLElement>('.st-papers__detail .st-paper__door')).find((b) => text(b).startsWith(name));
  const rightClick = (n: HTMLElement) => n.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 20, clientY: 20 }));

  it('lists the papers as controls named for them, opens one beside them, and a row pressed opens that paper', async () => {
    const s = await study();
    const host = await s.mount('papers');
    await waitFor(() => rows(host).length === 2, 'the papers');
    expect(rows(host)).toEqual(['Mack (1994)', 'Clark (2003)']);
    expect(text(host.querySelector('.px-page-header'))).toContain('Exam 7');
    // Named with where it stands, which is drawn as a mark; the day it is next planned beside it.
    const clark = pick(host, 'Clark (2003)');
    expect(clark.getAttribute('aria-label')).toBe('Clark (2003), Not started · Tuesday');
    expect(clark.querySelector('.st-papers__mark--none')).not.toBeNull();
    expect(text(clark.querySelector('.st-papers__day'))).toBe('Tuesday');
    expect(text(pick(host, 'Mack (1994)').querySelector('.st-papers__day'))).toBe('Today');
    await s.T.stRecTaskTick(s.ids.today, { minutes: 5 });
    await waitFor(() => pick(host, 'Mack (1994)').querySelector('.st-papers__mark--some'), 'Mack in progress');
    // Each fact once: no second state or day, no page count, no Attached, no heading that says Papers again.
    expect(text(host)).not.toMatch(/ticked|Attached|pages|Not started|In progress/);
    // The list is a landmark of its own, named.
    expect(host.querySelector('[role="navigation"][aria-label="Papers of the subject"]')).not.toBeNull();
    clark.click();
    await waitFor(() => open(host)?.dataset.paperId === '8', 'Clark open');
    await waitFor(() => text(host.querySelector('.st-papers__detail [role="heading"], .st-papers__detail h2')) === 'Clark (2003)', 'Clark as the heading beside the list');
    expect(document.activeElement).toBe(pick(host, 'Clark (2003)'));
  });

  it('gives everything the paper open holds a door, each with its menu to open it or take it off; the guide\'s page count is in its own', async () => {
    const s = await study();
    s.sql.prepare("INSERT INTO st_paper_files (id, subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (61, 1, 8, 'guide', 'Guides/Clark summary.pdf', '', 'Clark summary.pdf', 0, 0), (62, 1, 8, 'guide', 'Guides/Clark (2003) guide.pdf', '', 'Clark (2003) guide.pdf', 0, 1), (63, 1, 8, 'other', 'Clark 2003 Recipe.pdf', '', 'Clark 2003 Recipe.pdf', 0, 2)").run();
    const host = await s.mount('papers');
    await waitFor(() => rows(host).length === 2, 'the papers');
    pick(host, 'Clark (2003)').click();
    await waitFor(() => door(host, 'Recipe'), 'the doors of Clark');
    // The first guide is Guide; the rest by their own names, without the paper's.
    expect(Array.from(host.querySelectorAll('.st-papers__detail .st-paper__door')).map(text)).toEqual(['Guidep. 1', 'Clark (2003) guide', 'Recipe']);
    rightClick(door(host, 'Recipe')!);
    await waitFor(() => menuItems().length, 'the menu');
    expect(menuItems().map(text)).toEqual(['Open', 'Remove from Clark (2003)']);
    menuItems()[1].click();
    await waitFor(() => !door(host, 'Recipe'), 'the recipe taken off');
    expect(s.all('SELECT id FROM st_paper_files WHERE paper_id = 8 ORDER BY id').map((x: Any) => x.id)).toEqual([61, 62]);
    expect(s.toasts.at(-1)?.message).toMatch(/taken off Clark \(2003\)$/);
    await s.toasts.at(-1).undo();
    await waitFor(() => door(host, 'Recipe'), 'the recipe back');
    // The page count: asked for, a number or nothing.
    s.api.window.showInputBox = async () => 'forty';
    rightClick(door(host, 'Guide')!);
    await waitFor(() => menuItems().find((i) => text(i) === 'Change Page Count…'), 'the guide\'s menu');
    expect(menuItems().map(text)).toEqual(['Open', 'Change Page Count…', 'Remove from Clark (2003)']);
    menuItems()[1].click();
    await waitFor(() => /whole number/.test(s.messages.at(-1) ?? ''), 'the refusal');
    expect(s.one('SELECT pages FROM st_paper_files WHERE id = 61').pages).toBe(0);
    s.api.window.showInputBox = async () => '40';
    await s.S.stPapersSetPages(8);
    expect(s.one('SELECT pages FROM st_paper_files WHERE id = 61').pages).toBe(40);
    await waitFor(() => /page 1 of 40/.test(door(host, 'Guide')!.getAttribute('aria-label') ?? ''), 'the guide saying its pages');
  });

  it('a paper that holds nothing offers what to give it, where its doors will be; its menu is on its name\'s line', async () => {
    const s = await study();
    s.sql.prepare("DELETE FROM st_paper_files WHERE paper_id = 8").run();
    const host = await s.mount('papers');
    await waitFor(() => rows(host).length === 2, 'the papers');
    pick(host, 'Clark (2003)').click();
    await waitFor(() => door(host, 'Attach Guide…'), 'what to give it');
    expect(Array.from(host.querySelectorAll('.st-papers__detail .st-paper__door')).map(text)).toEqual(['Attach Guide…', 'Attach Source…', 'Make Notes Page']);
    expect(host.querySelector('.st-paper__head [aria-label="More Actions for Clark (2003)"]')).not.toBeNull();
  });

  it('offers on a whole-exam file what the tools that are on offer for it, through api.fileActions alone, and runs the one chosen', async () => {
    const s = await study();
    s.sql.prepare("INSERT INTO st_paper_files (id, subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (41, 1, 0, 'problems', 'Exam 7/Workbook.pdf', '', 'Workbook.pdf', 0, 0), (42, 1, 0, 'other', 'Exam 7/Syllabus.pdf', '', 'Syllabus.pdf', 0, 1)").run();
    const asked: Any[] = []; const ran: string[] = [];
    s.api.fileActions = { actionsFor: (f: Any) => { asked.push(f); return f.kind === 'problems' ? [{ providerId: 'tool.x', label: 'Import into Problems…', toolName: 'Problems', run: async () => { ran.push(f.name); } }] : []; } };
    const host = await s.mount('papers');
    await waitFor(() => !!host.querySelector('.st-papers__whole:not([hidden])'), 'the whole exam');
    // Its menu, by a right-click on it.
    rightClick(host.querySelector<HTMLElement>('[data-px-id="study.papers.file.41"]')!);
    await waitFor(() => menuItems().length, 'the menu');
    expect(menuItems().map(text)).toEqual(['Open', 'Import into Problems…']);
    expect(asked.some((f) => f.kind === 'problems' && f.name === 'Workbook.pdf' && /Exam 7\/Workbook\.pdf$/.test(f.path))).toBe(true);
    const items = s.S.stPapersFileMenuItems({ id: 41, kind: 'problems', path: 'Exam 7/Workbook.pdf', label: 'Workbook.pdf' });
    expect(items.map((i: Any) => i.label)).toEqual(['Open', 'Import into Problems…']);
    s.api.commands.registerCommand('study.subject.fileAction', (providerId: string, file: Any) => s.S.stRunWholeFileAction(providerId, file));
    items[1].onSelect();
    await waitFor(() => ran.length === 1, 'the offer run');
    expect(ran).toEqual(['Workbook.pdf']);
  });

  it('tells apart two whole-exam files of one name (the cookbook as a workbook and as a PDF) by their kind, in the name and by the icon', async () => {
    const s = await study();
    s.sql.prepare("INSERT INTO st_paper_files (id, subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (51, 1, 0, 'recipes', 'Exam 7/Exam 7 Cookbook.xlsx', '', 'Exam 7 Cookbook.xlsx', 0, 0), (52, 1, 0, 'recipes', 'Exam 7/Exam 7 Cookbook.pdf', '', 'Exam 7 Cookbook.pdf', 0, 1), (53, 1, 0, 'other', 'Exam 7/Syllabus.pdf', '', 'Syllabus.pdf', 0, 2)").run();
    const host = await s.mount('papers');
    await waitFor(() => !!host.querySelector('.st-papers__whole:not([hidden])'), 'the whole exam');
    const file = (id: number) => host.querySelector<HTMLElement>(`[data-px-id="study.papers.file.${id}"]`)!;
    expect([51, 52, 53].map((id) => text(file(id)))).toEqual(['Exam 7 Cookbook (XLSX)', 'Exam 7 Cookbook (PDF)', 'Syllabus']);
    const icon = (id: number) => file(id).querySelector('svg')?.outerHTML ?? '';
    expect(icon(51)).not.toEqual(icon(52));
    expect(s.S.stPapersWholeName({ id: 51, path: 'x/Exam 7 Cookbook.xlsx', label: 'Exam 7 Cookbook.xlsx' }, [{ id: 51, path: 'x/Exam 7 Cookbook.xlsx', label: 'Exam 7 Cookbook.xlsx' }, { id: 52, path: 'x/Exam 7 Cookbook.pdf', label: 'Exam 7 Cookbook.pdf' }]))
      .toEqual({ name: 'Exam 7 Cookbook (XLSX)', icon: 'file-spreadsheet' });
  });

  it('the keys move a paper: Alt+ArrowUp on Clark puts it first, on the record and on the page', async () => {
    const s = await study();
    const host = await s.mount('papers');
    await waitFor(() => rows(host).length === 2, 'the papers');
    const clark = pick(host, 'Clark (2003)');
    clark.focus();
    clark.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }));
    await waitFor(() => rows(host)[0] === 'Clark (2003)', 'Clark first');
    expect(s.all('SELECT name FROM st_papers ORDER BY ord').map((r: Any) => r.name)).toEqual(['Clark (2003)', 'Mack (1994)']);
  });
});
