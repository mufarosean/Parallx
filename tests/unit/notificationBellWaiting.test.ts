// @vitest-environment jsdom
// notificationBellWaiting.test.ts — what a tool keeps waiting on an answer
// shows at the top of the bell, counts in its badge until it is answered,
// takes a reply or a button, and goes when its tool is turned off.

import { describe, it, expect, afterEach } from 'vitest';
import { Emitter } from '../../src/platform/events.js';
import { scene } from '../../src/ui/scene.js';
import { NotificationService } from '../../src/api/notificationService.js';
import { NotificationCenter } from '../../src/workbench/notificationCenter.js';
import type { INotificationFeed, IWaitingNotice } from '../../src/api/notificationFeeds.js';
import { companionFeed, runWords, tellRunEnds, waitingNotice, waitingRoutine } from '../../src/services/companion/companionBell.js';
import type { CompanionService } from '../../src/services/companion/companionService.js';
import type { INotice } from '../../src/services/companion/companionNoticing.js';
import type { WorkflowService } from '../../src/services/workflows/workflowService.js';
import type { WorkflowRun } from '../../src/services/workflows/workflowTypes.js';

const settle = () => new Promise<void>((r) => setTimeout(r, 20));

function fakeFeed(items: IWaitingNotice[]) {
  const changed = new Emitter<void>();
  const replies: [string, string][] = [];
  const acts: [string, string][] = [];
  const feed: INotificationFeed = {
    source: 'tool.x',
    onDidChange: changed.event,
    list: () => items,
    reply: (id, text) => { replies.push([id, text]); items.splice(items.findIndex((i) => i.id === id), 1); changed.fire(); },
    act: (id, a) => { acts.push([id, a]); items.splice(items.findIndex((i) => i.id === id), 1); changed.fire(); },
  };
  return { feed, replies, acts };
}

afterEach(() => { document.body.innerHTML = ''; scene.reset(); });

describe('the bell holds what waits on an answer', () => {
  it('counts waiting items, keeps counting them after the panel is opened, and shows them first', async () => {
    const svc = new NotificationService();
    svc.attach(document.body);
    const center = new NotificationCenter(svc, () => 'Agents');
    const counts: number[] = [];
    center.onDidChangeUnread((n) => counts.push(n));
    const { feed } = fakeFeed([{ id: 'q1', message: 'Which list should the quote go to?', ts: 1, reply: {} }]);
    svc.feeds.register(feed);
    await settle();
    expect(center.unread).toBe(1);
    void svc.info('Saved.');
    expect(center.unread).toBe(2);

    center.toggle(null);
    expect(center.unread).toBe(1);
    expect(counts.at(-1)).toBe(1);
    const label = document.querySelector('.parallx-notification-center-group')!;
    expect(label.textContent).toBe('Waiting on you');
    const first = document.querySelector('.parallx-notification-center-item')!;
    expect(first.textContent).toContain('Which list should the quote go to?');
    expect(first.textContent).toContain('Agents');
    center.hide();
    expect(center.unread).toBe(1);
    center.dispose();
  });

  it('a reply typed and sent with Enter goes to the tool, and the item leaves', async () => {
    const svc = new NotificationService();
    svc.attach(document.body);
    const center = new NotificationCenter(svc, () => undefined);
    const { feed, replies } = fakeFeed([{ id: 'q1', message: 'Which list?', ts: 1, reply: {} }]);
    svc.feeds.register(feed);
    await settle();
    center.toggle(null);
    const input = document.querySelector<HTMLInputElement>('.parallx-notification-center-waiting input')!;
    expect(input.getAttribute('aria-label')).toBe('Reply to: Which list?');
    const group = input.closest<HTMLElement>('[role=group]')!;
    expect(document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent).toBe('Which list?');
    input.value = '  Quotes  ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(replies).toEqual([['q1', 'Quotes']]);
    expect(center.unread).toBe(0);
    expect(document.querySelector('.parallx-notification-center-waiting')).toBeNull();
    center.dispose();
  });

  it('a button answers with its id; an empty reply sends nothing', async () => {
    const svc = new NotificationService();
    svc.attach(document.body);
    const center = new NotificationCenter(svc, () => undefined);
    const { feed, acts, replies } = fakeFeed([
      { id: 'n1', message: 'The quote run failed.', ts: 2, actions: [{ id: 'retry', title: 'Retry' }] },
      { id: 'q1', message: 'Which list?', ts: 1, reply: {} },
    ]);
    svc.feeds.register(feed);
    await settle();
    center.toggle(null);
    const rows = [...document.querySelectorAll<HTMLElement>('.parallx-notification-center-waiting')];
    expect(rows[0].textContent).toContain('The quote run failed.');
    // Each button runs a declared command with the item's key; the commands call these.
    const send = rows[1].querySelector('button')!;
    expect(send.textContent).toContain('Reply');
    await center.reply(rows[1].dataset.waiting!);
    expect(replies).toEqual([]);
    const retry = [...rows[0].querySelectorAll('button')].find((b) => b.textContent?.includes('Retry'))!;
    expect(retry).toBeTruthy();
    await center.answer(rows[0].dataset.waiting!, 'retry');
    await settle();
    expect(acts).toEqual([['n1', 'retry']]);
    center.dispose();
  });

  it('answering by keyboard keeps the keys in the panel: on the next item, or on the panel when none is left', async () => {
    const svc = new NotificationService();
    svc.attach(document.body);
    const center = new NotificationCenter(svc, () => undefined);
    const { feed } = fakeFeed([
      { id: 'a', message: 'First', ts: 2, actions: [{ id: 'ok', title: 'OK', icon: 'check' }] },
      { id: 'b', message: 'Second', ts: 1, actions: [{ id: 'ok', title: 'OK', icon: 'check' }] },
    ]);
    svc.feeds.register(feed);
    await settle();
    center.toggle(null);
    const first = document.querySelector<HTMLElement>('.parallx-notification-center-waiting')!;
    first.querySelector('button')!.focus();
    await center.answer(first.dataset.waiting!, 'ok');
    await settle();
    const panel = document.querySelector('.parallx-notification-center')!;
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.closest('[data-waiting]')?.textContent).toContain('Second');
    const second = document.querySelector<HTMLElement>('.parallx-notification-center-waiting')!;
    await center.answer(second.dataset.waiting!, 'ok');
    await settle();
    expect(document.activeElement).toBe(panel);
    center.dispose();
  });

  it('a tool turned off takes its items with it', async () => {
    const svc = new NotificationService();
    const center = new NotificationCenter(svc, () => undefined);
    const reg = svc.feeds.register(fakeFeed([{ id: 'q', message: 'Q', ts: 1, reply: {} }]).feed);
    await settle();
    expect(center.unread).toBe(1);
    reg.dispose();
    await settle();
    expect(center.unread).toBe(0);
    center.dispose();
  });
});

describe('the companion in the bell', () => {
  const notice = (over: Partial<INotice>): INotice => ({ id: 7, kind: 'notice', text: 'The quote was not saved.', ts: 5, ...over });
  const quote = { id: 'routine:wf1', objective: 'Daily Quote', sourceRoutineId: 'wf1', state: 'due' as const, running: false, attemptId: 'a1', reason: 'No row was added to Quotes.' };

  function world(opts: { notices?: INotice[]; views?: unknown[]; tell?: 'finished' | 'failed' | 'never' } = {}) {
    const calls: unknown[][] = [];
    const notices = new Emitter<void>();
    const expectations = new Emitter<void>();
    const away = new Set<string>();
    const companion = {
      noticing: {
        onDidChangeNotices: notices.event,
        isPutAway: async (id: string) => away.has(id),
        putAway: async (id: string) => { away.add(id); notices.fire(); },
      },
      onDidChangeExpectations: expectations.event,
      listNotices: async () => opts.notices ?? [],
      listExpectations: async () => opts.views ?? [],
      answer: async (...a: unknown[]) => { calls.push(['answer', ...a]); },
      react: async (...a: unknown[]) => { calls.push(['react', ...a]); },
    } as unknown as CompanionService;
    const workflows = {
      workflows: [{ id: 'wf1', name: 'Daily Quote', ...(opts.tell ? { tell: opts.tell } : {}) }],
      runs: [{ workflowId: 'wf1', startedAt: 1_000, finishedAt: 9_000 }],
      runNow: async (id: string) => { calls.push(['runNow', id]); },
    } as unknown as WorkflowService;
    const feed = companionFeed({ companion, workflows, runCommand: async (...a) => { calls.push(['command', ...a]); } });
    return { feed, calls, notices, expectations };
  }

  it('a question gets a reply box; a notice gets Do It only when it offers something', () => {
    expect(waitingNotice(notice({ kind: 'question', text: 'Which list?' }))).toMatchObject({ id: '7', message: 'Which list?', reply: {} });
    expect(waitingNotice(notice({})).actions?.map((a) => a.title)).toEqual(['Not Now', 'Stop Telling Me This']);
    expect(waitingNotice(notice({ offer: 'Save it again' })).actions?.map((a) => a.id)).toEqual(['do-it', 'not-now', 'stop']);
  });

  it('his answer and his verdict go back to the companion; either list changing tells the bell', async () => {
    const { feed, calls, notices, expectations } = world({ notices: [notice({ kind: 'question' })] });
    expect((await feed.list()).length).toBe(1);
    let fired = 0;
    feed.onDidChange(() => fired++);
    notices.fire();
    expectations.fire();
    expect(fired).toBe(2);
    await feed.reply!('7', 'Quotes');
    await feed.act!('7', 'stop');
    expect(calls).toEqual([['answer', 7, 'Quotes'], ['react', 7, 'stop']]);
    await expect(Promise.resolve(feed.act!('7', 'delete'))).rejects.toThrow();
    feed.dispose();
  });

  it('answering a question about a routine not done yet runs it again at once; a done one is left', async () => {
    const asked = world({ notices: [notice({ kind: 'question', about: 'routine:wf1' })], views: [quote] });
    await asked.feed.reply!('7', 'Use the Quotes list');
    expect(asked.calls).toEqual([['answer', 7, 'Use the Quotes list'], ['runNow', 'wf1']]);
    const done = world({ notices: [notice({ kind: 'question', about: 'routine:wf1' })], views: [{ ...quote, state: 'met' }] });
    await done.feed.reply!('7', 'Fine');
    expect(done.calls).toEqual([['answer', 7, 'Fine']]);
  });

  it('a routine out of tries waits in the bell with Try Again, Open in Chat and Not Now', async () => {
    const { feed, calls } = world({ views: [{ ...quote, waitsForYou: true }, { ...quote, id: 'x', attemptId: 'a2' }] });
    const items = await feed.list();
    expect(items).toEqual([waitingRoutine({ ...quote, waitsForYou: true }, 9_000)]);
    expect(items[0].message).toBe('Daily Quote did not finish: No row was added to Quotes.');
    expect(items[0].actions?.map((a) => a.title)).toEqual(['Try Again', 'Open in Chat', 'Not Now']);
    await feed.act!('try:a1', 'chat');
    await feed.act!('try:a1', 'retry');
    expect(calls).toEqual([['command', 'companion.continueInChat', { attemptId: 'a1' }], ['runNow', 'wf1']]);
    await feed.act!('try:a1', 'away');
    expect(await feed.list()).toEqual([]);
  });

  it('a routine set to never tell does not wait in the bell', async () => {
    const { feed } = world({ views: [{ ...quote, waitsForYou: true }], tell: 'never' });
    expect(await feed.list()).toEqual([]);
  });

  it('how a run went, in words, as the routine asks to be told', () => {
    const ok = { status: 'ok', startedAt: 0, finishedAt: 240_000, nodes: [{ kind: 'action.agentTurn', status: 'ok', summary: 'Saved today\'s quote to Quotes.' }] } as unknown as WorkflowRun;
    const bad = { status: 'error', startedAt: 0, finishedAt: 60_000, error: 'No row was added.', nodes: [] } as unknown as WorkflowRun;
    expect(runWords({ name: 'Daily Quote' }, ok)).toEqual({ text: 'Daily Quote finished in 4 min: Saved today\'s quote to Quotes.', failed: false });
    expect(runWords({ name: 'Daily Quote', tell: 'failed' }, ok)).toBeUndefined();
    expect(runWords({ name: 'Daily Quote', tell: 'failed' }, bad)?.text).toBe('Daily Quote did not finish in 1 min: No row was added.');
    expect(runWords({ name: 'Daily Quote', tell: 'never' }, bad)).toBeUndefined();
    expect(runWords({ name: 'Daily Quote' }, { ...ok, status: 'cooldown' } as WorkflowRun)).toBeUndefined();
  });

  it('a finished run is told; a failed one the companion will try again is not; a failed one it does not hold is', async () => {
    const changed = new Emitter<{ kind: 'ran'; workflowId: string }>();
    const runs: Record<string, WorkflowRun[]> = {
      wf1: [{ status: 'ok', startedAt: 0, finishedAt: 120_000, nodes: [] } as unknown as WorkflowRun],
      wf2: [{ status: 'error', startedAt: 0, finishedAt: 60_000, error: 'boom', nodes: [] } as unknown as WorkflowRun],
      wf3: [{ status: 'error', startedAt: 0, finishedAt: 60_000, error: 'boom', nodes: [] } as unknown as WorkflowRun],
    };
    const workflows = {
      onDidChangeWorkflows: changed.event,
      workflows: [{ id: 'wf1', name: 'Daily Quote' }, { id: 'wf2', name: 'Inbox Sweep' }, { id: 'wf3', name: 'Loose Script' }],
      getRuns: (id: string) => runs[id],
    } as unknown as WorkflowService;
    const companion = { listExpectations: async () => [{ ...quote, sourceRoutineId: 'wf2' }] } as unknown as CompanionService;
    const said: [string, boolean][] = [];
    const sub = tellRunEnds(workflows, companion, (t, f) => said.push([t, f]));
    changed.fire({ kind: 'ran', workflowId: 'wf1' });
    changed.fire({ kind: 'ran', workflowId: 'wf2' });
    changed.fire({ kind: 'ran', workflowId: 'wf3' });
    await settle();
    expect(said).toEqual([['Daily Quote finished in 2 min.', false], ['Loose Script did not finish in 1 min: boom', true]]);
    sub.dispose();
  });
});
