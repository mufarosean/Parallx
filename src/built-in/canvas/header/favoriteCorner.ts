// favoriteCorner.ts — a page's favorite mark: its corner, folded when on.
//
// The button in the page's bar and the fold drawn over the page's own top
// corner are one thing here, so they never disagree.

import { createIconElement } from '../../../ui/iconRegistry.js';
import { createBlock, createIconButton, declareControl } from '../../../ui/kit.js';

export interface IFavoriteCorner {
  readonly button: HTMLElement;
  /** Draw it as the page is now. */
  update(): void;
  dispose(): void;
}

export function createFavoriteCorner(options: {
  /** The pane the page is in: the fold sits in its top right corner. */
  readonly pane: HTMLElement | null | undefined;
  readonly isFavorite: () => boolean;
  readonly pageId: string;
}): IFavoriteCorner {
  const button = createIconButton(null, { id: null, icon: 'px-corner', title: 'Favorite', command: 'canvas.toggleFavorite', args: [options.pageId] });
  button.classList.add('canvas-top-ribbon-favorite');
  declareControl(button, { id: 'canvas.page.favorite', label: 'Favorite', kind: 'iconButton', state: () => ({ kind: 'pressed', value: options.isFavorite() }) });
  const fold = createBlock(options.pane, 'div', { className: 'canvas-page-fold', attrs: { 'aria-hidden': 'true' } }); // the button says it

  const update = (): void => {
    const on = options.isFavorite();
    button.replaceChildren(createIconElement(on ? 'px-corner-folded' : 'px-corner', 16));
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'Remove from Favorites' : 'Add to Favorites';
    button.classList.toggle('canvas-top-ribbon-favorite--active', on);
    fold.classList.toggle('canvas-page-fold--on', on);
  };
  update();
  return { button, update, dispose: () => fold.remove() };
}
