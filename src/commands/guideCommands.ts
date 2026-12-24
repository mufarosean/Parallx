// guideCommands.ts — Help › AI User Guide.
//
// The guide is a document of the app's own folder (docs/ai/AI_USER_GUIDE.md),
// not a file of any workspace. It is read through the app's own page and
// shown in a read-only document tab: nothing asks to add a folder to the
// workspace, and nothing in it can be changed by mistake.

import type { CommandDescriptor } from './commandTypes.js';
import type { IEditorService, INotificationService } from '../services/serviceTypes.js';
import { ReadonlyMarkdownInput } from '../editor/panes/readonlyMarkdownInput.js';

/** Where the guide is, from the app's page. */
export const AI_USER_GUIDE_URL = './docs/ai/AI_USER_GUIDE.md';
const GUIDE_TITLE = 'AI User Guide';

/** The guide's tab while it is open, so a second ask shows it again and opens no twin. */
let open: ReadonlyMarkdownInput | null = null;

export const openAiUserGuide: CommandDescriptor = {
  id: 'workbench.action.openAiUserGuide',
  title: GUIDE_TITLE,
  category: 'Help',
  async handler(ctx) {
    const editors = ctx.getService<IEditorService>('IEditorService');
    if (!editors) return;
    if (open && !open.isDisposed) { await editors.openEditor(open, { pinned: true }); return; }
    let text = '';
    try {
      const res = await fetch(AI_USER_GUIDE_URL);
      if (res.ok) text = await res.text();
    } catch { /* said below */ }
    if (!text.trim()) {
      void ctx.getService<INotificationService>('INotificationService')?.warn('The AI User Guide was not found in the app\'s folder (docs/ai/AI_USER_GUIDE.md).');
      return;
    }
    const input = ReadonlyMarkdownInput.create(text, GUIDE_TITLE);
    open = input;
    input.onWillDispose(() => { if (open === input) open = null; });
    await editors.openEditor(input, { pinned: true });
  },
};
