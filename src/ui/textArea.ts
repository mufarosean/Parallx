// textArea.ts — a field for more than one line, declared like the kit's
// others: it grows with what is written, and its typed words are its value.

import { declareControl, type IKitControlDeclaration } from './kit.js';
import './textArea.css';

export interface IKitTextAreaOptions extends IKitControlDeclaration {
  readonly label: string;
  readonly value?: string;
  readonly placeholder?: string;
  /** Lines it has when empty. Default 1. */
  readonly rows?: number;
  readonly disabled?: boolean;
  readonly onInput?: (value: string) => void;
}

export interface IKitTextArea {
  readonly element: HTMLTextAreaElement;
  value: string;
  dispose(): void;
}

export function createTextArea(container: HTMLElement | null | undefined, options: IKitTextAreaOptions): IKitTextArea {
  const el = document.createElement('textarea');
  el.className = 'px-textarea';
  el.rows = options.rows ?? 1;
  el.value = options.value ?? '';
  el.disabled = options.disabled === true;
  if (options.placeholder) el.placeholder = options.placeholder;
  el.setAttribute('aria-label', options.label);
  const onInput = (): void => options.onInput?.(el.value);
  el.addEventListener('input', onInput);
  container?.appendChild(el);
  const reg = declareControl(el, { id: options.id ?? '', label: options.label, kind: 'input', state: () => ({ kind: 'value', value: el.value }) });
  return {
    element: el,
    get value() { return el.value; },
    set value(v: string) { el.value = v; },
    dispose() { reg.dispose(); el.removeEventListener('input', onInput); el.remove(); },
  };
}
