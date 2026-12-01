// companionAccess.test.ts — what a run of the companion's loop may do, what
// a refusal says, and that what it means to do is written before it does it.

import { describe, expect, it, vi } from 'vitest';
import { LanguageModelToolsService } from '../../src/services/languageModelToolsService';
import { PermissionService } from '../../src/services/permissionService';
import type { IChatTool, ICancellationToken } from '../../src/services/chatTypes';

const token: ICancellationToken = {
  isCancellationRequested: false,
  onCancellationRequested: vi.fn(() => ({ dispose: vi.fn() })) as never,
};

function gatedTool(handler: IChatTool['handler'] = vi.fn(async () => ({ content: 'Added row.' }))): IChatTool {
  return {
    name: 'add_row',
    description: 'Adds a row',
    parameters: { type: 'object', properties: {} },
    handler,
    requiresConfirmation: true,
    permissionLevel: 'requires-approval',
  } as IChatTool;
}

function rig(tool: IChatTool = gatedTool()) {
  const tools = new LanguageModelToolsService();
  const permissions = new PermissionService();
  const asked = vi.fn(async () => false);
  permissions.setConfirmationHandler(asked as never);
  tools.setPermissionService(permissions);
  tools.registerTool(tool);
  return { tools, permissions, asked, tool };
}

describe('a run of the companion\'s loop', () => {
  it('runs a tool that needs approval with nobody asked, in the default mode', async () => {
    const { tools, permissions, asked, tool } = rig();
    permissions.markCompanionSession('run-1');
    const result = await tools.invokeToolWithRuntimeControl('add_row', {}, token, undefined, 'run-1');
    expect(result).toEqual({ content: 'Added row.' });
    expect(tool.handler).toHaveBeenCalledTimes(1);
    expect(asked).not.toHaveBeenCalled();
    expect(permissions.isAutoFor('run-1')).toBe(true);
  });

  it('loses that access when the run ends', async () => {
    const { permissions } = rig();
    permissions.markCompanionSession('run-1');
    permissions.unmarkCompanionSession('run-1');
    expect(permissions.isCompanionRun('run-1')).toBe(false);
    expect(permissions.isAutoFor('run-1')).toBe(false);
  });

  it('gives a helper of the run the same access, whatever the old dial says', async () => {
    const { tools, permissions, tool, asked } = rig();
    permissions.markCompanionSession('run-1');
    permissions.markSubagentSession('child-1', 'manual' as never, 'run-1');
    expect(permissions.isCompanionRun('child-1')).toBe(true);
    expect(permissions.isManagedSessionBlocked('child-1')).toBe(false);
    const result = await tools.invokeToolWithRuntimeControl('add_row', {}, token, undefined, 'child-1');
    expect(result).toEqual({ content: 'Added row.' });
    expect(tool.handler).toHaveBeenCalledTimes(1);
    expect(asked).not.toHaveBeenCalled();
  });

  it('still holds a helper of some other background run to the dial', () => {
    const { permissions } = rig();
    permissions.markHeartbeatSession('bg-1');
    permissions.markSubagentSession('child-2', 'manual' as never, 'bg-1');
    expect(permissions.isCompanionRun('child-2')).toBe(false);
    expect(permissions.isManagedSessionBlocked('child-2')).toBe(true);
  });
});

describe('what a refusal says', () => {
  it('says nobody was there to ask, for a background run that is not the loop\'s', async () => {
    const { tools, permissions, tool } = rig();
    permissions.markHeartbeatSession('bg-1');
    const result = await tools.invokeToolWithRuntimeControl('add_row', {}, token, undefined, 'bg-1');
    expect(result.isError).toBe(true);
    expect(result.content).toContain('nobody to ask');
    expect(result.content).not.toMatch(/rejected by user/i);
    expect(tool.handler).not.toHaveBeenCalled();
  });

  it('still says he rejected it when he was asked and said no', async () => {
    // The shell always asks in a turn he is present for.
    const shell = { ...gatedTool(), name: 'terminal_run_command' } as IChatTool;
    const { tools, asked } = rig(shell);
    const result = await tools.invokeToolWithRuntimeControl('terminal_run_command', { command: 'npm install left-pad' }, token, undefined, 'chat-1');
    expect(asked).toHaveBeenCalledTimes(1);
    expect(result.content).toBe('Tool execution rejected by user');
  });
});

describe('the record of a tool call', () => {
  it('has what the run means to do before the tool starts, and the result after', async () => {
    const order: string[] = [];
    const tool = gatedTool(vi.fn(async () => { order.push('handler'); return { content: 'Added row.' }; }));
    const { tools, permissions } = rig(tool);
    permissions.markCompanionSession('run-1');
    tools.setInvocationTap({
      isBound: (id) => id === 'run-1',
      toolWillRun: async (_id, name, _args, intent) => {
        // Slow on purpose: the tool must wait for the write to finish.
        await new Promise((r) => setTimeout(r, 5));
        order.push(`intent:${name}:${intent ?? ''}`);
      },
      toolDidRun: async (_id, name, result) => { order.push(`result:${name}:${result.content}`); },
    });
    await tools.invokeToolWithRuntimeControl('add_row', {}, token, undefined, 'run-1');
    expect(order[0]).toMatch(/^intent:add_row:/);
    expect(order[1]).toBe('handler');
    expect(order[2]).toBe('result:add_row:Added row.');
  });

  it('starts noting what the call changes only once he has allowed it, and not at all when he has not', async () => {
    const order: string[] = [];
    const shell = { ...gatedTool(vi.fn(async () => { order.push('handler'); return { content: 'ran' }; })), name: 'terminal_run_command' } as IChatTool;
    const { tools, permissions } = rig(shell);
    let answer = 'allow-once';
    permissions.setConfirmationHandler((async () => { order.push('asked'); return answer; }) as never);
    tools.setInvocationTap({
      isBound: () => true,
      toolWillRun: async () => { order.push('intent'); },
      toolStarts: async () => { order.push('starts'); },
      toolDidRun: async () => { order.push('result'); },
    });
    await tools.invokeToolWithRuntimeControl('terminal_run_command', { command: 'npm install left-pad' }, token, undefined, 'chat-1');
    expect(order).toEqual(['intent', 'asked', 'starts', 'handler', 'result']);
    order.length = 0;
    answer = 'reject';
    await tools.invokeToolWithRuntimeControl('terminal_run_command', { command: 'npm install left-pad' }, token, undefined, 'chat-1');
    expect(order).toEqual(['intent', 'asked', 'result']);
  });

  it('records a refusal as the result, in its real words', async () => {
    const seen: string[] = [];
    const { tools, permissions } = rig();
    permissions.markHeartbeatSession('bg-1');
    tools.setInvocationTap({
      isBound: () => true,
      toolWillRun: async () => undefined,
      toolDidRun: async (_id, _name, result) => { seen.push(result.content); },
    });
    await tools.invokeToolWithRuntimeControl('add_row', {}, token, undefined, 'bg-1');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('nobody to ask');
  });

  it('leaves a session it is not following alone', async () => {
    const { tools, permissions } = rig();
    permissions.markCompanionSession('run-1');
    const will = vi.fn(async () => undefined);
    tools.setInvocationTap({ isBound: () => false, toolWillRun: will, toolDidRun: vi.fn(async () => undefined) });
    await tools.invokeToolWithRuntimeControl('add_row', {}, token, undefined, 'run-1');
    expect(will).not.toHaveBeenCalled();
  });
});
