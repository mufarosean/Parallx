// companionTools.test.ts — what the tools that are on tell the companion:
// their records, what they expect, and what they report, on a real SQLite
// database for the Record.

import { describe, expect, it, vi } from 'vitest';
import { realSqlite } from './realSqlite';
import { CompanionService } from '../../src/services/companion/companionService';
import type { ICompanionDatabase } from '../../src/services/companion/companionStore';
import { createCompanionTools } from '../../src/services/companion/companionReaders';
import { createCompanionApi } from '../../src/api/companionApi';
import { ServiceCollection } from '../../src/services/serviceCollection';
import { ICompanionService } from '../../src/services/companion/companionService';
import { registerPlannerWithCompanion } from '../../src/built-in/planner/plannerCompanion';
import { Emitter } from '../../src/platform/events';
// @ts-expect-error a plain JS module of the extension
import { fcCompanionExpectations, fcCompanionRecord, fcCompanionSearch } from '../../ext/flashcards/companion.js';
// @ts-expect-error a plain JS module of the extension
import { budgetCompanionBill, budgetCompanionRecord, budgetCompanionSearch, budgetRegisterCompanion, budgetSyncLine, budgetSyncSummary } from '../../ext/budget/companion.js';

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

function rig() {
  const companion = new CompanionService();
  companion.attachDatabase(database());
  const services = new ServiceCollection();
  services.registerInstance(ICompanionService, companion);
  const apiFor = (toolId: string) => {
    const subscriptions: Array<{ dispose(): void }> = [];
    return { api: createCompanionApi(toolId, `Name of ${toolId}`, services, subscriptions), off: () => { for (const s of subscriptions.splice(0)) s.dispose(); } };
  };
  const token = { isCancellationRequested: false, onCancellationRequested: vi.fn(() => ({ dispose: vi.fn() })) } as never;
  const tools = Object.fromEntries(createCompanionTools(companion).map((t) => [t.name, t]));
  const ask = async (name: string, args: Record<string, unknown> = {}) => (await tools[name].handler(args, token, {} as never)).content;
  return { companion, apiFor, ask };
}

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

describe('a tool\'s records', () => {
  it('are found by the service and by the model\'s tool while the tool is on, and gone at once when it is off', async () => {
    const r = rig();
    const notes = r.apiFor('ext.notes');
    notes.api.registerRecords({
      kind: 'note', label: 'Notes',
      search: async (q) => [{ id: 'n1', title: 'Chain ladder notes', text: 'Development factors', uri: 'parallx://notes/note/n1' }].filter((x) => x.title.toLowerCase().includes(q.toLowerCase())),
    });
    expect(r.companion.listRecordSources()).toEqual([{ toolId: 'ext.notes', toolName: 'Name of ext.notes', kind: 'note', label: 'Notes' }]);
    expect(await r.companion.searchRecords('chain')).toEqual([
      { id: 'n1', title: 'Chain ladder notes', text: 'Development factors', uri: 'parallx://notes/note/n1', toolId: 'ext.notes', toolName: 'Name of ext.notes', kind: 'note', label: 'Notes' },
    ]);
    const told = await r.ask('companion_search_records', { query: 'chain' });
    expect(told).toContain('Chain ladder notes');
    expect(told).toContain('Name of ext.notes');
    expect(told).toContain('parallx://notes/note/n1');

    notes.off();
    expect(r.companion.listRecordSources()).toEqual([]);
    expect(await r.companion.searchRecords('chain')).toEqual([]);
    expect(await r.ask('companion_search_records', { query: 'chain' })).toMatch(/No tool that is turned on/);
    r.companion.dispose();
  });

  it('come from every source in turn, and a source that throws or never answers is left out', async () => {
    vi.useFakeTimers();
    const r = rig();
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `a${i}`, title: `Alpha ${i}` }));
    r.apiFor('ext.a').api.registerRecords({ kind: 'a', label: 'As', search: async () => many });
    r.apiFor('ext.b').api.registerRecords({ kind: 'b', label: 'Bs', search: async () => [{ id: 'b1', title: 'Beta' }] });
    r.apiFor('ext.bad').api.registerRecords({ kind: 'x', label: 'Xs', search: async () => { throw new Error('broken'); } });
    r.apiFor('ext.slow').api.registerRecords({ kind: 's', label: 'Ss', search: () => new Promise(() => undefined) });
    const pending = r.companion.searchRecords('a', { limit: 5 });
    await vi.advanceTimersByTimeAsync(5_000);
    const found = await pending;
    vi.useRealTimers();
    expect(found).toHaveLength(5);
    expect(found.map((f) => f.title)).toContain('Beta');
    expect(found.every((f) => f.toolId === 'ext.a' || f.toolId === 'ext.b')).toBe(true);
    r.companion.dispose();
  });
});

describe('what a tool expects', () => {
  it('is due once its time has passed and pending before, names its tool, and is told to the model', async () => {
    const r = rig();
    const now = Date.now();
    const tool = r.apiFor('ext.bills');
    tool.api.registerExpectations({
      list: async () => [
        { id: 'rent', objective: 'Rent is due', dueAt: now - 60_000 },
        { id: 'power', objective: 'Power bill is due', dueAt: now + 86_400_000 },
        { id: 'done', objective: 'Water bill is due', dueAt: now - 60_000, state: 'met' },
      ],
    });
    const held = await r.companion.listExpectations();
    expect(held.map((e) => [e.id, e.state, e.toolId])).toEqual([
      ['tool:ext.bills:rent', 'due', 'ext.bills'],
      ['tool:ext.bills:power', 'pending', 'ext.bills'],
      ['tool:ext.bills:done', 'met', 'ext.bills'],
    ]);
    const told = await r.ask('companion_expectations');
    expect(told).toContain('[due] Rent is due');
    expect(told).toContain('[pending] Power bill is due');
    expect(told).toContain('Name of ext.bills');

    tool.off();
    expect(await r.companion.listExpectations()).toEqual([]);
    expect(await r.ask('companion_expectations')).toMatch(/Nothing is expected/);
    r.companion.dispose();
  });

  it('tells its listeners when a tool says its expectations changed', async () => {
    const r = rig();
    const changed = new Emitter<void>();
    const seen = vi.fn();
    r.companion.onDidChangeExpectations(seen);
    r.apiFor('ext.bills').api.registerExpectations({ list: async () => [], onDidChange: (l) => changed.event(() => l()) });
    seen.mockClear();
    changed.fire();
    expect(seen).toHaveBeenCalledTimes(1);
    r.companion.dispose();
  });
});

describe('what a tool says and reports', () => {
  it('writes an event to the record as that tool\'s', async () => {
    const r = rig();
    r.apiFor('ext.budget').api.note({ verb: 'synced', object: '14 emails', detail: '3 need review' });
    await settle();
    const [entry] = await r.companion.getRecord();
    expect(entry.kind).toBe('note');
    expect(entry.actor).toBe('ext.budget');
    expect(entry.text).toBe('synced 14 emails: 3 need review');
    expect(entry.data).toMatchObject({ event: true, verb: 'synced', object: '14 emails', origin: 'ext.budget' });
    r.companion.dispose();
  });

  it('has a run in the record entry by entry while it is going, under one run id', async () => {
    const r = rig();
    const run = r.apiFor('ext.budget').api.beginRun({ label: 'Reading emails' });
    run.report('3 emails to read.');
    await settle();
    let entries = await r.companion.getRecord();
    expect(entries.map((e) => e.kind)).toEqual(['wake', 'note']);
    run.report('Email 1 of 3: "Receipt", taken to be a transaction.');
    await settle();
    entries = await r.companion.getRecord();
    expect(entries).toHaveLength(3);
    run.end('1 confirmed.', { ok: true });
    run.report('too late');
    await settle();
    entries = await r.companion.getRecord();
    expect(entries.map((e) => e.kind)).toEqual(['wake', 'note', 'note', 'check']);
    expect(new Set(entries.map((e) => e.data?.runId)).size).toBe(1);
    expect(entries.every((e) => e.data?.origin === 'ext.budget')).toBe(true);
    expect(entries.at(-1)?.data?.ok).toBe(true);
    expect(entries.at(-1)?.text).toBe('Reading emails: 1 confirmed.');
    r.companion.dispose();
  });
});

describe('the Planner, told to the companion', () => {
  function planner() {
    const changed = new Emitter<unknown>();
    const task = (over: Record<string, unknown>) => ({
      id: 't1', title: 'File the tax return', description: 'Form 1040', status: 'planned', dueAt: null, reminderAt: null, reminderFired: false,
      completedAt: null, tags: ['money'], calendarId: null, color: null, sourceUri: null, sourceProvider: null, sourceId: null, createdAt: 1, updatedAt: 2, ...over,
    });
    const tasks = [task({}), task({ id: 't2', title: 'Renew passport', status: 'done', dueAt: 5 }), task({ id: 't3', title: 'Book the exam', dueAt: 1_000 })];
    const data = {
      listTasks: async (q: { status?: readonly string[] | string } = {}) => {
        const want = q.status ? (Array.isArray(q.status) ? q.status : [q.status]) : ['reviewing', 'planned', 'done'];
        return tasks.filter((t) => want.includes(t.status as string)) as never;
      },
      onDidChange: changed.event,
    };
    return { data, changed, tasks };
  }

  it('finds a task by its title, and holds an open task with a time as expected', async () => {
    const r = rig();
    const p = planner();
    const opened: string[] = [];
    const subs = registerPlannerWithCompanion(r.companion, p.data as never, (id) => opened.push(id));
    const found = await r.companion.searchRecords('tax');
    expect(found.map((f) => [f.title, f.kind, f.label, f.uri])).toEqual([['File the tax return', 'task', 'Tasks', 'parallx://planner/task/t1']]);
    found[0].open?.();
    expect(opened).toEqual(['t1']);
    // The done task with a time is no longer held; the open one with a time is.
    expect((await r.companion.listExpectations()).map((e) => [e.objective, e.state])).toEqual([['Book the exam', 'due']]);
    for (const s of subs) s.dispose();
    expect(await r.companion.searchRecords('tax')).toEqual([]);
    expect(await r.companion.listExpectations()).toEqual([]);
    r.companion.dispose();
  });
});

describe('Flashcards and Budget, shaped for the companion', () => {
  it('makes a card a record with its link', () => {
    expect(fcCompanionRecord({ id: 7, front: '<b>Chain ladder</b>  assumes?', back: 'Stable development', deck: 'Exam 7', last_reviewed_at: 9 })).toEqual({
      id: '7', title: 'Chain ladder assumes?', text: 'Deck: Exam 7. Back: Stable development', uri: 'parallx://flashcards/card/7', updatedAt: 9,
    });
  });

  it('holds the review as due by what Flashcards calls due now, with new cards said apart', () => {
    expect(fcCompanionExpectations({ due: 3, fresh: 2, next: 5 })).toEqual([
      { id: 'review', objective: 'Review 3 cards that are due', state: 'due', detail: '2 new cards wait to be started.' },
    ]);
    expect(fcCompanionExpectations({ due: 1, fresh: 0, next: 5 })).toEqual([{ id: 'review', objective: 'Review 1 card that is due', state: 'due' }]);
    // Only new cards: nothing is due.
    expect(fcCompanionExpectations({ due: 0, fresh: 2, next: null })).toEqual([]);
    expect(fcCompanionExpectations({ due: 0, fresh: 0, next: 12345 })).toEqual([{ id: 'review', objective: 'Review the next card when it falls due', dueAt: 12345 }]);
  });

  it('makes a transaction a record and a recurring bill an expectation', () => {
    const rec = budgetCompanionRecord({ id: 'tx1', merchant: 'Trader Joe\'s', amount_cents: -4321, currency: 'USD', transaction_date: '2026-11-28', status: 'review', notes: null, category: 'Groceries' });
    expect(rec.title).toBe('Trader Joe\'s');
    expect(rec.text).toBe('-$43.21 on 2026-11-28. Category: Groceries. Waiting for review.');
    expect(rec.uri).toBe('parallx://budget/transaction/tx1');
    const bill = budgetCompanionBill({ id: 'r1', display_name: 'Rent', merchant_pattern: 'landlord', cadence: 'monthly', avg_amount_cents: 180000, next_due_date: '2026-12-01' });
    // His date, on his clock: the first of December here, whatever the zone.
    expect(bill).toEqual({ id: 'r1', objective: 'Rent is due', dueAt: new Date(2026, 11, 1).getTime(), detail: 'monthly, about $1800.00' });
    expect(new Date(bill.dueAt).getDate()).toBe(1);
  });

  it('says each email as it is read and what it was taken to be, and how the reading ended', () => {
    expect(budgetSyncLine({ kind: 'progress', stage: 'fetched', detail: { totalMessages: 3 } })).toBe('3 emails to read.');
    expect(budgetSyncLine({ kind: 'progress', stage: 'classified', detail: { processed: 2, total: 3, subject: 'Your receipt', from: '', taken: 'a transaction' } }))
      .toBe('Email 2 of 3: "Your receipt", taken to be a transaction.');
    expect(budgetSyncLine({ kind: 'progress', stage: 'classify', detail: {} })).toBeNull();
    expect(budgetSyncLine({ kind: 'progress', stage: 'recorded', detail: { merchant: 'ZORBMART GROCER', amountCents: 1234, txType: 'purchase', status: 'review' } }))
      .toBe('Recorded a purchase at ZORBMART GROCER, $12.34, for you to review.');
    expect(budgetSyncSummary({ confirmed: 2, review: 1, duplicates: 0, snapshot: 0, skipped: 4, stalled: 1 })).toBe(
      '3 transactions recorded, 2 confirmed, 1 for review, 0 possible duplicates, 0 balances, 4 already read, 1 left for the next sync (the model stalled).');
    expect(budgetSyncSummary({}, true)).toBe('Stopped before any email was read.');
  });

  it('reports a sync into the record as it goes, and its real error when it fails', async () => {
    const r = rig();
    const listeners = new Set<(e: unknown) => void>();
    const tool = r.apiFor('ext.budget');
    const subs = budgetRegisterCompanion({ companion: tool.api } as never, {
      all: async () => [],
      onSyncEvent: (fn: (e: unknown) => void) => { listeners.add(fn); return () => listeners.delete(fn); },
      onLedgerChanged: () => () => undefined,
    });
    const emit = (e: unknown) => { for (const l of listeners) l(e); };
    emit({ kind: 'start', runId: 'r1' });
    emit({ kind: 'progress', runId: 'r1', stage: 'fetched', detail: { totalMessages: 1 } });
    await settle();
    expect((await r.companion.getRecord()).map((e) => e.text)).toEqual(['Reading emails for the budget began.', '1 email to read.']);
    emit({ kind: 'error', runId: 'r1', message: 'No Gmail server is connected.', counts: {} });
    await settle();
    const last = (await r.companion.getRecord()).at(-1)!;
    expect(last.kind).toBe('check');
    expect(last.data?.ok).toBe(false);
    expect(last.text).toContain('No Gmail server is connected.');
    for (const s of subs) s.dispose();
    expect(listeners.size).toBe(0);
    r.companion.dispose();
  });
});

describe('records in Quick Open', () => {
  it('asks each tool with the typed words, so a record is found however many the tool holds', async () => {
    const { registerRecordsQuickOpen } = await import('../../src/services/companion/companionReaders');
    const { getQuickOpenSources } = await import('../../src/services/quickOpenSources');
    const { collectSourceRows } = await import('../../src/commands/quickOpenRanking');
    const r = rig();
    const many = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, title: `Record ${i}` }));
    const asked: string[] = [];
    r.apiFor('ext.many').api.registerRecords({
      kind: 'thing', label: 'Things',
      search: async (q, limit) => { asked.push(q); return many.filter((m) => m.title.toLowerCase().includes(q.toLowerCase())).slice(0, limit); },
      recent: async (limit) => many.slice(0, limit),
    });
    const opened: string[] = [];
    const reg = registerRecordsQuickOpen(r.companion, (uri) => opened.push(uri));
    const source = getQuickOpenSources().filter((s) => s.id === 'companion.records');
    expect(await collectSourceRows('', source, 50)).toEqual([]);
    const rows = await collectSourceRows('Record 987', source, 50);
    expect(rows.map((x) => x.label)).toEqual(['Record 987']);
    expect(asked).toEqual(['Record 987']);
    reg.dispose();
    r.companion.dispose();
  });
});

describe('a tool\'s own search', () => {
  it('finds a transaction by two words that are apart, and not by a word that is nowhere', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT)`);
    db.exec(`CREATE TABLE transactions (id TEXT PRIMARY KEY, merchant TEXT, amount_cents INTEGER, currency TEXT, transaction_date TEXT, status TEXT, notes TEXT, category_id TEXT)`);
    db.exec(`INSERT INTO categories VALUES ('c1', 'Groceries')`);
    db.exec(`INSERT INTO transactions VALUES ('t1', 'Trader Joe''s', -4321, 'USD', '2026-11-28', 'confirmed', 'weekly shop', 'c1'), ('t2', '100%_OFF Store', -100, 'USD', '2026-11-27', 'confirmed', NULL, NULL)`);
    const find = (query: string) => { const q = budgetCompanionSearch(query, 10); return (db.prepare(q.sql).all(...q.params) as Array<{ id: string }>).map((r) => r.id); };
    expect(find('trader groceries')).toEqual(['t1']);
    expect(find('weekly joe')).toEqual(['t1']);
    expect(find('trader pharmacy')).toEqual([]);
    // A percent sign or an underscore in the words is itself, not a wildcard.
    expect(find('100%_off')).toEqual(['t2']);
    expect(find('')).toEqual(['t1', 't2']);
  });

  it('finds a card by words from its front and its back', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE fc_decks (id INTEGER PRIMARY KEY, name TEXT, archived INTEGER DEFAULT 0)`);
    db.exec(`CREATE TABLE fc_cards (id INTEGER PRIMARY KEY, deck_id INTEGER, front TEXT, back TEXT, due_at INTEGER, last_reviewed_at INTEGER)`);
    db.exec(`INSERT INTO fc_decks VALUES (1, 'Exam 7', 0), (2, 'Old', 1)`);
    db.exec(`INSERT INTO fc_cards VALUES (1, 1, 'Chain ladder assumes?', 'Stable development', 0, 5), (2, 2, 'Chain ladder archived', 'x', 0, 9)`);
    const find = (query: string) => { const q = fcCompanionSearch(query, 10); return (db.prepare(q.sql).all(...q.params) as Array<{ id: number }>).map((r) => r.id); };
    expect(find('ladder stable')).toEqual([1]);
    expect(find('exam chain')).toEqual([1]);
    expect(find('ladder bornhuetter')).toEqual([]);
  });

describe('what ran in the background, read from chat', () => {
  it('lists the runs with their steps, and gives one run in full with what its tools were called with', async () => {
    const r = rig();
    expect(await r.ask('companion_runs')).toMatch(/Nothing has run in the background/);
    const run = r.companion.beginRun('s1', { origin: 'dashboard', label: 'News Brief' });
    await r.companion.tap.toolWillRun('s1', 'dashboard_render_widget', { title: 'News Brief', content: 'Jeff Traylor: last game is the title game.' }, 'Deliver the brief');
    await r.companion.tap.toolDidRun('s1', 'dashboard_render_widget', { content: 'Delivered 41 characters to widget w-news.' });
    run.dispose();
    await settle();
    const list = await r.ask('companion_runs');
    expect(list).toMatch(/^Run \d+: News Brief \(Done, /);
    expect(list).toContain('Delivered 41 characters to widget w-news.');
    const n = Number(/^Run (\d+):/.exec(list)![1]);
    const full = await r.ask('companion_runs', { run: n });
    expect(full).toContain('Jeff Traylor: last game is the title game.');
    expect(full).toContain('[result] dashboard_render_widget: Delivered 41 characters');
    expect(await r.ask('companion_runs', { run: 999_999 })).toMatch(/There is no run 999999/);
    r.companion.dispose();
  });
});
});
