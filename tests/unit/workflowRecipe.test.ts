// workflowRecipe.test.ts — a routine as a list: read from any saved document,
// kept as one, written from his words, and said in words.

import { describe, expect, it } from 'vitest';
import { docPartsOf, freeId, recipeOf, splitByStart } from '../../src/services/workflows/workflowRecipe';
import { readRoutine, writeRoutine, type IWriterDeps } from '../../src/services/workflows/routineWriter';
import { validateWorkflow } from '../../src/services/workflows/workflowGraph';
import type { WorkflowDoc, WorkflowNode } from '../../src/services/workflows/workflowTypes';
import { missing } from '../../src/built-in/agents/agentsRecipe';
import { eventChoices, gaveWords, startWords, stepWords } from '../../src/built-in/agents/agentsRecipeWords';

const time = (id: string, at: string): WorkflowNode => ({ id, label: id, kind: 'trigger.schedule', spec: { kind: 'daily', time: at } });
const ask = (id: string, prompt = id, more = {}): WorkflowNode => ({ id, label: id, kind: 'action.agentTurn', prompt, ...more });
const doc = (nodes: WorkflowNode[], edges: [string, string][]): WorkflowDoc => ({ id: 'wf-1', name: 'R', class: 'quiet', enabled: true, source: 'user', createdAt: 0, updatedAt: 0, nodes, edges: edges.map(([from, to]) => ({ from, to })) });

describe('a document as a list', () => {
  it('is the steps in the order they run, one no start leads to last, and done as an older one kept it', () => {
    const d = doc([ask('c'), time('t', '05:00'), ask('a', 'a', { expect: { kind: 'k', x: 1 } }), ask('b'), ask('lost')], [['t', 'a'], ['a', 'b'], ['b', 'c']]);
    const r = recipeOf(d);
    expect([r.starts.map((n) => n.id), r.steps.map((n) => n.id), r.doneWhen]).toEqual([['t'], ['a', 'b', 'c', 'lost'], { kind: 'k', x: 1 }]);
  });

  it('a condition comes after the steps it did not hold', () => {
    const only: WorkflowNode = { id: 'o', label: 'o', kind: 'control.onlyIf', condition: 'x' };
    expect(recipeOf(doc([time('t', '05:00'), ask('a'), only, ask('b'), ask('c')], [['t', 'a'], ['a', 'o'], ['o', 'b'], ['a', 'c']])).steps.map((n) => n.id)).toEqual(['a', 'c', 'o', 'b']);
  });

  it('kept again it is a chain from every start, whole, and reads back the same', () => {
    const r = recipeOf(doc([time('t', '05:00'), time('u', '21:00'), ask('a', 'a', { expect: { kind: 'k' } }), ask('b')], [['t', 'a'], ['u', 'a'], ['a', 'b']]));
    const parts = docPartsOf(r);
    expect(parts.edges).toEqual([{ from: 't', to: 'a' }, { from: 'u', to: 'a' }, { from: 'a', to: 'b' }]);
    expect(parts.nodes.some((n) => 'expect' in n)).toBe(false);
    expect(validateWorkflow({ ...doc([], []), ...parts }).errors).toEqual([]);
    expect(recipeOf(parts)).toEqual({ ...r, steps: parts.nodes.slice(2) });
    expect(freeId([{ id: 's1' }, { id: 's3' }])).toBe('s4');
  });

  it('starts that lead to different steps are routines of their own; one routine stays as it was', () => {
    const two = doc([time('t', '05:00'), time('u', '21:00'), ask('a'), ask('b')], [['t', 'a'], ['u', 'b']]);
    expect(splitByStart(two, () => 'wf-9').map((d) => [d.id, d.name, d.nodes.map((n) => n.id).join()])).toEqual([['wf-1', 'R', 't,a'], ['wf-9', 'R 2', 'u,b']]);
    // Blank Steps began with a By Hand start: wired to nothing, it is no routine of its own.
    const hand: WorkflowNode = { id: 'h', label: 'h', kind: 'trigger.manual' };
    const blank = doc([hand, time('t', '05:00'), ask('a'), ask('loose')], [['t', 'a']]);
    expect(splitByStart(blank, () => 'x')).toEqual([blank]);
    // What one start leads to in two ways is two; the scheduled one keeps the id, and nothing is dropped.
    const cool: WorkflowNode = { id: 'k', label: 'k', kind: 'control.cooldown', hours: 24 };
    const ways = splitByStart(doc([hand, time('t', '05:00'), ask('m'), cool, ask('a'), ask('b'), ask('loose')], [['h', 'm'], ['t', 'k'], ['k', 'a'], ['t', 'b']]), () => 'wf-9');
    expect(ways.map((d) => [d.id, d.nodes.map((n) => n.id).join()])).toEqual([['wf-1', 't,k,a,loose'], ['wf-9', 't,b'], ['wf-9', 'h,m']]);
    const one = doc([time('t', '05:00'), time('u', '21:00'), ask('a')], [['t', 'a'], ['u', 'a']]);
    expect(splitByStart(one, () => 'x')).toEqual([one]);
  });
});

describe('a routine from his words', () => {
  const none = () => undefined;
  it('is read strictly: times, steps, and what is wrong said so the model can mend it', () => {
    const r = readRoutine('```json\n{"name":"Friday Papers","starts":[{"kind":"time","days":[5,7],"time":"16:05"}],"steps":[{"kind":"read","what":["pages"]},{"kind":"ask","task":"Sum up"}]}\n```', new Set(), none);
    expect([startWords(r.starts[0]).text, r.steps.map((s) => stepWords(s))]).toEqual(['Fri, Sun, 4:05 PM', [{ kind: 'Read', text: 'Your pages' }, { kind: 'Ask AI', text: 'Sum up' }]]);
    expect(missing(r)).toBeUndefined();
    const bad = (o: object) => () => readRoutine(JSON.stringify(o), new Set(['a']), none);
    expect(bad({ steps: [{ kind: 'tool', tool: 'b' }] })).toThrow(/no tool called "b"/);
    expect(bad({ starts: [{ kind: 'time', time: '25:00' }], steps: [] })).toThrow(/24-hour/);
    expect(bad({ steps: [{ kind: 'read' }] })).toThrow(/does anything/);
    expect(() => readRoutine('Sure!', new Set(), none)).toThrow(/not JSON/);
  });

  it('changed in words, what the words do not touch is kept whole, and a start it does not know is refused', () => {
    const was = recipeOf(doc([{ id: 'e', label: 'e', kind: 'trigger.event', verb: 'edited', source: 'canvas' }, { id: 'x', label: 'x', kind: 'context.exemplar', ref: { kind: 'page', id: 'p', name: 'Plan' } }, ask('a')], [['e', 'x'], ['x', 'a']]));
    const keep = (o: object) => readRoutine(JSON.stringify(o), new Set(), none, was);
    const r = keep({ starts: [{ kind: 'keep', id: 'e' }], steps: [{ kind: 'keep', id: 'x' }, { kind: 'ask', task: 'New' }] });
    expect([r.starts[0], r.steps[0]]).toMatchObject([{ kind: 'trigger.event', verb: 'edited' }, { kind: 'context.exemplar', ref: { id: 'p' } }]);
    expect(() => keep({ starts: [{ kind: 'keep', id: 'zz' }], steps: [] })).toThrow(/no "zz" to keep/);
    expect(() => keep({ starts: [{ kind: 'event' }], steps: [] })).toThrow(/starts\[0\]\.kind must be/);
  });

  it('a mistake is sent back once; the check he could mean is one that is there', async () => {
    const said: string[] = []; const answers = ['{"steps":[]}', '{"name":"Q","starts":[],"steps":[{"kind":"ask","task":"Add one"}],"done":{"check":"Row","name":"quotes"}}'];
    const deps: IWriterDeps = {
      tools: () => [], checks: () => [{ kind: 'row', offer: { label: 'Row', words: () => 'A row was added', choices: async () => [{ label: 'Quotes', spec: { kind: 'row', id: 'q' } }] } }],
      send: async function* (messages) { said.push(messages.at(-1)!.content as string); yield { content: answers.shift()! } as never; },
    };
    const r = await writeRoutine(deps, 'Add a quote each day');
    expect([r.doneWhen, r.starts[0].kind, said.length]).toEqual([{ kind: 'row', id: 'q' }, 'trigger.manual', 2]);
    expect(said[1]).toMatch(/no step that does anything/);
    answers.push('no', 'no');
    await expect(writeRoutine(deps, 'x')).rejects.toThrow(/could not write this/);
  });
});

describe('a routine in words', () => {
  it('says what is missing, at its line', () => {
    const r = recipeOf(doc([time('t', '05:00'), ask('a', ' ')], [['t', 'a']]));
    expect(missing(r)).toEqual({ line: 'a', says: 'Say what it should do.' });
    expect(missing({ ...r, steps: [{ ...r.steps[0], prompt: 'x' } as never] }, false)?.line).toBe('done');
    expect(missing({ ...r, starts: [] })?.says).toBe('Say when it runs.');
    expect(missing({ ...r, starts: [{ id: 'e', label: 'E', kind: 'trigger.event' }] })?.line).toBe('e');
  });

  it('a tool, a wait, a message and what was read, each as a person would say it', () => {
    expect(stepWords({ id: 'a', label: '', kind: 'control.cooldown', hours: 72 }).text).toBe('it has not run for 3 days');
    expect(stepWords({ id: 'a', label: '', kind: 'action.notify', message: 'Ready: {{result}}' }).text).toBe('Ready: what the step before found');
    expect(gaveWords({ id: 'a', label: '', kind: 'context.facts' }, 'Now: today\n\nPLANNER:\nToday: 1 events\n- Pay\n- Call\n\nRECENT ACTIVITY:\n1\n2')).toBe('Planner: 2 open tasks, 2 things you did.');
    expect(gaveWords({ id: 'a', label: '', kind: 'control.onlyIf', condition: '' }, 'There are two.\n**YES**')).toBe('There are two.');
  });

  it('what can start one is what has happened here, never the window or the app’s own running', () => {
    const e = (actor: string, verb: string, object: string, source: string, count = 1) => ({ ts: 0, actor, verb, object, source, count });
    const c = eventChoices([e('user', 'focused', 'x view', 'focus'), e('system', 'started', 'session', 'session'), e('user', 'edited', 'page "Papers"', 'canvas', 3), e('user', 'edited', 'page "Notes"', 'canvas'), e('ext:x.mail', 'signal', 'Synced 4 emails', 'signal:x.mail')]);
    expect(c.map((x) => x.label)).toEqual(['You edited a page', 'News from Mail', 'You edited page "Papers"', 'You edited page "Notes"', 'Synced 4 emails']);
    expect(c[2].start).toEqual({ actor: 'user', verb: 'edited', source: 'canvas', object: 'page "Papers"' });
  });
});
