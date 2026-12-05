// figureButton.ts — the kit's button with a figure after its words
// (api.ui.createFigureButton; its own file because kit.ts is at its size
// budget): a way in to something that
// also says how much of it there is ("Guide  p. 11 of 31", "Inbox  4"). The
// kit's button with the figure in a quieter tone at its trailing edge; a
// screen reader hears the words, then the figure.

import { createButton, type IKitButtonOptions } from './kit.js';
import { createBlock } from './block.js';
import './figureButton.css';

export interface IKitFigureButtonOptions extends IKitButtonOptions {
  /** Required: a way in leads with an icon. */
  readonly icon: string;
  /** The figure after the label; left out or empty, the button is the kit's own. */
  readonly figure?: string;
  /** The figure as it is spoken, when its short form is not enough ("page 11 of 31"). */
  readonly figureLabel?: string;
}

export interface IKitFigureButton {
  readonly element: HTMLButtonElement;
  /** Change the figure in place ('' takes it away). */
  setFigure(figure: string, figureLabel?: string): void;
}

export function createFigureButton(container: HTMLElement | null | undefined, options: IKitFigureButtonOptions): IKitFigureButton {
  const btn = createButton(container, { ...options, icon: options.icon });
  btn.classList.add('px-btn--figure');
  const fig = createBlock(btn, 'span', { className: 'px-btn__figure' });
  const setFigure = (figure: string, figureLabel?: string): void => {
    fig.textContent = figure;
    fig.hidden = !figure;
    if (figure) btn.setAttribute('aria-label', `${options.label}, ${figureLabel || figure}`);
    else btn.removeAttribute('aria-label');
  };
  setFigure(options.figure ?? '', options.figureLabel);
  return { element: btn, setFigure };
}
