// companionBootstrap.ts — the companion is core's to build.
//
// Constructed after the workspace database is open and the routines are
// loaded, before any tool activates. It is joined here to the seams it
// listens at: the one place every tool call passes, the model's loop, the
// routines it fires. Chat attaches the half that can run a turn, later.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { ServiceCollection } from '../serviceCollection.js';
import { ICommandService, IDatabaseService, IRuntimeHookRegistry } from '../serviceTypes.js';
import { IChatService, ILanguageModelToolsService } from '../chatTypes.js';
import type { Event } from '../../platform/events.js';
import type { LanguageModelToolsService } from '../languageModelToolsService.js';
import { IWorkflowService } from '../workflows/workflowService.js';
import { CompanionService, ICompanionService } from './companionService.js';

/** How long a prompt handed to chat is waited for to start. */
const CHAT_START_WAIT_MS = 15_000;

export function bootstrapCompanion(services: ServiceCollection): IDisposable[] {
  const disposables: IDisposable[] = [];
  const companion = new CompanionService();
  disposables.push(companion);
  services.registerInstance(ICompanionService, companion);

  const db = services.tryGet(IDatabaseService);
  if (db) {
    if (db.isOpen) companion.attachDatabase(db);
    disposables.push(db.onDidOpen(() => companion.attachDatabase(db)));
    disposables.push(db.onDidClose(() => companion.detachDatabase()));
  }

  const routines = services.tryGet(IWorkflowService);
  if (routines) {
    companion.attachRoutines(routines);
    // Once routines can run a turn, the loop can begin looking at what is due.
    disposables.push(routines.onDidStart(() => companion.start()));
  }

  // Every tool call of a run the Record follows is written down, before and after.
  const tools = services.tryGet(ILanguageModelToolsService) as LanguageModelToolsService | undefined;
  tools?.setInvocationTap?.(companion.tap);
  if (tools) disposables.push({ dispose: () => tools.setInvocationTap?.(undefined) });

  // The model's loop hands over its words as they stream, and asks for the owner's.
  const hooks = services.tryGet(IRuntimeHookRegistry);
  if (hooks) {
    disposables.push(hooks.registerTurnTap({
      takeInbox: (sessionId) => companion.tap.takeInbox(sessionId),
      onModelDelta: (sessionId, delta) => companion.tap.onModelDelta(sessionId, delta),
      onModelCallEnd: (sessionId) => companion.tap.onModelCallEnd(sessionId),
    }));
  }

  const commands = services.tryGet(ICommandService);
  // Continuing an attempt in chat: the turn goes in front of the owner, and
  // the companion learns which session it runs in from the request starting.
  const chat = services.tryGet(IChatService) as { onDidStartRequest?: Event<{ sessionId: string; text: string }> } | undefined;
  if (commands && chat?.onDidStartRequest) {
    const started = chat.onDidStartRequest;
    companion.attachChat({
      submit: (text) => new Promise<string | undefined>((resolve) => {
        let settled = false;
        const finish = (sessionId: string | undefined): void => {
          if (settled) return;
          settled = true;
          sub.dispose();
          clearTimeout(timer);
          resolve(sessionId);
        };
        const sub = started((e) => { if (e.text.trim() === text.trim()) finish(e.sessionId); });
        const timer = setTimeout(() => finish(undefined), CHAT_START_WAIT_MS);
        Promise.resolve(commands.executeCommand('chat.submitPrompt', { text })).catch(() => finish(undefined));
      }),
    });
  }
  if (commands) {
    disposables.push(commands.registerCommand({
      id: 'companion.wake',
      title: 'Companion: Look At What Is Due',
      category: 'Companion',
      handler: async (_accessor, reason?: unknown) => {
        await companion.wake(typeof reason === 'string' ? reason : undefined);
      },
    }));
    disposables.push(commands.registerCommand({
      id: 'companion.steer',
      title: 'Companion: Say Something To A Run',
      category: 'Companion',
      handler: async (_accessor, args?: unknown) => {
        const a = (args ?? {}) as { attemptId?: unknown; text?: unknown };
        if (typeof a.attemptId !== 'string' || typeof a.text !== 'string') {
          throw new Error('companion.steer needs { attemptId, text }.');
        }
        await companion.steer(a.attemptId, a.text);
      },
    }));
    disposables.push(commands.registerCommand({
      id: 'companion.continueInChat',
      title: 'Companion: Continue In Chat',
      category: 'Companion',
      handler: async (_accessor, args?: unknown) => {
        const a = (args ?? {}) as { attemptId?: unknown };
        if (typeof a.attemptId !== 'string') throw new Error('companion.continueInChat needs { attemptId }.');
        await companion.continueInChat(a.attemptId);
      },
    }));
  }

  return disposables;
}
