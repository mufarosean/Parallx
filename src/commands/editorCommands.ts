// editorCommands.ts — Editor split/close, markdown preview, and editor navigation
//
// Extracted from structuralCommands.ts during Milestone 7.2 Phase D (C.7).

import type { CommandDescriptor } from './commandTypes.js';
import type { IEditorGroupService } from '../services/serviceTypes.js';
import { GroupDirection } from '../services/serviceTypes.js';
import { tabRowEditors } from '../editor/toolTabIcons.js';
import type { IEditorInput } from '../editor/editorInput.js';

// ─── Editor Commands ─────────────────────────────────────────────────────────

/**
 * Phase D step 7 — the editor sheds its tool costume. These two commands
 * were the ENTIRE activate() of the 'parallx.editor.text' built-in, which
 * carried a '*' activation event for their sake. The editor is core by
 * decision (the anchor); its commands register like every other core
 * command, and the costume manifest is gone.
 */
export const toggleWordWrap: CommandDescriptor = {
  id: 'editor.toggleWordWrap',
  title: 'Toggle Word Wrap',
  category: 'View',
  keybinding: 'Alt+Z',
  aiInvocable: true,
  aiDescription: 'Toggle word-wrap in the active editor.',
  handler() {
    // The active editor group is marked with `.editor-group--active`; its
    // textarea holds a back-reference to the TextEditorPane instance, whose
    // toggleWordWrap() updates internal state, CSS, minimap, and events.
    const textarea = document.querySelector(
      '.editor-group--active .editor-pane .text-editor-textarea',
    ) as (HTMLTextAreaElement & { __textEditorPane?: import('../editor/panes/textEditorPane.js').TextEditorPane }) | null;
    if (!textarea) {
      console.warn('[Command] toggleWordWrap — no active text editor');
      return;
    }
    const pane = textarea.__textEditorPane;
    if (pane) pane.toggleWordWrap();
    else textarea.classList.toggle('text-editor-textarea--wrap');
  },
};

export const changeEncoding: CommandDescriptor = {
  id: 'editor.changeEncoding',
  title: 'Change File Encoding',
  category: 'Editor',
  aiInvocable: true,
  aiDescription: 'Open the file encoding picker for the active editor.',
  handler(ctx) {
    const notifications = ctx.getService<import('../services/serviceTypes.js').INotificationService>('INotificationService');
    void notifications?.info('Encoding selection is not yet implemented.');
  },
};

export const splitEditor: CommandDescriptor = {
  id: 'workbench.action.splitEditor',
  title: 'Split Editor Right',
  category: 'Editor',
  keybinding: 'Ctrl+\\',
  aiInvocable: true,
  aiDescription: 'Split the editor area: the active tab moves to a new side on the right; a tab on its own stays and the new side is empty.',
  handler(ctx) {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    if (!editorGroupService) {
      console.warn('[Command] splitEditor — IEditorGroupService not available');
      return;
    }
    const activeGroup = editorGroupService.activeGroup;
    if (!activeGroup) {
      console.warn('[Command] splitEditor — no active editor group');
      return;
    }
    editorGroupService.splitEditor(activeGroup.id, GroupDirection.Right);
  },
};

export const splitEditorOrthogonal: CommandDescriptor = {
  id: 'workbench.action.splitEditorOrthogonal',
  title: 'Split Editor Down',
  category: 'Editor',
  aiInvocable: true,
  aiDescription: 'Split the editor area: the active tab moves to a new side below; a tab on its own stays and the new side is empty.',
  handler(ctx) {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    if (!editorGroupService) {
      console.warn('[Command] splitEditorOrthogonal — IEditorGroupService not available');
      return;
    }
    const activeGroup = editorGroupService.activeGroup;
    if (!activeGroup) {
      console.warn('[Command] splitEditorOrthogonal — no active editor group');
      return;
    }
    editorGroupService.splitEditor(activeGroup.id, GroupDirection.Down);
  },
};

/** On purpose: two places in one long page at once. Nothing else opens a page twice. */
export const showOnBothSides: CommandDescriptor = {
  id: 'workbench.action.showOnBothSides',
  title: 'Show This Page on Both Sides',
  category: 'Editor',
  aiInvocable: true,
  aiDescription: 'Open the active page a second time beside itself, to see two places in it at once.',
  handler(ctx) {
    const groups = ctx.getService<IEditorGroupService>('IEditorGroupService'), group = groups?.activeGroup, editor = group?.model.activeEditor;
    if (!groups || !group || !editor) return;
    const beside = groups.findGroup(GroupDirection.Right, group.id) ?? groups.splitGroup(group.id, GroupDirection.Right);
    beside?.openEditor(editor, { pinned: true });
  },
};

/** The active editor to the group before or after (a tab drag, from the keyboard). */
function moveActiveEditor(where: 'previous' | 'next') {
  return (ctx: Parameters<CommandDescriptor['handler']>[0]) => {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    const group = editorGroupService?.activeGroup;
    const editor = group?.model.activeEditor;
    if (!editorGroupService || !group || !editor) return;
    editorGroupService.moveEditorToGroup(group.id, editor.id, where);
  };
}

export const moveEditorToNextGroup: CommandDescriptor = {
  id: 'workbench.action.moveEditorToNextGroup',
  title: 'Move Editor to Next Group',
  category: 'Editor',
  aiInvocable: true,
  aiDescription: 'Move the active editor tab into the editor group after its own, splitting one off when there is none.',
  handler: moveActiveEditor('next'),
};

export const moveEditorToPreviousGroup: CommandDescriptor = {
  id: 'workbench.action.moveEditorToPreviousGroup',
  title: 'Move Editor to Previous Group',
  category: 'Editor',
  aiInvocable: true,
  aiDescription: 'Move the active editor tab into the editor group before its own.',
  handler: moveActiveEditor('previous'),
};

export const closeActiveEditor: CommandDescriptor = {
  id: 'workbench.action.closeActiveEditor',
  title: 'Close Editor',
  category: 'Editor',
  keybinding: 'Ctrl+W',
  aiInvocable: true,
  aiDescription: 'Close the currently active editor tab.',
  async handler(ctx) {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    if (!editorGroupService) return;
    const group = editorGroupService.activeGroup;
    if (!group) return;
    const activeIdx = group.model.activeIndex;
    if (activeIdx >= 0) {
      await group.model.closeEditor(activeIdx);
    }
  },
};

export const nextEditor: CommandDescriptor = {
  id: 'workbench.action.nextEditor',
  title: 'Open Next Editor',
  category: 'Editor',
  keybinding: 'Ctrl+PageDown',
  aiInvocable: true,
  aiDescription: 'Switch focus to the next editor tab.',
  handler(ctx) {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    if (!editorGroupService) return;
    const group = editorGroupService.activeGroup;
    if (!group || group.model.count === 0) return;
    stepTabRow(group.model, 1);
  },
};

export const previousEditor: CommandDescriptor = {
  id: 'workbench.action.previousEditor',
  title: 'Open Previous Editor',
  category: 'Editor',
  keybinding: 'Ctrl+PageUp',
  aiInvocable: true,
  aiDescription: 'Switch focus to the previous editor tab.',
  handler(ctx) {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    if (!editorGroupService) return;
    const group = editorGroupService.activeGroup;
    if (!group || group.model.count === 0) return;
    stepTabRow(group.model, -1);
  },
};

/** Next or previous along the tab row as shown (a tool's shared tab is one stop), not the group's full list. */
function stepTabRow(model: { readonly editors: readonly IEditorInput[]; readonly activeEditor: IEditorInput | undefined; indexOf(e: IEditorInput): number; setActive(i: number): void }, step: 1 | -1): void {
  const row = tabRowEditors(model, model.editors, model.activeEditor);
  const at = Math.max(0, row.findIndex((e) => e === model.activeEditor));
  const next = row[(at + step + row.length) % row.length];
  if (next) model.setActive(model.indexOf(next));
}

// ─── Markdown Preview Commands ───────────────────────────────────────────────

/** Check if a filename has a markdown extension. */
function isMarkdownFile(name: string): boolean {
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.substring(dotIdx).toLowerCase() : '';
  return ext === '.md' || ext === '.markdown' || ext === '.mdx';
}

export const markdownOpenPreviewToSide: CommandDescriptor = {
  id: 'markdown.showPreviewToSide',
  title: 'Markdown: Open Preview to the Side',
  category: 'Markdown',
  keybinding: 'Ctrl+K V',
  aiInvocable: true,
  aiDescription: 'Open a rendered markdown preview alongside the source file.',
  async handler(ctx) {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    if (!editorGroupService) return;

    const activeGroup = editorGroupService.activeGroup;
    if (!activeGroup) return;

    const activeEditor = activeGroup.model.activeEditor;
    if (!activeEditor || activeEditor.typeId !== 'parallx.editor.file') return;
    if (!isMarkdownFile(activeEditor.name)) return;

    // The preview input exists before the split: an emptied group waiting on
    // an await is closed before the preview can land in it.
    const { MarkdownPreviewInput } = await import('../editor/panes/markdownPreviewInput.js');
    const previewInput = MarkdownPreviewInput.create(activeEditor as any);

    // Split right to create a new group
    const newGroup = editorGroupService.splitGroup(activeGroup.id, GroupDirection.Right);
    if (!newGroup) return;

    newGroup.openEditor(previewInput, { pinned: true });
  },
};

export const markdownEditSource: CommandDescriptor = {
  id: 'markdown.editSource',
  title: 'Markdown: Edit Source',
  category: 'Markdown',
  aiInvocable: true,
  aiDescription: 'Open the text of the Markdown page in front beside it, to edit; the page follows what is typed.',
  async handler(ctx) {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    const activeGroup = editorGroupService?.activeGroup;
    const page = activeGroup?.model.activeEditor as { typeId: string; sourceInput?: unknown } | undefined;
    if (!editorGroupService || !activeGroup || !page || page.typeId !== 'parallx.editor.markdownPreview' || !page.sourceInput) return;
    const source = page.sourceInput as Parameters<typeof activeGroup.openEditor>[0];
    // Already open somewhere: bring it forward, no second copy.
    for (const group of editorGroupService.groups) {
      const at = group.model.editors.indexOf(source);
      if (at >= 0) { group.model.setActive(at); group.focus?.(); return; }
    }
    const newGroup = editorGroupService.splitGroup(activeGroup.id, GroupDirection.Right);
    if (!newGroup) return;
    newGroup.openEditor(source, { pinned: true });
  },
};

export const markdownOpenPreview: CommandDescriptor = {
  id: 'markdown.showPreview',
  title: 'Markdown: Open Preview',
  category: 'Markdown',
  aiInvocable: true,
  aiDescription: 'Open a rendered preview of the active markdown file in place.',
  async handler(ctx) {
    const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
    if (!editorGroupService) return;

    const activeGroup = editorGroupService.activeGroup;
    if (!activeGroup) return;

    const activeEditor = activeGroup.model.activeEditor;
    if (!activeEditor || activeEditor.typeId !== 'parallx.editor.file') return;
    if (!isMarkdownFile(activeEditor.name)) return;

    // Open preview in the same group (replaces the text editor tab)
    const { MarkdownPreviewInput } = await import('../editor/panes/markdownPreviewInput.js');
    const previewInput = MarkdownPreviewInput.create(activeEditor as any);
    activeGroup.openEditor(previewInput, { pinned: true });
  },
};

// ─── M48: Selection → AI Action Commands ─────────────────────────────────────

/**
 * Helper: get the selected text and source from the active editor pane.
 * Works across PDF, text, and markdown panes.
 */
function getActiveSelectionPayload(
  ctx: Parameters<CommandDescriptor['handler']>[0],
  actionId: string,
): { selectedText: string; surface: string; actionId: string; source: { fileName: string; filePath: string; startLine?: number; endLine?: number; pageNumber?: number } } | undefined {
  const editorGroupService = ctx.getService<IEditorGroupService>('IEditorGroupService');
  if (!editorGroupService) return undefined;
  const group = editorGroupService.activeGroup;
  if (!group) return undefined;
  const pane = (group as any).activePane;
  if (!pane || typeof pane.getSelectedText !== 'function') return undefined;

  const text = pane.getSelectedText();
  if (!text) return undefined;

  const source = typeof pane.getSelectionSource === 'function'
    ? pane.getSelectionSource()
    : { fileName: pane.input?.name ?? 'unknown', filePath: pane.input?.name ?? 'unknown' };

  const surface = pane.id?.includes('pdf') ? 'pdf'
    : pane.id?.includes('markdown') ? 'markdown'
    : 'text';

  return { selectedText: text, surface, actionId, source: source ?? { fileName: 'unknown', filePath: 'unknown' } };
}

export const addSelectionToChat: CommandDescriptor = {
  id: 'editor.addSelectionToChat',
  title: 'Add Selection to Chat',
  category: 'AI',
  handler(ctx) {
    const payload = getActiveSelectionPayload(ctx, 'add-to-chat');
    if (!payload) return;
    document.dispatchEvent(
      new CustomEvent('parallx-selection-action', { bubbles: true, detail: payload }),
    );
  },
};
