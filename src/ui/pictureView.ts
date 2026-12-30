// pictureView.ts — a picture shown whole, over the app
//
// Only the picture and its caption. Escape, Enter or a press anywhere closes
// it; the arrow keys (or a swipe) go to the next and the one before.

import type { IDisposable } from '../platform/lifecycle.js';
import { createBlock } from './block.js';
import { createSurface } from './kit.js';
import './pictureView.css';

export interface IPicture { readonly src: string; readonly caption?: string }

export function showPictures(pictures: readonly IPicture[], first = 0): IDisposable {
  if (!pictures.length) return { dispose() { /* nothing shown */ } };
  let at = Math.min(Math.max(0, first), pictures.length - 1);
  const back = document.activeElement as HTMLElement | null;
  const view = createBlock(document.body, 'div', { className: 'px-picture-view', attrs: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' } });
  const img = createBlock(view, 'img', { className: 'px-picture-view__image' }) as HTMLImageElement;
  const line = createBlock(view, 'div', { className: 'px-picture-view__caption', attrs: { 'aria-live': 'polite' } });
  const surface = createSurface(view, { id: 'picture.view', label: 'Picture', owner: 'core' });

  const show = (): void => {
    const p = pictures[at]!;
    img.src = p.src;
    img.alt = p.caption ?? '';
    line.textContent = p.caption ?? '';
    view.setAttribute('aria-label', `${p.caption || 'Picture'}${pictures.length > 1 ? `, ${at + 1} of ${pictures.length}` : ''}`);
  };
  const go = (by: number): void => { const next = at + by; if (next >= 0 && next < pictures.length) { at = next; show(); } };
  const close = (): void => {
    if (!view.isConnected) return;
    document.removeEventListener('keydown', onKey, true);
    surface.dispose();
    view.remove();
    back?.focus?.({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation(); // nothing behind the picture hears a key while it is shown
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') close();
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go(-1);
  };
  let from: number | null = null;
  view.addEventListener('pointerdown', (e) => { from = e.clientX; });
  view.addEventListener('pointerup', (e) => {
    if (from === null) return; // the press that opened it ends here too
    const moved = e.clientX - from;
    from = null;
    if (e.pointerType !== 'mouse' && Math.abs(moved) > 40) go(moved < 0 ? 1 : -1); else close();
  });
  document.addEventListener('keydown', onKey, true);
  show();
  view.focus({ preventScroll: true });
  return { dispose: close };
}
