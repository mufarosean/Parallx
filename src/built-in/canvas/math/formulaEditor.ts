// formulaEditor.ts — the one editor of every formula on a page
//
// A field under the formula, and nothing else: the formula itself is on the
// page and is drawn as he types. The field takes plain math and LaTeX
// (mathWords.ts), offers symbols under the caret (mathCompletions.ts), and
// says in one line what it could not read. After a block formula it takes its
// values too: "where n = 5" (mathValues.ts). Block and inline formulas both
// open it here; their node views only draw (registerFormulaView).
//
// It follows its formula by position through every change of the page, and
// keeps what was typed whichever way it closes: Enter, a click elsewhere, an
// arrow out of the field, or the page going away. Escape alone goes back.

import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import type { IChatMessage, IChatResponseChunk } from '../../../services/chatTypes.js';
import { createBlock, createList, declareControl } from '../../../ui/kit.js';
import { createTextArea } from '../../../ui/inputBox.js';
import type { IDisposable } from '../../../platform/lifecycle.js';
import { COMMIT_OPEN_EDITORS } from '../extensions/liveBlock.js';
import { latexToWords, readMath, usedSymbols } from './mathWords.js';
import { emptyPlace, halfTyped, offersAt, type MathOffer } from './mathCompletions.js';
import { drawMath, mathProblem } from './mathRender.js';
import { joinWhere, readValues, splitWhere, type WhereParts } from './mathValues.js';
import './formula.css';

export const FORMULA_NODES: ReadonlySet<string> = new Set(['mathBlock', 'inlineMath']);

/** The canvas's one way to a model (canvasMenuRegistry hands it over). */
type AskModel = (messages: readonly IChatMessage[], options?: object, signal?: AbortSignal) => AsyncIterable<IChatResponseChunk>;
let askModel: AskModel | null = null;
export function setFormulaModel(ask: AskModel | null): void { askModel = ask; }

/** What a formula's node view lets the editor do: draw what is being typed. */
export interface FormulaView {
  /** Draw this, with these values, instead of what is stored; null goes back to that. */
  preview(latex: string | null, values?: string): void;
}
const views = new WeakMap<Node, FormulaView>();
export function registerFormulaView(dom: HTMLElement, view: FormulaView): void { views.set(dom, view); }

const openIn = new WeakMap<Editor, FormulaEditor>();
const onOpen = new WeakMap<Editor, () => void>();

/** Hear when a formula opens in `editor` (the menus close then). */
export function onFormulaOpen(editor: Editor, listener: () => void): void { onOpen.set(editor, listener); }
export function openFormulaIn(editor: Editor | null): FormulaEditor | null { return (editor && openIn.get(editor)) ?? null; }

/** What the formula shows: the older "evaluate" setting had taken its last `=`. */
export function storedLatex(attrs: { latex?: unknown; evaluate?: unknown }): string {
  const latex = String(attrs.latex ?? '');
  return attrs.evaluate === 'yes' && latex ? `${latex}=` : latex;
}

/** Open the formula at `pos`. A new one left empty is taken out again. */
export function openFormula(editor: Editor, pos: number, options: { readonly isNew?: boolean } = {}): FormulaEditor | null {
  if (!editor.isEditable || editor.isDestroyed) return null;
  const already = openIn.get(editor);
  if (already?.pos === pos) { already.focus(); return already; }
  let at = pos;
  const follow = ({ transaction }: { transaction: Transaction }): void => { at = transaction.mapping.map(at); };
  editor.on('transaction', follow);
  already?.close('stay');
  editor.off('transaction', follow);
  if (!FORMULA_NODES.has(editor.state.doc.nodeAt(at)?.type.name ?? '')) return null;
  const formula = new FormulaEditor(editor, at, options.isNew === true);
  openIn.set(editor, formula);
  onOpen.get(editor)?.();
  formula.focus();
  return formula;
}

/** How the field is left: with the caret after or before the formula, back to what it was, or with the focus wherever he put it. */
type Leave = 'after' | 'before' | 'cancel' | 'stay';

const HINT_KEY = 'parallx-canvas-formula-hint';
const HINT = 'Enter to finish, Escape to go back';
const hintsSeen = (): number => { try { return Number(localStorage.getItem(HINT_KEY)) || 0; } catch { return 2; } };
const countHint = (): void => { try { localStorage.setItem(HINT_KEY, String(hintsSeen() + 1)); } catch { /* no storage: the hint stays */ } };

const PAIRS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}', '"': '"' };
const quoted = (words: readonly string[]): string => [...new Set(words)].slice(0, 3).map((w) => `“${w}”`).join(' and ');
let ids = 0;

export class FormulaEditor {
  private readonly _root: HTMLElement;
  private readonly _field: HTMLTextAreaElement;
  private readonly _list: HTMLElement;
  private readonly _note: HTMLElement;
  private readonly _mirror: HTMLElement;
  private readonly _page: HTMLElement;
  private readonly _declared: IDisposable[] = [];
  private readonly _symbols: ReturnType<typeof usedSymbols>;
  private readonly _was: string;
  private readonly _wasValues: string;
  /** Only a block takes values: a line of text has no room for an answer. */
  private readonly _takesValues: boolean;
  private readonly _openedWith: string;
  private readonly _sizes: ResizeObserver | null;
  private _offers: readonly MathOffer[] = [];
  private _active = -1;
  private _closed = false;
  /** The last formula that could be drawn. */
  private _drawn: string;
  /** Text he was told about: Enter once more keeps it as it is. */
  private _told: string | null = null;
  private _proposal: { readonly for: string; readonly latex: string } | null = null;
  private _asking: AbortController | null = null;

  constructor(private readonly _editor: Editor, private _pos: number, private readonly _isNew: boolean) {
    const node = _editor.state.doc.nodeAt(_pos)!;
    this._was = storedLatex(node.attrs);
    this._takesValues = node.type.name === 'mathBlock';
    this._wasValues = this._takesValues ? String(node.attrs.values ?? '') : '';
    this._drawn = this._was;
    const formulas: string[] = [];
    _editor.state.doc.descendants((n, at) => { if (FORMULA_NODES.has(n.type.name) && at !== _pos) formulas.push(String(n.attrs.latex ?? '')); });
    this._symbols = usedSymbols(formulas);

    // The outermost page: a synced block's own page is inside another one.
    let page = _editor.view.dom.parentElement ?? document.body;
    for (let up = page.parentElement?.closest<HTMLElement>('.canvas-editor-wrapper'); up; up = up.parentElement?.closest<HTMLElement>('.canvas-editor-wrapper')) page = up;
    this._page = page;

    const listId = `canvas-formula-list-${++ids}`; const noteId = `canvas-formula-note-${ids}`;
    this._root = createBlock(page, 'div', { className: 'canvas-formula' });
    this._field = createTextArea(this._root, { className: 'canvas-formula__text canvas-formula__field', label: 'Formula', placeholder: node.type.name === 'mathBlock' ? 'Write a formula, like a/n where a = 12, n = 5' : 'Write a formula, like sum C_ik / n' });
    this._mirror = createBlock(this._root, 'div', { className: 'canvas-formula__text canvas-formula__mirror', attrs: { 'aria-hidden': 'true' } });
    this._note = createBlock(this._root, 'div', { className: 'canvas-formula__note', attrs: { role: 'status', id: noteId } });
    this._list = createBlock(this._root, 'div', { className: 'canvas-formula__list', attrs: { id: listId } });
    for (const [k, v] of Object.entries({ 'aria-autocomplete': 'list', 'aria-controls': listId, 'aria-describedby': noteId })) this._field.setAttribute(k, v);
    this._declared.push(
      declareControl(this._field, { id: 'canvas.formula.text', label: 'Formula', kind: 'input' }),
      createList(this._list, { id: 'canvas.formula.symbols', label: 'Symbols', rows: () => [...this._list.children] as HTMLElement[], selected: () => (this._active < 0 ? [] : [String(this._active)]) }),
    );

    this._openedWith = joinWhere(latexToWords(this._was) ?? this._was, this._wasValues);
    this._field.value = this._openedWith;
    this._field.addEventListener('input', this._onInput);
    this._field.addEventListener('keydown', this._onKey);
    this._field.addEventListener('beforeinput', this._onBeforeInput);
    this._root.addEventListener('focusout', this._onFocusOut);
    this._list.addEventListener('pointerdown', this._onPick);
    for (const type of ['copy', 'cut', 'paste', 'input', 'keyup'] as const) this._root.addEventListener(type, stop);
    _editor.on('transaction', this._onTransaction);
    _editor.on('destroy', this._drop);
    _editor.view.dom.addEventListener(COMMIT_OPEN_EDITORS, this._onPageLeaves);
    this._sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this._place());
    this._sizes?.observe(page);
    this._mark(true);
    this._setLook();
    this._say(hintsSeen() < 2 ? HINT : '');
    this._draw(this._was);
  }

  get pos(): number { return this._pos; }
  get root(): HTMLElement { return this._root; }
  /** The formula's own element on the page. */
  get anchor(): HTMLElement | null {
    const dom = this._editor.isDestroyed ? null : this._editor.view.nodeDOM(this._pos);
    return dom instanceof HTMLElement ? dom : null;
  }

  focus(): void {
    this._field.focus({ preventScroll: true });
    this._field.select();
    this._root.scrollIntoView?.({ block: 'nearest' });
  }

  // ── Drawing and place ──────────────────────────────────────────────────

  private _mark(on: boolean): void { this.anchor?.classList.toggle('canvas-formula-open', on); }

  private _draw(latex: string): void {
    this._drawn = latex;
    const dom = this.anchor;
    if (dom) views.get(dom)?.preview(latex, this._parts().values);
    this._place();
  }

  /** The field's text as the formula and its values. */
  private _parts(text = this._field.value): WhereParts {
    return this._takesValues ? splitWhere(text) : { formula: text, values: '', half: false };
  }

  /** The formula's words that are no math and are given no value either. */
  private _unread(parts: WhereParts): readonly string[] {
    const named = new Set(readValues(parts.values).map((v) => v.name));
    return readMath(parts.formula).unread.filter((w) => !named.has(w));
  }

  /** LaTeX is source and is set as source; plain math is text. */
  private _setLook(): void { this._root.classList.toggle('canvas-formula--latex', this._field.value.includes('\\')); }

  /** Under the formula, in the middle of it, never past the page's own column. */
  private _place(): void {
    const dom = this.anchor;
    if (!dom || this._closed) return;
    const text = this._editor.view.dom.closest('.canvas-synced') ? this._page.querySelector<HTMLElement>(':scope > .ProseMirror') ?? this._editor.view.dom : this._editor.view.dom;
    const css = getComputedStyle(text);
    const column = text.getBoundingClientRect(); const page = this._page.getBoundingClientRect(); const at = dom.getBoundingClientRect();
    const left = column.left + (parseFloat(css.paddingLeft) || 0); const right = column.right - (parseFloat(css.paddingRight) || 0);
    this._root.style.maxWidth = `${Math.max(0, right - left)}px`;
    const width = this._root.offsetWidth;
    const x = Math.max(left, Math.min(at.left + at.width / 2 - width / 2, right - width));
    this._root.style.left = `${x - page.left - this._page.clientLeft + this._page.scrollLeft}px`;
    this._root.style.top = `${at.bottom - page.top - this._page.clientTop + this._page.scrollTop}px`;
  }

  private _say(text: string, problem = false): void {
    this._note.textContent = text;
    this._note.classList.toggle('canvas-formula__note--problem', problem);
  }

  // ── Typing ─────────────────────────────────────────────────────────────

  private readonly _onInput = (): void => {
    this._setLook();
    this._told = null;
    this._stopAsking();
    if (this._proposal) this._proposal = null;
    this._say(hintsSeen() < 2 ? HINT : '');
    this._offer();
    this._drawTyped();
  };

  /** Draw what is typed as soon as it is a formula; until then the last one stays. */
  private _drawTyped(): void {
    const parts = this._parts(); const text = parts.formula;
    if (!text.trim()) { this._draw(''); return; }
    const inValues = this._field.selectionStart > text.length;
    if (!inValues && halfTyped(text, this._field.selectionStart)) return;
    if (text === this._parts(this._openedWith).formula) { this._draw(this._was); return; }
    if (this._unread(parts).length) return;
    const latex = readMath(text).preview;
    if (mathProblem(latex) === null) this._draw(latex);
  }

  /** Type into the field so that the field's own undo knows it. */
  private _type(text: string, from: number, to: number, caret: number, caretEnd = caret): void {
    this._field.setSelectionRange(from, to);
    if (!document.execCommand?.('insertText', false, text)) {
      this._field.setRangeText(text, from, to, 'end');
      this._field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    this._field.setSelectionRange(caret, caretEnd);
    this._drawTyped();
  }

  /** Brackets and quotes come in pairs; typing the second one steps over it. */
  private readonly _onBeforeInput = (e: InputEvent): void => {
    const { selectionStart: from, selectionEnd: to, value } = this._field;
    if (e.isComposing) return;
    if (e.inputType === 'deleteContentBackward' && from === to && from > 0 && PAIRS[value[from - 1]] === value[from] && value[from]) {
      e.preventDefault();
      this._field.setSelectionRange(from - 1, from + 1);
      if (!document.execCommand?.('delete')) this._type('', from - 1, from + 1, from - 1);
      return;
    }
    if (e.inputType !== 'insertText' || !e.data || e.data.length !== 1) return;
    if (from === to && value[from] === e.data && Object.values(PAIRS).includes(e.data)) {
      e.preventDefault();
      this._field.setSelectionRange(from + 1, from + 1);
      this._offer();
      return;
    }
    const close = PAIRS[e.data];
    if (!close || value[from - 1] === '\\' || (from === to && /[^\s)\]},;]/.test(value[to] ?? ''))) return;
    e.preventDefault();
    this._type(e.data + value.slice(from, to) + close, from, to, from + 1, to + 1);
  };

  // ── What it offers ─────────────────────────────────────────────────────

  private _offer(): void {
    // After "where" come names and numbers of his own.
    const inValues = this._takesValues && /\bwhere\s/i.test(this._field.value.slice(0, this._field.selectionStart));
    const { offers, complete } = inValues ? { offers: [], complete: true } : offersAt(this._field.value, this._field.selectionStart, this._symbols);
    this._offers = offers;
    this._active = offers.length && !complete ? 0 : -1;
    this._list.replaceChildren();
    offers.forEach((o, i) => {
      const row = createBlock(this._list, 'div', { className: 'canvas-formula__offer', attrs: { role: 'option', id: `${this._list.id}-${i}`, 'data-offer': String(i) } });
      drawMath(createBlock(row, 'span', { className: 'canvas-formula__symbol', attrs: { 'aria-hidden': 'true' } }), o.latex, false);
      createBlock(row, 'span', { text: o.label });
    });
    this._root.classList.toggle('canvas-formula--offers', offers.length > 0);
    if (offers.length) {
      this._mirror.replaceChildren(this._field.value.slice(0, offers[0].from));
      const caret = createBlock(this._mirror, 'span', { text: '\u200b' });
      this._list.style.left = `${Math.max(0, Math.min(caret.offsetLeft, this._root.clientWidth - this._list.offsetWidth))}px`;
      this._list.style.top = `${caret.offsetTop + caret.offsetHeight}px`;
    }
    this._point();
  }

  private _point(): void {
    [...this._list.children].forEach((row, i) => row.setAttribute('aria-selected', String(i === this._active)));
    if (this._active < 0) this._field.removeAttribute('aria-activedescendant');
    else this._field.setAttribute('aria-activedescendant', `${this._list.id}-${this._active}`);
  }

  private _hideOffers(): void { this._offers = []; this._active = -1; this._list.replaceChildren(); this._root.classList.remove('canvas-formula--offers'); this._point(); }

  private _take(index: number): void {
    const o = this._offers[index];
    if (!o) return;
    this._hideOffers();
    const example = /^\[a/.test(o.place) ? 1 : -1;
    const place = o.place.indexOf('()');
    const caret = o.from + (example > 0 ? example : place >= 0 ? place + 1 : o.place.length);
    this._type(o.place, o.from, o.to, caret, example > 0 ? caret + 1 : caret);
    this._hideOffers();
  }

  private readonly _onPick = (e: PointerEvent): void => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-offer]');
    e.preventDefault();
    if (row) { this._take(Number(row.dataset.offer)); this._field.focus({ preventScroll: true }); }
  };

  // ── Keys ───────────────────────────────────────────────────────────────

  private readonly _onKey = (e: KeyboardEvent): void => {
    if (e.isComposing) return;
    // The app's own shortcuts (save, close the tab) still reach it.
    if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
    const { value, selectionStart: from, selectionEnd: to } = this._field;
    const still = from === to && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
    const listed = this._offers.length > 0;
    const done = (): void => { e.preventDefault(); };
    if (e.key === 'Escape') {
      done();
      if (listed) this._hideOffers();
      else if (this._proposal || this._asking) { this._stopAsking(); this._proposal = null; this._say(''); this._drawTyped(); }
      else this.close('cancel');
    } else if (e.key === 'Enter' && !e.shiftKey) {
      done();
      if (this._active >= 0) this._take(this._active);
      else this._finish();
    } else if (e.key === 'Tab') {
      done();
      if (listed && !e.shiftKey) { this._take(Math.max(0, this._active)); return; }
      this._step(e.shiftKey);
    } else if (listed && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      done();
      const n = this._offers.length;
      this._active = e.key === 'ArrowDown' ? (this._active + 1) % n : (this._active <= 0 ? n : this._active) - 1;
      this._point();
    } else if (still && ((e.key === 'ArrowRight' && to === value.length) || (e.key === 'ArrowDown' && this._onLine('last')))) { done(); this.close('after'); }
    else if (still && ((e.key === 'ArrowLeft' && from === 0) || (e.key === 'ArrowUp' && this._onLine('first')))) { done(); this.close('before'); }
    else if (/^(Arrow|Home|End)/.test(e.key)) this._hideOffers();
  };

  /** Is the caret on the field's first (last) line, counting lines that wrapped? */
  private _onLine(which: 'first' | 'last'): boolean {
    const { value, selectionStart: at } = this._field;
    this._mirror.replaceChildren(value.slice(0, at));
    const caret = createBlock(this._mirror, 'span', { text: '\u200b' });
    this._mirror.append(value.slice(at));
    const end = createBlock(this._mirror, 'span', { text: '\u200b' });
    const first = this._mirror.firstChild?.textContent ? createBlock(null, 'span', { text: '\u200b' }) : caret;
    if (first !== caret) this._mirror.prepend(first);
    return which === 'first' ? caret.offsetTop === first.offsetTop : caret.offsetTop === end.offsetTop;
  }

  /** Tab: the next empty place, then out of the brackets, then out of the formula. */
  private _step(back: boolean): void {
    this._hideOffers();
    const { value, selectionStart: at } = this._field;
    const place = emptyPlace(value, at, back);
    if (place >= 0 && place !== at) { this._field.setSelectionRange(place, place); return; }
    const close = back ? -1 : value.slice(at).search(/[)\]}]/);
    if (close >= 0) {
      const out = at + close + 1;
      const on = value[out] === ' ' ? out + 1 : out;
      this._field.setSelectionRange(on, on);
      return;
    }
    this.close(back ? 'before' : 'after');
  }

  private _finish(): void {
    const text = this._field.value;
    if (this._asking) return;
    if (!text.trim() || text === this._openedWith || text === this._told || this._proposal) { countHint(); this.close('after'); return; }
    const parts = this._parts();
    const read = readMath(parts.formula); const unread = this._unread(parts);
    const wrong = readValues(parts.values).find((v) => v.problem && v.kind !== 'table');
    if (wrong && !unread.length) { this._tell(`${wrong.problem}.`); return; }
    if (read.holes && !unread.length) {
      const place = emptyPlace(text, 0, false);
      if (place >= 0) this._field.setSelectionRange(place, place);
      this._tell('One place is still empty.');
      return;
    }
    const problem = unread.length ? '' : mathProblem(read.latex);
    if (problem === null) { countHint(); this.close('after'); return; }
    void this._ask(text, problem || `Could not read ${quoted(unread)}. Enter keeps ${unread.length > 1 ? 'them as words' : 'it as a word'}.`);
  }

  private _tell(sentence: string): void { this._told = this._field.value; this._say(sentence, true); }

  // ── A sentence the reader does not know ────────────────────────────────

  private async _ask(text: string, otherwise: string): Promise<void> {
    const tell = (): void => {
      // Drawn as Enter would keep it.
      const kept = readMath(this._parts().formula).latex;
      if (mathProblem(kept) === null) this._draw(kept);
      this._tell(otherwise);
    };
    if (!askModel) { tell(); return; }
    const asking = new AbortController();
    this._asking = asking;
    this._say('Reading…');
    let answer = '';
    try {
      for await (const chunk of askModel([
        { role: 'system', content: `Write the formula the person describes as LaTeX that KaTeX can draw. Answer with the LaTeX only: no dollar signs, no words around it.${this._symbols.length ? ` Symbols already on the page, to be written the same way: ${this._symbols.slice(0, 12).map((s) => s.latex).join(', ')}.` : ''}` },
        { role: 'user', content: this._parts().formula },
      ], {}, asking.signal)) {
        if (asking.signal.aborted) return;
        answer += chunk.content ?? '';
      }
    } catch { answer = ''; }
    if (asking.signal.aborted || this._closed) return;
    this._asking = null;
    const latex = modelLatex(answer);
    if (!latex || mathProblem(latex) !== null) { tell(); return; }
    this._proposal = { for: text, latex };
    this._draw(latex);
    this._say('Enter to keep it, Escape to change the words');
  }

  private _stopAsking(): void { this._asking?.abort(); this._asking = null; }

  // ── The page ───────────────────────────────────────────────────────────

  private readonly _onTransaction = ({ transaction }: { transaction: Transaction }): void => {
    if (this._closed || !transaction.docChanged) return;
    const moved = transaction.mapping.mapResult(this._pos);
    this._pos = moved.pos;
    // Taken out by someone else: gone, unless what stands there is this formula written again.
    const now = moved.deletedAfter ? transaction.doc.nodeAt(moved.pos) : null;
    if (moved.deletedAfter && !(now && FORMULA_NODES.has(now.type.name) && storedLatex(now.attrs) === this._was)) { this._drop(); return; }
    // The page may have drawn the formula anew.
    queueMicrotask(() => { if (!this._closed && !this._editor.isDestroyed) { this._mark(true); this._draw(this._drawn); } });
  };

  private readonly _onFocusOut = (): void => {
    // Another window in front is not leaving the formula.
    setTimeout(() => { if (!this._closed && document.hasFocus() && !this._root.contains(document.activeElement)) this.close('stay'); }, 0);
  };

  private readonly _onPageLeaves = (): void => { this.close('stay'); };

  /** The formula to keep for what is in the field now. */
  private _result(leave: Leave): { readonly latex: string; readonly values: string } {
    const text = this._field.value; const parts = this._parts();
    if (leave === 'cancel' || text === this._openedWith) return { latex: this._was, values: this._wasValues };
    // A model's reading is kept only when he says so with Enter.
    if (leave === 'after' && this._proposal?.for === text) return { latex: this._proposal.latex, values: parts.values };
    // Words after "where" that give no value yet stay as words; a bare "where" is nothing.
    const formula = parts.half && !/where\s*$/i.test(text) ? text : parts.formula;
    if (!formula.trim()) return { latex: '', values: '' };
    return { latex: formula === this._parts(this._openedWith).formula ? this._was : readMath(formula).latex, values: parts.values };
  }

  close(leave: Leave): void {
    if (this._closed) return;
    const { latex, values } = this._result(leave);
    const { _editor: editor, _pos: pos } = this;
    this._drop();
    if (editor.isDestroyed) return;
    const node = editor.state.doc.nodeAt(pos);
    if (!node || !FORMULA_NODES.has(node.type.name)) return;
    const tr = editor.state.tr;
    const remove = !latex && (this._isNew || this._was !== '');
    let end = pos + node.nodeSize;
    if (remove && node.isInline) { tr.delete(pos, end); end = pos; }
    else if (remove) {
      const line = editor.schema.nodes.paragraph.create();
      tr.replaceWith(pos, end, line); end = pos + 1;
      if (leave !== 'stay') tr.setSelection(TextSelection.create(tr.doc, end));
    } else if (latex !== this._was || values !== this._wasValues) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, latex, ...(this._takesValues ? { values: values || null } : {}), ...('evaluate' in node.attrs ? { evaluate: 'no' } : {}) });
    }
    if (leave !== 'stay' && !(remove && node.isBlock)) this._caret(tr, node.isInline, pos, end, leave);
    if (tr.docChanged) {
      // A new formula and its first writing are one thing to undo; a change to an older one is a step of its own.
      if (this._isNew) tr.setMeta('appendedTransaction', editor.state.tr); else closeHistory(tr);
    }
    if (tr.docChanged || tr.selectionSet) editor.view.dispatch(leave === 'stay' ? tr : tr.scrollIntoView());
    if (tr.docChanged) editor.view.dispatch(closeHistory(editor.state.tr));
    if (leave !== 'stay') editor.view.focus();
  }

  /** The caret goes into the text beside the formula; after a last one, a line is made for it. */
  private _caret(tr: Transaction, inline: boolean, pos: number, end: number, leave: Leave): void {
    if (inline) { tr.setSelection(TextSelection.create(tr.doc, leave === 'before' ? pos : end)); return; }
    const $end = tr.doc.resolve(end); const $start = tr.doc.resolve(pos);
    const line = this._editor.schema.nodes.paragraph;
    if (leave !== 'before' && !$end.nodeAfter && leave !== 'cancel' && $end.parent.canReplaceWith($end.index(), $end.index(), line)) {
      tr.insert(end, line.create());
      tr.setSelection(TextSelection.create(tr.doc, end + 1));
      return;
    }
    const to = leave === 'before' ? Selection.findFrom($start, -1, true) ?? Selection.findFrom($end, 1, true) : Selection.findFrom($end, 1, true) ?? Selection.findFrom($start, -1, true);
    tr.setSelection(to ?? NodeSelection.create(tr.doc, pos));
  }

  /** Take the field away and let go of everything; the page is not touched. */
  private readonly _drop = (): void => {
    if (this._closed) return;
    this._closed = true;
    this._stopAsking();
    if (openIn.get(this._editor) === this) openIn.delete(this._editor);
    this._editor.off('transaction', this._onTransaction);
    this._editor.off('destroy', this._drop);
    this._sizes?.disconnect();
    if (!this._editor.isDestroyed) {
      this._editor.view.dom.removeEventListener(COMMIT_OPEN_EDITORS, this._onPageLeaves);
      const dom = this.anchor;
      this._mark(false);
      if (dom) views.get(dom)?.preview(null);
    }
    this._declared.forEach((d) => d.dispose());
    this._root.remove();
  };
}

const stop = (e: Event): void => e.stopPropagation();

/** The LaTeX in a model's answer, without the fences and dollar signs some add. */
export function modelLatex(answer: string): string {
  const inFence = /```(?:latex|tex|math)?\s*([\s\S]*?)```/.exec(answer)?.[1] ?? answer;
  const t = inFence.trim();
  const m = /^(?:\$\$([\s\S]+)\$\$|\$([^$]+)\$|\\\[([\s\S]+)\\\]|\\\(([\s\S]+)\\\))$/.exec(t);
  return (m ? m[1] ?? m[2] ?? m[3] ?? m[4] : t).trim();
}
