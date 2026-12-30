// pageCommands.ts — the commands of one page its bar and its menus run:
// Favorite, and Move To….

import { actOnBlock } from './extensions/shownBlocks.js';
import { openAttachment, type IAttachment, type IAttachmentHost } from './attachments.js';
import { toggleWordCount } from './header/wordCount.js';
import type { CanvasDataService } from './canvasDataService.js';
import { pageMoveTargets } from './pageMoveTargets.js';
import type { IDisposable } from '../../platform/lifecycle.js';

interface IPageCommandsApi {
  readonly commands: { registerCommand(id: string, handler: (...args: unknown[]) => unknown): IDisposable };
  readonly window: {
    showQuickPick(items: readonly { label: string; description?: string }[], options?: { placeholder?: string }): Promise<unknown>;
    showInformationMessage(message: string): Promise<unknown>;
    showErrorMessage(message: string): Promise<unknown>;
  };
}

/** `pages` is asked each time: the data service comes and goes with the workspace. */
export function registerPageCommands(api: IPageCommandsApi, pages: () => CanvasDataService | null, isDatabase: (id: string) => boolean, host: IAttachmentHost): IDisposable[] {
  return [
    // Fold or unfold a page's corner (the button in its bar).
    api.commands.registerCommand('canvas.toggleFavorite', async (...args) => {
      if (typeof args[0] === 'string') await pages()?.toggleFavorite(args[0]);
    }),

    // How long a page is (the number in its bar).
    api.commands.registerCommand('canvas.wordCount', async (...args) => { if (typeof args[0] === 'string') toggleWordCount(args[0]); }),

    // The controls of a block, pressed in it (extensions/shownBlocks.ts).
    api.commands.registerCommand('canvas.code.copy', (...args) => actOnBlock(args[0], 'copy')),
    api.commands.registerCommand('canvas.code.language', (...args) => actOnBlock(args[0], 'language')),
    api.commands.registerCommand('canvas.openAttachment', (...args) => openAttachment(args[0] as IAttachment, host)),

    // Pick a new parent (or the top level) for a page: the page's menu and the sidebar's.
    api.commands.registerCommand('canvas.movePageTo', async (...args) => {
      const pageId = args[0] as string | undefined;
      const data = pages();
      if (!data || !pageId) return;
      try {
        const [page, tree] = await Promise.all([data.getPage(pageId), data.getPageSummaryTree()]);
        if (!page) return;
        const targets = pageMoveTargets(tree, pageId, (id) => isDatabase(id));
        const items = [
          { label: 'Top Level', description: page.parentId === null ? 'Current' : 'No parent page', _id: null as string | null },
          ...targets.map((t) => ({
            label: `${'\u2003'.repeat(t.depth)}${t.title}`,
            description: t.id === page.parentId ? 'Current' : undefined,
            _id: t.id as string | null,
          })),
        ];
        const picked = await api.window.showQuickPick(items, { placeholder: `Move "${page.title || 'Untitled'}" to…` }) as (typeof items)[number] | undefined;
        if (!picked || picked._id === page.parentId) return;
        await data.movePage(pageId, picked._id);
        const where = picked._id ? `"${targets.find((t) => t.id === picked._id)?.title ?? 'page'}"` : 'the top level';
        await api.window.showInformationMessage(`Moved to ${where}.`);
      } catch (err) {
        console.error('[Canvas] Move failed:', err);
        await api.window.showErrorMessage(`Could not move the page. ${err instanceof Error ? err.message : String(err)}`);
      }
    }),
  ];
}
