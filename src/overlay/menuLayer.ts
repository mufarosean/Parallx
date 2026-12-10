// menuLayer.ts — the page that draws a menu above a native view.
//
// A native view (a web page in the Browser) sits above everything the
// workbench draws, so a menu of the workbench's would open underneath it.
// Browsers solve this the same way: the menu is not drawn in the window's
// own surface but in a small one of its own, stacked above the page. This
// is that surface's document. The main process keeps it in a transparent
// view over the window (electron/browserMenuLayer.cjs) and brings it forward
// while a menu is open; nothing of the page is captured, hidden or moved.
//
// It shows the workbench's one menu component (ui/contextMenu.ts), with the
// app's own stylesheet and the look the workbench has right now (theme
// classes, token values), sent with each menu. Items arrive as plain data;
// a choice goes back by id and the workbench runs its handler.

import { ContextMenu, type IContextMenuItem } from '../ui/contextMenu.js';
import { createIconElement } from '../ui/iconRegistry.js';

interface ILayerItem {
  readonly id: string;
  readonly label: string;
  /** A registry icon id at the row's leading edge. */
  readonly icon?: string;
  readonly group?: string;
  readonly keybinding?: string;
  readonly disabled?: boolean;
  readonly checked?: boolean;
  readonly danger?: boolean;
  readonly tooltip?: string;
  readonly submenu?: readonly ILayerItem[];
}

/** What the workbench looks like now: enough for this document to draw the same menu. */
interface ILayerLook {
  readonly rootClass: string;
  readonly rootStyle: string;
  readonly rootData: Readonly<Record<string, string>>;
  readonly bodyClass: string;
  /** The style sheets the workbench added at run time (a theme's colours). */
  readonly sheets: string;
}

interface ILayerRequest {
  readonly token: number;
  readonly items: readonly ILayerItem[];
  /** A point, or the rectangle of the control the menu belongs to, in window coordinates. */
  readonly anchor: { x: number; y: number; width?: number; height?: number };
  readonly anchorPosition?: 'below' | 'above' | 'right' | 'right-end' | 'left';
  readonly autoSelectFirst?: boolean;
  /** False: no row is armed until an arrow key (the menu was opened by the mouse). */
  readonly armFirst?: boolean;
  readonly label?: string;
  readonly look?: ILayerLook;
  /** This showing changes the document's size: the menu is drawn once that has happened. */
  readonly resized?: boolean;
}

interface ILayerHost {
  onShow(callback: (request: ILayerRequest) => void): void;
  onHide(callback: () => void): void;
  ready(): void;
  shown(token: number): void;
  select(token: number, id: string): void;
  closed(token: number): void;
}

const host = (window as unknown as { parallxMenuLayer?: ILayerHost }).parallxMenuLayer;
const stage = document.getElementById('menu-layer-stage');
const sheets = document.getElementById('menu-layer-look');

function applyLook(look: ILayerLook | undefined): void {
  if (!look) return;
  const root = document.documentElement;
  if (root.className !== look.rootClass) root.className = look.rootClass;
  if (root.style.cssText !== look.rootStyle) root.style.cssText = look.rootStyle;
  // The workbench's data attributes (theme, input modality), but not the ones this document's own menu keeps.
  const own = (key: string): boolean => key === 'pxModes' || key === 'pxLastExit';
  for (const key of Object.keys(root.dataset)) if (!own(key) && !(key in look.rootData)) delete root.dataset[key];
  for (const [key, value] of Object.entries(look.rootData)) if (!own(key) && root.dataset[key] !== value) root.dataset[key] = value;
  if (document.body.className !== look.bodyClass) document.body.className = look.bodyClass;
  if (sheets && sheets.textContent !== look.sheets) sheets.textContent = look.sheets;
}

function toMenuItems(items: readonly ILayerItem[]): IContextMenuItem[] {
  return items.map((it) => ({
    id: it.id,
    label: it.label,
    renderIcon: it.icon ? (span: HTMLElement) => { span.appendChild(createIconElement(it.icon!, 14)); } : undefined,
    group: it.group,
    keybinding: it.keybinding,
    disabled: it.disabled,
    checked: it.checked,
    tooltip: it.tooltip,
    className: it.danger ? 'context-menu-item--danger' : undefined,
    submenu: it.submenu && it.submenu.length > 0 ? toMenuItems(it.submenu) : undefined,
  }));
}

let open: ContextMenu | null = null;

/** Resolves once the document has taken its new size (or shortly, if it already had it). */
function sized(resized: boolean | undefined): Promise<void> {
  if (!resized) return Promise.resolve();
  return new Promise((resolve) => {
    const done = (): void => { window.removeEventListener('resize', done); resolve(); };
    window.addEventListener('resize', done);
    setTimeout(done, 250);
  });
}

let asked = 0;

if (host && stage) {
  host.onShow(async (request) => {
    open?.dismiss();
    const mine = ++asked;
    // A failure here must end the showing: the layer is over the whole window with the keyboard until it says closed.
    try { await draw(request, mine); } catch (err) { console.warn('[menu layer] could not draw the menu', err); host.closed(request.token); }
  });
  const draw = async (request: ILayerRequest, mine: number): Promise<void> => {
    applyLook(request.look);
    await sized(request.resized);
    if (mine !== asked) { host.closed(request.token); return; } // hidden, or another menu asked for, meanwhile
    // The keyboard is here while the menu is open: the stage holds the focus the
    // menu takes its rows from, so the arrows move and a screen reader reads each row.
    if (request.label) stage.setAttribute('aria-label', request.label); else stage.removeAttribute('aria-label');
    stage.focus({ preventScroll: true });
    const a = request.anchor;
    const anchor = typeof a.width === 'number' && typeof a.height === 'number' ? new DOMRect(a.x, a.y, a.width, a.height) : { x: a.x, y: a.y };
    const menu = ContextMenu.show({ items: toMenuItems(request.items), anchor, anchorPosition: request.anchorPosition, autoSelectFirst: request.autoSelectFirst, armFirst: request.armFirst, label: request.label });
    open = menu;
    menu.onDidSelect((e) => host.select(request.token, e.item.id));
    menu.onDidDismiss(() => { if (open === menu) open = null; host.closed(request.token); });
    // Told once the menu has been drawn (the second frame callback runs after the first frame is out).
    requestAnimationFrame(() => requestAnimationFrame(() => host.shown(request.token)));
  };
  host.onHide(() => { asked++; open?.dismiss(); });
  host.ready();
}
