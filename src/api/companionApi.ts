// companionApi.ts — api.companion: what a tool tells the companion.
//
// A tool that is turned on registers what it holds (its records), what it
// expects to come true, says what happened in its work, and reports a run of
// its own AI work as it goes. Everything registered here is the tool's and is
// disposed with it: turned off, it is gone at once. What it wrote to the
// record stays.

import type { IDisposable } from '../platform/lifecycle.js';
import type { ServiceCollection } from '../services/serviceCollection.js';
import { ICompanionService } from '../services/companion/companionService.js';
import type { IToolExpectationProvider, IToolRecordSource } from '../services/companion/companionTools.js';

const NOTHING: IDisposable = { dispose: () => { /* nothing was registered */ } };

export function createCompanionApi(toolId: string, toolName: string, services: ServiceCollection, subscriptions: IDisposable[]) {
  const keep = (d: IDisposable): IDisposable => { subscriptions.push(d); return d; };
  const companion = () => (services.has(ICompanionService) ? services.get(ICompanionService) : undefined);
  return Object.freeze({
    /** Say what this tool holds: found by search and by the AI while the tool is on. */
    registerRecords: (source: IToolRecordSource): IDisposable => {
      const c = companion();
      return c ? keep(c.registerRecords(toolId, source, toolName)) : NOTHING;
    },
    /** Say what this tool expects to come true, each with when it falls due. */
    registerExpectations: (provider: IToolExpectationProvider): IDisposable => {
      const c = companion();
      return c ? keep(c.registerExpectations(toolId, provider, toolName)) : NOTHING;
    },
    /** Something happened in this tool's work, in its own terms. */
    note: (event: { verb: string; object: string; detail?: string; uri?: string }): void => {
      void companion()?.note(toolId, event);
    },
    /**
     * A tool that saves a moment after a change (an editor that waits for a
     * pause) says how to save now, so its late write counts as the call that
     * caused it when that call is taken back.
     */
    registerSettle: (settle: () => Promise<void>): IDisposable => {
      const c = companion();
      return c && typeof settle === 'function' ? keep(c.undo.registerSettle(settle)) : NOTHING;
    },
    /** Report a run of this tool's own AI work as it goes. */
    beginRun: (run: { label: string }) => {
      const c = companion();
      if (c) return c.beginToolRun(toolId, run?.label ?? '');
      return { report: () => { /* no record in this window */ }, end: () => { /* no record in this window */ } };
    },
  });
}
