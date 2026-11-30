// agentsFeed.ts — the Feed tab: the companion's record, as it happens.
//
// What the companion saw, thought, meant to do and did, in order, while it
// works and after. The owner speaks to a run from here (his words are read
// at its next step), and hands an unfinished one to chat with what it has
// done so far. The tab stays mounted while it shows: entries arrive in place,
// so what he is typing is never redrawn from under him.

import type { IDisposable } from '../../platform/lifecycle.js';
import { createBlock, createButton, createEmptyState, createInput, createList } from '../../ui/kit.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';
import type { IExpectationView, IRecordEntry } from '../../services/companion/companionTypes.js';
import type { ParallxApi } from './agentsServices.js';

const SHOWN = 400;
const TEXT_MAX = 1_200;

/** The mounted feed, for the Send command. */
let _send: (() => void) | undefined;

function companionOf(api: ParallxApi): CompanionService | undefined {
  return api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined;
}

/** Whose line it is, in words. */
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

function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/** What a row says. A call names its tool: what it was called with is on the line above it. */
function wordsOf(entry: IRecordEntry): string {
  const tool = entry.kind === 'action' ? entry.data?.['tool'] : undefined;
  return clip(typeof tool === 'string' && tool ? tool : entry.text);
}

function clip(text: string): string {
  return text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text;
}

/** Run by the Send button and by Enter in the field. */
export function sendFromFeed(): void { _send?.(); }

export function mountFeed(host: HTMLElement, api: ParallxApi): IDisposable {
  const companion = companionOf(api);
  const root = createBlock(host, 'div', { className: 'agents-feed' });
  if (!companion) {
    createEmptyState(root, { icon: 'activity', headline: 'No Feed', hint: 'The record of what runs in the background is not available in this window.' });
    return { dispose: () => root.remove() };
  }

  const listEl = createBlock(root, 'div', { className: 'agents-feed__list', attrs: { tabindex: '0' } });
  const rows = new Map<number, { row: HTMLElement; text: HTMLElement }>();
  const list = createList(listEl, {
    id: 'agents.feed.list',
    label: 'What the companion did, in order',
    rows: () => [...rows.values()].map((r) => r.row),
    selected: () => [],
  });
  // Rows to read, not options to pick. It is not a live region: rows arrive
  // by the hundred and a reply's row is rewritten as it streams, which would
  // drown a screen reader. The status line below says what changed.
  listEl.setAttribute('role', 'list');
  let empty: HTMLElement | undefined = createEmptyState(listEl, {
    icon: 'activity',
    headline: 'Nothing Yet',
    hint: 'When something runs in the background, what it reads, thinks and does shows here as it happens.',
  });

  const foot = createBlock(root, 'div', { className: 'agents-feed__foot' });
  const status = createBlock(foot, 'div', { className: 'agents-feed__status', attrs: { 'aria-live': 'polite' } });
  const say = createBlock(foot, 'div', { className: 'agents-feed__say' });
  say.hidden = true;
  const input = createInput(say, {
    id: 'agents.feed.steerInput',
    label: 'Say something to the run',
    placeholder: 'Say something to the run…',
  });
  createButton(say, {
    id: 'agents.feed.steerSend',
    command: 'agents.feed.send',
    label: 'Send',
    icon: 'send',
    kind: 'secondary',
    title: 'Send this to the run: it reads it at its next step',
  });
  const more = createBlock(foot, 'div', { className: 'agents-feed__more' });
  let continueBtn: HTMLElement | undefined;
  let continueFor: string | undefined;

  let disposed = false;
  /** The attempt his words go to: the one running, else the latest not done. */
  let target: string | undefined;

  const stuckToEnd = (): boolean => listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 48;

  const draw = (entry: IRecordEntry): void => {
    if (disposed) return;
    const had = rows.get(entry.id);
    if (had) { had.text.textContent = wordsOf(entry); return; }
    const follow = stuckToEnd();
    empty?.remove();
    empty = undefined;
    const mine = entry.actor === 'owner';
    const failed = entry.kind === 'result' && entry.data?.['isError'] === true;
    const row = createBlock(listEl, 'div', {
      className: `agents-feed__row agents-feed__row--${entry.kind}${mine ? ' agents-feed__row--owner' : ''}${failed ? ' agents-feed__row--failed' : ''}`,
      attrs: { role: 'listitem' },
    });
    createBlock(row, 'span', { className: 'agents-feed__when', text: clock(entry.ts) });
    createBlock(row, 'span', { className: 'agents-feed__who', text: who(entry) });
    const text = createBlock(row, 'span', { className: 'agents-feed__text', text: wordsOf(entry) });
    rows.set(entry.id, { row, text });
    if (rows.size > SHOWN) {
      const first = rows.keys().next().value as number;
      rows.get(first)?.row.remove();
      rows.delete(first);
    }
    if (follow) listEl.scrollTop = listEl.scrollHeight;
  };

  const showState = (views: readonly IExpectationView[]): void => {
    if (disposed) return;
    const running = views.find((v) => v.running && v.attemptId);
    const unmet = [...views].reverse().find((v) => v.state === 'due' && v.attemptId && !v.running);
    target = running?.attemptId ?? unmet?.attemptId;
    // The field is there only while there is a run to speak to. It is never
    // taken from under someone who is in it or has words in it.
    const inUse = say.contains(document.activeElement) || input.value.trim().length > 0;
    if (target || !inUse) say.hidden = !target;
    status.textContent = running
      ? `Running: ${running.objective}`
      : unmet
        ? `Not done: ${unmet.objective}${unmet.reason ? `. ${unmet.reason}` : ''}`
        : '';
    const wanted = unmet?.attemptId;
    if (wanted !== continueFor) {
      continueBtn?.remove();
      continueBtn = undefined;
      continueFor = wanted;
      if (wanted) {
        continueBtn = createButton(more, {
          id: 'agents.feed.continueInChat',
          command: 'companion.continueInChat',
          args: [{ attemptId: wanted }],
          label: 'Continue In Chat',
          icon: 'message-square',
          kind: 'secondary',
          size: 'sm',
          title: 'Hand this to chat with what it has done so far',
        });
      }
    }
  };

  const refresh = (): void => {
    void companion.listExpectations().then(showState).catch(() => { /* the feed still shows the record */ });
  };

  _send = () => {
    const words = input.value.trim();
    if (!words) return;
    if (!target) {
      status.textContent = 'Nothing is running or waiting to be finished, so there is no run to say this to.';
      return;
    }
    input.value = '';
    void companion.steer(target, words);
  };
  const mySend = _send;
  // Enter in the field sends, like the button.
  const field = input.element.querySelector('input');
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); mySend(); }
  };
  field?.addEventListener('keydown', onKey);

  // What arrives while the record is first being read waits, so rows stay in order.
  let waiting: IRecordEntry[] | undefined = [];
  const subs: IDisposable[] = [
    companion.onDidChangeRecord((entry) => { if (waiting) waiting.push(entry); else draw(entry); }),
    companion.onDidChangeExpectations(refresh),
  ];
  void companion.getRecord({ limit: SHOWN }).then((entries) => {
    for (const e of entries) draw(e);
    const late = waiting ?? [];
    waiting = undefined;
    for (const e of late) draw(e);
    listEl.scrollTop = listEl.scrollHeight;
  });
  refresh();

  return {
    dispose(): void {
      disposed = true;
      if (_send === mySend) _send = undefined;
      field?.removeEventListener('keydown', onKey);
      for (const s of subs) s.dispose();
      list.dispose();
      input.dispose();
      root.remove();
    },
  };
}
