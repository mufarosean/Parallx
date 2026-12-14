// @vitest-environment jsdom
// studyNoToolNames.test.ts — Study finds the tool that takes cards, and the
// tool that makes quizzes, through the core's progress point, and names
// neither (CLAUDE.md, the first principle). Through the generated main.js.

import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { studyHarness, type Study } from './fixtures/studyDoor';

const NAMES = ['__testables', 'stSubjectsReset', 'registerProgress', 'stProgressReset', 'stCardsTaker', 'stCardItem', 'stPlanWorksNow', 'stProgressListed'];
let live: Study | null = null;
afterEach(() => { live?.stProgressReset(); live?.stSubjectsReset(); live = null; });

const provider = (more: Record<string, unknown>) => ({ id: `p.${Math.random()}`, displayName: 'Things', toolId: 't', words: {}, groups: async () => [], onDidChange: () => ({ dispose() {} }), ...more });

/** Study with these providers in the registry the core hands out. */
async function withProviders(list: unknown[]) {
  const h = studyHarness(NAMES);
  live = h.S;
  h.api.commands = { executeCommand: async (id: string) => (id === 'progress.getRegistry' ? { list: () => list, onDidChange: () => ({ dispose() {} }), register: () => ({ dispose() {} }) } : undefined), getCommands: async () => ['flashcards.addCards', 'worksheet.newCoverageQuizzes'] };
  h.S.registerProgress({ subscriptions: [] });
  await new Promise((r) => setTimeout(r, 0));
  return h;
}

describe('Study names no other tool', () => {
  it('its bundle holds neither command it used to call by name', () => {
    const bundle = readFileSync(join(__dirname, '../../ext/study/main.js'), 'utf8');
    expect(bundle).not.toContain('flashcards.addCards');
    expect(bundle).not.toContain('worksheet.newCoverageQuizzes');
  });

  it('neither Study nor Flashcards reaches a calendar tool by its name: their day badges go through the core\'s calendar point', () => {
    for (const ext of ['study', 'flashcards']) {
      const bundle = readFileSync(join(__dirname, `../../ext/${ext}/main.js`), 'utf8');
      expect(bundle).not.toMatch(/['"`]planner\.[A-Za-z]+['"`]/);
      expect(bundle).toContain('registerDayLoadProvider');
      expect(bundle).toContain("'calendar.getRegistry'");
    }
  });

  it('the tool that takes cards is the first provider that holds cards and takes new items, under its own name', async () => {
    const takes = provider({ workKinds: ['cards'], addItems: async () => 0, addLabel: 'Card Box' });
    const h = await withProviders([
      provider({ workKinds: ['cards'] }), // holds cards, takes none
      provider({ workKinds: ['problems'], addItems: async () => 0, addLabel: 'Problem Bank' }), // takes items, of another kind
      takes,
    ]);
    expect(h.S.stCardsTaker()).toEqual({ provider: takes, label: 'Card Box' });
  });

  it('with no such provider there is none, whatever commands exist', async () => {
    const h = await withProviders([provider({ workKinds: ['cards'] })]);
    expect(h.S.stCardsTaker()).toBeNull();
  });

  it('a taker with no name of its own goes by its kind of item', async () => {
    const h = await withProviders([provider({ displayName: 'Cards', workKinds: ['cards'], addItems: async () => 0 })]);
    expect(h.S.stCardsTaker().label).toBe('Cards');
  });

  it('a card is handed over as what is asked and its answer, with what else Study knows of it', async () => {
    const h = await withProviders([]);
    expect(h.S.stCardItem({ front: 'What is a tail factor?', back: 'Development beyond the triangle.', tags: ['study', 'study:c:4'], sourcePage: 12 }))
      .toEqual({ prompt: 'What is a tail factor?', answer: 'Development beyond the triangle.', tags: ['study', 'study:c:4'], sourcePage: 12 });
  });

  it('Quizzes is a phase\'s work only while some tool says it holds quizzes', async () => {
    let h = await withProviders([provider({ workKinds: ['problems'] })]);
    expect(await h.S.stPlanWorksNow()).not.toContain('Quizzes');
    h.S.stProgressReset();
    h = await withProviders([provider({ workKinds: ['problems', 'quiz'] })]);
    expect(await h.S.stPlanWorksNow()).toContain('Quizzes');
  });
});
