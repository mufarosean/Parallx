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
import { markResourceSeen, resourceReadState } from '../../../services/toolResourceRegistry.js';
import { answering, flagArg, textArg, wordsArg } from '../tools/toolArgs.js';
import { bigLoss, bulletList, filledLines, itemsGone, standInLine, standInRefusal } from '../tools/contentLoss.js';
import type { PlacedCanvasBlock } from '../../../api/bridges/canvasBlocksBridge.js';
import { MINI_APP_BLOCK, parseMiniApp } from '../../../ui/answerFormApp.js';
import { readLibraryRef } from './miniAppLibrary.js';
import { needsAllow } from './miniAppPython.js';

export interface MiniAppBlocks {
  find(typeId?: string): Promise<readonly PlacedCanvasBlock[]>;
  update(pageId: string, blockId: string, patch: Record<string, unknown>): Promise<void>;
}

const titleOf = (b: PlacedCanvasBlock): string => parseMiniApp(String(b.config.src ?? ''))?.title || 'Untitled app';

const seenKey = (pageId: string, blockId: string): string => `miniapp:${pageId}/${blockId}`;

/** The lines before the HTML, by name: losing one takes a library, a database's columns or the title from the app. */
const headerLines = (src: string): Map<string, string> => {
  const out = new Map<string, string>();
  for (const line of src.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) continue;
    const m = /^\s*(title|height|data|use)\s*:\s*(.+)$/i.exec(line);
    if (!m) break;
    out.set(m[1].toLowerCase(), line.trim());
  }
  return out;
};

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
      handler: answering(async (args) => {
        const q = (wordsArg(args, 'query') ?? '').toLowerCase();
        const all = (await blocks.find(MINI_APP_BLOCK)).filter((b) => !q || `${titleOf(b)} ${b.pageTitle}`.toLowerCase().includes(q));
        if (!all.length) return { content: q ? `No Mini-App matches "${q}".` : 'He has no Mini-Apps on pages yet.' };
        const more = all.length > 50 ? `\nThe first 50 of ${all.length}: give \`query\` for the others.` : '';
        return { content: all.slice(0, 50).map((b) => `- ${titleOf(b)} on page "${b.pageTitle}" (pageId ${b.pageId}, blockId ${b.blockId})${readLibraryRef(b.config) ? ', shared from the library' : ''}`).join('\n') + more };
      }),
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
      handler: answering(async (args, _token, invocation) => {
        const pageId = wordsArg(args, 'pageId') ?? '', blockId = wordsArg(args, 'blockId') ?? '';
        const b = await findOne(pageId, blockId);
        if (!b) return missing(pageId, blockId);
        if (readLibraryRef(b.config)) return { content: `${titleOf(b)} is shared from his Mini-Apps library, so its source lives there and every page using it changes together. Tell him; he can use Use Own Copy on the block to change this one alone.` };
        const src = String(b.config.src ?? '');
        // Longer than the answer may be: it reaches the model cut, so it is not a whole read.
        const cut = invocation?.resultCharBudget !== undefined && src.length > invocation.resultCharBudget;
        if (invocation?.sessionId) markResourceSeen(invocation.sessionId, seenKey(pageId, blockId), { content: src, partial: cut });
        return { content: cut ? `[This source is ${src.length} characters, more than fits here: change it with find and replace_with, not with a whole new source.]\n${src}` : src };
      }),
    },
    {
      name: 'mini_app_update',
      displaySummary: 'Change a Mini-App in place (approval).',
      description: 'Change one Mini-App on its page. For a small change send `find` (a piece of its source as it is now, there only once) and `replace_with`; everything else stays. For a big one send `source`, the WHOLE new source. The block keeps what it holds (its kept value, database, folder, size). Read it first with mini_app_read.',
      parameters: {
        type: 'object',
        required: ['pageId', 'blockId'],
        properties: {
          pageId: { type: 'string' },
          blockId: { type: 'string' },
          source: { type: 'string', description: 'The whole new source: the title: line, any use:/data: lines, then all the HTML and scripts. Never only the part you changed.' },
          find: { type: 'string', description: 'The exact piece of the source to change.' },
          replace_with: { type: 'string', description: 'What takes its place. "" deletes it.' },
          allow_shrink: { type: 'boolean', description: 'With source: true when much of the app is meant to go. Without it that is refused, with what would go.' },
        },
      },
      requiresConfirmation: true,
      permissionLevel: 'requires-approval',
      category: 'canvas',
      source: 'built-in',
      handler: answering(async (args, _token, invocation) => {
        const pageId = wordsArg(args, 'pageId') ?? '', blockId = wordsArg(args, 'blockId') ?? '';
        const whole = textArg(args, 'source'), find = textArg(args, 'find'), replaceWith = textArg(args, 'replace_with');
        const no = (content: string): IToolResult => ({ content: `${content} Nothing was changed.`, isError: true });
        if ((whole === undefined) === (find === undefined)) return no('Send either `source` (the whole new source) or `find` with `replace_with` (one piece of it).');
        if (find !== undefined && (!find || replaceWith === undefined)) return no('`find` needs text, and `replace_with` with it ("" to delete that piece).');
        const b = await findOne(pageId, blockId);
        if (!b) return missing(pageId, blockId);
        if (readLibraryRef(b.config)) return { content: 'This app is shared from his Mini-Apps library; nothing was changed. Tell him he can use Use Own Copy on the block to change this one alone.', isError: true };
        const old = String(b.config.src ?? '');
        const sessionId = invocation?.sessionId;
        let src = whole ?? '';
        if (find !== undefined) {
          const at = old.indexOf(find);
          if (at < 0) return no('`find` is not in the app\'s source as it is now. Read it with mini_app_read and copy the piece exactly.');
          if (old.indexOf(find, at + 1) >= 0) return no('`find` is in the source more than once. Send more of the text around it.');
          src = old.slice(0, at) + replaceWith! + old.slice(at + find.length);
        } else if (sessionId) {
          const read = resourceReadState(sessionId, seenKey(pageId, blockId), old);
          if (!read) return no('You have not read this app\'s source. Read it with mini_app_read first.');
          if (read.changed) return no('The app has changed since you read it. Read it again with mini_app_read.');
          if (!read.whole) return no('You have seen only part of this app\'s source. Change it with `find` and `replace_with`.');
        }
        if (!src.trim() || !parseMiniApp(src)) return no('That is not a Mini-App source: a title: line, then the HTML.');
        if (src === old) return no('The app\'s source already is exactly this.');
        const standIn = standInLine(old, src);
        if (standIn) return { content: standInRefusal(standIn), isError: true };
        if (flagArg(args, 'allow_shrink') !== true) {
          const now = headerLines(src);
          const headers = [...headerLines(old)].filter(([name]) => !now.has(name)).map(([, line]) => line);
          const loss = find === undefined ? bigLoss(filledLines(old), filledLines(src)) ?? [] : [];
          if (headers.length || loss.length) {
            return no(`The new source leaves out what the app has:\n${bulletList([...headers, ...loss.filter((l) => !headers.includes(l))])}\nSend the whole source with your change in it, use \`find\` and \`replace_with\`, or allow_shrink: true if it is meant to go.`);
          }
        }
        try { await blocks.update(pageId, blockId, { src }); } catch (err) { return { content: err instanceof Error ? err.message : String(err), isError: true }; }
        const stored = String((await findOne(pageId, blockId))?.config.src ?? '');
        if (stored !== src) return { content: 'The page does not hold the new source after the change. Read the app again with mini_app_read before anything else.', isError: true };
        if (sessionId) {
          const known = resourceReadState(sessionId, seenKey(pageId, blockId), old);
          markResourceSeen(sessionId, seenKey(pageId, blockId), { content: src, partial: find !== undefined && (!known?.whole || known.changed) });
        }
        const gone = itemsGone(filledLines(old), filledLines(src)), come = itemsGone(filledLines(src), filledLines(old));
        const did = ` It had ${filledLines(old).length} lines and has ${filledLines(src).length}: ${come.length} new or rewritten, ${gone.length} no longer there${gone.length ? `:\n${bulletList(gone, 8)}` : '.'}`;
        const ask = needsAllow(src, b.config) ? ' Its Python is not allowed on this block yet, so the block asks him to Allow Python… once before it runs.' : '';
        return { content: `${parseMiniApp(src)?.title ?? 'The app'} is changed on page "${b.pageTitle}" and has started again there.${ask}${did}` };
      }),
    },
  ];
}

/** Register the tools while chat runs and pages are there. */
export function registerMiniAppEditTools(tools: { registerTool(t: IChatTool): IDisposable } | undefined, blocks: MiniAppBlocks | undefined): IDisposable[] {
  if (!tools || !blocks) return [];
  return createMiniAppEditTools(blocks).map((t) => tools.registerTool(t));
}
