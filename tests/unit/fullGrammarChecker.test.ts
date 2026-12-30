// The fuller grammar checker: what is shown of its findings, how it joins the small one,
// and how it is fetched and kept.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FullChecker, fullIssues, joinIssues, type FullMatch } from '../../src/services/writing/fullChecker';
import { GrammarChecker } from '../../src/services/writing/grammarChecker';
import { mixedUp } from '../../src/services/writing/mixedUpWords';

const m = (over: Partial<FullMatch>): FullMatch => ({ from: 0, to: 4, rule: 'YOUR', type: 'misspelling', category: 'GRAMMAR', why: 'Did you mean this?', fixes: ['You’re'], ...over });

describe('what is shown', () => {
  it('leaves out taste, hyphens, commas, what has no answer, and rules turned off', () => {
    const text = 'Your going to need it.';
    expect(fullIssues(text, [m({})])).toEqual([{ from: 0, to: 4, rule: 'YOUR', text: 'Your', changes: ['You’re'], why: 'Did you mean this?' }]);
    expect(fullIssues(text, [m({ why: 'Use “an” before a vowel sound, e.g. ‘an article’, ‘an hour’.' })])[0]!.why).toBe('Use “an” before a vowel sound.');
    for (const over of [{ type: 'style' }, { category: 'CASING' }, { rule: 'EN_COMPOUNDS_MULTI_STEP' }, { rule: 'COMMA_COMPOUND_SENTENCE_2' }, { fixes: [] }, { fixes: ['Your'] }]) expect(fullIssues(text, [m(over)])).toEqual([]);
    expect(fullIssues(text, [m({})], new Set(['YOUR']))).toEqual([]);
  });
  it('one mark on the same words, the fuller checker\'s', () => {
    const issue = (from: number, to: number, rule: string) => ({ from, to, rule, text: '', changes: ['x'], why: '' });
    expect(joinIssues([issue(5, 9, 'A')], [issue(0, 6, 'B'), issue(10, 12, 'C')]).map((i) => i.rule)).toEqual(['A', 'C']);
  });
});

describe('words people mix up', () => {
  it.each([
    ['I think your right about the tail.', 'you’re'], ['There going to refit it.', 'They’re'], ['I put the file over their.', 'there'], ['One of my friends are coming.', 'is'],
    ['Each of the methods have a weakness.', 'has'], ['The room was quite and dark.', 'quiet'], ['Let us take a brake at noon.', 'break'], ['What you think about this?', 'What do'],
  ])('%s', (text, change) => { const [i, more] = mixedUp(text); expect([i?.changes[0], more]).toEqual([change, undefined]); expect(text.slice(i!.from, i!.to)).toBe(i!.text); });
  it.each([
    'Keep your right arm still.', 'Your correct answer to that is on page 2.', 'There going was slow.', 'Is it their idea?', 'It is over their heads.', 'One of my friends who are coming is late.',
    'Do each of the methods have a weakness?', 'It was quite and entirely wrong.', 'The car has a brake light.', 'What you think is up to you.', 'What you need is a break.', 'I know how you feel, but is it right?',
  ])('leaves alone: %s', (text) => expect(mixedUp(text)).toEqual([]));
});

describe('asking', () => {
  const bridge = (over = {}) => ({ status: vi.fn(async () => ({ ready: true, bytes: 0, settingUp: false })), setUp: vi.fn(async () => ({ ok: true })), cancel: vi.fn(), onProgress: () => () => { /* none */ }, check: vi.fn(async ({ texts }: { texts: readonly string[] }) => ({ ok: true, matches: texts.map(() => [m({})]) })), ...over });
  const worker = () => { const w = { onmessage: null as any, terminate() { /* none */ }, postMessage(q: any) { queueMicrotask(() => w.onmessage({ data: { id: q.id, issues: q.texts.map(() => []) } })); } }; return w as unknown as Worker; };
  it('works alone until it is set up, and pages are checked again when it is', async () => {
    let ready = false; const b = bridge({ status: vi.fn(async () => ({ ready, bytes: 9, settingUp: false })), setUp: vi.fn(async () => { ready = true; return { ok: true }; }) });
    const full = new FullChecker(() => b as never), c = new GrammarChecker(worker, full), again = vi.fn(() => c.forget()); full.onDidSetUp(again);
    expect(await c.check(['Your going.'], [])).toEqual([[]]); expect(b.check).not.toHaveBeenCalled();
    await full.setUp(); expect(again).toHaveBeenCalledTimes(1);
    expect((await c.check(['Your going.'], []))[0]!.map((i) => i.rule)).toEqual(['YOUR']); c.dispose();
  });
  it('one that does not answer costs nothing but its own findings', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => { /* said */ });
    const c = new GrammarChecker(worker, new FullChecker(() => bridge({ check: async () => ({ ok: false, error: 'gone' }) }) as never));
    expect(await c.check(['We put it over their.'], [])).toMatchObject([[{ rule: 'OWN_THEIR_THERE' }]]); c.dispose(); vi.restoreAllMocks();
  });
});

describe('fetching it', () => {
  const { setupLanguageTool, JAVA, PROGRAM } = createRequire(import.meta.url)('../../electron/languageTool.cjs');
  const homes: string[] = []; afterEach(() => { for (const h of homes.splice(0)) rmSync(h, { recursive: true, force: true }); });
  const open = (fetch: unknown, isSealed = () => false) => { const appRoot = mkdtempSync(path.join(tmpdir(), 'lt-')); homes.push(appRoot); const h = new Map<string, any>(); const said: any[] = [];
    setupLanguageTool({ handle: (c: string, f: unknown) => h.set(c, f) }, { appRoot, fetch, isSealed, platform: 'win32-x64', getMainWindow: () => ({ isDestroyed: () => false, webContents: { send: (_c: string, p: unknown) => said.push(p) } }) }); return { h, said, home: path.join(appRoot, 'data', 'grammar') }; };
  it('is offered with its whole size, brings its own Java, and comes from two places over https', async () => {
    const { h } = open(null); expect(await h.get('grammar:status')()).toEqual({ ready: false, bytes: PROGRAM.bytes + JAVA['win32-x64'].bytes, settingUp: false });
    expect([PROGRAM.url, JAVA['win32-x64'].url].map((u) => new URL(u).origin)).toEqual(['https://languagetool.org', 'https://github.com']);
    expect((await h.get('grammar:check')(null, { texts: ['a'] })).ok).toBe(false);
  });
  it('a file that is not the one asked for is not kept', async () => {
    const { h, said, home } = open(async () => new Response(Buffer.from('something else')));
    const r = await h.get('grammar:setUp')(); expect(r).toMatchObject({ ok: false, error: expect.stringContaining('not kept') }); expect(createHash('sha256').update('something else').digest('hex')).not.toBe(PROGRAM.sha256);
    expect(readdirSync(home)).toEqual([]); expect(said.at(-1)).toMatchObject({ done: true, error: expect.any(String) });
  });
  it('a sealed workspace fetches nothing', async () => { const fetch = vi.fn(); const { h, home } = open(fetch, () => true); expect((await h.get('grammar:setUp')()).ok).toBe(false); expect(fetch).not.toHaveBeenCalled(); expect(existsSync(home)).toBe(false); });
});
