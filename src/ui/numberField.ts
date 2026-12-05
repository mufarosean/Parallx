// numberField.ts — the kit's number field (api.ui.createNumberField; its own
// file because kit.ts is at its size budget): a short field for one number
// (minutes, hours, a count),
// with its unit after it when it has one. The `InputBox` component as a
// number input: the arrow keys step it, a screen reader hears its label and
// its bounds. The number is taken when the person presses Enter or leaves the
// field, never on each keystroke, so a half-typed number is never saved.

import { declareControl, type IKitControlDeclaration } from './kit.js';
import { createBlock } from './block.js';
import { InputBox } from './inputBox.js';
import './numberField.css';

export interface IKitNumberFieldOptions extends IKitControlDeclaration {
  readonly label: string;
  /** The number it opens with; null or left out: empty. */
  readonly value?: number | null;
  readonly min?: number;
  readonly max?: number;
  /** The arrow keys' step (default 1). A whole step keeps the number whole. */
  readonly step?: number;
  /** Drawn after the field ("min", "h"); the label says it to a screen reader. */
  readonly unit?: string;
  readonly placeholder?: string;
  /** Called with the number once it is taken (Enter, or leaving the field) and differs from the last one taken; null for an empty field. What is no number, or outside the bounds, is not taken: the field goes back to the last number. */
  readonly onChange?: (value: number | null) => void;
  /** Called on Enter, after onChange, with the number the field holds. */
  readonly onSubmit?: (value: number | null) => void;
}

export interface IKitNumberField {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  /** The last number taken (null: empty). Setting it changes the field without calling onChange. */
  value: number | null;
  focus(): void;
  dispose(): void;
}

const words = (n: number | null): string => (n === null ? '' : String(n));

export function createNumberField(container: HTMLElement | null | undefined, options: IKitNumberFieldOptions): IKitNumberField {
  const root = createBlock(null, 'span', { className: 'px-number-field' });
  const box = new InputBox(root, { value: words(options.value ?? null), ariaLabel: options.label, placeholder: options.placeholder });
  const input = box.inputElement;
  input.type = 'number';
  input.inputMode = Number.isInteger(options.step ?? 1) && (options.min ?? 0) >= 0 ? 'numeric' : 'decimal';
  if (options.min !== undefined) input.min = String(options.min);
  if (options.max !== undefined) input.max = String(options.max);
  input.step = String(options.step ?? 1);
  if (options.unit) createBlock(root, 'span', { className: 'px-number-field__unit', text: options.unit, attrs: { 'aria-hidden': 'true' } });
  let taken: number | null = options.value ?? null;

  /** The number typed, null for an empty field, undefined for what cannot be taken. */
  const read = (): number | null | undefined => {
    const text = input.value.trim();
    if (!text) return input.validity.badInput ? undefined : null;
    const n = Number(text);
    if (!Number.isFinite(n)) return undefined;
    if (options.min !== undefined && n < options.min) return undefined;
    if (options.max !== undefined && n > options.max) return undefined;
    return n;
  };
  const take = (): void => {
    const n = read();
    if (n === undefined) { input.value = words(taken); return; }
    if (n === taken) return;
    taken = n;
    options.onChange?.(n);
  };
  input.addEventListener('change', take);
  const submit = box.onDidSubmit(() => { take(); options.onSubmit?.(taken); });

  if (container) container.appendChild(root);
  const reg = options.id ? declareControl(input, {
    id: options.id, label: options.label, hint: options.hint, when: options.when, kind: 'input',
    state: () => (taken === null ? { kind: 'value', value: '' } : { kind: 'number', value: taken }),
  }) : null;

  return {
    element: root,
    input,
    get value() { return taken; },
    set value(v: number | null) { taken = v; input.value = words(v); },
    focus() { input.focus(); input.select(); },
    dispose() { reg?.dispose(); submit.dispose(); input.removeEventListener('change', take); box.dispose(); root.remove(); },
  };
}
