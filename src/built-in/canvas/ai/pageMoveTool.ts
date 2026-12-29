// pageMoveTool.ts — canvas_move_page: an existing page goes under another page, to the top level, or elsewhere among its siblings
//
// It goes through the atomic `movePageWithBlocks`, so the parent's sub-page
// card moves in the same transaction as the page. Where a page goes is always
// said: leaving the parent out never takes a page out of the one it is in.

import type { IChatTool, IToolResult, ICancellationToken, ToolPermissionLevel } from '../../../services/chatTypes.js';
import type { IBuiltInToolDatabase } from '../../chat/chatTypes.js';
import { given } from './toolArgs.js';

/** Re-parent a page (and keep its embedded pageBlock card in sync). Implemented
 *  in main.ts over the data service's atomic `movePageWithBlocks`. */
export type MovePageFn = (
  pageId: string,
  newParentId: string | null,
  afterSiblingId?: string,
) => Promise<void>;

const TOP = ['top', 'root', 'top level', 'top-level'];

interface PageRow { id: string; title: string; parent_id: string | null }

export function createMovePageTool(
  db: IBuiltInToolDatabase | undefined,
  movePage: MovePageFn,
): IChatTool {
  return {
    name: 'canvas_move_page',
    displaySummary: 'Move a canvas page under another page (or to the top level).',
    description:
      'RE-PARENT an existing canvas page: nest under another page, move to top level, or reorder among its siblings. '
      + 'Ids must be UUIDs. Cycle-safe (cannot move under its own descendant).',
    parameters: {
      type: 'object',
      required: ['pageId'],
      properties: {
        pageId: { type: 'string', description: 'UUID of the page to move (not a title).' },
        newParentId: { type: 'string', description: 'UUID of the destination parent page, or "top" for the TOP LEVEL (no parent). Leave out to keep the parent and only reorder with afterSiblingId.' },
        afterSiblingId: { type: 'string', description: 'UUID of a page under the destination parent; the page is placed directly after it. Leave out to place it last.' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
      if (!db || !db.isOpen) throw new Error('Database is not available');
      const refuse = (content: string): IToolResult => ({ content, isError: true });
      const row = (id: string) => db.get<PageRow>('SELECT id, title, parent_id FROM pages WHERE id = ?', [id]);
      const nameOf = async (parentId: string | null): Promise<string> => (parentId ? `"${(await row(parentId))?.title ?? 'a page that is gone'}" (${parentId})` : 'the top level');

      if (!given(args['pageId'])) return refuse('pageId is required');
      const pageId = String(args['pageId']).trim();
      const page = await row(pageId);
      if (!page) return refuse(`Page not found: ${pageId}. Pass an existing page UUID (resolve titles via canvas_find_pages).`);
      const from = page.parent_id ?? null;

      const siblingId = given(args['afterSiblingId']) ? String(args['afterSiblingId']).trim() : undefined;
      const sibling = siblingId ? await row(siblingId) : undefined;
      if (siblingId && !sibling) return refuse(`Nothing was moved. No page has the id in \`afterSiblingId\`: ${siblingId}.`);
      if (siblingId === pageId) return refuse('Nothing was moved. `afterSiblingId` is the page itself.');

      let to: string | null;
      if (!given(args['newParentId'])) {
        if (!sibling) return refuse(`Nothing was moved. Say where "${page.title}" goes: \`newParentId\` with the UUID of a page, or "top" for the top level. It is now under ${await nameOf(from)}.`);
        to = sibling.parent_id ?? null;
        if (to !== from) return refuse(`Nothing was moved. "${sibling.title}" is not beside "${page.title}": it is under ${await nameOf(to)}. If the page should go there, name that parent in \`newParentId\`.`);
      } else {
        const asked = String(args['newParentId']).trim();
        to = TOP.includes(asked.toLowerCase()) ? null : asked;
        if (to && !(await row(to))) return refuse(`Destination parent not found: ${to}. Pass an existing page UUID, or "top" for the top level.`);
        if (sibling && (sibling.parent_id ?? null) !== to) return refuse(`Nothing was moved. "${sibling.title}" (\`afterSiblingId\`) is under ${await nameOf(sibling.parent_id ?? null)}, not under ${await nameOf(to)}.`);
        if (to === from && !sibling) return { content: `"${page.title}" is already under ${await nameOf(to)}. Nothing was moved. To change its place there, give \`afterSiblingId\`.` };
      }

      try {
        await movePage(pageId, to, siblingId);
      } catch (err) {
        return refuse(`Move failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      const now = (await row(pageId))?.parent_id ?? null;
      if (now !== to) return refuse(`The move did not take: "${page.title}" is under ${await nameOf(now)}.`);
      const place = sibling ? `, right after "${sibling.title}"` : '';
      if (to === from) return { content: `Moved "${page.title}" within ${await nameOf(to)}${place}. Its parent is the same.` };
      return {
        content: `Moved page "${page.title}" from ${await nameOf(from)} to ${await nameOf(to)}${place}, with everything under it.`
          + `${to ? ' The new parent shows its sub-page card.' : ''} To put it back, move it with newParentId ${from ? `"${from}"` : '"top"'}.`,
      };
    },
  };
}
