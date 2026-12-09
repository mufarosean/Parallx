// companionNoticing.test.ts — noticing, what the companion tells and asks
// him, his verdicts, and jobs of code on the loop, on a real SQLite database.

import { describe, expect, it, vi } from 'vitest';
import { realSqlite } from './realSqlite';
import { CompanionService } from '../../src/services/companion/companionService';
import type { ICompanionDatabase } from '../../src/services/companion/companionStore';
import { createSpeakingTools } from '../../src/services/companion/companionSpeaking';
import { NOTICING_EVERY_MS } from '../../src/services/companion/companionNoticing';

function database(): ICompanionDatabase {
  const { db } = realSqlite();
  const p = (params?: unknown[]) => (params ?? []) as never[];
  return {
    isOpen: true,
    run: async (sql, params) => { const r = db.prepare(sql).run(...p(params)); return { lastInsertRowid: Number(r.lastInsertRowid), changes: Number(r.changes) }; },
    get: async (sql, params) => (db.prepare(sql).get(...p(params)) ?? null) as never,
    all: async (sql, params) => db.prepare(sql).all(...p(params)) as never,
  };
}

const NOON = new Date(2026, 11, 1, 12, 0, 0).getTime();
const DAY = 24 * 3_600_000;

function rig(db: ICompanionDatabase = database()) {
  let now = NOON;
  const companion = new CompanionService({ now: () => now });
  companion.attachDatabase(db);
  const turns: Array<{ text: string; label: string }> = [];
  let onTurn: (turn: { text: string; label: string }) => Promise<void> = async () => undefined;
  companion.noticing.attachTurn(async (turn) => { turns.push(turn); await onTurn(turn); return { ok: true, text: '' }; });
  const token = { isCancellationRequested: false, onCancellationRequested: vi.fn(() => ({ dispose: vi.fn() })) } as never;
  const tools = Object.fromEntries(createSpeakingTools(companion).map((t) => [t.name, t]));
  const call = async (name: string, args: Record<string, unknown>) => (await tools[name].handler(args, token, {} as never)).content;
  return {
    companion, db, turns, call,
    at: (ms: number) => { now = ms; },
    during: (fn: typeof onTurn) => { onTurn = fn; },
    record: () => companion.getRecord({}),
  };
}

function cards(r: ReturnType<typeof rig>, dueAt: number, state?: 'missed') {
  return r.companion.registerExpectations('ext.cards', {
    list: async () => [{ id: 'review', objective: 'Review 30 cards that are due', dueAt, ...(state ? { state } : {}), detail: '30 are due' }],
  }, 'Flashcards');
}

describe('noticing', () => {
  it('looks once at a thing a tool holds that is past due, briefed with it, what changed and what he asked it to watch', async () => {
    const r = rig();
    cards(r, NOON - 3_600_000);
    r.companion.registerExpectations('ext.later', { list: async () => [{ id: 'x', objective: 'Not yet due', dueAt: NOON + DAY }] }, 'Later');
    r.companion.registerWatches(() => ['Tell me if the reserving memo slips']);
    await r.companion.note('ext.budget', { verb: 'synced', object: '3 new purchases' });

    await r.companion.noticing.notice(true);
    expect(r.turns.length).toBe(1);
    const entries = await r.record();
    const wake = entries.find((e) => e.kind === 'wake' && e.data?.noticing === true)!;
    expect(wake.data?.reasons).toEqual(['tool:ext.cards:review']);
    const brief = entries.find((e) => e.kind === 'brief' && e.data?.noticing === true)!;
    expect(entries.indexOf(brief)).toBeGreaterThan(entries.indexOf(wake));
    for (const words of ['Review 30 cards that are due', 'Flashcards', '3 new purchases', 'Tell me if the reserving memo slips']) expect(brief.text).toContain(words);
    expect(brief.text).not.toContain('Not yet due');
    expect(r.turns[0].text).toContain(brief.text);

    // Looked at: not again in the same period, asked or not, and what was reported is not reported twice.
    await r.companion.noticing.notice(true);
    r.at(NOON + NOTICING_EVERY_MS + 1);
    await r.companion.noticing.notice(false);
    expect(r.turns.length).toBe(1);
    r.companion.dispose();
  });

  it('by itself looks no more than once in half an hour, and a new due time is a new period', async () => {
    const r = rig();
    let due = NOON - 1_000;
    r.companion.registerExpectations('ext.cards', { list: async () => [{ id: 'review', objective: 'Review cards', dueAt: due }] }, 'Flashcards');
    await r.companion.noticing.notice(false);
    expect(r.turns.length).toBe(1);
    due = NOON + 60_000;
    r.at(NOON + 120_000);
    await r.companion.noticing.notice(false);
    expect(r.turns.length).toBe(1); // too soon by itself
    await r.companion.noticing.notice(true);
    expect(r.turns.length).toBe(2); // asked for
    r.companion.dispose();
  });

  it('does not look with nothing due, or with nothing that can run a turn', async () => {
    const r = rig();
    await r.companion.noticing.notice(true);
    cards(r, NOON - 1);
    r.companion.noticing.attachTurn(undefined);
    await r.companion.noticing.notice(true);
    expect(r.turns.length).toBe(0);
    expect((await r.record()).filter((e) => e.data?.noticing)).toEqual([]);
    r.companion.dispose();
  });
});

describe('what it tells him, and his verdict', () => {
  it('keeps what it told him until he reacts, and a silent turn raises nothing', async () => {
    const r = rig();
    cards(r, NOON - 1);
    await r.companion.noticing.notice(true);
    expect(await r.companion.listNotices()).toEqual([]);

    await r.call('companion_tell', { text: '30 cards are still due.', about: 'tool:ext.cards:review', offer: 'Open the review' });
    const [notice] = await r.companion.listNotices();
    expect(notice).toMatchObject({ kind: 'notice', text: '30 cards are still due.', about: 'tool:ext.cards:review', offer: 'Open the review' });
    const said = (await r.record()).find((e) => e.id === notice.id)!;
    expect([said.kind, said.actor, said.data?.notice]).toEqual(['said', 'companion', { kind: 'notice', about: 'tool:ext.cards:review', offer: 'Open the review', open: true }]);
    expect(await r.call('companion_tell', { text: '  ' })).toMatch(/empty/);
    r.companion.dispose();
  });

  it('do-it closes it, records his verdict and runs what was offered; without an offer there is nothing to do', async () => {
    const r = rig();
    await r.call('companion_tell', { text: 'Rent is due tomorrow.', about: 'tool:ext.budget:rent', offer: 'Add a task to pay it' });
    await r.call('companion_tell', { text: 'Just so you know.' });
    const [withOffer, plain] = await r.companion.listNotices();
    await expect(r.companion.react(plain.id, 'do-it')).rejects.toThrow(/offers nothing/);

    await r.companion.react(withOffer.id, 'do-it');
    await r.companion.idle();
    expect((await r.companion.listNotices()).map((n) => n.id)).toEqual([plain.id]);
    expect(r.turns.length).toBe(1);
    expect(r.turns[0].text).toContain('Add a task to pay it');
    expect(r.turns[0].text).toContain('Rent is due tomorrow.');
    const verdict = (await r.record()).find((e) => e.data?.verdict)!;
    expect([verdict.kind, verdict.actor, verdict.data?.verdict]).toEqual(['note', 'owner', { notice: withOffer.id, verdict: 'do-it', about: 'tool:ext.budget:rent' }]);
    // Reacting twice does nothing more.
    await r.companion.react(withOffer.id, 'do-it');
    await r.companion.idle();
    expect(r.turns.length).toBe(1);
    r.companion.dispose();
  });

  it('stop is kept: that thing is never looked at or told again, also by a new service on the same database', async () => {
    const r = rig();
    cards(r, NOON - 1);
    await r.call('companion_tell', { text: 'Cards are due.', about: 'tool:ext.cards:review' });
    const [notice] = await r.companion.listNotices();
    await r.companion.react(notice.id, 'stop');
    expect(await r.companion.listNotices()).toEqual([]);
    expect(await r.call('companion_tell', { text: 'Cards are due again.', about: 'tool:ext.cards:review' })).toMatch(/asked not to be told/);
    r.companion.dispose();

    const again = rig(r.db);
    cards(again, NOON + DAY - 1);
    again.at(NOON + DAY);
    await again.companion.noticing.notice(true);
    expect(again.turns.length).toBe(0);
    expect(await again.companion.listNotices()).toEqual([]);
    again.companion.dispose();
  });

  it('not-now lets it be raised again in a later period, not in this one', async () => {
    const r = rig();
    let due = NOON - 1;
    r.companion.registerExpectations('ext.cards', { list: async () => [{ id: 'review', objective: 'Review cards', dueAt: due }] }, 'Flashcards');
    r.during(async () => { await r.call('companion_tell', { text: 'Cards are due.', about: 'tool:ext.cards:review' }); });
    await r.companion.noticing.notice(true);
    const [notice] = await r.companion.listNotices();
    await r.companion.react(notice.id, 'not-now');
    await r.companion.noticing.notice(true);
    expect(r.turns.length).toBe(1);
    due = NOON + DAY - 1;
    r.at(NOON + DAY);
    await r.companion.noticing.notice(true);
    expect(r.turns.length).toBe(2);
    expect((await r.companion.listNotices()).length).toBe(1);
    r.companion.dispose();
  });

  it('a question does not wait, and his answer is there for the next try of what it was about', async () => {
    const r = rig();
    expect(await r.call('companion_ask', { question: 'Which notes column takes the source?', about: 'routine:wf-1' })).toMatch(/Do not wait/);
    const [q] = await r.companion.listNotices();
    expect(q).toMatchObject({ kind: 'question', about: 'routine:wf-1' });
    expect(await r.companion.noticing.answersFor('routine:wf-1')).toBe('');
    await expect(r.companion.answer(q.id, '   ')).rejects.toThrow(/empty/);
    await r.companion.answer(q.id, 'The one named Notes.');
    expect(await r.companion.listNotices()).toEqual([]);
    const answered = (await r.record()).at(-1)!;
    expect([answered.kind, answered.actor, answered.expectationId, answered.data?.answer]).toEqual(['said', 'owner', 'routine:wf-1', { question: q.id, about: 'routine:wf-1' }]);
    const brief = await r.companion.noticing.answersFor('routine:wf-1');
    expect(brief).toContain('Which notes column takes the source?');
    expect(brief).toContain('The one named Notes.');
    r.companion.dispose();
  });
  it('in a routine\'s run, each question and tell is its own, Stop silences only that one, and answers reach the routine\'s next try', async () => {
    const r = rig();
    r.companion.beginRun('s1', { origin: 'companion', expectationId: 'routine:wf-1', attemptId: 'a1' });
    const token = { isCancellationRequested: false, onCancellationRequested: vi.fn(() => ({ dispose: vi.fn() })) } as never;
    const tools = Object.fromEntries(createSpeakingTools(r.companion).map((t) => [t.name, t]));
    const inRun = (name: string, args: Record<string, unknown>) => tools[name].handler(args, token, { sessionId: 's1' } as never);
    await inRun('companion_ask', { question: 'Which list?' });
    await inRun('companion_ask', { question: 'What time?' });
    await inRun('companion_tell', { text: 'The quote site was down.' });
    const open = await r.companion.listNotices();
    expect(open.map((n) => n.text).sort()).toEqual(['The quote site was down.', 'What time?', 'Which list?']);
    for (const n of open) expect(n.about).toMatch(/^routine:wf-1#/);
    const tell = open.find((n) => n.kind === 'notice')!;
    await r.companion.react(tell.id, 'stop');
    expect((await inRun('companion_tell', { text: 'The quote site is down again.' })).content).toMatch(/bell/);
    const q = open.find((n) => n.text === 'Which list?')!;
    await r.companion.answer(q.id, 'Quotes.');
    expect((await r.record()).at(-1)!.expectationId).toBe('routine:wf-1');
    expect(await r.companion.noticing.answersFor('routine:wf-1')).toContain('Quotes.');
    expect((await r.companion.listNotices()).map((n) => n.text).sort()).toEqual(['The quote site is down again.', 'What time?']);
    r.companion.dispose();
  });
});

describe('what the review found', () => {
  it('a look that failed is not a look: it is said, and the thing is looked at again', async () => {
    const r = rig();
    cards(r, NOON - 1);
    let ok = false;
    r.companion.noticing.attachTurn(async (turn) => { r.turns.push(turn); return { ok, text: ok ? '' : 'the model is not running' }; });
    await r.companion.noticing.notice(true);
    expect((await r.record()).at(-1)!.text).toMatch(/could not look: the model is not running/);
    ok = true;
    await r.companion.noticing.notice(true);
    expect(r.turns.length).toBe(2);
    r.companion.dispose();
  });

  it('two presses of Do It run the offer once, and two answers are one', async () => {
    const r = rig();
    await r.call('companion_tell', { text: 'Rent is due.', about: 'tool:b:rent', offer: 'Add a task' });
    await r.call('companion_ask', { question: 'Which account?', about: 'routine:wf-1' });
    const [n, q] = await r.companion.listNotices();
    await Promise.all([r.companion.react(n.id, 'do-it'), r.companion.react(n.id, 'do-it')]);
    await Promise.all([r.companion.answer(q.id, 'Checking.'), r.companion.answer(q.id, 'Checking.')]);
    await r.companion.idle();
    expect(r.turns.length).toBe(1);
    const all = await r.record();
    expect([all.filter((e) => e.data?.verdict).length, all.filter((e) => e.data?.answer).length]).toEqual([1, 1]);
    r.companion.dispose();
  });

  it('what he has been told and not answered is not raised again the next day, and telling it twice is one notice', async () => {
    const r = rig();
    r.companion.registerExpectations('ext.cards', { list: async () => [{ id: 'review', objective: 'Review cards', state: 'missed' as const }] }, 'Flashcards');
    r.during(async () => { await r.call('companion_tell', { text: 'Cards were missed.', about: 'tool:ext.cards:review' }); });
    await r.companion.noticing.notice(true);
    r.at(NOON + DAY);
    await r.companion.noticing.notice(true);
    expect(r.turns.length).toBe(1);
    await r.call('companion_tell', { text: 'Cards were missed, again.', about: 'tool:ext.cards:review' });
    expect((await r.companion.listNotices()).length).toBe(1);
    r.companion.dispose();
  });

  it('a job that comes round more often than hourly is written down only when it fails, once', async () => {
    const r = rig();
    let ok = true;
    r.companion.registerDuty({ id: 'embed', objective: 'Refresh The Embed', schedule: { kind: 'interval', every: '5m' }, run: async () => ({ ok, detail: ok ? 'fine' : 'no page' }) });
    await r.companion.noticing.runDuties(false);
    r.at(NOON + 6 * 60_000);
    await r.companion.noticing.runDuties(false);
    expect((await r.record()).filter((e) => e.data?.duty === 'embed')).toEqual([]);
    ok = false;
    r.at(NOON + 12 * 60_000);
    await r.companion.noticing.runDuties(false);
    await r.companion.noticing.runDuties(true);
    const written = (await r.record()).filter((e) => e.data?.duty === 'embed');
    expect(written.map((e) => [e.kind, e.data?.met])).toEqual([['check', false]]);
    expect(typeof written[0].data?.runId).toBe('string');
    r.companion.dispose();
  });
});

describe('a duty', () => {
  const daily = { kind: 'daily', time: '05:00' } as const;

  it('is run once when its time passed while nothing was looking, is in the Record, and is not run again in the period', async () => {
    const r = rig();
    let ran = 0;
    r.companion.registerDuty({ id: 'widget:q', objective: 'Refresh Quote Of The Day', schedule: daily, run: async () => { ran++; return { ok: true, detail: 'Refreshed.' }; } });
    expect((await r.companion.listExpectations()).map((e) => [e.id, e.state])).toEqual([['duty:widget:q', 'due']]);
    await r.companion.noticing.runDuties(false);
    await r.companion.noticing.runDuties(true);
    expect(ran).toBe(1);
    expect((await r.companion.listExpectations()).map((e) => [e.id, e.state])).toEqual([['duty:widget:q', 'met']]);
    const entries = (await r.record()).filter((e) => e.data?.duty === 'widget:q');
    expect(entries.map((e) => [e.kind, e.data?.met])).toEqual([['wake', undefined], ['check', true]]);
    expect(entries[1].text).toContain('Refresh Quote Of The Day');

    // The next day it is owed again, once, however many days went by.
    r.at(NOON + 3 * DAY);
    await r.companion.noticing.runDuties(false);
    expect(ran).toBe(2);
    r.companion.dispose();
  });

  it('that says it was already done in the period is not run', async () => {
    const r = rig();
    let ran = 0;
    r.companion.registerDuty({ id: 'd', objective: 'Refresh', schedule: daily, lastDoneAt: () => NOON - 3_600_000, run: async () => { ran++; return { ok: true, detail: '' }; } });
    await r.companion.noticing.runDuties(true);
    expect(ran).toBe(0);
    expect((await r.companion.listExpectations())[0].state).toBe('met');
    r.companion.dispose();
  });

  it('that fails is tried again after a pause, then missed with its reason; taken back, it is gone', async () => {
    const r = rig();
    let ran = 0;
    const duty = r.companion.registerDuty({ id: 'd', objective: 'Refresh The Brief', schedule: daily, run: async () => { ran++; throw new Error('the model is not running'); } });
    await r.companion.noticing.runDuties(false);
    await r.companion.noticing.runDuties(false); // inside the pause
    expect(ran).toBe(1);
    expect((await r.companion.listExpectations())[0]).toMatchObject({ state: 'due', reason: 'the model is not running' });
    r.at(NOON + 6 * 60_000);
    await r.companion.noticing.runDuties(false);
    r.at(NOON + 40 * 60_000);
    await r.companion.noticing.runDuties(false);
    r.at(NOON + 80 * 60_000);
    await r.companion.noticing.runDuties(true);
    expect(ran).toBe(3);
    expect((await r.companion.listExpectations())[0]).toMatchObject({ id: 'duty:d', state: 'missed', reason: 'the model is not running' });
    duty.dispose();
    expect(await r.companion.listExpectations()).toEqual([]);
    expect(() => r.companion.registerDuty({ id: '', objective: 'x', schedule: daily, run: async () => ({ ok: true, detail: '' }) })).toThrow(/registerDuty needs/);
    r.companion.dispose();
  });
});
