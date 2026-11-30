// openclawTurnTap.ts — a turn's model calls, followed from outside its loop.
//
// Wraps the function a turn uses to call the model. Each call first asks the
// tap whether the owner has said anything to this turn since its last step,
// and puts his words in front of the model as his; they stay in every later
// call of the same turn. The model's words are handed to the tap as they
// stream, and it is told when a reply ends.

import type { IChatMessage, IChatRequestOptions, IChatResponseChunk } from '../services/chatTypes.js';
import type { IChatTurnTap } from '../services/serviceTypes.js';

type Send = (
  messages: readonly IChatMessage[],
  options?: IChatRequestOptions,
  signal?: AbortSignal,
) => AsyncIterable<IChatResponseChunk>;

export function tapTurn(send: Send, tap: IChatTurnTap | undefined, sessionId: string): Send {
  if (!tap) return send;
  /** His words, each after the message that was last when he said it. */
  const spoken: Array<{ after: number; content: string }> = [];

  const withHisWords = (messages: readonly IChatMessage[]): readonly IChatMessage[] => {
    let fresh: readonly string[] = [];
    try { fresh = tap.takeInbox?.(sessionId) ?? []; } catch { fresh = []; }
    for (const content of fresh) spoken.push({ after: messages.length, content });
    if (spoken.length === 0) return messages;
    const out: IChatMessage[] = [];
    let next = 0;
    for (let i = 0; i <= messages.length; i++) {
      while (next < spoken.length && Math.min(spoken[next].after, messages.length) === i) {
        out.push({ role: 'user', content: spoken[next].content });
        next++;
      }
      if (i < messages.length) out.push(messages[i]);
    }
    return out;
  };

  return async function* tapped(messages, options, signal) {
    try {
      for await (const chunk of send(withHisWords(messages), options, signal)) {
        if (chunk.content || chunk.thinking) {
          try { tap.onModelDelta?.(sessionId, { content: chunk.content, thinking: chunk.thinking }); } catch { /* a tap never breaks a turn */ }
        }
        yield chunk;
      }
    } finally {
      try { tap.onModelCallEnd?.(sessionId); } catch { /* a tap never breaks a turn */ }
    }
  };
}
