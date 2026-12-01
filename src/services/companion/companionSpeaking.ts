// companionSpeaking.ts — how the companion speaks first, and how he answers.
//
// Two tools for the model (tell him, ask him), two commands for his reaction,
// and the way a turn of the model is run for the loop. No tool is named here.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { IChatTool, ICancellationToken, IToolResult, ToolPermissionLevel } from '../chatTypes.js';
import type { CompanionService } from './companionService.js';

interface Commands {
  registerCommand(command: { id: string; title: string; category?: string; handler: (accessor: unknown, ...args: unknown[]) => unknown }): IDisposable;
  executeCommand(id: string, ...args: unknown[]): Promise<unknown>;
}

function text(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }

export function createSpeakingTools(companion: CompanionService): IChatTool[] {
  return [
    {
      name: 'companion_tell',
      displaySummary: 'Tell him something he should know.',
      description:
        'TELL the owner something worth his attention when he did not ask: it is kept for him in Companion until he reacts, and nothing interrupts him. '
        + 'Use it from background work only, at most once for one thing, in one or two plain sentences. '
        + 'Set `about` to the id of the expectation it concerns. Set `offer` only when there is one concrete thing you could do for him about it: he can then say Do It.',
      parameters: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string', description: 'What he should know, in plain words.' },
          about: { type: 'string', description: 'The id of the expectation this is about.' },
          offer: { type: 'string', description: 'One thing you could do about it, in words. Leave out if there is none.' },
        },
      },
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const words = text(args['text']);
        if (!words) return { content: 'Nothing was told: `text` is empty.', isError: true };
        const id = await companion.noticing.raise('notice', { text: words, about: text(args['about']), offer: text(args['offer']) });
        return id === undefined
          ? { content: 'It was not kept for him: he has asked not to be told about this, or there is nowhere to keep it.' }
          : { content: 'It is kept for him in Companion. He will see it when he looks; do not tell him again.' };
      },
    },
    {
      name: 'companion_ask',
      displaySummary: 'Ask him something for later.',
      description:
        'ASK the owner a question you need answered for work that comes later. It does not wait: carry on with what you can do now. '
        + 'His answer is given to you the next time this work is tried. Set `about` to the id of the expectation the answer is for.',
      parameters: {
        type: 'object',
        required: ['question'],
        properties: {
          question: { type: 'string', description: 'The question, in plain words, answerable in a sentence.' },
          about: { type: 'string', description: 'The id of the expectation the answer is for.' },
        },
      },
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const words = text(args['question']);
        if (!words) return { content: 'Nothing was asked: `question` is empty.', isError: true };
        const id = await companion.noticing.raise('question', { text: words, about: text(args['about']) });
        return id === undefined
          ? { content: 'It was not kept for him: there is nowhere to keep it.' }
          : { content: 'The question is kept for him in Companion. Do not wait for the answer: go on with what you can do now.' };
      },
    },
  ];
}

/** His reactions as commands, and the model's turn for the loop. */
export function wireSpeaking(companion: CompanionService, commands: Commands): IDisposable[] {
  companion.noticing.attachTurn(async ({ text: task, label }) => {
    const result = await commands.executeCommand('chat.runBackgroundPrompt', {
      text: task, origin: 'companion', originLabel: label, initiator: 'companion',
    }) as { ok?: boolean; resultText?: string; error?: string } | undefined;
    return { ok: result?.ok === true, text: result?.resultText ?? result?.error ?? '' };
  });
  return [
    { dispose: () => companion.noticing.attachTurn(undefined) },
    commands.registerCommand({
      id: 'companion.react',
      title: 'Companion: React To What It Told You',
      category: 'Companion',
      handler: async (_accessor, args?: unknown) => {
        const a = (args ?? {}) as { noticeId?: unknown; verdict?: unknown };
        if (typeof a.noticeId !== 'number' || (a.verdict !== 'do-it' && a.verdict !== 'not-now' && a.verdict !== 'stop')) {
          throw new Error('companion.react needs { noticeId, verdict: "do-it" | "not-now" | "stop" }.');
        }
        await companion.react(a.noticeId, a.verdict);
      },
    }),
    commands.registerCommand({
      id: 'companion.answer',
      title: 'Companion: Answer What It Asked',
      category: 'Companion',
      handler: async (_accessor, args?: unknown) => {
        const a = (args ?? {}) as { noticeId?: unknown; text?: unknown };
        if (typeof a.noticeId !== 'number' || typeof a.text !== 'string') throw new Error('companion.answer needs { noticeId, text }.');
        await companion.answer(a.noticeId, a.text);
      },
    }),
  ];
}
