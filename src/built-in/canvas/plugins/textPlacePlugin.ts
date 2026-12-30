// textPlacePlugin.ts — a page as a place to write for the person (src/ui/textPlace.ts)
//
// Spoken words arrive at the cursor and are put right as they come. They are
// kept as a range that follows the page through every other change, so the
// person can go on typing elsewhere. A small mark at the end of the words says
// that the page is listening.

import './textPlace.css';
import { Plugin, PluginKey, Selection, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { createBlock } from '../../../ui/block.js';
import { offerTextPlace, wantsSpace, type ITextPlace } from '../../../ui/textPlace.js';

interface Range { readonly id: number; readonly from: number; readonly to: number }
/** One range for each place: the last words of one may still be coming when the next begins. */
const key = new PluginKey<readonly Range[]>('canvasTextPlace');
let places = 0;

export function openPagePlace(view: EditorView): ITextPlace | null {
  if (!view.editable) return null;
  const { $to } = view.state.selection;
  const at = $to.parent.inlineContent ? $to.pos : (Selection.near($to) as Selection).to;
  if (!view.state.doc.resolve(at).parent.inlineContent) return null;
  const $at = view.state.doc.resolve(at);
  const id = ++places;
  const range = (): Range | undefined => (view.isDestroyed ? undefined : key.getState(view.state)?.find((r) => r.id === id));
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)).setMeta(key, { id, from: at, to: at }));
  return {
    spaceFirst: wantsSpace($at.parent.textBetween(0, $at.parentOffset, undefined, '\ufffc')),
    getText() { const r = range(); return r ? view.state.doc.textBetween(r.from, r.to, '\n', '\ufffc') : ''; },
    setText(text) {
      const r = range();
      if (!r) return;
      const { tr, selection } = view.state;
      const following = selection.empty && selection.from === r.to;
      if (text) tr.insertText(text, r.from, r.to); else tr.delete(r.from, r.to);
      const to = r.from + text.length;
      tr.setMeta(key, { id, from: r.from, to });
      if (following) tr.setSelection(TextSelection.create(tr.doc, to)).scrollIntoView();
      view.dispatch(tr);
    },
    level(level) { view.dom.querySelector<HTMLElement>('.canvas-listening')?.style.setProperty('--level', String(level)); },
    end() { if (range()) view.dispatch(view.state.tr.setMeta(key, { id, ended: true }).setMeta('addToHistory', false)); },
  };
}

export function textPlacePlugin(): Plugin {
  return new Plugin<readonly Range[]>({
    key,
    state: {
      init: () => [],
      apply(tr, was) {
        const set = tr.getMeta(key) as (Range & { ended?: boolean }) | undefined;
        if (!set && !tr.docChanged) return was;
        const others = was.filter((r) => r.id !== set?.id).map((r) => {
          const from = tr.mapping.map(r.from, 1), to = tr.mapping.map(r.to, -1);
          return { id: r.id, from: Math.min(from, to), to };
        });
        return set && !set.ended ? [...others, set] : others;
      },
    },
    props: {
      decorations(state) {
        const range = key.getState(state)?.at(-1);
        if (!range) return null;
        return DecorationSet.create(state.doc, [Decoration.widget(range.to, () => createBlock(null, 'span', { className: 'canvas-listening', attrs: { role: 'img', 'aria-label': 'Listening' } }), { side: 1, key: 'listening' })]);
      },
    },
    view(view) { const offer = offerTextPlace(view.dom, () => openPagePlace(view)); return { destroy: () => offer.dispose() }; },
  });
}
