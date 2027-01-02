// agentsRunLine.ts — one run on Companion: a line, and under it, when it is
// opened, what the run made and its steps.
//
// A step is a sentence of the AI with what it searched, read and changed under
// it. The step that had trouble is open from the start and says why. A call
// opens to the raw text: what was asked for and what came back. While a run
// can hear him, there is a field to speak to it. Everything changes in place,
// so what he is typing is never redrawn from under him.

import { createBlock, createButton, createIconButton, createInput, createSurface, declareOpener } from '../../ui/kit.js';
import { ContextMenu, type IContextMenuItem } from '../../ui/contextMenu.js';
import { createIconElement } from '../../ui/iconRegistry.js';
import { appTimeString } from '../../services/localTime.js';
import type { CompanionService } from '../../services/companion/companionService.js';
import { durationWords, firstLine, runWhenWords, stateWords, type IRunCard } from '../../services/companion/companionRuns.js';
import { buildStory, plainName, type IRunItem, type IRunMade, type IRunStage, type IRunStory } from '../../services/companion/companionSteps.js';

/** Controls here run the page's one command with their own id: what they do is kept by that id. */
export type Act = (id: string, run: () => void) => { command: string; args: readonly unknown[] };

export interface IMenuChoice { readonly id: string; readonly label: string; readonly icon?: string; readonly checked?: boolean; readonly group?: string; readonly submenu?: readonly IMenuChoice[]; readonly run?: () => void }

/** A menu under a button, or where he right-clicked. */
export function showChoices(at: HTMLElement | { x: number; y: number }, choices: readonly IMenuChoice[]): void {
  const r = at instanceof HTMLElement ? at.getBoundingClientRect() : undefined;
  const item = (c: IMenuChoice): IContextMenuItem => ({
    id: c.id, label: c.label, ...(c.group ? { group: c.group } : {}), ...(c.checked !== undefined ? { checked: c.checked } : {}),
    ...(c.icon ? { renderIcon: (el: HTMLElement) => { el.appendChild(createIconElement(c.icon!, 14)); } } : {}),
    ...(c.submenu ? { submenu: c.submenu.map(item) } : {}),
  });
  const menu = ContextMenu.show({
    items: choices.map(item),
    anchor: r ? { x: r.left, y: r.bottom + 2 } : at as { x: number; y: number },
  });
  menu.onDidSelect(({ item: picked }) => choices.flatMap((c) => [c, ...(c.submenu ?? [])]).find((c) => c.id === picked.id)?.run?.());
}

/** Something that is opened by a press, drawn as a line of text. */
export function pressable(el: HTMLElement, act: Act, id: string, label: string, run: () => void, expanded?: boolean): void {
  declareOpener(el, { id, label, ...act(id, run), ...(expanded !== undefined ? { expanded } : {}) });
}

/** Enter in a kit field runs `send`. Gives how to stop listening. */
export function onEnter(input: { element: HTMLElement }, send: () => void): () => void {
  const field = input.element.querySelector('input');
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  };
  field?.addEventListener('keydown', onKey);
  return () => field?.removeEventListener('keydown', onKey);
}

/** Put `wanted` in `parent` in order, moving only what is out of place (a moved node loses focus). */
export function place(parent: HTMLElement, wanted: readonly HTMLElement[]): void {
  const keep = new Set(wanted);
  for (const child of [...parent.children]) if (!keep.has(child as HTMLElement)) child.remove();
  wanted.forEach((el, i) => { if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] ?? null); });
}

export interface IRunLineHost {
  readonly companion: CompanionService;
  readonly act: Act;
  say(text: string): void;
  /** Open what a run made. */
  open(made: IRunMade): void;
  continueInChat(attemptId: string): void;
  stop(sessionId: string): void;
  /** The whole conversation of a run that is over, as a page. */
  transcript(sessionId: string, name: string): void;
}

export interface IRunLineState {
  /** The chat session it runs in, while it can be stopped there. */
  readonly live?: string;
  /** Its name here, when that is not the run's own. */
  readonly title?: string;
  /** Out of tries: it stands under Needs you, with these. */
  readonly needs?: { retry(): void; away(): void };
}

export interface IRunLine { readonly el: HTMLElement; update(card: IRunCard, state: IRunLineState): void; dispose(): void }

/** Which runs, steps and calls are open: kept while the app runs, so another tab and back shows the same. */
const openRuns = new Set<string>();
/** Have this run open when it is next drawn. */
export function openRun(key: string): void { openRuns.add(key); }
const stages = new Map<string, boolean>();
const openItems = new Set<number>();

/** A sentence without its marks: "**Done**" → "Done". */
function plain(text: string): string { return text.replace(/^#+\s*/, '').replace(/(\*{1,3}|`)(\S(?:[^*`]*\S)?)\1/g, '$2'); }

export function createRunLine(first: IRunCard, host: IRunLineHost): IRunLine {
  const { act, companion, say } = host;
  const n = first.n;
  const key = first.key;
  let card = first;
  let state: IRunLineState = {};
  let story: IRunStory = { stages: [], made: [] };
  let entriesSig = '';
  const sigs = new Map<HTMLElement, string>();

  const el = createBlock(null, 'div', { className: 'agents-line' });
  const surface = createSurface(el, { id: `agents.run.card.${n}`, owner: 'agents', label: plainName(first.name) });
  el.setAttribute('data-px-id', `agents.run.card.${n}`);
  const head = createBlock(el, 'div', { className: 'agents-line__head' });
  const toggle = createBlock(head, 'div', { className: 'agents-line__open' });
  const mark = createBlock(toggle, 'span', { className: 'agents-line__mark' });
  const words = createBlock(toggle, 'span', { className: 'agents-line__words' });
  const name = createBlock(words, 'span', { className: 'agents-line__name' });
  const note = createBlock(words, 'span', { className: 'agents-line__note' });
  const when = createBlock(toggle, 'span', { className: 'agents-line__when' });
  const trouble = createBlock(el, 'div', { className: 'agents-line__trouble' });
  const body = createBlock(el, 'div', { className: 'agents-line__body' });
  const made = createBlock(body, 'div', { className: 'agents-story__made' });
  const steps = createBlock(body, 'div', { className: 'agents-story' });
  const sayRow = createBlock(body, 'div', { className: 'agents-say' });
  const answers = createBlock(el, 'div', { className: 'agents-need__answers' });
  sayRow.hidden = true;
  let input: ReturnType<typeof createInput> | undefined;
  let offEnter: (() => void) | undefined;

  const title = (): string => plain(state.title ?? plainName(card.name));
  const isOpen = (): boolean => openRuns.has(key);
  const flip = (): void => { if (!openRuns.delete(key)) openRuns.add(key); draw(); };
  pressable(toggle, act, `agents.run.everyStep.${n}`, title(), flip, isOpen());

  const canUndo = (): boolean => card.latest && card.state !== 'running' && card.undoable.length > 0;
  /** The session it ran in, which its run id names. */
  const session = (): string | undefined => /^run:(ephemeral-[^:]+)/.exec(card.runId ?? '')?.[1];
  const choices = (): IMenuChoice[] => [
    ...(card.canContinue && card.attemptId && !state.needs ? [{ id: 'continue', label: 'Continue in Chat', icon: 'message-square', run: () => host.continueInChat(card.attemptId!) }] : []),
    ...(canUndo() ? [{ id: 'undo', label: 'Undo', icon: 'undo-2', run: () => undo({}) }] : []),
    ...(canUndo() && card.refusal ? [{ id: 'undoAnyway', label: 'Undo the Rest', icon: 'undo-2', run: () => undo({ force: true }) }] : []),
    ...(session() && card.state !== 'running' ? [{ id: 'transcript', label: 'Transcript', icon: 'scroll-text', run: () => host.transcript(session()!, title()) }] : []),
    ...(state.needs ? [{ id: 'away', label: 'Not Now', icon: 'clock', run: () => state.needs?.away() }] : []),
  ];
  const more = createIconButton(head, { id: `agents.run.more.${n}`, icon: 'ellipsis', title: `More for ${title()}`, size: 'sm', ...act(`agents.run.more.${n}`, () => showChoices(more, choices())) });
  more.classList.add('agents-line__more');
  head.addEventListener('contextmenu', (e) => {
    const list = choices();
    if (list.length === 0) return;
    e.preventDefault();
    showChoices({ x: e.clientX, y: e.clientY }, list);
  });

  const send = (): void => {
    const text = input?.value.trim() ?? '';
    if (!text || !card.attemptId) return;
    // A run that has ended has no next step to read this at: his words stay in the field.
    if (!(card.latest && (card.state === 'running' || card.canContinue))) { say(`${title()} has ended, so it cannot read this. Your words are still in the field.`); return; }
    input!.value = '';
    void companion.steer(card.attemptId, text);
    say(`Said to ${title()}: it reads it at its next step.`);
  };

  function undo(what: { entryId?: number; force?: boolean }): void {
    const force = what.force === true;
    const ask = what.entryId !== undefined
      ? companion.undo.entry(what.entryId, { force })
      : companion.undo.run(card.attemptId ? { attemptId: card.attemptId } : { runId: card.runId }, { force });
    void ask.then((result) => {
      const held = result.conflicts.length;
      say(held > 0 && result.undone === 0
        ? `Nothing was taken back: ${result.conflicts.slice(0, 3).map((c) => `${c.what}, ${c.why}`).join('; ')}.${force ? '' : ' Undo the Rest, in this run’s menu, takes back the rest and leaves those as they are.'}`
        : `${result.undone} ${result.undone === 1 ? 'change' : 'changes'} taken back${held ? `, ${held} left as they are now` : ''}.`);
    }).catch((err) => say(`It could not be taken back: ${err instanceof Error ? err.message : String(err)}`))
      // What was pressed may be gone: focus stays on the run, not nowhere.
      .finally(() => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) toggle.focus(); }, 150));
  }

  /** Draw `into` again only when what it shows differs; the control that had focus has it again. */
  const redraw = (into: HTMLElement, sig: string, fill: () => void): void => {
    if (sigs.get(into) === sig) return;
    sigs.set(into, sig);
    const active = document.activeElement;
    const had = into.contains(active) ? (active as HTMLElement).getAttribute('data-px-id') : null;
    into.replaceChildren();
    fill();
    if (had) (into.querySelector<HTMLElement>(`[data-px-id="${had}"]`) ?? toggle).focus();
  };

  const drawItem = (item: IRunItem, stage: IRunStage): HTMLElement => {
    const row = createBlock(null, 'div', { className: `agents-item agents-item--${item.kind}${item.why ? ' agents-item--trouble' : ''}`, attrs: { role: 'listitem' } });
    const line = createBlock(row, 'div', { className: 'agents-item__line' });
    const icon = createBlock(line, 'span', { className: `agents-item__icon${item.running ? ' agents-spin' : ''}` });
    icon.appendChild(createIconElement(item.icon, 14));
    createBlock(line, 'span', { className: 'agents-item__what', text: item.what, attrs: { title: item.what } });
    if (item.where) createBlock(line, 'span', { className: 'agents-item__where', text: item.where });
    if (item.why && item.why !== item.what) createBlock(row, 'div', { className: 'agents-item__why', text: item.why });
    if (!item.asked && !item.got) return row;
    const open = openItems.has(item.id);
    pressable(line, act, `agents.run.item.${item.id}`, `${item.what}${item.where ? `, ${item.where}` : ''}`, () => {
      if (!openItems.delete(item.id)) openItems.add(item.id);
      stages.set(`${key}:${stage.id}`, true); // he is reading it: it stays open when the run goes on to the next
      draw();
    }, open);
    if (!open) return row;
    const raw = createBlock(row, 'div', { className: 'agents-item__raw', attrs: { 'data-px-id': `agents.run.raw.${item.id}`, tabindex: '0', role: 'group', 'aria-label': `${item.what}, in full` } });
    if (item.kind === 'call') {
      if (item.asked) { createBlock(raw, 'div', { className: 'agents-item__label', text: 'Asked for' }); createBlock(raw, 'div', { text: item.asked }); }
      if (item.got) { createBlock(raw, 'div', { className: 'agents-item__label', text: 'Got back' }); createBlock(raw, 'div', { text: item.got }); }
    } else createBlock(raw, 'div', { text: item.got });
    if (item.undo !== undefined) {
      const entryId = item.undo;
      const b = createButton(row, { id: `agents.feed.undoEntry.${entryId}`, label: 'Undo', kind: 'secondary', size: 'sm', ...act(`agents.feed.undoEntry.${entryId}`, () => undo({ entryId })) });
      b.setAttribute('aria-label', `Undo: ${item.what}`);
      b.classList.add('agents-item__undo');
    }
    return row;
  };

  const stageOpen = (s: IRunStage, i: number, all: readonly IRunStage[]): boolean => stages.get(`${key}:${s.id}`)
    ?? (s.trouble || (i === all.length - 1 && (card.state === 'running' || (story.made.length === 0 && !s.items.length))));

  /** A piece of the steps kept by key, and made again only when what it shows changed: what he scrolled or is on stays while the run goes on. */
  const pieces = new Map<string, { el: HTMLElement; sig: string }>();
  const piece = (pieceKey: string, sig: string, make: () => HTMLElement): HTMLElement => {
    const had = pieces.get(pieceKey);
    if (had?.sig === sig) return had.el;
    const active = had?.el.contains(document.activeElement) ? document.activeElement!.getAttribute('data-px-id') : null;
    const el2 = make();
    pieces.set(pieceKey, { el: el2, sig });
    if (had?.el.isConnected) { had.el.replaceWith(el2); if (active) (el2.querySelector<HTMLElement>(`[data-px-id="${active}"]`) ?? toggle).focus(); }
    return el2;
  };
  steps.setAttribute('role', 'list');
  steps.setAttribute('data-px-id', 'agents.feed.list');

  const drawHead = (s: IRunStage, open: boolean): HTMLElement => {
    const line = plain(firstLine(s.text));
    const whole = s.text.length > line.length + 4;
    const top = createBlock(null, 'div', { className: 'agents-stage__head' });
    const chevron = createBlock(top, 'span', { className: 'agents-stage__chevron' });
    const label = line || s.count || s.items[0]?.what || 'Step';
    createBlock(top, 'span', { className: 'agents-stage__text', text: open && whole && !s.items.length ? plain(s.text.split('\n')[0]) : label });
    if (line && s.count) createBlock(top, 'span', { className: 'agents-stage__count', text: s.count });
    if (s.items.length > 0 || whole) {
      chevron.appendChild(createIconElement(open ? 'chevron-down' : 'chevron-right', 14));
      pressable(top, act, `agents.run.step.${s.id}`, `${label}${line && s.count ? `, ${s.count}` : ''}`, () => { stages.set(`${key}:${s.id}`, !open); draw(); }, open);
    }
    return top;
  };

  const drawStages = (): void => {
    steps.setAttribute('aria-label', `Steps of ${title()}`);
    const all = story.stages;
    const none = all.length > 0 ? [] : [piece('none', card.state, () => createBlock(null, 'div', { className: 'agents-story__none', text: card.state === 'running' ? 'Starting…' : 'It left nothing to read.', attrs: { role: 'listitem' } }))];
    const boxes = all.map((s, i) => {
      const open = stageOpen(s, i, all);
      const box = piece(`stage:${s.id}`, '', () => createBlock(null, 'div', { attrs: { role: 'listitem' } }));
      box.className = `agents-stage${open ? ' agents-stage--open' : ''}`;
      const rest = open && s.text.includes('\n') ? s.text.slice(s.text.indexOf('\n') + 1).trim() : '';
      const list = piece(`items:${s.id}`, '', () => createBlock(null, 'div', { className: 'agents-stage__items', attrs: { role: 'list' } }));
      place(list, open ? s.items.map((item) => piece(`item:${item.id}`, JSON.stringify([item, openItems.has(item.id)]), () => drawItem(item, s))) : []);
      place(box, [
        piece(`head:${s.id}`, JSON.stringify([s.text, s.count, open, s.items.length > 0]), () => drawHead(s, open)),
        ...(rest ? [piece(`rest:${s.id}`, rest, () => createBlock(null, 'div', { className: 'agents-stage__rest', text: rest.split('\n').map(plain).join('\n') }))] : []),
        ...(open && s.items.length > 0 ? [list] : []),
      ]);
      return box;
    });
    place(steps, [...none, ...boxes]);
  };

  const drawSay = (): void => {
    const speak = !!card.attemptId && card.latest && (card.state === 'running' || card.canContinue);
    // Never taken from under someone who is in the field or has words in it.
    const inUse = sayRow.contains(document.activeElement) || (input?.value.trim().length ?? 0) > 0;
    if (speak && !input) {
      input = createInput(sayRow, { id: `agents.run.say.${n}`, label: `Say something to ${title()}`, placeholder: 'Say something to it…' });
      offEnter = onEnter(input, send);
      createButton(sayRow, { id: `agents.run.send.${n}`, label: 'Send', kind: 'secondary', size: 'sm', title: 'It reads this at its next step', ...act(`agents.run.send.${n}`, send) });
    }
    if (speak || !inUse) sayRow.hidden = !speak;
  };

  function draw(): void {
    const open = isOpen();
    const going = card.state === 'running';
    const sig = `${card.state}|${card.undoable.join()}|${card.entries.map((e) => `${e.id}:${e.text.length}`).join()}`;
    if (sig !== entriesSig) { entriesSig = sig; story = buildStory(card); }
    const label = title();
    if (name.textContent !== label) name.textContent = label;
    const last = story.stages[story.stages.length - 1];
    const now = going ? last?.items.find((i) => i.running)?.what ?? plain(firstLine(last?.text ?? '')) : '';
    const side = state.needs ? 'did not finish' : card.state === 'taken-back' ? 'taken back' : now;
    if (note.textContent !== side) note.textContent = side;
    const time = state.needs ? '' : going ? durationWords(Date.now() - card.startedAt) : appTimeString(card.startedAt, { hour: 'numeric', minute: '2-digit' });
    const shown = going && state.live && open ? '' : time;
    if (when.textContent !== shown) when.textContent = shown;
    when.title = runWhenWords(card, Date.now());
    redraw(mark, card.state, () => mark.appendChild(createIconElement(going ? 'loader-circle' : card.state === 'not-done' ? 'circle-alert' : card.state === 'taken-back' ? 'undo-2' : 'check', 14)));
    mark.className = `agents-line__mark agents-line__mark--${card.state}${going ? ' agents-spin' : ''}`;
    el.classList.toggle('agents-line--open', open);
    head.classList.toggle('agents-line__head--stop', going && open && !!state.live);
    el.classList.toggle('agents-line--need', !!state.needs);

    // Why, in one line: of a job not done its reason, of one that was done what went wrong on the way.
    const why = card.state === 'not-done' ? card.outcome ?? story.ended ?? story.trouble ?? '' : going ? '' : story.trouble ?? '';
    const said = open ? '' : why;
    if (trouble.textContent !== said) trouble.textContent = said;
    trouble.hidden = !said;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', [label, stateWords(card.state), now, time, why].filter(Boolean).join(', '));

    const list = choices();
    more.hidden = list.length === 0;
    const stopSession = going && open ? state.live : undefined;
    let stop = head.querySelector<HTMLElement>('.agents-line__stop');
    if (stopSession && !stop) {
      stop = createButton(head, { id: `agents.run.stop.${n}`, label: 'Stop', kind: 'secondary', size: 'sm', title: `Stop ${label}`, ...act(`agents.run.stop.${n}`, () => { if (state.live) host.stop(state.live); }) });
      stop.classList.add('agents-line__stop');
    } else if (!stopSession && stop) stop.remove();

    redraw(answers, state.needs ? 'on' : '', () => {
      if (!state.needs) return;
      const row = createBlock(answers, 'div', { className: 'px-btn-row' });
      createButton(row, { id: `agents.run.retry.${n}`, label: 'Try Again', kind: 'secondary', size: 'sm', ...act(`agents.run.retry.${n}`, () => state.needs?.retry()) });
      createButton(row, { id: `agents.run.continue.${n}`, label: 'Chat', kind: 'secondary', size: 'sm', title: 'Carry on in chat with what it has done so far', ...act(`agents.run.continue.${n}`, () => { if (card.attemptId) host.continueInChat(card.attemptId); }) });
    });
    answers.hidden = !state.needs;

    body.hidden = !open;
    if (!open) return;
    redraw(made, JSON.stringify([story.made, card.refusal]), () => {
      for (const m of story.made) {
        const row = createBlock(made, 'div', { className: 'agents-made' });
        createBlock(row, 'span', { className: 'agents-made__text', text: m.text });
        if (m.uri || m.command) createButton(row, { id: `agents.run.made.${m.id}`, label: 'Open', kind: 'secondary', size: 'sm', ...act(`agents.run.made.${m.id}`, () => host.open(m)) }).setAttribute('aria-label', `Open: ${m.text}`);
      }
      if (card.refusal && canUndo()) createBlock(made, 'div', { className: 'agents-made__refusal', text: card.refusal });
    });
    drawStages();
    drawSay();
  }

  return {
    el,
    update(next, more2) { card = next; state = more2; draw(); },
    dispose() { offEnter?.(); input?.dispose(); surface.dispose?.(); el.remove(); },
  };
}
