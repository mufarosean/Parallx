// agentsRecipe.ts — a routine on its page, in Agents: when it runs, what it
// does a step at a time, and how the app sees that it is done.
//
// A line opens in place; each step gets what the steps before it found. Try
// runs the steps as they stand, saved or not, and shows under each what came
// out; Undo takes back what the try did. In words: he says what should
// happen, his own model writes the steps, and he checks them here.

import type { IDisposable } from '../../platform/lifecycle.js';
import { createBlock, createButton, createIconButton, createInput, createReading, createSectionLabel, createSurface, declareOpener } from '../../ui/kit.js';
import { createTextArea } from '../../ui/textArea.js';
import { createIconElement } from '../../ui/iconRegistry.js';
import { ICanvasPageQueryService, type ICanvasPageQueryService as PageQuery } from '../../services/serviceTypes.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';
import type { IExpectationCheckSpec } from '../../services/companion/companionTypes.js';
import { ILanguageModelToolsService, type ILanguageModelToolsService as ITools } from '../../services/chatTypes.js';
import { IActivityJournalService } from '../../services/activityJournalService.js';
import { docPartsOf, freeId, recipeOf, type IRecipe, type RecipeStep } from '../../services/workflows/workflowRecipe.js';
import { writeRoutine } from '../../services/workflows/routineWriter.js';
import type { WorkflowDoc, WorkflowTriggerNode } from '../../services/workflows/workflowTypes.js';
import { doneFields, startFields, stepFields, type IFieldHost, type IRecipeChoices } from './agentsRecipeFields.js';
import { eventChoices, gaveWords, startWords, stepWords } from './agentsRecipeWords.js';
import { showChoices, type Act, type IMenuChoice } from './agentsRunLine.js';
import { svc, type ParallxApi } from './agentsServices.js';

type Result = { readonly state: 'running' | 'ok' | 'bad' | 'not'; readonly text: string };
/** What a step made, and how it is opened. */
type Made = { readonly text: string; readonly uri?: string; readonly command?: string; readonly commandArgs?: readonly unknown[] };
interface ITry { readonly results: Map<string, Result>; readonly made: Map<string, Made[]>; running: boolean; attemptId?: string; stop: AbortController }

export interface IRecipePage extends IDisposable {
  /** Run by the command every control of the page carries. */
  act(id: string): void;
  /** Something here is not saved. */
  changed(): boolean;
}

/** What the page opens on: a routine to change, one to start from, or nothing yet. */
export interface IRecipeOpen { readonly editing?: WorkflowDoc; readonly from?: WorkflowDoc; readonly describe?: boolean }

const BLANK: IRecipe = {
  name: '',
  starts: [{ id: 't1', label: 'Time', kind: 'trigger.schedule', spec: { kind: 'cron', expr: '45 7 * * 1,2,3,4,5' } }],
  steps: [{ id: 's1', label: 'Ask AI', kind: 'action.agentTurn', prompt: '' }],
};
const DONE = 'done';
const MAX_SHOWN = 400;

const short = (t: string): string => { const one = t.replace(/[*`#]+/g, '').replace(/\s+/g, ' ').trim(); return one.length > MAX_SHOWN ? `${one.slice(0, MAX_SHOWN - 1)}…` : one; };
const why = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** What is missing before it can run, in words, or nothing. Test seam. */
export function missing(r: IRecipe, donePicked = true): { readonly line: string; readonly says: string } | undefined {
  if (r.starts.length === 0) return { line: 'when', says: 'Say when it runs.' };
  const event = r.starts.find((t) => t.kind === 'trigger.event' && !t.verb && !t.source && !t.actor);
  if (event) return { line: event.id, says: 'Pick what starts it.' };
  for (const s of r.steps) {
    const empty = s.kind === 'action.agentTurn' ? !s.prompt.trim() && 'Say what it should do.'
      : s.kind === 'control.onlyIf' ? !s.condition.trim() && 'Say what has to be so.'
      : s.kind === 'action.tool' ? !s.toolName && 'Pick a tool.'
      : s.kind === 'action.notify' ? !s.message.trim() && 'Say what to tell you.'
      : s.kind === 'context.exemplar' ? !s.ref.id && 'Pick the page to follow.' : false;
    if (empty) return { line: s.id, says: empty };
  }
  if (!r.steps.some((s) => s.kind.startsWith('action.'))) return { line: 'do', says: 'Add a step that does something.' };
  return donePicked ? undefined : { line: DONE, says: 'Pick what shows that it is done.' };
}

export function mountRecipe(host: HTMLElement, api: ParallxApi, open: IRecipeOpen, hooks: { close(saved: boolean): void; /** Away from the page, asked about first when something is not saved. */ leave(): Promise<boolean>; openMade(made: Made): void }): IRecipePage {
  const close = hooks.close;
  const given = open.editing ?? open.from;
  let recipe: IRecipe = given ? recipeOf(given) : BLANK;
  /** What the routine has besides its list. */
  let about: Pick<WorkflowDoc, 'class' | 'model' | 'tell'> = { class: given?.class ?? 'quiet', model: given?.model, tell: given?.tell };
  const first = JSON.stringify([recipe, about]);
  let opened: string | undefined;
  let describing: { words: string; stop?: AbortController } | undefined = open.describe ? { words: '' } : undefined;
  let tried: ITry | undefined;
  /** The tries that changed something not taken back yet, the latest last. */
  let toUndo: string[] = [];
  let said = '';
  let disposed = false;
  let choices: IRecipeChoices = { events: [], pages: [], tools: [] };
  let models: readonly { id: string; displayName: string }[] = [];
  let listed = new Map<string, readonly { readonly label: string; readonly spec: IExpectationCheckSpec }[]>();

  const companion = api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined;
  const checks = (): ReturnType<CompanionService['listChecks']> => companion?.listChecks() ?? [];
  const offerOf = (kind: string | undefined) => checks().find((c) => c.kind === kind)?.offer;

  const root = createBlock(host, 'div', { className: 'agents-recipe' });
  createSurface(root, { id: 'agents.recipe', owner: 'agents', label: open.editing ? 'Edit Routine' : 'New Routine' });
  const acts = new Map<string, () => void>();
  const act: Act = (id, run) => { acts.set(id, run); return { command: 'agents.recipe.act', args: [id] }; };
  let held: { dispose(): void }[] = [];
  const letGo = (): void => { for (const d of held) { try { d.dispose(); } catch { /* gone with its element */ } } held = []; };

  /** The words of the line that is open, which follow what he types. */
  let openWords: (() => void) | undefined;
  const change = (next: Partial<IRecipe>): void => { recipe = { ...recipe, ...next }; openWords?.(); };
  const putStart = (t: WorkflowTriggerNode): void => change({ starts: recipe.starts.map((x) => (x.id === t.id ? t : x)) });
  const putStep = (s: RecipeStep): void => change({ steps: recipe.steps.map((x) => (x.id === s.id ? s : x)) });
  const all = (): { id: string }[] => [...recipe.starts, ...recipe.steps];

  const unfold = (id: string): void => { if (tried?.running) return; opened = opened === id ? undefined : id; said = ''; draw(); if (opened) firstField(); };
  const firstField = (): void => root.querySelector<HTMLElement>('.agents-recipe__open textarea, .agents-recipe__open input, .agents-recipe__open button')?.focus({ preventScroll: true });
  const fields: IFieldHost = { act, get choices() { return choices; }, redraw: () => draw(), own: (d) => { held.push(d); } };

  // ── A line ──
  interface ILine { readonly id: string; readonly kind: string; readonly text: string; readonly result?: Result; readonly now?: () => string | undefined; readonly more?: () => IMenuChoice[]; readonly fields?: (host: HTMLElement) => void }
  const ICON: Record<Result['state'], string | undefined> = { running: 'loader-circle', ok: 'check', bad: 'circle-alert', not: undefined };
  const drawLine = (into: HTMLElement, l: ILine): void => {
    const on = opened === l.id && !!l.fields;
    const el = createBlock(into, 'div', { className: `agents-recipe__line${on ? ' agents-recipe__line--open' : ''}`, attrs: { role: 'listitem' } });
    const row = createBlock(el, 'div', { className: 'agents-recipe__words' });
    const kind = createBlock(row, 'span', { className: 'agents-recipe__kind', text: l.kind });
    const icon = l.result && ICON[l.result.state];
    if (icon) { const mark = createIconElement(icon, 13); mark.classList.add('agents-recipe__mark', `agents-recipe__mark--${l.result!.state}`); if (l.result!.state === 'running') mark.classList.add('agents-spin'); kind.appendChild(mark); }
    const words = createBlock(row, 'span', { className: 'agents-recipe__text' });
    const what = createBlock(words, 'span', { className: 'agents-recipe__what', text: l.text });
    // What is being written in its own field is not said twice.
    if (on) { const now = l.now; openWords = () => { const t = now?.(); what.textContent = t ?? ''; what.hidden = t === undefined; }; openWords(); }
    if (l.result?.text) createBlock(words, 'span', { className: 'agents-recipe__result', text: l.result.text });
    for (const m of tried?.made.get(l.id) ?? []) createReading(words, { id: `agents.recipe.made.${l.id}`, label: m.text, text: m.text, className: 'agents-recipe__made', ...act(`made.${l.id}.${m.text}`, () => hooks.openMade(m)) });
    const state = l.result ? { running: ', working', ok: ', done', bad: ', went wrong', not: ', not run' }[l.result.state] : '';
    if (l.fields && !tried?.running) declareOpener(row, { id: `agents.recipe.line.${l.id}`, label: `${l.kind}: ${l.text}${state}`, ...act(`line.${l.id}`, () => unfold(l.id)), expanded: on });
    if (!on) return;
    if (l.more) { const more = createIconButton(el, { id: `agents.recipe.more.${l.id}`, icon: 'ellipsis', title: `More for ${l.kind}`, size: 'sm', ...act(`more.${l.id}`, () => showChoices(more, l.more!())) }); }
    l.fields!(createBlock(el, 'div', { className: 'agents-recipe__open' }));
  };
  const section = (label: string): HTMLElement => {
    const el = createBlock(root, 'section', { className: 'agents-section' });
    const h = createSectionLabel(el, label);
    h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '3');
    return createBlock(el, 'div', { className: 'agents-recipe__list', attrs: { role: 'list', 'aria-label': label } });
  };
  const adder = (into: HTMLElement, id: string, label: string, menu: () => IMenuChoice[]): void => {
    if (tried?.running) return;
    const b = createButton(into.parentElement!, { id: `agents.recipe.${id}`, label, icon: 'plus', kind: 'ghost', size: 'sm', ...act(id, () => showChoices(b, menu())) });
    b.classList.add('agents-recipe__add');
    b.setAttribute('aria-haspopup', 'menu');
  };

  // ── What can be added ──
  const addStart = (t: Omit<Extract<WorkflowTriggerNode, { kind: 'trigger.schedule' }>, 'id'> | Omit<Extract<WorkflowTriggerNode, { kind: 'trigger.manual' }>, 'id'> | Omit<Extract<WorkflowTriggerNode, { kind: 'trigger.event' }>, 'id'>): void => {
    const id = freeId(all(), 't');
    change({ starts: [...recipe.starts, { ...t, id } as WorkflowTriggerNode] });
    opened = id; draw(); firstField();
  };
  const startMenu = (): IMenuChoice[] => [
    { id: 'time', label: 'Days and Time', icon: 'calendar-clock', run: () => addStart({ label: 'Time', kind: 'trigger.schedule', spec: { kind: 'cron', expr: '45 7 * * 1,2,3,4,5' } }) },
    { id: 'every', label: 'Every So Often', icon: 'timer', run: () => addStart({ label: 'Time', kind: 'trigger.schedule', spec: { kind: 'interval', every: '2h' } }) },
    { id: 'event', label: 'When Something Happens', icon: 'radio', run: () => addStart({ label: 'Event', kind: 'trigger.event' }) },
    ...(recipe.starts.some((t) => t.kind === 'trigger.manual') ? [] : [{ id: 'hand', label: 'By Hand', icon: 'play', run: () => addStart({ label: 'By Hand', kind: 'trigger.manual' }) }]),
  ];
  const addStep = (make: (id: string) => RecipeStep): void => {
    const s = make(freeId(all()));
    change({ steps: [...recipe.steps, s] });
    opened = s.id; draw(); firstField();
  };
  const stepMenu = (): IMenuChoice[] => [
    { id: 'ask', label: 'Ask AI', icon: 'sparkles', run: () => addStep((id) => ({ id, label: 'Ask AI', kind: 'action.agentTurn', prompt: '' })) },
    { id: 'tool', label: 'Tool', icon: 'wrench', run: () => addStep((id) => ({ id, label: 'Tool', kind: 'action.tool', toolName: '', args: {} })) },
    { id: 'read', label: 'Read', icon: 'eye', submenu: [
      { id: 'facts', label: 'What Is Going On', run: () => addStep((id) => ({ id, label: 'Read', kind: 'context.facts', include: { schedule: true } })) },
      { id: 'layout', label: 'A Page, as the Layout', run: () => addStep((id) => ({ id, label: 'Read', kind: 'context.exemplar', ref: { kind: 'page', id: '' } })) },
    ] },
    { id: 'onlyIf', label: 'Only If', icon: 'filter', submenu: [
      { id: 'so', label: 'Something Is So', run: () => addStep((id) => ({ id, label: 'Only If', kind: 'control.onlyIf', condition: '' })) },
      { id: 'lately', label: 'It Has Not Run Lately', run: () => addStep((id) => ({ id, label: 'Only If', kind: 'control.cooldown', hours: 72 })) },
    ] },
    { id: 'tell', label: 'Tell Me', icon: 'bell', run: () => addStep((id) => ({ id, label: 'Tell Me', kind: 'action.notify', message: '' })) },
  ];
  const stepMore = (s: RecipeStep): IMenuChoice[] => {
    const at = recipe.steps.findIndex((x) => x.id === s.id);
    const move = (to: number): void => { const next = recipe.steps.filter((x) => x.id !== s.id); next.splice(to, 0, recipe.steps[at]); change({ steps: next }); draw(); };
    return [
      ...(at > 0 ? [{ id: 'up', label: 'Move Up', icon: 'arrow-up', group: '1_move', run: () => move(at - 1) }] : []),
      ...(at < recipe.steps.length - 1 ? [{ id: 'down', label: 'Move Down', icon: 'arrow-down', group: '1_move', run: () => move(at + 1) }] : []),
      { id: 'delete', label: 'Delete', icon: 'trash-2', group: '2_delete', run: () => { change({ steps: recipe.steps.filter((x) => x.id !== s.id) }); opened = undefined; draw(); } },
    ];
  };
  const setDone = (kind: string): void => {
    const c = checks().find((x) => x.kind === kind)!;
    change({ doneWhen: c.offer.named ? c.offer.named.make('') : listed.get(kind)?.[0]?.spec ?? { kind } });
    opened = DONE; draw(); firstField();
  };
  const doneMenu = (): IMenuChoice[] => checks().map((c) => ({ id: c.kind, label: c.offer.label, run: () => setDone(c.kind) }));

  // ── The page ──
  const nameField = (into: HTMLElement): void => {
    const field = createInput(into, { id: 'agents.recipe.name', label: 'Name', value: recipe.name, placeholder: 'New Routine' });
    field.element.classList.add('agents-recipe__name');
    field.element.addEventListener('input', () => change({ name: field.value.slice(0, 60) }));
    held.push(field);
  };
  const setAbout = (next: Partial<typeof about>): void => { about = { ...about, ...next }; };
  const pageMenu = (): IMenuChoice[] => {
    const tell = about.tell ?? 'finished';
    const told = (id: NonNullable<WorkflowDoc['tell']>, label: string): IMenuChoice => ({ id: `tell-${id}`, label, checked: tell === id, run: () => setAbout({ tell: id }) });
    const wf = open.editing;
    return [
      { id: 'words', label: 'Change in Words…', icon: 'pencil', group: '1_about', run: () => { describing = { words: '' }; draw(); } },
      { id: 'model', label: 'Model', icon: 'cpu', group: '1_about', submenu: [{ id: 'model-', label: 'Default', checked: !about.model, run: () => setAbout({ model: undefined }) },
        ...models.map((m) => ({ id: `model-${m.id}`, label: m.displayName, checked: about.model === m.id, run: () => setAbout({ model: m.id }) }))] },
      { id: 'tell', label: 'Tell Me', icon: 'bell', group: '1_about', submenu: [told('finished', 'When It Finishes'), told('failed', 'Only If It Fails'), told('never', 'Never')] },
      { id: 'ask', label: 'Ask First', icon: 'shield', group: '1_about', checked: about.class === 'destructive', run: () => setAbout({ class: about.class === 'destructive' ? 'quiet' : 'destructive' }) },
      ...(wf ? [
        { id: 'last', label: 'Last Run', icon: 'history', group: '1_about', run: () => { void hooks.leave().then((left) => { if (left) void api.commands.executeCommand('agents.showLastRun', wf.id, wf.name); }); } },
        { id: 'delete', label: 'Delete…', icon: 'trash-2', group: '2_delete', run: () => { void api.window.showWarningMessage(`Delete "${wf.name}"? Its run history goes with it.`, { title: 'Delete' }, { title: 'Cancel' }).then((r) => { if (r?.title === 'Delete') { svc.workflows?.removeWorkflow(wf.id); close(true); } }); } },
      ] : []),
    ];
  };

  function draw(): void {
    if (disposed) return;
    const on = root.contains(document.activeElement) ? document.activeElement!.closest('[data-px-id]')?.getAttribute('data-px-id') : undefined;
    letGo(); acts.clear(); openWords = undefined; root.replaceChildren();
    if (describing) drawWords(describing); else drawList();
    const status = createBlock(root, 'div', { className: 'agents-recipe__said', text: said, attrs: { role: 'status' } });
    status.hidden = !said;
    if (on) { const el = [...root.querySelectorAll<HTMLElement>('[data-px-id]')].find((e) => e.getAttribute('data-px-id') === on); (el?.matches('button, input, textarea, [tabindex]') ? el : el?.querySelector<HTMLElement>('button, input, textarea'))?.focus({ preventScroll: true }); }
  }

  function drawList(): void {
    const head = createBlock(root, 'div', { className: 'agents-recipe__head' });
    nameField(head);
    const more = createIconButton(head, { id: 'agents.recipe.menu', icon: 'ellipsis', title: 'More for this routine', size: 'sm', disabled: !!tried?.running, ...act('menu', () => showChoices(more, pageMenu())) });
    const at = (id: string): Result | undefined => (tried ? tried.results.get(id) ?? { state: 'not', text: '' } : undefined);

    const when = section('When');
    for (const t of recipe.starts) {
      const w = startWords(t);
      drawLine(when, {
        id: t.id, ...w, now: () => { const x = recipe.starts.find((y) => y.id === t.id); return x && startWords(x).text; }, fields: t.kind === 'trigger.manual' ? () => undefined : (el) => startFields(el, fields, t, putStart),
        ...(recipe.starts.length > 1 ? { more: () => [{ id: 'delete', label: 'Delete', icon: 'trash-2', run: () => { change({ starts: recipe.starts.filter((x) => x.id !== t.id) }); opened = undefined; draw(); } }] } : {}),
      });
    }
    if (recipe.starts.some((t) => t.id === opened) || recipe.starts.length === 0) adder(when, 'orWhen', recipe.starts.length ? 'Or When' : 'Add When', startMenu);

    const steps = section('Do');
    for (const s of recipe.steps) drawLine(steps, { id: s.id, ...stepWords(s), result: at(s.id), now: () => { const x = recipe.steps.find((y) => y.id === s.id); return !x || x.kind === 'action.agentTurn' || x.kind === 'action.notify' || x.kind === 'control.onlyIf' ? undefined : stepWords(x).text; }, more: () => stepMore(s), fields: (el) => stepFields(el, fields, s, putStep) });
    adder(steps, 'addStep', 'Add Step', stepMenu);

    const spec = recipe.doneWhen as IExpectationCheckSpec | undefined;
    if (spec || checks().length) {
      const done = section('Done when');
      const offer = offerOf(spec?.kind);
      if (spec) {
        drawLine(done, {
          id: DONE, kind: offer?.label ?? 'Check', text: offer ? offer.words(spec) : 'The part of the app that looks this up is turned off', result: at(DONE), now: () => (offer && recipe.doneWhen ? offer.words(recipe.doneWhen as IExpectationCheckSpec) : undefined),
          more: () => [...doneMenu().filter((c) => c.id !== spec.kind).map((c) => ({ ...c, group: '1_kind' })), { id: 'delete', label: 'Delete', icon: 'trash-2', group: '2_delete', run: () => { change({ doneWhen: undefined }); opened = undefined; draw(); } }],
          fields: (el) => { if (offer) doneFields(el, fields, spec, offer, listed.get(spec.kind), (next) => change({ doneWhen: next })); },
        });
      } else adder(done, 'addDone', 'Add Done When', doneMenu);
    }

    const foot = createBlock(root, 'div', { className: 'px-btn-row px-btn-row--end' });
    const button = (id: string, label: string, run: () => void, kind: 'primary' | 'secondary' = 'secondary', title?: string): void => { createButton(foot, { id: `agents.recipe.${id}`, label, kind, size: 'sm', ...(title ? { title } : {}), ...act(id, run) }); };
    if (tried?.running) { button('stop', 'Stop', stopTry); return; }
    if (toUndo.length) button('undo', 'Undo', () => { void undoTry(); }, 'secondary', 'Take back what the try did'); else button('cancel', 'Cancel', () => close(false));
    button('try', tried ? 'Try Again' : 'Try', () => { void tryIt(); }, 'secondary', 'Run it once as it is here, without saving');
    button('save', 'Save', save, 'primary');
  }

  function drawWords(d: NonNullable<typeof describing>): void {
    const fresh = !open.editing && !given && recipe === BLANK;
    createBlock(root, 'div', { className: 'agents-recipe__title', text: fresh ? 'New Routine' : recipe.name || 'New Routine', attrs: { role: 'heading', 'aria-level': '2' } });
    const field = createBlock(root, 'div', { className: 'agents-routine__field' });
    createBlock(field, 'div', { className: 'agents-routine__label', text: fresh ? 'What should happen?' : 'What should change?' });
    held.push(createTextArea(field, {
      id: 'agents.recipe.words', label: fresh ? 'What should happen?' : 'What should change?', rows: 4, value: d.words, disabled: !!d.stop, onInput: (v) => { d.words = v; },
      placeholder: fresh ? 'Every Friday afternoon, gather the papers I saved this week into one page, with a line on each.' : 'Do it on weekends too, and tell me when it is done.',
    }));
    const foot = createBlock(root, 'div', { className: 'px-btn-row px-btn-row--end' });
    if (d.stop) { createButton(foot, { id: 'agents.recipe.stopWriting', label: 'Stop', kind: 'secondary', size: 'sm', ...act('stopWriting', () => d.stop?.abort()) }); return; }
    createButton(foot, { id: 'agents.recipe.cancelWords', label: 'Cancel', kind: 'secondary', size: 'sm', ...act('cancelWords', () => { if (fresh) { close(false); return; } describing = undefined; said = ''; draw(); }) });
    createButton(foot, { id: 'agents.recipe.write', label: 'Write Steps', kind: 'primary', size: 'sm', ...act('write', () => { void write(d, fresh); }) });
  }

  async function write(d: NonNullable<typeof describing>, fresh: boolean): Promise<void> {
    const lms = svc.models;
    if (!d.words.trim()) { said = 'Say it in a sentence or two.'; draw(); return; }
    const model = about.model ?? lms?.getActiveModel();
    if (!lms || !model) { said = 'There is no model to write with. Pick one in chat.'; draw(); return; }
    d.stop = new AbortController(); said = 'Writing the steps…'; draw();
    try {
      const next = await writeRoutine({
        send: (messages, options, signal) => lms.sendChatRequestForModel(model, messages, options, signal),
        tools: () => choices.tools, checks,
      }, d.words.trim(), fresh ? undefined : recipe, d.stop.signal);
      if (disposed) return;
      recipe = next; describing = undefined; opened = undefined; tried = undefined; said = '';
    } catch (err) { if (disposed) return; said = d.stop?.signal.aborted ? '' : why(err); d.stop = undefined; }
    draw();
  }

  // ── Try ──
  const docNow = (): WorkflowDoc => ({ ...(open.editing ?? { id: 'wf-try', enabled: false, source: 'user' as const, createdAt: 0, updatedAt: 0 }), ...about, ...docPartsOf({ ...recipe, name: nameNow() }) });
  const nameNow = (): string => {
    if (recipe.name.trim()) return recipe.name.trim();
    const first = recipe.steps.find((s) => s.kind === 'action.agentTurn');
    return (first && first.kind === 'action.agentTurn' ? first.prompt.trim().split(/\n|[.!?]\s/)[0].slice(0, 48) : '') || 'New Routine';
  };
  /** Is it whole? Says what is missing, at its line, when not. */
  const whole = (): boolean => {
    // Nothing picked from a list: a check that looks at nothing would never be met.
    const offer = offerOf(recipe.doneWhen?.kind);
    const gap = missing(recipe, !offer?.choices || !!offer.named || Object.keys(recipe.doneWhen!).length > 1);
    if (!gap) return true;
    opened = gap.line === DONE || all().some((n) => n.id === gap.line) ? gap.line : undefined; said = gap.says; draw(); firstField();
    return false;
  };
  async function tryIt(): Promise<void> {
    const service = svc.workflows;
    if (!service || !whole()) return;
    const t: ITry = { results: new Map(), made: new Map(), running: true, stop: new AbortController() };
    tried = t; opened = undefined; said = ''; draw();
    const mine = (): boolean => tried === t && !disposed;
    const show = (id: string, r: Result): void => { t.results.set(id, r); if (mine()) draw(); };
    const spec = recipe.doneWhen as IExpectationCheckSpec | undefined;
    let run: Awaited<ReturnType<CompanionService['beginTry']>> | undefined;
    let now: string | undefined;
    let sub: IDisposable | undefined;
    try {
      run = await companion?.beginTry(nameNow());
      t.attemptId = run?.attemptId;
      // What the step under way is doing, as it goes into the Record.
      sub = run && companion?.onDidChangeRecord((e) => {
        if (!now || e.attemptId !== run!.attemptId || !mine()) return;
        const w = e.data?.['words'] as { what?: string; made?: string; uri?: string; command?: string; commandArgs?: readonly unknown[] } | undefined;
        if (w?.made && (w.uri || w.command)) { const had = (t.made.get(now) ?? []).filter((m) => m.text !== w.made); t.made.set(now, [...had, { text: w.made, uri: w.uri, command: w.command, commandArgs: w.commandArgs }]); }
        const text = w?.made ?? w?.what;
        if (text && t.results.get(now)?.state === 'running') show(now, { state: 'running', text: short(text) });
      });
      const ended = await service.tryOut(docNow(), {
        ...(run ? { companion: { attemptId: run.attemptId, preface: '' } } : {}),
        ...(spec && companion && run ? { done: () => companion.checkNow(spec, run!.since) } : {}),
        onStep: ({ nodeId, state, text }) => {
          now = state === 'running' ? nodeId : undefined;
          show(nodeId, { state: state === 'running' ? 'running' : state === 'ok' ? 'ok' : state === 'error' ? 'bad' : 'not', text: short(gaveWords(recipe.steps.find((x) => x.id === nodeId), text ?? '')).replace(/^not sent: .*$/, 'Not sent: it is not done.') });
        },
        signal: t.stop.signal,
      });
      const idle = ended.status === 'cooldown';
      const check = spec && companion && run && !idle && !t.stop.signal.aborted ? await companion.checkNow(spec, run.since) : undefined;
      if (check) t.results.set(DONE, { state: check.met ? 'ok' : 'bad', text: check.met ? '' : check.detail });
      if (ended.status === 'error' && mine()) said = ended.nodes.some((n) => n.status === 'error') ? '' : ended.error ?? '';
      await run?.end({ met: check ? check.met : ended.status !== 'error', text: check?.detail ?? (idle ? 'there was nothing to do.' : ended.error ?? 'the steps ran.') });
    } catch (err) { if (mine()) said = why(err); } finally {
      sub?.dispose();
      // Undo is there when there is something to take back.
      if (t.attemptId && ((await companion?.undo.list({ attemptId: t.attemptId }).catch(() => [])) ?? []).some((c) => !c.undone)) toUndo = [...toUndo, t.attemptId];
      t.running = false;
      for (const [id, r] of t.results) if (r.state === 'running') t.results.set(id, { state: 'bad', text: 'Stopped.' });
      if (mine()) draw();
    }
  }
  function stopTry(): void {
    tried?.stop.abort();
    for (const r of companion?.liveRuns() ?? []) if (r.attemptId && r.attemptId === tried?.attemptId && r.sessionId) svc.chat?.cancelRequest(r.sessionId);
  }
  async function undoTry(): Promise<void> {
    if (!companion) return;
    let undone = 0;
    try {
      // The latest first, as they were made; one that cannot be taken back stops it there.
      for (const attemptId of [...toUndo].reverse()) {
        const r = await companion.undo.run({ attemptId });
        if (r.conflicts.length) { said = `${undone ? 'Not all' : 'Nothing'} was taken back. ${r.conflicts[0].what}: ${r.conflicts[0].why}.`; break; }
        undone += r.undone;
        toUndo = toUndo.filter((x) => x !== attemptId);
      }
      if (!toUndo.length) { said = 'What the try did is taken back.'; tried = undefined; }
    } catch (err) { said = why(err); }
    if (!disposed) draw();
  }

  function save(): void {
    const service = svc.workflows;
    if (!service) { said = 'Routines are not available in this workspace.'; draw(); return; }
    if (!whole()) return;
    const parts = docPartsOf({ ...recipe, name: nameNow() });
    try {
      const now = open.editing && service.getWorkflow(open.editing.id);
      // One it suggested is his once he saves it.
      if (now) service.updateWorkflow(now.id, { ...about, ...parts, ...(now.source === 'suggested' ? { source: 'user' as const, enabled: true } : {}) });
      else service.addWorkflow({ ...(open.from ? { description: open.from.description, source: open.from.source } : { source: 'user' as const }), ...about, ...parts, enabled: true });
    } catch (err) { said = why(err); draw(); return; }
    close(true);
  }

  // What the fields choose from, read once the page is open.
  void (async () => {
    const quiet = async <T>(read: () => Promise<T> | T, none: T): Promise<T> => { try { return await read(); } catch { return none; } };
    const toolsSvc = api.services.has(ILanguageModelToolsService) ? api.services.get<ITools>(ILanguageModelToolsService) : undefined;
    const tools = await quiet(() => (toolsSvc?.getToolDefinitions() ?? []).filter((t) => !toolsSvc!.getTool(t.name)?.needsChatTurn), []);
    const events = await quiet(async () => eventChoices(api.services.has(IActivityJournalService) ? await api.services.get<import('../../services/activityJournalService.js').IActivityJournalService>(IActivityJournalService).query({ sinceTs: Date.now() - 30 * 86_400_000, limit: 500 }) : []), []);
    const templates = await quiet(() => api.commands.executeCommand<{ id: string; name: string }[]>('canvas.listTemplates'), []);
    const pages = await quiet<{ id: string; title: string }[]>(() => (api.services.has(ICanvasPageQueryService) ? api.services.get<PageQuery>(ICanvasPageQueryService).getRootPages() : Promise.resolve([])).then((all) => all.filter((p) => !p.isArchived).map((p) => ({ id: p.id, title: p.title }))), []);
    for (const c of checks()) if (c.offer.choices) listed.set(c.kind, await quiet(() => c.offer.choices!(), []));
    listed = new Map(listed);
    models = await quiet(async () => (await svc.models?.getModels?.() ?? []).map((m) => ({ id: m.id, displayName: m.displayName })), []);
    choices = { tools, events, pages: [...(Array.isArray(pages) ? pages : []).map((p) => ({ id: p.id, name: p.title, kind: 'page' as const })), ...(Array.isArray(templates) ? templates : []).map((t) => ({ id: t.id, name: `${t.name} (template)`, kind: 'template' as const }))] };
    // A line open meanwhile gets its choices; one he is typing in is left alone.
    if (!disposed && opened && !tried?.running && !(document.activeElement as HTMLElement | null)?.matches?.('textarea, input')) draw();
  })();

  draw();
  setTimeout(() => { if (!disposed) root.querySelector<HTMLElement>(describing ? 'textarea' : open.editing ? '.agents-recipe__words' : '.agents-recipe__name input')?.focus({ preventScroll: true }); }, 0);

  return {
    act: (id) => acts.get(id)?.(),
    changed: () => JSON.stringify([recipe, about]) !== first || !!describing?.words.trim(),
    dispose(): void {
      disposed = true;
      describing?.stop?.abort();
      if (tried?.running) stopTry();
      letGo();
      root.remove();
    },
  };
}
