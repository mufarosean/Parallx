// agentsRecipeWords.ts — a routine's lines in words: what kind each is, and
// what it does. Pure, but for reading what has happened here, for the starts.

import { toolWords } from '../../services/toolCallWords.js';
import type { IActivityEvent } from '../../services/activityJournalService.js';
import { normalizeFactsInclude, type EventTriggerNode, type FactsInclude, type WorkflowTriggerNode } from '../../services/workflows/workflowTypes.js';
import type { RecipeStep } from '../../services/workflows/workflowRecipe.js';
import { specWords } from './agentsSchedule.js';

export const READS: readonly { readonly key: keyof Omit<FactsInclude, 'planner'>; readonly label: string }[] = [
  { key: 'schedule', label: 'Today’s schedule' },
  { key: 'activity', label: 'What you did lately' },
  { key: 'pages', label: 'Your pages' },
  { key: 'sync', label: 'Failed syncs' },
];

/** The reads that are on; a node that names none reads them all. */
export function readsOf(include: FactsInclude | undefined): (typeof READS)[number]['key'][] {
  const inc = normalizeFactsInclude(include);
  const named = READS.filter((r) => inc[r.key] !== undefined);
  return (named.length ? named.filter((r) => inc[r.key]) : [...READS]).map((r) => r.key);
}

export interface ILineWords { readonly kind: string; readonly text: string }

const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** "3 days", "12 hours". */
export function hoursWords(hours: number): string {
  const [n, unit] = hours >= 24 && hours % 24 === 0 ? [hours / 24, 'day'] : [hours, 'hour'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

export function startWords(t: WorkflowTriggerNode): ILineWords {
  if (t.kind === 'trigger.manual') return { kind: 'By Hand', text: 'When you press Run' };
  if (t.kind === 'trigger.event') return { kind: 'Event', text: eventWords(t) };
  const w = specWords(t.spec);
  return { kind: 'Time', text: w.raw ? `${w.days} (${w.raw})` : [w.days, w.time].filter(Boolean).join(', ') };
}

/** "You edited page "Papers"", "You edited a page". */
export function eventWords(t: Pick<EventTriggerNode, 'actor' | 'verb' | 'source' | 'object'>, like?: string): string {
  const who = t.actor === 'user' ? 'You' : t.actor === 'ai' ? 'The AI' : t.actor ? 'The app' : 'Something';
  const from = /^signal:(.+)$/.exec(t.source ?? '')?.[1];
  if (from) return t.object ?? `News from ${from.split(/[.-]/).pop()!.replace(/^./, (c) => c.toUpperCase())}`;
  const kind = /^([a-z]+(?: [a-z]+)*) ["“]/.exec(like ?? '')?.[1];
  const what = t.object ?? (kind ? `${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}` : t.source ? `something in ${t.source}` : 'something');
  return `${who} ${t.verb ?? 'did'} ${what}`;
}

/** Notes about the window, the menus and the app's own running: nothing a routine should start from. */
const NOT_STARTS = /^(focus|window|menu|layout|app|session|runtime|storage|settings|ai-config|command|tool|python|notebook|chat.*)$/;

export interface IEventChoice { readonly label: string; readonly start: Pick<EventTriggerNode, 'actor' | 'verb' | 'source' | 'object'> }

/** What can start a routine, from what has happened here: each kind of thing, then the very things, the commonest first. */
export function eventChoices(events: readonly IActivityEvent[]): IEventChoice[] {
  const kinds = new Map<string, { n: number; label: string; start: IEventChoice['start'] }>();
  const things = new Map<string, { n: number; label: string; start: IEventChoice['start'] }>();
  for (const e of events) {
    if (NOT_STARTS.test(e.source) || e.verb === 'viewing' || e.verb === 'closed') continue;
    const any = { actor: e.actor, verb: e.verb, source: e.source };
    const add = (into: typeof kinds, start: IEventChoice['start']): void => {
      const key = JSON.stringify(start); const had = into.get(key);
      if (had) had.n += e.count; else into.set(key, { n: e.count, label: eventWords(start, e.object), start });
    };
    add(kinds, any); add(things, { ...any, object: e.object });
  }
  const top = (m: typeof kinds, max: number): IEventChoice[] => [...m.values()].sort((a, b) => b.n - a.n).slice(0, max).map(({ label, start }) => ({ label, start }));
  const seen = new Set<string>();
  return [...top(kinds, 12), ...top(things, 20)].filter((c) => !seen.has(c.label) && !!seen.add(c.label));
}

export function stepWords(s: RecipeStep): ILineWords {
  const result = (t: string): string => t.replace(/\{\{\s*result\s*\}\}/g, 'what the step before found');
  switch (s.kind) {
    case 'context.facts': { const on = READS.filter((r) => readsOf(s.include).includes(r.key)); return { kind: 'Read', text: on.map((r, i) => (i ? lower(r.label) : r.label)).join(', ') || 'Nothing picked' }; }
    case 'context.exemplar': return { kind: 'Read', text: s.ref.id ? `${s.ref.name ?? 'A page'}, as the layout` : 'No page picked' };
    case 'control.cooldown': return { kind: 'Only If', text: s.hours > 0 ? `it has not run for ${hoursWords(s.hours)}` : 'always' };
    case 'control.onlyIf': return { kind: 'Only If', text: s.condition.trim() || 'Say what has to be so' };
    case 'action.agentTurn': return { kind: 'Ask AI', text: s.prompt.trim() || 'Say what it should do' };
    case 'action.command': return { kind: 'Command', text: s.commandId || 'No command picked' };
    case 'action.notify': return { kind: 'Tell Me', text: result(s.message.trim()) || 'Say what to tell you' };
    case 'action.tool': {
      const args = Object.values(s.args ?? {}).filter((v) => ['string', 'number'].includes(typeof v) && v !== '').map((v) => result(String(v)));
      return { kind: 'Tool', text: s.toolName ? `${toolWords(s.toolName)}${args.length ? `: ${args.join(', ')}` : ''}` : 'No tool picked' };
    }
  }
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What a step gave, as its line shows it: what was read in a few words, an answer without its closing yes or no. */
export function gaveWords(s: RecipeStep | undefined, text: string): string {
  if (s?.kind === 'control.onlyIf') return text.replace(/(\n[\W_]*([Yy][Ee][Ss]|[Nn][Oo])|\b(YES|NO))[\W_]*$/, '').trim();
  if (s?.kind !== 'context.facts') return text;
  const said: string[] = [];
  for (const block of text.split(/\n\n/)) {
    const [head, ...lines] = block.split('\n');
    if (/^Now:/.test(head)) continue;
    if (/^RECENT ACTIVITY/.test(head)) said.push(`${count(lines.length, 'thing')} you did`);
    else if (/^WORKSPACE PAGES/.test(head)) said.push(count(lines.length, 'page'));
    else if (/^SYNC/.test(head)) said.push('a sync is failing');
    else { const name = head.replace(/:$/, '').toLowerCase(); said.push(`${name.charAt(0).toUpperCase()}${name.slice(1)}: ${count(lines.filter((l) => l.startsWith('- ')).length, 'open task')}`); }
  }
  return said.length ? `${said.join(', ')}.` : 'Nothing to read.';
}
