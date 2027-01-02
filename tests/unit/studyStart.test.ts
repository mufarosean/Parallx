// @vitest-environment jsdom
// studyStart.test.ts — Start: the Study bar over the material (piece 6 of the
// Study rebuild), through the generated main.js against SQLite with every
// migration, the core's own clock and work point, and stand-ins for the
// editors (the open editors' descriptors, and the core's bar over one).
//
// What is held here: Start on a Read task opens the paper's guide at the
// task's first page with a bar over that editor (the task, the timer, Pause,
// Stop, Done); the timer is the core's clock (it counts with input and the
// material in front, not while paused, not while another tab is); the page
// the editor reports shows on the bar; the reading's last page ticks the task
// with the timer's minutes and offers Undo; Done does the same; Stop and a
// closed tab tick nothing and keep the page reached; a problems task counts
// the items the tools report on its paper today since it began, and its
// count ticks it; Study off takes the bar and writes nothing. Study names no
// tool here: the work provider is a stand-in.

import { describe, it, expect, afterEach, vi } from 'vitest';
import { studyHarness, type Study } from './fixtures/studyDoor';
import { createButton, createBlock } from '../../src/ui/kit';
import { registerWorkProvider, type IWorkEntry } from '../../src/services/workProviders';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const NAMES = [
  '__testables', 'stSubjectsReset', 'stBarSession', 'stBarBegin', 'stBarEnd', 'stBarDone', 'stBarPause', 'stBarReset', 'stRecTask', 'stRecTaskUntick', '_stBar',
  'stBarClockWords', 'stBarReached', 'stBarSeenBefore', 'stBarCounted', 'stBarItems', 'stBarProgressWords', 'stBarTimerWords',
  'stRecTaskTick', 'stRecHoursThisWeek', 'stWorkSync', 'stActivation', 'stWorkReset',
  'stBarBucket', 'stReadingTargets', 'stReadingFilesRead', 'stBarPausedOverReading',
];
let live: Study | null = null;
const disposables: { dispose(): void }[] = [];
afterEach(() => { live?.stWorkReset(); live?.stBarReset(); live?.stSubjectsReset(); live = null; for (const d of disposables.splice(0)) d.dispose(); vi.useRealTimers(); document.body.replaceChildren(); });

const TODAY = '2026-03-10';
const key = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));

/** The editors as the core lists them, and the bars placed over them. */
function editorsStandIn() {
  const list: any[] = [];
  const listeners = new Set<() => void>();
  const bars: { editorId: string; element: HTMLElement; disposed: boolean; close: () => void }[] = [];
  const fire = () => { for (const l of [...listeners]) l(); };
  const api = {
    get openEditors() { return list.map((d) => ({ ...d })); },
    onDidChangeOpenEditors: (l: () => void) => { listeners.add(l); return { dispose: () => listeners.delete(l) }; },
    openFileEditor: vi.fn(async (uri: string, options: any) => {
      for (const d of list) { d.isActive = false; d.isShowing = false; }
      const filePath = decodeURI(uri.replace(/^file:\/\//, ''));
      const had = list.find((d) => d.filePath === filePath);
      if (had) { had.isActive = true; had.isShowing = true; } else list.push({ id: `pdf:${filePath}`, name: filePath.split('/').pop(), typeId: 'pdf', filePath, isActive: true, isShowing: true, page: options?.reveal?.page });
      fire();
    }),
    createEditorBar: vi.fn((editorId: string, options: { label: string }) => {
      if (!list.some((d) => d.id === editorId)) return undefined;
      const element = document.createElement('div');
      element.setAttribute('role', 'region');
      element.setAttribute('aria-label', options.label);
      document.body.appendChild(element);
      const closers = new Set<() => void>();
      const bar = { editorId, element, disposed: false, close: () => { for (const c of [...closers]) c(); } };
      bars.push(bar);
      return { element, onDidClose: (l: () => void) => { closers.add(l); return { dispose: () => closers.delete(l) }; }, dispose: () => { bar.disposed = true; element.remove(); } };
    }),
  };
  return {
    api, list, bars, fire,
    at: (id: string, page: number, pages = 20) => { const d = list.find((x) => x.id === id); d.position = { page, pages }; fire(); },
    front: (id: string | null) => { for (const d of list) { d.isActive = d.id === id; d.isShowing = d.id === id; } fire(); },
    close: (id: string) => { list.splice(list.findIndex((d) => d.id === id), 1); fire(); for (const b of bars.filter((x) => x.editorId === id && !x.disposed)) b.close(); },
  };
}

async function setup() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  const h = studyHarness(NAMES);
  live = h.S;
  const ed = editorsStandIn();
  const toasts: any[] = [];
  h.api.editors = ed.api;
  h.api.ui = { createButton, createBlock, showUndoToast: (o: any) => { toasts.push(o); return { dispose() {} }; } };
  h.api.window = { showInformationMessage: async () => undefined };
  h.api.commands = { executeCommand: async () => undefined };
  const now = Date.now();
  const sid = Number(h.sql.prepare('INSERT INTO st_subjects (name, created_at) VALUES (?, ?)').run('Exam 7', now).lastInsertRowid);
  const mack = Number(h.sql.prepare('INSERT INTO st_papers (subject_id, name, ord, guide_pages, created_at) VALUES (?, ?, 1, 20, ?)').run(sid, 'Mack (1994)', now).lastInsertRowid);
  const guide = Number(h.sql.prepare("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, page_reached, ord) VALUES (?, ?, 'guide', 'Guides/Mack Guide.pdf', '', 'Mack Guide', 20, 0, 1)").run(sid, mack).lastInsertRowid);
  const plan = Number(h.sql.prepare("INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at) VALUES (?, 'Spring', ?, '2026-03-01', '2026-05-01', 14, '{}', '[]', ?)").run(sid, now, now).lastInsertRowid);
  const task = (kind: string, title: string, from: number, to: number, count: number, minutes: number) => Number(h.sql.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, '', 1, 'study', 0, 0, ?)").run(plan, TODAY, mack, kind, title, from, to, count, minutes, now).lastInsertRowid);
  const read = task('read', 'Read Mack (1994), pages 3 to 17', 3, 17, 0, 90);
  const probs = task('problems', '3 problems on Mack (1994)', 0, 0, 3, 45);
  const pdf = '/ws/Guides/Mack Guide.pdf';
  const barText = () => { const b = ed.bars.filter((x) => !x.disposed).pop(); return b ? b.element.textContent || '' : null; };
  const buttons = () => { const b = ed.bars.filter((x) => !x.disposed).pop(); return b ? [...b.element.querySelectorAll('button')].filter((x) => (x as HTMLElement).style.display !== 'none').map((x) => x.textContent) : []; };
  /** `n` minutes on the clock, a key each minute unless `keys` is false. */
  const minutes = async (n: number, keys = true) => { for (let i = 0; i < n; i++) { await vi.advanceTimersByTimeAsync(60_000); if (keys) key(); } };
  const tick = (id: number) => h.one('SELECT done_at, minutes_done, date FROM st_tasks WHERE id = ?', id);
  const reached = () => Number(h.one('SELECT page_reached FROM st_paper_files WHERE id = ?', guide).page_reached);
  return { ...h, ed, toasts, sid, mack, guide, plan, task, read, probs, pdf, barText, buttons, minutes, tick, reached, pdfId: `pdf:${pdf}` };
}

describe('the bundle', () => {
  // Found on the built app: a part named a function another part already had
  // (stStartSession). The app loads main.js as a module, where that is an
  // error and Study never starts; the tests' loader took the last one silently.
  it('declares each top-level name once, as the app\'s module loader requires', () => {
    const src = readFileSync(join(__dirname, '../../ext/study/main.js'), 'utf8');
    const seen = new Map<string, number>();
    for (const m of src.matchAll(/^(?:export\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) seen.set(m[1], (seen.get(m[1]) || 0) + 1);
    expect([...seen].filter(([, n]) => n > 1)).toEqual([]);
  });
});

describe('the pure part', () => {
  const T = studyHarness(NAMES).S;
  it('shows the timer as m:ss, and h:mm:ss from an hour, beside the planned minutes', () => {
    expect(T.stBarClockWords(0)).toBe('0:00');
    expect(T.stBarClockWords(522.9)).toBe('8:42');
    expect(T.stBarClockWords(3725)).toBe('1:02:05');
    expect(T.stBarTimerWords(522, 90)).toBe('8:42 of 90 min');
    expect(T.stBarTimerWords(522, 0)).toBe('8:42');
  });
  it('finishes a reading at its last page only once a page before it was seen, and never one with no last page', () => {
    const t = { kind: 'read', to: 17 };
    expect(T.stBarReached(t, true, 17)).toBe(true);
    expect(T.stBarReached(t, true, 18)).toBe(true);
    expect(T.stBarReached(t, true, 16)).toBe(false);
    expect(T.stBarReached(t, false, 17)).toBe(false);
    expect(T.stBarReached({ kind: 'read', to: 0 }, true, 5)).toBe(false);
    // A file passes page 1 on its way to the page it opens at: a one-page reading is never read by opening it.
    expect(T.stBarSeenBefore({ from: 24, to: 24 }, 1)).toBe(false);
    expect(T.stBarSeenBefore({ from: 21, to: 23 }, 1)).toBe(false);
    expect(T.stBarSeenBefore({ from: 21, to: 23 }, 22)).toBe(true);
    expect(T.stBarSeenBefore({ from: 21, to: 23 }, 23)).toBe(false);
    expect(T.stBarSeenBefore({ from: 0, to: 9 }, 1)).toBe(true);
    expect(T.stBarReached({ kind: 'notes', to: 17 }, true, 17)).toBe(false);
  });
  it('finishes work in items at its count, and work with no count never by itself', () => {
    expect(T.stBarCounted({ kind: 'problems', count: 3 }, 3)).toBe(true);
    expect(T.stBarCounted({ kind: 'problems', count: 3 }, 2)).toBe(false);
    expect(T.stBarCounted({ kind: 'problems', count: 0 }, 9)).toBe(false);
    expect(T.stBarCounted({ kind: 'read', count: 3 }, 3)).toBe(false);
  });
  it('counts the items of the task\'s kind of work, on its papers, on the day, each entry once', () => {
    const units = [{ name: 'Mack (1994)', also: '' }];
    const reports = [
      { kind: 'Problems', entries: [
        { day: TODAY, groups: [{ group: 'mack1994', label: 'Mack (1994)' }], items: 2 },
        { day: TODAY, groups: [{ group: 'clark', label: 'Clark (2003)' }], items: 5 },
        { day: '2026-03-09', groups: [{ group: 'mack1994', label: 'Mack (1994)' }], items: 7 },
        { day: TODAY, groups: [{ group: 'tag:mack', label: 'Mack (1994)' }, { group: 'deck:1', label: 'Mack (1994)' }], items: 1 },
      ] },
      { kind: 'Cards', entries: [{ day: TODAY, groups: [{ group: 'tag:mack', label: 'Mack (1994)' }], items: 40 }] },
    ];
    expect(T.stBarItems(reports, units, TODAY, 'Problems')).toBe(3);
    expect(T.stBarItems(reports, units, TODAY, 'Cards')).toBe(40);
  });
  it('says the page for a reading and the count for work in items', () => {
    expect(T.stBarProgressWords({ kind: 'read' }, { page: 9 })).toBe('Page 9');
    expect(T.stBarProgressWords({ kind: 'read' }, {})).toBe('');
    expect(T.stBarProgressWords({ kind: 'problems', count: 3 }, { done: 1 })).toBe('1 of 3 problems');
    expect(T.stBarProgressWords({ kind: 'cards', count: 0 }, { done: 1 })).toBe('1 card done');
    expect(T.stBarProgressWords({ kind: 'problems', count: 3 }, { done: null })).toBe('');
  });
});

describe('Start on a reading', () => {
  it('opens the guide at the first page with a bar over it naming the task, with Pause, Stop and Done', async () => {
    const h = await setup();
    expect(await h.S.stBarSession(h.read)).toBe(true);
    expect(h.ed.api.openFileEditor).toHaveBeenCalledWith(expect.stringContaining('Mack%20Guide.pdf'), { reveal: { page: 3 } });
    expect(h.ed.api.createEditorBar).toHaveBeenCalledWith(h.pdfId, { label: 'Study session: Read Mack (1994), pages 3 to 17' });
    expect(h.barText()).toContain('Read Mack (1994), pages 3 to 17');
    expect(h.barText()).toContain('0:00 of 90 min');
    expect(h.buttons()).toEqual(['Pause', 'Stop', 'Done']);
  });

  it('counts with input and the material in front; not idle, not paused, not with another tab in front', async () => {
    const h = await setup();
    await h.S.stBarSession(h.read);
    await h.minutes(4);
    expect(h.barText()).toMatch(/(?<![\d:])4:00 of 90 min/);
    // A page read for a quarter of an hour without a key is reading.
    await h.minutes(14, false);
    expect(h.barText()).toMatch(/(?<![\d:])18:00 of 90 min/);
    // Over half an hour with no key: the stretch since the last is taken back, and the bar says the clock stopped.
    await h.minutes(20, false);
    expect(h.barText()).toMatch(/(?<![\d:])4:00 of 90 min/);
    expect(h.barText()).toMatch(/no input for 30 minutes/);
    key();
    await h.minutes(2);
    expect(h.barText()).toMatch(/(?<![\d:])6:00 of 90 min/);
    h.S.stBarPause(true);
    expect(h.buttons()).toEqual(['Resume', 'Stop', 'Done']);
    await h.minutes(3);
    expect(h.barText()).toMatch(/(?<![\d:])6:00 of 90 min/);
    h.S.stBarPause(false);
    await h.minutes(1);
    expect(h.barText()).toMatch(/(?<![\d:])7:00 of 90 min/);
    // Another tab in front: the bar's editor is not showing, so nothing counts.
    h.ed.list.push({ id: 'notes', name: 'Notes.md', typeId: 'md', isActive: false, isShowing: false });
    h.ed.front('notes');
    await h.minutes(3);
    h.ed.front(h.pdfId);
    expect(h.barText()).toMatch(/(?<![\d:])7:00 of 90 min/);
  });

  it('shows the page the editor reports, and the last page ticks the task with the timer\'s minutes, with Undo', async () => {
    const h = await setup();
    await h.S.stBarSession(h.read);
    h.ed.at(h.pdfId, 3);
    await h.minutes(5);
    h.ed.at(h.pdfId, 9);
    expect(h.barText()).toContain('Page 9');
    expect(h.tick(h.read).done_at).toBe(0);
    // Leafed to the end after five of its ninety minutes: that is a look, not the reading.
    h.ed.at(h.pdfId, 17); await vi.advanceTimersByTimeAsync(10);
    expect(h.tick(h.read).done_at).toBe(0);
    h.ed.at(h.pdfId, 9); await h.minutes(35);
    h.ed.at(h.pdfId, 17);
    await vi.advanceTimersByTimeAsync(10);
    const t = h.tick(h.read);
    expect(t.done_at).toBeGreaterThan(0);
    expect(t.minutes_done).toBeCloseTo(40, 1);
    // One row in the work log, of those minutes; the bar goes; the page reached is kept.
    expect(h.all("SELECT minutes FROM st_work_log WHERE source = 'study:tasks'").map((r) => Number(r.minutes))).toEqual([40]);
    expect(h.barText()).toBeNull();
    expect(h.reached()).toBe(17);
    expect(h.toasts).toHaveLength(1);
    expect(h.toasts[0].message).toMatch(/done, 40 min/);
    await h.toasts[0].undo();
    expect(h.tick(h.read).done_at).toBe(0);
  });

  it('Done ticks with the timer\'s minutes, not the planned ones', async () => {
    const h = await setup();
    await h.S.stBarSession(h.read);
    await h.minutes(7);
    await h.S.stBarEnd('done');
    const t = h.tick(h.read);
    expect(t.done_at).toBeGreaterThan(0);
    expect(t.minutes_done).toBeCloseTo(7, 1);
    expect(h.barText()).toBeNull();
    expect(h.toasts).toHaveLength(1);
  });

  it('Stop, or the material\'s tab closed, ticks nothing, leaves the task on its day and keeps the page reached', async () => {
    const h = await setup();
    await h.S.stBarSession(h.read);
    h.ed.at(h.pdfId, 5);
    await h.minutes(2);
    await h.S.stBarEnd('stop');
    expect(h.tick(h.read)).toMatchObject({ done_at: 0, date: TODAY });
    expect(h.reached()).toBe(5);
    expect(h.barText()).toBeNull();

    await h.S.stBarSession(h.read);
    expect(h.barText()).not.toBeNull();
    h.ed.at(h.pdfId, 8);
    h.ed.close(h.pdfId);
    await vi.advanceTimersByTimeAsync(10);
    expect(h.S._stBar).toBeNull();
    expect(h.tick(h.read)).toMatchObject({ done_at: 0, date: TODAY });
    expect(h.reached()).toBe(8);
    expect(h.toasts).toHaveLength(0);
  });

  it('Study off takes the bar at once and writes nothing', async () => {
    const h = await setup();
    await h.S.stBarSession(h.read);
    h.ed.at(h.pdfId, 6);
    h.S.stBarReset();
    expect(h.barText()).toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.tick(h.read).done_at).toBe(0);
    expect(h.reached()).toBe(0);
  });
});

describe('Start on work in items', () => {
  it('counts the items the tools report on the paper since it began, and its count ticks it', async () => {
    const h = await setup();
    let report: IWorkEntry[] = [{ day: TODAY, groups: [{ group: 'mack1994', label: 'Mack (1994)' }], minutes: 10, items: 2 }];
    const heard = new Set<() => void>();
    disposables.push(registerWorkProvider({ id: 'drills.items', displayName: 'Drills', kind: 'Problems', toolId: 'drills', work: () => report, onDidChange: (l) => { heard.add(l); return { dispose: () => heard.delete(l) }; } }));
    const says = async (items: number) => { report = [{ ...report[0], items }]; for (const l of heard) l(); await vi.advanceTimersByTimeAsync(300); };
    h.ed.list.push({ id: 'quiz', name: 'Quiz', typeId: 'quiz', isActive: true, isShowing: true });
    const task = await h.S.stRecTask(h.probs);
    h.S.stBarBegin(task, { id: 'quiz' }, { units: [{ name: 'Mack (1994)', also: '' }] });
    await vi.advanceTimersByTimeAsync(10);
    // The two done before the session are not its own.
    expect(h.barText()).toContain('0 of 3 problems');
    await says(3);
    expect(h.barText()).toContain('1 of 3 problems');
    expect(h.tick(h.probs).done_at).toBe(0);
    await says(5);
    expect(h.tick(h.probs).done_at).toBeGreaterThan(0);
    expect(h.barText()).toBeNull();
  });

  it('a session that crosses midnight counts the items since it began, across the day change', async () => {
    const h = await setup();
    vi.setSystemTime(new Date(`${TODAY}T23:50:00`));
    let report: IWorkEntry[] = [{ day: TODAY, groups: [{ group: 'mack1994', label: 'Mack (1994)' }], minutes: 10, items: 4 }];
    const heard = new Set<() => void>();
    disposables.push(registerWorkProvider({ id: 'drills.items', displayName: 'Drills', kind: 'Problems', toolId: 'drills', work: () => report, onDidChange: (l) => { heard.add(l); return { dispose: () => heard.delete(l) }; } }));
    const tell = async () => { for (const l of heard) l(); await vi.advanceTimersByTimeAsync(300); };
    h.ed.list.push({ id: 'quiz', name: 'Quiz', typeId: 'quiz', isActive: true, isShowing: true });
    h.S.stBarBegin(await h.S.stRecTask(h.probs), { id: 'quiz' }, { units: [{ name: 'Mack (1994)', also: '' }] });
    await vi.advanceTimersByTimeAsync(10);
    await h.minutes(5);
    report = [{ ...report[0], items: 5 }];
    await tell();
    expect(h.barText()).toContain('1 of 3 problems');
    await h.minutes(10);
    report = [report[0], { day: '2026-03-11', groups: [{ group: 'mack1994', label: 'Mack (1994)' }], minutes: 5, items: 1 }];
    await tell();
    expect(h.barText()).toContain('2 of 3 problems');
    report = [report[0], { ...report[1], items: 2 }];
    await tell();
    expect(h.tick(h.probs).done_at).toBeGreaterThan(0);
  });

  it('counts nothing before it knows what was done before the session began', async () => {
    const h = await setup();
    let first = true;
    const report: IWorkEntry[] = [{ day: TODAY, groups: [{ group: 'mack1994', label: 'Mack (1994)' }], minutes: 10, items: 5 }];
    const heard = new Set<() => void>();
    disposables.push(registerWorkProvider({ id: 'drills.items', displayName: 'Drills', kind: 'Problems', toolId: 'drills', work: async () => { if (first) { first = false; await new Promise((r) => setTimeout(r, 1000)); } return report; }, onDidChange: (l) => { heard.add(l); return { dispose: () => heard.delete(l) }; } }));
    h.ed.list.push({ id: 'quiz', name: 'Quiz', typeId: 'quiz', isActive: true, isShowing: true });
    h.S.stBarBegin(await h.S.stRecTask(h.probs), { id: 'quiz' }, { units: [{ name: 'Mack (1994)', also: '' }] });
    for (const l of heard) l();
    await vi.advanceTimersByTimeAsync(300);
    expect(h.tick(h.probs).done_at).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.tick(h.probs).done_at).toBe(0);
    expect(h.barText()).toContain('0 of 3 problems');
  });
});

describe('Start again, and the page reached', () => {
  it('the question Done asks goes when the reading ends by itself, and never stands over Home', async () => {
    const h = await setup(); const open: any[] = []; (h.ed.api as any).openEditor = async () => undefined;
    h.api.ui.showDialog = (o: any) => { const d = { o, body: document.createElement('div'), element: document.createElement('div'), close: () => { if (!open.includes(d)) return; open.splice(open.indexOf(d), 1); o.onClose?.(); } }; open.push(d); return d; };
    await h.S.stBarSession(h.read); h.ed.at(h.pdfId, 3); await h.minutes(50); h.ed.at(h.pdfId, 9);
    // Let go: still reading.
    let done = h.S.stBarDone(); await vi.advanceTimersByTimeAsync(10);
    expect(open[0].o.title).toBe('Read up to page 9?'); open[0].close(); expect(await done).toBe(false); expect(h.barText()).toContain('Page 9');
    // The page turns to the last while it asks.
    done = h.S.stBarDone(); await vi.advanceTimersByTimeAsync(10); expect(open).toHaveLength(1);
    h.ed.at(h.pdfId, 17); await vi.advanceTimersByTimeAsync(10);
    expect(await done).toBe(true); expect(open).toHaveLength(0); expect(h.tick(h.read).done_at).toBeGreaterThan(0);
    expect(h.all("SELECT id FROM st_tasks WHERE kind = 'read'")).toHaveLength(1);
  });
  it('Start again after Stop opens at the page reached within the task, and a session landing earlier never lowers it', async () => {
    const h = await setup();
    await h.S.stBarSession(h.read);
    h.ed.at(h.pdfId, 3);
    h.ed.at(h.pdfId, 9);
    await h.S.stBarEnd('stop');
    expect(h.reached()).toBe(9);
    await h.S.stBarSession(h.read);
    expect(h.ed.api.openFileEditor.mock.calls.at(-1)![1]).toEqual({ reveal: { page: 9 } });
    // He goes back a few pages: the furthest page he reached is what is kept.
    h.ed.at(h.pdfId, 4);
    await vi.advanceTimersByTimeAsync(3500);
    expect(h.reached()).toBe(9);
    await h.S.stBarEnd('stop');
    expect(h.reached()).toBe(9);
  });

  it('opens at the task\'s first page when the page reached is not within its pages', async () => {
    const h = await setup();
    for (const at of [2, 3, 17, 19]) {
      h.sql.prepare('UPDATE st_paper_files SET page_reached = ? WHERE id = ?').run(at, h.guide);
      await h.S.stBarSession(h.read);
      expect(h.ed.api.openFileEditor.mock.calls.at(-1)![1]).toEqual({ reveal: { page: 3 } });
      await h.S.stBarEnd('stop');
    }
  });
});

describe('a ticked task and the tools\' own work of its kind', () => {
  /** A tool's report of work on Mack (1994) today, of `kind`. */
  function tool(id: string, kind: string, minutes: number, items: number) {
    let report: IWorkEntry[] = [{ day: TODAY, groups: [{ group: 'mack1994', label: 'Mack (1994)' }], minutes, items }];
    const heard = new Set<() => void>();
    disposables.push(registerWorkProvider({ id, displayName: id, kind, toolId: id, work: () => report, onDidChange: (l) => { heard.add(l); return { dispose: () => heard.delete(l) }; } }));
    return { says: async (m: number, n: number) => { report = [{ ...report[0], minutes: m, items: n }]; for (const l of heard) l(); await vi.advanceTimersByTimeAsync(300); } };
  }
  const log = (h: any) => h.all('SELECT source, kind, minutes, items FROM st_work_log WHERE day = ? ORDER BY source', TODAY).map((r: any) => [r.source, r.kind, Number(r.minutes), Number(r.items)]);
  const total = (h: any) => log(h).reduce((a: number, r: any[]) => a + r[2], 0);

  it('a problems task ticked through the bar: the day counts the larger of the tick and the tool, not both', async () => {
    const h = await setup();
    const drills = tool('drills.items', 'Problems', 0, 0);
    h.ed.list.push({ id: 'quiz', name: 'Quiz', typeId: 'quiz', isActive: true, isShowing: true });
    h.S.stBarBegin(await h.S.stRecTask(h.probs), { id: 'quiz' }, { units: [{ name: 'Mack (1994)', also: '' }] });
    await vi.advanceTimersByTimeAsync(10);
    await h.minutes(20);
    await drills.says(20, 3);
    expect(h.tick(h.probs).done_at).toBeGreaterThan(0);
    await h.S.stWorkSync(h.S.stActivation());
    expect(log(h)).toEqual([['study:tasks', 'Problems', 20, 0], ['tool:drills.items', 'Problems', 0, 3]]);
    expect(total(h)).toBe(20);
    expect((await h.S.stRecHoursThisWeek(h.plan, TODAY)).minutes).toBe(20);
    // The tool counted more than the tick: what is beyond it stays on the tool's row.
    await drills.says(35, 4);
    await h.S.stWorkSync(h.S.stActivation());
    expect(log(h)).toEqual([['study:tasks', 'Problems', 20, 0], ['tool:drills.items', 'Problems', 15, 4]]);
    expect(total(h)).toBe(35);
    // The hours are the time really studied, so what the tool counted beyond the tick is in them.
    expect((await h.S.stRecHoursThisWeek(h.plan, TODAY)).minutes).toBe(35);
  });

  it('a cards task ticked by its checkbox: only work of its kind is netted, and an untick gives the tool its minutes back', async () => {
    const h = await setup();
    const cards = h.task('cards', 'Review Mack (1994) cards', 0, 0, 0, 30);
    tool('cards.review', 'Cards', 25, 60);
    tool('drills.items', 'Problems', 15, 2);
    await h.S.stRecTaskTick(cards, { minutes: 30 });
    await h.S.stWorkSync(h.S.stActivation());
    expect(log(h)).toEqual([['study:tasks', 'Cards', 30, 0], ['tool:cards.review', 'Cards', 0, 60], ['tool:drills.items', 'Problems', 15, 2]]);
    expect(total(h)).toBe(45);
    await h.S.stRecTaskUntick(cards);
    await h.S.stWorkSync(h.S.stActivation());
    expect(log(h)).toEqual([['tool:cards.review', 'Cards', 25, 60], ['tool:drills.items', 'Problems', 15, 2]]);
  });
});

describe('time counted once, and kept when nothing else measures it', () => {
  const log = (h: any) => h.all('SELECT source, kind, paper_id, minutes FROM st_work_log WHERE day = ? ORDER BY source', TODAY).map((r: any) => [r.source, r.kind, Number(r.paper_id), Number(r.minutes)]);
  const total = (h: any) => log(h).reduce((a: number, r: any[]) => a + r[3], 0);
  const settle = async (h: any) => { await vi.advanceTimersByTimeAsync(600); await h.S.stWorkSync(h.S.stActivation()); };

  it('keeps the bar\'s own seconds only for a paper\'s task that nothing else measures', async () => {
    const h = await setup();
    expect(h.S.stBarBucket({ kind: 'notes', paperId: 4 }, null, 2)).toBe('2|4');
    expect(h.S.stBarBucket({ kind: 'read', paperId: 4 }, { id: 1, abs: '/ws/g.pdf' }, 2)).toBe(''); // the reading clock counts a guide
    expect(h.S.stBarBucket({ kind: 'problems', paperId: 4 }, null, 2)).toBe(''); // the tool that holds them reports its own time
    expect(h.S.stBarBucket({ kind: 'notes', paperId: 0 }, null, 2)).toBe('');
    expect(h.S.stBarBucket({ kind: 'notes', paperId: 4 }, null, 0)).toBe('');
  });

  it('Stop on a notes task logs the time on its paper; a later Done adds only what is beyond it', async () => {
    const h = await setup();
    const notes = h.task('notes', 'Notes on Mack (1994)', 0, 0, 0, 20);
    h.ed.list.push({ id: 'page', name: 'Notes', typeId: 'canvas', isActive: true, isShowing: true });
    const begin = async () => { h.S.stBarBegin(await h.S.stRecTask(notes), { id: 'page' }, { subjectId: h.sid, units: [{ name: 'Mack (1994)', also: '' }] }); await vi.advanceTimersByTimeAsync(10); };
    await begin();
    await h.minutes(3);
    await h.S.stBarEnd('stop');
    await settle(h);
    expect(h.tick(notes).done_at).toBe(0);
    expect(log(h)).toEqual([['study:notes', 'Notes', h.mack, 3]]);

    await begin();
    await h.minutes(2);
    await h.S.stBarEnd('done');
    await settle(h);
    // Five minutes of notes in all: two on the task's row, the three before it on the bar's own.
    expect(log(h)).toEqual([['study:notes', 'Notes', h.mack, 3], ['study:tasks', 'Notes', h.mack, 2]]);
    expect(total(h)).toBe(5);
  });

  it('time the clock takes back for idleness leaves the log too', async () => {
    const h = await setup();
    const notes = h.task('notes', 'Notes on Mack (1994)', 0, 0, 0, 20);
    h.ed.list.push({ id: 'page', name: 'Notes', typeId: 'canvas', isActive: true, isShowing: true });
    h.S.stBarBegin(await h.S.stRecTask(notes), { id: 'page' }, { subjectId: h.sid, units: [{ name: 'Mack (1994)', also: '' }] });
    key();
    await h.minutes(9, false);
    await settle(h);
    expect(total(h)).toBeGreaterThan(0);
    await h.minutes(3, false); // past the idle time with no input: the stretch is taken back
    await settle(h);
    expect(total(h)).toBe(0);
  });

  it('a paused bar over a notes page leaves a paper\'s PDF showing beside it to be read', async () => {
    const h = await setup();
    const notes = h.task('notes', 'Notes on Mack (1994)', 0, 0, 0, 20);
    h.ed.list.push({ id: 'page', name: 'Notes', typeId: 'canvas', isActive: false, isShowing: true });
    h.ed.list.push({ id: h.pdfId, name: 'Mack Guide.pdf', typeId: 'parallx.editor.pdf', filePath: h.pdf, isActive: true, isShowing: true });
    await h.S.stReadingFilesRead(h.S.stActivation());
    h.S.stBarBegin(await h.S.stRecTask(notes), { id: 'page' }, { subjectId: h.sid });
    h.S.stBarPause(true);
    expect(h.S.stReadingTargets()).toEqual([`${h.sid}|${h.mack}`]);
    expect(h.S.stBarPausedOverReading()).toBe(false);
  });

  it('a Read task tied to no paper takes its tick off the reading of the paper its title names', async () => {
    const h = await setup();
    const loose = h.task('read', 'Read Mack (1994), pages 1 to 6', 1, 6, 0, 10);
    h.sql.prepare('UPDATE st_tasks SET paper_id = 0 WHERE id = ?').run(loose);
    h.sql.prepare("INSERT INTO st_work_time (day, subject_id, unit_row, kind, seconds) VALUES (?, ?, ?, 'Reading', 240)").run(TODAY, h.sid, String(h.mack));
    await settle(h);
    expect(total(h)).toBe(4);
    await h.S.stRecTaskTick(loose, { today: TODAY });
    await settle(h);
    expect(total(h)).toBe(10); // the larger of the two, not 14
  });

  it('a guide two papers share is read for the session\'s paper, and a paused bar over it is not reading', async () => {
    const h = await setup();
    const clark = Number(h.sql.prepare('INSERT INTO st_papers (subject_id, name, ord, guide_pages, created_at) VALUES (?, ?, 2, 20, ?)').run(h.sid, 'Clark (2003)', Date.now()).lastInsertRowid);
    h.sql.prepare("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, page_reached, ord) VALUES (?, ?, 'guide', 'Guides/Mack Guide.pdf', '', 'Shared Guide', 20, 0, 1)").run(h.sid, clark);
    const onClark = h.task('read', 'Read Clark (2003), pages 1 to 6', 1, 6, 0, 30);
    h.sql.prepare('UPDATE st_tasks SET paper_id = ? WHERE id = ?').run(clark, onClark);
    h.ed.list.push({ id: h.pdfId, name: 'Mack Guide.pdf', typeId: 'parallx.editor.pdf', filePath: h.pdf, isActive: true, isShowing: true });
    await h.S.stReadingFilesRead(h.S.stActivation());
    // No session: the first paper with the file, as before.
    expect(h.S.stReadingTargets()).toEqual([`${h.sid}|${h.mack}`]);
    h.S.stBarBegin(await h.S.stRecTask(onClark), { id: h.pdfId }, { file: { id: 0, abs: h.pdf }, subjectId: h.sid });
    expect(h.S.stReadingTargets()).toEqual([`${h.sid}|${clark}`]);
    expect(h.S.stBarPausedOverReading()).toBe(false);
    h.S.stBarPause(true);
    expect(h.S.stBarPausedOverReading()).toBe(true);
    h.S.stBarPause(false);
    expect(h.S.stBarPausedOverReading()).toBe(false);
    await h.S.stBarEnd('stop');
    expect(h.S.stReadingTargets()).toEqual([`${h.sid}|${h.mack}`]);
  });
});
