// surfaceTools.ts — `surface_send` + `surface_list` chat tools
//
// Upstream parity:
//   - message-tool (src/tools/message-tool) — "send content to a named
//     channel"; `surface_list` maps to the upstream channel-registry view
//   - (github.com/openclaw/openclaw)
//
// Parallx adaptation:
//   - Tools operate over the workbench-owned ISurfaceRouterService
//   - Approval posture is conservative: `surface_send` is
//     `requires-approval` uniformly this milestone.
//     Per-surface free list (chat/notifications/status) is scheduled for
//     M59 once the AI-settings permission-map editor can expose it.
//   - Every tool-initiated send is stamped with `origin: 'agent'` so the
//     feedback-loop guard can identify agent-authored writes (the W2
//     heartbeat will consult the same tag when it comes online).

import type {
  IChatTool,
  ICancellationToken,
  IToolResult,
} from '../../../services/chatTypes.js';
import type { ISurfaceRouterService } from '../../../services/surfaceRouterService.js';
import { ORIGIN_AGENT } from '../../../services/surfaceRouterService.js';
import { answering, objectArg, oneOfArg, wordsArg } from './toolArgs.js';
import { SURFACE_FILESYSTEM } from '../../../openclaw/openclawSurfacePlugin.js';
import type { SurfaceContentType } from '../../../openclaw/openclawSurfacePlugin.js';
import { surfaceSendRequiresApproval } from '../../../openclaw/openclawToolPolicy.js';

const VALID_CONTENT_TYPES: readonly SurfaceContentType[] = [
  'text',
  'structured',
  'binary',
  'action',
];

// ---------------------------------------------------------------------------
// surface_send
// ---------------------------------------------------------------------------

export function createSurfaceSendTool(
  router: ISurfaceRouterService | undefined,
  writeFile?: IChatTool,
): IChatTool {
  return {
    name: 'surface_send',
    displaySummary: 'Send content to an output surface (approval).',
    description: 'Send content to a named output surface.',
    parameters: {
      type: 'object',
      required: ['surfaceId', 'content'],
      properties: {
        surfaceId: {
          type: 'string',
          description: 'Target surface id.',
        },
        contentType: {
          type: 'string',
          enum: ['text', 'structured', 'binary', 'action'],
          description: 'Content type (default: "text").',
        },
        content: {
          description: 'Content to deliver.',
        },
        metadata: {
          type: 'object',
          description: 'Surface-specific metadata.',
        },
      },
    },
    // Permission posture: uniform requires-approval in M58. Per-surface
    // loosening (chat/notifications/status free) scheduled for M59.
    requiresConfirmation: true,
    permissionLevel: 'requires-approval',
    category: 'surface',
    source: 'built-in',
    handler: answering(async (args: Record<string, unknown>, token: ICancellationToken, invocation): Promise<IToolResult> => {
      if (!router) {
        return failure('Surface router service not available');
      }
      const surfaceId = wordsArg(args, 'surfaceId');
      if (!surfaceId) return failure('Missing required argument: surfaceId');
      const contentType = oneOfArg(args, 'contentType', VALID_CONTENT_TYPES) ?? 'text';
      if (args.content === undefined || args.content === null || args.content === '') return failure('Missing required argument: content');
      const metadata = objectArg(args, 'metadata');

      // A file is written by the one file writer, whose rules keep what it
      // holds (read first, no silent loss, a checkpoint). This is not a way round them.
      if (surfaceId.toLowerCase() === SURFACE_FILESYSTEM) {
        if (!writeFile) return failure('Files are written with fs_write_file, not through this surface. Nothing was sent.');
        const extra = Object.keys(metadata ?? {}).filter((k) => k !== 'path');
        if (extra.length) return failure(`metadata for a file takes only path, not ${extra.join(', ')}. Nothing was written.`);
        const content = typeof args.content === 'string' ? args.content : JSON.stringify(args.content, null, 2);
        const written = await writeFile.handler({ path: metadata?.path, content }, token, invocation);
        return written.isError ? failure(written.content) : { content: JSON.stringify({ ok: true, surfaceId, result: written.content }) };
      }

      // Surface-specific approval marker (documentation-only in M58 — the
      // tool-level `requires-approval` already gates every call).
      const approvalNeeded = surfaceSendRequiresApproval(surfaceId);

      const result = await router.sendWithOrigin(
        { surfaceId, contentType, content: args.content, metadata },
        ORIGIN_AGENT,
      );

      if (result.status === 'delivered') {
        return {
          content: JSON.stringify({
            ok: true,
            deliveryId: result.deliveryId,
            surfaceId: result.surfaceId,
            approvalRequiredForSurface: approvalNeeded,
          }),
        };
      }
      return failure(result.error ?? 'Delivery failed');
    }, failure),
  };
}

// ---------------------------------------------------------------------------
// surface_list
// ---------------------------------------------------------------------------

export function createSurfaceListTool(
  router: ISurfaceRouterService | undefined,
): IChatTool {
  return {
    name: 'surface_list',
    displaySummary: 'List output surfaces.',
    description: 'List registered output surfaces.',
    parameters: {
      type: 'object',
      properties: {},
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed',
    category: 'surface',
    source: 'built-in',
    handler: async (_args, _token): Promise<IToolResult> => {
      if (!router) {
        return failure('Surface router service not available');
      }
      const surfaces = router.surfaceIds.map((id) => {
        const plugin = router.getSurface(id);
        return {
          id,
          available: plugin?.isAvailable() ?? false,
          capabilities: plugin?.capabilities,
          requiresApproval: surfaceSendRequiresApproval(id),
        };
      });
      return { content: JSON.stringify({ ok: true, surfaces }) };
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function failure(message: string): IToolResult {
  return {
    content: JSON.stringify({ ok: false, error: message }),
    isError: true,
  };
}
