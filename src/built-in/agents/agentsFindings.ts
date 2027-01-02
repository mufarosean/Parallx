// agentsFindings.ts — what the heartbeat found that he can act on.
//
// A finding stands under Needs you for a day, until he has it handled in
// chat, asks about it, or dismisses it.

import type { IAutonomyLogEntry } from '../../services/autonomyLogService.js';
import { svc, type ParallxApi } from './agentsServices.js';

/** Heartbeat findings already acted on or dismissed this session. Log
 *  entries are immutable apart from `read`, so "handled" lives here. */
export const handledHeartbeat = new Set<string>();

/** Whether a delivered result is a heartbeat finding you can act on. Test seam. */
export function isActionableHeartbeat(
  entry: Pick<IAutonomyLogEntry, 'id' | 'origin' | 'content' | 'metadata'>,
  handled: ReadonlySet<string>,
): boolean {
  return (
    entry.origin === 'heartbeat'
    && entry.content.trim().length > 0
    && entry.metadata?.error !== true
    // From before background runs had full access: a tool it was not let use, not a finding.
    && entry.metadata?.kind !== 'queued-approval'
    && entry.metadata?.kind !== 'autonomy-blocked'
    && entry.metadata?.acted !== true // it did the job: a report, kept in History
    && !handled.has(entry.id)
  );
}

/** The chat prompt that acting on a finding starts with. Test seam. */
export function heartbeatSeedPrompt(content: string, instruction: string): string {
  return `A background heartbeat check flagged this:\n\n${content.trim()}\n\n${instruction}`;
}

/** Findings from the last day he has not answered. */
export function openFindings(): readonly IAutonomyLogEntry[] {
  const since = Date.now() - 24 * 3600_000;
  return (svc.log?.getEntries({ limit: 30, origin: 'heartbeat' }) ?? [])
    .filter((e) => e.timestamp >= since && isActionableHeartbeat(e, handledHeartbeat))
    .slice(0, 3);
}

/** His answer to a finding: handled in chat, explained in chat, or put away. */
export function answerFinding(api: ParallxApi, entry: IAutonomyLogEntry, answer: 'handle' | 'ask' | 'dismiss'): void {
  handledHeartbeat.add(entry.id);
  const how = answer === 'handle' ? 'Please go ahead and handle it.' : 'Explain what you found and why it matters, then wait for me to decide. Do not act yet.';
  if (answer !== 'dismiss') void api.commands.executeCommand('chat.submitPrompt', { text: heartbeatSeedPrompt(entry.content, how) });
  // Acting keeps the heartbeat talkative, dismissing quiets it.
  void api.commands.executeCommand('parallx.mind.feedback', { outcome: answer === 'dismiss' ? 'dismiss' : 'act' }).catch(() => undefined);
  svc.log?.markRead([entry.id]);
}
