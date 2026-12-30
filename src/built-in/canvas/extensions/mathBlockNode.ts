// mathBlockNode.ts — a formula on its own line
//
// Draws the formula, and opens the one formula editor (math/formulaEditor.ts)
// on a click, or on Enter while the formula is selected. It never opens by
// itself: an empty one on a page being opened must not take the keyboard. A
// formula wider than its place shrinks, then scrolls in its own box.

import { Extension, Node, mergeAttributes, type Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { createBlock } from '../../../ui/kit.js';
import { FORMULA_NODES, openFormula, registerFormulaView } from '../math/formulaEditor.js';
import { keepsField } from '../math/inlineMathNode.js';
import { drawMath, fitMath, watchWidth } from '../math/mathRender.js';

/** Enter on a selected formula, block or inline, opens it. Before the
 *  editor's own Enter, after the one for selected blocks. */
const FormulaKeys = Extension.create({
  name: 'formulaKeys',
  priority: 150,
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { selection } = this.editor.state;
        if (!(selection instanceof NodeSelection) || !FORMULA_NODES.has(selection.node.type.name)) return false;
        return openFormula(this.editor, selection.from) !== null;
      },
    };
  },
});

/** Put a new formula in place of `range` and open it (the slash menu). */
export function insertMathBlock(editor: Editor, range: { from: number; to: number }): void {
  editor.chain().insertContentAt(range, { type: 'mathBlock', attrs: { latex: '' } }).run();
  let at = -1;
  editor.state.doc.nodesBetween(Math.max(0, range.from - 1), Math.min(editor.state.doc.content.size, range.from + 2), (n, pos) => {
    if (at < 0 && n.type.name === 'mathBlock' && !n.attrs.latex) at = pos;
    return at < 0;
  });
  if (at >= 0) openFormula(editor, at, { isNew: true });
}

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addExtensions() { return [FormulaKeys]; },

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-latex') || '',
        renderHTML: (attributes: Record<string, any>) => ({ 'data-latex': attributes.latex }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="mathBlock"]' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    // An atom has no content hole: the node view draws everything.
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'mathBlock', class: 'canvas-math-block' })];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = createBlock(null, 'div', { className: 'canvas-math-block', attrs: { 'data-type': 'mathBlock' } });
      // Blocks move by their handle, not by dragging the formula itself.
      dom.draggable = false;
      const drawing = createBlock(dom, 'div', { className: 'canvas-math-block-render' });

      let latex = String(node.attrs.latex ?? '');
      let preview: string | null = null;
      const fit = (): void => fitMath(drawing, () => drawing.querySelector<HTMLElement>('.katex-html')?.scrollWidth ?? 0);
      const draw = (tex: string): void => {
        dom.classList.remove('canvas-math-source', 'canvas-math-blank');
        if (!tex) {
          // While it is being written the field says what to do.
          drawing.textContent = preview === null ? 'Click to write a formula' : '';
          dom.classList.add('canvas-math-blank');
        } else if (!drawMath(drawing, tex, true)) {
          drawing.textContent = tex;
          dom.classList.add('canvas-math-source');
        }
        fit();
      };
      registerFormulaView(dom, { preview: (tex) => { preview = tex; draw(tex ?? latex); } });
      draw(latex);
      const stopWatching = watchWidth(drawing, fit);

      dom.addEventListener('dragstart', (e) => { e.preventDefault(); e.stopPropagation(); });
      dom.addEventListener('click', (e) => {
        const pos = getPos();
        if (typeof pos !== 'number' || !editor.isEditable) return;
        e.stopPropagation();
        openFormula(editor, pos);
      });

      return {
        dom,
        update(updated) {
          if (updated.type.name !== 'mathBlock') return false;
          const next = String(updated.attrs.latex ?? '');
          const changed = next !== latex;
          latex = next;
          if (changed && preview === null) draw(latex);
          return true;
        },
        stopEvent: (e) => keepsField(e, editor, getPos),
        ignoreMutation: () => true,
        destroy: () => stopWatching(),
      };
    };
  },
});
