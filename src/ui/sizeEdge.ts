// sizeEdge.ts — the kit's size edge (api.ui.createSizeEdge; its own file
// because kit.ts is at its size budget): the bottom edge of something whose
// height the person sets. It is a separator (role, orientation, a name, its
// value with the least and the most) in the Tab order. Dragging it with a
// mouse, a finger or a pen (onDragPress) shows each height as it goes
// (`onPreview`) and keeps the last one on release (`onChange`); ArrowDown and
// ArrowUp step it, Home and End go to the least and the most, each one
// `onChange`. While it is dragged `surface` carries `px-size-edge-dragging`,
// so the owner can take a frame out of the pointer's way.

import type { IDisposable } from '../platform/lifecycle.js';
import { declareControl, type IKitControlDeclaration } from './kit.js';
import { onDragPress } from './touchDrag.js';
import './sizeEdge.css';

export interface IKitSizeEdgeOptions extends IKitControlDeclaration {
  /** What it sizes, in words: "Block height". */
  readonly label: string;
  /** The least and the most it can be set to (px). */
  readonly min: number;
  readonly max: number;
  /** The right edge, for something whose width is set: Left and Right step it. */
  readonly side?: boolean;
  /** One arrow key's step (px). Default 16. */
  readonly step?: number;
  /** The height now (px): where a drag or a step starts from. */
  readonly value: () => number;
  /** False while it must not act (a page that cannot be changed). Default: always. */
  readonly enabled?: () => boolean;
  /** Each height a drag passes through; nothing is kept yet. */
  readonly onPreview?: (height: number) => void;
  /** The height to keep: a drag's last one, or a key's step. */
  readonly onChange: (height: number) => void;
  /** A drag ended, kept or not (the owner settles what it showed meanwhile). */
  readonly onDragEnd?: () => void;
  /** Carries `px-size-edge-dragging` during a drag. Default: the edge's container. */
  readonly surface?: HTMLElement;
}

export interface IKitSizeEdge extends IDisposable {
  readonly element: HTMLElement;
  /** Say the value again (the owner's height changed by other means). */
  refresh(): void;
}

export function createSizeEdge(container: HTMLElement | null | undefined, options: IKitSizeEdgeOptions): IKitSizeEdge {
  const el = document.createElement('div');
  el.className = `px-size-edge${options.side ? ' px-size-edge--side' : ''}`;
  el.setAttribute('role', 'separator');
  el.setAttribute('aria-orientation', options.side ? 'vertical' : 'horizontal');
  el.setAttribute('aria-label', options.label);
  el.setAttribute('aria-valuemin', String(options.min));
  el.setAttribute('aria-valuemax', String(options.max));
  el.tabIndex = 0;
  container?.appendChild(el);
  const step = options.step ?? 16;
  const clamp = (h: number): number => Math.min(options.max, Math.max(options.min, Math.round(h)));
  const enabled = (): boolean => options.enabled?.() !== false;
  const refresh = (): void => el.setAttribute('aria-valuenow', String(clamp(options.value())));
  refresh();
  const reg: IDisposable = options.id ? declareControl(el, { id: options.id, label: options.label, kind: 'slider', hint: options.hint, when: options.when }) : { dispose() { /* a row's edge: the scene does not hold it */ } };

  const onFocus = (): void => refresh();
  const onKey = (e: KeyboardEvent): void => {
    const now = options.value();
    const next = e.key === (options.side ? 'ArrowRight' : 'ArrowDown') ? now + step : e.key === (options.side ? 'ArrowLeft' : 'ArrowUp') ? now - step : e.key === 'Home' ? options.min : e.key === 'End' ? options.max : null;
    if (next === null) return;
    e.preventDefault(); e.stopPropagation();
    if (!enabled()) return;
    options.onChange(clamp(next));
    refresh();
    // The edge moved with the size: a browser does not follow a focused element that layout moved.
    const follow = (): void => { if (el.isConnected && document.activeElement === el) el.scrollIntoView?.({ block: 'nearest' }); };
    follow();
    requestAnimationFrame(follow);
  };
  el.addEventListener('focus', onFocus);
  el.addEventListener('keydown', onKey);
  const press = onDragPress(el, (e) => {
    if (!enabled()) return;
    e.preventDefault(); e.stopPropagation();
    const surface = options.surface ?? el.parentElement;
    const along = (ev: MouseEvent): number => (options.side ? ev.clientX : ev.clientY);
    const from = along(e), start = options.value();
    // Where the last move left it: a finger's lift does not always say where it was.
    let last: number | null = null;
    surface?.classList.add('px-size-edge-dragging');
    const onMove = (ev: MouseEvent): void => { last = clamp(start + (along(ev) - from)); options.onPreview?.(last); };
    const onUp = (): void => {
      document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp);
      surface?.classList.remove('px-size-edge-dragging');
      if (last !== null) options.onChange(last);
      options.onDragEnd?.();
      refresh();
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  return {
    element: el,
    refresh,
    dispose() { press.dispose(); reg.dispose(); el.removeEventListener('focus', onFocus); el.removeEventListener('keydown', onKey); el.remove(); },
  };
}
