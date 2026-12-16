/**
 * A routine that runs as the app starts, before Ollama answers, waits for its
 * model instead of failing with "No active model selected"; the model he
 * chose is not forgotten while Ollama is still starting.
 */
import { describe, it, expect, vi } from 'vitest';
import { LanguageModelsService } from '../../src/services/languageModelsService';
import type { IChatResponseChunk } from '../../src/services/chatTypes';

const MODEL = 'qwen3.8:27b';
const OTHER = 'llama3:8b';
const model = (id: string) => ({ id, displayName: id, family: 'x', parameterSize: '27B', quantization: '', contextLength: 0, capabilities: ['completion'] });

/** Ollama that does not answer until `up()`. */
function slowOllama() {
  let isUp = false;
  const sent: string[] = [];
  return {
    up: () => { isUp = true; },
    sent,
    p: {
      id: 'ollama', displayName: 'Ollama', local: true,
      listModels: vi.fn(async () => { if (!isUp) throw new Error('connect ECONNREFUSED'); return [model(OTHER), model(MODEL)]; }),
      getModelInfo: async (id: string) => model(id),
      checkAvailability: async () => ({ available: isUp }),
      sendChatRequest: (m: string) => (async function* () { sent.push(m); yield { content: 'ok', done: true } as IChatResponseChunk; })(),
    } as any,
  };
}
function storage(active?: string) {
  const m = new Map<string, string>(active ? [['languageModels.activeModelId', active]] : []);
  return { m, s: { get: async (k: string) => m.get(k), set: async (k: string, v: string) => { m.set(k, v); }, delete: async (k: string) => { m.delete(k); } } as any };
}
async function collect(it: AsyncIterable<IChatResponseChunk>): Promise<string> { let s = ''; for await (const c of it) s += c.content; return s; }
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('a model at startup, before Ollama answers', () => {
  it('the chosen model is kept, not cleared, while Ollama has not answered', async () => {
    const lms = new LanguageModelsService();
    const st = storage(MODEL);
    await lms.setStorage(st.s);
    const o = slowOllama();
    lms.registerProvider(o.p);
    for (let i = 0; i < 5; i++) await settle();
    expect(o.p.listModels).toHaveBeenCalled();
    expect(st.m.get('languageModels.activeModelId')).toBe(MODEL);
    expect(lms.getActiveModel()).toBe(MODEL);
  });

  it('a background run waits for the model and then runs on the chosen one', async () => {
    vi.useFakeTimers();
    try {
      const lms = new LanguageModelsService();
      await lms.setStorage(storage(MODEL).s);
      const o = slowOllama();
      lms.registerProvider(o.p);
      const run = collect(lms.sendChatRequest([{ role: 'user', content: 'quote' }], { engine: { runId: 'routine-1' } } as never));
      await vi.advanceTimersByTimeAsync(20_000);
      expect(o.sent).toEqual([]);
      o.up();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await run).toBe('ok');
      expect(o.sent).toEqual([MODEL]);
    } finally { vi.useRealTimers(); }
  });

  it('still fails, and says why, when no model comes', async () => {
    vi.useFakeTimers();
    try {
      const lms = new LanguageModelsService();
      lms.registerProvider(slowOllama().p);
      const run = collect(lms.sendChatRequest([{ role: 'user', content: 'x' }], { engine: { runId: 'routine-2' } } as never)).catch((e: Error) => e.message);
      await vi.advanceTimersByTimeAsync(200_000);
      expect(await run).toMatch(/No active model selected/);
    } finally { vi.useRealTimers(); }
  });
});
