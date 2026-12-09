// companionBootstrap.ts — the companion is core's to build.
//
// Constructed after the workspace database is open and the routines are
// loaded, before any tool activates. It is joined here to the seams it
// listens at: the one place every tool call passes, the model's loop, the
// routines it fires. Chat attaches the half that can run a turn, later.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { ServiceCollection } from '../serviceCollection.js';
import { ICommandService, IDatabaseService, INotificationService } from '../serviceTypes.js';
import { IChatService, ILanguageModelsService, ILanguageModelToolsService } from '../chatTypes.js';
import type { LanguageModelsService } from '../languageModelsService.js';
import type { Event } from '../../platform/events.js';
import type { LanguageModelToolsService } from '../languageModelToolsService.js';
import { IWorkflowService } from '../workflows/workflowService.js';
import { setUnofferedToolHooks } from '../../openclaw/openclawUnofferedTool.js';
import { CompanionService, ICompanionService } from './companionService.js';
import { createCompanionTools, registerRecordsQuickOpen } from './companionReaders.js';
import type { IUndoBridge } from './companionUndo.js';
import { createSpeakingTools, wireSpeaking } from './companionSpeaking.js';
import { startCompanionBell } from './companionBell.js';
import { onDidRecordCheckpoint, readFileNow, restoreFile } from '../fileCheckpointService.js';
import { ILinkResolverService } from '../../links/linkResolverService.js';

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

  // Undo: the database layer notes what a call changes (and how to reverse
  // it); the checkpoint service says what a file held before.
  const bridge = (globalThis as { parallxElectron?: { database?: { undo?: IUndoBridge['undo'] } } }).parallxElectron?.database;
  companion.undo.attach(
    typeof bridge?.undo === 'function' ? { undo: (op, id, opts) => bridge.undo!(op, id, opts) } : undefined,
    { onDidRecordCheckpoint, readFileNow, restoreFile },
  );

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

  // A call for a tool the turn was not offered never runs: it is still in
  // the Record, with the real reason when the owner's own setting is why.
  setUnofferedToolHooks({
    explain: (name) => tools?.explainUnoffered?.(name),
    report: (sessionId, name, args, result) => companion.tap.toolRefused(sessionId, name, args, result),
  });
  disposables.push({ dispose: () => setUnofferedToolHooks(undefined) });

  // Every model call of a run the Record follows: its words as they stream,
  // and the owner's words to it put in front of the model.
  const models = services.tryGet(ILanguageModelsService) as LanguageModelsService | undefined;
  models?.setCallTap?.(companion.tap);
  if (models) disposables.push({ dispose: () => models.setCallTap?.(undefined) });

  // What the tools that are on told it, readable by the model and by Quick Open.
  if (tools) {
    for (const tool of [...createCompanionTools(companion), ...createSpeakingTools(companion)]) {
      try { disposables.push(tools.registerTool({ ...tool, alwaysLoad: true } as never)); } catch (err) { console.warn('[Companion] a tool could not be registered:', err); }
    }
  }
  const links = services.tryGet(ILinkResolverService);
  disposables.push(registerRecordsQuickOpen(companion, (uri) => { void links?.open(uri); }));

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
    disposables.push(...wireSpeaking(companion, commands as never));
    disposables.push(commands.registerCommand({
      id: 'companion.wake',
      title: 'Companion: Look At What Is Due',
      category: 'Companion',
      handler: async (_accessor, reason?: unknown) => {
        await companion.wake(typeof reason === 'string' ? reason : undefined);
      },
    }));
    disposables.push(commands.registerCommand({
      id: 'companion.undoEntry',
      title: 'Companion: Take Back One Change',
      category: 'Companion',
      handler: async (_accessor, args?: unknown) => {
        const a = (args ?? {}) as { entryId?: unknown; force?: unknown };
        if (typeof a.entryId !== 'number') throw new Error('companion.undoEntry needs { entryId }.');
        return companion.undo.entry(a.entryId, { force: a.force === true });
      },
    }));
    disposables.push(commands.registerCommand({
      id: 'companion.undoRun',
      title: 'Companion: Take Back A Run',
      category: 'Companion',
      handler: async (_accessor, args?: unknown) => {
        const a = (args ?? {}) as { attemptId?: unknown; runId?: unknown; force?: unknown };
        if (typeof a.attemptId !== 'string' && typeof a.runId !== 'string') throw new Error('companion.undoRun needs { attemptId } or { runId }.');
        return companion.undo.run({ ...(typeof a.attemptId === 'string' ? { attemptId: a.attemptId } : {}), ...(typeof a.runId === 'string' ? { runId: a.runId } : {}) }, { force: a.force === true });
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

  // What waits on him, and how routine runs ended, are told in the bell.
  const notifications = services.tryGet(INotificationService);
  if (notifications) {
    disposables.push(...startCompanionBell(companion, notifications, routines ?? undefined,
      (id, ...args) => (commands ? commands.executeCommand(id, ...args) : Promise.resolve(undefined))));
  }

  return disposables;
}
