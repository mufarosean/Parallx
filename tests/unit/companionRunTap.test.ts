// companionRunTap.test.ts — a run followed from outside: the owner's words
// put in front of the model, the model's words as they stream, and the
// answer to a call for a tool that was never offered.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompanionRunTap } from '../../src/services/companion/companionRunTap';
import type { IRecordDraft, IRecordEntry } from '../../src/services/companion/companionTypes';
import { refuseUnoffered, setUnofferedToolHooks } from '../../src/openclaw/openclawUnofferedTool';
import { LanguageModelsService } from '../../src/services/languageModelsService';
import { LanguageModelToolsService } from '../../src/services/languageModelToolsService';
import { PermissionService } from '../../src/services/permissionService';

function tapRig() {
  const entries: IRecordEntry[] = [];
  const tap = new CompanionRunTap({
    append: async (draft: IRecordDraft) => {
      const entry = { id: entries.length + 1, ts: entries.length + 1, ...draft } as IRecordEntry;
      entries.push(entry);
      return entry;
    },
    rewrite: async (entry) => { entries[entry.id - 1] = entry; },
    onChatProgress: () => undefined,
  });
  return { tap, entries };
}

const msgs = (...roles: string[]) => roles.map((role, i) => ({ role, content: `${role}-${i}` }));

describe('the owner\'s words to a run', () => {
  it('go in front of the model at its next call, as his, where the conversation stood when he spoke', () => {
    const { tap } = tapRig();
    tap.begin('s', { origin: 'companion', attemptId: 'a1' }, { quiet: true });
    const first = msgs('system', 'user');
    expect(tap.messagesFor('s', first)).toBe(first);

    // Said while the reply to `first` is being written.
    tap.deliver('a1', 'Put Socrates as the author.');
    const second = [...first, { role: 'assistant', content: 'calling a tool' }, { role: 'tool', content: 'rows' }];
    const sent = tap.messagesFor('s', second);
    expect(sent.map((m) => m.role)).toEqual(['system', 'user', 'user', 'assistant', 'tool']);
    expect(sent[2].content).toContain('Put Socrates as the author.');

    // A later call of the same run still carries them, in the same place.
    const third = [...second, { role: 'assistant', content: 'ok' }, { role: 'tool', content: 'done' }];
    const again = tap.messagesFor('s', third);
    expect(again.map((m) => m.role)).toEqual(['system', 'user', 'user', 'assistant', 'tool', 'assistant', 'tool']);
    // Carried by a call, so nothing is left for a step of its own.
    expect(tap.takeInbox('s')).toEqual([]);
  });

  it('are handed over as a step of their own when no later call carried them', () => {
    const { tap } = tapRig();
    tap.begin('s', { origin: 'companion', attemptId: 'a1' }, { quiet: true });
    tap.messagesFor('s', msgs('system', 'user'));
    tap.deliver('a1', 'One last thing.');
    expect(tap.takeInbox('s').join(' ')).toContain('One last thing.');
    expect(tap.messagesFor('s', msgs('system', 'user', 'assistant')).length).toBe(3);
  });

  it('mark a reply that was stopped before it finished', async () => {
    const { tap, entries } = tapRig();
    tap.begin('s', { origin: 'companion', attemptId: 'a1' }, { quiet: true });
    tap.onModelDelta('s', { content: 'Looking for' });
    await Promise.resolve(); await Promise.resolve();
    tap.onModelCallEnd('s', true);
    await Promise.resolve(); await Promise.resolve();
    expect(entries.at(-1)?.text).toBe('Looking for … (stopped before it finished)');
  });

  it('are not kept for a run that is not going, and are not given to another run', () => {
    const { tap } = tapRig();
    tap.deliver('a1', 'Too early.');
    tap.begin('s', { origin: 'companion', attemptId: 'a1' }, { quiet: true });
    tap.begin('other', { origin: 'companion', attemptId: 'a2' }, { quiet: true });
    expect(tap.takeInbox('s')).toEqual([]);
    tap.deliver('a1', 'For the first run.');
    expect(tap.messagesFor('other', msgs('system', 'user')).length).toBe(2);
    expect(tap.takeInbox('s').join(' ')).toContain('For the first run.');
  });
});

describe('a model call that is followed', () => {
  it('hands over the words as they stream and adds the owner\'s to what is sent', async () => {
    const service = new LanguageModelsService();
    const seen: string[] = [];
    let sent: readonly { role: string; content: string }[] = [];
    const info = { id: 'm', displayName: 'm', family: 'test', parameterSize: '30B', quantization: 'Q4', contextLength: 8192, capabilities: ['completion', 'tools'] };
    service.registerProvider({
      id: 'p', displayName: 'P', local: true,
      listModels: async () => [info],
      getModelInfo: async () => info,
      checkStatus: async () => ({ available: true }),
      async *sendChatRequest(_model: string, messages: readonly { role: string; content: string }[]) {
        sent = messages;
        yield { content: 'Looking ', done: false };
        yield { content: 'for one.', done: false };
        yield { content: '', done: true };
      },
    } as never);
    await service.getModels();
    service.setActiveModel('m');
    service.setCallTap({
      isBound: (runId) => runId === 'run-1',
      messagesFor: (_runId, messages) => [...messages, { role: 'user', content: 'His words.' }] as never,
      onModelDelta: (_runId, delta) => { seen.push(delta.content ?? ''); },
      onModelCallEnd: () => { seen.push('<end>'); },
    });
    for await (const _ of service.sendChatRequest([{ role: 'user', content: 'go' }] as never, { engine: { runId: 'run-1' } } as never)) { /* drain */ }
    expect(seen).toEqual(['Looking ', 'for one.', '<end>']);
    expect(sent.at(-1)?.content).toBe('His words.');

    seen.length = 0;
    for await (const _ of service.sendChatRequest([{ role: 'user', content: 'go' }] as never, { engine: { runId: 'someone-else' } } as never)) { /* drain */ }
    expect(seen).toEqual([]);
    expect(sent.at(-1)?.content).toBe('go');
  });
});

describe('a call for a tool that was not offered', () => {
  afterEach(() => setUnofferedToolHooks(undefined));

  it('says the tool is not available when nothing more is known', () => {
    const result = refuseUnoffered('fs_write_file', {}, 's');
    expect(result.isError).toBe(true);
    expect(result.content).toContain('not available in this session');
  });

  it('says the owner set it to never run when that is why, and reports the call', () => {
    const tools = new LanguageModelToolsService();
    const permissions = new PermissionService();
    tools.setPermissionService(permissions);
    tools.registerTool({ name: 'make_db', description: 'x', parameters: { type: 'object', properties: {} }, handler: vi.fn(async () => ({ content: 'ran' })), requiresConfirmation: true } as never);
    vi.spyOn(permissions, 'checkPermission').mockReturnValue({ level: 'never-allowed', autoApproved: false, source: 'persistent' } as never);
    const reported: string[] = [];
    setUnofferedToolHooks({
      explain: (name) => tools.explainUnoffered(name),
      report: (sessionId, name, _args, result) => { reported.push(`${sessionId}:${name}:${result.content}`); },
    });
    const result = refuseUnoffered('make_db', { title: 'X' }, 's');
    expect(result.content).toBe('Tool "make_db" is not allowed: you have set it to never run.');
    expect(result.content).not.toMatch(/rejected by user/i);
    expect(reported).toEqual(['s:make_db:Tool "make_db" is not allowed: you have set it to never run.']);
    expect(tools.explainUnoffered('unknown_tool')).toBeUndefined();
  });
});

describe('what a call changes, noted so it can be taken back', () => {
  function captureRig() {
    const steps: string[] = [];
    let open: string | undefined;
    let n = 0;
    const tap = new CompanionRunTap({
      append: async (draft: IRecordDraft) => ({ id: 1, ts: 1, ...draft }) as IRecordEntry,
      rewrite: async () => undefined,
      onChatProgress: () => undefined,
      // One capture at a time, as the undo service keeps it.
      beginCapture: async () => { if (open) return undefined; open = `cap-${++n}`; steps.push(`begin ${open}`); return open; },
      endCapture: async (id) => { if (open === id) open = undefined; steps.push(`end ${id}`); return 0; },
    });
    return { tap, steps };
  }

  it('is noted from when the tool starts, not from when the call is written down', async () => {
    const { tap, steps } = captureRig();
    tap.begin('s', { origin: 'companion', attemptId: 'a1' }, { quiet: true });
    await tap.toolWillRun('s', 'add_row', {});
    expect(steps).toEqual([]);
    await tap.toolStarts('s');
    expect(steps).toEqual(['begin cap-1']);
    await tap.toolDidRun('s', 'add_row', { content: 'ok' });
    expect(steps).toEqual(['begin cap-1', 'end cap-1']);
  });

  it('stops being noted when the run is let go before its tool returns, so the next run\'s calls are noted', async () => {
    const { tap, steps } = captureRig();
    const first = tap.begin('a', { origin: 'companion', attemptId: 'a1' }, { quiet: true });
    await tap.toolWillRun('a', 'slow', {});
    await tap.toolStarts('a');
    first.dispose();
    await tap.toolDidRun('a', 'slow', { content: 'late' });
    expect(steps).toEqual(['begin cap-1', 'end cap-1']);

    tap.begin('b', { origin: 'companion', attemptId: 'a2' }, { quiet: true });
    await tap.toolWillRun('b', 'add_row', {});
    await tap.toolStarts('b');
    await tap.toolDidRun('b', 'add_row', { content: 'ok' });
    expect(steps).toEqual(['begin cap-1', 'end cap-1', 'begin cap-2', 'end cap-2']);
  });

  it('of a cancelled tool that is still working never goes under the next call, nor the next call\'s under it', async () => {
    const steps: string[] = [];
    const results: IRecordDraft[] = [];
    let open: string | undefined;
    let n = 0;
    const tap = new CompanionRunTap({
      append: async (draft: IRecordDraft) => { if (draft.kind === 'result') results.push(draft); return { id: 1, ts: 1, ...draft } as IRecordEntry; },
      rewrite: async () => undefined,
      onChatProgress: () => undefined,
      beginCapture: async () => { if (open) return undefined; open = `cap-${++n}`; steps.push(`begin ${open}`); return open; },
      endCapture: async (id) => { if (open === id) open = undefined; steps.push(`end ${id}`); return 1; },
    });
    const call = async (name: string, stillWorking?: Promise<unknown>) => {
      await tap.toolWillRun('s', name, {});
      await tap.toolStarts('s');
      return () => tap.toolDidRun('s', name, { content: name }, stillWorking);
    };
    tap.begin('s', { origin: 'companion', attemptId: 'a1' }, { quiet: true });
    let end = (): void => {};
    await (await call('slow', new Promise<void>((r) => { end = r; })))();
    expect(steps).toEqual(['begin cap-1']);
    const second = await call('add_row');
    end();
    await Promise.resolve();
    await second();
    expect(steps).toEqual(['begin cap-1', 'end cap-1', 'begin cap-2', 'end cap-2']);
    expect(results.map((r) => [r.actor, r.data?.capture])).toEqual([['slow', 'cap-1'], ['add_row', 'cap-2']]);

    // With no call after it, it is noted until the tool really ends.
    await (await call('late', new Promise<void>((r) => { end = r; })))();
    expect(steps.at(-1)).toBe('begin cap-3');
    end();
    await vi.waitFor(() => expect(steps.at(-1)).toBe('end cap-3'));
  });
});
