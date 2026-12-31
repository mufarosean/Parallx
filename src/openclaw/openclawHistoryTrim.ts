// openclawHistoryTrim.ts: cutting a chat's history to a size without leaving
// a tool result whose call was cut.

import type { IChatMessage } from '../services/chatTypes.js';
import { cutNote } from '../services/cutMark.js';
import { estimateMessageTokens } from './openclawTokenBudget.js';

/** Chars per estimated token, matching estimateTokens' chars/4 rule. */
const CHARS_PER_TOKEN = 4;

/**
 * History carries the tool exchange record, so every cut
 * point must respect round boundaries: a `role: 'tool'` message whose
 * assistant tool-call message was cut is an orphan. The Anthropic seam would
 * fabricate a `tool_use_id` for it that references nothing (a 400), and other
 * providers would show the model a result with no visible cause. Drop the
 * orphaned head instead.
 */
export function dropOrphanedToolHead(messages: readonly IChatMessage[]): IChatMessage[] {
  let start = 0;
  while (start < messages.length && messages[start].role === 'tool') {
    start++;
  }
  return start === 0 ? [...messages] : messages.slice(start);
}

/** Fit the history to a token budget: the most recent messages are kept, the oldest go first. */
export function trimHistoryToBudget(
  history: readonly IChatMessage[],
  budgetTokens: number,
): IChatMessage[] {
  if (history.length === 0) {
    return [];
  }

  // Build from the end (most recent first), stop when budget exceeded
  const result: IChatMessage[] = [];
  let usedTokens = 0;

  for (let i = history.length - 1; i >= 0; i--) {
    const msg = history[i];
    const msgTokens = estimateMessageTokens(msg);
    if (usedTokens + msgTokens > budgetTokens) {
      break;
    }
    result.unshift(msg);
    usedTokens += msgTokens;
  }

  if (result.length === 0 && budgetTokens > 0) {
    // The newest message alone outgrew the lane. Returning nothing here
    // erased the whole conversation from the model's view, a fresh
    // [Context summary] included, with no warning to anyone. Keep the
    // newest non-tool message cut to fit rather than nothing at all.
    for (let i = history.length - 1; i >= 0; i--) {
      const msg = history[i];
      if (msg.role === 'tool') continue;
      const keepChars = Math.max(200, Math.floor(budgetTokens * CHARS_PER_TOKEN * 0.9));
      const { toolCalls: _dropped, ...rest } = msg;
      const content = msg.content.length > keepChars
        ? `${msg.content.slice(0, keepChars)}\n${cutNote('truncated to fit the context budget')}`
        : msg.content;
      return [{ ...rest, content }];
    }
  }

  return dropOrphanedToolHead(result);
}
