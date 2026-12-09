// companionRuns.test.ts — the Record read as runs, for the Companion page.

import { describe, expect, it } from 'vitest';
import { buildRuns, dueWords, stateWords, toolWords } from '../../src/services/companion/companionRuns';
import type { IExpectationView, IRecordEntry } from '../../src/services/companion/companionTypes';

let id = 0;
const T0 = new Date(2026, 11, 1, 5, 2, 0).getTime();
function e(kind: IRecordEntry['kind'], actor: string, text: string, extra: Partial<IRecordEntry> = {}): IRecordEntry {
  id++;
  return { id, ts: T0 + id * 1_000, kind, actor, text, ...extra };
}
const A = 'routine:wf-1@1796083200000';
const at = { attemptId: A, expectationId: 'routine:wf-1' };

function quoteRun(): IRecordEntry[] {
  id = 0;
  return [
    e('wake', 'app', 'Daily Quote is due and not done. Try 1.', at),
    e('brief', 'app', 'A first try.', at),
    e('thought', 'companion', 'Let me read the list.', at),
    e('intent', 'companion', 'Use canvas_query_database with {"databaseId":"7f"}', { ...at, data: { tool: 'canvas_query_database' } }),
    e('action', 'companion', 'canvas_query_database {"databaseId":"7f"}', { ...at, data: { tool: 'canvas_query_database' } }),
    e('result', 'canvas_query_database', 'Database "Quotes": 212 rows\n| Title | Author |', { ...at, data: { tool: 'canvas_query_database' } }),
    e('action', 'companion', 'canvas_add_database_row {"title":"x"}', { ...at, data: { tool: 'canvas_add_database_row' } }),
    e('result', 'canvas_add_database_row', 'Added row "It is not that we have a short time" to "Quotes".', { ...at, data: { tool: 'canvas_add_database_row', capture: 'cap-1', changes: 3 } }),
    e('said', 'companion', 'Added one from Seneca.', at),
    e('check', 'app', 'Done: A row was added to Quotes since 5:00 AM.', at),
  ];
}
const view = (over: Partial<IExpectationView> = {}): IExpectationView => ({ id: 'routine:wf-1', objective: 'Daily Quote', state: 'met', attemptId: A, running: false, ...over });

describe('a run as a card', () => {
  it('is one card with its name, how it ended and its steps in plain words, never raw arguments', () => {
    const [card, ...rest] = buildRuns(quoteRun(), [view()], []);
    expect(rest).toEqual([]);
    expect([card.name, card.state, card.attemptId, card.n]).toEqual(['Daily Quote', 'done', A, 1]);
    expect(card.steps.map((s) => [s.kind, s.text])).toEqual([
      ['did', 'Database "Quotes": 212 rows'],
      ['did', 'Added row "It is not that we have a short time" to "Quotes".'],
      ['said', 'Added one from Seneca.'],
      ['checked', 'Done: A row was added to Quotes since 5:00 AM.'],
    ]);
    expect(card.steps.some((s) => s.text.includes('{'))).toBe(false);
    expect(card.entries.length).toBe(10);
    expect(card.undoable).toEqual(['cap-1']);
    expect(card.canContinue).toBe(false);
  });

  it('says running while it runs, with what it is doing now, and not done with the reason when it failed', () => {
    const going = quoteRun().slice(0, 7);
    const [live] = buildRuns(going, [view({ state: 'due', running: true })], []);
    expect(live.state).toBe('running');
    expect(live.steps.at(-1)).toMatchObject({ kind: 'now', text: 'Add database row…' });

    const failed = [...quoteRun().slice(0, 7), e('result', 'canvas_add_database_row', 'Database not found: 7f', { ...at, data: { tool: 'canvas_add_database_row', isError: true } }), e('check', 'app', 'Not done: no row was added.', at)];
    const [bad] = buildRuns(failed, [view({ state: 'due', reason: 'No row has been added to Quotes.' })], []);
    expect([bad.state, bad.canContinue, bad.outcome]).toEqual(['not-done', true, 'No row has been added to Quotes.']);
    expect(bad.steps.map((s) => s.kind)).toContain('failed');
    expect(bad.steps.find((s) => s.kind === 'failed')!.text).toBe('Could not: Database not found: 7f');
  });

  it('is taken back once everything it changed was, and carries a refusal only while it stands', () => {
    const refused = [...quoteRun(), e('note', 'app', 'Nothing was taken back: 1 thing has changed since (“His title”: it has been changed since).', { attemptId: A, data: { undoRefused: true } })];
    const [held] = buildRuns(refused, [view()], []);
    expect([held.state, held.undoable, held.refusal]).toEqual(['done', ['cap-1'], refused.at(-1)!.text]);
    const undone = [...refused, e('note', 'owner', 'Took back the run: 3 changes undone.', { attemptId: A, data: { undid: ['cap-1'], undone: 3 } })];
    const [gone] = buildRuns(undone, [view({ state: 'void' })], []);
    expect([gone.state, gone.undoable, gone.refusal]).toEqual(['taken-back', [], undefined]);
    // The app's own notes are not steps.
    expect(gone.steps.some((s) => s.text.includes('Took back') || s.text.includes('Nothing was taken back'))).toBe(false);
  });

  it('groups a run with no routine by its own id, newest first, and a tool\'s own run by what it reports', () => {
    id = 100;
    const bg = [
      e('wake', 'app', 'Probe Widget began (dashboard).', { data: { origin: 'dashboard', label: 'Probe Widget', runId: 'run:s1:a:1' } }),
      e('result', 'fs_write_file', 'Created "notes/new.md" (2 lines)', { data: { tool: 'fs_write_file', runId: 'run:s1:a:1', capture: 'cap-9', changes: 1 } }),
    ];
    const tool = [
      e('wake', 'parallx.budget', 'Reading Emails For The Budget began.', { data: { origin: 'parallx.budget', runId: 'parallx.budget:1:1', label: 'Reading Emails For The Budget' } }),
      e('note', 'parallx.budget', '"Your Netflix receipt": a purchase at Netflix, $15.49', { data: { runId: 'parallx.budget:1:1' } }),
    ];
    const loose = e('note', 'app', 'Not part of any run.');
    const cards = buildRuns([...bg, ...tool, loose], [], [{ runId: 'run:s1:a:1' }, { runId: 'parallx.budget:1:1' }]);
    expect(cards.map((c) => [c.name, c.state, c.runId])).toEqual([
      ['Reading Emails For The Budget', 'running', 'parallx.budget:1:1'],
      ['Probe Widget', 'running', 'run:s1:a:1'],
    ]);
    const ended = [...tool, e('check', 'parallx.budget', 'Reading Emails For The Budget: 6 read.', { data: { runId: 'parallx.budget:1:1', ok: true } })];
    expect(buildRuns(ended, [], [])[0].state).toBe('done');
    // Nothing is running that is not live: after a restart a run that never said how it ended is not shown as going.
    expect(buildRuns(tool, [], [])[0].state).toBe('done');
    expect(buildRuns(bg, [], [])[0].state).toBe('done');
  });
});

describe('tries at one expectation', () => {
  it('are a card each: the earlier one not done, the latest standing for the attempt as it is now', () => {
    id = 0;
    const entries = [
      e('wake', 'app', 'Daily Quote is due. Try 1.', { ...at, data: { tries: 1 } }),
      e('result', 'canvas_add_database_row', 'Database not found: 7f', { ...at, data: { tool: 'canvas_add_database_row', isError: true } }),
      e('check', 'app', 'Not done: no row was added.', at),
      e('wake', 'app', 'Daily Quote is due. Try 2.', { ...at, data: { tries: 2 } }),
      e('result', 'canvas_add_database_row', 'Added row "x" to "Quotes".', { ...at, data: { tool: 'canvas_add_database_row', capture: 'cap-2', changes: 3 } }),
      e('check', 'app', 'Done: A row was added.', at),
    ];
    const cards = buildRuns(entries, [view()], []);
    expect(cards.map((c) => [c.n, c.state, c.latest, c.attemptId, c.undoable, c.entries.length])).toEqual([
      [4, 'done', true, A, ['cap-2'], 3],
      [1, 'not-done', false, A, [], 3],
    ]);
    // While the second try runs, only its card says so and can be spoken to.
    const going = buildRuns(entries.slice(0, 5), [view({ state: 'due', running: true })], [{ attemptId: A }]);
    expect(going.map((c) => [c.state, c.canContinue])).toEqual([['running', false], ['not-done', false]]);
  });

  it('what was taken back from an earlier try is no longer offered on that try\'s card', () => {
    id = 0;
    const cards = buildRuns([
      e('wake', 'app', 'Try 1.', { ...at, data: { tries: 1 } }),
      e('result', 'fs_write_file', 'Created "a.md"', { ...at, data: { tool: 'fs_write_file', capture: 'cap-1', changes: 1 } }),
      e('wake', 'app', 'Try 2.', { ...at, data: { tries: 2 } }),
      e('result', 'fs_write_file', 'Created "b.md"', { ...at, data: { tool: 'fs_write_file', capture: 'cap-2', changes: 1 } }),
      e('note', 'owner', 'Took back what fs_write_file changed.', { attemptId: A, data: { undid: ['cap-1'], undone: 1 } }),
    ], [view()], []);
    expect(cards.map((c) => c.undoable)).toEqual([['cap-2'], []]);
  });

  it('a tool\'s own reports are steps whatever kind it gave them', () => {
    id = 0;
    const run = { data: { runId: 'ext.budget:1:1', origin: 'ext.budget' } };
    const cards = buildRuns([
      e('wake', 'ext.budget', 'Reading Emails began.', { data: { ...run.data, label: 'Reading Emails' } }),
      e('action', 'companion', 'Opened the inbox', run),
      e('thought', 'companion', 'Six look like receipts', run),
      e('note', 'ext.budget', '"Netflix": a purchase, $15.49', run),
    ], [], [{ runId: 'ext.budget:1:1' }]);
    expect(cards[0].steps.map((s) => s.text)).toEqual(['Opened the inbox', 'Six look like receipts', '"Netflix": a purchase, $15.49']);
  });
});

describe('words', () => {
  it('for a tool, a state and a due time', () => {
    expect(toolWords('canvas_add_database_row')).toBe('Add database row');
    expect(toolWords('planner.captureTask')).toBe('Capture task');
    expect(stateWords('taken-back')).toBe('Taken back');
    const now = new Date(2026, 11, 1, 12, 0, 0).getTime();
    expect(dueWords(now - 1, 'due', now)).toBe('Due');
    expect(dueWords(undefined, 'missed', now)).toBe('Missed');
    expect(dueWords(new Date(2026, 11, 1, 17, 0, 0).getTime(), 'pending', now)).toMatch(/^Today /);
    expect(dueWords(new Date(2026, 11, 2, 9, 0, 0).getTime(), 'pending', now)).toMatch(/^Tomorrow /);
    expect(dueWords(new Date(2027, 3, 22, 9, 0, 0).getTime(), 'pending', now)).toBe('142 days');
  });
});

describe('when a run happened and how long it took', () => {
  it('says the length in plain words', async () => {
    const { durationWords } = await import('../../src/services/companion/companionRuns');
    expect(durationWords(20_000)).toBe('under a minute');
    expect(durationWords(4 * 60_000 + 30_000)).toBe('4 min');
    expect(durationWords(72 * 60_000)).toBe('1 h 12 min');
    expect(durationWords(120 * 60_000)).toBe('2 h');
  });

  it('gives the day, the time, and how long it took, or how long it has been running', async () => {
    const { runWhenWords } = await import('../../src/services/companion/companionRuns');
    const start = new Date(2026, 11, 9, 5, 37).getTime();
    const done = runWhenWords({ startedAt: start, endedAt: start + 4 * 60_000, state: 'done' }, start + 60 * 60_000);
    expect(done).toMatch(/Dec.*9.*· took 4 min$/);
    const live = runWhenWords({ startedAt: start, endedAt: start + 60_000, state: 'running' }, start + 2 * 60_000);
    expect(live).toMatch(/· running for 2 min$/);
  });
});
