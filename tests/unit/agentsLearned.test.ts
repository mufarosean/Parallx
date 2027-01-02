// @vitest-environment jsdom
// agentsLearned.test.ts — Learned: one dated list of all it knows, Forget in
// the menu of the line in use, and what Forget means for each kind.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { learnedDay, learnedMenu, mountLearned, readLearned, type ILearnedPage } from '../../src/built-in/agents/agentsLearned';
import { svc, type ParallxApi } from '../../src/built-in/agents/agentsServices';
import { CompanionLearning, LEFT_ALONE_MS } from '../../src/services/companion/companionLearning';

vi.mock('../../src/api/notificationService.js', async (real) => ({ ...(await real<object>()), showConfirmModal: async () => true }));

const DAY = 86_400_000;
const NOW = new Date(2027, 0, 2, 12, 0, 0).getTime();

/** The two tables the learning reads, by the queries it makes. */
function memoryDb(seen: { key: string; at: number; objective: string; tool: string | null }[], said: { about: string; verdict: string; closed_at: number; text: string }[]) {
  const kept = new Map<string, string>();
  const db = {
    isOpen: true,
    run: async (sql: string, p: unknown[] = []) => { if (/FROM companion_kept/.test(sql)) p.forEach((n) => kept.delete(String(n))); if (/FROM companion_observations WHERE key/.test(sql)) seen.splice(0, seen.length, ...seen.filter((s) => s.key !== p[0])); return {}; },
    get: async (_sql: string, p: unknown[] = []) => said.filter((s) => s.about === p[0]).sort((a, b) => b.closed_at - a.closed_at)[0] ?? null,
    all: async (sql: string, p: unknown[] = []) => (/companion_kept/.test(sql) ? [...kept].filter(([n]) => n.startsWith(String(p[1]))).map(([name, value]) => ({ name, value }))
      : /companion_notices/.test(sql) ? [...said].sort((a, b) => b.closed_at - a.closed_at) : /WHERE key = /.test(sql) ? seen.filter((s) => s.key === p[0]).sort((a, b) => a.at - b.at) : seen.filter((s) => s.at >= Number(p[0])).sort((a, b) => a.at - b.at)),
  };
  let now = NOW;
  const learning = new CompanionLearning({ now: () => now, database: () => db as never, kept: async (n) => kept.get(n), keep: async (n, v) => { kept.set(n, v); } });
  return { learning, kept, at: (t: number) => { now = t; } };
}
const cards = (days: number[]) => days.map((d) => ({ key: 'cards', at: NOW - d * DAY, objective: 'Review the cards', tool: 'Flashcards' }));
const notNow = (days: number[]) => days.map((d) => ({ about: 'brief', verdict: 'not-now', closed_at: NOW - d * DAY, text: 'The brief is late.' }));

describe('what it has learned, and when', () => {
  it('a usual time was learned on the day it had been seen often enough, and keeps that day as the weeks go on', async () => {
    const w = memoryDb(cards([20, 18, 15, 10, 5, 1]), []);
    expect((await w.learning.listHabits())[0]).toMatchObject({ used: true, usedSince: NOW - 10 * DAY });
    w.at(NOW + 6 * DAY); // the first days have left the weeks looked back over
    expect((await w.learning.listHabits())[0]).toMatchObject({ used: true, usedSince: NOW - 10 * DAY });
    await w.learning.forget('cards');
    expect(await w.learning.listHabits()).toEqual([]);
  });

  it('a habit of months is dated by its first days, not by the weeks looked back over', async () => {
    const w = memoryDb(cards([80, 79, 78, 77, 20, 15, 10, 5, 1]), []);
    expect((await w.learning.listHabits())[0]).toMatchObject({ seen: 5, usedSince: NOW - 77 * DAY });
  });

  it('what it stays quiet about: a Stop for good, three Not Nows for a week; let speak again, neither holds it back', async () => {
    const w = memoryDb([], notNow([1, 2, 3]));
    w.kept.set('stop:garden', String(NOW - 9 * DAY)); w.kept.set('looked:garden', 'due:1');
    w.kept.set('stop:routine:wf-1#abc123', String(NOW)); // on what one run said: the routine is still told of
    expect(await w.learning.listQuiet()).toEqual([
      { about: 'brief', since: NOW - DAY, until: NOW - DAY + LEFT_ALONE_MS, words: 'The brief is late.' }, { about: 'garden', since: NOW - 9 * DAY },
    ]);
    expect((await w.learning.weigh('brief', [], await w.learning.listVerdicts())).wait).toBe(true);
    await w.learning.speakAgain('brief'); await w.learning.speakAgain('garden');
    expect(await w.learning.listQuiet()).toEqual([]);
    expect([w.kept.has('stop:garden'), w.kept.has('looked:garden')]).toEqual([false, false]); // looked at again, due when it was
    const after = await w.learning.listVerdicts();
    expect(after[0]).toMatchObject({ notNow: 3, notNowRunning: 0 });
    expect((await w.learning.weigh('brief', [], after)).wait).toBe(false);
  });

  it('says the day in a word or two', () => {
    expect([NOW, NOW - DAY, NOW - 5 * DAY, NOW - 420 * DAY, undefined].map((t) => learnedDay(t, NOW))).toEqual(['Today', 'Yesterday', 'Dec 28', 'Nov 2025', '']);
  });
});

describe('the page', () => {
  let page: ILearnedPage | undefined; let saved: Partial<typeof svc>;
  const calls: [string, unknown][] = [];
  let refuses = '';
  let beliefs = [{ id: 'b1', content: 'Studies in the evening.', confidence: 0.8, since: NOW - DAY }];
  const world = memoryDb(cards([20, 18, 15, 10]), notNow([1, 2, 3]));
  const companion = {
    noticing: { learning: world.learning, onDidChangeNotices: () => ({ dispose: () => undefined }) },
    onDidChangeExpectations: () => ({ dispose: () => undefined }), onDidChangeRecord: () => ({ dispose: () => undefined }),
    listExpectations: async () => [{ id: 'brief', objective: 'Morning Brief' }],
  };
  const api = {
    services: { has: () => true, get: () => companion },
    window: { showErrorMessage: async (m: string) => { calls.push(['told', m]); } },
    commands: {
      executeCommand: async (id: string, arg?: unknown) => {
        if (id === refuses) { calls.push([id, arg]); return false; }
        if (id === 'parallx.mind.status') return { available: true, beliefs };
        if (id === 'parallx.memory.lessons') return { lessons: [{ slug: 'week', description: 'The week starts on Monday', sources: [{ date: '2026-12-28' }] }, { slug: 'old', description: 'An old note', sources: [] }] };
        if (id === 'agents.learned.menu') { learnedMenu(arg); return; }
        calls.push([id, arg]);
        if (id === 'parallx.mind.forget') beliefs = [];
        return true;
      },
    },
  } as unknown as ParallxApi;
  const settle = async () => { for (let i = 0; i < 12; i++) await vi.advanceTimersByTimeAsync(30); };
  const rows = () => [...document.querySelectorAll('.agents-learned__row')].map((r) => [r.querySelector('.agents-learned__day')!.textContent, r.querySelector('.agents-learned__text')!.textContent]);
  const menu = () => [...document.querySelectorAll('.context-menu-item-label')].map((e) => e.textContent);
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW }); document.body.innerHTML = ''; calls.length = 0; saved = { ...svc };
    svc.patterns = { list: () => [{ id: 'p1', label: 'Page tidy helper', approvedAt: new Date(NOW - 14 * DAY).toISOString(), matchCount: 1 }], revoke: async (id: string) => { calls.push(['revoke', id]); return true; } } as never;
  });
  afterEach(() => { page?.dispose(); page = undefined; vi.useRealTimers(); for (const k of Object.keys(svc) as (keyof typeof svc)[]) delete svc[k]; Object.assign(svc, saved); });

  it('is one list, the newest first, what has no day last, each in a sentence', async () => {
    page = mountLearned(document.body, api); await settle();
    expect(rows().map((r) => r[1]!.replace(/by .*M$/, 'by T'))).toEqual(ORDER);
    expect(rows().at(-1)).toEqual(['', 'An old note']);
    expect(document.querySelectorAll('.agents-learned__row button')).toHaveLength(6);
    expect(document.body.textContent).not.toContain('Forget');
  });

  it('Forget is in the menu, a note has its file there too, and the focus goes to the line that took its place', async () => {
    page = mountLearned(document.body, api); await settle();
    learnedMenu('lesson:week'); expect(menu()).toEqual(['Open File', 'Archive', 'Forget']);
    document.querySelectorAll('.context-menu').forEach((m) => m.remove());
    const first = document.querySelector<HTMLElement>('.agents-learned__row button')!; first.focus();
    learnedMenu('belief:b1'); expect(menu()).toEqual(['Forget']);
    document.querySelector<HTMLElement>('.context-menu-item')!.click(); await settle();
    expect(document.activeElement?.closest('.agents-learned__row')?.textContent).toContain('Morning Brief');
    expect(calls).toContainEqual(['parallx.mind.forget', { id: 'b1' }]);
    expect(rows().map((r) => r[1])).not.toContain('Studies in the evening');
  });

  it('Forget All asks first, then does for each what its own Forget does, and archives the notes', async () => {
    page = mountLearned(document.body, api); await settle();
    page.choices().find((c) => c.id === 'forgetAll')!.run!(); await settle();
    expect(calls.map((c) => c[0]).sort()).toEqual(['companion.forgetLearned', 'companion.speakAgain', 'parallx.memory.archiveLesson', 'parallx.memory.archiveLesson', 'revoke']);
  });

  it('what could not be forgotten is said, and its line stays', async () => {
    refuses = 'parallx.memory.lessonWrong';
    page = mountLearned(document.body, api); await settle();
    learnedMenu('lesson:week'); document.querySelectorAll<HTMLElement>('.context-menu-item')[2].click(); await settle();
    refuses = '';
    expect(calls).toContainEqual(['told', 'Could not forget "The week starts on Monday".']);
    expect(rows().map((r) => r[1])).toContain('The week starts on Monday');
  });

  it('a part that cannot be read leaves the others', async () => {
    const broken = { ...api, commands: { executeCommand: async (id: string, a?: unknown) => { if (id === 'parallx.mind.status') throw new Error('off'); return (api.commands as unknown as { executeCommand(i: string, a?: unknown): Promise<unknown> }).executeCommand(id, a); } } } as unknown as ParallxApi;
    expect((await readLearned(broken)).items.length).toBeGreaterThan(3);
  });
});
const ORDER = ['Studies in the evening', 'Morning Brief, quiet until Jan 8', 'The week starts on Monday', 'Review the cards, usually by T', 'Page tidy helper, starts without asking', 'An old note'];
