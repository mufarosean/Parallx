// inlineMathEditor.ts — the formula editor as one of the canvas's menus
//
// The editor itself is formulaEditor.ts, the same for inline and block
// formulas. This is its place among the menus: opening a formula closes the
// others, a click outside keeps what is typed, and the slash menu, the
// selection toolbar and a click on an inline formula open it through here.

import type { Editor } from '@tiptap/core';
import type { IDisposable } from '../../../platform/lifecycle.js';
import type { ICanvasMenu, CanvasMenuRegistry } from '../menus/canvasMenuRegistry.js';
import { onFormulaOpen, openFormula, openFormulaIn } from './formulaEditor.js';

export { setFormulaModel } from './formulaEditor.js';
export { textToMath } from './mathWords.js';

export interface InlineMathEditorHost {
  /** The current TipTap editor instance (may be null before init). */
  readonly editor: Editor | null;
}

export class InlineMathEditorController implements ICanvasMenu {
  readonly id = 'inline-math-editor';
  private _registration: IDisposable | null = null;

  constructor(
    private readonly _host: InlineMathEditorHost,
    private readonly _registry: CanvasMenuRegistry,
  ) {}

  get visible(): boolean { return openFormulaIn(this._host.editor) !== null; }

  containsTarget(target: Node): boolean {
    const open = openFormulaIn(this._host.editor);
    return !!open && (open.root.contains(target) || !!open.anchor?.contains(target));
  }

  create(): void {
    this._registration = this._registry.register(this);
    if (this._host.editor) onFormulaOpen(this._host.editor, () => this._registry.notifyShow(this.id));
  }

  /** Open the formula at `pos`; one with nothing in it was just put there. */
  show(pos: number, latex: string): void {
    if (this._host.editor) openFormula(this._host.editor, pos, { isNew: !latex });
  }

  /** Closed by a click elsewhere or by another menu: what is typed is kept. */
  hide(): void { openFormulaIn(this._host.editor)?.close('stay'); }

  dispose(): void {
    this._registration?.dispose();
    this._registration = null;
  }
}
