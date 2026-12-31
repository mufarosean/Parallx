// The layer every AI tool call passes through: a wrong call never runs, a
// retry never repeats, and a failure is never called done.

import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IChatMessage, IChatResponseChunk, IChatResponseStream, IChatTool, ICancellationToken, IToolResult } from '../../src/services/chatTypes';
import { LanguageModelToolsService } from '../../src/services/languageModelToolsService';
import { checkToolArguments, parseToolArguments } from '../../src/services/toolArgumentCheck';
import { carriesCutNote, cutNote } from '../../src/services/cutMark';
import { changesData } from '../../src/services/toolWrites';
import { _resetResourceRegistryForTest, markResourceSeen, pageResourceKey, resourceReadState } from '../../src/services/toolResourceRegistry';
import { runOpenclawTurn } from '../../src/openclaw/openclawTurnRunner';
import { runOpenclawReadOnlyTurn } from '../../src/openclaw/openclawReadOnlyTurnRunner';
import { OpenclawContextEngine } from '../../src/openclaw/openclawContextEngine';
import { admitsFailure, claimsDone, failureWarning, TurnLedger } from '../../src/openclaw/openclawTurnProgress';
import type { IOpenclawTurnContext } from '../../src/openclaw/openclawAttempt';
import { ChatBridge } from '../../src/api/bridges/chatBridge';
import { createOpenAIStreamDecoder } from '../../src/built-in/chat/providers/openaiCompatibleProvider';
import { createAnthropicStreamDecoder } from '../../src/built-in/chat/providers/anthropicProvider';

const token = (): ICancellationToken => ({ isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }) as unknown as ICancellationToken;

interface FakeResponse extends IChatResponseStream { readonly warnings: string[]; readonly takenBack: string[] }
function fakeResponse(): FakeResponse {
  const warnings: string[] = [];
  const takenBack: string[] = [];
  return new Proxy({}, {
    get: (_t, key) => key === 'warnings' ? warnings : key === 'takenBack' ? takenBack
      : key === 'warning' ? (w: string) => { warnings.push(w); }
      : key === 'replaceMarkdownTail' ? (old: string) => { takenBack.push(old); }
      : () => '',
  }) as unknown as FakeResponse;
}

const EDIT_SCHEMA = {
  type: 'object',
  required: ['pageId', 'mode'],
  properties: {
    pageId: { type: 'string' },
    mode: { type: 'string', enum: ['append', 'replace'] },
    count: { type: 'number' },
    ids: { type: 'array', items: { type: 'string' } },
    where: { type: 'object', properties: { tag: { type: 'string' }, any: { type: 'boolean' } } },
  },
};

function tool(name: string, handler: IChatTool['handler'], more: Partial<IChatTool> = {}): IChatTool {
  return { name, description: 'A tool.', parameters: EDIT_SCHEMA, requiresConfirmation: true, handler, ...more };
}

type Step = string | Error | { tool: string; args: Record<string, unknown> } | { calls: { tool: string; args: Record<string, unknown> }[] };
/** A model that plays the steps in order and keeps what it was sent. */
function script(steps: readonly Step[]): { send: IOpenclawTurnContext['sendChatRequest']; sent: (readonly IChatMessage[])[] } {
  const sent: (readonly IChatMessage[])[] = [];
  let i = 0;
  return {
    sent,
    async *send(messages) {
      sent.push(messages);
      const step = steps[i++] ?? 'Done.';
      if (step instanceof Error) throw step;
      if (typeof step === 'string') { yield { content: step, done: true } as IChatResponseChunk; return; }
      const calls = 'calls' in step ? step.calls : [step];
      yield { content: '', done: true, toolCalls: calls.map((c) => ({ function: { name: c.tool, arguments: c.args } })) } as unknown as IChatResponseChunk;
    },
  };
}

async function turn(service: LanguageModelToolsService, steps: readonly Step[], over: Partial<IOpenclawTurnContext> = {}) {
  const { send, sent } = script(steps);
  const response = fakeResponse();
  const result = await runOpenclawTurn({ text: 'go', attachments: [] } as never, {
    sessionId: 's', history: [], tokenBudget: 32_000, engine: new OpenclawContextEngine({} as never),
    bootstrapFiles: [], bootstrapDebugReport: {}, workspaceDigest: '', skillState: { catalog: [], promptEntries: [] },
    runtimeInfo: { model: 'm', provider: 'ollama', host: 'h', parallxVersion: '1' },
    toolState: { availableDefinitions: service.getToolDefinitions() }, maxToolIterations: 12, sendChatRequest: send,
    invokeToolWithRuntimeControl: (...a: Parameters<LanguageModelToolsService['invokeToolWithRuntimeControl']>) => service.invokeToolWithRuntimeControl(...a),
    ...over,
  } as unknown as IOpenclawTurnContext, response, token());
  return { result, response, sent };
}
const toolTexts = (messages: readonly IChatMessage[]): string[] => messages.filter((m) => m.role === 'tool').map((m) => m.content);

beforeEach(() => { _resetResourceRegistryForTest(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

describe('the arguments of a call', () => {
  const check = (args: unknown, schema: unknown = EDIT_SCHEMA) => checkToolArguments('edit', schema, args);
  const args = (given: unknown, schema?: unknown) => { const r = check(given, schema); if (r.problem !== undefined) throw new Error(r.problem); return r.args; };

  it('a missing or null required one is refused, with what it accepts', () => {
    expect(check({ pageId: 'p' }).problem).toContain('"mode" is required and was not given (one of: append, replace)');
    expect(check({ pageId: null, mode: 'append' }).problem).toContain('"pageId" is required');
  });

  it('an unknown choice is refused, never read as the default', () => {
    expect(check({ pageId: 'p', mode: 'insert' }).problem).toContain('"mode" is "insert"; it must be one of: append, replace');
  });

  it('a wrong type is refused', () => {
    expect(check({ pageId: 'p', mode: 'append', count: 'five' }).problem).toContain('it must be a number');
    expect(check({ pageId: 'p', mode: 'append', count: '1,000' }).problem).toBeDefined();
    expect(check({ pageId: { id: 1 }, mode: 'append' }).problem).toContain('it must be text');
  });

  it('what can be read only one way is read that way', () => {
    expect(args({ pageId: 7, mode: ' Append ', count: '5', ids: 'a', where: '{"any":"TRUE"}' }))
      .toEqual({ pageId: '7', mode: 'append', count: 5, ids: ['a'], where: { any: true } });
    expect(args({ pageId: 'p', mode: 'append', ids: '["a","b"]' }).ids).toEqual(['a', 'b']);
  });

  it('null for an optional argument means not given; empty text stays', () => {
    expect(args({ pageId: '', mode: 'append', count: null, ids: null })).toEqual({ pageId: '', mode: 'append' });
    expect(args({ note: null }, { type: 'object', properties: { note: { type: ['string', 'null'] } } })).toEqual({ note: null });
  });

  it('nested objects and list items are read too', () => {
    expect(check({ pageId: 'p', mode: 'append', where: { tags: 'x' } }).problem).toContain('"where" has no "tags"; it accepts: tag, any');
    const list = { type: 'object', properties: { rows: { type: 'array', items: { type: 'object', required: ['op'], properties: { op: { type: 'string', enum: ['add'] } } } } } };
    expect(check({ rows: [{ op: 'add' }, {}] }, list).problem).toContain('"rows[1].op" is required');
    expect(args({ any: { x: 1 } }, { type: 'object', properties: { any: { type: 'object' } } })).toEqual({ any: { x: 1 } });
  });

  it('a value with several allowed kinds keeps the one it has', () => {
    const schema = { type: 'object', required: ['value'], properties: { value: { oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'array', items: { type: 'string' } }] } } };
    expect(args({ value: 5 }, schema).value).toBe(5);
    expect(args({ value: ['a'] }, schema).value).toEqual(['a']);
    expect(check({ value: { a: 1 } }, schema).problem).toContain('text or a number or a list');
  });

  it('a value inside alternatives, a nullable one and a bare number for a list are read', () => {
    const optional = (type: Record<string, unknown>) => ({ type: 'object', properties: { v: { anyOf: [type, { type: 'null' }] } } });
    expect(args({ v: '5' }, optional({ type: 'integer' }))).toEqual({ v: 5 });
    expect(args({ v: '["a"]' }, optional({ type: 'array', items: { type: 'string' } }))).toEqual({ v: ['a'] });
    expect(check({ v: 'five' }, optional({ type: 'integer' })).problem).toContain('a whole number or null');
    for (const v of [{ type: ['string', 'null'], enum: ['a'] }, { type: 'string', nullable: true }]) {
      expect(args({ v: null }, { type: 'object', required: ['v'], properties: { v } })).toEqual({ v: null });
    }
    expect(args({ pageId: 'p', mode: 'append', ids: 12 }).ids).toEqual(['12']);
    expect(check({ pageId: 'p', mode: 'append', ids: '["a", "b' }).problem).toContain('it must be a list');
  });

  it('a schema written elsewhere is followed as JSON Schema: names it does not close out pass', () => {
    const nested = (more: Record<string, unknown>) => ({ type: 'object', required: ['f'], properties: { f: { type: 'object', properties: { a: { type: 'string' } }, ...more } } });
    const extra = { f: { a: 'x', b: 'y' } };
    expect(checkToolArguments('mcp', nested({}), { ...extra, z: 1 }, true)).toEqual({ args: { ...extra, z: 1 } });
    expect(checkToolArguments('mcp', nested({ additionalProperties: false }), extra, true).problem).toContain('has no "b"');
    expect(checkToolArguments('mcp', nested({}), {}, true).problem).toContain('"f" is required');
    expect(args(extra, nested({ allOf: [{ properties: { b: { type: 'string' } } }] }))).toEqual(extra);
    expect(args(extra, nested({ patternProperties: { '^b': {} } }))).toEqual(extra);
    expect(check(extra, nested({})).problem).toContain('has no "b"');
  });

  it('argument text that is not JSON is an error, from each provider', () => {
    const cut = '{"pageId":"p","mode":"app';
    expect(check(parseToolArguments(cut)).problem).toContain('not valid JSON');
    expect(parseToolArguments('')).toEqual({});
    const open = createOpenAIStreamDecoder();
    const viaOpenAI = [
      ...open.push(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'edit', arguments: cut } }] }, finish_reason: 'tool_calls' }] })}\n\n`),
      ...open.push('data: [DONE]\n\n'),
    ].flatMap((c) => c.toolCalls ?? []);
    const anthropic = createAnthropicStreamDecoder();
    const viaAnthropic = [
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', name: 'edit' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: cut } },
      { type: 'content_block_stop', index: 0 },
    ].flatMap((e) => anthropic.push(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)).flatMap((c) => c.toolCalls ?? []);
    for (const calls of [viaOpenAI, viaAnthropic]) {
      expect(calls).toHaveLength(1);
      expect(check(calls[0].function.arguments).problem).toContain('not valid JSON');
    }
  });

  it('text the app itself cut is refused as content', () => {
    expect(carriesCutNote({ rows: [`abc ${cutNote('truncated, 90 chars total')}`] })).toBe(true);
    expect(check({ pageId: `abc ${cutNote('truncated')}`, mode: 'append' }).problem).toContain('do not hold the full text');
  });

  it('a refused call never reaches the tool, and a good one arrives as read', async () => {
    const service = new LanguageModelToolsService();
    const got: unknown[] = [];
    service.registerTool(tool('page_edit', async (a) => { got.push(a); return { content: 'ok' }; }));
    const { sent } = await turn(service, [
      { tool: 'page_edit', args: { pageId: 'p', mode: 'insert' } },
      { tool: 'page_edit', args: { pageId: 'p' } },
      { tool: 'page_edit', args: { pageId: 'p', mode: 'Append', count: '2' } },
      'Done.',
    ]);
    expect(got).toEqual([{ pageId: 'p', mode: 'append', count: 2 }]);
    expect(toolTexts(sent[2]).every((t) => t.startsWith('[TOOL ERROR]'))).toBe(true);
  });
});

describe('a turn that has to start again', () => {
  it.each(['fetch failed', 'request timeout', 'the request exceeds the available context size'])('keeps what its tools did (%s)', async (message) => {
    const service = new LanguageModelToolsService();
    const ran = vi.fn(async () => ({ content: 'Appended.' }));
    service.registerTool(tool('page_edit', ran));
    const { result, sent } = await turn(service, [{ tool: 'page_edit', args: { pageId: 'p', mode: 'append' } }, new Error(message), 'Done.']);
    expect(ran).toHaveBeenCalledTimes(1);
    expect(toolTexts(sent[2])).toEqual(['Appended.']);
    expect(result).toMatchObject({ markdown: 'Done.', toolCallCount: 1 });
  });

  it('a compaction in the middle leaves a list of what was already done', async () => {
    const service = new LanguageModelToolsService();
    service.registerTool(tool('page_edit', async (a) => ({ content: `Changed ${String(a.pageId)}. ${'x'.repeat(24_000)}` })));
    const { sent } = await turn(service, [...['a', 'b', 'c'].map((pageId) => ({ tool: 'page_edit', args: { pageId, mode: 'append' } })), 'Done.'], { tokenBudget: 16_000 });
    const last = sent[sent.length - 1];
    expect(toolTexts(last)).toHaveLength(1);
    const user = last.find((m) => m.role === 'user')!.content;
    expect(user).toContain('- page_edit (pageId: a): done. Changed a.');
    expect(user).toContain('- page_edit (pageId: b): done.');
  });

  it('a tool that throws past the service is a failed call, not the end of the turn', async () => {
    const service = new LanguageModelToolsService();
    service.registerTool(tool('page_edit', async () => ({ content: 'ok' })));
    const { sent } = await turn(service, [{ tool: 'page_edit', args: { pageId: 'p', mode: 'append' } }, 'It failed.'], { invokeToolWithRuntimeControl: async () => { throw new Error('fetch failed'); } });
    expect(sent).toHaveLength(2);
    expect(toolTexts(sent[1])[0]).toContain('fetch failed');
  });
});

describe('an answer after a failed change', () => {
  const failing = () => {
    const service = new LanguageModelToolsService();
    service.registerTool(tool('page_edit', async (a) => (a.count === 1 ? { content: 'Edited.' } : { content: 'Block b9 not found.', isError: true })));
    return service;
  };
  const wrong = { tool: 'page_edit', args: { pageId: 'p', mode: 'append' } };

  it('goes back once, and is marked when it still claims success', async () => {
    const { response, sent, result } = await turn(failing(), [wrong, 'I updated the page.', 'The page is updated.']);
    expect(sent[2].at(-1)!.content).toContain('page_edit (pageId: p): Block b9 not found.');
    expect(response.takenBack).toEqual(['I updated the page.']);
    expect(result.markdown).toBe('The page is updated.');
    expect(response.warnings).toEqual(['One change failed, and the answer does not mention it: page_edit (pageId: p): Block b9 not found.']);
    expect(sent[2].at(-1)!.content).not.toMatch(/call .*again/i);
  });

  it('is left alone when it says so, or when the change was made after all', async () => {
    const said = await turn(failing(), [wrong, 'I could not update the page: the block was not found.']);
    expect([said.sent.length, said.response.warnings]).toEqual([2, []]);
    const fixed = await turn(failing(), [wrong, { tool: 'page_edit', args: { ...wrong.args, count: 1 } }, 'I updated the page.']);
    expect([fixed.sent.length, fixed.response.warnings]).toEqual([3, []]);
  });

  it('is left alone when the call was refused, or when it asks instead of claiming', async () => {
    const answers = ['Tool execution rejected by user', 'Tool "page_edit" is not allowed', 'Tool "page_edit" was not run: it needs your approval, and this run had nobody to ask.'];
    for (const content of answers) {
      const service = new LanguageModelToolsService();
      service.registerTool(tool('page_edit', async () => ({ content, isError: true })));
      const { sent, response } = await turn(service, [wrong, 'Done. I updated nothing else.']);
      expect([sent.length, response.takenBack, response.warnings]).toEqual([2, [], []]);
    }
    const asked = await turn(failing(), [wrong, 'I found two pages with that name. Which one should be updated?']);
    expect([asked.sent.length, asked.response.warnings]).toEqual([2, []]);
  });

  const unmade = (...calls: [tool: string, args: Record<string, unknown>, ok: boolean][]) => {
    const ledger = new TurnLedger();
    for (const [name, args, ok] of calls) ledger.record({ tool: name, args, writes: true, ok, result: ok ? 'Edited.' : 'Not found.' });
    return ledger.unmade();
  };

  it('a change repaired with the right id, path or block is made good', () => {
    const text = 'A line for the page.';
    expect(unmade(['edit', { pageId: 'My Page', markdown: text }, false], ['edit', { pageId: 'uuid', markdown: text }, true]).failed).toEqual([]);
    expect(unmade(['write', { path: 'notes\\a.md' }, false], ['write', { path: './Notes/a.md' }, true]).failed).toEqual([]);
    expect(unmade(['edit_block', { pageId: 'P', blockId: 'x', newContent: text }, false], ['edit_block', { pageId: 'P', blockId: 'b1', newContent: text }, true]).failed).toEqual([]);
    expect(unmade(['edit_block', { pageId: 'P', blockId: 'x' }, false], ['edit_page', { pageId: 'P' }, true]).failed).toEqual([]);
  });

  it('another block changed does not stand in for the one that failed: the answer stays, with both facts under it', async () => {
    const both = unmade(['edit_block', { pageId: 'P', blockId: 'b1', newContent: 'The first new text.' }, false], ['edit_block', { pageId: 'P', blockId: 'b2', newContent: 'The second new text.' }, true]);
    expect(failureWarning(both)).toBe('One change failed, and the answer does not mention it: edit_block (pageId: P, blockId: b1): Not found. These worked afterwards: edit_block (pageId: P, blockId: b2).');
    const service = failing();
    const { sent, response } = await turn(service, [wrong, { tool: 'page_edit', args: { pageId: 'other', mode: 'append', count: 1 } }, 'I updated both.']);
    expect([sent.length, response.takenBack.length, response.warnings.length]).toEqual([3, 0, 1]);
  });

  it('tells a claim from an admission and from a question', () => {
    expect(admitsFailure("I updated it and didn't touch the rest.")).toBe(false);
    expect(admitsFailure('The page was not updated.')).toBe(true);
    expect(['I updated the page.', 'The page is now updated.', 'Done, the line is there.', "I've added it. Anything else?"].map(claimsDone)).toEqual([true, true, true, true]);
    expect(['I left the page as it is.', 'Should it be updated?', 'Here is what the page says.'].map(claimsDone)).toEqual([false, false, false]);
  });

  it('a failed read is no failed change', async () => {
    const service = new LanguageModelToolsService();
    service.registerTool(tool('page_find', async () => ({ content: 'none', isError: true }), { requiresConfirmation: false }));
    const { sent, response } = await turn(service, [{ tool: 'page_find', args: { pageId: 'p', mode: 'append' } }, 'All good.']);
    expect([sent.length, response.warnings]).toEqual([2, []]);
  });
});

describe('the same call again', () => {
  const add = { tool: 'row_add', args: { pageId: 'p', mode: 'append' } };
  const service = (more: Partial<IChatTool> = {}, name = 'row_add') => {
    const s = new LanguageModelToolsService();
    const ran = vi.fn(async (): Promise<IToolResult> => ({ content: 'Added row 4.' }));
    s.registerTool(tool(name, ran, more));
    s.registerTool(tool('row_find', async () => ({ content: 'rows' }), { requiresConfirmation: false }));
    return { s, ran };
  };

  it('a change asked for twice in a row is made once', async () => {
    const { s, ran } = service();
    const { sent } = await turn(s, [{ calls: [add, add] }, add, 'Done.']);
    expect(ran).toHaveBeenCalledTimes(1);
    expect(toolTexts(sent[1])[1]).toMatch(/Already done.*nothing was repeated[\s\S]*Added row 4/);
  });

  it('it runs again after another call, after a failure, and for a run or an outside action', async () => {
    const between = service();
    await turn(between.s, [add, { tool: 'row_find', args: { pageId: 'p', mode: 'append' } }, add, 'Done.']);
    expect(between.ran).toHaveBeenCalledTimes(2);
    const failed = service();
    failed.ran.mockResolvedValueOnce({ content: 'busy', isError: true });
    await turn(failed.s, [add, add, 'Done.']);
    expect(failed.ran).toHaveBeenCalledTimes(2);
    for (const more of [{ category: 'terminal' as const }, { reachesNetwork: true }]) {
      const again = service(more);
      await turn(again.s, [add, add, 'Done.']);
      expect(again.ran).toHaveBeenCalledTimes(2);
    }
  });

  it('knows a change by its permission or its name', () => {
    const of = (name: string, more: Partial<IChatTool> = {}) => changesData(tool(name, async () => ({ content: '' }), { requiresConfirmation: false, ...more }));
    expect([of('planner_captureTask'), of('x_edit'), of('anything', { requiresConfirmation: true })]).toEqual([true, true, true]);
    expect([of('page_read'), of('notebook_run', { requiresConfirmation: true }), of('plan_update', { category: 'plan' })]).toEqual([false, false, false]);
  });

  it('a tool may say that the same call again means one more', async () => {
    const { s, ran } = service({ repeatable: (a: Record<string, unknown>) => a.count === 1 } as Partial<IChatTool>);
    await turn(s, [{ tool: 'row_add', args: { ...add.args, count: 1 } }, { tool: 'row_add', args: { ...add.args, count: 1 } }, 'Done.']);
    expect(ran).toHaveBeenCalledTimes(2);
    await turn(s, [add, add, 'Done.']);
    expect(ran).toHaveBeenCalledTimes(3);
    const bridged = new LanguageModelToolsService();
    new ChatBridge('ext', {} as never, bridged, []).registerTool('x_undo', { description: 'd', parameters: {}, handler: async () => ({ content: '' }), requiresConfirmation: true, repeatable: () => true });
    expect((bridged.getToolDefinitions()[0] as { repeatable?: unknown }).repeatable).toBeTypeOf('function');
  });

  it.each([
    ['ext/creations-ai/main.js', { character: 'Ada', undo: true }, { character: 'Ada', changes: { voice: 'Low.' } }],
    ['ext/study/main.js', { action: 'undo' }, { action: 'replan' }],
    ['ext/flashcards/chatEdit.js', { action: 'restore', ids: ['#1'] }, { action: 'delete', ids: ['#1'] }],
  ])('the undo of %s says so, and its changes do not', (file, undo, change) => {
    const declared = /repeatable: (\(args\) => .+?),(?: \/\/.*)?\r?\n/.exec(readFileSync(file, 'utf8'))![1];
    const repeatable = new Function(`return ${declared}`)() as (args: unknown) => boolean;
    expect([repeatable(undo), repeatable(change)]).toEqual([true, false]);
  });

  it('a turn stopped for repeating itself says so', async () => {
    const { s } = service();
    const { response } = await turn(s, Array<Step>(20).fill(add));
    expect(response.warnings).toEqual(['Stopped after 8 repeated identical row_add calls, so the work is not finished.']);
  });
});

describe('what the model still has in front of it', () => {
  const key = pageResourceKey('p');
  const reader = (length: number) => {
    const s = new LanguageModelToolsService();
    s.registerTool(tool('page_read', async (_a, _t, inv) => { markResourceSeen(inv!.sessionId!, key, { content: 'c' }); return { content: 'y'.repeat(length) }; }, { requiresConfirmation: false }));
    s.registerTool(tool('page_edit', async (_a, _t, inv) => { markResourceSeen(inv!.sessionId!, key, { content: 'c' }); return { content: 'Edited.' }; }));
    return s;
  };
  const read = { tool: 'page_read', args: { pageId: 'p', mode: 'append' } };
  const seenAfter = () => resourceReadState('s', key)?.whole;

  it('a read that fits stays whole, one cut to fit the round does not', async () => {
    await turn(reader(3_000), [read, 'Done.']);
    expect(seenAfter()).toBe(true);
    await turn(reader(90_000), [read, 'Done.']);
    expect(seenAfter()).toBe(false);
  });

  it('a read trimmed from the history is a part, and an edit on top does not make it whole again', async () => {
    const service = reader(6_000);
    await turn(service, [read, 'Done.']);
    expect(seenAfter()).toBe(true);
    const history = [
      { role: 'user', content: 'read it' },
      { role: 'assistant', content: '', toolCalls: [{ function: { name: 'page_read', arguments: read.args } }] },
      { role: 'tool', toolName: 'page_read', content: 'y'.repeat(6_000) },
      { role: 'assistant', content: 'Read.' },
    ] as IChatMessage[];
    await turn(service, [{ tool: 'page_edit', args: { pageId: 'p', mode: 'append' } }, 'Done.'], { history });
    expect(seenAfter()).toBe(false);
  });
});

describe('a read-only turn', () => {
  it('runs only what it offered, and marks a failure as one', async () => {
    const service = new LanguageModelToolsService();
    const wrote = vi.fn(async () => ({ content: 'wrote' }));
    service.registerTool(tool('page_edit', wrote));
    service.registerTool(tool('page_find', async () => ({ content: 'none there', isError: true }), { requiresConfirmation: false, profiles: ['readonly'] }));
    const args = { pageId: 'p', mode: 'append' };
    const { send, sent } = script([{ tool: 'page_edit', args }, { tool: 'page_find', args }, 'Done.']);
    await runOpenclawReadOnlyTurn({
      sendChatRequest: send, messages: [{ role: 'user', content: 'q' }], requestOptions: {}, tools: service.getToolDefinitions(),
      response: fakeResponse(), token: token(), maxIterations: 4, sessionId: 's',
      invokeToolWithRuntimeControl: (...a) => service.invokeToolWithRuntimeControl(...a),
    } as Parameters<typeof runOpenclawReadOnlyTurn>[0]);
    expect(wrote).not.toHaveBeenCalled();
    const texts = toolTexts(sent[2]);
    expect(texts[0]).toContain('not available in this session');
    expect(texts[1]).toMatch(/^\[TOOL ERROR\][\s\S]*none there/);
  });
});

describe('the tools service', () => {
  const cancellable = () => {
    let fire = (): void => {};
    const t = { isCancellationRequested: false, onCancellationRequested: (fn: () => void) => { fire = fn; return { dispose() {} }; } };
    return { token: t as unknown as ICancellationToken, cancel: () => { t.isCancellationRequested = true; fire(); } };
  };

  it('a cancelled turn does not wait for a tool that never ends', async () => {
    vi.useFakeTimers();
    try {
      const service = new LanguageModelToolsService();
      service.registerTool(tool('page_edit', () => new Promise<IToolResult>(() => {})));
      const { token: t, cancel } = cancellable();
      const pending = service.invokeTool('page_edit', {}, t);
      cancel();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await pending).toMatchObject({ isError: true, content: expect.stringContaining('cancelled before it finished') });
    } finally { vi.useRealTimers(); }
  });

  it('a cancelled tool that ends by itself gives its own answer', async () => {
    const service = new LanguageModelToolsService();
    let end = (_r: IToolResult): void => {};
    service.registerTool(tool('page_edit', () => new Promise<IToolResult>((r) => { end = r; })));
    const { token: t, cancel } = cancellable();
    const pending = service.invokeTool('page_edit', {}, t);
    cancel();
    end({ content: 'Stopped after 3 rows.' });
    expect(await pending).toEqual({ content: 'Stopped after 3 rows.' });
  });

  it('a followed run is told that a cancelled tool is still working, and when it ends', async () => {
    vi.useFakeTimers();
    try {
      const service = new LanguageModelToolsService();
      let end = (_r: IToolResult): void => {};
      service.registerTool(tool('page_edit', () => new Promise<IToolResult>((r) => { end = r; })));
      let ended = false;
      const didRun = vi.fn(async (_s: unknown, _t: unknown, _r: unknown, stillWorking?: Promise<unknown>) => { void stillWorking?.then(() => { ended = true; }); });
      service.setInvocationTap({ isBound: () => true, toolWillRun: async () => {}, toolDidRun: didRun });
      const { token: t, cancel } = cancellable();
      const pending = service.invokeToolWithRuntimeControl('page_edit', {}, t, undefined, 's');
      await vi.advanceTimersByTimeAsync(0);
      cancel();
      await vi.advanceTimersByTimeAsync(5_000);
      await pending;
      expect([didRun.mock.calls.length, ended]).toEqual([1, false]);
      end({ content: 'late' });
      await vi.advanceTimersByTimeAsync(0);
      expect(ended).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it('a tool that returns nothing is an error in plain words', async () => {
    const service = new LanguageModelToolsService();
    service.registerTool(tool('page_edit', (async () => undefined) as unknown as IChatTool['handler']));
    expect((await service.invokeTool('page_edit', {}, token()))).toMatchObject({ isError: true, content: expect.stringContaining('returned nothing') });
  });

  it('an extension may ask for more care, never less, and keeps its summary and area', () => {
    const service = new LanguageModelToolsService();
    const bridge = new ChatBridge('ext', {} as never, service, []);
    const register = (name: string, requiresConfirmation: boolean, permissionLevel: 'always-allowed' | 'requires-approval' | 'never-allowed') =>
      bridge.registerTool(name, { description: 'd', parameters: {}, handler: async () => ({ content: '' }), requiresConfirmation, permissionLevel, displaySummary: 'Short.', category: 'canvas' });
    register('looser', true, 'always-allowed');
    register('stricter', false, 'requires-approval');
    expect(service.getTool('looser')).toMatchObject({ requiresConfirmation: true, displaySummary: 'Short.', category: 'canvas' });
    expect(service.getTool('looser')!.permissionLevel).toBeUndefined();
    expect(service.getTool('stricter')!.permissionLevel).toBe('requires-approval');
  });
});
