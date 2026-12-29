// autonomyLogTool.ts — read-only access to the Autonomy Log
//
// The chat-surface plugin used to push autonomous results directly into
// the user's transcript, which polluted the conversation. Results now
// land in a dedicated AutonomyLogService; this tool lets the agent read
// that log so it's aware of what heartbeat / cron / subagent runs
// produced while it wasn't on turn.
//
// Scope: read-only, free (no approval). Agents may mark entries read to
// prevent double-processing across turns — that's still a read-side
// mutation with no external side effects.

import type {
  IChatTool,
  ICancellationToken,
  IToolResult,
} from '../../../services/chatTypes.js';
import { answering, flagArg, numberArg, oneOfArg } from './toolArgs.js';
import type {
  IAutonomyLogReader,
  IAutonomyLogEntry,
} from '../../../services/autonomyLogService.js';

function ok(payload: Record<string, unknown>): IToolResult {
  return { content: JSON.stringify({ ok: true, ...payload }) };
}

function fail(message: string): IToolResult {
  return { content: JSON.stringify({ ok: false, error: message }), isError: true };
}

/** Who a background entry can come from. */
const ORIGINS = ['heartbeat', 'cron', 'subagent', 'agent', 'user-task', 'workflow'];

/**
 * Slim the entry before handing it to the model — raw metadata blobs can
 * be large and the model only needs a scannable view. The full content
 * markdown is preserved; metadata is truncated to a handful of
 * well-known fields.
 */
function summarize(entry: IAutonomyLogEntry): Record<string, unknown> {
  const md = (entry.metadata ?? {}) as Record<string, unknown>;
  const metaSummary: Record<string, unknown> = {};
  for (const k of ['reason', 'jobName', 'path', 'eventType']) {
    if (md[k] !== undefined) metaSummary[k] = md[k];
  }
  return {
    id: entry.id,
    timestamp: entry.timestamp,
    origin: entry.origin,
    requestText: entry.requestText,
    content: entry.content,
    meta: Object.keys(metaSummary).length > 0 ? metaSummary : undefined,
    read: entry.read,
  };
}

export function createAutonomyLogTool(log: IAutonomyLogReader | undefined): IChatTool {
  return {
    name: 'autonomy_log',
    displaySummary: 'Read background autonomy events.',
    description: 'Read background autonomy events from heartbeat, cron, and subagent runs.',
    parameters: {
      type: 'object',
      properties: {
        origin: {
          type: 'string',
          enum: ORIGINS,
          description: 'Filter by origin.',
        },
        limit: {
          type: 'number',
          description: 'Max entries (default 50).',
        },
        onlyUnread: {
          type: 'boolean',
          description: 'Return only unread entries.',
        },
        markRead: {
          type: 'boolean',
          description: 'Mark returned entries as read.',
        },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed',
    category: 'autonomy',
    source: 'built-in',
    handler: answering(async (args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> => {
      if (!log) return fail('autonomy log service unavailable');

      const origin = oneOfArg(args, 'origin', ORIGINS);
      const onlyUnread = flagArg(args, 'onlyUnread') ?? false;
      const markRead = flagArg(args, 'markRead') ?? false;
      const limit = Math.max(1, Math.min(200, Math.floor(numberArg(args, 'limit') ?? 50)));

      const found = log.getEntries({ limit: limit + 1, origin, onlyUnread });
      const entries = found.slice(0, limit);
      const summaries = entries.map(summarize);
      const unreadCount = log.getUnreadCount();

      let marked = 0;
      if (markRead && entries.length > 0) {
        marked = log.markRead(entries.map((e) => e.id));
      }

      return ok({
        entries: summaries,
        returned: summaries.length,
        ...(found.length > limit ? { more: `There are older entries: ask with a limit above ${limit} (at most 200).` } : {}),
        unreadCount: markRead ? Math.max(0, unreadCount - marked) : unreadCount,
        markedRead: marked,
      });
    }, fail),
  };
}
