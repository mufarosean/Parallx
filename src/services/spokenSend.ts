// spokenSend.ts — a message that was said (ChatInputBox.send with `how`).
//
// People pause while they talk. What follows a pause is the rest of what was
// asked, not a second question waiting its turn, so nothing said is queued:
// it joins a message the chat has only begun to answer, and once the answer
// has acted (a tool was used) it turns that answer instead, nothing undone.

import { ChatContentPartKind, ChatRequestQueueKind, type IChatPendingRequest, type IChatAttachment, type IChatSendRequestOptions, type IChatSession, type IChatUserMessage } from './chatTypes.js';
import type { ChatSendHow } from './chatContributions.js';

export interface ISpokenChat {
  sendRequest(sessionId: string, message: string, options?: IChatSendRequestOptions): Promise<unknown>;
  cancelRequest(sessionId: string): void;
  queueRequest?(sessionId: string, message: string, kind: ChatRequestQueueKind, options?: IChatSendRequestOptions): IChatPendingRequest;
}

const join = (a: string, b: string): string => (!b ? a : `${a.trim().replace(/[.…]+$/, '')} ${/^(I|I'\w+)\b/.test(b) ? b : b.charAt(0).toLowerCase() + b.slice(1)}`);
type Session = Pick<IChatSession, 'id' | 'messages' | 'requestInProgress'>;
/** Requests whose answer was stopped to hear more: only these are taken up again. */
const _held = new Set<string>();
/** The last request here, when it is the one meant and its answer has done nothing yet. */
function begun(session: Session, message: string | undefined): IChatUserMessage | undefined {
  const last = session.messages.at(-1), want = message?.trim().toLowerCase(); if (!last || !want || !last.request.text.trim().toLowerCase().endsWith(want)) return undefined;
  if (!session.requestInProgress && !_held.has(last.request.requestId)) return undefined; // answered: it stays
  return last.response.parts.some((p) => p.kind === ChatContentPartKind.ToolInvocation) ? undefined : last.request;
}

/** More is being said: the answer is stopped if it has done nothing yet. */
export function holdSpoken(chat: Pick<ISpokenChat, 'cancelRequest'>, session: Session | undefined, message: string): string | undefined {
  const r = session?.requestInProgress ? begun(session, message) : undefined; if (!session || !r) return undefined;
  _held.add(r.requestId); chat.cancelRequest(session.id); return r.requestId;
}

export async function sendSpoken(chat: ISpokenChat, session: Session, text: string, how: ChatSendHow, attachments: readonly IChatAttachment[] = []): Promise<void> {
  const spoken = how.spoken, open = begun(session, how.joins), own = attachments.length ? { attachments } : {};
  if (open) {
    if (session.requestInProgress) { _held.add(open.requestId); chat.cancelRequest(session.id); }
    for (let i = 0; i < 250 && session.requestInProgress; i++) await new Promise((r) => setTimeout(r, 20));
    if (!session.requestInProgress) { _held.delete(open.requestId); const all = [...(open.attachments ?? []), ...attachments]; await chat.sendRequest(session.id, join(open.text, text), { spoken, ...(all.length ? { attachments: all } : {}), replayOfRequestId: open.requestId }); return; }
  }
  if (!text) return;
  if (session.requestInProgress && chat.queueRequest) chat.queueRequest(session.id, text, ChatRequestQueueKind.Steering, { spoken, ...own }); else await chat.sendRequest(session.id, text, { spoken, ...own });
}
