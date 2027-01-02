// routineWriter.ts — a routine from what he says should happen.
//
// His own model writes the steps as JSON in the one shape asked for; what it
// wrote is read strictly, and a mistake is sent back to it once. Nothing is
// saved here: the steps go to the routine's page, where he checks them.

import type { IChatMessage, IChatRequestOptions, IChatResponseChunk } from '../chatTypes.js';
import type { ICheckOffer, IExpectationCheckSpec } from '../companion/companionTypes.js';
import type { IRecipe, RecipeStep } from './workflowRecipe.js';
import type { WorkflowTriggerNode } from './workflowTypes.js';

export interface IWriterTool { readonly name: string; readonly description: string; readonly parameters?: Record<string, unknown> }
export interface IWriterDeps {
  send(messages: readonly IChatMessage[], options: IChatRequestOptions, signal?: AbortSignal): AsyncIterable<IChatResponseChunk>;
  tools(): readonly IWriterTool[];
  checks(): ReadonlyArray<{ readonly kind: string; readonly offer: ICheckOffer }>;
}

const SHAPE = {
  type: 'object',
  required: ['name', 'starts', 'steps'],
  properties: {
    name: { type: 'string' },
    starts: { type: 'array', items: { type: 'object', required: ['kind'], properties: { kind: { type: 'string', enum: ['time', 'every', 'hand', 'keep'] }, id: { type: 'string' }, days: { type: 'array', items: { type: 'integer' } }, time: { type: 'string' }, every: { type: 'string' } } } },
    steps: {
      type: 'array', items: {
        type: 'object', required: ['kind'],
        properties: { kind: { type: 'string', enum: ['read', 'tool', 'onlyIf', 'ask', 'tell', 'keep'] }, id: { type: 'string' }, what: { type: 'array', items: { type: 'string', enum: ['schedule', 'activity', 'pages'] } }, tool: { type: 'string' }, args: { type: 'object' }, condition: { type: 'string' }, task: { type: 'string' }, message: { type: 'string' } },
      },
    },
    done: { type: 'object', properties: { check: { type: 'string' }, name: { type: 'string' } } },
  },
} as const;

function toolLine(t: IWriterTool): string {
  const props = Object.keys((t.parameters?.['properties'] as object | undefined) ?? {});
  const must = new Set((t.parameters?.['required'] as string[] | undefined) ?? []);
  return `- ${t.name}(${props.slice(0, 8).map((p) => (must.has(p) ? p : `${p}?`)).join(', ')}): ${t.description.replace(/\s+/g, ' ').split(/(?<=\.)\s/)[0].slice(0, 110)}`;
}

/** What the model is told. Test seam. */
export function writerPrompt(deps: Pick<IWriterDeps, 'tools' | 'checks'>, offers: readonly string[]): string {
  return [
    'You write a routine for an app: what starts it, and its steps in order. Answer with JSON only.',
    'starts: {"kind":"time","days":[1,2,3,4,5],"time":"07:45"} (0 is Sunday, 24-hour time), {"kind":"every","every":"30m"|"2h"|"1d"}, or {"kind":"hand"} when nothing says when.',
    'steps run one after another, and each gets what the steps before it found:',
    '- {"kind":"read","what":["schedule","activity","pages"]}: today\'s schedule and open tasks; what he did lately; his pages.',
    '- {"kind":"tool","tool":"<exact name>","args":{…}}: one tool used directly, only when its arguments are already known. {{result}} in an argument is what the step before gave.',
    '- {"kind":"onlyIf","condition":"there is at least one"}: the routine goes on only when this is so. Use it only when he said so.',
    '- {"kind":"ask","task":"…"}: work for the AI, which can use every tool. Say the whole job, in his words where he gave them.',
    '- {"kind":"tell","message":"…"}: a short message to him. Use it only when he asked to be told.',
    'Use as few steps as do the job: often one "ask" is enough. name is two to four words, each starting with a capital.',
    ...(offers.length ? ['done says how the app can see that it is done, when one of these fits; leave it out when none does:', ...offers] : []),
    'The tools there are:',
    ...deps.tools().map(toolLine),
  ].join('\n');
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const CLOCK = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** What the model wrote, as a routine; throws with what is wrong with it, in words it can use. Test seam. */
export function readRoutine(raw: string, toolNames: ReadonlySet<string>, done: (d: Record<string, unknown>) => IExpectationCheckSpec | undefined, was?: IRecipe): IRecipe {
  const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  let o: Record<string, unknown>;
  try { o = JSON.parse(json) as Record<string, unknown>; } catch { throw new Error('That is not JSON.'); }
  /** One of the routine as it was, kept as it is. */
  const kept = <T extends { readonly id: string }>(of: readonly T[] | undefined, s: Record<string, unknown>, where: string): T => {
    const had = of?.find((x) => x.id === text(s['id']));
    if (!had) throw new Error(`${where}: there is no "${text(s['id'])}" to keep.`);
    return had;
  };
  const starts = (Array.isArray(o['starts']) ? o['starts'] : []).map((s: Record<string, unknown>, i): WorkflowTriggerNode => {
    const id = `t${i + 1}`;
    if (s?.['kind'] === 'time') {
      const at = CLOCK.exec(text(s['time']));
      if (!at) throw new Error(`starts[${i}].time must be a 24-hour time such as "07:45".`);
      const days = [...new Set((Array.isArray(s['days']) ? s['days'] : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 7).map((d) => d % 7))].sort();
      return { id, label: 'Time', kind: 'trigger.schedule', spec: { kind: 'cron', expr: `${Number(at[2])} ${Number(at[1])} * * ${days.length === 0 || days.length === 7 ? '*' : days.join(',')}` } };
    }
    if (s?.['kind'] === 'every') {
      const every = text(s['every']);
      if (!/^\d+[mhd]$/.test(every)) throw new Error(`starts[${i}].every must look like "30m", "2h" or "1d".`);
      return { id, label: 'Time', kind: 'trigger.schedule', spec: { kind: 'interval', every } };
    }
    if (s?.['kind'] === 'hand') return { id, label: 'By Hand', kind: 'trigger.manual' };
    if (s?.['kind'] === 'keep') return { ...kept(was?.starts, s, `starts[${i}]`), id };
    throw new Error(`starts[${i}].kind must be time, every${was ? ', hand or keep' : ' or hand'}.`);
  });
  const steps = (Array.isArray(o['steps']) ? o['steps'] : []).map((s: Record<string, unknown>, i): RecipeStep => {
    const id = `s${i + 1}`;
    const need = (key: string): string => { const v = text(s?.[key]); if (!v) throw new Error(`steps[${i}].${key} is missing.`); return v; };
    switch (s?.['kind']) {
      case 'read': {
        const what = new Set((Array.isArray(s['what']) ? s['what'] : []).map(String));
        const picked = (['schedule', 'activity', 'pages'] as const).filter((k) => what.has(k));
        return { id, label: 'Read', kind: 'context.facts', ...(picked.length ? { include: Object.fromEntries(picked.map((k) => [k, true])) } : {}) };
      }
      case 'tool': {
        const toolName = need('tool');
        if (!toolNames.has(toolName)) throw new Error(`steps[${i}]: there is no tool called "${toolName}". Use a name from the list, or an "ask" step.`);
        const args = s['args'] && typeof s['args'] === 'object' && !Array.isArray(s['args']) ? s['args'] as Record<string, unknown> : {};
        return { id, label: 'Tool', kind: 'action.tool', toolName, args };
      }
      case 'onlyIf': return { id, label: 'Only If', kind: 'control.onlyIf', condition: need('condition') };
      case 'ask': return { id, label: 'Ask AI', kind: 'action.agentTurn', prompt: need('task') };
      case 'tell': return { id, label: 'Tell Me', kind: 'action.notify', message: need('message') };
      case 'keep': return { ...kept(was?.steps, s, `steps[${i}]`), id };
      default: throw new Error(`steps[${i}].kind must be read, tool, onlyIf, ask${was ? ', tell or keep' : ' or tell'}.`);
    }
  });
  if (!steps.some((s) => s.kind.startsWith('action.'))) throw new Error('There is no step that does anything.');
  const d = o['done'] && typeof o['done'] === 'object' ? done(o['done'] as Record<string, unknown>) : undefined;
  return { name: text(o['name']) || 'New Routine', starts: starts.length ? starts : [{ id: 't1', label: 'By Hand', kind: 'trigger.manual' }], steps, ...(d ? { doneWhen: d } : {}) };
}

/** The routine he described; or `now`, changed as he said. */
export async function writeRoutine(deps: IWriterDeps, said: string, now?: IRecipe, signal?: AbortSignal): Promise<IRecipe> {
  // Each way to see it done, by a name the model can give back.
  const made: { says: string; of(d: Record<string, unknown>): IExpectationCheckSpec | undefined }[] = [];
  for (const { offer } of deps.checks()) {
    const { named } = offer;
    if (named) made.push({ says: `- {"check":"${offer.label}","name":"…"}: ${offer.words(named.make('<name>'))}`, of: (d) => (text(d['check']) === offer.label ? named.make(text(d['name'])) : undefined) });
    const choices = (await offer.choices?.().catch(() => [])) ?? [];
    if (choices.length) made.push({
      says: `- {"check":"${offer.label}","name":"…"} with one of these names: ${choices.slice(0, 40).map((c) => `"${c.label}"`).join(', ')}: ${offer.words({ kind: '', name: '<name>' })}`,
      of: (d) => (text(d['check']) === offer.label ? choices.find((c) => c.label.toLowerCase() === text(d['name']).toLowerCase())?.spec : undefined),
    });
  }
  const names = new Set(deps.tools().map((t) => t.name));
  const messages: IChatMessage[] = [
    { role: 'system', content: writerPrompt(deps, made.map((m) => m.says)) },
    { role: 'user', content: now ? `The routine as it is:\n${JSON.stringify(now)}\n\nChange it like this:\n${said}\n\nAnswer with the whole routine. Whatever this does not touch stays as it is: {"kind":"keep","id":"<its id>"} in its place, for a start or a step. Leave done out unless it has to change.` : said },
  ];
  for (let tries = 0; ; tries++) {
    let raw = '';
    for await (const chunk of deps.send(messages, { temperature: 0.2, format: SHAPE, engine: { label: 'Writing a routine' } }, signal)) raw += chunk.content ?? '';
    if (signal?.aborted) throw new Error('Stopped.');
    try { const r = readRoutine(raw, names, (d) => { for (const m of made) { const spec = m.of(d); if (spec) return spec; } return undefined; }, now); return now?.doneWhen && !r.doneWhen ? { ...r, doneWhen: now.doneWhen } : r; } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      if (tries > 0) throw new Error(`The model could not write this as steps. ${why}`);
      messages.push({ role: 'assistant', content: raw }, { role: 'user', content: `${why} Write the whole JSON again.` });
    }
  }
}
