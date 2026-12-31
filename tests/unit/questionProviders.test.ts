// questionProviders.test.ts — the core's question-provider seam.
//
// The registry (register, list, replace, dispose, onDidChange), the core
// command that hands the live registry to extensions, and the pure
// row-to-item mapper of Flashcards (through __testables).

import { describe, it, expect, vi } from 'vitest';
import {
  registerQuestionProvider, listQuestionProviders, onDidChangeQuestionProviders,
  questionProviderRegistry, type IQuestionProvider,
} from '../../src/services/questionProviders.js';
import { questionsGetRegistry } from '../../src/commands/questionCommands.js';
import { ALL_BUILTIN_COMMANDS } from '../../src/commands/structuralCommands.js';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/flashcards/main.js';

const { fcQuestionItemFromCard } = __testables;

function provider(id: string, extra: Partial<IQuestionProvider> = {}): IQuestionProvider {
  return { id, displayName: id, toolId: 'test.tool', list: async () => [], ...extra };
}

describe('question provider registry', () => {
  it('registers, lists and disposes', () => {
    const d = registerQuestionProvider(provider('a.one'));
    expect(listQuestionProviders().map((p) => p.id)).toContain('a.one');
    d.dispose();
    expect(listQuestionProviders().map((p) => p.id)).not.toContain('a.one');
  });

  it('fires onDidChange on register and on dispose', () => {
    const fn = vi.fn();
    const sub = onDidChangeQuestionProviders(fn);
    const d = registerQuestionProvider(provider('a.two'));
    expect(fn).toHaveBeenCalledTimes(1);
    d.dispose();
    expect(fn).toHaveBeenCalledTimes(2);
    d.dispose();
    expect(fn).toHaveBeenCalledTimes(2);
    sub.dispose();
  });

  it('replaces a provider registered under the same id, with a warning, and keeps the replacement when the old one is disposed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const first = provider('a.three', { displayName: 'first' });
    const second = provider('a.three', { displayName: 'second' });
    const d1 = registerQuestionProvider(first);
    const d2 = registerQuestionProvider(second);
    expect(warn).toHaveBeenCalledOnce();
    expect(listQuestionProviders().filter((p) => p.id === 'a.three')).toEqual([second]);
    d1.dispose();
    expect(listQuestionProviders().filter((p) => p.id === 'a.three')).toEqual([second]);
    d2.dispose();
    expect(listQuestionProviders().some((p) => p.id === 'a.three')).toBe(false);
    warn.mockRestore();
  });

  it('refuses a provider without an id or a list()', () => {
    expect(() => registerQuestionProvider({ displayName: 'x', toolId: 't', list: async () => [] } as never)).toThrow();
    expect(() => registerQuestionProvider({ id: 'a.four', displayName: 'x', toolId: 't' } as never)).toThrow();
  });
});

describe('questions.getRegistry', () => {
  it('is a core command', () => {
    const cmd = ALL_BUILTIN_COMMANDS.find((c) => c.id === 'questions.getRegistry');
    expect(cmd).toBe(questionsGetRegistry);
  });

  it('returns the live registry', async () => {
    const ctx = { getService: () => undefined, workbench: {}, origin: 'ext:test' as const };
    const registry = await questionsGetRegistry.handler(ctx) as typeof questionProviderRegistry;
    expect(registry).toBe(questionProviderRegistry);
    const fn = vi.fn();
    const sub = registry.onDidChange(fn);
    const d = registry.register(provider('b.one'));
    expect(fn).toHaveBeenCalledOnce();
    expect(listQuestionProviders().map((p) => p.id)).toContain('b.one');
    expect(registry.list().map((p) => p.id)).toContain('b.one');
    d.dispose();
    sub.dispose();
  });
});

describe('Flashcards provider mapping', () => {
  it('maps a card to an essay item with its rubric, tags and source', () => {
    const item = fcQuestionItemFromCard({
      id: 42, front: 'Describe the chain ladder.', back: 'Development factors…',
      rubric: [{ text: 'Age-to-age factors', required: true }, { text: 'Tail', required: false }],
      tags: 'study, study:c:9', sourceLabel: 'notes.pdf', sourceUri: 'file:///notes.pdf', sourcePage: 4,
      sourceExcerpt: 'The chain ladder…',
    }, 'Exam 7');
    expect(item).toEqual({
      ref: '42', question: 'Describe the chain ladder.', answer: 'Development factors…', kind: 'essay',
      rubric: [{ text: 'Age-to-age factors', required: true }, { text: 'Tail', required: false }],
      tags: ['study', 'study:c:9'], label: 'Exam 7', source: 'notes.pdf', sourceUri: 'file:///notes.pdf', sourcePage: 4,
      sourceExcerpt: 'The chain ladder…',
    });
  });

  it('leaves the page out when the card has none and takes a JSON rubric', () => {
    const item = fcQuestionItemFromCard({ id: 1, front: 'F', back: 'B', rubric: '[{"text":"a"}]', tags: '', sourcePage: 0 });
    expect(item.sourcePage).toBeUndefined();
    expect(item.rubric).toEqual([{ text: 'a', required: true }]);
    expect(item.tags).toEqual([]);
    expect(item.label).toBe('');
  });
});
