// probe-model.mjs — a model for probes, put behind the app as a provider of
// its own: `reply(messages, options)` runs here, in the probe, and its text is
// the answer. For a script, or for a real small model the probe holds.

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
        const call = /^CALL (\S+) (.*)$/s.exec(given); // a reply that uses a tool: "CALL name {json}"
        if (!signal?.aborted) yield call ? { content: '', done: false, toolCalls: [{ function: { name: call[1], arguments: JSON.parse(call[2]) } }] } : { content: given, done: false };
        yield { content: '', done: true };
      },
    });
    svc.setActiveModel?.('probe-model');
  }, name);
}
