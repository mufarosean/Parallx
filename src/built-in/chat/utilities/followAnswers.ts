// followAnswers.ts — the chat's answers for other tools (api.chat.onDidAnswer,
// api.chat.onDidWrite): the words of the latest one, as it grows and once it
// is done, without the thinking or the tools it used.

import type { IDisposable } from '../../../platform/lifecycle.js';
import type { Event } from '../../../platform/events.js';
import { ChatContentPartKind, type IChatSession } from '../../../services/chatTypes.js';
import { answersFollowed, noteChatAnswer, noteChatWriting, type IChatAnswer } from '../../../services/shownChat.js';

export interface IAnsweringChat {
  readonly onDidChangeSession: Event<string>;
  readonly onDidCompleteRequest?: Event<{ readonly sessionId: string }>;
  getSession(id: string): Pick<IChatSession, 'messages'> | undefined;
}

export function followAnswers(chat: IAnsweringChat): IDisposable[] {
  const read = (sessionId: string, done: boolean): IChatAnswer | undefined => {
    const pair = chat.getSession(sessionId)?.messages.at(-1); if (!pair) return undefined;
    const all = pair.response.parts, parts: { text: string; whole: boolean }[] = []; let tools = 0;
    all.forEach((p, i) => {
      if (p.kind === ChatContentPartKind.ToolInvocation) tools++;
      if (p.kind === ChatContentPartKind.Markdown) { const text = (p as { content: string }).content.trim(); if (text) parts.push({ text, whole: done || i < all.length - 1 }); }
    });
    return { sessionId, text: parts.map((p) => p.text).join('\n\n'), to: pair.request.text, id: pair.request.requestId, parts, tools };
  };
  let told = '';
  const out: IDisposable[] = [chat.onDidChangeSession((sessionId) => {
    if (!answersFollowed() || (chat.getSession(sessionId)?.messages.at(-1)?.response.isComplete ?? true)) return;
    const a = read(sessionId, false); if (!a) return;
    const now = `${a.tools}|${a.parts.length}|${a.parts.at(-1)?.whole}|${a.text}`; if (now === told || (!a.text && !a.tools)) return;
    told = now; noteChatWriting(a);
  })];
  if (chat.onDidCompleteRequest) out.push(chat.onDidCompleteRequest(({ sessionId }) => { const a = read(sessionId, true); told = ''; if (a) noteChatAnswer(a); }));
  return out;
}
