// wordCount.ts — the page's length in its ribbon: a number, and the rest on a press
//
// With text selected it counts the selection. It follows the editor a moment
// after typing stops, so a long page does not count itself at every key.

import './wordCount.css';
import type { Editor } from '@tiptap/core';
import { attachPopupDismiss, layoutPopup } from '../../../ui/dom.js';
import { createBlock, createReading, createSurface } from '../../../ui/kit.js';
import { countProse, readingTime, type PageCounts } from '../pageCounts.js';

const SETTLE_MS = 200;
const said = (n: number): string => n.toLocaleString();

export interface IWordCount {
  readonly button: HTMLElement;
  follow(editor: Editor): void;
  dispose(): void;
}

/** The counts on screen, by page: what the command opens. */
const shown = new Map<string, Set<{ readonly button: HTMLElement; toggle(): void }>>();

/** Open or close the word count of a page: the one whose ribbon is in front. */
export function toggleWordCount(pageId: string): void {
  const all = [...(shown.get(pageId) ?? [])];
  (all.find((c) => c.button.contains(document.activeElement)) ?? all.find((c) => c.button.offsetParent))?.toggle();
}

export function createWordCount(pageId: string): IWordCount {
  let editor: Editor | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let page: PageCounts = countProse(null);
  let part: PageCounts | null = null;
  let close: (() => void) | null = null;

  // A reading that opens, like the edited stamp beside it: words, not a button among buttons.
  const button = createReading(null, { id: 'canvas.page.wordCount', label: 'Word Count', text: '0 words', className: 'canvas-top-ribbon-edited canvas-word-count', command: 'canvas.wordCount', args: [pageId] });
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');

  const count = (): void => {
    if (!editor || editor.isDestroyed) return;
    const { doc, selection } = editor.state;
    page = countProse(doc.toJSON());
    part = selection.empty ? null : countProse({ type: 'doc', content: doc.slice(selection.from, selection.to).content.toJSON() ?? [] });
    if (part && part.words === 0) part = null;
    button.textContent = part ? `${said(part.words)} of ${said(page.words)} words` : `${said(page.words)} ${page.words === 1 ? 'word' : 'words'}`;
  };
  const later = (): void => { clearTimeout(timer); timer = setTimeout(count, SETTLE_MS); };

  function open(): void {
    count();
    const c = part ?? page;
    const card = createBlock(document.body, 'div', { className: 'canvas-word-card', attrs: { role: 'dialog', 'aria-label': part ? 'Word count of the selection' : 'Word count', tabindex: '-1', title: 'Tables, code and formulas are not counted' } });
    for (const [name, value] of [['Words', said(c.words)], ['Characters', said(c.characters)], ['Without spaces', said(c.withoutSpaces)], ['Sentences', said(c.sentences)], ['Reading time', readingTime(c.seconds)]] as const) {
      createBlock(card, 'span', { text: name });
      createBlock(card, 'span', { className: 'canvas-word-card-value', text: value });
    }
    const box = button.getBoundingClientRect();
    layoutPopup(card, { x: box.right - card.offsetWidth, y: box.bottom + 4 });
    const surface = createSurface(card, { id: 'canvas.wordCount', owner: 'canvas', label: 'Word Count' });
    button.setAttribute('aria-expanded', 'true');
    const detach = attachPopupDismiss([card, button], () => close?.());
    close = () => {
      const inside = card.contains(document.activeElement);
      detach(); surface.dispose(); card.remove(); close = null;
      button.setAttribute('aria-expanded', 'false');
      if (inside) button.focus();
    };
    card.focus();
  }

  const me = { button, toggle: () => (close ? close() : open()) };
  shown.set(pageId, (shown.get(pageId) ?? new Set()).add(me));

  return {
    button,
    follow(next) {
      if (editor === next) return;
      editor = next;
      next.on('update', later); next.on('selectionUpdate', later);
      count();
    },
    dispose() { shown.get(pageId)?.delete(me); clearTimeout(timer); close?.(); if (editor) { editor.off('update', later); editor.off('selectionUpdate', later); } editor = null; },
  };
}
