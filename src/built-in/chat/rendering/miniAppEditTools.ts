// miniAppEditTools.ts — the AI changes a Mini-App where it already is.
//
// An app saved to a page is fixed and grown in that block, never by writing
// a new app in chat that he must save again somewhere else. mini_app_list
// finds his apps on pages, mini_app_read gives one's source, and
// mini_app_update replaces the source in place (he approves it), keeping all
// the block holds: its kept value, database, folder and size, and Allow
// Python… once given (he approved this change; miniAppPython.ts).

import type { IDisposable } from '../../../platform/lifecycle.js';
import type { IChatTool, IToolResult } from '../../../services/chatTypes.js';
import type { PlacedCanvasBlock } from '../../../api/bridges/canvasBlocksBridge.js';
import { MINI_APP_BLOCK, parseMiniApp } from '../../../ui/answerFormApp.js';
import { readLibraryRef } from './miniAppLibrary.js';
import { needsAllow } from './miniAppPython.js';

export interface MiniAppBlocks {
  find(typeId?: string): Promise<readonly PlacedCanvasBlock[]>;
  update(pageId: string, blockId: string, patch: Record<string, unknown>): Promise<void>;
}

const titleOf = (b: PlacedCanvasBlock): string => parseMiniApp(String(b.config.src ?? ''))?.title || 'Untitled app';

const LIST_HINT = 'To change an app he already has on a page, use these tools on that block. Never write a new app in the answer for it: he would have to save it again, and lose what the first one keeps.';

export function createMiniAppEditTools(blocks: MiniAppBlocks): IChatTool[] {
  const findOne = async (pageId: string, blockId: string): Promise<PlacedCanvasBlock | null> =>
    (await blocks.find(MINI_APP_BLOCK)).find((b) => b.pageId === pageId && b.blockId === blockId) ?? null;
  const missing = (pageId: string, blockId: string): IToolResult => ({ content: `No Mini-App ${blockId} on page ${pageId}. Call mini_app_list for the apps there are now.`, isError: true });

  return [
    {
      name: 'mini_app_list',
      displaySummary: 'List the Mini-Apps on his pages.',
      description: `The Mini-Apps saved on his pages: title, page and block ids, newest pages first. ${LIST_HINT}`,
      parameters: { type: 'object', properties: { query: { type: 'string', description: 'Optional words from the app\'s or the page\'s title.' } } },
      requiresConfirmation: false,
      permissionLevel: 'always-allowed',
      category: 'canvas',
      source: 'built-in',
      async handler(args) {
        const q = String(args.query ?? '').trim().toLowerCase();
        const all = (await blocks.find(MINI_APP_BLOCK)).filter((b) => !q || `${titleOf(b)} ${b.pageTitle}`.toLowerCase().includes(q));
        if (!all.length) return { content: q ? `No Mini-App matches "${q}".` : 'He has no Mini-Apps on pages yet.' };
        return { content: all.slice(0, 50).map((b) => `- ${titleOf(b)} on page "${b.pageTitle}" (pageId ${b.pageId}, blockId ${b.blockId})${readLibraryRef(b.config) ? ', shared from the library' : ''}`).join('\n') };
      },
    },
    {
      name: 'mini_app_read',
      displaySummary: 'Read a Mini-App\'s source.',
      description: 'The whole source of one Mini-App on a page (title:, use:, data: lines and the HTML), to change it with mini_app_update.',
      parameters: { type: 'object', required: ['pageId', 'blockId'], properties: { pageId: { type: 'string' }, blockId: { type: 'string' } } },
      requiresConfirmation: false,
      permissionLevel: 'always-allowed',
      category: 'canvas',
      source: 'built-in',
      async handler(args) {
        const b = await findOne(String(args.pageId ?? ''), String(args.blockId ?? ''));
        if (!b) return missing(String(args.pageId), String(args.blockId));
        if (readLibraryRef(b.config)) return { content: `${titleOf(b)} is shared from his Mini-Apps library, so its source lives there and every page using it changes together. Tell him; he can use Use Own Copy on the block to change this one alone.` };
        return { content: String(b.config.src ?? '') };
      },
    },
    {
      name: 'mini_app_update',
      displaySummary: 'Change a Mini-App in place (approval).',
      description: 'Replace one Mini-App\'s source on its page with the whole new source. The block keeps what it holds (its kept value, database, folder, size). Read it first with mini_app_read.',
      parameters: {
        type: 'object',
        required: ['pageId', 'blockId', 'source'],
        properties: {
          pageId: { type: 'string' },
          blockId: { type: 'string' },
          source: { type: 'string', description: 'The whole new source: the title: line, any use:/data: lines, then the HTML.' },
        },
      },
      requiresConfirmation: true,
      permissionLevel: 'requires-approval',
      category: 'canvas',
      source: 'built-in',
      async handler(args) {
        const pageId = String(args.pageId ?? ''), blockId = String(args.blockId ?? ''), src = String(args.source ?? '');
        if (!src.trim() || !parseMiniApp(src)) return { content: 'That is not a Mini-App source: a title: line, then the HTML.', isError: true };
        const b = await findOne(pageId, blockId);
        if (!b) return missing(pageId, blockId);
        if (readLibraryRef(b.config)) return { content: 'This app is shared from his Mini-Apps library; nothing was changed. Tell him he can use Use Own Copy on the block to change this one alone.', isError: true };
        try { await blocks.update(pageId, blockId, { src }); } catch (err) { return { content: err instanceof Error ? err.message : String(err), isError: true }; }
        const ask = needsAllow(src, b.config) ? ' Its Python is not allowed on this block yet, so the block asks him to Allow Python… once before it runs.' : '';
        return { content: `${parseMiniApp(src)?.title ?? 'The app'} is changed on page "${b.pageTitle}" and has started again there.${ask}` };
      },
    },
  ];
}

/** Register the tools while chat runs and pages are there. */
export function registerMiniAppEditTools(tools: { registerTool(t: IChatTool): IDisposable } | undefined, blocks: MiniAppBlocks | undefined): IDisposable[] {
  if (!tools || !blocks) return [];
  return createMiniAppEditTools(blocks).map((t) => tools.registerTool(t));
}
