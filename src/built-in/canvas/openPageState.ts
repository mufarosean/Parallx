// openPageState.ts — small questions and orders to a page that is open in an editor

import type { Editor } from '@tiptap/core';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { editorContentForStorage } from './unknownContent.js';

/**
 * A block with an editor of its own open (a formula, a diagram) puts what is
 * typed in it on the page: sent before the page is saved for the last time.
 */
export function commitOpenEditors(editor: Editor | null): void {
  try { editor?.view.dom.dispatchEvent(new CustomEvent('canvas:commit-open-editors')); } catch { /* the view is already gone */ }
}

/** The pages this document holds cards of. */
export function linkedPageIds(doc: PMNode): Set<string> {
  const ids = new Set<string>();
  doc.descendants((node) => {
    const id = node.type.name === 'pageBlock' ? node.attrs['pageId'] as unknown : null;
    if (typeof id === 'string' && id) ids.add(id);
    return true;
  });
  return ids;
}

/** A stored document as the editor would save it untouched: with the defaults its schema fills in. */
export function asEditorWouldStore(doc: unknown, schema: Schema): string {
  return editorContentForStorage({ getJSON: () => { try { return schema.nodeFromJSON(doc).toJSON(); } catch { return doc; } } });
}
