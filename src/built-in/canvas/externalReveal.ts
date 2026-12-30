// externalReveal.ts — what someone else wrote, shown on an open page block by block
//
// The page is open while it is shown, so it can be typed in, written to again
// or closed before the last block is in. The place where the next block goes
// follows every change made meanwhile, and the first one the person makes ends
// the show: the rest goes in at once. A page is never left half shown.

import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';

export interface IReveal {
  /** Everything is in: true. False when the editor went away first. */
  readonly done: Promise<boolean>;
  /** The person changed the page while it was being shown: their change has yet to be saved. */
  readonly typed: boolean;
  /** Put in what is left, now. */
  finish(): void;
}

/** Puts `nodes` in at `at` one at a time, `every` ms apart. `mark` adds to each step what the page draws on it (from and to: all shown so far). */
export function revealBlocks(editor: Editor, at: { from: number; to: number }, nodes: readonly PMNode[], every: number, mark: (tr: Transaction, shown: readonly number[], from: number, to: number) => void): IReveal {
  let { from, to } = at;
  let next = 0, typed = false, over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settle!: (whole: boolean) => void;
  const done = new Promise<boolean>((r) => { settle = r; });
  const end = (whole: boolean): void => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    editor.off('transaction', follow);
    settle(whole);
  };
  const put = (count: number): void => {
    if (over) return;
    if (editor.isDestroyed) return end(false);
    const some = nodes.slice(next, next + count);
    if (some.length) {
      // Between two blocks, wherever that is by now.
      const $to = editor.state.doc.resolve(Math.min(to, editor.state.doc.content.size));
      const place = $to.depth ? $to.after(1) : $to.pos;
      const tr = editor.state.tr.insert(place, some as PMNode[]);
      tr.setMeta('addToHistory', false).setMeta('canvasExternalApply', true);
      to = place + some.reduce((n, node) => n + node.nodeSize, 0);
      mark(tr, some.map((_, i) => next + i), from, to);
      next += some.length;
      editor.view.dispatch(tr);
      try {
        const spot = editor.view.domAtPos(Math.min(to, editor.state.doc.content.size));
        const el = (spot.node.nodeType === 1 ? spot.node : spot.node.parentElement) as HTMLElement | null;
        if (!typed) el?.scrollIntoView({ block: 'nearest' });
      } catch { /* it is in, if not in view */ }
    }
    if (next >= nodes.length) end(true);
  };
  const follow = ({ transaction: tr }: { transaction: Transaction }): void => {
    if (!tr.docChanged || tr.getMeta('canvasExternalApply')) return;
    from = tr.mapping.map(from, -1);
    to = Math.max(from, tr.mapping.map(to, -1));
    if (tr.getMeta('addToHistory') === false) return; // the page's own upkeep (ids), not the person
    typed = true;
    clearTimeout(timer);
    timer = setTimeout(() => put(nodes.length), 0); // after this change is done with
  };
  const step = (): void => { put(1); if (!over && !typed) timer = setTimeout(step, every); };
  editor.on('transaction', follow);
  timer = setTimeout(step, nodes.length ? every : 0);
  return { done, get typed() { return typed; }, finish: () => put(nodes.length) };
}
