// agentsRoutines.ts — Routines in Agents: everything that runs on its own.
//
// One list, a line each: its name, the days, the time, and its switch, in
// columns. The heartbeat is the first of them; then your routines (each a
// workflow) and the jobs an extension or Chat scheduled. Run and ⋯ show on
// the line in use; a right-click opens the same menu. A press opens the
// routine in its short form, or in the step editor when it has more than the
// form holds. How a run went is on Companion. Under the list, what the AI
// suggests: nothing of it runs until it is added.

import { createBlock, createButton, createIconButton, createSectionLabel, createSurface, createToggle, declareOpener } from '../../ui/kit.js';
import type { ICronJob } from '../../openclaw/openclawCronService.js';
import { FLAG_CRON_ENABLED } from '../../services/autonomyFeatureFlags.js';
import type { WorkflowDoc } from '../../services/workflows/workflowTypes.js';
import { WORKFLOW_TEMPLATES } from '../../services/workflows/workflowLibrary.js';
import { formOf } from './agentsRoutine.js';
import { showChoices, type IMenuChoice } from './agentsRunLine.js';
import { everyWords, routineWhen, specWords, type IScheduleWords } from './agentsSchedule.js';
import type { ISkillDraft } from './agentsSkillDrafts.js';
import { isPaused, svc, type ParallxApi } from './agentsServices.js';

const HEARTBEAT = 'heartbeat';

/** Who owns a job left on the internal scheduler: an extension (its id is
 *  namespaced, `flashcards.daily`) or Chat (the AI scheduled it). */
function jobOwner(job: ICronJob): string {
  const m = /^([\w-]+)\./.exec(job.name);
  return m && !/\s/.test(job.name) ? `From ${m[1].charAt(0).toUpperCase()}${m[1].slice(1)}` : 'Made by Chat';
}

function jobWhen(job: ICronJob): IScheduleWords {
  const { cron, every, at } = job.schedule;
  return specWords(cron ? { kind: 'cron', expr: cron } : every ? { kind: 'interval', every } : { kind: 'once', at: at ?? '' });
}

function errorText(err: unknown): string { return err instanceof Error ? err.message : String(err); }

interface ILine {
  readonly key: string;
  readonly name: string;
  readonly when: IScheduleWords;
  /** What its tooltip says besides: that it asks first, whose it is. */
  readonly more?: string;
  readonly on: boolean;
  readonly set: (on: boolean) => void;
  /** The argument of agents.openRoutine, when pressing it opens something. */
  readonly opens?: string;
  readonly run?: () => void;
  /** Read when it is opened, so what it says is as things are then. */
  readonly menu: () => readonly IMenuChoice[];
}

function line(host: HTMLElement, l: ILine): void {
  const row = createBlock(host, 'div', { className: `agents-rl${l.on ? '' : ' agents-rl--off'}`, attrs: { role: 'listitem', title: [l.name, [l.when.days, l.when.time].filter(Boolean).join(', '), l.when.raw, l.more].filter(Boolean).join('\n') } });
  createSurface(row, { id: 'agents.routine', owner: 'agents', label: l.name, instance: l.key });
  const words = createBlock(row, 'div', { className: 'agents-rl__words' });
  createBlock(words, 'span', { className: 'agents-rl__name', text: l.name });
  createBlock(words, 'span', { className: 'agents-rl__days', text: l.when.days });
  createBlock(words, 'span', { className: 'agents-rl__time', text: l.when.time });
  if (l.opens) declareOpener(words, { id: 'agents.routine.open', command: 'agents.openRoutine', args: [l.opens], label: [l.name, l.when.days, l.when.time, l.when.raw, l.more].filter(Boolean).join(', ') });
  const acts = createBlock(row, 'div', { className: 'agents-rl__acts' });
  if (l.run) createButton(acts, { id: 'agents.routine.runNow', label: 'Run', kind: 'secondary', size: 'sm', onClick: l.run }).setAttribute('aria-label', `Run ${l.name}`);
  const more = createIconButton(acts, { id: 'agents.routine.more', icon: 'ellipsis', title: `More for ${l.name}`, size: 'sm', onClick: () => showChoices(more, l.menu()) });
  row.addEventListener('contextmenu', (e) => { e.preventDefault(); showChoices({ x: e.clientX, y: e.clientY }, l.menu()); });
  createToggle(row, { id: 'agents.routine.enabled', label: `${l.name}, on`, checked: l.on, onChange: l.set }).element.classList.add('agents-rl__switch');
}

function head(host: HTMLElement, label: string): HTMLElement {
  const sec = createBlock(host, 'section', { className: 'agents-section' });
  const top = createBlock(sec, 'div', { className: 'agents-rl__head' });
  const h = createSectionLabel(top, label);
  h.setAttribute('role', 'heading');
  h.setAttribute('aria-level', '3');
  return sec;
}

/** What New offers: a blank one, by the form or by its steps, and the ready-made ones. */
function newChoices(api: ParallxApi): IMenuChoice[] {
  const run = (id: string, ...args: unknown[]): void => { void api.commands.executeCommand(id, ...args).catch(() => undefined); };
  return [
    { id: 'blank', label: 'Blank Routine…', group: '1_blank', run: () => run('agents.newRoutine') },
    { id: 'steps', label: 'Blank Steps…', group: '1_blank', run: () => run('workflows.new') },
    ...WORKFLOW_TEMPLATES.map((t): IMenuChoice => ({
      id: `template-${t.key}`, label: t.name, group: '2_ready',
      run: () => {
        // One the form holds is filled in there and added by Save; the others are added, off, and opened by their steps.
        if (formOf({ ...t, edges: [...t.edges], nodes: [...t.nodes] })) { run('agents.newRoutine', t.key); return; }
        try { run('agents.openRoutine', svc.workflows!.installTemplate(t.key).id); } catch (err) { void api.window.showErrorMessage(`Could not add "${t.name}": ${errorText(err)}`); }
      },
    })),
  ];
}

export function renderRoutines(host: HTMLElement, api: ParallxApi, repaint: () => void, drafts: readonly ISkillDraft[] = []): void {
  const run = (id: string, ...args: unknown[]): void => { void api.commands.executeCommand(id, ...args).catch(() => undefined); };
  const lastRun = (key: string, name: string): IMenuChoice => ({ id: 'last', label: 'Last Run', icon: 'history', group: '1_open', run: () => run('agents.showLastRun', key, name) });
  const remove = (name: string, detail: string, go: () => void): IMenuChoice => ({
    id: 'delete', label: 'Delete…', icon: 'trash-2', group: '2_delete',
    run: () => { void api.window.showWarningMessage(`Delete "${name}"?${detail}`, { title: 'Delete' }, { title: 'Cancel' }).then((res) => { if (res?.title === 'Delete') go(); }); },
  });

  const sec = head(host, 'Routines');
  const add = createButton(sec.firstElementChild as HTMLElement, { id: 'agents.routines.new', label: 'New', kind: 'secondary', size: 'sm', onClick: () => showChoices(add, newChoices(api)) });
  add.setAttribute('aria-haspopup', 'menu');
  const list = createBlock(sec, 'div', { className: 'agents-rl__list', attrs: { role: 'list', 'aria-label': 'Routines' } });

  const hb = svc.config?.getEffectiveConfig().heartbeat;
  if (hb) {
    line(list, {
      key: HEARTBEAT, name: 'Heartbeat', when: { days: everyWords(hb.intervalMs), time: '' }, on: hb.enabled,
      more: 'Looks over your workspace when your work changes, and does what helps',
      set: (on) => { void svc.config?.updateConfig({ heartbeat: { enabled: on } }); },
      ...(hb.enabled && !isPaused() ? { run: () => run('parallx.wakeAgent') } : {}),
      menu: () => [lastRun(HEARTBEAT, 'Heartbeat'), { id: 'settings', label: 'Settings…', icon: 'settings', group: '1_open', run: () => run('agents.openSettings', 'schema:Agents / Heartbeat') }],
    });
  }

  const service = svc.workflows;
  const flows = service?.workflows ?? [];
  for (const wf of flows.filter((w) => w.source !== 'suggested')) {
    const tell = (): string => (service!.getWorkflow(wf.id) ?? wf).tell ?? 'finished';
    const told = (id: NonNullable<WorkflowDoc['tell']>, label: string): IMenuChoice => ({ id: `tell-${id}`, label, checked: tell() === id, run: () => { service!.updateWorkflow(wf.id, { tell: id }); repaint(); } });
    line(list, {
      key: `wf:${wf.id}`, name: wf.name, when: routineWhen(wf), on: wf.enabled, opens: wf.id,
      ...(wf.class === 'destructive' ? { more: 'Asks first' } : {}),
      set: (on) => { try { service!.setEnabled(wf.id, on); } catch (err) { void api.window.showErrorMessage(`Could not turn "${wf.name}" ${on ? 'on' : 'off'}: ${errorText(err)}`); repaint(); } },
      run: () => { void service!.runNow(wf.id).catch((err) => console.warn('[Agents] workflow run failed:', err)).finally(repaint); },
      menu: () => [
        ...(formOf(wf) ? [{ id: 'edit', label: 'Edit…', icon: 'pencil', group: '1_open', run: () => run('agents.openRoutine', wf.id) }] : []),
        { id: 'steps', label: 'Steps…', icon: 'workflow', group: '1_open', run: () => run('workflows.openEditor', wf.id) },
        { id: 'tell', label: 'Tell Me', icon: 'bell', group: '1_open', submenu: [told('finished', 'When It Finishes'), told('failed', 'Only If It Fails'), told('never', 'Never')] },
        lastRun(wf.id, wf.name),
        remove(wf.name, ' Its run history goes with it.', () => service!.removeWorkflow(wf.id)),
      ],
    });
  }

  const cron = svc.cron;
  const cronOn = svc.flags?.isEnabled(FLAG_CRON_ENABLED) ?? false;
  const migrated = new Set(flows.map((w) => w.migratedFromCronId).filter(Boolean));
  for (const job of (cron?.jobs ?? []).filter((j) => !migrated.has(j.id))) {
    line(list, {
      key: `job:${job.id}`, name: job.name, on: job.enabled,
      // Turned on here, and still not run: what stops it is said where its days would be.
      when: job.enabled && !cronOn ? { days: 'Jobs are off', time: '' } : jobWhen(job),
      more: [jobOwner(job), job.enabled && !cronOn ? 'Waits until Scheduled Jobs is on in Settings' : '', job.description || job.payload.agentTurn || ''].filter(Boolean).join('\n'),
      set: (on) => { try { cron!.updateJob(job.id, { enabled: on }); } catch { repaint(); } },
      run: () => { void cron!.runJob(job.id).catch((err) => console.warn('[Agents] routine run failed:', err)).finally(repaint); },
      menu: () => [lastRun('', job.name), remove(job.name, '', () => { cron!.removeJob(job.id); })],
    });
  }

  const suggested = flows.filter((w) => w.source === 'suggested');
  if (suggested.length + drafts.length === 0) return;
  const sug = head(host, 'Suggested');
  for (const wf of suggested) {
    const when = routineWhen(wf);
    const why = (wf.description ?? '').trim();
    const row = suggestion(sug, wf.name, [when.days, when.time].filter(Boolean).join(', '), why);
    createSurface(row.parentElement!, { id: 'agents.suggestion', owner: 'agents', label: wf.name, instance: wf.id });
    const pair = createBlock(row, 'div', { className: 'px-btn-row' });
    const dismiss = (): void => { try { service!.removeWorkflow(wf.id); } catch (err) { void api.window.showErrorMessage(`Could not dismiss "${wf.name}": ${errorText(err)}`); } };
    const keep = (): void => { try { service!.updateWorkflow(wf.id, { source: 'user', enabled: true }); } catch (err) { void api.window.showErrorMessage(`Could not add "${wf.name}": ${errorText(err)}`); } };
    createButton(pair, { id: 'agents.suggestion.add', label: 'Add', kind: 'secondary', size: 'sm', title: 'Keep it and turn it on', onClick: keep }).setAttribute('aria-label', `Add ${wf.name}`);
    createButton(pair, { id: 'agents.suggestion.dismiss', label: 'Dismiss', kind: 'secondary', size: 'sm', title: 'It is not suggested again', onClick: dismiss }).setAttribute('aria-label', `Dismiss ${wf.name}`);
    const more = createIconButton(row, { id: 'agents.suggestion.more', icon: 'ellipsis', title: `More for ${wf.name}`, size: 'sm', onClick: () => showChoices(more, [{ id: 'review', label: 'Review Steps…', icon: 'workflow', run: () => run('workflows.openEditor', wf.id) }]) });
  }
  for (const d of drafts) {
    const name = d.name.split(/[-_\s]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '); // "weekly-review" is its file's name
    const row = suggestion(sug, name, 'Skill', d.description);
    createSurface(row.parentElement!, { id: 'agents.skillDraft', owner: 'agents', label: name, instance: d.name });
    const pair = createBlock(row, 'div', { className: 'px-btn-row' });
    createButton(pair, { id: 'agents.skill.add', command: 'agents.skill.add', args: [d.name], label: 'Add', kind: 'secondary', size: 'sm', title: 'Make it a skill the AI can use' }).setAttribute('aria-label', `Add ${name}`);
    createButton(pair, { id: 'agents.skill.dismiss', command: 'agents.skill.dismiss', args: [d.name], label: 'Dismiss', kind: 'secondary', size: 'sm', title: 'The draft goes to the trash' }).setAttribute('aria-label', `Dismiss ${name}`);
    const more = createIconButton(row, { id: 'agents.skill.more', icon: 'ellipsis', title: `More for ${name}`, size: 'sm', onClick: () => showChoices(more, [{ id: 'review', label: 'Review Draft…', icon: 'pencil', run: () => run('agents.skill.review', d.name) }]) });
  }
}

/** One thing it suggests: its name, when or what it is, and why. Gives the row its answers go in. */
function suggestion(host: HTMLElement, name: string, what: string, why: string): HTMLElement {
  const el = createBlock(host, 'div', { className: 'agents-need', attrs: why ? { title: why } : {} });
  const text = createBlock(el, 'div', { className: 'agents-need__text' });
  createBlock(text, 'strong', { text: name });
  createBlock(text, 'span', { className: 'agents-rl__when', text: ` ${what}` });
  const first = why.split(/(?<=[.!?])\s/)[0];
  if (first) createBlock(el, 'div', { className: 'agents-rl__why', text: first });
  return createBlock(el, 'div', { className: 'agents-need__answers' });
}
