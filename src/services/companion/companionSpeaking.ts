// companionSpeaking.ts — how the companion speaks first, and how he answers.
//
// Two tools for the model (tell him, ask him), two commands for his reaction,
// and the way a turn of the model is run for the loop. No tool is named here.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { IChatTool, IChatToolInvocationCallContext, ICancellationToken, IToolResult, ToolPermissionLevel } from '../chatTypes.js';
import type { CompanionService } from './companionService.js';
import { minuteWords } from './companionLearning.js';
import { runAbout } from './companionNoticing.js';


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
        'TELL the owner something worth his attention when he did not ask: it waits for him in the bell until he reacts. '
        + 'Use it from background work only, at most once for one thing, in one or two plain sentences. '
        + 'In a routine\'s run, `about` is that routine unless you set it. Set `offer` only when there is one concrete thing you could do for him about it: he can then say Do It.',
      parameters: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string', description: 'What he should know, in plain words.' },
          about: { type: 'string', description: 'The id of the expectation this is about.' },
          offer: { type: 'string', description: 'One thing you could do about it, in words. Leave out if there is none.' },
        },
      },
      describeCall: (args, r) => ({ icon: 'bell', noun: ['notice', 'notices'], failed: 'could not be told', what: String(args['text'] ?? ''), ...(/^It waits/.test(r.content) ? { made: `Told you: ${String(args['text'] ?? '')}` } : {}) }),
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      async handler(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
        const words = text(args['text']);
        if (!words) return { content: 'Nothing was told: `text` is empty.', isError: true };
        const id = await companion.noticing.raise('notice', { text: words, about: text(args['about']) || runAbout(companion.expectationOf(invocation?.sessionId), Date.now()), offer: text(args['offer']) });
        return id === undefined
          ? { content: 'It was not kept for him: he has asked not to be told about this, or there is nowhere to keep it.' }
          : { content: 'It waits for him in the bell. Do not tell him again.' };
      },
    },
    {
      name: 'companion_ask',
      displaySummary: 'Ask him something for later.',
      description:
        'ASK the owner a question you need answered to finish this work. It does not wait: carry on with what you can do now. '
        + 'He is told at once; when he answers, work that is not done yet is tried again with his answer. In a routine\'s run, `about` is that routine unless you set it.',
      parameters: {
        type: 'object',
        required: ['question'],
        properties: {
          question: { type: 'string', description: 'The question, in plain words, answerable in a sentence.' },
          about: { type: 'string', description: 'The id of the expectation the answer is for.' },
        },
      },
      describeCall: (args, r) => ({ icon: 'message-circle-question', noun: ['question', 'questions'], failed: 'could not be asked', what: String(args['question'] ?? ''), ...(/^The question waits/.test(r.content) ? { made: `Asked you: ${String(args['question'] ?? '')}` } : {}) }),
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      async handler(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
        const words = text(args['question']);
        if (!words) return { content: 'Nothing was asked: `question` is empty.', isError: true };
        const id = await companion.noticing.raise('question', { text: words, about: text(args['about']) || runAbout(companion.expectationOf(invocation?.sessionId), Date.now()) });
        return id === undefined
          ? { content: 'It was not kept for him: there is nowhere to keep it.' }
          : { content: 'The question waits for him in the bell. Do not wait for the answer: go on with what you can do now.' };
      },
    },
    {
      name: 'companion_learned',
      displaySummary: 'What has been learned of his habits.',
      description:
        'READ what has been learned from watching the owner work in this workspace: the time of day he usually gets to each recurring thing a tool holds as due, on how many days that was seen, '
        + 'and how he has answered what he was told (do it, not now, stop). Use it when he asks what you know of his habits or routine, or before suggesting when to do something.',
      parameters: { type: 'object', properties: {} },
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      async handler(): Promise<IToolResult> {
        const learning = companion.noticing.learning;
        const habits = await learning.listHabits();
        const verdicts = await learning.listVerdicts();
        if (habits.length === 0 && verdicts.length === 0) return { content: 'Nothing has been learned yet: no recurring thing has been seen done on two days, and he has not answered anything he was told.' };
        const names = new Map((await companion.listExpectations()).map((e) => [e.id, e.objective]));
        const lines = [
          ...habits.map((h) => `- ${h.objective}${h.toolName ? ` (${h.toolName})` : ''}: usually by ${minuteWords(h.usualMinute)}, seen on ${h.seen} of the last ${h.windowDays} days${h.forgotten ? ', forgotten at his request' : h.used ? '' : ', not used yet (too few days)'}`),
          ...verdicts.map((v) => `- Told about "${names.get(v.about) ?? v.about}": do it ${v.doIt}, not now ${v.notNow}, stop ${v.stop}`),
        ];
        return { content: lines.join('\n') };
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
      id: 'companion.forgetLearned',
      title: 'Companion: Forget One Of Your Usual Times',
      category: 'Companion',
      handler: async (_accessor, args?: unknown) => {
        const key = (args as { key?: unknown } | undefined)?.key;
        if (typeof key !== 'string' || !key) throw new Error('companion.forgetLearned needs { key }.');
        await companion.noticing.learning.forget(key);
        companion.noticing.announce();
      },
    }),
    commands.registerCommand({
      id: 'companion.speakAgain',
      title: 'Companion: Speak Of This Again',
      category: 'Companion',
      handler: async (_accessor, args?: unknown) => {
        const about = (args as { about?: unknown } | undefined)?.about;
        if (typeof about !== 'string' || !about) throw new Error('companion.speakAgain needs { about }.');
        await companion.noticing.learning.speakAgain(about);
        companion.noticing.announce();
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
