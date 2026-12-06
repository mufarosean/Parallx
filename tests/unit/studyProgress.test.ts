// @vitest-environment jsdom
// studyProgress.test.ts — what Study reads of the tools' progress over the
// generated main.js: the providers as they are now (ext/study/src/28-progress.js)
// and a session limited to one last result (27-subject-record.js), against
// SQLite with every migration, the core's own progress registry, and the kit
// as the app has it. The Progress tab and the sidebar's bars are gone with
// Papers (piece 3 of the rebuild); a paper's doors on Home and Papers show
// what the tools report (studyHome.test.ts).
//
// What is held here: Study reads no provider until something shows progress,
// reads one again when it says its counts changed, drops one whose tool went,
// and listens to none once it is off; a paper's groups are counted together
// through the tool's own count; a tool's part opens through its own open; and
// a session limited to one last result asks only the questions whose own row
// is in that state now.

import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { progressProviderRegistry, type IProgressGroup, type IProgressProvider } from '../../src/services/progressProviders.js';
import { createUiApi } from '../../src/api/bridges/uiBridge.js';
import { installKitCommands } from '../../src/ui/kit.js';
import { scene } from '../../src/ui/scene.js';

// Node's built-in SQLite through require: the jsdom environment does not bundle node: modules.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

const NAMES = [
  '__testables', 'stCreateSubjectRecord', 'stInsertQuestions', 'stImportedToQuestion', 'stSubjectsReset', 'stSubjectScope', 'stFixedScopeQuestions', 'stCountScopeQuestions',
  'registerProgress', 'stProgressReset', 'stProgressWant', 'stProgressProviders', 'stProgressBuild', 'stProgressOpenItems', 'stCmdStudySubject',
  'createEditorPane', 'bus',
];
const MIGRATIONS = join(__dirname, '../../ext/study/db/migrations');

type Row = { pageId: string; title: string; values: Record<string, unknown> };
type Col = { id: string; name: string; type: string; config: Record<string, unknown> };
type Db = { id: string; title: string; columns: Col[]; rows: Row[]; trashed?: boolean };
type Any = Record<string, any>;

/** The core's door for canvas databases, in memory: values by column name, a change event after every write. */
function fakeDoor() {
  const dbs = new Map<string, Db>();
  const listeners = new Map<string, Set<(e: { kind: string }) => void>>();
  let n = 0;
  const id = (p: string) => `${p}-${String(++n).padStart(6, '0')}`;
  const fire = (dbId: string, kind: string) => { for (const l of [...(listeners.get(dbId) || [])]) l({ kind }); };
  const need = (dbId: string) => { const d = dbs.get(dbId); if (!d) throw new Error(`Database not found: ${dbId}`); return d; };
  const nameOf = (d: Db, name: string) => { const c = d.columns.find((x) => x.name.toLowerCase() === name.toLowerCase()); if (!c) throw new Error(`no column ${name}`); return c.name; };
  const TITLE: Col = { id: 'title', name: 'Name', type: 'title', config: {} };
  const door = {
    list: async () => [...dbs.values()].filter((d) => !d.trashed).map((d) => ({ id: d.id, title: d.title })),
    get: async (dbId: string) => { const d = dbs.get(dbId); return d ? { id: d.id, title: d.title, pageId: d.id, parentPageId: null, columns: [TITLE, ...d.columns.map((c) => ({ ...c }))], trashed: !!d.trashed } : null; },
    create: async (o: { title: string; columns?: Any[] }) => {
      const d: Db = { id: id('db'), title: o.title, columns: (o.columns || []).map((s) => ({ id: id('col'), name: s.name, type: s.type, config: { ...(s.config || {}) } })), rows: [] };
      dbs.set(d.id, d);
      return door.get(d.id);
    },
    createPage: async () => ({ id: id('page') }),
    ensureColumns: async (dbId: string, specs: Any[]) => {
      const d = need(dbId);
      for (const s of specs) if (!d.columns.some((c) => c.name.toLowerCase() === String(s.name).toLowerCase())) { d.columns.push({ id: id('col'), name: s.name, type: s.type, config: { ...(s.config || {}) } }); fire(dbId, 'columns'); }
      return [TITLE, ...d.columns];
    },
    listRows: async (dbId: string) => (need(dbId).trashed ? [] : need(dbId).rows).map((r) => ({ pageId: r.pageId, title: r.title, values: Object.fromEntries(Object.entries(r.values).filter(([, v]) => v !== null && v !== undefined && v !== '')) })),
    addRow: async (dbId: string, row: { title: string; values?: Record<string, unknown> }) => {
      const d = need(dbId); const values: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row.values || {})) values[nameOf(d, k)] = v;
      const made = { pageId: id('row'), title: row.title, values };
      d.rows.push(made); fire(dbId, 'rows');
      return { ...made, values: { ...values } };
    },
    updateRow: async (dbId: string, pageId: string, patch: { title?: string; values?: Record<string, unknown> }) => {
      const d = need(dbId); const r = d.rows.find((x) => x.pageId === pageId);
      if (!r) throw new Error('Row not found');
      for (const [k, v] of Object.entries(patch.values || {})) r.values[nameOf(d, k)] = v;
      if (patch.title !== undefined) r.title = patch.title;
      fire(dbId, 'cells');
    },
    onDidChange: (dbId: string, l: (e: { kind: string }) => void) => { if (!listeners.has(dbId)) listeners.set(dbId, new Set()); listeners.get(dbId)!.add(l); return { dispose: () => listeners.get(dbId)!.delete(l) }; },
    open: vi.fn(async () => {}),
  };
  /** What the person does in a table: the same store, the same events. */
  const person = {
    database: (title: string, columns: { name: string; type: string }[], rows: { title: string; values: Record<string, unknown> }[]) => {
      const d: Db = { id: id('db'), title, columns: columns.map((c) => ({ id: id('col'), name: c.name, type: c.type, config: {} })), rows: rows.map((r) => ({ pageId: id('row'), title: r.title, values: { ...r.values } })) };
      dbs.set(d.id, d);
      return d;
    },
    edit: (d: Db, title: string, values: Record<string, unknown>) => { Object.assign(d.rows.find((x) => x.title === title)!.values, values); fire(d.id, 'cells'); },
    add: (d: Db, title: string, values: Record<string, unknown>) => { d.rows.push({ pageId: id('row'), title, values }); fire(d.id, 'rows'); },
    trash: (d: Db) => { d.trashed = true; fire(d.id, 'rows'); },
  };
  return { door, person, byTitle: (t: string) => [...dbs.values()].find((d) => d.title === t)! };
}

function loadStudy(): Any {
  const src = readFileSync(join(__dirname, '../../ext/study/main.js'), 'utf8').replace(/^export\s+(?=(?:async\s+)?function|const|let)/gm, '');
  return new Function(`'use strict';\n${src}\nreturn { ${NAMES.map((x) => `${x}: typeof ${x} === 'undefined' ? undefined : ${x}`).join(', ')} };`)() as Any;
}

/** A tool's provider the test holds the strings of: its groups, its event, how often it was read. */
function tool(id: string, kind: string, groups: IProgressGroup[], { open = false } = {}) {
  const listeners = new Set<() => void>();
  const state = { groups, reads: 0, opened: [] as unknown[][] };
  const provider: IProgressProvider = {
    id, displayName: kind, toolId: 'test.tool',
    words: { good: 'Easy', middling: 'Medium', poor: 'Hard', rest: 'Not rated' },
    groups: async () => { state.reads += 1; return state.groups.map((g) => ({ ...g })); },
    onDidChange: (l) => { listeners.add(l); return { dispose: () => { listeners.delete(l); } }; },
    ...(open ? { open: async (groups: readonly string[], s: string) => { state.opened.push([[...groups], s]); return true; } } : {}),
  };
  return { provider, state, listeners, set(next: IProgressGroup[]) { state.groups = next; for (const l of [...listeners]) l(); } };
}
const g = (label: string, total: number, good = 0, middling = 0, poor = 0, group = label.toLowerCase()): IProgressGroup => ({ group, label, total, good, middling, poor });

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
async function until<T>(fn: () => T | Promise<T>, what: string, ms = 5000): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v as NonNullable<T>;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(10);
  }
}

let cleanup: (() => void)[] = [];
afterEach(() => { for (const fn of cleanup.reverse()) { try { fn(); } catch { /* already gone */ } } cleanup = []; document.body.innerHTML = ''; scene.reset(); });

function harness() {
  const S = loadStudy();
  const sql = new DatabaseSync(':memory:');
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) sql.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  const wrap = (fn: () => object) => { try { return { error: null, ...fn() }; } catch (e: any) { return { error: { message: e.message } }; } };
  const fake = fakeDoor();
  const settings: Record<string, unknown> = {};
  const calls = { commands: [] as { id: string; args: unknown[] }[], opened: [] as Any[], focused: [] as string[], picks: [] as Any[] };
  const editors: Any[] = [];
  const handlers = new Map<string, (...a: any[]) => any>();
  const api: Any = {
    database: {
      get: async (q: string, p: unknown[] = []) => wrap(() => ({ row: sql.prepare(q).get(...(p as any[])) ?? null })),
      all: async (q: string, p: unknown[] = []) => wrap(() => ({ rows: sql.prepare(q).all(...(p as any[])) })),
      run: async (q: string, p: unknown[] = []) => wrap(() => { const r = sql.prepare(q).run(...(p as any[])); return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }; }),
    },
    workspace: {
      getConfiguration: () => ({ get: (k: string, f: unknown) => (k in settings ? settings[k] : f), update: async (k: string, v: unknown) => { settings[k] = v; } }),
      workspaceFolders: [{ uri: 'file:///ws', name: 'ws' }], fs: { readdir: async () => [] },
    },
    canvas: { databases: fake.door },
    commands: {
      executeCommand: async (id: string, ...args: unknown[]) => {
        calls.commands.push({ id, args });
        if (id === 'progress.getRegistry') return progressProviderRegistry;
        const h = handlers.get(id);
        return h ? h(...args) : undefined;
      },
    },
    editors: {
      get openEditors() { return editors; },
      openEditor: async (o: Any) => { calls.opened.push(o); editors.push({ id: `parallx-community.study:study:${o.instanceId}`, ...o }); },
      focusEditor: async (id: string) => { calls.focused.push(id); },
      closeEditor: async () => {},
    },
    window: {
      showQuickPick: async (items: Any[], opts: Any) => { calls.picks.push({ items, opts }); return items[1]; },
      showInformationMessage: async () => undefined, showWarningMessage: async () => undefined,
    },
    icons: { hasIcon: () => true, createIconHtml: () => '' },
    ui: createUiApi(),
  };
  installKitCommands({ executeCommand: (id: string, ...args: unknown[]) => api.commands.executeCommand(id, ...args) });
  S.__testables.__setApi(api);
  const context = { subscriptions: [] as { dispose(): void }[] };
  cleanup.push(() => { for (const d of context.subscriptions) d.dispose(); S.stProgressReset(); S.stSubjectsReset(); });
  const register = (t: ReturnType<typeof tool>) => { const d = progressProviderRegistry.register(t.provider); cleanup.push(() => d.dispose()); return d; };
  return { S, sql, api, calls, settings, context, handlers, register, ...fake };
}

type BankRow = { stem: string; paper: string; result: string };
const q = (paper: string, n: number, result = ''): BankRow => ({ stem: `Q${n} about ${paper}?`, paper, result });
// Mack: 2 right, 1 partly, 1 wrong, 1 not yet. Clark: 1 wrong, 1 not yet. Venter: 2 right.
const PAPERS = ['Mack', 'Clark', 'Venter'];
const BANK_ROWS = [q('Mack', 1, 'right'), q('Mack', 2, 'right'), q('Mack', 3, 'partly'), q('Mack', 4, 'wrong'), q('Mack', 5), q('Clark', 6, 'wrong'), q('Clark', 7), q('Venter', 8, 'right'), q('Venter', 9, 'right')];

/** A subject on Study's record with its own questions, each with what its answers came to on its own row. */
async function subject(rows: BankRow[] = BANK_ROWS) {
  const h = harness();
  const made = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
  PAPERS.forEach((name, i) => h.sql.prepare('INSERT INTO st_papers (subject_id, name, ord, created_at) VALUES (?, ?, ?, 1)').run(made.id, name, i + 1));
  await h.S.stInsertQuestions(rows.map((r, i) => h.S.stImportedToQuestion({ kind: 'short', question: r.stem, answer: `A${i + 1}`, paper: r.paper }, { origin: 'provider', bankId: made.bankId, providerId: `subject:${made.id}`, ref: `r${i + 1}` })));
  for (const r of rows) if (r.result) h.sql.prepare('UPDATE st_questions SET attempts = 1, last_result = ? WHERE stem = ?').run(r.result, r.stem);
  return { ...h, subject: made };
}
async function started(h: Awaited<ReturnType<typeof subject>>) {
  h.S.registerProgress(h.context);
  await until(() => h.calls.commands.some((c) => c.id === 'progress.getRegistry'), 'the registry request');
  await wait(0);
}
/** The tools' counts by paper, as a paper's doors read them (stProgressBuild over the providers as they are now). */
const papersView = (h: Awaited<ReturnType<typeof subject>>) => h.S.stProgressBuild({ units: PAPERS.map((name) => ({ name })), questions: null, providers: h.S.stProgressProviders() });

describe('the providers as they are now', () => {
  it('reads no provider until something shows progress, then each once', async () => {
    const h = await subject();
    const problems = tool('test.problems', 'Problems', [g('Clark', 10, 3, 1, 2)]);
    h.register(problems);
    await started(h);
    expect(problems.listeners.size).toBe(1);
    await wait(40);
    expect(problems.state.reads).toBe(0);
    expect(h.S.stProgressProviders()).toEqual([{ id: 'test.problems', kind: 'Problems', words: problems.provider.words, canOpen: false, groups: [] }]);
    h.S.stProgressWant();
    h.S.stProgressWant();
    await until(() => h.S.stProgressProviders()[0].groups.length, 'the groups');
    expect(problems.state.reads).toBe(1);
    expect(h.S.stProgressProviders()[0].groups).toEqual([g('Clark', 10, 3, 1, 2)]);
  });

  it('reads a provider again when it says its counts changed, and tells whoever shows progress', async () => {
    const h = await subject();
    const problems = tool('test.problems', 'Problems', [g('Clark', 10, 3, 1, 2)]);
    h.register(problems);
    await started(h);
    h.S.stProgressWant();
    await until(() => problems.state.reads === 1, 'the first read');
    const heard = vi.fn();
    cleanup.push(h.S.bus.on('progress', heard));
    problems.set([g('Clark', 10, 4, 1, 2)]);
    await until(() => h.S.stProgressProviders()[0].groups[0].good === 4, 'the new counts');
    expect(problems.state.reads).toBe(2);
    expect(heard).toHaveBeenCalled();
  });

  it('takes in a provider registered later, and drops one whose tool went, with its listener', async () => {
    const h = await subject();
    await started(h);
    h.S.stProgressWant();
    const cards = tool('test.cards', 'Cards', [g('mack', 5, 2, 1, 1)]);
    const reg = h.register(cards);
    await until(() => h.S.stProgressProviders().some((p: Any) => p.id === 'test.cards' && p.groups.length), 'the new provider read');
    expect(cards.listeners.size).toBe(1);
    reg.dispose();
    expect(h.S.stProgressProviders()).toEqual([]);
    expect(cards.listeners.size).toBe(0);
  });

  it('a provider that throws, or lists what is not a group, shows nothing and breaks nothing', async () => {
    const h = await subject();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    cleanup.push(() => warn.mockRestore());
    const broken = tool('test.broken', 'Broken', []);
    broken.provider.groups = async () => { throw new Error('no'); };
    const odd = tool('test.odd', 'Odd', []);
    odd.provider.groups = async () => [null, 'x', { label: 'Mack', total: '4', good: 9 }] as never;
    h.register(broken); h.register(odd);
    await started(h);
    h.S.stProgressWant();
    await until(() => h.S.stProgressProviders()[1].groups.length, 'the odd provider read');
    await wait(20);
    expect(h.S.stProgressProviders()[0].groups).toEqual([]);
    expect(h.S.stProgressProviders()[1].groups).toEqual([{ group: '', label: 'Mack', total: '4', good: 9, middling: undefined, poor: undefined }]);
    const row = papersView(h).rows.find((r: Any) => r.name === 'Mack');
    expect(row.kinds.map((k: Any) => [k.kind, k.counts])).toEqual([['Odd', [4, 0, 0, 0]]]);
  });

  it('keeps the last counts when a later read fails, and asks again the next time progress is shown', async () => {
    const h = await subject();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    cleanup.push(() => warn.mockRestore());
    const problems = tool('test.problems', 'Problems', [g('Clark', 10, 3, 1, 2)]);
    h.register(problems);
    await started(h);
    h.S.stProgressWant();
    await until(() => problems.state.reads === 1, 'the first read');
    await wait(0);
    const good = problems.provider.groups;
    let failures = 0;
    problems.provider.groups = async () => { failures += 1; throw new Error('busy'); };
    problems.set([g('Clark', 10, 9)]);
    await until(() => failures === 1, 'the failed read');
    await wait(20);
    expect(h.S.stProgressProviders()[0].groups).toEqual([g('Clark', 10, 3, 1, 2)]);
    expect(papersView(h).rows.find((r: Any) => r.name === 'Clark').kinds.map((k: Any) => k.kind)).toEqual(['Problems']);
    // The next thing that shows progress asks again, with no change from the tool; once it answers, nothing more is asked.
    problems.provider.groups = good;
    h.S.stProgressWant();
    await until(() => h.S.stProgressProviders()[0].groups[0].good === 9, 'the retry');
    h.S.stProgressWant();
    await wait(20);
    expect([problems.state.reads, failures]).toEqual([2, 1]);
  });

  it('a tool that never answers is asked again only when progress is shown again, and is said once', async () => {
    const h = await subject();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    cleanup.push(() => warn.mockRestore());
    const broken = tool('test.broken', 'Broken', []);
    let reads = 0;
    broken.provider.groups = async () => { reads += 1; throw new Error('no'); };
    h.register(broken);
    await started(h);
    h.S.stProgressWant();
    await until(() => reads === 1, 'the first read');
    await wait(40);
    expect(reads).toBe(1);
    h.S.stProgressWant();
    await until(() => reads === 2, 'the read asked for again');
    await wait(40);
    expect(reads).toBe(2);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('counts a unit\'s groups together through the tool\'s own count, once per card, and again when the tool changes', async () => {
    const h = await subject();
    // One card in the deck Mack, tagged mack too: two groups, one card. Clark has one group.
    let cards = { mack: [5, 2, 0, 1], both: [5, 2, 0, 1] };
    const t = tool('test.cards', 'Cards', [g('mack', 1, 0, 0, 1, 'tag:mack'), g('Mack', 5, 2, 0, 1, 'deck:1'), g('clark', 3, 1, 0, 0, 'tag:clark')]);
    const counts: string[][] = [];
    t.provider.count = async (groups) => {
      counts.push([...groups]);
      const c = groups.includes('tag:clark') ? [cards.both[0] + 3, cards.both[1] + 1, 0, cards.both[3]] : cards.mack;
      return { total: c[0], good: c[1], middling: c[2], poor: c[3] };
    };
    h.register(t);
    await started(h);
    h.S.stProgressWant();
    const heard = vi.fn();
    cleanup.push(h.S.bus.on('progress', heard));
    const view = () => papersView(h);
    const cardsOf = (name: string) => (view().rows.find((r: Any) => r.name === name).kinds.find((k: Any) => k.kind === 'Cards') || {}).counts;
    await until(() => cardsOf('Mack'), 'the counted bar');
    expect(cardsOf('Mack')).toEqual([2, 0, 1, 2]);
    expect(cardsOf('Clark')).toEqual([1, 0, 0, 2]);
    expect(view().totals.find((x: Any) => x.kind === 'Cards').counts).toEqual([3, 0, 1, 4]);
    expect(counts.map((c) => c.join('+')).sort()).toEqual(['deck:1+tag:clark+tag:mack', 'deck:1+tag:mack']);
    expect(heard).toHaveBeenCalled();
    // The card is rated Good: the groups and the counted sets arrive together, the bar never falls back to a sum.
    cards = { mack: [5, 3, 0, 0], both: [5, 3, 0, 0] };
    const seen: number[][] = [];
    cleanup.push(h.S.bus.on('progress', () => { const c = cardsOf('Mack'); if (c) seen.push(c); }));
    t.set([g('mack', 1, 1, 0, 0, 'tag:mack'), g('Mack', 5, 3, 0, 0, 'deck:1'), g('clark', 3, 1, 0, 0, 'tag:clark')]);
    await until(() => (cardsOf('Mack') || [])[0] === 3, 'the new count');
    expect(cardsOf('Mack')).toEqual([3, 0, 0, 2]);
    expect(seen.every((c) => c[0] + c[1] + c[2] + c[3] === 5)).toBe(true);
  });

  it('once Study is off, listens to no provider and reads none, whatever they say', async () => {
    const h = await subject();
    const problems = tool('test.problems', 'Problems', [g('Clark', 10, 3, 1, 2)]);
    h.register(problems);
    await started(h);
    h.S.stProgressWant();
    await until(() => problems.state.reads === 1, 'the first read');
    for (const d of h.context.subscriptions) d.dispose();
    h.S.stProgressReset();
    expect(problems.listeners.size).toBe(0);
    problems.set([g('Clark', 10, 10)]);
    const late = tool('test.late', 'Late', [g('Mack', 1)]);
    h.register(late);
    await wait(120);
    expect(problems.state.reads).toBe(1);
    expect(late.state.reads).toBe(0);
    expect(late.listeners.size).toBe(0);
    expect(h.S.stProgressProviders()).toEqual([]);
  });

  it('opens a tool on a part: the provider\'s own open, on every group the unit matched', async () => {
    const h = await subject();
    const drills = tool('test.drills', 'Drills', [g('Mack', 9, 4, 2, 1), g('Mack 1994', 7, 1, 0, 5, 'mack1994')], { open: true });
    h.register(drills);
    await started(h);
    h.S.stProgressWant();
    await until(() => drills.state.reads === 1, 'the read');
    await wait(0);
    expect(await h.S.stProgressOpenItems('test.drills', ['mack', 'mack1994'], 'poor')).toBe(true);
    expect(await h.S.stProgressOpenItems('test.drills', ['mack'], 'good')).toBe(true);
    expect(await h.S.stProgressOpenItems('test.drills', [], 'good')).toBe(false);
    expect(drills.state.opened).toEqual([[['mack', 'mack1994'], 'poor'], [['mack'], 'good']]);
    expect(await h.S.stProgressOpenItems('test.drills', ['mack'], 'sideways')).toBe(false);
    expect(await h.S.stProgressOpenItems('test.nobody', ['mack'], 'good')).toBe(false);
  });
});

describe('a session limited to one last result', () => {
  it('is the paper\'s scope with a filter: only the questions whose own row is in that state now', async () => {
    const h = await subject();
    const scope = (unit: string, result?: string) => ({ ...h.S.stSubjectScope(h.subject, unit), ...(result ? { result } : {}) });
    const stems = async (s: Any) => (await h.S.stFixedScopeQuestions(s)).map((x: Any) => x.stem).sort();
    expect(await stems(scope('Mack'))).toHaveLength(5);
    expect(await stems(scope('Mack', 'good'))).toEqual(['Q1 about Mack?', 'Q2 about Mack?']);
    expect(await stems(scope('Mack', 'middling'))).toEqual(['Q3 about Mack?']);
    expect(await stems(scope('Mack', 'poor'))).toEqual(['Q4 about Mack?']);
    expect(await stems(scope('Mack', 'rest'))).toEqual(['Q5 about Mack?']);
    expect(await stems(scope('Venter', 'poor'))).toEqual([]);
    expect(await h.S.stCountScopeQuestions(scope('Clark', 'poor'))).toBe(1);

    h.sql.prepare("UPDATE st_questions SET last_result = 'right' WHERE stem = 'Q4 about Mack?'").run();
    expect(await stems(scope('Mack', 'poor'))).toEqual([]);
    expect(await stems(scope('Mack', 'good'))).toHaveLength(3);
  });

  it('Study a Subject… takes the state as its third argument and opens the setup on it', async () => {
    const h = await subject();
    await h.S.stCmdStudySubject(h.subject.id, 'mack', 'poor');
    expect(h.calls.opened.at(-1)).toMatchObject({ instanceId: 'setup' });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const pane = h.S.createEditorPane(host, { instanceId: 'setup' });
    cleanup.push(() => pane.dispose());
    await until(() => host.querySelector('.st-sheet__count'), 'the setup sheet');
    expect(host.querySelector('.st-sheet')!.textContent).toContain('Exam 7 · Mack · Wrong');
    expect(host.querySelector('.st-sheet__count')!.textContent).toMatch(/^1 question\b/);
  });
});
