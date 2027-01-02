// agentsSkillDrafts.ts — the skills the agent drafted, waiting for an answer
// (docs/SKILL_AUTHORING_BRIEF.md step 2). Drawn under Suggested, in Routines.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { ParallxApi } from './agentsServices.js';

export interface ISkillDraft { readonly name: string; readonly description: string }

export async function readSkillDrafts(api: ParallxApi): Promise<readonly ISkillDraft[]> {
  return (await api.commands.executeCommand<{ drafts?: ISkillDraft[] }>('parallx.skills.drafts').catch(() => undefined))?.drafts ?? [];
}

/** What a draft's buttons run; after each the page is drawn again. */
export function registerSkillDraftCommands(api: ParallxApi, refresh: () => void): IDisposable[] {
  return [
    api.commands.registerCommand('agents.skill.review', (name: unknown) => api.commands.executeCommand('parallx.skills.openDraft', name)),
    api.commands.registerCommand('agents.skill.dismiss', async (name: unknown) => {
      const done = await api.commands.executeCommand('parallx.skills.dismissDraft', name).catch(() => false);
      refresh();
      return done;
    }),
    api.commands.registerCommand('agents.skill.add', async (name: unknown) => {
      const r = await api.commands.executeCommand<{ added?: boolean; reason?: string }>('parallx.skills.addDraft', name).catch(() => undefined);
      if (r && !r.added && r.reason) void api.window.showWarningMessage(r.reason);
      refresh();
      return r?.added === true;
    }),
  ];
}
