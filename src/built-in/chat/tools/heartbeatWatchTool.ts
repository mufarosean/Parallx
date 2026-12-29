// heartbeatWatchTool.ts — M87 S2: "watch this for me" as a real gesture.
//
// One tool, three actions over the `## Watch` section of
// .parallx/HEARTBEAT.md (the heartbeat's purpose file — see
// src/openclaw/heartbeatPurpose.ts for the format and semantics):
//
//   list   — current standing watches
//   add    — append a watch line (idempotent on duplicates)
//   remove — delete watches whose text contains a substring
//
// File IO is injected (workspace-relative read/write/exists) so the tool is
// fully testable headlessly and stays decoupled from the fs service shape.

import type {
  IChatTool,
  ICancellationToken,
  IToolResult,
  ToolPermissionLevel,
} from '../../../services/chatTypes.js';
import { answering, flagArg, oneOfArg, wordsArg } from './toolArgs.js';
import { checkpointSafely } from './writeTools.js';
import {
  HEARTBEAT_PURPOSE_PATH,
  HEARTBEAT_PURPOSE_TEMPLATE,
  addWatch,
  parseHeartbeatPurpose,
} from '../../../openclaw/heartbeatPurpose.js';

export interface IHeartbeatWatchFileAccess {
  readFile(relativePath: string): Promise<string | null>;
  writeFile(relativePath: string, content: string): Promise<void>;
  /** Whether the file is there: tells one that cannot be read from one not made yet. */
  exists?(relativePath: string): Promise<boolean>;
}

function ok(payload: unknown): IToolResult {
  return { content: JSON.stringify(payload) };
}
function err(message: string): IToolResult {
  return { content: message, isError: true };
}

/** The file without exactly these watches: one that only contains the text of another stays. */
function withoutWatches(content: string, gone: readonly string[]): { content: string; removed: number } {
  const texts = new Set(gone.map((w) => w.toLowerCase()));
  let inWatch = false;
  let removed = 0;
  const kept = content.split(/\r?\n/).filter((line) => {
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) inWatch = /^watch\b/i.test(heading[1].trim());
    const bullet = inWatch ? /^-\s+(.+)$/.exec(line) : null;
    if (!bullet || !texts.has(bullet[1].trim().toLowerCase())) return true;
    removed++;
    return false;
  });
  return { content: kept.join('\n'), removed };
}

export function createHeartbeatWatchTool(files: IHeartbeatWatchFileAccess): IChatTool {
  return {
    name: 'heartbeat_watch',
    displaySummary: 'Manage the heartbeat\'s standing watches.',
    description:
      'Manage the standing watches in .parallx/HEARTBEAT.md — the concerns the background heartbeat checks on every review. '
      + 'Use action="add" when the user asks you to keep an eye on something over time ("watch this for me", "remind me if X ever happens"); '
      + 'action="remove" (with `match`) when a watch is no longer wanted; action="list" to show current watches. '
      + 'Watches are free-text sentences; write them as testable conditions (e.g. "Warn me if the Exam 7 page has not been edited for a week").',
    parameters: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['list', 'add', 'remove'] },
        watch: { type: 'string', description: '(add) The watch sentence to append.' },
        match: { type: 'string', description: '(remove) The watch to remove: its text, or a part only it has (case-insensitive).' },
        all: { type: 'boolean', description: '(remove) true to remove every watch that contains `match`. Without it, a match on several is refused.' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'autonomy',
    source: 'built-in',
    handler: answering(async (args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> => {
      const action = oneOfArg(args, 'action', ['list', 'add', 'remove']);
      let content: string | null;
      try {
        content = await files.readFile(HEARTBEAT_PURPOSE_PATH);
      } catch (e) {
        return err(`${HEARTBEAT_PURPOSE_PATH} could not be read, so nothing was changed: ${e instanceof Error ? e.message : String(e)}`);
      }
      // Written over a file that is there and cannot be read, the template would erase it.
      if (content === null && await files.exists?.(HEARTBEAT_PURPOSE_PATH)) return err(`${HEARTBEAT_PURPOSE_PATH} is there but could not be read. Nothing was changed.`);
      const current = content ?? HEARTBEAT_PURPOSE_TEMPLATE;

      if (action === 'list') {
        return ok({ watches: parseHeartbeatPurpose(current).watches, path: HEARTBEAT_PURPOSE_PATH });
      }

      if (action === 'add') {
        // One line of the file each, however many the model wrote.
        const watch = (wordsArg(args, 'watch') ?? '').replace(/\s*\n\s*/g, ' ');
        if (!watch) return err('add requires a non-empty `watch`.');
        const next = addWatch(current, watch);
        if (next === current) {
          return ok({ added: false, reason: 'duplicate', watches: parseHeartbeatPurpose(current).watches });
        }
        checkpointSafely(HEARTBEAT_PURPOSE_PATH, content, 'heartbeat_watch', undefined);
        try {
          await files.writeFile(HEARTBEAT_PURPOSE_PATH, next);
        } catch (e) {
          return err(`Could not write ${HEARTBEAT_PURPOSE_PATH}: ${e instanceof Error ? e.message : String(e)}`);
        }
        return ok({ added: true, watches: parseHeartbeatPurpose(next).watches });
      }

      if (action === 'remove') {
        const match = wordsArg(args, 'match') ?? '';
        if (!match) return err('remove requires a non-empty `match`.');
        const watches = parseHeartbeatPurpose(current).watches;
        const exact = watches.filter((w) => w.toLowerCase() === match.toLowerCase());
        const hits = exact.length > 0 ? exact : watches.filter((w) => w.toLowerCase().includes(match.toLowerCase()));
        if (hits.length === 0) return { ...ok({ removed: 0, error: `No watch contains "${match}". Nothing was removed.`, watches }), isError: true };
        const all = flagArg(args, 'all') === true;
        if (hits.length > 1 && !all) {
          return { ...ok({ removed: 0, error: `"${match}" is in ${hits.length} watches. Nothing was removed. Send the whole text of the one you mean, or all: true for all of them.`, matching: hits }), isError: true };
        }
        const { content: next, removed } = withoutWatches(current, hits);
        checkpointSafely(HEARTBEAT_PURPOSE_PATH, content, 'heartbeat_watch', undefined);
        try {
          await files.writeFile(HEARTBEAT_PURPOSE_PATH, next);
        } catch (e) {
          return err(`Could not write ${HEARTBEAT_PURPOSE_PATH}: ${e instanceof Error ? e.message : String(e)}`);
        }
        const left = parseHeartbeatPurpose(next).watches;
        return ok({ removed, removedWatches: watches.filter((w) => !left.includes(w)), watches: left });
      }

      return err('action is required: list, add or remove.');
    }),
  };
}
