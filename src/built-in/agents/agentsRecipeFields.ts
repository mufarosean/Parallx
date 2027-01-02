// agentsRecipeFields.ts — a line of a routine, opened in place: the fields of
// what starts it, of a step, and of how it is done. Typing changes the
// routine and draws nothing; a choice that changes the fields draws them again.

import { createBlock, createButton, createInput, createSelect, createTimeField, createToggle, sceneSlug } from '../../ui/kit.js';
import { createTextArea } from '../../ui/textArea.js';
import type { ICheckOffer, IExpectationCheckSpec } from '../../services/companion/companionTypes.js';
import { toolWords } from '../../services/toolCallWords.js';
import type { RecipeStep } from '../../services/workflows/workflowRecipe.js';
import type { WorkflowTriggerNode } from '../../services/workflows/workflowTypes.js';
import { weeklyOf } from './agentsSchedule.js';
import { READS, readsOf, type IEventChoice } from './agentsRecipeWords.js';
import type { Act } from './agentsRunLine.js';

/** What the fields choose from, read when the page opens. */
export interface IRecipeChoices {
  readonly events: readonly IEventChoice[];
  readonly pages: readonly { readonly id: string; readonly name: string; readonly kind: 'page' | 'template' }[];
  readonly tools: readonly { readonly name: string; readonly description: string; readonly parameters?: Record<string, unknown> }[];
}

export interface IFieldHost {
  readonly act: Act;
  readonly choices: IRecipeChoices;
  /** Draw the line again: its fields have changed. */
  redraw(): void;
  /** Dropped when the line is drawn again. */
  own(d: { dispose(): void }): void;
}

const DAYS: readonly (readonly [string, number])[] = [['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 0]];

function words(host: HTMLElement, f: IFieldHost, id: string, label: string, value: string, set: (v: string) => void, hint = '', rows = 1): void {
  f.own(createTextArea(host, { id, label, value, placeholder: hint, rows, onInput: set }));
}

function line(host: HTMLElement, f: IFieldHost, id: string, label: string, value: string, set: (v: string) => void, placeholder = ''): void {
  const input = createInput(host, { id, label, value, placeholder });
  input.element.addEventListener('input', () => set(input.value));
  f.own(input);
}

function pick(host: HTMLElement, f: IFieldHost, id: string, label: string, items: readonly { value: string; label: string }[], value: string, set: (v: string) => void): void {
  f.own(createSelect(host, { id, label, items, value, onChange: set }));
}

/** 5-field cron for the chosen days and time. */
export function weeklyCron(days: ReadonlySet<number>, time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${m} ${h} * * ${days.size === 0 || days.size === 7 ? '*' : [...days].sort((a, b) => a - b).join(',')}`;
}

export function startFields(host: HTMLElement, f: IFieldHost, t: WorkflowTriggerNode, set: (t: WorkflowTriggerNode) => void): void {
  if (t.kind === 'trigger.manual') return;
  if (t.kind === 'trigger.event') {
    const key = (s: object): string => JSON.stringify(s);
    const now = key({ actor: t.actor, verb: t.verb, source: t.source, ...(t.object ? { object: t.object } : {}) });
    const items = f.choices.events.map((e) => ({ value: key(e.start), label: e.label }));
    if (!items.some((i) => i.value === now)) items.unshift({ value: now, label: t.verb ? 'As it is' : items.length ? 'Pick what starts it' : 'Nothing has happened here yet' });
    pick(host, f, 'agents.recipe.event', 'What starts it', items, now, (v) => { set({ id: t.id, label: 'Event', kind: 'trigger.event', ...(JSON.parse(v) as IEventChoice['start']) }); f.redraw(); });
    return;
  }
  const { spec } = t;
  const put = (next: typeof spec): void => set({ ...t, spec: next });
  const weekly = weeklyOf(spec);
  if (weekly) {
    const pad = (n: number): string => String(n).padStart(2, '0');
    const days = new Set(weekly.days);
    let time = `${pad(weekly.hour)}:${pad(weekly.minute)}`;
    const save = (): void => put({ kind: 'cron', expr: weeklyCron(days, time) });
    const chips = createBlock(host, 'div', { className: 'agents-routine__days', attrs: { role: 'group', 'aria-label': 'Days' } });
    for (const [label, dow] of DAYS) {
      const chip = createButton(chips, { id: `agents.recipe.day.${sceneSlug(label)}`, label, kind: 'secondary', size: 'sm', ...f.act(`day.${dow}`, () => {
        // The last day stays on: a routine with no day would never run.
        if (!days.has(dow)) days.add(dow); else if (days.size > 1) days.delete(dow);
        chip.setAttribute('aria-pressed', String(days.has(dow)));
        save();
      }) });
      chip.classList.add('agents-routine__day');
      chip.setAttribute('aria-pressed', String(days.has(dow)));
    }
    f.own(createTimeField(host, { id: 'agents.recipe.time', label: 'Time', value: time, onChange: (v) => { if (/^\d{1,2}:\d{2}$/.test(v)) { time = v; save(); } } }));
    return;
  }
  if (spec.kind === 'interval') {
    const m = /^(\d+(?:\.\d+)?)([smhd])$/i.exec(spec.every.trim());
    let n = m?.[1] ?? '1'; let unit = (m?.[2] ?? 'h').toLowerCase();
    const row = createBlock(host, 'div', { className: 'agents-routine__two' });
    const save = (): void => { if (Number(n) > 0) put({ kind: 'interval', every: `${n}${unit}` }); };
    line(row, f, 'agents.recipe.every', 'How many', n, (v) => { n = v.trim(); save(); });
    pick(row, f, 'agents.recipe.unit', 'Minutes, hours or days', [{ value: 'm', label: 'Minutes' }, { value: 'h', label: 'Hours' }, { value: 'd', label: 'Days' }], unit, (v) => { unit = v; save(); });
    return;
  }
  if (spec.kind === 'once') { line(host, f, 'agents.recipe.once', 'Day and time', spec.at.replace('T', ' '), (v) => put({ kind: 'once', at: v.trim().replace(' ', 'T') }), '2027-01-31 09:00'); return; }
  line(host, f, 'agents.recipe.cron', 'Its schedule, as written', spec.kind === 'cron' ? spec.expr : '', (v) => put({ kind: 'cron', expr: v.trim() }));
}

export function stepFields(host: HTMLElement, f: IFieldHost, s: RecipeStep, set: (s: RecipeStep) => void): void {
  switch (s.kind) {
    case 'context.facts': {
      const on = new Set(readsOf(s.include));
      for (const r of READS) {
        const row = createBlock(host, 'div', { className: 'agents-recipe__read' });
        createBlock(row, 'span', { text: r.label });
        f.own(createToggle(row, { id: `agents.recipe.read.${r.key}`, label: r.label, checked: on.has(r.key), onChange: (v: boolean) => {
          if (v) on.add(r.key); else on.delete(r.key);
          set({ ...s, include: Object.fromEntries(READS.map((x) => [x.key, on.has(x.key)])) });
        } }));
      }
      return;
    }
    case 'context.exemplar': {
      const { pages } = f.choices;
      const now = s.ref.id ? `${s.ref.kind}:${s.ref.id}` : '';
      const items = pages.map((p) => ({ value: `${p.kind}:${p.id}`, label: p.name }));
      if (!items.some((i) => i.value === now)) items.unshift({ value: now, label: s.ref.name ?? 'Pick a page' });
      pick(host, f, 'agents.recipe.layout', 'The page to follow', items, now, (v) => {
        const p = pages.find((x) => `${x.kind}:${x.id}` === v);
        if (p) set({ ...s, ref: { kind: p.kind, id: p.id, name: p.name } });
      });
      return;
    }
    case 'control.cooldown': line(host, f, 'agents.recipe.days', 'Days it has not run for', String(Number((s.hours / 24).toFixed(2))), (v) => { const n = Number(v); if (n > 0) set({ ...s, hours: Math.round(n * 24) }); }); return;
    case 'control.onlyIf': words(host, f, 'agents.recipe.condition', 'What has to be so', s.condition, (v) => set({ ...s, condition: v }), 'there is anything new'); return;
    case 'action.agentTurn': words(host, f, 'agents.recipe.task', 'What it should do', s.prompt, (v) => set({ ...s, prompt: v }), 'Sum up what changed since yesterday, with anything due today first.', 4); return;
    case 'action.notify': words(host, f, 'agents.recipe.message', 'What to tell you', s.message, (v) => set({ ...s, message: v }), 'The report is ready'); return;
    case 'action.command': line(host, f, 'agents.recipe.command', 'The command', s.commandId, (v) => set({ ...s, commandId: v.trim() })); return;
    case 'action.tool': {
      const { tools } = f.choices;
      const items = [...tools].map((t) => ({ value: t.name, label: toolWords(t.name) })).sort((a, b) => a.label.localeCompare(b.label));
      if (!items.some((i) => i.value === s.toolName)) items.unshift({ value: s.toolName, label: s.toolName ? `${toolWords(s.toolName)} (turned off)` : 'Pick a tool' });
      pick(host, f, 'agents.recipe.tool', 'The tool', items, s.toolName, (v) => { set({ ...s, toolName: v, args: {} }); f.redraw(); });
      toolArguments(host, f, s, tools.find((t) => t.name === s.toolName)?.parameters, set);
    }
  }
}

/** A field for each thing the tool asks for, those it needs first. */
function toolArguments(host: HTMLElement, f: IFieldHost, s: Extract<RecipeStep, { kind: 'action.tool' }>, schema: Record<string, unknown> | undefined, set: (s: RecipeStep) => void): void {
  const props = (schema?.['properties'] ?? {}) as Record<string, { type?: string; enum?: unknown[]; description?: string }>;
  const must = new Set((schema?.['required'] as string[] | undefined) ?? []);
  let args: Record<string, unknown> = { ...(s.args ?? {}) };
  const put = (key: string, v: unknown): void => { args = { ...args }; if (v === undefined) delete args[key]; else args[key] = v; set({ ...s, args }); };
  for (const key of Object.keys(props).sort((a, b) => Number(must.has(b)) - Number(must.has(a)))) {
    const p = props[key]; const id = `agents.recipe.arg.${sceneSlug(key)}`; const now = args[key];
    const label = toolWords(key); const field = createBlock(host, 'div', { className: 'agents-routine__field', attrs: p.description ? { title: p.description } : {} });
    createBlock(field, 'div', { className: 'agents-routine__label', text: must.has(key) ? label : `${label} (optional)` });
    if (p.enum || p.type === 'boolean') {
      const all = (p.enum ?? [true, false]).map((v) => ({ value: JSON.stringify(v), label: v === true ? 'Yes' : v === false ? 'No' : String(v) }));
      pick(field, f, id, label, [{ value: '', label: 'Not set' }, ...all], now === undefined ? '' : JSON.stringify(now), (v) => put(key, v ? JSON.parse(v) : undefined));
    } else if (p.type === 'number' || p.type === 'integer') line(field, f, id, label, now === undefined ? '' : String(now), (v) => put(key, v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined));
    else if (p.type === 'string' || p.type === undefined) line(field, f, id, label, typeof now === 'string' ? now : now === undefined ? '' : JSON.stringify(now), (v) => put(key, v === '' ? undefined : v));
    else line(field, f, id, label, now === undefined ? '' : JSON.stringify(now), (v) => { try { put(key, v.trim() ? JSON.parse(v) : undefined); } catch { /* not whole yet: what was there stands */ } }, p.type === 'array' ? '["one", "two"]' : '{"key": "value"}');
  }
}

/** How it is seen to be done: the thing looked at, by name or from a list. */
export function doneFields(host: HTMLElement, f: IFieldHost, spec: IExpectationCheckSpec, offer: ICheckOffer, listed: readonly { readonly label: string; readonly spec: IExpectationCheckSpec }[] | undefined, set: (s: IExpectationCheckSpec) => void): void {
  const { named } = offer;
  if (named) { line(host, f, 'agents.recipe.doneName', named.field, named.nameOf(spec), (v) => set(named.make(v)), 'Any new one'); return; }
  if (!listed) return;
  const same = listed.findIndex((c) => JSON.stringify(c.spec) === JSON.stringify(spec) || Object.entries(c.spec).every(([k, v]) => k === 'name' || spec[k] === v));
  const items = listed.map((c, i) => ({ value: String(i), label: c.label }));
  if (same < 0) items.unshift({ value: '', label: listed.length ? 'Pick one' : 'There are none' });
  pick(host, f, 'agents.recipe.doneThing', offer.label, items, same < 0 ? '' : String(same), (v) => { if (v) { set(listed[Number(v)].spec); f.redraw(); } });
}
