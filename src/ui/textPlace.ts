// textPlace.ts — the place where the person is writing, for a tool that writes for them
//
// A tool that turns something into words (speech) writes where the cursor is:
// a page, a field, a box. It asks here and gets the place, whatever it is. A
// surface with an editor of its own offers itself with `offerTextPlace`; plain
// fields need nothing.

import type { IDisposable } from '../platform/lifecycle.js';

export interface ITextPlace {
  /** What the tool has written here so far, as it stands now. A tool that finds something else there stops: the person took over. */
  getText(): string;
  /** Replace what the tool has written here; what was there before is never touched. */
  setText(text: string): void;
  /** What stands right before the place needs a space first. */
  readonly spaceFirst: boolean;
  /** Show that the place is being listened to: how loud, 0 to 1. */
  level?(level: number): void;
  /** The tool is done; the words stay. */
  end(): void;
}

const offered = new Map<HTMLElement, () => ITextPlace | null>();

/** An editor's element, and how to write at its cursor. */
export function offerTextPlace(element: HTMLElement, open: () => ITextPlace | null): IDisposable {
  offered.set(element, open);
  return { dispose: () => { offered.delete(element); } };
}

export const wantsSpace = (before: string): boolean => /[^\s([{"'“‘/-]$/.test(before);

const FIELDS = new Set(['text', 'search', '']);

/** The place with the keyboard now; null when nobody is writing, or when the field looks after itself (data-px-writes-itself). */
export function currentTextPlace(active: Element | null = document.activeElement): ITextPlace | null {
  if (!(active instanceof HTMLElement) || active.closest('[data-px-writes-itself]')) return null;
  for (const [element, open] of offered) if (element === active || element.contains(active) && active.isContentEditable) return open();
  const field = active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && FIELDS.has(active.getAttribute('type') ?? '')) ? active : null;
  return field && !field.readOnly && !field.disabled ? fieldPlace(field) : null;
}

function fieldPlace(field: HTMLTextAreaElement | HTMLInputElement): ITextPlace {
  const from = field.selectionEnd ?? field.value.length;
  let written = '';
  return {
    spaceFirst: wantsSpace(field.value.slice(0, from)),
    getText: () => field.value.slice(from, from + written.length),
    setText(text) {
      field.setRangeText(text, from, from + written.length, 'end');
      written = text;
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    },
    end() { /* nothing is shown on a plain field */ },
  };
}
