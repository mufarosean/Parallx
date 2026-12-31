// ollamaContextSizes.ts: the size a model runs at with none picked, and how it is learned.
import { describe, it, expect, vi } from 'vitest';
import { OllamaContextSizes, AUTO_MAX_CONTEXT } from '../../src/built-in/chat/providers/ollamaContextSizes.js';
import { ChatDataService } from '../../src/built-in/chat/data/chatDataService.js';
// @ts-expect-error: a JS module with no types
import { __testables } from '../../ext/creations-ai/main.js';

const K = 1024;
const sizes = (freeMiB?: number) => {
  const s = new OllamaContextSizes();
  const read = vi.fn(async () => (freeMiB === undefined ? undefined : { freeMiB }));
  s.setCardReader(read);
  return { s, read };
};

describe('the size a model runs at with none picked', () => {
  it('is the loaded size, then what fits the card, then its own length capped; a size once picked is not the default', () => {
    const { s } = sizes();
    expect(s.sizeFor('m', 0, undefined)).toBe(0);
    expect(s.sizeFor('m', 0, 262144)).toBe(AUTO_MAX_CONTEXT);
    expect(s.sizeFor('m', 0, 32768)).toBe(32768);
    s.noteNamed('m', 131072); s.noteNamed('m', 2048);
    expect(s.sizeFor('m', 0, 262144)).toBe(AUTO_MAX_CONTEXT);
    expect(s.sizeForUnnamed('m', 0, 262144)).toBe(131072);
    expect(s.sizeForUnnamed('new', 0, undefined)).toBe(AUTO_MAX_CONTEXT);
    s.learnFit('m', 98304);
    expect(s.sizeFor('m', 0, 262144)).toBe(98304);
    expect(s.sizeFor('m', 40960, 262144)).toBe(40960);
  });

  it('a load at 256K with room left on the card becomes the default, and is told once', async () => {
    const { s, read } = sizes(1277); // Qwen4 at 256K on the owner's card, 2026-12-31
    s.restoreFits({ m: 65536 });
    const learned: number[] = [];
    s.onDidLearnFit((f) => learned.push(f.numCtx));
    await s.noteLoad({ modelId: 'm', where: 'gpu', contextLength: 256 * K });
    await s.noteLoad({ modelId: 'm', where: 'gpu', contextLength: 256 * K });
    expect(learned).toEqual([256 * K]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(s.sizeFor('m', 0, 1048576)).toBe(256 * K);
    // A smaller size picked afterwards does not shrink the default.
    await s.noteLoad({ modelId: 'm', where: 'gpu', contextLength: 32 * K });
    expect(s.sizeFor('m', 0, 1048576)).toBe(256 * K);
  });

  it('a load Ollama calls "on the card" is not learned when the card is full, or cannot be read', async () => {
    for (const free of [120, undefined]) {
      const { s } = sizes(free);
      s.restoreFits({ m: 65536 });
      await s.noteLoad({ modelId: 'm', where: 'gpu', contextLength: 128 * K });
      expect(s.sizeFor('m', 0, 262144)).toBe(65536);
    }
  });

  it('watching a load does not learn a large size without the card being read', () => {
    const { s } = sizes(100);
    s.noteWatched('m', 131072, 131072);
    expect(s.sizeFor('m', 0, 262144)).toBe(AUTO_MAX_CONTEXT);
    s.noteWatched('m', 65536, 22528); // it spilled
    expect(s.sizeFor('m', 0, 262144)).toBe(22528);
  });

  it('a picked size that did not fit is not the default afterwards', async () => {
    const { s } = sizes(100);
    s.noteNamed('m', 131072);
    await s.noteLoad({ modelId: 'm', where: 'partial', contextLength: 131072 });
    await s.noteLoad({ modelId: 'm', where: 'gpu', contextLength: 131072 });
    expect(s.sizeFor('m', 0, 262144)).toBe(AUTO_MAX_CONTEXT);
  });

  it('a default that no longer fits goes back to the safe size', async () => {
    const { s } = sizes(2000);
    s.restoreFits({ m: 256 * K });
    await s.noteLoad({ modelId: 'm', where: 'partial', contextLength: 256 * K });
    expect(s.sizeFor('m', 0, 262144)).toBe(AUTO_MAX_CONTEXT);
  });
});

describe('everyone reads that one size', () => {
  it('the context meter shows the size the model runs at, not the length it could have', async () => {
    let known = false;
    const service = Object.create(ChatDataService.prototype) as ChatDataService;
    Object.assign(service, { _d: {
      languageModelsService: { getActiveModel: () => 'm' },
      ollamaProvider: {
        getCachedContextLength: () => (known ? 65536 : 0),
        getModelContextLength: async () => { known = true; return 262144; },
      },
    } });
    expect(await service.getContextLength()).toBe(65536);
    expect(service.getModelContextLength()).toBe(65536);
  });

  it('a Creations thread on Auto takes the same size, so the two never reload the model', () => {
    const { resolveContextWindow } = __testables;
    expect(resolveContextWindow({ override: null, settingsDefault: 0, runsAt: 262144, modelLength: 1048576 })).toBe(262144);
    expect(resolveContextWindow({ override: 16384, settingsDefault: 0, runsAt: 262144, modelLength: 1048576 })).toBe(16384);
  });
});
