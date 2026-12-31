// openclawSentPrompt.ts: what each message of a chat was sent with, so the
// next message sends it again word for word.
//
// A local engine reuses what it has already read only while the new prompt
// starts exactly like the last one; many models can only resume at the end
// of an earlier prompt. Each message goes out with material in front of it
// (standing context, the clock, what is on screen, attached files), and the
// saved chat keeps only the user's words. Rebuilding the history from those
// changed the prompt before its end every time, and the engine then read the
// whole chat again.
//
// So the material stays with its message, up to a share of the window. Past
// that the oldest goes, down to half the share, which costs one full read
// and then none for a good while. Kept in memory only: after a restart the
// model has nothing to reuse either.

import type { IChatMessage } from '../services/chatTypes.js';
import { estimateMessagesTokens } from './openclawTokenBudget.js';

/** The share of the window the material of earlier messages may take. */
export const SENT_SHARE = 0.2;
const MAX_SESSIONS = 30;

/** A message as it was sent. */
export interface ISentHead {
  /** Its standing context, when it had any, then the message itself. */
  readonly messages: readonly IChatMessage[];
  /** The sections of that context, each with its heading. */
  readonly sections: readonly string[];
  /** Whether rules for that message alone were in it. */
  readonly rules: boolean;
}
/** Earlier messages of the history, as they were sent. */
export type SentHeads = ReadonlyMap<IChatMessage, ISentHead>;

interface ISentSession {
  /** By request id, oldest first. */
  readonly heads: Map<string, ISentHead>;
  /** The memory index the system prompt was built with. */
  memoryIndex?: string;
}

const sessions = new Map<string, ISentSession>();

function sessionOf(sessionId: string): ISentSession {
  const s = sessions.get(sessionId) ?? { heads: new Map() };
  sessions.delete(sessionId);
  sessions.set(sessionId, s);
  if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value as string);
  return s;
}

/** Forget what was sent: the chat was summarized, deleted, or no longer fits. */
export function forgetSent(sessionId: string): void { sessions.delete(sessionId); }

/** Keep how this request was sent. A second attempt replaces the first. */
export function recordSent(sessionId: string, requestId: string, head: ISentHead): void {
  sessionOf(sessionId).heads.set(requestId, head);
}

/**
 * The earlier messages of `history` as they were sent. `requestIds` are the
 * chat's requests in order, one for each user message of the history. A
 * request no longer in the chat (sent again, edited) is dropped.
 */
export function sentHeads(sessionId: string, history: readonly IChatMessage[], requestIds: readonly string[], tokenBudget: number): SentHeads {
  const out = new Map<IChatMessage, ISentHead>();
  const session = sessions.get(sessionId);
  if (!session) return out;
  const { heads } = session;
  const inChat = new Set(requestIds);
  for (const id of [...heads.keys()]) if (!inChat.has(id)) heads.delete(id);

  let total = 0;
  for (const h of heads.values()) total += estimateMessagesTokens(h.messages);
  const cap = tokenBudget * SENT_SHARE;
  if (total > cap) {
    for (const [id, h] of heads) {
      if (total <= cap / 2) break;
      heads.delete(id);
      total -= estimateMessagesTokens(h.messages);
    }
    session.memoryIndex = undefined; // the prompt is read again anyway: let it carry the memory as it is now
  }

  const asked = history.filter((m) => m.role === 'user');
  if (asked.length === requestIds.length) {
    asked.forEach((m, i) => { const head = heads.get(requestIds[i]); if (head) out.set(m, head); });
  }
  return out;
}

const isMemoryIndex = (name: string): boolean => /(^|\/)memory\.md$/i.test(name);

/**
 * The memory index sits near the top of the system prompt, so a lesson saved
 * mid-chat made the engine read everything again. While a chat has earlier
 * messages to reuse, the prompt keeps the index it began with and `note` says
 * what changed since.
 */
export function holdMemoryIndex<T extends { readonly name: string; readonly content: string }>(
  sessionId: string,
  files: readonly T[],
  reusing: boolean,
): { readonly files: readonly T[]; readonly note?: string } {
  const session = sessionOf(sessionId);
  const now = files.find((f) => isMemoryIndex(f.name));
  if (!now || !reusing || session.memoryIndex === undefined) {
    session.memoryIndex = now?.content;
    return { files };
  }
  const held = session.memoryIndex;
  if (held === now.content) return { files };
  const linesOf = (text: string): string[] => text.split('\n').map((l) => l.trim()).filter(Boolean);
  const before = new Set(linesOf(held));
  const after = new Set(linesOf(now.content));
  const added = [...after].filter((l) => !before.has(l));
  const gone = [...before].filter((l) => !after.has(l));
  return {
    files: files.map((f) => (f === now ? { ...f, content: held } : f)),
    note: [
      `${now.name} has changed since this chat began. The copy above is the older one; these lines are the difference.`,
      ...(added.length ? ['Added:', ...added] : []),
      ...(gone.length ? ['Removed, no longer true:', ...gone] : []),
      ...(added.length || gone.length ? [] : ['Only the order of its lines changed.']),
    ].join('\n'),
  };
}

const headingOf = (section: string): string => section.slice(0, section.indexOf('\n') + 1);
/** Sections that hold until said otherwise: when one goes, the model is told. */
const LASTING = ['## Active Plan\n', '## Continuity\n', '## Memory Changes\n'];
const NONE_NOW = 'None now. What an earlier message shows here no longer holds.';

/**
 * The sections worth sending with this message: a section that already
 * stands, word for word, as the newest of its kind in what was sent is left out.
 */
export function newSections(sections: readonly string[], sent: readonly ISentHead[]): string[] {
  const shown = sent.flatMap((h) => h.sections).reverse();
  const newest = (heading: string): string | undefined => shown.find((s) => s.startsWith(heading));
  const out = sections.filter((s) => newest(headingOf(s)) !== s);
  for (const heading of LASTING) {
    if (sections.some((s) => s.startsWith(heading))) continue;
    const last = newest(heading);
    if (last && last !== heading + NONE_NOW) out.push(heading + NONE_NOW);
  }
  return out;
}

const RULES = '## Active Rules\n';

/** The rules of this message. Those on earlier messages stay visible, so it is said that they are over. */
export function activeRules(rules: string | undefined, sent: SentHeads | undefined): string {
  const earlier = [...(sent?.values() ?? [])].some((head) => head.rules);
  if (!rules) return earlier ? `${RULES}None. Rules on earlier messages were for those messages only.\n\n` : '';
  return `${RULES}${earlier ? 'These replace the rules on earlier messages.\n' : ''}${rules}\n\n`;
}
