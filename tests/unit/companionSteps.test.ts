// companionSteps.test.ts — a run read as the AI told it: its sentences, what
// it did under each, where it had trouble and why (Companion, 2027-01-02).

import { describe, expect, it } from 'vitest';
import { buildRuns } from '../../src/services/companion/companionRuns';
import { buildStory, isQuiet, lookWords, plainName, startedBy } from '../../src/services/companion/companionSteps';
import { addressWords, errorWords, guessWords, readCallWords } from '../../src/services/toolCallWords';
// @ts-expect-error a plain-JS extension module
import { describeFetch, describeSearch } from '../../ext/web-research/call-words.js';
import { describeAddRow, describeQueryDatabase, describeReadPage } from '../../src/built-in/canvas/ai/callWords';
import type { IRecordEntry } from '../../src/services/companion/companionTypes';

const EMPTY = '[web-research] EMPTY_PAGE: the page was fetched but has no readable text (it may be drawn by a script, or be only pictures). Nothing was read from it';
const SEARCH = { icon: 'search', noun: ['search', 'searches'] };
const PAGE = { icon: 'globe', noun: ['page', 'pages'], failed: 'could not be read' };

let id = 0;
type Line = [IRecordEntry['kind'], string, string, Record<string, unknown>?];
function run(lines: Line[], origin = 'dashboard', label = '[dashboard · News brief · San Antonio, Texas]') {
  id = 0;
  const entries = ([['wake', 'app', `${label} began.`, { label }], ...lines] as Line[]).map(([kind, actor, text, data]): IRecordEntry => {
    id++;
    return { id, ts: 1_798_000_000_000 + id * 1_000, kind, actor, text, data: { origin, runId: 'run:ephemeral-1:a:1', ...data } };
  });
  return buildRuns(entries, [], [])[0];
}
const call = (tool: string, args: Record<string, unknown>, result: string, data: Record<string, unknown> = {}): Line[] => [
  ['intent', 'companion', `Use ${tool}`, { tool, args }],
  ['action', 'companion', `${tool} ${JSON.stringify(args)}`, { tool, args }],
  ['result', tool, result, { tool, isError: false, ...data }],
];

const news = (words: boolean) => run([
  ['thought', 'companion', 'I need the day first.'],
  ['said', 'companion', 'Now let me search for today’s news.'],
  ...call('webSearch', { query: 'San Antonio news' }, '{"results":[{"title":"A"}]}', words ? { words: { ...SEARCH, what: 'San Antonio news', where: '1 result' } } : {}),
  ...call('webFetch', { url: 'https://www.espn.com/nba/spurs-recap' }, EMPTY, { isError: true, ...(words ? { words: { ...PAGE, what: 'Spurs recap', where: 'espn.com', why: 'The page had no text to read.' } } : {}) }),
  ['said', 'companion', 'The ESPN fetch failed. Let me try another.'],
  ...call('dashboard_render_widget', { title: 'News brief' }, 'Delivered 3208 characters', { capture: 'c1', changes: 1, words: { noun: ['widget', 'widgets'], what: 'News brief', made: 'Updated News brief on Home', command: 'dashboard.open' } }),
]);

describe('a run as steps', () => {
  it('has the AI’s sentences as its steps, each with what it did under it', () => {
    const story = buildStory(news(true));
    expect(story.stages.map((s) => [s.text, s.count, s.trouble])).toEqual([
      ['Now let me search for today’s news.', '1 search, 1 page', true],
      ['The ESPN fetch failed. Let me try another.', '1 widget', false],
    ]);
    expect(story.stages[0].items.map((i) => [i.kind, i.what, i.where, i.why])).toEqual([
      ['thought', 'Thought', undefined, undefined],
      ['call', 'San Antonio news', '1 result', undefined],
      ['call', 'Spurs recap', 'espn.com', 'The page had no text to read.'],
    ]);
    expect(story.trouble).toBe('1 page could not be read');
  });

  it('keeps what was asked for and what came back, whole', () => {
    const bad = buildStory(news(true)).stages[0].items[2];
    expect(bad.asked).toBe('url: https://www.espn.com/nba/spurs-recap');
    expect(bad.got).toBe(EMPTY);
  });

  it('reads a run kept before tools gave words, from what was asked: never raw text as a line', () => {
    const story = buildStory(news(false));
    expect(story.stages[0].items.slice(1).map((i) => [i.what, i.where, i.why])).toEqual([
      ['San Antonio news', 'Web search', undefined],
      ['Spurs recap', 'espn.com', 'The page was fetched but has no readable text (it may be drawn by a script, or be only pictures). Nothing was read from it.'],
    ]);
    expect(story.trouble).toBe('1 step did not work');
  });

  it('says what it made while that stands, and nothing once it is taken back', () => {
    const card = news(true);
    expect(buildStory(card).made).toMatchObject([{ text: 'Updated News brief on Home', command: 'dashboard.open' }]);
    expect(buildStory({ ...card, undoable: [] }).made).toEqual([]);
  });

  it('a call still open is going while the run is, and stopped once it is over', () => {
    const open = run([['said', 'companion', 'Reading.'], ['action', 'companion', 'webFetch {}', { tool: 'webFetch', args: { url: 'https://a.com/one-page' } }]]);
    expect(buildStory({ ...open, state: 'running' }).stages[0].items[0]).toMatchObject({ running: true, what: 'One page' });
    expect(buildStory(open).stages[0].items[0].why).toBe('It was stopped before it answered.');
  });

  it('a run that said nothing still has its calls, and one that could not finish says why', () => {
    const silent = run(call('fs_read_file', { path: 'notes/a.md' }, 'text'));
    expect(buildStory(silent).stages).toMatchObject([{ text: '', count: '1 step', items: [{ what: 'notes/a.md' }] }]);
    const broken = run([['check', 'app', 'It could not finish: the model did not answer', { ok: false }]]);
    expect([broken.state, buildStory(broken).ended]).toEqual(['not-done', 'It could not finish: the model did not answer']);
  });
});

describe('whose run it is', () => {
  it('a heartbeat with nothing to do is quiet; one that found something, changed something or failed is not', () => {
    const beat = (said: string, more: Line[] = []) => run([...call('companion_expectations', {}, '23 expectation(s).'), ...more, ['said', 'companion', said]], 'heartbeat', 'The heartbeat');
    expect(isQuiet(beat('NOOP'))).toBe(true);
    expect(isQuiet(beat('NOTHING.'))).toBe(true);
    expect(isQuiet(beat('NOTE: Two pages disagree.'))).toBe(false);
    expect(lookWords(beat('NOTE: Two pages disagree.'))).toBe('Two pages disagree.');
    expect(isQuiet(beat('NOOP', call('x_y', {}, 'done', { capture: 'c', changes: 1 })))).toBe(false);
    expect(isQuiet(beat('NOOP', call('x_y', {}, 'bad', { isError: true })))).toBe(false);
    expect(startedBy(beat('NOOP'))).toBe('heartbeat');
  });
  it('names a run as he knows it, and sorts it for the filter', () => {
    expect([plainName('[dashboard · News brief · San Antonio, Texas]'), plainName('The heartbeat'), plainName('Daily Quote')]).toEqual(['News brief', 'Heartbeat', 'Daily Quote']);
    expect([startedBy(news(true)), startedBy(run([], 'subagent', 'x')), startedBy(run([], 'parallx.budget', 'x'))]).toEqual(['routines', 'helpers', 'tools']);
  });
});

describe('the words of a call', () => {
  it('are the tool’s, cleaned; a tool that breaks or says nothing gives none', () => {
    expect(readCallWords(() => ({ what: 'One\nTwo', noun: ['page', 'pages'], why: '' }), {}, { content: '' })).toEqual({ what: 'One', noun: ['page', 'pages'] });
    expect(readCallWords(() => { throw new Error('x'); }, {}, { content: '' })).toBeUndefined();
    expect(readCallWords(() => ({}), {}, { content: '' })).toBeUndefined();
  });
  it('are made from what was asked when there are none', () => {
    expect(guessWords('canvas_add_row', { databaseId: '7f0a1b2c-0000-0000', title: 'Seneca' })).toEqual({ what: 'Seneca', where: 'Add row' });
    expect(guessWords('canvas_list_templates', {})).toEqual({ what: 'List templates' });
    expect(addressWords('https://www.ksat.com/news/the-biggest-events/')).toEqual({ what: 'The biggest events', where: 'ksat.com' });
    expect(errorWords('Error: page not found')).toBe('Page not found.');
  });
  it('from the web: what was searched, the page’s title and site, and why in a sentence', () => {
    expect(describeSearch({ query: 'news' }, { content: '{"results":[{},{}]}' })).toMatchObject({ what: 'news', where: '2 results' });
    expect(describeFetch({ url: 'https://www.espn.com/nba/spurs-recap' }, { content: EMPTY, isError: true })).toMatchObject({ what: 'Spurs recap', where: 'espn.com', why: 'The page had no text to read.' });
    expect(describeFetch({ url: 'https://a.com/x' }, { content: 'y', title: 'A title', finalUrl: 'https://b.org/x' })).toMatchObject({ what: 'A title', where: 'b.org' });
  });
  it('from pages and databases: names, not ids, and a link to what was made', () => {
    const ID = '0a1b2c3d-1111-2222-3333-444455556666';
    expect(describeReadPage({ pageId: ID }, { content: `**Garden Plan** (id: ${ID})\nrest` })).toMatchObject({ what: 'Garden Plan' });
    expect(describeQueryDatabase({}, { content: `Database "Quotes" (id: ${ID}) — 212 row(s):` })).toMatchObject({ what: 'Quotes', where: '212 rows' });
    expect(describeAddRow({}, { content: `Added row "On Time" (page id: ${ID}) to "Quotes" with Author = Seneca.` })).toMatchObject({ made: 'Added On Time to Quotes', uri: `parallx://canvas/page/${ID}` });
  });
});
