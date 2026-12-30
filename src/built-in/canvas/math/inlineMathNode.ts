// inlineMathNode.ts — a formula inside a line of text
//
// The package's node (its attributes, its text, its Backspace), with the
// canvas's own drawing and typing rules: `$a=$` keeps its `=`, `$$…$$` alone
// on its line makes a block formula, and a formula that cannot be drawn shows
// its text. Clicking it opens the formula editor (canvasEditorProvider.ts).

import { InputRule } from '@tiptap/core';
import { InlineMathNode as PackageInlineMath } from '@aarkue/tiptap-math-extension';
import { Selection } from '@tiptap/pm/state';
import { createBlock } from '../../../ui/kit.js';
import { openFormulaIn, registerFormulaView, storedLatex } from './formulaEditor.js';
import { typedMath } from './mathWords.js';
import { drawMath, fitMath, watchWidth } from './mathRender.js';

const DOUBLE = /\$\$(?!\s)([^$]*?(?<![\\\s]))\$\$$/;
const SINGLE = /(?<!\$)\$(?![$\s,.])((?:[^$\\]|\\\$|\\)+?(?<![\\\s(["]))\$$/;

export const InlineMath = PackageInlineMath.extend({
  addInputRules() {
    return [
      new InputRule({
        find: DOUBLE,
        handler: ({ state, range, match }) => {
          const latex = typedMath(match[1]);
          if (!latex) return;
          const { tr, schema } = state;
          const $from = state.doc.resolve(range.from);
          const alone = range.from === $from.start() && range.to === $from.end() && $from.parent.type.name === 'paragraph';
          const holder = $from.node(-1); const at = $from.index(-1);
          if (alone && schema.nodes.mathBlock && holder.canReplaceWith(at, at + 1, schema.nodes.mathBlock)) {
            const pos = $from.before();
            tr.replaceWith(pos, $from.after(), schema.nodes.mathBlock.create({ latex }));
            const after = pos + 1;
            if (!tr.doc.resolve(after).nodeAfter?.isTextblock) tr.insert(after, schema.nodes.paragraph.create());
            tr.setSelection(Selection.near(tr.doc.resolve(after + 1)));
            return;
          }
          tr.replaceWith(range.from, range.to, this.type.create({ latex, evaluate: 'no', display: 'yes' }));
        },
      }),
      new InputRule({
        find: SINGLE,
        handler: ({ state, range, match }) => {
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex: typedMath(match[1]), evaluate: 'no', display: 'no' }));
        },
      }),
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node;
      const dom = createBlock(null, 'span', { className: 'tiptap-math latex' });
      const drawing = createBlock(dom, 'span');
      const draw = (latex: string): void => {
        dom.classList.remove('canvas-math-source', 'canvas-math-blank');
        if (!latex) { drawing.textContent = 'formula'; dom.classList.add('canvas-math-blank'); }
        else if (!drawMath(drawing, latex, current.attrs.display === 'yes')) { drawing.textContent = latex; dom.classList.add('canvas-math-source'); }
        fit();
      };
      // A line breaks a long formula at its signs; only a piece wider than the line has to shrink.
      const fit = (): void => {
        const line = dom.parentElement;
        if (!line) return;
        const widest = Math.max(0, ...[...drawing.querySelectorAll<HTMLElement>('.katex-html > .base, .katex-display .katex')].map((b) => b.getBoundingClientRect().width));
        dom.classList.toggle('canvas-math-wide', widest > line.clientWidth + 1 && line.clientWidth > 0);
        fitMath(dom, () => (dom.classList.contains('canvas-math-wide') ? widest : 0));
      };
      let preview: string | null = null;
      registerFormulaView(dom, { preview: (latex) => { preview = latex; draw(latex ?? storedLatex(current.attrs)); } });
      draw(storedLatex(node.attrs));
      let stopWatching = (): void => {};
      queueMicrotask(() => { const line = dom.parentElement; if (line) { fit(); stopWatching = watchWidth(line, fit); } });
      return {
        dom,
        update(updated) {
          if (updated.type !== current.type) return false;
          const changed = storedLatex(updated.attrs) !== storedLatex(current.attrs) || updated.attrs.display !== current.attrs.display;
          current = updated;
          if (changed && preview === null) draw(storedLatex(updated.attrs));
          return true;
        },
        stopEvent: (e) => keepsField(e, editor, getPos),
        ignoreMutation: () => true,
        destroy: () => stopWatching(),
      };
    };
  },
});

/** A press on the formula being edited leaves the field as it is. */
export function keepsField(e: Event, editor: Parameters<typeof openFormulaIn>[0], getPos: unknown): boolean {
  const open = openFormulaIn(editor);
  if (!open || typeof getPos !== 'function' || open.pos !== getPos()) return false;
  if (e.type === 'mousedown') e.preventDefault();
  return true;
}
