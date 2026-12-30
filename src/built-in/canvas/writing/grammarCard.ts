// grammarCard.ts — the card at a marked mistake: the change, why, and what
// to do about it.
//
// Text first. One filled button; Ignore is a word beside it; turning the
// rule off is behind the three dots, which show when the card is pointed at
// or holds the keyboard. Opened by a press, the caret stays in the page:
// Enter makes the change and typing goes on. Opened by keys, the focus is in
// the card, so a screen reader reads it and Tab reaches each part.

import { createBlock, createButton, createIconButton, createMenu, createSurface, declareControl } from '../../../ui/kit.js';
import { addDisposableListener, attachPopupDismiss, keepTabInside, layoutPopup } from '../../../ui/dom.js';
import { DisposableStore } from '../../../platform/lifecycle.js';
import type { GrammarMark } from './grammarPlugin.js';

export interface GrammarCardHost {
  change(mark: GrammarMark, to: string): void;
  ignore(mark: GrammarMark): void;
  turnOff(mark: GrammarMark): void;
  /** `refocus`: the focus was in the card and goes back to the page. */
  close(refocus: boolean): void;
}

export class GrammarCard {
  private _card: HTMLElement | null = null;
  private _store = new DisposableStore();

  constructor(private readonly _host: GrammarCardHost) {}

  show(mark: GrammarMark, at: { left: number; top: number; bottom: number }, page: HTMLElement, byKeys: boolean): void {
    this.hide();
    const store = this._store = new DisposableStore();
    const { issue } = mark;
    const [first, ...others] = issue.changes;
    const spoken = first ? `Change “${issue.text}” to “${first}”` : `Take out “${issue.text}”`;

    const card = this._card = createBlock(document.body, 'div', { className: 'canvas-grammar-card', attrs: { role: 'dialog', 'aria-label': `${spoken}?`, 'aria-describedby': 'canvas-grammar-why' } });
    store.add(createSurface(card, { id: 'canvas.grammar', owner: 'canvas', label: 'Grammar' }));

    const line = createBlock(card, 'div', { className: 'canvas-grammar-card__change' });
    createBlock(line, 'span', { className: 'canvas-grammar-card__old', text: issue.text });
    if (first) { createBlock(line, 'span', { className: 'canvas-grammar-card__to', text: '→', attrs: { 'aria-hidden': 'true' } }); createBlock(line, 'span', { className: 'canvas-grammar-card__new', text: first }); }
    // Another way to put it is a word to press, not another button.
    for (const [i, other] of others.filter(Boolean).entries()) {
      createBlock(line, 'span', { className: 'canvas-grammar-card__or', text: 'or' });
      this._word(line, `canvas.grammar.other${i + 1}`, other, `Change “${issue.text}” to “${other}”`, () => this._host.change(mark, other));
    }
    createBlock(card, 'div', { className: 'canvas-grammar-card__why', text: issue.why, attrs: { id: 'canvas-grammar-why' } });

    const foot = createBlock(card, 'div', { className: 'canvas-grammar-card__foot' });
    const answers = createBlock(foot, 'div', { className: 'px-btn-row' });
    const change = createButton(answers, { id: 'canvas.grammar.change', label: first ? 'Change' : 'Take Out', icon: 'corner-down-left', kind: 'primary', size: 'sm', title: 'Enter' });
    store.add(addDisposableListener(change, 'click', () => this._host.change(mark, first)));
    this._word(answers, 'canvas.grammar.ignore', 'Ignore', `Ignore “${issue.text}”`, () => this._host.ignore(mark));
    const more = createIconButton(foot, { id: 'canvas.grammar.more', icon: 'ellipsis', title: 'More', size: 'sm' });
    more.classList.add('canvas-grammar-card__more');
    store.add(addDisposableListener(more, 'click', () => {
      createMenu(more, { id: 'canvas.grammar.menu', label: 'More', items: [{ label: 'Turn Off This Rule', onSelect: () => this._host.turnOff(mark) }] });
    }));

    layoutPopup(card, new DOMRect(at.left, at.top, 0, at.bottom - at.top), { position: 'below', gap: 6 });

    // A press on the card's words leaves the caret where it is.
    store.add(addDisposableListener(card, 'pointerdown', (e) => { if (!byKeys) e.preventDefault(); }));
    store.add(keepTabInside(card));
    const close = (): void => this._host.close(card.contains(document.activeElement));
    const detach = attachPopupDismiss(card, close, { isDismissable: (e) => !(e.target as Element | null)?.closest?.('.context-menu') });
    store.add({ dispose: detach });
    // The line it points at moved away.
    store.add(addDisposableListener(window, 'scroll', (e) => { if (e.target instanceof Node && e.target.contains(page)) close(); }, true));
    if (byKeys) change.focus();
  }

  hide(): void {
    this._store.dispose();
    this._card?.remove();
    this._card = null;
  }

  private _word(host: HTMLElement, id: string, text: string, label: string, run: () => void): void {
    const el = createBlock(host, 'span', { className: 'canvas-grammar-card__word', text, attrs: { 'aria-label': label } });
    this._store.add(declareControl(el, { id, label }));
    this._store.add(addDisposableListener(el, 'click', run));
  }
}
