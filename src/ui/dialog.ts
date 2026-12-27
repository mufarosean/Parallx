// dialog.ts — the kit's dialog: a question or a short form over the window,
// answered before anything else.
//
// A tool shows one when an action needs a look first (a preview of what will
// change) or a few fields (a name and two dates). It is the app's Overlay: a
// modal to a screen reader (role="dialog", aria-modal), Tab stays inside it,
// Escape and a press outside close it without doing anything, and the focus
// goes back to what opened it. A form (`form: true`) is not lost to a stray
// press outside it: only Cancel and Escape close it. Its buttons are kit buttons that run commands:
// Cancel (Close Dialog), and one that runs the tool's own command, which
// closes the dialog when it has done the thing. One at a time: a new dialog closes the one before.
// Styling is `.px-dialog` in dialog.css. Extensions get it as
// `api.ui.showDialog`.

import './dialog.css';
import { Overlay } from './overlay.js';
import { createBlock } from './block.js';
import { createButton, type ButtonKind } from './kit.js';

export interface IKitDialogAction {
  /** What it does, Title Case: "Replan", "Add Break". */
  readonly label: string;
  /** Registry icon id: the button leads with it. */
  readonly icon: string;
  /** Default 'primary'. */
  readonly kind?: ButtonKind;
  /** The command the button runs. The command closes the dialog (`close()`) when it has done the thing, and leaves it open when the form is not yet right. */
  readonly command: string;
  readonly args?: readonly unknown[];
}

/** The command the dialog's other button runs: it closes the dialog in front. */
export const CLOSE_DIALOG_COMMAND = 'workbench.action.closeDialog';

export interface IKitDialogOptions {
  /** Stable id of the dialog: its buttons are '<id>.confirm' and '<id>.cancel'. */
  readonly id: string;
  /** Its heading, and its name for a screen reader. */
  readonly title: string;
  /** One or two sentences under the heading. */
  readonly description?: string;
  /** The button that does the thing. Left out: the dialog only says something, and its one button closes it. */
  readonly primary?: IKitDialogAction;
  /** The other button's words. Default 'Cancel' ('Close' with no primary). */
  readonly cancelLabel?: string;
  /** Told once, however it closed. */
  readonly onClose?: () => void;
  /** Fields he fills in: a press outside does not close it (Cancel and Escape still do). */
  readonly form?: boolean;
  /** Room for more than a few fields (a form with a preview under it). */
  readonly wide?: boolean;
}

export interface IKitDialog {
  readonly element: HTMLElement;
  /** Where the tool puts what the dialog shows: a list, fields. */
  readonly body: HTMLElement;
  readonly open: boolean;
  /** Closes it without doing anything. Safe to call twice. */
  close(): void;
}

let current: IKitDialog | null = null;

/** Closes the dialog in front, doing nothing else; false when none is open. */
export function closeDialog(): boolean {
  if (!current) return false;
  current.close();
  return true;
}

/** Shows a dialog over the window, replacing any other. The focus goes to its first field, else to its main button. */
export function showDialog(options: IKitDialogOptions): IKitDialog {
  current?.close();
  const overlay = new Overlay(document.body, { centered: true, contentClass: 'px-dialog', label: options.title, closeOnClickOutside: !options.form });
  const box = overlay.contentElement;
  if (options.wide) box.classList.add('px-dialog--wide');
  createBlock(box, 'div', { className: 'px-dialog__title', text: options.title, attrs: { role: 'heading', 'aria-level': '2' } });
  if (options.description) createBlock(box, 'p', { className: 'px-dialog__words', text: options.description });
  const body = createBlock(box, 'div', { className: 'px-dialog__body' });
  const foot = createBlock(box, 'div', { className: 'px-dialog__foot px-btn-row px-btn-row--end' });
  let open = true;
  const close = (): void => {
    if (!open) return;
    open = false;
    if (current === dialog) current = null;
    overlay.hide();
    overlay.dispose();
  };
  overlay.onDidClose(() => {
    const was = open;
    open = false;
    if (current === dialog) current = null;
    if (was) queueMicrotask(() => overlay.dispose());
    options.onClose?.();
  });
  const cancel = createButton(foot, { id: `${options.id}.cancel`, label: options.cancelLabel ?? (options.primary ? 'Cancel' : 'Close'), icon: 'x', kind: options.primary ? 'ghost' : 'secondary', command: CLOSE_DIALOG_COMMAND });
  const action = options.primary;
  const confirm = action ? createButton(foot, { id: `${options.id}.confirm`, label: action.label, icon: action.icon, kind: action.kind ?? 'primary', command: action.command, args: action.args }) : null;
  const dialog: IKitDialog = { element: box, body, get open() { return open; }, close };
  current = dialog;
  overlay.show();
  // After the tool has filled the body: the first field, else the button that does the thing.
  queueMicrotask(() => {
    if (!open || (box.contains(document.activeElement) && document.activeElement !== overlay.element)) return;
    const first = body.querySelector<HTMLElement>('input:not(:disabled), textarea:not(:disabled), select:not(:disabled), .ui-select button:not(:disabled)');
    (first ?? confirm ?? cancel).focus();
  });
  return dialog;
}
