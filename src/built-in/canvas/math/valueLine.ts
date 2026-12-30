// valueLine.ts — the line under a formula that has values: the values, and the answer
//
// Each number in it can be changed where it stands: dragged sideways, stepped
// with the arrow keys, or typed. The answer follows at once; the page keeps the
// change when the drag ends, on Enter, or when the number is left. A formula
// with no values has no line.

import { createBlock, declareControl } from '../../../ui/kit.js';
import { InputBox } from '../../../ui/inputBox.js';
import { onDragPress } from '../../../ui/touchDrag.js';
import type { IDisposable } from '../../../platform/lifecycle.js';
import { isRounded, showNumber } from './mathCompute.js';
import { answerFor, readNumber, readValues, stepNumber, type FindTable, type ValueEntry } from './mathValues.js';
import { drawMath } from './mathRender.js';

export interface ValueLineHost {
  readonly tables: () => FindTable;
  readonly editable: () => boolean;
  /** Keep these values on the page. */
  readonly write: (values: string) => void;
  /** Leave the line for the page. */
  readonly leave: () => void;
}

/** Sideways this far is one step. */
const PX_PER_STEP = 4;
/** A press that moves less than this is a click, to type in the number. */
const CLICK_PX = 3;
/** Arrow keys at rest this long: the page keeps the number. */
const SETTLE_MS = 600;
/** Every number on every page has its own name in the scene. */
let ids = 0;

export class ValueLine {
  readonly element: HTMLElement;
  private _latex = '';
  /** What the page holds, and what the line shows while a number is being changed. */
  private _kept = '';
  private _values = '';
  private _entries: ValueEntry[] = [];
  private _shape = '';
  private _seen = '';
  private _inputs: Array<{ readonly at: number; readonly box: InputBox }> = [];
  private _parts: IDisposable[] = [];
  private readonly _items: HTMLElement;
  private readonly _answer: HTMLElement;
  private _timer: ReturnType<typeof setTimeout> | undefined;
  private _dragged = false;

  constructor(container: HTMLElement, private readonly _host: ValueLineHost) {
    this.element = createBlock(container, 'div', { className: 'canvas-formula-values', attrs: { role: 'group', 'aria-label': 'Values' } });
    this.element.hidden = true;
    this._items = createBlock(this.element, 'span', { className: 'canvas-formula-values__items' });
    this._answer = createBlock(this.element, 'span', { className: 'canvas-formula-values__answer', attrs: { role: 'status' } });
  }

  /** The values name a table: they follow the page. */
  get readsPage(): boolean { return this._entries.some((e) => e.kind === 'table' && /table/i.test(e.text)); }
  /** A drag just ended: the click it leaves is not a click on the formula. */
  get justDragged(): boolean { return this._dragged; }

  show(latex: string, values: string): void {
    if (values !== this._kept) { clearTimeout(this._timer); this._kept = values; this._values = values; }
    this._latex = latex;
    this._draw();
  }

  /** The page changed: read the tables again. */
  refresh(): void { this._draw(); }

  /** Keep a number still being changed. */
  commit(): void {
    clearTimeout(this._timer);
    if (this._values === this._kept) return;
    this._kept = this._values;
    this._host.write(this._values);
  }

  focus(): boolean {
    const first = this._inputs[0]?.box.inputElement;
    if (!first || this.element.hidden) return false;
    first.focus(); first.select();
    return true;
  }

  dispose(): void { clearTimeout(this._timer); this._parts.forEach((p) => p.dispose()); this._parts = []; }

  // ── Drawing ────────────────────────────────────────────────────────────

  private _draw(problem?: string): void {
    this._entries = this._values ? readValues(this._values, this._host.tables()) : [];
    this.element.hidden = this._entries.length === 0;
    if (!this._entries.length) { this._shape = ''; this._seen = ''; this._items.replaceChildren(); this._answer.textContent = ''; return; }
    // The same names and kinds: only the numbers change, and the one he is on stays his.
    const shape = JSON.stringify([this._host.editable(), this._entries.map((e) => [e.latex, e.kind])]);
    if (shape !== this._shape) { this._shape = shape; this._build(); }
    this._entries.forEach((e, i) => {
      const input = this._inputs.find((x) => x.at === i)?.box.inputElement;
      if (input) {
        if (document.activeElement !== input && input.value !== e.text) { input.value = e.text; }
        input.setAttribute('value', e.text);
        const n = readNumber(e.text);
        if (n) input.setAttribute('aria-valuenow', String(n.value)); else input.removeAttribute('aria-valuenow');
        input.setAttribute('aria-valuetext', e.text);
      } else {
        const shown = this._items.children[i]?.lastElementChild;
        if (shown) shown.textContent = e.shown ?? e.text;
      }
    });
    const state = JSON.stringify([this._latex, this._entries.map((e) => e.value ?? e.problem), problem]);
    if (state === this._seen) return;
    this._seen = state;
    const answer = problem ? { problem } : answerFor(this._latex, this._entries);
    const good = 'value' in answer;
    this._answer.classList.toggle('canvas-formula-values__answer--problem', !good);
    this._answer.textContent = good ? `${isRounded(answer.value) ? '≈' : '='} ${showNumber(answer.value)}` : answer.problem;
    if (good && answer.note) createBlock(this._answer, 'span', { className: 'canvas-formula-values__note', text: answer.note });
  }

  private _build(): void {
    this._parts.forEach((p) => p.dispose()); this._parts = []; this._inputs = [];
    this._items.replaceChildren();
    this._entries.forEach((e, i) => {
      const item = createBlock(this._items, 'span', { className: 'canvas-formula-values__item' });
      const name = createBlock(item, 'span', { className: 'canvas-formula-values__name' });
      if (!drawMath(name, e.latex, false)) name.textContent = e.name;
      if (e.kind === 'number') this._number(item, i, e); else createBlock(item, 'span');
    });
  }

  private _number(item: HTMLElement, at: number, e: ValueEntry): void {
    const box = new InputBox(item, { value: e.text, ariaLabel: e.name });
    const input = box.inputElement;
    input.classList.add('px-input-bare');
    input.inputMode = 'decimal';
    input.readOnly = !this._host.editable();
    input.setAttribute('role', 'spinbutton');
    this._inputs.push({ at, box });
    this._parts.push(box, declareControl(input, { id: `canvas.formula.value.${++ids}`, label: e.name, kind: 'input' }));
    if (input.readOnly) return;
    input.addEventListener('input', () => this._typed(at, input.value));
    input.addEventListener('blur', () => { this._draw(); this.commit(); });
    input.addEventListener('keydown', (k) => this._key(k, at, input));
    this._parts.push(onDragPress(input, (press) => this._drag(press, at, input)));
  }

  // ── Changing a number ──────────────────────────────────────────────────

  /** Put `text` where entry `at` has its value; false when it is no number. */
  private _put(at: number, text: string): boolean {
    const e = this._entries[at];
    if (!e || !readNumber(text)) return false;
    this._values = this._values.slice(0, e.from) + text.trim() + this._values.slice(e.to);
    this._draw();
    return true;
  }

  private _typed(at: number, text: string): void {
    clearTimeout(this._timer);
    if (!this._put(at, text)) this._draw(text.trim() ? `“${text.trim()}” is not a number` : `${this._entries[at]?.name ?? 'It'} has no value`);
  }

  private _step(at: number, input: HTMLInputElement, from: string, steps: number, coarse: boolean): void {
    const next = stepNumber(from, steps, coarse);
    if (!this._put(at, next)) return;
    input.value = next;
    // What is typed next takes the number's place.
    if (document.activeElement === input) input.select();
  }

  private _key(k: KeyboardEvent, at: number, input: HTMLInputElement): void {
    if (k.isComposing) return;
    if (!k.ctrlKey && !k.metaKey) k.stopPropagation();
    if (k.key === 'ArrowUp' || k.key === 'ArrowDown') {
      k.preventDefault();
      this._step(at, input, readNumber(input.value) ? input.value : this._entries[at].text, (k.key === 'ArrowUp' ? 1 : -1) * (k.shiftKey ? 10 : 1), false);
      clearTimeout(this._timer);
      this._timer = setTimeout(() => this.commit(), SETTLE_MS);
    } else if (k.key === 'Enter') {
      k.preventDefault();
      if (readNumber(input.value)) { this.commit(); input.select(); }
    } else if (k.key === 'Escape') {
      k.preventDefault();
      clearTimeout(this._timer);
      this._values = this._kept;
      input.value = readValues(this._values)[at]?.text ?? input.value;
      this._draw();
      this._host.leave();
    }
  }

  private _drag(press: MouseEvent, at: number, input: HTMLInputElement): void {
    // The number he is typing in: the press places the caret.
    if (press.button !== 0 || document.activeElement === input) return;
    press.preventDefault();
    const x0 = press.clientX; const from = this._entries[at]?.text ?? '';
    let moved = false;
    const move = (e: MouseEvent): void => {
      const dx = e.clientX - x0;
      if (!moved && Math.abs(dx) < CLICK_PX) return;
      moved = true;
      this.element.classList.add('canvas-formula-values--dragging');
      this._step(at, input, from, Math.trunc(dx / PX_PER_STEP), true);
    };
    const up = (): void => {
      document.removeEventListener('mousemove', move, true);
      document.removeEventListener('mouseup', up, true);
      this.element.classList.remove('canvas-formula-values--dragging');
      if (!moved) { input.focus(); input.select(); return; }
      this._dragged = true;
      setTimeout(() => { this._dragged = false; }, 0);
      this.commit();
    };
    document.addEventListener('mousemove', move, true);
    document.addEventListener('mouseup', up, true);
  }
}
