// openclawSentPrompt.ts: a chat's next prompt starts exactly like its last one,
// so a local engine need not read the chat again.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatContentPartKind, ChatMode, type IChatMessage, type IChatParticipantContext, type IChatParticipantRequest, type IChatRequestResponsePair, type IChatResponseStream, type ICancellationToken } from '../../src/services/chatTypes';
import { createOpenclawDefaultParticipant } from '../../src/openclaw/participants/openclawDefaultParticipant';
import type { IDefaultParticipantServices } from '../../src/openclaw/openclawTypes';
import { activeRules, forgetSent, holdMemoryIndex, newSections, recordSent, sentHeads, SENT_SHARE } from '../../src/openclaw/openclawSentPrompt';

const stream = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'getMarkdownText' ? () => '' : () => undefined) }) as unknown as IChatResponseStream;
const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() { /* none */ } }) } as unknown as ICancellationToken;

/** A chat with the real participant and context engine; only the model is a stand-in. */
function chat(over: Partial<IDefaultParticipantServices> = {}) {
  const sent: IChatMessage[][] = [];
  const pairs: IChatRequestResponsePair[] = [];
  const files: Record<string, string> = { '.parallx/memory/MEMORY.md': '- likes tea' };
  const now: { plan?: string } = {};
  const participant = createOpenclawDefaultParticipant({
    sendChatRequest: vi.fn((messages: readonly IChatMessage[]) => {
      sent.push(messages.map((m) => ({ ...m })));
      return (async function* () { yield { content: `Answer ${sent.length}`, done: true, promptEvalCount: 9, evalCount: 3 }; })();
    }),
    getActiveModel: () => 'local-model', getWorkspaceName: () => 'W', getPageCount: async () => 0, getCurrentPageTitle: () => undefined,
    getToolDefinitions: () => [], getReadOnlyToolDefinitions: () => [],
    readFileRelative: async (p: string) => files[p] ?? null,
    getModelContextLength: () => 65536,
    isActiveModelLocal: () => true,
    retrieveContext: async (q: string) => ({ text: `Notes about ${q}`, sources: [{ uri: 'file:///n.md', label: 'n', index: 1 }] }),
    getSessionPlanText: () => now.plan,
    unifiedConfigService: { getEffectiveConfig: () => ({ chat: {}, model: { temperature: 0.2, maxTokens: 0 } }) },
    ...over,
  } as unknown as IDefaultParticipantServices);
  const say = async (text: string, attachments?: unknown[]): Promise<IChatMessage[]> => {
    const requestId = `r${pairs.length + 1}`;
    await participant.handler({ text, requestId, mode: ChatMode.Agent, modelId: 'local-model', attempt: 0, attachments } as unknown as IChatParticipantRequest,
      { sessionId: 's', history: [...pairs] } as unknown as IChatParticipantContext, stream, token);
    pairs.push({ request: { text, requestId, attempt: 0, timestamp: 1 }, response: { parts: [{ kind: ChatContentPartKind.Markdown, content: `Answer ${sent.length}` }], isComplete: true, modelId: 'local-model', timestamp: 1 } } as unknown as IChatRequestResponsePair);
    return sent[sent.length - 1];
  };
  return { say, files, now };
}

describe('a chat on a local model', () => {
  beforeEach(() => forgetSent('s'));

  it('sends every earlier prompt again word for word, and only adds after it', async () => {
    const c = chat();
    c.now.plan = '1. Read';
    const first = await c.say('tea');
    c.files['.parallx/memory/MEMORY.md'] = '- likes tea\n- lives in Dallas';
    c.now.plan = '1. Read (done)';
    const second = await c.say('coffee');
    const third = await c.say('water');
    expect(second.slice(0, first.length)).toEqual(first);
    expect(third.slice(0, second.length)).toEqual(second);
    // What changed reached the model, once.
    const own = (m: IChatMessage[], from: number) => m.slice(from).map((x) => x.content).join('\n');
    expect(own(second, first.length)).toContain('- lives in Dallas');
    expect(own(second, first.length)).toContain('1. Read (done)');
    expect(own(second, first.length)).toContain('Notes about coffee');
    expect(own(third, second.length)).toContain('Notes about water');
    expect(own(third, second.length)).not.toContain('- lives in Dallas');
    expect(own(third, second.length)).not.toContain('## Active Plan');
  });

  it('says so when the plan is gone, once', async () => {
    const c = chat();
    c.now.plan = '1. Read';
    const a = await c.say('one'); c.now.plan = undefined;
    const b = await c.say('two');
    const d = await c.say('three');
    expect(b.slice(a.length).map((m) => m.content).join('\n')).toContain('## Active Plan\nNone now');
    expect(d.slice(b.length).map((m) => m.content).join('\n')).not.toContain('## Active Plan');
  });

  it('a cloud model gets the history as saved, with this message\'s material alone', async () => {
    const c = chat({ isActiveModelLocal: () => false });
    await c.say('tea');
    const second = await c.say('coffee');
    const all = second.map((m) => m.content).join('\n');
    expect(all).not.toContain('Notes about tea');
    expect(second[1]).toEqual({ role: 'user', content: 'tea' });
  });

  it('a picture stays with its message, but is not sent to a model that cannot see', async () => {
    let sees = true;
    const c = chat({ getActiveModelCapabilities: () => (sees ? ['completion', 'vision'] : ['completion']) } as never);
    const picture = { kind: 'image', id: 'i', name: 'p.png', data: 'AA', mimeType: 'image/png' };
    const first = await c.say('look', [picture]);
    expect(first.at(-1)!.images).toHaveLength(1);
    expect((await c.say('again')).slice(0, first.length)).toEqual(first);
    sees = false;
    expect((await c.say('blind')).some((m) => m.images?.length)).toBe(false);
  });

  it('material that crowds a small window is left out and the chat still goes through', async () => {
    const c = chat({ getModelContextLength: () => 8192, retrieveContext: async (q: string) => ({ text: `${q} ${'word '.repeat(1200)}`, sources: [] }) });
    let last: IChatMessage[] = [];
    for (let i = 0; i < 8; i++) last = await c.say(`question ${i}`);
    const chars = last.reduce((n, m) => n + m.content.length, 0);
    expect(chars / 4).toBeLessThan(8192);
    expect(last.map((m) => m.content)).toContain('question 0');
  });
});

describe('what is kept', () => {
  beforeEach(() => forgetSent('s'));
  const user = (content: string): IChatMessage => ({ role: 'user', content });
  const head = (text: string, sections: string[] = [], rules = false) => ({ messages: [user(text)], sections, rules });

  it('past its share the oldest go, down to half, so the next messages reuse again', () => {
    const budget = 10_000, each = (budget * SENT_SHARE) / 4;
    const ids = ['a', 'b', 'c', 'd', 'e'];
    ids.forEach((id) => recordSent('s', id, head('x'.repeat(each * 4))));
    const history = ids.map((id) => user(id));
    const kept = sentHeads('s', history, ids, budget);
    expect([...kept.keys()].map((m) => m.content)).toEqual(['e']);
  });

  it('a message sent again or taken out of the chat is dropped', () => {
    recordSent('s', 'a', head('A')); recordSent('s', 'b', head('B'));
    const kept = sentHeads('s', [user('a')], ['a'], 10_000);
    expect([...kept.values()]).toEqual([head('A')]);
    expect(sentHeads('s', [user('a'), user('b')], ['a', 'b'], 10_000).size).toBe(1);
  });

  it('with nothing to reuse, the memory index is the one on disk', () => {
    holdMemoryIndex('s', [{ name: 'MEMORY.md', content: 'old' }], false);
    const next = holdMemoryIndex('s', [{ name: 'MEMORY.md', content: 'new' }], false);
    expect(next).toEqual({ files: [{ name: 'MEMORY.md', content: 'new' }] });
    const held = holdMemoryIndex('s', [{ name: 'MEMORY.md', content: 'newer' }], true);
    expect(held.files[0].content).toBe('new');
    expect(held.note).toContain('Added:\nnewer\nRemoved, no longer true:\nnew');
  });

  it('a section already standing is not repeated; one that changed is', () => {
    const shown = [head('', ['## Active Plan\nA']), head('', ['## Active Plan\nB\nC'])];
    expect(newSections(['## Active Plan\nB\nC'], shown)).toEqual([]);
    expect(newSections(['## Active Plan\nB'], shown), 'a plan that lost its last line').toEqual(['## Active Plan\nB']);
    expect(newSections(['## Active Plan\nA'], shown)).toEqual(['## Active Plan\nA']);
  });

  it('a heading quoted in a file the user attached is not one of ours', () => {
    const attached = [head('My notes\n## Continuity\nmine\n## Active Rules\nmine')];
    expect(newSections([], attached)).toEqual([]);
    expect(activeRules(undefined, new Map([[user('a'), attached[0]]]))).toBe('');
  });

  it('rules of an earlier message are over when the next has none', () => {
    const sent = new Map([[user('a'), head('', [], true)]]);
    expect(activeRules(undefined, undefined)).toBe('');
    expect(activeRules('Be brief', undefined)).toBe('## Active Rules\nBe brief\n\n');
    expect(activeRules(undefined, sent)).toContain('None. Rules on earlier messages');
  });
});
