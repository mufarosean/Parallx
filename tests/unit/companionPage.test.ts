// @vitest-environment jsdom
// companionPage.test.ts — the Companion page while things happen on it: what
// he is on stays, a run that still goes on is never cleared away, and what
// waits on him is there however long ago it ran (found in review, 2027-01-02).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { companionPageAct, mountCompanion, revealLastRun, type ICompanionPage } from '../../src/built-in/agents/agentsCompanion';
import { untoldSteps } from '../../src/services/companion/companionRoutineRuns';
import type { IExpectationView, IRecordEntry } from '../../src/services/companion/companionTypes';

vi.mock('../../src/api/notificationService.js', async (real) => ({ ...(await real<object>()), showConfirmModal: async () => true }));

type Listener<T> = (e: T) => void;
function emitter<T>() { const on = new Set<Listener<T>>(); return { event: (l: Listener<T>) => { on.add(l); return { dispose: () => on.delete(l) }; }, fire: (e: T) => on.forEach((l) => l(e)) }; }

let id = 0;
function entry(kind: IRecordEntry['kind'], actor: string, text: string, runId: string, data: Record<string, unknown> = {}, extra: Partial<IRecordEntry> = {}): IRecordEntry {
  id++;
  return { id, ts: Date.now() - 100_000 + id, kind, actor, text, data: { runId, origin: 'dashboard', label: runId, ...data }, ...extra };
}

function world(entries: IRecordEntry[], opts: { live?: string[]; views?: IExpectationView[]; older?: IRecordEntry[] } = {}) {
  const record = emitter<IRecordEntry>(); const nothing = emitter<void>();
  const live = new Set(opts.live ?? []);
  const marks = new Map<string, number>();
  const companion = {
    onDidChangeRecord: record.event, onDidChangeExpectations: nothing.event,
    noticing: { onDidChangeNotices: nothing.event, isPutAway: async () => false, putAway: async () => undefined },
    liveRuns: () => [...live].map((runId) => ({ runId, sessionId: runId })),
    getRecord: async (q: { limit?: number; attemptId?: string }) => (q.attemptId ? (opts.older ?? []).filter((e) => e.attemptId === q.attemptId) : entries.slice(-(q.limit ?? entries.length))),
    getMark: async (n: string) => marks.get(n) ?? 0, setMark: async (n: string, v: number) => { marks.set(n, v); },
    listExpectations: async () => opts.views ?? [], listNotices: async () => [],
  };
  const api = { services: { has: () => true, get: () => companion }, commands: { executeCommand: async (cmd: string, control: unknown) => { if (cmd === 'agents.companion.act') companionPageAct(control); } } };
  const page = mountCompanion(document.body, api as never, { stopSession: () => undefined, runRoutine: () => undefined, isSilent: () => false, openMade: () => undefined, transcript: () => undefined });
  return { page, live, add: (e: IRecordEntry) => { entries.push(e); record.fire(e); } };
}
const settle = async () => { for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(80); };
const el = (px: string) => document.querySelector<HTMLElement>(`[data-px-id="${px}"]`);
const names = () => [...document.querySelectorAll('.agents-line__name')].map((e) => e.textContent);
/** Press as the page's command does. */
const press = async (px: string) => { companionPageAct(px); await settle(); };

let page: ICompanionPage | undefined;
beforeEach(() => { id = 0; vi.useFakeTimers({ now: new Date(2027, 0, 2, 12, 0, 0) }); document.body.innerHTML = ''; });
afterEach(() => { page?.dispose(); page = undefined; vi.useRealTimers(); });

describe('Companion while it changes', () => {
  it('a call he opened in a run that goes on keeps its own element, its scroll and the focus', async () => {
    const w = world([
      entry('wake', 'app', 'r1 began', 'run:r1'), entry('said', 'companion', 'Reading.', 'run:r1'),
      entry('action', 'companion', 'x_read {}', 'run:r1', { tool: 'x_read', args: { title: 'A page' } }), entry('result', 'x_read', 'the whole page', 'run:r1', { tool: 'x_read' }),
    ], { live: ['run:r1'] });
    page = w.page; await settle();
    await press('agents.run.everyStep.1'); await press('agents.run.item.3');
    const raw = el('agents.run.raw.3')!; raw.scrollTop = 40; raw.focus();
    w.add(entry('said', 'companion', 'Now the next one', 'run:r1')); await settle();
    expect(document.body.textContent).toContain('Now the next one');
    expect(el('agents.run.raw.3')).toBe(raw);
    expect([raw.scrollTop, document.activeElement === raw]).toEqual([40, true]);
  });

  it('drops the marks of bold and code from a sentence, and nothing of a name with underscores', async () => {
    page = world([entry('wake', 'app', 'r', 'run:r1'), entry('said', 'companion', '**Gmail** `tool` mcp__gmail__list_emails read 2 * 3 * 4', 'run:r1')]).page; await settle();
    await press('agents.run.everyStep.1');
    expect(document.querySelector('.agents-stage__text')?.textContent).toBe('Gmail tool mcp__gmail__list_emails read 2 * 3 * 4');
  });

  it('Clear leaves a run that is still going: when it ends it is among the days', async () => {
    const w = world([entry('wake', 'app', 'a', 'run:going'), entry('wake', 'app', 'b', 'run:old'), entry('said', 'companion', 'Done.', 'run:old')], { live: ['run:going'] });
    page = w.page; await settle();
    expect(names().sort()).toEqual(['run:going', 'run:old']);
    page.choices().find((c) => c.id === 'clear')!.run!(); await settle();
    w.live.clear(); w.add(entry('check', 'app', 'It could not finish: no model', 'run:going', { ok: false })); await settle();
    expect(names()).toEqual(['run:going']);
  });

  it('the heartbeat’s line keeps the focus when it is opened by keys', async () => {
    const beat = (n: number) => [entry('wake', 'app', 'The heartbeat began', `run:h${n}`, { origin: 'heartbeat', label: 'The heartbeat' }), entry('said', 'companion', 'NOOP', `run:h${n}`, { origin: 'heartbeat' })];
    page = world([...beat(1), ...beat(2)]).page; await settle();
    const line = document.querySelector<HTMLElement>('[data-px-id^="agents.heart."]')!; const px = line.getAttribute('data-px-id')!;
    line.focus(); await press(px);
    expect(document.activeElement?.getAttribute('data-px-id')).toBe(px);
    expect(document.activeElement?.getAttribute('aria-expanded')).toBe('true');
  });

  it('Last Run opens the newest run of that routine, whatever the page was showing, and says so when there is none', async () => {
    const mine = (n: number) => [entry('wake', 'app', 'x', `run:q${n}`, { label: 'Daily Quote' }), entry('said', 'companion', `quote ${n}`, `run:q${n}`, { label: 'Daily Quote' })];
    page = world([...mine(1), ...mine(2), entry('wake', 'app', 'x', 'run:z', { label: 'Other' })]).page; await settle();
    page.choices().find((c) => c.id === 'helpers')!.run!(); await settle();
    revealLastRun({ key: 'wf-1', name: 'Daily Quote' }); await settle();
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Daily Quote/);
    expect(document.activeElement?.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.textContent).toContain('quote 2');
    // A run that names its routine is not another's of the same name.
    page.dispose();
    page = world([entry('wake', 'app', 'x', 'run:o', { label: 'Daily Quote' }, { attemptId: 'routine:wf-2@1' })]).page; await settle();
    revealLastRun({ key: 'wf-1', name: 'Daily Quote' }); await settle();
    expect(document.body.textContent).toContain('No run of Daily Quote is here.');
    revealLastRun({ key: 'wf-9', name: 'Never Ran' }); await settle();
    expect(document.body.textContent).toContain('No run of Never Ran is here.');
  });

  it('a filter that finds nothing in what was read still offers what is further back', async () => {
    const many = Array.from({ length: 1_600 }, (_, i) => [entry('wake', 'app', 'x', `run:${i}`), entry('said', 'companion', 'NOOP', `run:${i}`)]).flat();
    page = world(many).page; await settle();
    page.choices().find((c) => c.id === 'helpers')!.run!(); await settle();
    expect(document.body.textContent).toContain('None Here');
    expect(el('agents.companion.older')).not.toBeNull();
  });

  it('a routine out of tries stands under Needs you though its run is further back than the page read', async () => {
    const A = 'routine:wf-1@1';
    const old = [entry('wake', 'app', 'Weekly began', '', { tries: 4 }, { attemptId: A, expectationId: 'routine:wf-1' }), entry('check', 'app', 'Not done: no page', '', { met: false }, { attemptId: A, expectationId: 'routine:wf-1' })];
    page = world([entry('wake', 'app', 'x', 'run:new')], { older: old, views: [{ id: 'routine:wf-1', objective: 'Weekly Review', sourceRoutineId: 'wf-1', state: 'due', attemptId: A, running: false, waitsForYou: true, reason: 'No page was written.' }] }).page; await settle();
    expect(names()).toContain('Weekly Review');
    expect(document.body.textContent).toContain('Try Again');
  });
});

describe('a routine’s run that no turn tells of', () => {
  const node = (kind: string, status: string, extra = {}) => ({ nodeId: kind, label: kind, kind, status, startedAt: 0, durationMs: 1, ...extra }) as never;
  it('is told when its turn was never reached, when a later step failed, or when it was held back; never twice', () => {
    expect(untoldSteps({ status: 'ok', nodes: [node('action.command', 'ok', { summary: 'ran' })] })).toHaveLength(1);
    expect(untoldSteps({ status: 'error', nodes: [node('context.exemplar', 'error', { error: 'page gone' }), node('action.agentTurn', 'skipped')] })).toHaveLength(1);
    expect(untoldSteps({ status: 'error', nodes: [node('action.agentTurn', 'ok', { summary: 'said' }), node('action.tool', 'error', { error: 'no' })] })).toHaveLength(1);
    expect(untoldSteps({ status: 'gated', nodes: [node('action.agentTurn', 'gated', { summary: 'awaiting approval, not run' })] })).toHaveLength(1);
    expect(untoldSteps({ status: 'ok', nodes: [node('action.agentTurn', 'ok')] })).toBeUndefined();
    expect(untoldSteps({ status: 'error', nodes: [node('action.agentTurn', 'error', { error: 'x' })] })).toBeUndefined();
    expect(untoldSteps({ status: 'cooldown', nodes: [] })).toBeUndefined();
  });
});
