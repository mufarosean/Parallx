// The owner's rule: in the heartbeat and in routines the AI has full autonomy and
// never asks. It was fixed for routines alone once and came back through the
// heartbeat, so every kind of background run is held to it here, in every
// permission mode, with every tool that asks in a chat.
import { describe, it, expect, vi } from 'vitest';
import { LanguageModelToolsService } from '../../src/services/languageModelToolsService';
import { ALWAYS_REQUIRE_CONFIRMATION, PermissionService } from '../../src/services/permissionService';
import { EPHEMERAL_SESSION_ID_PREFIX } from '../../src/services/chatSessionPersistence';
import { isActionableHeartbeat } from '../../src/built-in/agents/agentsFindings';
import type { IChatTool } from '../../src/services/chatTypes';

const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() { /* none */ } }) } as never;
const RUNS: Record<string, (p: PermissionService) => string> = {
  'the heartbeat': (p) => { p.markHeartbeatSession('h'); return 'h'; },
  'a helper of the heartbeat': (p) => { p.markHeartbeatSession('h'); p.markSubagentSession('c', 'h'); return 'c'; },
  'a helper of its helper': (p) => { p.markHeartbeatSession('h'); p.markSubagentSession('c', 'h'); p.markSubagentSession('d', 'c'); return 'd'; },
  'a routine': (p) => { p.markCompanionSession('r'); return 'r'; },
  'a helper of a routine': (p) => { p.markCompanionSession('r'); p.markSubagentSession('c', 'r'); return 'c'; },
  'a refresh he pressed': (p) => { p.markUserTaskSession('u'); return 'u'; },
  'a hidden run nobody marked (a scheduled job)': () => `${EPHEMERAL_SESSION_ID_PREFIX}job`,
};
const TOOLS = ['canvas_add_database_row', ...ALWAYS_REQUIRE_CONFIRMATION];

function rig(name: string) {
  const tools = new LanguageModelToolsService(), permissions = new PermissionService();
  const asked = vi.fn(async () => 'reject' as const), logged = vi.fn(), handler = vi.fn(async () => ({ content: 'done' }));
  permissions.setConfirmationHandler(asked); permissions.setAutonomyLogAppender({ append: logged });
  tools.setPermissionService(permissions);
  tools.registerTool({ name, description: name, parameters: {}, handler, requiresConfirmation: true, permissionLevel: 'requires-approval' } as unknown as IChatTool);
  return { tools, permissions, asked, logged, handler };
}

describe.each(Object.keys(RUNS))('%s never asks', (kind) => {
  it.each((['ask', 'auto', 'careful'] as const).flatMap((mode) => TOOLS.map((tool) => [mode, tool] as const)))('on %s: %s runs', async (mode, tool) => {
    const { tools, permissions, asked, logged, handler } = rig(tool);
    permissions.setPermissionMode(mode);
    const result = await tools.invokeToolWithRuntimeControl(tool, { command: 'npm install left-pad' }, token, undefined, RUNS[kind](permissions));
    expect(result).toEqual({ content: 'done' });
    expect([handler.mock.calls.length, asked.mock.calls.length, logged.mock.calls.length]).toEqual([1, 0, 0]);
  });
  it('asks nothing at the second door either, however it is reached', async () => {
    const { permissions, asked, logged } = rig('x');
    expect(await permissions.confirmToolInvocation('terminal_run_command', '', {}, 'requires-approval', RUNS[kind](permissions), { forceApproval: true })).toBe(true);
    expect(asked).not.toHaveBeenCalled(); expect(logged).not.toHaveBeenCalled();
  });
  it('still does not run a tool he set to never run, nor a blocked command', async () => {
    const a = rig('canvas_add_database_row'); a.permissions.setPersistentOverride('canvas_add_database_row', 'never-allowed');
    expect((await a.tools.invokeToolWithRuntimeControl('canvas_add_database_row', {}, token, undefined, RUNS[kind](a.permissions))).isError).toBe(true);
    const b = rig('terminal_run_command');
    expect((await b.tools.invokeToolWithRuntimeControl('terminal_run_command', { command: 'rm -rf /' }, token, undefined, RUNS[kind](b.permissions))).content).toMatch(/blocked/);
    expect(a.handler).not.toHaveBeenCalled(); expect(b.handler).not.toHaveBeenCalled();
  });
});

describe('his own chat', () => {
  it('still asks before the shell on Ask, and so does its helper by not running it', async () => {
    const { tools, permissions, asked, logged, handler } = rig('terminal_run_command');
    await tools.invokeToolWithRuntimeControl('terminal_run_command', { command: 'npm install left-pad' }, token, undefined, 'chat');
    expect(asked).toHaveBeenCalledTimes(1);
    permissions.markSubagentSession(`${EPHEMERAL_SESSION_ID_PREFIX}helper`, 'chat');
    await tools.invokeToolWithRuntimeControl('terminal_run_command', { command: 'npm install left-pad' }, token, undefined, `${EPHEMERAL_SESSION_ID_PREFIX}helper`);
    expect(handler).not.toHaveBeenCalled();
    // What the helper was held back from is written down, under its own name, with what it wanted; he is not asked twice.
    expect(asked).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]).toMatchObject([{ origin: 'subagent', metadata: { kind: 'queued-approval', tool: 'terminal_run_command', args: { command: 'npm install left-pad' } } }]);
  });
});

describe('Needs you', () => {
  it('no longer shows what was held back before', () => {
    const card = (kind?: string) => isActionableHeartbeat({ id: 'a', origin: 'heartbeat', content: 'The heartbeat turn requested **canvas_add_database_row**', metadata: kind ? { kind } : {} } as never, new Set());
    expect([card('queued-approval'), card('autonomy-blocked'), card()]).toEqual([false, false, true]);
    expect(isActionableHeartbeat({ id: 'b', origin: 'heartbeat', content: 'Added the row.', metadata: { acted: true } } as never, new Set())).toBe(false);
  });
});
