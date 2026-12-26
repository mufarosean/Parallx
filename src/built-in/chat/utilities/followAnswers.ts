// followAnswers.ts — the chat's answers for other tools (api.chat.onDidAnswer,
// api.chat.onDidWrite): the words of the latest one, as it grows and once it
// is done, without the thinking or the tools it used.

import type { IDisposable } from '../../../platform/lifecycle.js';
import type { Event } from '../../../platform/events.js';
import { ChatContentPartKind, type IChatSession } from '../../../services/chatTypes.js';
import { answersFollowed, noteChatAnswer, noteChatWriting } from '../../../services/shownChat.js';

export interface IAnsweringChat {
  readonly onDidChangeSession: Event<string>;
  readonly onDidCompleteRequest?: Event<{ readonly sessionId: string }>;
  getSession(id: string): Pick<IChatSession, 'messages'> | undefined;
}

export function followAnswers(chat: IAnsweringChat): IDisposable[] {
  const last = (sessionId: string) => chat.getSession(sessionId)?.messages.at(-1)?.response;
  const words = (r: ReturnType<typeof last>): string => (r?.parts ?? []).map((p) => (p.kind === ChatContentPartKind.Markdown ? (p as { content: string }).content : '')).join('\n\n').trim();
  let told = '';
  const out: IDisposable[] = [chat.onDidChangeSession((sessionId) => {
    if (!answersFollowed()) return;
    const r = last(sessionId); if (!r || r.isComplete) return;
    const text = words(r); if (!text || text === told) return;
    told = text; noteChatWriting({ sessionId, text });
  })];
  if (chat.onDidCompleteRequest) out.push(chat.onDidCompleteRequest(({ sessionId }) => { const text = words(last(sessionId)); told = ''; if (text) noteChatAnswer({ sessionId, text }); }));
  return out;
}
