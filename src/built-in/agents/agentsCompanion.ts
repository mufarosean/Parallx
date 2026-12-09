// agentsCompanion.ts — the Companion page: what it noticed, what it is doing
// now, what is coming up, and what it did earlier.
//
// One card for each run, its steps in plain words; Every Step opens the full
// record of that run. The owner speaks to a run and takes it back on its own
// card. What the companion told or asked him waits at the top until he
// reacts. The page stays mounted and changes in place, so what he is typing
// is never redrawn from under him.

import type { IDisposable } from '../../platform/lifecycle.js';
import { createBlock, createButton, createEmptyState, createInput, createList, createSectionLabel, createSurface } from '../../ui/kit.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';
import type { INotice } from '../../services/companion/companionNoticing.js';
import type { IExpectationView, IRecordEntry } from '../../services/companion/companionTypes.js';
import type { ParallxApi } from './agentsServices.js';
import { buildRuns, dueWords, firstLine, runWhenWords, stateWords, toolWords, type IRunCard } from '../../services/companion/companionRuns.js';

/** How much of the Record the page reads. */
const READ = 800;
const EARLIER_SHOWN = 20;
const COMING_SHOWN = 8;
const TEXT_MAX = 1_200;

/** The mounted page's controls, for its command. */
let _act: ((controlId: string) => void) | undefined;

/** Run by the command every control of the page carries. */
export function companionPageAct(controlId: unknown): void { if (typeof controlId === 'string') _act?.(controlId); }

export interface ICompanionPageHooks {
  /** Stop a run that is going, by the chat session it runs in. */
  stopSession(sessionId: string): void;
  /** When a routine next runs, for Coming up. */
  nextRunAt(routineId: string): number | undefined;
}

export interface ICompanionPage extends IDisposable {
  /** Where the view draws what needs his approval and the tasks that are running. */
  readonly needsHost: HTMLElement;
}

function companionOf(api: ParallxApi): CompanionService | undefined {
  return api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined;
}

function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function clip(text: string): string {
  return text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text;
}

/** Whose line an entry is, in words, for Every Step. */
function who(entry: IRecordEntry): string {
  switch (entry.kind) {
    case 'wake': return 'Woke';
    case 'brief': return 'Was told';
    case 'thought': return 'Thought';
    case 'intent': return 'Means to';
    case 'action': return 'Did';
    case 'result': return entry.data?.['isError'] === true ? 'Failed' : 'Got back';
    case 'check': return 'Checked';
    case 'said': return entry.actor === 'owner' ? 'You said' : 'Said';
    default: return entry.actor === 'owner' ? 'You' : 'Note';
  }
}

function wordsOf(entry: IRecordEntry): string {
  const tool = entry.kind === 'action' ? entry.data?.['tool'] : undefined;
  return clip(typeof tool === 'string' && tool ? tool : entry.text);
}

function section(parent: HTMLElement, label: string, name: string): { el: HTMLElement; body: HTMLElement } {
  const el = createBlock(parent, 'section', { className: `agents-section agents-companion__${name}` });
  // A heading, so a screen reader can move from section to section.
  const head = createSectionLabel(el, label);
  head.setAttribute('role', 'heading');
  head.setAttribute('aria-level', '3');
  const body = createBlock(el, 'div', { className: 'agents-companion__body' });
  el.hidden = true;
  return { el, body };
}

/** Enter in a kit field runs `send`. Gives how to stop listening. */
function onEnter(input: { element: HTMLElement }, send: () => void): () => void {
  const field = input.element.querySelector('input');
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  };
  field?.addEventListener('keydown', onKey);
  return () => field?.removeEventListener('keydown', onKey);
}

interface CardView { el: HTMLElement; update(card: IRunCard, live: string | undefined): void; dispose(): void }

export function mountCompanion(host: HTMLElement, api: ParallxApi, hooks: ICompanionPageHooks): ICompanionPage {
  const root = createBlock(host, 'div', { className: 'agents-companion' });
  createSurface(root, { id: 'agents.companion', owner: 'agents', label: 'Companion' });
  root.setAttribute('data-px-id', 'agents.companion');
  const noticed = section(root, 'Noticed', 'noticed');
  const needsHost = createBlock(root, 'div', { className: 'agents-companion__needs' });
  const now = section(root, 'Now', 'now');
  const coming = section(root, 'Coming up', 'coming');
  const earlier = section(root, 'Earlier', 'earlier');
  const status = createBlock(root, 'div', { className: 'agents-companion__status', attrs: { 'aria-live': 'polite' } });
  let empty: HTMLElement | undefined;

  const found = companionOf(api);
  if (!found) {
    createEmptyState(root, { icon: 'activity', headline: 'No Companion', hint: 'The record of what runs in the background is not available in this window.' });
    return { needsHost, dispose: () => root.remove() };
  }
  const companion: CompanionService = found;

  let disposed = false;
  /** The card whose full record is open: one at a time. */
  let openKey: string | undefined;
  const cards = new Map<string, CardView>();
  const notices = new Map<number, { el: HTMLElement; dispose(): void }>();

  const say = (text: string): void => { status.textContent = text; };

  // Every control here runs the page's one command with its own id: what it
  // does is kept here, by that id.
  const acts = new Map<string, () => void>();
  const act = (id: string, run: () => void): { command: string; args: readonly unknown[] } => {
    acts.set(id, run);
    return { command: 'agents.companion.act', args: [id] };
  };
  _act = (id) => acts.get(id)?.();
  const myAct = _act;

  // ── A run's card ───────────────────────────────────────────────────────────

  const makeCard = (first: IRunCard): CardView => {
    const n = first.n;
    const el = createBlock(null, 'div', { className: 'agents-runcard' });
    const surface = createSurface(el, { id: `agents.run.card.${n}`, owner: 'agents', label: first.name });
    el.setAttribute('data-px-id', `agents.run.card.${n}`);
    const head = createBlock(el, 'div', { className: 'agents-runcard__head' });
    const name = createBlock(head, 'span', { className: 'agents-runcard__name' });
    const pill = createBlock(head, 'span', { className: 'agents-runcard__state' });
    const when = createBlock(head, 'span', { className: 'agents-runcard__when' });
    const steps = createBlock(el, 'div', { className: 'agents-runcard__steps' });
    const refusal = createBlock(el, 'div', { className: 'agents-runcard__refusal' });
    const sayRow = createBlock(el, 'div', { className: 'agents-runcard__say' });
    const actions = createBlock(el, 'div', { className: 'agents-runcard__actions' });
    const every = createBlock(el, 'div', { className: 'agents-runcard__every' });
    refusal.hidden = true;
    sayRow.hidden = true;
    every.hidden = true;

    let card = first;
    let liveSession: string | undefined;
    let stepsSig = '';
    let actionsSig = '';
    let input: ReturnType<typeof createInput> | undefined;
    let offEnter: (() => void) | undefined;
    let list: { dispose(): void } | undefined;
    let listEl: HTMLElement | undefined;
    const rows = new Map<number, { row: HTMLElement; text: HTMLElement; undo?: HTMLElement }>();

    const target = (): { attemptId?: string; runId?: string } => (card.attemptId ? { attemptId: card.attemptId } : { runId: card.runId });

    const send = (): void => {
      const words = input?.value.trim() ?? '';
      if (!words || !card.attemptId) return;
      // A run that has ended has no next step to read this at: his words stay in the field.
      if (!(card.latest && (card.state === 'running' || card.canContinue))) { say(`${card.name} has ended, so it cannot read this. Your words are still in the field.`); return; }
      input!.value = '';
      void companion.steer(card.attemptId, words);
      say(`Said to ${card.name}: it reads it at its next step.`);
    };

    const undo = (what: { entryId?: number; force?: boolean }): void => {
      const force = what.force === true;
      const ask = what.entryId !== undefined
        ? companion.undo.entry(what.entryId, { force })
        : companion.undo.run(target(), { force });
      void ask.then((result) => {
        const held = result.conflicts.length;
        say(held > 0 && result.undone === 0
          ? `Nothing was taken back: ${result.conflicts.slice(0, 3).map((c) => `${c.what}, ${c.why}`).join('; ')}.${force ? '' : ' Undo Anyway, on this run, takes back the rest and leaves those as they are.'}`
          : `${result.undone} ${result.undone === 1 ? 'change' : 'changes'} taken back${held ? `, ${held} left as they are now` : ''}.`);
      }).catch((err) => say(`It could not be taken back: ${err instanceof Error ? err.message : String(err)}`))
        // The button that was pressed goes once its change is taken back: focus stays on the card, not nowhere.
        .finally(() => setTimeout(() => {
          if (document.activeElement === document.body || !document.activeElement) (actions.querySelector('button:last-of-type') as HTMLElement | null)?.focus();
        }, 150));
    };

    const drawSteps = (): void => {
      const sig = card.steps.map((s) => `${s.entryId}:${s.kind}:${s.text}`).join('\n') + `|${card.outcome ?? ''}`;
      if (sig === stepsSig) return;
      stepsSig = sig;
      steps.replaceChildren();
      for (const s of card.steps) {
        createBlock(steps, 'div', { className: `agents-runcard__step agents-runcard__step--${s.kind}`, text: s.text });
      }
      if (card.steps.length === 0) {
        createBlock(steps, 'div', { className: 'agents-runcard__step agents-runcard__step--quiet', text: card.state === 'running' ? 'Starting…' : 'It did nothing that left a trace.' });
      }
      if (card.outcome) createBlock(steps, 'div', { className: 'agents-runcard__step agents-runcard__step--failed', text: card.outcome });
    };

    const drawEvery = (): void => {
      const open = openKey === card.key;
      every.hidden = !open;
      if (!open) {
        if (listEl) { list?.dispose(); list = undefined; listEl.remove(); listEl = undefined; rows.clear(); }
        return;
      }
      if (!listEl) {
        listEl = createBlock(every, 'div', { className: 'agents-feed__list', attrs: { tabindex: '0' } });
        const mine = listEl;
        list = createList(mine, {
          id: 'agents.feed.list',
          label: `Every step of ${card.name}, in order`,
          rows: () => [...rows.values()].map((r) => r.row),
          selected: () => [],
        });
        // Rows to read, not options to pick.
        mine.setAttribute('role', 'list');
      }
      const undoable = new Set(card.undoable);
      for (const entry of card.entries) {
        let had = rows.get(entry.id);
        if (!had) {
          const failed = entry.kind === 'result' && entry.data?.['isError'] === true;
          const row = createBlock(listEl, 'div', {
            className: `agents-feed__row agents-feed__row--${entry.kind}${entry.actor === 'owner' ? ' agents-feed__row--owner' : ''}${failed ? ' agents-feed__row--failed' : ''}`,
            attrs: { role: 'listitem' },
          });
          createBlock(row, 'span', { className: 'agents-feed__when', text: new Date(entry.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) });
          createBlock(row, 'span', { className: 'agents-feed__who', text: who(entry) });
          const text = createBlock(row, 'span', { className: 'agents-feed__text', text: wordsOf(entry) });
          had = { row, text };
          rows.set(entry.id, had);
        } else if (had.text.textContent !== wordsOf(entry)) {
          had.text.textContent = wordsOf(entry);
        }
        const capture = entry.kind === 'result' ? entry.data?.['capture'] : undefined;
        const wants = typeof capture === 'string' && undoable.has(capture);
        if (wants && !had.undo) {
          const tool = typeof entry.data?.['tool'] === 'string' ? entry.data['tool'] as string : 'this call';
          const changes = Number(entry.data?.['changes'] ?? 0);
          had.undo = createButton(had.row, {
            id: `agents.feed.undoEntry.${entry.id}`,
            label: 'Undo',
            icon: 'undo-2',
            kind: 'ghost',
            size: 'sm',
            title: `Take back this (${changes} ${changes === 1 ? 'change' : 'changes'}): ${firstLine(entry.text) || toolWords(tool)}`,
            ...act(`agents.feed.undoEntry.${entry.id}`, () => undo({ entryId: entry.id })),
          });
          // Named by what the call did, so two calls of one tool read apart.
          had.undo.setAttribute('aria-label', `Undo: ${firstLine(entry.text) || toolWords(tool)}`);
        } else if (!wants && had.undo) {
          had.undo.remove();
          had.undo = undefined;
        }
      }
    };

    const drawActions = (): void => {
      const speak = !!card.attemptId && card.latest && (card.state === 'running' || card.canContinue);
      const canUndo = card.latest && card.state !== 'running' && card.undoable.length > 0;
      const open = openKey === card.key;
      const sig = [speak, card.canContinue, canUndo, !!card.refusal && canUndo, card.state === 'running' && !!liveSession, open].join('|');
      // Never taken from under someone who is in the field or has words in it; gone once he has left it empty.
      const inUse = sayRow.contains(document.activeElement) || (input?.value.trim().length ?? 0) > 0;
      if (!speak && !inUse) sayRow.hidden = true;
      if (sig === actionsSig) return;
      const hadFocus = actions.contains(document.activeElement) ? (document.activeElement as HTMLElement).getAttribute('data-px-id') : null;
      actionsSig = sig;

      if (speak && !input) {
        input = createInput(sayRow, { id: `agents.run.say.${n}`, label: `Say something to ${card.name}`, placeholder: 'Say something to this run…' });
        offEnter = onEnter(input, send);
        createButton(sayRow, { id: `agents.run.send.${n}`, label: 'Send', icon: 'send', kind: 'secondary', size: 'sm', title: 'Send this to the run: it reads it at its next step', ...act(`agents.run.send.${n}`, send) });
      }
      if (speak || !inUse) sayRow.hidden = !speak;

      actions.replaceChildren();
      if (card.state === 'running' && liveSession) {
        const session = liveSession;
        createButton(actions, { id: `agents.run.stop.${n}`, label: 'Stop', icon: 'square', kind: 'secondary', size: 'sm', title: `Stop ${card.name}`, ...act(`agents.run.stop.${n}`, () => hooks.stopSession(session)) });
      }
      if (card.canContinue && card.attemptId) {
        createButton(actions, {
          id: `agents.run.continue.${n}`, command: 'companion.continueInChat', args: [{ attemptId: card.attemptId }],
          label: 'Continue In Chat', icon: 'message-square', kind: 'secondary', size: 'sm', title: 'Hand this to chat with what it has done so far',
        });
      }
      if (canUndo) {
        const b = createButton(actions, { id: `agents.run.undo.${n}`, label: 'Undo This Run', icon: 'undo-2', kind: 'ghost', size: 'sm', title: `Take back everything ${card.name} changed`, ...act(`agents.run.undo.${n}`, () => undo({})) });
        b.setAttribute('aria-label', `Undo everything ${card.name} changed`);
      }
      if (card.refusal && canUndo) {
        const b = createButton(actions, { id: `agents.run.undoAnyway.${n}`, label: 'Undo Anyway', icon: 'undo-2', kind: 'secondary', size: 'sm', title: 'Take back the rest, and leave what has changed since as it is now', ...act(`agents.run.undoAnyway.${n}`, () => undo({ force: true })) });
        b.setAttribute('aria-label', `Undo the rest of what ${card.name} changed, and leave what has changed since`);
      }
      const toggle = createButton(actions, {
        id: `agents.run.everyStep.${n}`, label: open ? 'Hide Steps' : 'Every Step', icon: open ? 'chevron-up' : 'chevron-down', kind: 'ghost', size: 'sm',
        title: open ? 'Close the full record of this run' : 'Open the full record of this run: everything it saw, thought and did',
        ...act(`agents.run.everyStep.${n}`, () => { openKey = openKey === card.key ? undefined : card.key; refresh(); }),
      });
      toggle.setAttribute('aria-expanded', String(open));
      if (hadFocus) (actions.querySelector(`[data-px-id="${hadFocus}"]`) as HTMLElement | null)?.focus();
    };

    const update = (next: IRunCard, live: string | undefined): void => {
      card = next;
      liveSession = live;
      if (name.textContent !== card.name) name.textContent = card.name;
      const words = stateWords(card.state);
      if (pill.textContent !== words) pill.textContent = words;
      pill.className = `agents-runcard__state agents-runcard__state--${card.state}`;
      el.classList.toggle('agents-runcard--live', card.state === 'running');
      const time = runWhenWords(card, Date.now());
      if (when.textContent !== time) when.textContent = time;
      drawSteps();
      const held = card.refusal && card.undoable.length > 0 ? card.refusal : '';
      if (refusal.textContent !== held) refusal.textContent = held;
      refusal.hidden = !held;
      drawActions();
      drawEvery();
    };

    return {
      el,
      update,
      dispose(): void {
        offEnter?.();
        input?.dispose();
        list?.dispose();
        surface.dispose?.();
        el.remove();
      },
    };
  };

  // ── What it told or asked him ──────────────────────────────────────────────

  const makeNotice = (notice: INotice): { el: HTMLElement; dispose(): void } => {
    const el = createBlock(null, 'div', { className: `agents-notice agents-notice--${notice.kind}` });
    const surface = createSurface(el, { id: 'agents.notice', owner: 'agents', label: notice.text.slice(0, 80), instance: String(notice.id) });
    const head = createBlock(el, 'div', { className: 'agents-notice__head' });
    createBlock(head, 'span', { className: 'agents-notice__text', text: clip(notice.text) });
    createBlock(head, 'span', { className: 'agents-runcard__when', text: clock(notice.ts) });
    if (notice.offer) createBlock(el, 'div', { className: 'agents-notice__offer', text: `It can: ${notice.offer}` });
    const bar = createBlock(el, 'div', { className: 'agents-runcard__actions' });
    let input: ReturnType<typeof createInput> | undefined;
    let offEnter: (() => void) | undefined;
    const react = (verdict: 'do-it' | 'not-now' | 'stop', said: string): void => {
      void companion.react(notice.id, verdict).then(() => say(said)).catch((err) => say(err instanceof Error ? err.message : String(err)));
    };
    if (notice.kind === 'question') {
      const row = createBlock(el, 'div', { className: 'agents-runcard__say' });
      input = createInput(row, { id: `agents.notice.answer.${notice.id}`, label: `Answer: ${notice.text.slice(0, 80)}`, placeholder: 'Your answer…' });
      const send = (): void => {
        const words = input?.value.trim() ?? '';
        if (!words) return;
        void companion.answer(notice.id, words).then(() => say('Your answer is kept for when it is needed.'));
      };
      offEnter = onEnter(input, send);
      createButton(row, { id: `agents.notice.send.${notice.id}`, label: 'Send', icon: 'send', kind: 'secondary', size: 'sm', title: 'Send your answer', ...act(`agents.notice.send.${notice.id}`, send) });
    } else {
      if (notice.offer) {
        createButton(bar, { id: `agents.notice.doIt.${notice.id}`, label: 'Do It', icon: 'play', kind: 'secondary', size: 'sm', title: notice.offer, ...act(`agents.notice.doIt.${notice.id}`, () => react('do-it', 'It is doing that now.')) });
      }
      createButton(bar, { id: `agents.notice.notNow.${notice.id}`, label: 'Not Now', icon: 'clock', kind: 'ghost', size: 'sm', title: 'Put this away for now', ...act(`agents.notice.notNow.${notice.id}`, () => react('not-now', 'Put away for now.')) });
      createButton(bar, { id: `agents.notice.stop.${notice.id}`, label: 'Stop Telling Me This', icon: 'x', kind: 'ghost', size: 'sm', title: 'It will not raise this again', ...act(`agents.notice.stop.${notice.id}`, () => react('stop', 'It will not raise this again.')) });
    }
    return { el, dispose(): void { offEnter?.(); input?.dispose(); surface.dispose?.(); el.remove(); } };
  };

  // ── Drawing ────────────────────────────────────────────────────────────────

  /** Put `wanted` in `parent` in order, moving only what is out of place (a moved node loses focus). */
  const place = (parent: HTMLElement, wanted: readonly HTMLElement[]): void => {
    for (let i = 0; i < wanted.length; i++) {
      if (parent.children[i] !== wanted[i]) parent.insertBefore(wanted[i], parent.children[i] ?? null);
    }
    while (parent.children.length > wanted.length) parent.lastElementChild!.remove();
  };

  const drawComing = (views: readonly IExpectationView[], at: number): void => {
    const rows = views
      .filter((v) => (v.state === 'pending' || v.state === 'due') && !v.running)
      .map((v) => ({ v, dueAt: v.dueAt ?? (v.sourceRoutineId ? hooks.nextRunAt(v.sourceRoutineId) : undefined) }))
      .sort((a, b) => (a.dueAt ?? Number.MAX_SAFE_INTEGER) - (b.dueAt ?? Number.MAX_SAFE_INTEGER))
      .slice(0, COMING_SHOWN);
    const sig = rows.map(({ v, dueAt }) => `${v.id}|${v.objective}|${dueWords(dueAt, v.state, at)}|${v.toolName ?? ''}`).join('\n');
    if (coming.body.getAttribute('data-sig') !== sig) {
      coming.body.setAttribute('data-sig', sig);
      coming.body.replaceChildren();
      for (const { v, dueAt } of rows) {
        const row = createBlock(coming.body, 'div', { className: `agents-coming agents-coming--${v.state}` });
        createBlock(row, 'span', { className: 'agents-coming__what', text: v.objective });
        createBlock(row, 'span', { className: 'agents-coming__when', text: dueWords(dueAt, v.state, at) });
        createBlock(row, 'span', { className: 'agents-coming__by', text: v.toolName ?? (v.sourceRoutineId ? 'Routine' : '') });
      }
    }
    coming.el.hidden = rows.length === 0;
  };

  const draw = (entries: readonly IRecordEntry[], views: readonly IExpectationView[], open: readonly INotice[]): void => {
    if (disposed) return;
    const at = Date.now();
    const live = companion.liveRuns();
    const runs = buildRuns(entries, views, live);

    const seenNotices = new Set<number>();
    const noticeEls: HTMLElement[] = [];
    for (const notice of open) {
      seenNotices.add(notice.id);
      let had = notices.get(notice.id);
      if (!had) { had = makeNotice(notice); notices.set(notice.id, had); }
      noticeEls.push(had.el);
    }
    for (const [id, had] of [...notices]) if (!seenNotices.has(id)) { had.dispose(); notices.delete(id); }
    place(noticed.body, noticeEls);
    noticed.el.hidden = noticeEls.length === 0;

    const running = runs.filter((r) => r.state === 'running');
    const done = runs.filter((r) => r.state !== 'running').slice(0, EARLIER_SHOWN);
    const seen = new Set<string>();
    const elsOf = (list: readonly IRunCard[]): HTMLElement[] => list.map((card) => {
      seen.add(card.key);
      let had = cards.get(card.key);
      if (!had) { had = makeCard(card); cards.set(card.key, had); }
      const session = live.find((l) => (card.attemptId && l.attemptId === card.attemptId) || (card.runId && l.runId === card.runId))?.sessionId;
      had.update(card, session);
      return had.el;
    });
    const nowEls = elsOf(running);
    const earlierEls = elsOf(done);
    for (const [key, had] of [...cards]) if (!seen.has(key)) { had.dispose(); cards.delete(key); if (openKey === key) openKey = undefined; }
    place(now.body, nowEls);
    place(earlier.body, earlierEls);
    now.el.hidden = nowEls.length === 0;
    earlier.el.hidden = earlierEls.length === 0;

    drawComing(views, at);

    const nothing = noticeEls.length === 0 && nowEls.length === 0 && earlierEls.length === 0 && coming.el.hidden && needsHost.childElementCount === 0;
    if (nothing && !empty) {
      empty = createEmptyState(root, {
        icon: 'activity',
        headline: 'Nothing Yet',
        hint: 'When something runs in the background, what it reads, thinks and does shows here as it happens.',
      });
    } else if (!nothing && empty) { empty.remove(); empty = undefined; }
  };

  let pending = false;
  let again = false;
  function refresh(): void {
    if (disposed) return;
    if (pending) { again = true; return; }
    pending = true;
    setTimeout(() => {
      void Promise.all([companion.getRecord({ limit: READ }), companion.listExpectations(), companion.listNotices()])
        .then(([entries, views, open]) => draw(entries, views, open))
        .catch(() => { /* the page keeps what it shows */ })
        .finally(() => { pending = false; if (again) { again = false; refresh(); } });
    }, 60);
  }

  const subs: IDisposable[] = [
    companion.onDidChangeRecord(refresh),
    companion.onDidChangeExpectations(refresh),
    companion.noticing.onDidChangeNotices(refresh),
  ];
  // "Today 5:00 PM" becomes "Due" on its own.
  const tick = setInterval(refresh, 30_000);
  refresh();

  return {
    needsHost,
    dispose(): void {
      disposed = true;
      if (_act === myAct) _act = undefined;
      acts.clear();
      clearInterval(tick);
      for (const s of subs) s.dispose();
      for (const c of cards.values()) c.dispose();
      for (const n of notices.values()) n.dispose();
      cards.clear();
      notices.clear();
      root.remove();
    },
  };
}
