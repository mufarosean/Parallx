// agentsRoutine.ts — the short form of a routine, inside the Agents view: to
// make one, and to change one it can hold.
//
// A routine is a workflow: a schedule step and an agent step (routineDoc).
// The form asks its name, what it does, on which days, at what time, and the
// page it writes to. A routine with other steps, or another kind of schedule,
// is changed in the step editor (formOf gives nothing for it).

import { $ } from '../../ui/dom.js';
import { createBlock, createButton, createSurface, createTimeField, declareControl, sceneSlug } from '../../ui/kit.js';
import { svc } from './agentsServices.js';
import { weeklyOf } from './agentsSchedule.js';
import type { WorkflowDoc } from '../../services/workflows/workflowTypes.js';

const DAYS: readonly { label: string; dow: number }[] = [
  { label: 'Mon', dow: 1 }, { label: 'Tue', dow: 2 }, { label: 'Wed', dow: 3 },
  { label: 'Thu', dow: 4 }, { label: 'Fri', dow: 5 }, { label: 'Sat', dow: 6 }, { label: 'Sun', dow: 0 },
];

/** 5-field cron for the chosen days and time. Test seam. */
export function routineCron(days: ReadonlySet<number>, hour: number, minute: number): string {
  const dow = days.size === 0 || days.size === 7 ? '*' : [...days].sort((a, b) => a - b).join(',');
  return `${minute} ${hour} * * ${dow}`;
}

/** The agent's instruction: what to do, and where to put the result. Test seam. */
export function routinePrompt(what: string, page: string): string {
  const task = what.trim();
  const where = page.trim();
  return where ? `${task}\n\nWrite the result into the canvas page "${where}" (create it if it does not exist).` : task;
}

const PAGE = /\n\nWrite the result into the canvas page "([^\n]*)" \(create it if it does not exist\)\.$/;

export interface IRoutineForm { readonly name: string; readonly task: string; readonly page: string; readonly days: ReadonlySet<number>; readonly hour: number; readonly minute: number }

/** A routine as the form's fields, or undefined when it has more than the form holds. Test seam. */
export function formOf(wf: Pick<WorkflowDoc, 'name' | 'nodes' | 'edges'>): IRoutineForm | undefined {
  const [when, turn] = [wf.nodes.find((n) => n.kind === 'trigger.schedule'), wf.nodes.find((n) => n.kind === 'action.agentTurn')];
  if (wf.nodes.length !== 2 || wf.edges.length !== 1 || when?.kind !== 'trigger.schedule' || turn?.kind !== 'action.agentTurn') return undefined;
  const weekly = weeklyOf(when.spec);
  if (!weekly) return undefined;
  const page = PAGE.exec(turn.prompt)?.[1] ?? '';
  return { name: wf.name, task: turn.prompt.replace(PAGE, ''), page, ...weekly };
}

/** The routine with what the form says, and everything else about it as it was. Test seam. */
export function withForm(wf: Pick<WorkflowDoc, 'nodes' | 'description'>, r: { name: string; task: string; page: string; cron: string }): Pick<WorkflowDoc, 'name' | 'description' | 'nodes'> {
  const now = formOf({ name: r.name, nodes: wf.nodes, edges: [{ from: '', to: '' }] });
  // What he left as it was stays as it was written: a schedule put in other words counts as a new one.
  const sameWhen = !!now && routineCron(now.days, now.hour, now.minute) === r.cron;
  const spec = { kind: 'cron' as const, expr: r.cron };
  return {
    name: r.name,
    description: now?.task === r.task ? wf.description : routineDoc(r).description,
    nodes: wf.nodes.map((n) => (n.kind === 'trigger.schedule' && !sameWhen ? { ...n, spec } : n.kind === 'action.agentTurn' ? { ...n, prompt: routinePrompt(r.task, r.page) } : n)),
  };
}

export function renderRoutineForm(host: HTMLElement, onClose: (saved: boolean) => void, editing?: WorkflowDoc, from?: WorkflowDoc): () => void {
  const start = editing ?? from;
  const had = start ? formOf(start) : undefined;
  const form = document.createElement('form');
  form.className = 'agents-routine';
  form.noValidate = true;
  createSurface(form, { id: 'agents.routineForm', owner: 'agents', label: editing ? 'Edit Routine' : 'New Routine' });
  createBlock(form, 'div', { className: 'agents-routine__title', text: editing ? 'Edit Routine' : 'New Routine', attrs: { role: 'heading', 'aria-level': '2' } });

  const field = (label: string, control: HTMLElement, id: string): HTMLElement => {
    const wrap = $('div.agents-routine__field');
    const l = document.createElement('label');
    l.className = 'agents-routine__label';
    l.htmlFor = id;
    l.textContent = label;
    control.id = id;
    wrap.append(l, control);
    return wrap;
  };

  const name = document.createElement('input');
  name.type = 'text';
  name.className = 'agents-routine__input';
  name.placeholder = 'Morning Brief';
  name.maxLength = 60;
  name.value = had?.name ?? '';
  declareControl(name, { id: 'agents.routineForm.name', label: 'Name', kind: 'input', state: () => ({ kind: 'value', value: name.value }) });

  const what = document.createElement('textarea');
  what.className = 'agents-routine__input agents-routine__what';
  what.rows = 3;
  what.placeholder = 'Sum up what changed since yesterday, with anything due today first.';
  what.value = had?.task ?? '';
  declareControl(what, { id: 'agents.routineForm.what', label: 'What it does', kind: 'input', state: () => ({ kind: 'value', value: what.value }) });

  const page = document.createElement('input');
  page.type = 'text';
  page.className = 'agents-routine__input';
  page.placeholder = 'None';
  page.title = 'A canvas page for the result. Left empty, the result is on Companion.';
  page.value = had?.page ?? '';
  declareControl(page, { id: 'agents.routineForm.page', label: 'Writes to page', kind: 'input', state: () => ({ kind: 'value', value: page.value }) });

  form.appendChild(field('Name', name, 'agents-routine-name'));
  form.appendChild(field('What it does', what, 'agents-routine-what'));

  const when = $('div.agents-routine__field');
  const whenLabel = $('div.agents-routine__label'); whenLabel.textContent = 'Days';
  const chips = $('div.agents-routine__days');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Days');
  const days = new Set<number>(had?.days ?? [1, 2, 3, 4, 5]);
  for (const d of DAYS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'agents-routine__day';
    b.textContent = d.label;
    b.setAttribute('aria-pressed', String(days.has(d.dow)));
    declareControl(b, { id: `agents.routineForm.day.${sceneSlug(d.label)}`, label: d.label, kind: 'toggle', state: () => ({ kind: 'pressed', value: days.has(d.dow) }) });
    b.addEventListener('click', () => {
      if (days.has(d.dow)) days.delete(d.dow); else days.add(d.dow);
      b.setAttribute('aria-pressed', String(days.has(d.dow)));
    });
    chips.appendChild(b);
  }
  when.append(whenLabel, chips);
  form.appendChild(when);

  const two = $('div.agents-routine__two');
  const timeBox = $('div.agents-routine__field');
  const timeLabel = $('div.agents-routine__label'); timeLabel.textContent = 'Time';
  timeBox.appendChild(timeLabel);
  // The app's own time field (typed, or picked from a list), not the browser's.
  const pad = (n: number): string => String(n).padStart(2, '0');
  const time = createTimeField(timeBox, { id: 'agents.routineForm.time', label: 'Time', value: had ? `${pad(had.hour)}:${pad(had.minute)}` : '07:45', onChange: () => undefined });
  two.append(timeBox, field('Writes to page', page, 'agents-routine-page'));
  form.appendChild(two);

  const error = $('div.agents-routine__error');
  error.setAttribute('role', 'alert');
  form.appendChild(error);

  const bar = $('div.px-btn-row.px-btn-row--end');
  createButton(bar, { id: 'agents.routineForm.cancel', label: 'Cancel', kind: 'secondary', size: 'sm', onClick: () => onClose(false) });
  createButton(bar, { id: 'agents.routineForm.tryNow', label: 'Run', kind: 'secondary', size: 'sm', title: 'Save it and run it once now', onClick: () => save(true) });
  createButton(bar, { id: 'agents.routineForm.save', label: 'Save', kind: 'primary', size: 'sm', onClick: () => save(false) });
  form.appendChild(bar);

  const parseTime = (): [number, number] | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(time.value);
    if (!m) return null;
    const h = Number(m[1]); const mi = Number(m[2]);
    return h < 24 && mi < 60 ? [h, mi] : null;
  };

  let savedId: string | null = editing?.id ?? null;
  function save(runNow: boolean): void {
    error.textContent = '';
    const t = parseTime();
    const task = what.value.trim();
    if (!task) { error.textContent = 'Say what it does.'; what.focus(); return; }
    if (!t || days.size === 0) { error.textContent = 'Pick at least one day and a time.'; return; }
    const wf = svc.workflows;
    if (!wf) { error.textContent = 'Routines are not available in this workspace.'; return; }
    const said = {
      name: name.value.trim() || task.split(/\n|[.!?]\s/)[0].slice(0, 48),
      task,
      page: page.value,
      cron: routineCron(days, t[0], t[1]),
    };
    try {
      const now = savedId ? wf.getWorkflow(savedId) : undefined;
      if (now) wf.updateWorkflow(now.id, withForm(now, said));
      else savedId = wf.addWorkflow(from ? { ...from, ...withForm(from, said), enabled: true } : routineDoc(said)).id;
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : 'Could not save the routine.';
      return;
    }
    // How it goes is on Companion, as of any run.
    if (runNow && savedId) void wf.runNow(savedId).catch((err) => console.warn('[Agents] the run failed:', err));
    onClose(true);
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); save(false); });
  host.appendChild(form);
  setTimeout(() => name.focus(), 0);
  return () => { time.dispose(); form.remove(); };
}

/**
 * The routine the form makes: one schedule step and one agent step, a
 * workflow like any other, so Steps… opens it in the step editor and
 * it runs on the same engine as every routine. Test seam.
 */
export function routineDoc(r: { name: string; task: string; page: string; cron: string }): Omit<WorkflowDoc, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: r.name,
    description: r.task.length > 90 ? `${r.task.slice(0, 89)}…` : r.task,
    class: 'quiet',
    enabled: true,
    source: 'user',
    nodes: [
      { id: 'when', label: 'When', kind: 'trigger.schedule', spec: { kind: 'cron', expr: r.cron }, x: 60, y: 120 },
      { id: 'do', label: 'Do It', kind: 'action.agentTurn', prompt: routinePrompt(r.task, r.page), x: 320, y: 120 },
    ],
    edges: [{ from: 'when', to: 'do' }],
  };
}
