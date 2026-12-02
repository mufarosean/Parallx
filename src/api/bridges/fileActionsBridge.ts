// fileActionsBridge.ts — the `parallx.fileActions` namespace: what a tool can do with a file
//
// A tool that takes files in offers what it would do with one
// (`registerProvider`); a tool that shows files asks for every offer on a
// file (`actionsFor`) and hears when the offers change (a tool turned on or
// off). Everything a tool registers here stops when the tool does.

import type { IDisposable } from '../../platform/lifecycle.js';
import { fileActionsFor, onDidChangeFileActionProviders, registerFileActionProvider, type IFileAction, type IFileActionFile, type IFileActionProvider } from '../../services/fileActions.js';

/** What `api.fileActions` is: the object `createFileActionsApi` builds, typed once here. */
export type FileActionsApi = ReturnType<typeof createFileActionsApi>;

export function createFileActionsApi(toolId: string, subscriptions: IDisposable[]) {
  const keep = <T extends IDisposable>(d: T): T => { subscriptions.push(d); return d; };
  return Object.freeze({
    /** Offer what this tool would do with a file. Gone when the tool stops. */
    registerProvider: (provider: Omit<IFileActionProvider, 'toolId'>): IDisposable => keep(registerFileActionProvider({
      id: provider.id,
      displayName: provider.displayName,
      toolId,
      actionFor: (file) => provider.actionFor(file),
      run: (file) => provider.run(file),
    })),
    /** Every action the tools that are on offer for a file now. */
    actionsFor: (file: IFileActionFile): readonly IFileAction[] => fileActionsFor(file),
    /** Fires when a tool's offers come or go. */
    onDidChangeProviders: (listener: () => void): IDisposable => keep(onDidChangeFileActionProviders(() => listener())),
  });
}
