// titleEnter.ts — Enter in a page's title goes to the page's first line.
//
// A page can start with a block that holds no text (a tool's block, an
// image). Putting the caret "at the start" then selects that block, and the
// next key typed replaces it. So such a page is given an empty line above
// the block, and the caret goes there.

import type { Editor } from '@tiptap/core';

export function focusPageStart(editor: Editor | null | undefined): void {
  if (!editor) return;
  const first = editor.state.doc.firstChild;
  if (first && !first.isTextblock && editor.isEditable) {
    editor.chain().insertContentAt(0, { type: 'paragraph' }).focus('start').run(); editor.view?.focus();
    return;
  }
  editor.commands.focus('start'); editor.view?.focus(); // now, not a frame later: what is typed next is the page's
}
