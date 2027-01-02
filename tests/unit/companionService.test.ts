// companionService.test.ts — the companion's loop, on a real SQLite database
// and the real routine service, with the clock in the test's hands.
//
// Schedules here are "every hour" from when the routine was made, so nothing
// depends on the machine's time zone.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { realSqlite } from './realSqlite';
import { WorkflowService } from '../../src/services/workflows/workflowService';
import type { WorkflowExecutionDeps } from '../../src/services/workflows/workflowRunner';
import { CompanionService } from '../../src/services/companion/companionService';
import type { ICompanionDatabase } from '../../src/services/companion/companionStore';
import { currentPeriod } from '../../src/services/companion/companionSchedule';

const T0 = Date.UTC(2026, 0, 15, 12, 0, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;

function database(): ICompanionDatabase {
  const { db } = realSqlite();
  const p = (params?: unknown[]) => (params ?? []) as never[];
  return {
    isOpen: true,
    run: async (sql, params) => {
      const r = db.prepare(sql).run(...p(params));
      return { lastInsertRowid: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    get: async (sql, params) => (db.prepare(sql).get(...p(params)) ?? null) as never,
    all: async (sql, params) => db.prepare(sql).all(...p(params)) as never,
  };
}

const quoteFlow = (expect?: { kind: string }) => ({
  name: 'Daily quote', class: 'quiet' as const, enabled: true, source: 'user' as const,
  nodes: [
    { id: 't', label: 'Every hour', kind: 'trigger.schedule' as const, spec: { kind: 'interval' as const, every: '1h' } },
    { id: 'a', label: 'Find a quote', kind: 'action.agentTurn' as const, prompt: 'Find a new quote and add it to Quotes.', ...(expect ? { expect } : {}) },
  ],
  edges: [{ from: 't', to: 'a' }],
});

interface Rig {
  companion: CompanionService;
  workflows: WorkflowService;
  turns: Array<{ prompt: string; initiator: string; attemptId?: string }>;
  /** What the model does on each turn: gets the tap to speak through. */
  onTurn: (act: (tool: string, result: { content: string; isError?: boolean }) => Promise<void>, say: (text: string) => void, n: number) => Promise<void>;
  rows: { n: number };
}

function rig(opts: { expect?: { kind: string } | null } = {}): Rig {
  const turns: Rig['turns'] = [];
  const rows = { n: 0 };
  const companion = new CompanionService({ retryDelaysMs: [5 * MIN, 30 * MIN], tickMs: 30_000 });
  const workflows = new WorkflowService();
  const self: Rig = { companion, workflows, turns, rows, onTurn: async () => undefined };
  const deps: WorkflowExecutionDeps = {
    runAgentTurn: async (req) => {
      turns.push({ prompt: req.prompt, initiator: req.initiator, attemptId: req.companion?.attemptId });
      const sessionId = `s-${turns.length}`;
      const run = companion.beginRun(sessionId, {
        origin: 'companion',
        ...(req.companion ? { expectationId: req.companion.expectationId, attemptId: req.companion.attemptId } : {}),
      });
      try {
        await self.onTurn(
          async (tool, result) => {
            await companion.tap.toolWillRun(sessionId, tool, {}, `Use ${tool}`);
            await companion.tap.toolDidRun(sessionId, tool, result);
          },
          (text) => { companion.tap.onModelDelta(sessionId, { content: text }); companion.tap.onModelCallEnd(sessionId); },
          turns.length,
        );
      } finally {
        run.dispose();
      }
      return 'Done. I saved the quote.';
    },
    runCommand: vi.fn(async () => undefined),
    runTool: vi.fn(async () => ({ content: 'ok' })),
    notify: vi.fn(),
  };
  workflows.attachExecution(deps);
  companion.attachDatabase(database());
  companion.attachRoutines(workflows);
  companion.registerCheck('test.rowAdded', async () => ({
    met: rows.n > 0,
    detail: rows.n > 0 ? 'A row was added.' : 'No row has been added.',
  }));
  if (opts.expect !== null) workflows.addWorkflow(quoteFlow(opts.expect ?? { kind: 'test.rowAdded' }));
  return self;
}

async function settle(): Promise<void> {
  // Entries the tap wrote without being awaited land within a few turns of the loop.
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

describe('companion: periods', () => {
  it('reads "every hour" as periods counted from when it was made', () => {
    const spec = { kind: 'interval' as const, every: '1h' };
    expect(currentPeriod(spec, T0 + 30 * MIN, T0)).toBeNull();
    expect(currentPeriod(spec, T0 + 90 * MIN, T0)).toEqual({ start: T0 + HOUR, end: T0 + 2 * HOUR, key: String(T0 + HOUR) });
    expect(currentPeriod(spec, T0 + 2 * HOUR, T0)?.start).toBe(T0 + 2 * HOUR);
  });

  it('reads a daily time as the latest slot that has passed, a day long', () => {
    const now = T0 + 9 * HOUR;
    const period = currentPeriod({ kind: 'daily', time: '00:00' }, now, T0 - 10 * 24 * HOUR)!;
    expect(period.start).toBeLessThanOrEqual(now);
    expect(period.end!).toBeGreaterThan(now);
    expect(now - period.start).toBeLessThan(24 * HOUR);
    expect((period.end! - period.start) / HOUR).toBeGreaterThanOrEqual(23);
    expect((period.end! - period.start) / HOUR).toBeLessThanOrEqual(25);
  });
});

describe('companion: the loop', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T0); });
  afterEach(() => { vi.useRealTimers(); });

  it('holds a scheduled routine as an expectation that is pending until its slot', async () => {
    const r = rig();
    r.companion.start();
    await r.companion.wake();
    const [e] = await r.companion.listExpectations();
    expect(e.objective).toBe('Daily quote');
    expect(e.sourceRoutineId).toBe(r.workflows.workflows[0].id);
    expect(e.state).toBe('pending');
    expect(r.turns).toHaveLength(0);
    r.companion.dispose();
  });

  it('runs what is due once, with full access, and calls it met only after the check', async () => {
    const r = rig();
    r.onTurn = async (act) => { await act('add_row', { content: 'Added row.' }); r.rows.n = 1; };
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    await r.companion.wake();
    expect(r.turns).toHaveLength(1);
    expect(r.turns[0].initiator).toBe('companion');
    const [e] = await r.companion.listExpectations();
    expect(e.state).toBe('met');
    expect(r.workflows.runs.map((x) => x.status)).toEqual(['ok']);

    await r.companion.wake();
    await r.companion.wake();
    expect(r.turns).toHaveLength(1);

    const kinds = (await r.companion.getRecord({ attemptId: e.attemptId })).map((x) => x.kind);
    expect(kinds).toEqual(['wake', 'brief', 'intent', 'action', 'result', 'check']);
    r.companion.dispose();
  });

  it('does not call a run met, or ok, on the model\'s word', async () => {
    const r = rig();
    r.onTurn = async (act, say) => {
      say('I found: "No man steps in the same river twice."');
      await act('add_row', { content: 'Database not found: 000', isError: true });
    };
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    await r.companion.idle();
    await settle();
    const [e] = await r.companion.listExpectations();
    expect(e.state).toBe('due');
    expect(e.reason).toContain('Database not found: 000');
    expect(e.reason).not.toMatch(/rejected by user/i);
    expect(r.workflows.runs.map((x) => x.status)).toEqual(['error']);
    const checks = (await r.companion.getRecord({ attemptId: e.attemptId })).filter((x) => x.kind === 'check');
    expect(checks).toHaveLength(1);
    expect(checks[0].data?.met).toBe(false);
    r.companion.dispose();
  });

  it('hands the next try what the first one read, found and tried, and why it failed', async () => {
    const r = rig();
    r.onTurn = async (act, say, n) => {
      if (n === 1) {
        await act('query_rows', { content: 'The obstacle is the way.' });
        say('I found: "No man steps in the same river twice."');
        await act('add_row', { content: 'Database not found: 000', isError: true });
      } else {
        await act('add_row', { content: 'Added row.' });
        r.rows.n = 1;
      }
    };
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    await r.companion.wake();
    await settle();
    await r.companion.wake();
    expect(r.turns).toHaveLength(2);
    expect(r.turns[0].prompt).not.toContain('No man steps');
    expect(r.turns[1].prompt).toContain('No man steps in the same river twice.');
    expect(r.turns[1].prompt).toContain('The obstacle is the way.');
    expect(r.turns[1].prompt).toContain('Database not found: 000');
    expect(r.turns[1].attemptId).toBe(r.turns[0].attemptId);
    expect((await r.companion.listExpectations())[0].state).toBe('met');
    r.companion.dispose();
  });

  it('tries again by itself after a pause, not before, and stops after its tries', async () => {
    const r = rig();
    r.onTurn = async (act) => { await act('add_row', { content: 'It failed.', isError: true }); };
    vi.setSystemTime(T0 + 61 * MIN);
    r.companion.start();
    await r.companion.idle();
    expect(r.turns).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(4 * MIN);
    await r.companion.idle();
    expect(r.turns).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(2 * MIN);
    await r.companion.idle();
    expect(r.turns).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(31 * MIN);
    await r.companion.idle();
    expect(r.turns).toHaveLength(3);

    // Out of tries: it waits for him, and says so once.
    await vi.advanceTimersByTimeAsync(15 * MIN);
    await r.companion.idle();
    expect(r.turns).toHaveLength(3);
    const [e] = await r.companion.listExpectations();
    expect(e.state).toBe('due');
    const notes = (await r.companion.getRecord({ attemptId: e.attemptId })).filter((x) => x.kind === 'note');
    expect(notes).toHaveLength(1);
    expect(notes[0].text).toContain('waits for you');
    r.companion.dispose();
  });

  it('calls an unmet period missed when the next one opens, and starts the new one due', async () => {
    const r = rig();
    r.onTurn = async (act) => { await act('add_row', { content: 'It failed.', isError: true }); };
    vi.setSystemTime(T0 + 61 * MIN);
    r.companion.start();
    await r.companion.idle();
    const first = (await r.companion.listExpectations())[0].attemptId!;

    vi.setSystemTime(T0 + 121 * MIN);
    r.onTurn = async (act) => { await act('add_row', { content: 'Added row.' }); r.rows.n = 1; };
    r.rows.n = 0;
    await r.companion.wake();
    const [e] = await r.companion.listExpectations();
    expect(e.attemptId).not.toBe(first);
    expect(e.state).toBe('met');
    const old = await r.companion.getRecord({ attemptId: first });
    expect(old.at(-1)?.data?.missed).toBe(true);
    r.companion.dispose();
  });

  it('calls it met without running when it is already true', async () => {
    const r = rig();
    r.rows.n = 1;
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    await r.companion.wake();
    expect(r.turns).toHaveLength(0);
    expect((await r.companion.listExpectations())[0].state).toBe('met');
    r.companion.dispose();
  });

  it('records a routine with no check as run, never as met, and does not run it twice', async () => {
    const r = rig({ expect: null });
    r.workflows.addWorkflow(quoteFlow());
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    await r.companion.wake();
    await r.companion.wake();
    expect(r.turns).toHaveLength(1);
    expect((await r.companion.listExpectations())[0].state).toBe('unchecked');
    r.companion.dispose();
  });

  it('runs a held routine through the loop on Run Now, and that run counts for the period', async () => {
    const r = rig();
    r.onTurn = async (act) => { await act('add_row', { content: 'Added row.' }); r.rows.n = 1; };
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    const id = r.workflows.workflows[0].id;
    // The loop's own look at open came first; make it find nothing to do.
    r.rows.n = 1;
    await r.companion.idle();
    r.rows.n = 0;
    const turnsBefore = r.turns.length;
    const run = await r.workflows.runNow(id);
    expect(run.status).toBe('ok');
    expect(r.turns.length).toBe(turnsBefore + 1);
    await r.companion.wake();
    expect(r.turns.length).toBe(turnsBefore + 1);
    r.companion.dispose();
  });

  it('keeps what the owner says to a run, and gives it to the run\'s next step', async () => {
    const r = rig();
    let taken: readonly string[] = [];
    r.onTurn = async (act) => {
      const [e] = await r.companion.listExpectations();
      await r.companion.steer(e.attemptId!, 'Put Socrates as the author.');
      taken = r.companion.tap.takeInbox('s-1');
      await act('add_row', { content: 'Added row.' });
      r.rows.n = 1;
    };
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    await r.companion.wake();
    expect(taken.join(' ')).toContain('Put Socrates as the author.');
    const [e] = await r.companion.listExpectations();
    const said = (await r.companion.getRecord({ attemptId: e.attemptId })).filter((x) => x.kind === 'said' && x.actor === 'owner');
    expect(said.map((x) => x.text)).toEqual(['Put Socrates as the author.']);
    expect(r.companion.tap.takeInbox('s-1')).toEqual([]);
    r.companion.dispose();
  });

  it('writes a reply as it streams, and its final words when it ends', async () => {
    const r = rig({ expect: null });
    r.companion.start();
    const run = r.companion.beginRun('s-live', { origin: 'dashboard', label: 'Morning brief' });
    r.companion.tap.onModelDelta('s-live', { content: 'Looking for one ' });
    await settle();
    let entries = await r.companion.getRecord();
    expect(entries.map((x) => x.kind)).toEqual(['wake', 'said']);
    expect(entries[1].text).toBe('Looking for one ');
    expect(entries[1].data?.origin).toBe('dashboard');
    expect(entries[1].expectationId).toBeUndefined();

    r.companion.tap.onModelDelta('s-live', { content: 'that is not in the list.' });
    r.companion.tap.onModelCallEnd('s-live');
    await settle();
    entries = await r.companion.getRecord();
    expect(entries).toHaveLength(2);
    expect(entries[1].text).toBe('Looking for one that is not in the list.');
    run.dispose();
    r.companion.dispose();
  });

  it('reads the record from a mark, and keeps where a reader last looked', async () => {
    const r = rig({ expect: null });
    r.companion.start();
    const run = r.companion.beginRun('s-m', { origin: 'dashboard' });
    await r.companion.tap.toolWillRun('s-m', 'read', {}, 'Read it');
    await r.companion.tap.toolDidRun('s-m', 'read', { content: 'ok' });
    const all = await r.companion.getRecord();
    const mark = all[1].id;
    expect((await r.companion.getRecord({ sinceId: mark })).map((x) => x.id)).toEqual(all.slice(2).map((x) => x.id));
    await r.companion.setMark('loop', mark);
    expect(await r.companion.getMark('loop')).toBe(mark);
    run.dispose();
    r.companion.dispose();
  });
});

describe('companion: what the review found', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T0); });
  afterEach(() => { vi.useRealTimers(); });

  it('does not run a slot that passed while the routine was off', async () => {
    const r = rig({ expect: null });
    const doc = r.workflows.addWorkflow({ ...quoteFlow({ kind: 'test.rowAdded' }), enabled: false });
    r.companion.start();
    vi.setSystemTime(T0 + 90 * MIN);
    await r.companion.wake();
    expect(r.turns).toHaveLength(0);
    r.workflows.updateWorkflow(doc.id, { enabled: true });
    await vi.advanceTimersByTimeAsync(31_000);
    await r.companion.idle();
    expect(r.turns).toHaveLength(0);
    expect((await r.companion.listExpectations())[0].state).toBe('pending');
    // Its next slot is owed.
    vi.setSystemTime(T0 + 121 * MIN);
    await r.companion.wake();
    expect(r.turns).toHaveLength(1);
    r.companion.dispose();
  });

  it('does not run a slot that passed before its time was changed', async () => {
    const r = rig();
    r.rows.n = 1;
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    await r.companion.idle();
    r.rows.n = 0;
    const doc = r.workflows.workflows[0];
    r.workflows.updateWorkflow(doc.id, {
      nodes: doc.nodes.map((n) => (n.kind === 'trigger.schedule' ? { ...n, spec: { kind: 'interval' as const, every: '30m' } } : n)),
    });
    await vi.advanceTimersByTimeAsync(31_000);
    await r.companion.idle();
    expect(r.turns).toHaveLength(0);
    r.companion.dispose();
  });

  it('a routine with two times is due at each of them', async () => {
    const r = rig();
    r.onTurn = async () => { r.rows.n = 1; };
    const doc = r.workflows.workflows[0];
    const second = { id: 't2', label: 'T2', kind: 'trigger.schedule' as const, spec: { kind: 'once' as const, at: new Date(T0 + 90 * MIN).toISOString() } };
    r.workflows.updateWorkflow(doc.id, { nodes: [...doc.nodes, second], edges: [...doc.edges, { from: 't2', to: doc.edges[0].to }] });
    r.companion.start();
    await r.companion.idle();
    vi.setSystemTime(T0 + 61 * MIN); await r.companion.wake();
    r.rows.n = 0;
    vi.setSystemTime(T0 + 91 * MIN); await r.companion.wake();
    expect(r.turns).toHaveLength(2);
    r.companion.dispose();
  });

  it('a condition that is not so, before anything was done, is a run that went as it should; after work, the check still says', async () => {
    const outcome = async (before: boolean) => {
      const r = rig();
      const doc = r.workflows.workflows[0];
      const turn = doc.nodes.find((n) => n.kind === 'action.agentTurn')!;
      const only = { id: 'o', label: 'Only If', kind: 'control.onlyIf' as const, condition: 'there is anything' };
      r.workflows.attachExecution({ runAgentTurn: async ({ prompt }) => (/Decide one thing/.test(prompt) ? 'Nothing is there.\nNO' : 'Done!'), runCommand: async () => undefined, runTool: async () => ({ content: 'ok' }), notify: () => undefined });
      r.workflows.updateWorkflow(doc.id, { nodes: [...doc.nodes, only], edges: before ? [{ from: doc.edges[0].from, to: 'o' }, { from: 'o', to: turn.id }] : [...doc.edges, { from: turn.id, to: 'o' }] });
      r.companion.start();
      await r.companion.idle();
      vi.setSystemTime(T0 + 61 * MIN); await r.companion.wake();
      const state = (await r.companion.listExpectations())[0].state;
      r.companion.dispose(); vi.setSystemTime(T0);
      return state;
    };
    expect([await outcome(true), await outcome(false)]).toEqual(['met', 'due']);
  });

  it('one that only tells him something is not held: it is sent when it is due', async () => {
    const r = rig({ expect: null });
    const doc = quoteFlow({ kind: 'test.rowAdded' });
    r.workflows.addWorkflow({ ...doc, doneWhen: { kind: 'test.rowAdded' }, nodes: doc.nodes.map((n) => (n.kind === 'action.agentTurn' ? { id: n.id, label: 'Tell Me', kind: 'action.notify' as const, message: 'Write your journal' } : n)) });
    r.companion.start();
    await r.companion.idle();
    expect(await r.companion.listExpectations()).toEqual([]);
    r.companion.dispose();
  });

  it('runs Run Now as his own, not as an automatic firing', async () => {
    const r = rig();
    r.onTurn = async (act) => { await act('add_row', { content: 'Added row.' }); r.rows.n = 1; };
    r.companion.start();
    await r.companion.idle();
    const run = await r.workflows.runNow(r.workflows.workflows[0].id);
    expect(run.automatic).toBe(false);
    expect(r.turns[0].initiator).toBe('companion');
    r.companion.dispose();
  });

  it('tries again later when a run was held back before it could start, and does not say it is out of tries', async () => {
    const r = rig({ expect: null });
    r.workflows.addWorkflow({ ...quoteFlow({ kind: 'test.rowAdded' }), mutexGroup: 'g' });
    const blocker = r.workflows.addWorkflow({
      name: 'Blocker', class: 'quiet', enabled: true, source: 'user', mutexGroup: 'g',
      nodes: [{ id: 't', label: 'Manual', kind: 'trigger.manual' }, { id: 'c', label: 'Wait', kind: 'action.command', commandId: 'x', args: [] }],
      edges: [{ from: 't', to: 'c' }],
    } as never);
    let release: () => void = () => undefined;
    (r.workflows as unknown as { _deps: { runCommand: () => Promise<void> } })._deps.runCommand = () => new Promise<void>((res) => { release = res; });
    vi.setSystemTime(T0 + 61 * MIN);
    const blocking = r.workflows.runNow(blocker.id);
    r.companion.start();
    await r.companion.idle();
    expect(r.turns).toHaveLength(0);
    const [e] = await r.companion.listExpectations();
    expect(e.state).toBe('due');
    expect(e.reason).toContain('busy');
    const notes = (await r.companion.getRecord({ attemptId: e.attemptId })).filter((x) => x.kind === 'note');
    expect(notes.map((x) => x.text).join(' ')).toContain('could not start');
    expect(notes.map((x) => x.text).join(' ')).not.toContain('waits for you');

    // Held back again and again, it is still not out of tries: nothing was tried.
    for (let i = 0; i < 4; i++) { await vi.advanceTimersByTimeAsync(6 * MIN); await r.companion.idle(); }
    expect(r.turns).toHaveLength(0);
    const later = (await r.companion.getRecord({ attemptId: e.attemptId })).filter((x) => x.kind === 'note');
    expect(later.map((x) => x.text).join(' ')).not.toContain('waits for you');

    release();
    await blocking;
    r.onTurn = async (act) => { await act('add_row', { content: 'Added row.' }); r.rows.n = 1; };
    await vi.advanceTimersByTimeAsync(6 * MIN);
    await r.companion.idle();
    expect(r.turns).toHaveLength(1);
    expect((await r.companion.listExpectations())[0].state).toBe('met');
    r.companion.dispose();
  });

  it('still asks first for a routine he set to ask first, and says so when nobody answered', async () => {
    const r = rig({ expect: null });
    r.workflows.addWorkflow({ ...quoteFlow({ kind: 'test.rowAdded' }), class: 'destructive' as const });
    vi.setSystemTime(T0 + 90 * MIN);
    r.companion.start();
    await r.companion.idle();
    expect(r.turns).toHaveLength(0);
    const [e] = await r.companion.listExpectations();
    expect(e.state).toBe('due');
    expect(e.reason).toMatch(/ask first|approv/i);
    expect(e.reason).not.toMatch(/rejected by user/i);
    r.companion.dispose();
  });
});
