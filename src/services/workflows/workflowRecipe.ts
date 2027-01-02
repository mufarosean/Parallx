// workflowRecipe.ts — a routine as a list: what starts it, its steps in the
// order they run, and how the app tells it is done.
//
// The saved document is a graph, and a run walks it one node after another.
// The list is that walk, so making a routine and reading one are the same
// thing. Pure.

import { executionOrder } from './workflowGraph.js';
import { doneWhenOf, isTriggerNode, type WorkflowDoc, type WorkflowNode, type WorkflowTriggerNode } from './workflowTypes.js';

export type RecipeStep = Exclude<WorkflowNode, WorkflowTriggerNode>;

export interface IRecipe {
  readonly name: string;
  readonly starts: readonly WorkflowTriggerNode[];
  readonly steps: readonly RecipeStep[];
  readonly doneWhen?: WorkflowDoc['doneWhen'];
}

/**
 * The steps in an order that is right as a list: each after all that lead to
 * it, and a condition as late as it can be, so that it holds only what it
 * held in the graph wherever a list can say that.
 */
function listOrder(doc: Pick<WorkflowDoc, 'nodes' | 'edges'>, among: ReadonlySet<string>): string[] {
  const nodes = doc.nodes.filter((n) => among.has(n.id));
  const waits = new Map(nodes.map((n) => [n.id, new Set(doc.edges.filter((e) => e.to === n.id && among.has(e.from)).map((e) => e.from))]));
  const out: string[] = [];
  while (out.length < nodes.length) {
    const ready = nodes.filter((n) => !out.includes(n.id) && [...waits.get(n.id)!].every((id) => out.includes(id)));
    const next = ready.find((n) => !n.kind.startsWith('control.')) ?? ready[0];
    if (!next) break; // a circle: no order is right
    out.push(next.id);
  }
  return out;
}

/** A document as a list: its steps in the order a run takes them, then any no start leads to. */
export function recipeOf(doc: Pick<WorkflowDoc, 'name' | 'nodes' | 'edges' | 'doneWhen'>): IRecipe {
  const starts = doc.nodes.filter(isTriggerNode);
  const ids = listOrder(doc, new Set(starts.flatMap((t) => executionOrder(doc as WorkflowDoc, t.id))));
  for (const n of doc.nodes) if (!isTriggerNode(n) && !ids.includes(n.id)) ids.push(n.id);
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const steps = ids.map((id) => byId.get(id)).filter((n): n is RecipeStep => !!n && !isTriggerNode(n));
  const doneWhen = doneWhenOf(doc);
  return { name: doc.name, starts, steps, ...(doneWhen ? { doneWhen } : {}) };
}

/** The list as what a document keeps of it: every start leads to the first step, and each step to the next. */
export function docPartsOf(recipe: IRecipe): Pick<WorkflowDoc, 'name' | 'nodes' | 'edges' | 'doneWhen'> {
  const steps = recipe.steps.map((n): RecipeStep => {
    if (n.kind !== 'action.agentTurn' || !n.expect) return n;
    const { expect: _moved, ...rest } = n;
    return rest;
  });
  const edges: { from: string; to: string }[] = [];
  if (steps.length) for (const t of recipe.starts) edges.push({ from: t.id, to: steps[0].id });
  steps.forEach((n, i) => { if (i > 0) edges.push({ from: steps[i - 1].id, to: n.id }); });
  return { name: recipe.name, nodes: [...recipe.starts, ...steps], edges, doneWhen: recipe.doneWhen };
}

/** An id no node of these has. */
export function freeId(nodes: readonly { readonly id: string }[], stem = 's'): string {
  const taken = new Set(nodes.map((n) => n.id));
  for (let i = nodes.length + 1; ; i++) if (!taken.has(`${stem}${i}`)) return `${stem}${i}`;
}

/**
 * Steps that have nothing to do with each other are routines of their own (a
 * list holds one): one document for each, with the starts that lead to it. The
 * one with a schedule keeps the id, and with it its runs and its next time. A
 * start that leads nowhere starts the first. A document that is one routine
 * comes back alone, as it was.
 */
export function splitByStart(doc: WorkflowDoc, nextId: () => string): WorkflowDoc[] {
  const starts = doc.nodes.filter(isTriggerNode);
  const steps = doc.nodes.filter((n) => !isTriggerNode(n));
  // Which steps hang together, the starts aside.
  const group = new Map(steps.map((n, i) => [n.id, i]));
  for (let again = true; again;) {
    again = false;
    for (const { from, to } of doc.edges) {
      const a = group.get(from); const b = group.get(to);
      if (a === undefined || b === undefined || a === b) continue;
      group.set(from, Math.min(a, b)); group.set(to, Math.min(a, b)); again = true;
    }
  }
  const parts = [...new Set(group.values())].map((g) => {
    const ids = new Set(steps.filter((n) => group.get(n.id) === g).map((n) => n.id));
    return { ids, starts: starts.filter((t) => doc.edges.some((e) => e.from === t.id && ids.has(e.to))) };
  });
  const run = parts.filter((p) => p.starts.length);
  if (run.length <= 1) return [doc];
  const scheduled = (p: (typeof run)[number]): number => (p.starts.some((t) => t.kind === 'trigger.schedule') ? 0 : 1);
  run.sort((a, b) => scheduled(a) - scheduled(b));
  // What no start leads to is kept, where he can see it.
  const loose = parts.filter((p) => !p.starts.length).flatMap((p) => [...p.ids]);
  const idle = starts.filter((t) => !run.some((p) => p.starts.includes(t))).map((t) => t.id);
  return run.map((p, i) => {
    const keep = (id: string): boolean => p.ids.has(id) || p.starts.some((t) => t.id === id) || (i === 0 && (loose.includes(id) || idle.includes(id)));
    return {
      ...doc,
      ...(i > 0 ? { id: nextId(), name: `${doc.name} ${i + 1}` } : {}),
      nodes: doc.nodes.filter((n) => keep(n.id)),
      edges: doc.edges.filter((e) => keep(e.from) && keep(e.to)),
    };
  });
}
