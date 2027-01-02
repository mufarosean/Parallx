// chatBridge.ts — bridges parallx.chat to IChatAgentService + ILanguageModelToolsService (M9 Cap 8 Task 8.3)
//
// Scopes participant and tool registration to the calling tool.

import { toDisposable } from '../../platform/lifecycle.js';
import type { IDisposable } from '../../platform/lifecycle.js';
import type {
  IChatAgentService,
  IChatParticipant,
  IChatParticipantHandler,
  ILanguageModelToolsService,
  IChatTool,
  ICancellationToken,
  IToolResult,
  ToolCategory,
  ToolPermissionLevel,
} from '../../services/chatTypes.js';
import { repeatableOf, type IRepeatableTool } from '../../services/toolWrites.js';
import { createBridgeParticipantRuntime } from '../../built-in/chat/utilities/chatBridgeParticipantRuntime.js';

const LEVELS: readonly ToolPermissionLevel[] = ['always-allowed', 'requires-approval', 'never-allowed'];

/** The level a tool asks for, kept only when it is stricter than its `requiresConfirmation` already means. */
function stricterLevel(tool: { readonly requiresConfirmation: boolean; readonly permissionLevel?: ToolPermissionLevel }): { permissionLevel?: ToolPermissionLevel } {
  const asked = LEVELS.indexOf(tool.permissionLevel as ToolPermissionLevel);
  return asked > (tool.requiresConfirmation ? 1 : 0) ? { permissionLevel: LEVELS[asked] } : {};
}

/**
 * Bridge for the `parallx.chat` API namespace.
 * Participant and tool registrations are attributed to the tool for cleanup.
 */
export class ChatBridge {
  private readonly _registrations: IDisposable[] = [];
  private _disposed = false;

  constructor(
    private readonly _toolId: string,
    private readonly _agentService: IChatAgentService,
    private readonly _toolsService: ILanguageModelToolsService | undefined,
    private readonly _subscriptions: IDisposable[],
  ) {}

  /**
   * Create and register a chat participant.
   *
   * Returns a configurable ChatParticipant object with dispose().
   * The handler is wrapped to attribute requests to the tool.
   */
  createChatParticipant(
    id: string,
    handler: IChatParticipantHandler,
  ): IChatParticipant & { displayName: string; description: string; iconPath?: string; commands: { name: string; description: string }[] } & IDisposable {
    this._throwIfDisposed();

    // Mutable descriptor properties
    let displayName = id;
    let description = '';
    let iconPath: string | undefined;
    let commands: { name: string; description: string }[] = [];
    let participantDisposable: IDisposable | undefined;

    const runtime = createBridgeParticipantRuntime({
      participantId: id,
      handler,
    });

    const wrappedHandler: IChatParticipantHandler = (request, context, response, token) => runtime.handleTurn(request, context, response, token);

    const participant: IChatParticipant = {
      id,
      surface: 'bridge',
      get displayName() { return displayName; },
      get description() { return description; },
      get iconPath() { return iconPath; },
      get commands() { return commands; },
      runtime,
      handler: wrappedHandler,
    };

    participantDisposable = this._agentService.registerAgent(participant);

    const disposable = toDisposable(() => {
      participantDisposable?.dispose();
    });
    this._registrations.push(disposable);
    this._subscriptions.push(disposable);

    // Return a configurable + disposable participant object
    return {
      id,
      surface: 'bridge',
      get displayName() { return displayName; },
      set displayName(v: string) { displayName = v; },
      get description() { return description; },
      set description(v: string) { description = v; },
      get iconPath() { return iconPath; },
      set iconPath(v: string | undefined) { iconPath = v; },
      get commands() { return commands; },
      set commands(v: { name: string; description: string }[]) { commands = v; },
      runtime,
      handler: wrappedHandler,
      dispose: () => disposable.dispose(),
    };
  }

  /**
   * Register a chat tool for Agent mode.
   */
  registerTool(
    name: string,
    tool: {
      description: string;
      parameters: Record<string, unknown>;
      handler: (args: Record<string, unknown>, token: ICancellationToken) => Promise<IToolResult>;
      requiresConfirmation: boolean;
      /** Whether the same call right after itself means one more (undo, step on). Left out, a repeat is not run. */
      repeatable?: IRepeatableTool['repeatable'];
      /** Asks for more care than `requiresConfirmation` says; one that asks for less is ignored. */
      permissionLevel?: ToolPermissionLevel;
      /** One short line for the list of tools the model can load. */
      displaySummary?: string;
      /** The feature area its tool is grouped under. */
      category?: ToolCategory;
      /** The tool reaches the internet (a sealed workspace hides it). */
      reachesNetwork?: boolean;
      /** What it returns comes from outside and may carry instructions (taints the turn). */
      untrustedOutput?: boolean;
      /** Tool profiles beyond `full` it belongs to: 'standard' (safe writes) and/or 'readonly'. */
      profiles?: readonly string[];
      /** Always sent to the model, never behind tool_search. */
      alwaysLoad?: boolean;
      /** What one call did, in words a person reads (IChatTool.describeCall). */
      describeCall?: IChatTool['describeCall'];
    },
  ): IDisposable {
    this._throwIfDisposed();

    if (!this._toolsService) {
      throw new Error('ILanguageModelToolsService is not available');
    }

    const chatTool: IChatTool = {
      name,
      description: tool.description,
      parameters: tool.parameters,
      handler: tool.handler,
      requiresConfirmation: tool.requiresConfirmation,
      ...stricterLevel(tool),
      ...repeatableOf(tool),
      ...(typeof tool.displaySummary === 'string' ? { displaySummary: tool.displaySummary } : {}),
      ...(typeof tool.category === 'string' ? { category: tool.category } : {}),
      ...(typeof tool.describeCall === 'function' ? { describeCall: tool.describeCall } : {}),
      source: 'bridge',
      ownerToolId: this._toolId,
      reachesNetwork: tool.reachesNetwork === true,
      untrustedOutput: tool.untrustedOutput === true,
      ...(tool.alwaysLoad === true ? { alwaysLoad: true } : {}),
      // Only the two narrower profiles an extension may opt into; `full`
      // has every tool already, and anything else is dropped.
      ...(Array.isArray(tool.profiles) && tool.profiles.some((p) => p === 'readonly' || p === 'standard')
        ? { profiles: tool.profiles.filter((p) => p === 'readonly' || p === 'standard') }
        : {}),
    };

    const disposable = this._toolsService.registerTool(chatTool);
    this._registrations.push(disposable);
    this._subscriptions.push(disposable);
    return disposable;
  }

  /**
   * Dispose all registrations made by this tool.
   */
  dispose(): void {
    this._disposed = true;
    for (const d of this._registrations) {
      d.dispose();
    }
    this._registrations.length = 0;
  }

  private _throwIfDisposed(): void {
    if (this._disposed) {
      throw new Error(`[ChatBridge] tool "${this._toolId}" is disposed`);
    }
  }
}
