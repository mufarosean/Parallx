// skillDraftTool.ts — the AI drafts a skill; you decide whether it is one.
//
// docs/SKILL_AUTHORING_BRIEF.md step 1 ("We do need a self-authoring for
// skills system"). skill_draft writes `.parallx/skills/_drafts/<name>/SKILL.md`.
// The skill loader reads only `.parallx/skills/<name>/SKILL.md`, so a draft
// is never callable: it waits for Add, Review or Dismiss from whichever view
// lists drafts (the parallx.skills.* commands, chat/utilities/skillDraftCommands.ts). The draft says it was written by
// the agent and which chat it came from; that mark stays after Add.

import type { IChatTool, IChatToolInvocationCallContext, IToolResult, ICancellationToken, ToolPermissionLevel } from '../../../services/chatTypes.js';
import type { IBuiltInToolFileSystem, IBuiltInToolFileWriter } from '../chatTypes.js';
import { answering, flagArg, textArg, textListArg, wordsArg } from './toolArgs.js';
import { checkpointSafely } from './writeTools.js';

export const SKILL_DRAFTS_DIR = '.parallx/skills/_drafts';
const NAME = /^[a-z0-9][a-z0-9-]{1,39}$/;

/** A YAML scalar on one line, quoted when it needs to be. */
function scalar(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return /[:#[\]{}"']|^[-?!&*|>%@`]/.test(one) ? `"${one.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : one;
}

/** The SKILL.md a draft is written as. */
export function draftSkillFile(input: { name: string; description: string; steps: string; allowedTools?: readonly string[]; sessionId?: string }): string {
  const lines = [
    '---',
    `name: ${input.name}`,
    `description: ${scalar(input.description)}`,
    'version: 0.1.0',
    'author: agent',
    'source: agent',
    ...(input.sessionId ? [`derived-from: ${input.sessionId}`] : []),
    'kind: workflow',
    'user-invocable: true',
    ...(input.allowedTools?.length ? [`allowed-tools: [${input.allowedTools.join(', ')}]`] : []),
    '---',
    '',
    input.steps.trim(),
    '',
  ];
  return lines.join('\n');
}

export function createSkillDraftTool(writer: IBuiltInToolFileWriter | undefined, fs?: IBuiltInToolFileSystem): IChatTool {
  return {
    name: 'skill_draft',
    displaySummary: 'Draft a reusable skill for the user to review.',
    description: 'Draft a reusable skill: the steps for a task the user will want done again. '
      + 'Use when the user asks you to remember how to do something, or after a long task they are likely to repeat. '
      + 'It is saved as a draft for the user to review; it cannot be used until they add it. '
      + '`description` is when to use it (it is what makes the skill come up), so name the situations and words that call for it. '
      + '`steps` is Markdown: numbered steps, general (three rows done means "every row"), with the fixed values written as {{name}} placeholders the user fills in. '
      + 'Mark each step that changes something (writes, sends, deletes) with "(changes things)".',
    parameters: {
      type: 'object',
      required: ['name', 'description', 'steps'],
      properties: {
        name: { type: 'string', description: 'kebab-case, 2 to 40 characters, e.g. weekly-budget-review.' },
        description: { type: 'string', description: 'When to use it, in one or two sentences.' },
        steps: { type: 'string', description: 'The procedure, in Markdown.' },
        allowedTools: { type: 'array', items: { type: 'string' }, description: 'The tools the steps need, by exact name.' },
        replace: { type: 'boolean', description: 'true to write over a draft of this name that is waiting for review. Without it that is refused.' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'memory', // a learned procedure, kept for review
    handler: answering(async (args, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> => {
      if (!writer) return { content: 'skill_draft needs a workspace folder, and none is open.', isError: true };
      const name = wordsArg(args, 'name') ?? '';
      const description = wordsArg(args, 'description') ?? '';
      const steps = textArg(args, 'steps') ?? '';
      if (!NAME.test(name)) return { content: '`name` must be kebab-case, 2 to 40 characters (a-z, 0-9, -).', isError: true };
      if (!description) return { content: '`description` is required: when to use the skill.', isError: true };
      if (!steps.trim()) return { content: '`steps` is required: the procedure, in Markdown.', isError: true };
      const allowedTools = textListArg(args, 'allowedTools');
      const badTools = (allowedTools ?? []).filter((t) => !/^[\w.-]+$/.test(t));
      if (badTools.length) return { content: `\`allowedTools\` takes exact tool names; ${badTools.map((t) => `"${t}"`).join(', ')} is not one. Nothing was written.`, isError: true };
      const path = `${SKILL_DRAFTS_DIR}/${name}/SKILL.md`;
      let prior: string | null = null;
      if (fs && await fs.exists(path)) {
        prior = (await fs.readFileContent(path)).content;
        if (flagArg(args, 'replace') !== true) {
          return { content: `A draft named "${name}" is already waiting for the user's review. Nothing was written. Use another name, or send it again with replace: true to write over it. It says:\n${prior.slice(0, 1_500)}${prior.length > 1_500 ? `\n… (${prior.length} characters in all)` : ''}`, isError: true };
        }
      }
      const note = checkpointSafely(path, prior, 'skill_draft', undefined);
      await writer.writeFile(path, draftSkillFile({ name, description, steps, allowedTools, sessionId: invocation?.sessionId }));
      return { content: `${prior === null ? 'Drafted' : 'Replaced the draft of'} the skill "${name}" (${path})${note}. It waits for the user to review it and decide whether to add it; until then it cannot be used. Tell them a draft is waiting for their review.` };
    }),
  };
}
