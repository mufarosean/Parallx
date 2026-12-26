// speechCommands.ts — where a tool that listens or speaks meets the others
//
// The core has no voice. A tool that listens asks `commands.spoken` which
// words run which command; a tool that speaks gives itself to
// `speech.setSpeaker` while it runs; and any tool with something a person who
// may not be looking should hear (a question it waits on) runs `speech.say`,
// which answers false when nothing speaks.

import type { CommandDescriptor } from './commandTypes.js';
import type { ICommandService } from '../services/serviceTypes.js';

type Speaker = (text: string) => boolean | Promise<boolean>;
let speaker: Speaker | null = null;

export const spokenCommands: CommandDescriptor = {
  id: 'commands.spoken',
  title: 'Get Spoken Commands',
  category: 'Speech',
  handler: (ctx) => [...(ctx.getService<ICommandService>('ICommandService')?.getCommands().values() ?? [])].filter((c) => c.spoken?.length).map((c) => ({ id: c.id, title: c.title, words: [...c.spoken!] })),
};

/** Runs with the function that speaks; returns what takes it back. */
export const setSpeaker: CommandDescriptor = {
  id: 'speech.setSpeaker',
  title: 'Set What Speaks',
  category: 'Speech',
  handler: (_ctx, speak: unknown) => {
    if (typeof speak !== 'function') return undefined;
    speaker = speak as Speaker;
    return { dispose: () => { if (speaker === speak) speaker = null; } };
  },
};

/** Says the text aloud when a tool that speaks is on and speaking is wanted now; false when not. */
export const say: CommandDescriptor = {
  id: 'speech.say',
  title: 'Say Aloud',
  category: 'Speech',
  handler: async (_ctx, text: unknown) => (typeof text === 'string' && text.trim() && speaker ? (await speaker(text.trim())) === true : false),
};
