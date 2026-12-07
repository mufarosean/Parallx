// editorBars.ts — bars that tools place over an open editor
//
// A tool that works alongside what is open (a session's timer over the
// paper being read) puts a bar over that editor: a line above the pane,
// under the tabs, shown while that editor is in front of its group and
// hidden while another tab is. The core names no tool: the registry holds
// elements by editor id, and each editor group shows the bars of the editor
// it has in front. A tool reaches it through `api.editors.createEditorBar`,
// which takes the bar away when the editor closes or the tool is turned off.

import { Emitter, type Event } from '../platform/events.js';
import { Disposable, type IDisposable } from '../platform/lifecycle.js';
import { createBlock } from '../ui/block.js';
import type { EditorGroupModel } from './editorGroupModel.js';
import { EditorGroupChangeKind } from './editorTypes.js';
import './editorBars.css';

interface IEditorBarEntry {
  readonly editorId: string;
  readonly element: HTMLElement;
}

const _bars: IEditorBarEntry[] = [];
const _onDidChange = new Emitter<void>();
/** Each group's line of bars → where the focus goes when a bar in it goes with the focus inside (the editor it sat over). */
const _focusBack = new WeakMap<HTMLElement, () => void>();

/** Fires when a bar is added or taken away. */
export const onDidChangeEditorBars: Event<void> = _onDidChange.event;

/**
 * Put `element` over the editor `editorId` wherever that editor is in front;
 * disposing takes it away. A bar that goes with the focus in it (Done pressed
 * by the keys) hands the focus to the editor it sat over, never to nothing.
 */
export function addEditorBar(editorId: string, element: HTMLElement): IDisposable {
  const entry: IEditorBarEntry = { editorId, element };
  _bars.push(entry);
  _onDidChange.fire();
  let done = false;
  return {
    dispose: () => {
      if (done) return;
      done = true;
      const host = element.parentElement;
      const hadFocus = typeof document !== 'undefined' && !!document.activeElement && element.contains(document.activeElement);
      const at = _bars.indexOf(entry);
      if (at >= 0) _bars.splice(at, 1);
      element.remove();
      _onDidChange.fire();
      const back = hadFocus && host ? _focusBack.get(host) : undefined;
      if (back) back();
    },
  };
}

/** The bars over an editor, in the order they were placed. */
export function editorBarsOf(editorId: string): HTMLElement[] {
  return _bars.filter((b) => b.editorId === editorId).map((b) => b.element);
}

/** Tests only: no bar left from another test. */
export function _clearEditorBarsForTest(): void {
  for (const b of _bars.splice(0)) b.element.remove();
  _onDidChange.fire();
}

// ─── A tool's bar ─────────────────────────────────────────────────────────────

/** A bar a tool placed over an open editor (`api.editors.createEditorBar`). */
export interface ToolEditorBar extends IDisposable {
  /** The bar: a named region the tool fills with kit controls. */
  readonly element: HTMLElement;
  /** Fires once, when the editor the bar is over closes everywhere; the bar is gone by then. */
  readonly onDidClose: Event<void>;
}

/** What a tool's bar watches: which editors are open. */
export interface IOpenEditorsSource {
  readonly onDidChangeOpenEditors: Event<void>;
  getOpenEditors(): readonly { readonly id: string }[];
}

/**
 * Place a named bar over the open editor `editorId`. It goes when the editor
 * closes everywhere (taken away first, then `onDidClose` fires) or when
 * disposed; `onGone` hears either, once. Undefined when no such editor is open.
 */
export function createToolEditorBar(editors: IOpenEditorsSource, editorId: string, label: string, onGone: () => void): ToolEditorBar | undefined {
  const isOpen = () => editors.getOpenEditors().some((d) => d.id === editorId);
  if (!isOpen()) return undefined;
  const element = createBlock(null, 'div', { className: 'px-editor-bar', attrs: { role: 'region', 'aria-label': String(label || 'Bar') } });
  const placed = addEditorBar(editorId, element);
  const closed = new Emitter<void>();
  let done = false;
  const end = (tell: boolean) => {
    if (done) return;
    done = true;
    watch.dispose();
    placed.dispose();
    try { if (tell) closed.fire(); } finally { closed.dispose(); onGone(); }
  };
  const watch = editors.onDidChangeOpenEditors(() => { if (!isOpen()) end(true); });
  return { element, onDidClose: closed.event, dispose: () => end(false) };
}

// ─── An editor group's bars ───────────────────────────────────────────────────

/**
 * The line of bars in one editor group, between its ribbon and its pane,
 * showing the bars of the editor in front and only those. On a tab switch it
 * follows once the new pane is in front (`onDidShowPane`): laid out again
 * while it was going, a pane hidden next (a PDF) re-fitted itself hidden and
 * lost its page. When its height changes (shown, hidden, wrapped at a new
 * width) `relayout` lays the group out again, with `height` taken off the pane.
 */
export class EditorBarsHost extends Disposable {
  readonly element: HTMLElement = createBlock(null, 'div', { className: 'editor-bars hidden' });
  private _height = 0;
  private _model: EditorGroupModel | undefined;

  /** `focusEditor` puts the focus on the editor in front (its pane, else its group): where it goes when a bar goes with the focus in it. */
  constructor(onDidShowPane: Event<unknown>, private readonly _relayout: () => void, focusEditor?: () => void) {
    super();
    if (focusEditor) _focusBack.set(this.element, focusEditor);
    this._register(onDidChangeEditorBars(() => this._render()));
    this._register(onDidShowPane(() => this._render()));
    if (typeof ResizeObserver !== 'undefined') {
      const watch = new ResizeObserver(() => this._measure());
      watch.observe(this.element);
      this._register({ dispose: () => watch.disconnect() });
    }
  }

  /** The bars' height, kept off the layout path like the ribbon's. */
  get height(): number { return this._height; }

  /** Follow the group's editors; returns the element to place before the pane. */
  attach(model: EditorGroupModel): HTMLElement {
    this._model = model;
    this._register(model.onDidChange((e) => { if (e.kind !== EditorGroupChangeKind.EditorActive) this._render(); }));
    return this.element;
  }

  private _render(): void {
    const active = this._model?.activeEditor;
    const want = active ? editorBarsOf(active.id) : [];
    for (const child of Array.from(this.element.children)) if (!want.includes(child as HTMLElement)) child.remove();
    // One already there is left in place: moving it would take the focus from it.
    for (const el of want) if (el.parentElement !== this.element) this.element.appendChild(el);
    this.element.classList.toggle('hidden', want.length === 0);
    this._measure();
  }

  private _measure(): void {
    const h = this.element.classList.contains('hidden') ? 0 : this.element.offsetHeight || 0;
    if (h === this._height) return;
    this._height = h;
    this._relayout();
  }
}
