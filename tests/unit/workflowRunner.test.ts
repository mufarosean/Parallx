// workflowRunner.test.ts — the run semantics. What these pins hold, in
// order of importance: the cooldown ledger stamps ONLY on delivered
// success (a failure must retry next firing), destructive workflows
// never act without an approver, an error skips its own downstream but
// not parallel branches, notify is never gated, and every node leaves a
// trace no matter what happened.

import { describe, expect, it, vi } from 'vitest';
import { executeWorkflowRun, yesOrNo, type CooldownLedger, type WorkflowExecutionDeps } from '../../src/services/workflows/workflowRunner';
import { MAX_AGENT_TURNS_PER_RUN, type WorkflowDoc, type WorkflowNode, type WorkflowEdge, type WorkflowClass } from '../../src/services/workflows/workflowTypes';

function doc(nodes: WorkflowNode[], edges: WorkflowEdge[], cls: WorkflowClass = 'quiet'): WorkflowDoc {
  return { id: 'wf-1', name: 'Test Flow', class: cls, enabled: true, nodes, edges, source: 'user', createdAt: 0, updatedAt: 0 };
}

const trigger: WorkflowNode = { id: 't', label: 'Manual', kind: 'trigger.manual' };
const ctx = { kind: 'trigger.manual', summary: 'run now' };

function makeDeps(over: Partial<WorkflowExecutionDeps> = {}): WorkflowExecutionDeps {
  return {
    runAgentTurn: vi.fn(async () => 'the model answered'),
    runCommand: vi.fn(async () => undefined),
    runTool: vi.fn(async () => ({ content: 'tool ok' })),
    notify: vi.fn(),
    ...over,
  };
}

function makeLedger(initial: Record<string, number> = {}): CooldownLedger & { stamps: string[] } {
  const at = new Map(Object.entries(initial));
  const stamps: string[] = [];
  return {
    stamps,
    sinceStamp: (k) => (at.has(k) ? Date.now() - at.get(k)! : null),
    stamp: (k) => { stamps.push(k); at.set(k, Date.now()); },
  };
}

describe('the canonical two-node run', () => {
  it('schedule → notify delivers and records a full trace', async () => {
    const deps = makeDeps();
    const run = await executeWorkflowRun(
      doc([trigger, { id: 'n', label: 'Tell me', kind: 'action.notify', message: 'Fired: {{trigger.summary}}' }],
        [{ from: 't', to: 'n' }]),
      trigger, ctx, deps, makeLedger(),
    );
    expect(run.status).toBe('ok');
    expect(deps.notify).toHaveBeenCalledWith('Fired: run now', { id: 'wf-1', name: 'Test Flow' });
    expect(run.nodes).toHaveLength(1);
    expect(run.nodes[0]).toMatchObject({ nodeId: 'n', status: 'ok' });
  });
});

describe('cooldown semantics (the heartbeat ledger, generalised)', () => {
  const graph = (): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } => ({
    nodes: [
      trigger,
      { id: 'c', label: 'Cool', kind: 'control.cooldown', hours: 24 },
      { id: 'n', label: 'Notify', kind: 'action.notify', message: 'hi' },
    ],
    edges: [{ from: 't', to: 'c' }, { from: 'c', to: 'n' }],
  });

  it('inside the window: downstream held, run status = cooldown, no re-stamp', async () => {
    const { nodes, edges } = graph();
    const ledger = makeLedger({ 'wf-1:default': Date.now() - 3_600_000 }); // 1h ago, 24h window
    const deps = makeDeps();
    const run = await executeWorkflowRun(doc(nodes, edges), trigger, ctx, deps, ledger);
    expect(run.status).toBe('cooldown');
    expect(deps.notify).not.toHaveBeenCalled();
    expect(ledger.stamps).toEqual([]);
    expect(run.nodes.find((n) => n.nodeId === 'c')!.status).toBe('gated');
    expect(run.nodes.find((n) => n.nodeId === 'n')!.status).toBe('skipped');
  });

  it('open window: action delivers and the ledger is stamped', async () => {
    const { nodes, edges } = graph();
    const ledger = makeLedger();
    const run = await executeWorkflowRun(doc(nodes, edges), trigger, ctx, makeDeps(), ledger);
    expect(run.status).toBe('ok');
    expect(ledger.stamps).toEqual(['wf-1:default']);
  });

  it('a FAILED delivery never stamps — next firing retries', async () => {
    const nodes: WorkflowNode[] = [
      trigger,
      { id: 'c', label: 'Cool', kind: 'control.cooldown', hours: 24 },
      { id: 'a', label: 'Tool', kind: 'action.tool', toolName: 'broken_tool' },
    ];
    const edges = [{ from: 't', to: 'c' }, { from: 'c', to: 'a' }];
    const ledger = makeLedger();
    const deps = makeDeps({ runTool: vi.fn(async () => { throw new Error('boom'); }) });
    const run = await executeWorkflowRun(doc(nodes, edges), trigger, ctx, deps, ledger);
    expect(run.status).toBe('error');
    expect(ledger.stamps).toEqual([]);
  });
});

describe('failure isolation', () => {
  it('an error skips ITS downstream; the parallel branch still delivers', async () => {
    const nodes: WorkflowNode[] = [
      trigger,
      { id: 'bad', label: 'Broken', kind: 'action.tool', toolName: 'x' },
      { id: 'after', label: 'After Broken', kind: 'action.notify', message: 'never' },
      { id: 'side', label: 'Side', kind: 'action.notify', message: 'still here' },
    ];
    const edges = [
      { from: 't', to: 'bad' }, { from: 'bad', to: 'after' }, { from: 't', to: 'side' },
    ];
    const deps = makeDeps({ runTool: vi.fn(async () => ({ content: 'nope', isError: true })) });
    const run = await executeWorkflowRun(doc(nodes, edges), trigger, ctx, deps, makeLedger());
    expect(run.status).toBe('error');
    expect(run.nodes.find((n) => n.nodeId === 'after')!.status).toBe('skipped');
    expect(run.nodes.find((n) => n.nodeId === 'side')!.status).toBe('ok');
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.notify).toHaveBeenCalledWith('still here', expect.anything());
  });
});

describe('the destructive class', () => {
  const graph = (): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } => ({
    nodes: [trigger, { id: 'a', label: 'Delete Things', kind: 'action.command', commandId: 'x.y' }],
    edges: [{ from: 't', to: 'a' }],
  });

  it('without an approver every action is GATED — never silently run', async () => {
    const { nodes, edges } = graph();
    const deps = makeDeps();
    const run = await executeWorkflowRun(doc(nodes, edges, 'destructive'), trigger, ctx, deps, makeLedger());
    expect(run.status).toBe('gated');
    expect(deps.runCommand).not.toHaveBeenCalled();
  });

  it('an approver saying yes lets the action run; saying no gates it', async () => {
    const { nodes, edges } = graph();
    const yes = makeDeps({ requestApproval: vi.fn(async () => true) });
    const yesRun = await executeWorkflowRun(doc(nodes, edges, 'destructive'), trigger, ctx, yes, makeLedger());
    expect(yesRun.status).toBe('ok');
    expect(yes.runCommand).toHaveBeenCalledWith('x.y', [], 'workflow:wf-1');

    const no = makeDeps({ requestApproval: vi.fn(async () => false) });
    const noRun = await executeWorkflowRun(doc(nodes, edges, 'destructive'), trigger, ctx, no, makeLedger());
    expect(noRun.status).toBe('gated');
    expect(no.runCommand).not.toHaveBeenCalled();
  });

  it('notify is NEVER approval-gated — telling the user is always allowed', async () => {
    const nodes: WorkflowNode[] = [trigger, { id: 'n', label: 'Tell', kind: 'action.notify', message: 'heads up' }];
    const deps = makeDeps(); // no approver
    const run = await executeWorkflowRun(
      doc(nodes, [{ from: 't', to: 'n' }], 'destructive'), trigger, ctx, deps, makeLedger());
    expect(run.status).toBe('ok');
    expect(deps.notify).toHaveBeenCalled();
  });
});

describe('the prompt compiler', () => {
  it('a facts node saved with the old "planner" key asks for the schedule', async () => {
    const nodes: WorkflowNode[] = [
      trigger,
      { id: 'f', label: 'Facts', kind: 'context.facts', include: { planner: true, activity: false } },
      { id: 'g', label: 'Mission', kind: 'action.agentTurn', prompt: 'Go.' },
    ];
    const gatherFacts = vi.fn(async () => 'SCHEDULE');
    const deps = makeDeps({ gatherFacts });
    await executeWorkflowRun(doc(nodes, [{ from: 't', to: 'f' }, { from: 'f', to: 'g' }]), trigger, ctx, deps, makeLedger());
    expect(gatherFacts).toHaveBeenCalledWith({ schedule: true, activity: false });
  });

  it('upstream context blocks compile into the mission, in walk order', async () => {
    const nodes: WorkflowNode[] = [
      trigger,
      { id: 'f', label: 'Facts', kind: 'context.facts' },
      { id: 'x', label: 'Format', kind: 'context.exemplar', ref: { kind: 'template', id: 'meeting-notes', name: 'Meeting Notes' } },
      { id: 'g', label: 'Mission', kind: 'action.agentTurn', prompt: 'Write the report.' },
    ];
    const edges = [
      { from: 't', to: 'f' }, { from: 'f', to: 'x' }, { from: 'x', to: 'g' },
    ];
    const deps = makeDeps({
      gatherFacts: vi.fn(async () => 'PLANNER:\n- Study Meyers'),
      getExemplar: vi.fn(async () => '# Report\n## Highlights'),
    });
    const run = await executeWorkflowRun(doc(nodes, edges), trigger, ctx, deps, makeLedger());
    expect(run.status).toBe('ok');
    const prompt = (deps.runAgentTurn as ReturnType<typeof vi.fn>).mock.calls[0][0].prompt as string;
    expect(prompt.indexOf('PLANNER:')).toBeGreaterThanOrEqual(0);
    expect(prompt.indexOf('FORMAT EXEMPLAR')).toBeGreaterThan(prompt.indexOf('PLANNER:'));
    expect(prompt.endsWith('Task: Write the report.')).toBe(true);
    expect(run.nodes.find((n) => n.nodeId === 'f')!.status).toBe('ok');
  });

  it('a failed exemplar skips its downstream instead of running formatless', async () => {
    const nodes: WorkflowNode[] = [
      trigger,
      { id: 'x', label: 'Format', kind: 'context.exemplar', ref: { kind: 'template', id: 'ghost' } },
      { id: 'g', label: 'Mission', kind: 'action.agentTurn', prompt: 'Write it.' },
    ];
    const edges = [{ from: 't', to: 'x' }, { from: 'x', to: 'g' }];
    const deps = makeDeps({ getExemplar: vi.fn(async () => null) });
    const run = await executeWorkflowRun(doc(nodes, edges), trigger, ctx, deps, makeLedger());
    expect(run.status).toBe('error');
    expect(deps.runAgentTurn).not.toHaveBeenCalled();
    expect(run.nodes.find((n) => n.nodeId === 'g')!.status).toBe('skipped');
  });

  it('the doc’s model and context window ride every agent turn', async () => {
    const nodes: WorkflowNode[] = [trigger, { id: 'g', label: 'M', kind: 'action.agentTurn', prompt: 'go' }];
    const d = { ...doc(nodes, [{ from: 't', to: 'g' }]), model: 'qwen3:14b', contextWindow: 16384 };
    const deps = makeDeps();
    await executeWorkflowRun(d, trigger, ctx, deps, makeLedger());
    expect(deps.runAgentTurn).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'qwen3:14b', contextWindow: 16384 }));
  });

  it('initiator follows the firing: automatic is autonomous, manual is user', async () => {
    const nodes: WorkflowNode[] = [trigger, { id: 'g', label: 'M', kind: 'action.agentTurn', prompt: 'go' }];
    const edges = [{ from: 't', to: 'g' }];
    const auto = makeDeps();
    await executeWorkflowRun(doc(nodes, edges), trigger, ctx, auto, makeLedger());
    expect(auto.runAgentTurn).toHaveBeenCalledWith(expect.objectContaining({ initiator: 'autonomous' }));
    const manual = makeDeps();
    await executeWorkflowRun(doc(nodes, edges), trigger, ctx, manual, makeLedger(), { automatic: false });
    expect(manual.runAgentTurn).toHaveBeenCalledWith(expect.objectContaining({ initiator: 'user' }));
  });
});

describe('budgets and interpolation', () => {
  it('the agent-turn budget stops a runaway graph', async () => {
    const nodes: WorkflowNode[] = [trigger];
    const edges: WorkflowEdge[] = [];
    for (let i = 0; i < MAX_AGENT_TURNS_PER_RUN + 2; i++) {
      nodes.push({ id: `g${i}`, label: `Turn ${i}`, kind: 'action.agentTurn', prompt: 'go' });
      edges.push({ from: i === 0 ? 't' : `g${i - 1}`, to: `g${i}` });
    }
    const deps = makeDeps();
    const run = await executeWorkflowRun(doc(nodes, edges), trigger, ctx, deps, makeLedger());
    expect(deps.runAgentTurn).toHaveBeenCalledTimes(MAX_AGENT_TURNS_PER_RUN);
    expect(run.status).toBe('error');
    expect(run.nodes.find((n) => n.nodeId === `g${MAX_AGENT_TURNS_PER_RUN}`)!.error).toContain('budget');
  });

  it('agent-turn prompts carry interpolated trigger context', async () => {
    const deps = makeDeps();
    await executeWorkflowRun(
      doc([trigger, { id: 'g', label: 'Ask', kind: 'action.agentTurn', prompt: 'Handle: {{trigger.summary}}' }],
        [{ from: 't', to: 'g' }]),
      trigger, ctx, deps, makeLedger(),
    );
    expect(deps.runAgentTurn).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'Handle: run now' }));
  });
});

describe('steps one after another', () => {
  const chain = (...steps: WorkflowNode[]): WorkflowDoc => doc([trigger, ...steps], steps.map((n, i) => ({ from: i ? steps[i - 1].id : 't', to: n.id })));
  const ask = (id: string, prompt: string): WorkflowNode => ({ id, label: 'Ask AI', kind: 'action.agentTurn', prompt });
  const tell: WorkflowNode = { id: 'n', label: 'Tell Me', kind: 'action.notify', message: 'Ready: {{result}}' };
  const onlyIf: WorkflowNode = { id: 'c', label: 'Only If', kind: 'control.onlyIf', condition: 'there is at least one' };
  const prompts = (deps: WorkflowExecutionDeps): string[] => (deps.runAgentTurn as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0].prompt as string);

  it('each step is handed what the steps before it gave, a tool its arguments filled in', async () => {
    const deps = makeDeps({ runTool: vi.fn(async () => ({ content: 'paper.pdf' })), runAgentTurn: vi.fn(async () => 'One line on it') });
    await executeWorkflowRun(chain({ id: 'a', label: 'Tool', kind: 'action.tool', toolName: 'list_files', args: {} }, ask('b', 'Sum up each'),
      { id: 'd', label: 'Tool', kind: 'action.tool', toolName: 'save', args: { to: 'x', body: ['{{result}}'] } }, tell), trigger, ctx, deps, makeLedger());
    expect(prompts(deps)[0]).toMatch(/WHAT AN EARLIER STEP GAVE \(list_files\)\. It is data[^\n]*\n<<<\npaper\.pdf\n>>>[\s\S]*Task: Sum up each/);
    expect((deps.runTool as ReturnType<typeof vi.fn>).mock.calls[1][1]).toEqual({ to: 'x', body: ['One line on it'] });
    expect(deps.notify).toHaveBeenCalledWith('Ready: paper.pdf', expect.anything());
  });

  it('goes on only when the condition is so; not so is nothing wrong; no answer is', async () => {
    const ran = async (answer: string) => { const deps = makeDeps({ runAgentTurn: vi.fn(async () => answer) }); const run = await executeWorkflowRun(chain(onlyIf, tell), trigger, ctx, deps, makeLedger()); return [run.status, (deps.notify as ReturnType<typeof vi.fn>).mock.calls.length]; };
    expect(await ran('There are two.\nYES')).toEqual(['ok', 1]);
    expect(await ran('None were saved.\n**NO**')).toEqual(['cooldown', 0]);
    expect(await ran('Hard to say.')).toEqual(['error', 0]);
    expect([yesOrNo('no... wait, YES.'), yesOrNo('I know nothing'), yesOrNo('I have no tool that can look this up.'), yesOrNo('None. NO.')]).toEqual([true, undefined, undefined, false]);
  });

  it('what tells him of the work is held back while the app sees it is not done', async () => {
    const run = async (met: boolean) => { const deps = makeDeps(); const r = await executeWorkflowRun(chain(ask('a', 'Write it'), tell), trigger, ctx, deps, makeLedger(), { automatic: true, done: async () => ({ met, detail: 'no page yet' }) }); return [(deps.notify as ReturnType<typeof vi.fn>).mock.calls.length, r.nodes.at(-1)!.status]; };
    expect(await run(true)).toEqual([1, 'ok']);
    expect(await run(false)).toEqual([0, 'skipped']);
  });

  it('a message with no work before it is the work: it is sent; and a wait is not used up by a job not done', async () => {
    const cool: WorkflowNode = { id: 'k', label: 'Only If', kind: 'control.cooldown', hours: 24 };
    const not = { automatic: true, done: async () => ({ met: false, detail: 'no' }) };
    const deps = makeDeps(); await executeWorkflowRun(chain(tell), trigger, ctx, deps, makeLedger(), not);
    expect(deps.notify).toHaveBeenCalledTimes(1);
    const ledger = makeLedger(); await executeWorkflowRun(chain(cool, ask('a', 'Write it')), trigger, ctx, makeDeps(), ledger, not);
    expect(ledger.stamps).toEqual([]);
  });

  it('what is read and what is long reach {{result}} whole', async () => {
    const long = 'x'.repeat(12_000); const deps = makeDeps({ gatherFacts: async () => 'the facts', runAgentTurn: vi.fn(async () => long) });
    await executeWorkflowRun(chain({ id: 'f', label: 'Read', kind: 'context.facts' }, { ...tell, id: 'n1' } as WorkflowNode, ask('a', 'Go'), tell), trigger, ctx, deps, makeLedger());
    expect((deps.notify as ReturnType<typeof vi.fn>).mock.calls.map((c) => (c[0] as string).length)).toEqual(['Ready: the facts'.length, 'Ready: '.length + 12_000]);
  });

  it('a try sends nothing, waits for nothing and uses up no wait; stopped, it goes no further', async () => {
    const ledger = makeLedger({ 'wf-1:default': Date.now() }); const deps = makeDeps(); const seen: string[] = [];
    const cool: WorkflowNode = { id: 'k', label: 'Only If', kind: 'control.cooldown', hours: 24 };
    const run = await executeWorkflowRun(chain(cool, ask('a', 'Write it'), tell), trigger, ctx, deps, ledger, { automatic: false, trying: true, onStep: (s) => seen.push(`${s.nodeId} ${s.state}`) });
    expect([run.status, ledger.stamps.length, (deps.notify as ReturnType<typeof vi.fn>).mock.calls.length]).toEqual(['ok', 0, 0]);
    expect(seen).toEqual(['k running', 'k ok', 'a running', 'a ok', 'n running', 'n ok']);
    const stop = new AbortController(); const late = makeDeps({ runAgentTurn: vi.fn(async () => { stop.abort(); return 'x'; }) });
    const stopped = await executeWorkflowRun(chain(ask('a', 'One'), ask('b', 'Two')), trigger, ctx, late, makeLedger(), { automatic: false, trying: true, signal: stop.signal });
    expect([stopped.status, stopped.error, prompts(late).length]).toEqual(['error', 'It was stopped.', 1]);
  });
});
