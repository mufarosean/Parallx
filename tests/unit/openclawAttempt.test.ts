import { describe, expect, it, vi, beforeEach } from 'vitest';

import type {
  IChatMessage,
  IChatParticipantRequest,
  IChatResponseChunk,
  IChatResponseStream,
  ICancellationToken,
  IToolResult,
} from '../../src/services/chatTypes';
import type { IOpenclawTurnContext } from '../../src/openclaw/openclawAttempt';
import type { IOpenclawAssembleResult } from '../../src/openclaw/openclawContextEngine';
import { executeOpenclawAttempt } from '../../src/openclaw/openclawAttempt';

// Mock buildOpenclawPromptArtifacts to return a fixed prompt
vi.mock('../../src/openclaw/openclawPromptArtifacts', () => ({
  buildOpenclawPromptArtifacts: vi.fn(() => ({
    systemPrompt: 'You are a helpful assistant.',
    report: {
      source: 'run',
      systemPromptLength: 30,
      workspaceSectionLength: 0,
      skillsSectionLength: 0,
      toolSectionLength: 0,
      preferencesLength: 0,
      overlayLength: 0,
      bootstrapFileCount: 0,
      activeBootstrapFiles: [],
      modelTier: 'small',
      provenance: {},
    },
  })),
}));

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function createResponse(): IChatResponseStream {
  return {
    markdown: vi.fn(),
    codeBlock: vi.fn(),
    progress: vi.fn(),
    provenance: vi.fn(),
    reference: vi.fn(),
    thinking: vi.fn(),
    warning: vi.fn(),
    button: vi.fn(),
    confirmation: vi.fn(),
    beginToolInvocation: vi.fn(),
    updateToolInvocation: vi.fn(),
    editProposal: vi.fn(),
    editBatch: vi.fn(),
    push: vi.fn(),
    replaceLastMarkdown: vi.fn(),
    throwIfDone: vi.fn(),
    reportTokenUsage: vi.fn(),
    setCitations: vi.fn(),
    getMarkdownText: vi.fn(() => ''),
  };
}

function createToken(cancelled = false): ICancellationToken {
  return {
    isCancellationRequested: cancelled,
    onCancellationRequested: vi.fn(() => ({ dispose: vi.fn() })) as any,
  };
}

function createRequest(text = 'Hello'): IChatParticipantRequest {
  return { text, attachments: [], command: undefined } as unknown as IChatParticipantRequest;
}

function createAssembled(overrides?: Partial<IOpenclawAssembleResult>): IOpenclawAssembleResult {
  return {
    messages: [],
    estimatedTokens: 100,
    ragSources: [],
    retrievedContextText: '',
    ...overrides,
  };
}

async function* streamChunks(chunks: IChatResponseChunk[]): AsyncIterable<IChatResponseChunk> {
  for (const chunk of chunks) {
    yield chunk;
  }
}

function textChunk(content: string, opts?: Partial<IChatResponseChunk>): IChatResponseChunk {
  return { content, done: true, promptEvalCount: 100, evalCount: 50, ...opts } as IChatResponseChunk;
}

function toolCallChunk(content: string, toolCalls: Array<{ function: { name: string; arguments: Record<string, unknown> } }>): IChatResponseChunk {
  return { content, done: true, toolCalls, promptEvalCount: 100, evalCount: 50 } as unknown as IChatResponseChunk;
}

function createContext(overrides?: Partial<IOpenclawTurnContext>): IOpenclawTurnContext {
  return {
    sessionId: 'test-session',
    history: [],
    tokenBudget: 8192,
    engine: {
      bootstrap: vi.fn(async () => ({ ragReady: true, memoryReady: true, conceptsReady: true })),
      assemble: vi.fn(async () => createAssembled()),
      compact: vi.fn(async () => ({ compacted: true, tokensBefore: 1000, tokensAfter: 500 })),
      afterTurn: vi.fn(async () => {}),
    },
    bootstrapFiles: [],
    bootstrapDebugReport: {} as any,
    workspaceDigest: '',
    skillState: { promptEntries: [] } as any,
    runtimeInfo: { model: 'qwen2.5:7b', provider: 'ollama', host: 'localhost', parallxVersion: '0.1.0' },
    toolState: { availableDefinitions: [] } as any,
    maxToolIterations: 6,
    sendChatRequest: vi.fn(() => streamChunks([textChunk('Hello world')])),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('executeOpenclawAttempt', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('simple turn, no tools — returns markdown', async () => {
    const context = createContext();
    const response = createResponse();
    const result = await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      response,
      createToken(),
    );

    expect(result.markdown).toBe('Hello world');
    expect(result.toolCallCount).toBe(0);
    expect(response.markdown).toHaveBeenCalledWith('Hello world');
  });

  it('a long tool list goes behind tool_search; a loaded tool is sent from the next call and runs', async () => {
    const big = (name: string, alwaysLoad = false) => ({ name, description: `${name} does its job. ${'More detail. '.repeat(30)}`, parameters: { type: 'object', properties: { q: { type: 'string', description: 'x'.repeat(300) } } }, ...(alwaysLoad ? { alwaysLoad: true } : {}) });
    const defs = [big('fs_read_file', true), big('planner_captureEvent'), ...Array.from({ length: 40 }, (_, i) => big(`other_${i}`))];
    const seen: string[][] = [];
    let call = 0;
    const sendChatRequest = vi.fn<IOpenclawTurnContext['sendChatRequest']>((_m, options) => {
      seen.push((options?.tools ?? []).map((t) => t.name));
      call++;
      if (call === 1) return streamChunks([toolCallChunk('', [{ function: { name: 'tool_search', arguments: { names: ['planner_captureEvent'] } } }])]);
      if (call === 2) return streamChunks([toolCallChunk('', [{ function: { name: 'planner_captureEvent', arguments: { q: 'lunch' } } }])]);
      return streamChunks([textChunk('Added.')]);
    });
    const invokeToolWithRuntimeControl = vi.fn(async (_name: string): Promise<IToolResult> => ({ content: 'event created' }));
    const result = await executeOpenclawAttempt(createRequest(), createContext({
      sessionId: 'defer-1', sendChatRequest, invokeToolWithRuntimeControl, toolState: { availableDefinitions: defs } as any,
    }), createAssembled(), createResponse(), createToken());
    expect(seen[0]).toEqual(['fs_read_file', 'tool_search']);
    expect(seen[1]).toEqual(['fs_read_file', 'planner_captureEvent', 'tool_search']);
    expect(invokeToolWithRuntimeControl).toHaveBeenCalledTimes(1); // tool_search is answered in the loop
    expect(invokeToolWithRuntimeControl.mock.calls[0][0]).toBe('planner_captureEvent');
    const searchResult = (sendChatRequest.mock.calls[1][0] as Array<{ role: string; content: string }>).find((m) => m.role === 'tool');
    expect(searchResult?.content).toContain('Loaded 1 tool');
    expect(result.markdown).toBe('Added.');
    // The next turn of the same chat keeps it loaded (the request settles).
    const again = vi.fn<IOpenclawTurnContext['sendChatRequest']>((_m, options) => { seen.push((options?.tools ?? []).map((t) => t.name)); return streamChunks([textChunk('ok')]); });
    await executeOpenclawAttempt(createRequest(), createContext({ sessionId: 'defer-1', sendChatRequest: again, toolState: { availableDefinitions: defs } as any }), createAssembled(), createResponse(), createToken());
    expect(seen[3]).toContain('planner_captureEvent');
  });

  it('a deferred tool called by name with valid arguments runs (no search needed), and all tools go when deferral is off', async () => {
    const big = (name: string) => ({ name, description: `${name}. ${'Detail. '.repeat(40)}`, parameters: { type: 'object', properties: { q: { type: 'string', description: 'x'.repeat(300) } } } });
    const defs = Array.from({ length: 40 }, (_, i) => big(`t_${i}`));
    let call = 0;
    const sendChatRequest = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => {
      call++;
      return call === 1 ? streamChunks([toolCallChunk('', [{ function: { name: 't_7', arguments: { q: 'go' } } }])]) : streamChunks([textChunk('Done.')]);
    });
    const invokeToolWithRuntimeControl = vi.fn(async (_name: string): Promise<IToolResult> => ({ content: 'ran' }));
    await executeOpenclawAttempt(createRequest(), createContext({ sessionId: 'defer-2', sendChatRequest, invokeToolWithRuntimeControl, toolState: { availableDefinitions: defs } as any }), createAssembled(), createResponse(), createToken());
    expect(invokeToolWithRuntimeControl.mock.calls[0][0]).toBe('t_7');
    expect((sendChatRequest.mock.calls[1][1]?.tools ?? []).map((t) => t.name)).toContain('t_7');
    const off = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => streamChunks([textChunk('ok')]));
    await executeOpenclawAttempt(createRequest(), createContext({ sessionId: 'defer-3', deferTools: false, sendChatRequest: off, toolState: { availableDefinitions: defs } as any }), createAssembled(), createResponse(), createToken());
    expect(off.mock.calls[0][1]?.tools).toHaveLength(40);
  });

  it('refuses a tool the turn did not offer: the catalog filter is honoured at dispatch', async () => {
    let callCount = 0;
    const sendChatRequest = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => {
      callCount++;
      if (callCount === 1) {
        return streamChunks([
          toolCallChunk('Writing...', [{ function: { name: 'fs_write_file', arguments: { path: 'x.md', content: 'y' } } }]),
        ]);
      }
      return streamChunks([textChunk('Done.')]);
    });
    const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => ({ content: 'should not run' }));
    const context = createContext({
      sendChatRequest,
      invokeToolWithRuntimeControl,
      toolState: {
        availableDefinitions: [{ name: 'fs_read_file', description: 'Read', parameters: {} }],
      } as any,
    });
    await executeOpenclawAttempt(createRequest(), context, createAssembled(), createResponse(), createToken());
    expect(invokeToolWithRuntimeControl).not.toHaveBeenCalled();
    // The model is told, in the tool result, that the tool is not available.
    const toolMessages = (sendChatRequest.mock.calls[1][0] as Array<{ role: string; content: string }>).filter((m) => m.role === 'tool');
    expect(toolMessages[0].content).toContain('not available in this session');
  });

  it('refuses a call carrying an argument the offered schema does not declare, and says where it belongs', async () => {
    let callCount = 0;
    const sendChatRequest = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => {
      callCount++;
      if (callCount === 1) {
        return streamChunks([
          toolCallChunk('Searching...', [{ function: { name: 'flashcards_query', arguments: { action: 'find', query: 'expert opinion', matchAny: true } } }]),
        ]);
      }
      if (callCount === 2) {
        return streamChunks([
          toolCallChunk('Searching again...', [{ function: { name: 'flashcards_query', arguments: { action: 'find', where: { query: 'expert opinion', matchAny: true } } } }]),
        ]);
      }
      return streamChunks([textChunk('Done.')]);
    });
    const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => ({ content: '2 matches' }));
    const context = createContext({
      sendChatRequest,
      invokeToolWithRuntimeControl,
      toolState: {
        availableDefinitions: [{
          name: 'flashcards_query',
          description: 'Read the flashcards',
          parameters: {
            type: 'object',
            properties: {
              action: { type: 'string' },
              query: { type: 'string' },
              where: { type: 'object', properties: { query: { type: 'string' }, matchAny: { type: 'boolean' } } },
            },
          },
        }],
      } as any,
    });
    await executeOpenclawAttempt(createRequest(), context, createAssembled(), createResponse(), createToken());
    // The malformed call never reached the tool; the corrected one did.
    expect(invokeToolWithRuntimeControl).toHaveBeenCalledTimes(1);
    expect((invokeToolWithRuntimeControl.mock.calls[0] as unknown[])[1]).toEqual({ action: 'find', where: { query: 'expert opinion', matchAny: true } });
    const refused = (sendChatRequest.mock.calls[1][0] as Array<{ role: string; content: string }>).filter((m) => m.role === 'tool');
    expect(refused[0].content).toContain('was not run');
    expect(refused[0].content).toContain('"matchAny" goes inside "where"');
  });

  it('tool call loop — model returns tool call, tool executes, model returns text', async () => {
    let callCount = 0;
    const sendChatRequest = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return streamChunks([
          toolCallChunk('Using tool...', [{ function: { name: 'readFile', arguments: { path: 'test.md' } } }]),
        ]);
      }
      return streamChunks([textChunk('File content is X.')]);
    });

    const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => ({
      content: 'file contents here',
    }));

    const context = createContext({
      sendChatRequest,
      invokeToolWithRuntimeControl,
      toolState: {
        availableDefinitions: [{ name: 'readFile', description: 'Read file', parameters: {} }],
      } as any,
    });
    const response = createResponse();

    const result = await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      response,
      createToken(),
    );

    expect(result.toolCallCount).toBe(1);
    expect(invokeToolWithRuntimeControl).toHaveBeenCalledWith(
      'readFile',
      { path: 'test.md' },
      expect.anything(),
      undefined,
      expect.anything(),
      { resultCharBudget: expect.any(Number) },
    );
  });

  it('tool result truncation — oversized results are truncated', async () => {
    let callCount = 0;
    const sendChatRequest = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return streamChunks([
          toolCallChunk('Using tool...', [{ function: { name: 'readFile', arguments: { path: 'big.md' } } }]),
        ]);
      }
      return streamChunks([textChunk('Done.')]);
    });

    // 150K chars — exceeds the 100K cap, so truncation should kick in.
    const longContent = 'x'.repeat(150_000);
    const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => ({
      content: longContent,
    }));

    const context = createContext({
      sendChatRequest,
      invokeToolWithRuntimeControl,
      toolState: {
        availableDefinitions: [{ name: 'readFile', description: 'Read', parameters: {} }],
      } as any,
    });

    const result = await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      createResponse(),
      createToken(),
    );

    expect(result.toolCallCount).toBe(1);
    const secondCallMessages = (sendChatRequest.mock.calls as any[][])[1][0] as IChatMessage[];
    const toolMsg = secondCallMessages.find(m => m.role === 'tool');
    expect(toolMsg).toBeDefined();
    expect(toolMsg!.content.length).toBeLessThan(longContent.length);
    expect(toolMsg!.content).toContain('truncated');
  });

  it('ChatToolLoopSafety blocks after 8+ identical tool calls', async () => {
    // Model always requests the same tool call
    const sendChatRequest = vi.fn(() =>
      streamChunks([
        toolCallChunk('Calling...', [{ function: { name: 'readFile', arguments: { path: 'same.md' } } }]),
      ]),
    );

    const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => ({
      content: 'result',
    }));

    const context = createContext({
      sendChatRequest,
      invokeToolWithRuntimeControl,
      toolState: {
        availableDefinitions: [{ name: 'readFile', description: 'Read', parameters: {} }],
      } as any,
      maxToolIterations: 20, // High limit — safety should kick in before this
    });

    const result = await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      createResponse(),
      createToken(),
    );

    // Safety blocks at 8 consecutive identical calls
    expect(result.toolCallCount).toBeLessThanOrEqual(8);
  });

  it('maxToolIterations respected', async () => {
    // Model always returns a tool call
    const sendChatRequest = vi.fn(() =>
      streamChunks([
        toolCallChunk('Calling...', [{ function: { name: 'tool1', arguments: {} } }]),
      ]),
    );

    let toolNum = 0;
    const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => ({
      content: `result-${++toolNum}`,
    }));

    const context = createContext({
      sendChatRequest,
      invokeToolWithRuntimeControl,
      toolState: {
        availableDefinitions: [{ name: 'tool1', description: 't', parameters: {} }],
      } as any,
      maxToolIterations: 2,
    });

    await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      createResponse(),
      createToken(),
    );

    // maxToolIterations=2 means at most 2 tool loop iterations + 1 initial = 3 model calls max
    // But the model call on iteration 3 (index 2) exits the while loop (iterations >= maxToolIterations + 1)
    expect(sendChatRequest).toHaveBeenCalledTimes(3);
  });

  it('cancellation mid-tool-loop', async () => {
    let callCount = 0;
    const token = createToken();
    const sendChatRequest = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return streamChunks([
          toolCallChunk('Calling...', [{ function: { name: 'readFile', arguments: { path: 'a' } } }]),
        ]);
      }
      return streamChunks([textChunk('Done.')]);
    });

    const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => {
      // Simulate cancellation during tool execution
      (token as any).isCancellationRequested = true;
      return { content: 'result' };
    });

    const context = createContext({
      sendChatRequest,
      invokeToolWithRuntimeControl,
      toolState: {
        availableDefinitions: [{ name: 'readFile', description: 'Read', parameters: {} }],
      } as any,
    });

    const result = await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      createResponse(),
      token,
    );

    // Should have stopped after cancellation
    expect(result.toolCallCount).toBe(1);
  });

  it('system prompt budget warning logged', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // tokenBudget of 10 → 10% system budget = 1 token
    // The mock system prompt "You are a helpful assistant." ≈ 8 tokens → exceeds budget
    const context = createContext({ tokenBudget: 10 });

    await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      createResponse(),
      createToken(),
    );

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('System prompt'),
    );

    warnSpy.mockRestore();
  });

  it('mention context blocks injected', async () => {
    const sendChatRequest = vi.fn(() => streamChunks([textChunk('Done')]));

    const context = createContext({
      sendChatRequest,
      mentionContextBlocks: ['## File: test.md\nHello world'],
    });

    await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      createResponse(),
      createToken(),
    );

    // Verify the messages sent to model include the mention context
    const messages = (sendChatRequest.mock.calls as any[][])[0][0] as IChatMessage[];
    const mentionMsg = messages.find(m => m.role === 'user' && m.content.includes('File: test.md'));
    expect(mentionMsg).toBeDefined();
  });

  it('the rules for the files in play ride on the latest message, not the system prompt (which stays cached)', async () => {
    const sendChatRequest = vi.fn(() => streamChunks([textChunk('Done')]));
    const context = createContext({ sendChatRequest, promptOverlay: 'Use British spelling in *.md files.' });
    await executeOpenclawAttempt(createRequest(), context, createAssembled(), createResponse(), createToken());
    const messages = (sendChatRequest.mock.calls as any[][])[0][0] as IChatMessage[];
    expect(messages[0].content).not.toContain('British spelling');
    expect(messages.at(-1)!.content).toMatch(/^## Active Rules\nUse British spelling/);
  });

  it('afterTurn called with final messages', async () => {
    const afterTurn = vi.fn(async () => {});
    const context = createContext({
      engine: {
        bootstrap: vi.fn(async () => ({ ragReady: true, memoryReady: true, conceptsReady: true })),
        assemble: vi.fn(async () => createAssembled()),
        compact: vi.fn(async () => ({ compacted: true, tokensBefore: 1000, tokensAfter: 500 })),
        afterTurn,
      },
    });

    await executeOpenclawAttempt(
      createRequest(),
      context,
      createAssembled(),
      createResponse(),
      createToken(),
    );

    expect(afterTurn).toHaveBeenCalledTimes(1);
    expect(afterTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'test-session',
        messages: expect.arrayContaining([
          expect.objectContaining({ role: 'system' }),
        ]),
      }),
    );
  });

  // -------------------------------------------------------------------------
  // Empty-response salvage — thinking models that answer only inside their
  // reasoning and emit no visible content (qwen3.x / DeepSeek-R1 failure mode)
  // -------------------------------------------------------------------------

  describe('plan check-ins', () => {
    it('a turn about to finish with plan steps open gets one round to update the plan, then ends', async () => {
      let open = true;
      let call = 0;
      const sendChatRequest = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => {
        call++;
        if (call === 1) return streamChunks([textChunk('Here is the quote.')]);
        if (call === 2) return streamChunks([toolCallChunk('', [{ function: { name: 'plan_update', arguments: { clear: true } } }])]);
        return streamChunks([textChunk('Plan closed.')]);
      });
      const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => { open = false; return { content: 'Plan cleared.' }; });
      const readPlan = () => (open ? { goal: 'Quote', steps: [{ text: 'Add the row', status: 'pending' }] } : undefined);
      const tool = { name: 'plan_update', description: 'p', parameters: { type: 'object', properties: {} } };
      const result = await executeOpenclawAttempt(createRequest(), createContext({
        sendChatRequest, invokeToolWithRuntimeControl, readPlan, deferTools: false,
        toolState: { availableDefinitions: [tool] } as any,
      }), createAssembled(), createResponse(), createToken());
      expect(sendChatRequest).toHaveBeenCalledTimes(3);
      const nudge = (sendChatRequest.mock.calls[1][0] as IChatMessage[]).at(-1)!;
      expect(nudge).toMatchObject({ role: 'user' });
      expect(nudge.content).toMatch(/"Add the row" as not done/);
      expect(result.markdown).toBe('Plan closed.');
    });

    it('after five tool calls without a plan update, the plan is shown on the last result', async () => {
      let call = 0;
      const sendChatRequest = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => {
        call++;
        if (call <= 5) return streamChunks([toolCallChunk('', [{ function: { name: 'web_search', arguments: { q: String(call) } } }])]);
        return streamChunks([textChunk('Done.')]);
      });
      const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => ({ content: 'results' }));
      const readPlan = () => ({ goal: 'Quote', steps: [{ text: 'Verify the quote', status: 'active' }] });
      const tool = { name: 'web_search', description: 'w', parameters: { type: 'object', properties: {} } };
      await executeOpenclawAttempt(createRequest(), createContext({
        sendChatRequest, invokeToolWithRuntimeControl, readPlan, deferTools: false, maxToolIterations: 10,
        toolState: { availableDefinitions: [tool] } as any,
      }), createAssembled(), createResponse(), createToken());
      const toolMsgs = (sendChatRequest.mock.calls[5][0] as IChatMessage[]).filter((m) => m.role === 'tool');
      expect(toolMsgs.slice(0, 4).every((m) => !m.content.includes('Your plan'))).toBe(true);
      expect(toolMsgs[4].content).toMatch(/\[Your plan: "Verify the quote" is marked active/);
    });
  });

  describe('empty-response salvage', () => {
    it('reasoning-only response — continuation nudge recovers the final answer', async () => {
      let callCount = 0;
      const sendChatRequest = vi.fn(() => {
        callCount++;
        if (callCount === 1) {
          // All output landed in thinking; visible content is empty.
          return streamChunks([textChunk('', { thinking: 'The Mack SE is 26,909 because...' })]);
        }
        return streamChunks([textChunk('The Mack standard error is 26,909.')]);
      });

      const context = createContext({ sendChatRequest });
      const response = createResponse();

      const result = await executeOpenclawAttempt(
        createRequest(),
        context,
        createAssembled(),
        response,
        createToken(),
      );

      expect(sendChatRequest).toHaveBeenCalledTimes(2);
      expect(result.markdown).toBe('The Mack standard error is 26,909.');
      expect(result.emptyResponseContinuations).toBe(1);
      // Original reasoning survives into the result even though the
      // continuation round had no thinking of its own.
      expect(result.thinking).toContain('The Mack SE is 26,909 because...');
      // The user was told why an extra round happened.
      expect(response.progress).toHaveBeenCalledWith(
        expect.stringContaining('requesting the final answer'),
      );
      // No failure warning on the success path.
      expect(response.warning).not.toHaveBeenCalled();

      // The continuation request carries the reasoning as plain assistant
      // text plus a user nudge to answer.
      const secondCallMessages = (sendChatRequest.mock.calls as any[][])[1][0] as IChatMessage[];
      const carryMsg = secondCallMessages.find(
        (m) => m.role === 'assistant' && m.content.includes('The Mack SE is 26,909 because...'),
      );
      expect(carryMsg).toBeDefined();
      expect(secondCallMessages[secondCallMessages.length - 1]).toEqual(
        expect.objectContaining({
          role: 'user',
          content: expect.stringContaining('write your final answer now'),
        }),
      );
    });

    it('reasoning-only in the middle of a task: the nudge lets it go on with its tools, and the work is saved', async () => {
      // The quote routine, 2026-12-09: it fetched its source, chose the passage
      // in its reasoning and stopped; the nudge forbade tools, so the row was never added.
      let call = 0;
      const sendChatRequest = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => {
        call++;
        if (call === 1) return streamChunks([toolCallChunk('', [{ function: { name: 'web_fetch', arguments: { url: 'x' } } }])]);
        if (call === 2) return streamChunks([textChunk('', { thinking: 'I pick Book 4, section 7. Next I add the row.' })]);
        if (call === 3) return streamChunks([toolCallChunk('', [{ function: { name: 'add_row', arguments: { text: 'quote' } } }])]);
        return streamChunks([textChunk('Added today\'s quote.')]);
      });
      const invokeToolWithRuntimeControl = vi.fn(async (): Promise<IToolResult> => ({ content: 'ok' }));
      const tool = (name: string) => ({ name, description: name, parameters: { type: 'object', properties: {} } });
      const result = await executeOpenclawAttempt(createRequest(), createContext({
        sendChatRequest, invokeToolWithRuntimeControl, deferTools: false,
        toolState: { availableDefinitions: [tool('web_fetch'), tool('add_row')] } as any,
      }), createAssembled(), createResponse(), createToken());

      const nudge = (sendChatRequest.mock.calls[2][0] as IChatMessage[]).at(-1)!;
      expect(nudge.role).toBe('user');
      expect(nudge.content).not.toMatch(/do not call tools/i);
      expect(nudge.content).toMatch(/make that call now/);
      expect(sendChatRequest.mock.calls[2][1]?.tools?.map((t) => t.name)).toContain('add_row');
      expect(invokeToolWithRuntimeControl.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['web_fetch', 'add_row']);
      expect(result.markdown).toBe('Added today\'s quote.');
    });

    it('reasoning-only persists — gives up after the cap and surfaces a diagnosis', async () => {
      const sendChatRequest = vi.fn(() =>
        streamChunks([textChunk('', { thinking: 'still only reasoning...' })]),
      );

      const context = createContext({ sendChatRequest });
      const response = createResponse();

      const result = await executeOpenclawAttempt(
        createRequest(),
        context,
        createAssembled(),
        response,
        createToken(),
      );

      // 1 original + 2 continuations, then stop — no runaway loop.
      expect(sendChatRequest).toHaveBeenCalledTimes(3);
      expect(result.markdown).toBe('');
      expect(result.emptyResponseContinuations).toBe(2);
      expect(response.warning).toHaveBeenCalledWith(
        expect.stringContaining('never produced a final response'),
      );
      // Every round's reasoning is preserved for the transcript.
      expect(result.thinking).toContain('still only reasoning...');
    });

    it('visible content present — no continuation even when thinking is non-empty', async () => {
      const sendChatRequest = vi.fn(() =>
        streamChunks([textChunk('Here is the answer.', { thinking: 'worked it out...' })]),
      );

      const context = createContext({ sendChatRequest });
      const response = createResponse();

      const result = await executeOpenclawAttempt(
        createRequest(),
        context,
        createAssembled(),
        response,
        createToken(),
      );

      expect(sendChatRequest).toHaveBeenCalledTimes(1);
      expect(result.markdown).toBe('Here is the answer.');
      expect(result.emptyResponseContinuations).toBeUndefined();
      expect(result.thinking).toBe('worked it out...');
    });

    it('fully empty response (no thinking either) — no salvage, returns empty once', async () => {
      const sendChatRequest = vi.fn(() => streamChunks([textChunk('')]));

      const context = createContext({ sendChatRequest });
      const response = createResponse();

      const result = await executeOpenclawAttempt(
        createRequest(),
        context,
        createAssembled(),
        response,
        createToken(),
      );

      // A truly empty generation is a different failure — the salvage nudge
      // ("your reply contained reasoning") would be a lie, so it must not fire.
      expect(sendChatRequest).toHaveBeenCalledTimes(1);
      expect(result.markdown).toBe('');
      expect(result.emptyResponseContinuations).toBeUndefined();
    });
  });

  describe('the answer streams as it is written', () => {
    it('sends each answer chunk to the response before the model call ends', async () => {
      const response = createResponse();
      const seenBeforeSecondChunk: string[] = [];
      async function* chunks(): AsyncIterable<IChatResponseChunk> {
        yield { content: 'The factor ', done: false } as IChatResponseChunk;
        seenBeforeSecondChunk.push(...vi.mocked(response.markdown).mock.calls.map((c) => c[0]));
        yield textChunk('is 1.25.');
      }
      const result = await executeOpenclawAttempt(
        createRequest(),
        createContext({ sendChatRequest: vi.fn(() => chunks()) }),
        createAssembled(),
        response,
        createToken(),
      );

      expect(seenBeforeSecondChunk).toEqual(['The factor ']);
      expect(vi.mocked(response.markdown).mock.calls.map((c) => c[0])).toEqual(['The factor ', 'is 1.25.']);
      expect(result.markdown).toBe('The factor is 1.25.');
    });

    it('takes back what a failed call streamed, so a retry does not show it twice', async () => {
      const response = { ...createResponse(), replaceMarkdownTail: vi.fn(() => true) };
      async function* chunks(): AsyncIterable<IChatResponseChunk> {
        yield { content: 'Half an ans', done: false } as IChatResponseChunk;
        throw new Error('fetch failed: connection reset');
      }

      await expect(executeOpenclawAttempt(
        createRequest(),
        createContext({ sendChatRequest: vi.fn(() => chunks()) }),
        createAssembled(),
        response,
        createToken(),
      )).rejects.toThrow('connection reset');
      expect(response.replaceMarkdownTail).toHaveBeenCalledWith('Half an ans', '');
    });

    it('shows a tool round\'s narration once, before its tool card', async () => {
      let call = 0;
      const sendChatRequest = vi.fn(() => {
        call++;
        return call === 1
          ? streamChunks([toolCallChunk('Let me read it.', [{ function: { name: 'readFile', arguments: { path: 'a.md' } } }])])
          : streamChunks([textChunk('It says X.')]);
      });
      const order: string[] = [];
      const response = createResponse();
      vi.mocked(response.markdown).mockImplementation((text: string) => { order.push(`text:${text}`); });
      vi.mocked(response.beginToolInvocation).mockImplementation((_id: string, name: string) => { order.push(`tool:${name}`); });

      await executeOpenclawAttempt(
        createRequest(),
        createContext({
          sendChatRequest,
          invokeToolWithRuntimeControl: vi.fn(async (): Promise<IToolResult> => ({ content: 'X' })),
          toolState: { availableDefinitions: [{ name: 'readFile', description: 'Read file', parameters: {} }] } as any,
        }),
        createAssembled(),
        response,
        createToken(),
      );

      expect(order).toEqual(['text:Let me read it.', 'tool:readFile', 'text:It says X.']);
    });

    it('asks the model to reason by default, and not when the session turned reasoning off', async () => {
      const on = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => streamChunks([textChunk('a')]));
      await executeOpenclawAttempt(createRequest(), createContext({ sendChatRequest: on }), createAssembled(), createResponse(), createToken());
      expect(on.mock.calls[0][1]).toMatchObject({ think: true });

      const off = vi.fn<IOpenclawTurnContext['sendChatRequest']>(() => streamChunks([textChunk('a')]));
      await executeOpenclawAttempt(createRequest(), createContext({ sendChatRequest: off, think: false }), createAssembled(), createResponse(), createToken());
      expect(off.mock.calls[0][1]).toMatchObject({ think: false });
    });
  });
});
