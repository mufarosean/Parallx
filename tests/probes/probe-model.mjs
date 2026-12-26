// probe-model.mjs — a model for probes, put behind the app as a provider of
// its own: `reply(messages, options)` runs here, in the probe, and its text is
// the answer. For a script, or for a real small model the probe holds.

import path from 'node:path';

export async function installModel(page, reply, { name = 'Probe Model' } = {}) {
  await page.exposeFunction('__probeReply', async (messages, options) => String(await reply(messages, options) ?? ''));
  return page.evaluate((name) => {
    const svc = window.__parallx_workbench__._services.get({ id: 'ILanguageModelsService' });
    const info = { id: 'probe-model', displayName: name, family: 'probe', parameterSize: '4B', quantization: 'none', contextLength: 32768, capabilities: ['completion', 'tools'] };
    svc.registerProvider({
      id: 'probe', displayName: 'Probe', local: true,
      async listModels() { return [info]; }, async checkAvailability() { return { available: true }; }, async getModelInfo() { return info; },
      async *sendChatRequest(_id, messages, options, signal) {
        const given = await window.__probeReply(messages.map((m) => ({ role: m.role, content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '') })), { format: options?.format ?? null, temperature: options?.temperature ?? 0, tools: (options?.tools ?? []).map((t) => t.function?.name ?? t.name) });
        const call = /(?:^|\n)CALL (\S+) (.*)$/s.exec(given); // a reply that uses a tool: "CALL name {json}", after what it says first
        if (!signal?.aborted) yield call ? { content: given.slice(0, call.index), done: false, toolCalls: [{ function: { name: call[1], arguments: JSON.parse(call[2]) } }] } : { content: given, done: false };
        yield { content: '', done: true };
      },
    });
    svc.setActiveModel?.('probe-model');
  }, name);
}

/** A real model on the processor: LLAMA=folder of node-llama-cpp, GGUF=file. Null when none is given. */
export async function localModel() {
  if (!process.env.LLAMA) return null;
  const { getLlama, LlamaChatSession } = await import(path.join(process.env.LLAMA, 'node_modules/node-llama-cpp/dist/index.js'));
  const llama = await getLlama({ gpu: false, build: 'never', logLevel: 'error' }), model = await llama.loadModel({ modelPath: process.env.GGUF });
  const seq = (await model.createContext({ contextSize: 10_240, threads: 4 })).getSequence(), grammars = new Map();
  return async (messages, { format, temperature = 0 }) => {
    const key = JSON.stringify(format); if (format && !grammars.has(key)) grammars.set(key, await llama.createGrammarForJsonSchema(format));
    // The part of the prompt that is the same is not read again: the sequence keeps what matches.
    const s = new LlamaChatSession({ contextSequence: seq, systemPrompt: `${messages[0].content} /no_think` });
    const t0 = Date.now(); const text = await s.prompt(messages.at(-1).content, { grammar: format ? grammars.get(key) : undefined, maxTokens: 400, temperature }).catch((e) => `error: ${e.message}`);
    s.dispose({ disposeSequence: false }); if (process.env.TALK) console.log(`   [model] ${Math.round((Date.now() - t0) / 100) / 10}s for ${messages.at(-1).content.length} characters: ${text.replace(/\s+/g, ' ').slice(0, 330)}`); return text;
  };
}
