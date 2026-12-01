// toolbar.ts — the kit's toolbar: one row of a surface's controls.
//
// A toolbar is a group a screen reader hears as one ("Sheet toolbar"), whose
// controls are ordinary kit buttons. Every button stays a Tab stop, so a
// keyboard reaches each one the way it reaches any button; Left, Right, Home
// and End also walk the row, as a toolbar's arrows do. A button that is on
// (Bold, on a bold cell) says so with aria-pressed, which the style keys on.
//
// Kit components are the one place raw DOM belongs (rawDomRatchet).

import './toolbar.css';
import { createIconElement } from './iconRegistry.js';

export interface IKitToolbarOptions {
  /** What a screen reader calls the row: "Sheet toolbar". */
  readonly label: string;
  /** 'float': a lifted bar that sits over its surface (it comes to a selection). Default: a row across the top. */
  readonly kind?: 'row' | 'float';
}

export interface IKitToolbar {
  readonly element: HTMLElement;
  /** A hairline between two groups of controls. */
  separator(): void;
  /** Pushes what follows to the row's far end. */
  spacer(): void;
  dispose(): void;
}

const FOCUSABLE = 'button:not(:disabled), [role="button"]:not([aria-disabled="true"]), input:not(:disabled), select:not(:disabled)';

export function createToolbar(container: HTMLElement | null | undefined, options: IKitToolbarOptions): IKitToolbar {
  const bar = document.createElement('div');
  bar.className = options.kind === 'float' ? 'px-toolbar px-toolbar--float' : 'px-toolbar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', options.label);
  bar.setAttribute('aria-orientation', 'horizontal');
  // It can hold the keys itself (never by Tab): what a menu that belongs to the surface, not to a button, opens from.
  bar.tabIndex = -1;

  const onKey = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    const from = e.target as HTMLElement | null;
    // A text field keeps its own arrows.
    if (!from || from.matches('input, select, textarea')) return;
    const stops = Array.from(bar.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
    const at = stops.indexOf(from);
    if (at < 0 || stops.length === 0) return;
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? stops.length - 1 : (at + (e.key === 'ArrowRight' ? 1 : -1) + stops.length) % stops.length;
    e.preventDefault();
    e.stopPropagation();
    stops[to].focus();
  };
  bar.addEventListener('keydown', onKey);
  container?.appendChild(bar);

  return {
    element: bar,
    separator: () => {
      const sep = document.createElement('span');
      sep.className = 'px-toolbar__sep';
      sep.setAttribute('role', 'separator');
      sep.setAttribute('aria-orientation', 'vertical');
      bar.appendChild(sep);
    },
    spacer: () => {
      const gap = document.createElement('span');
      gap.className = 'px-toolbar__spacer';
      gap.setAttribute('aria-hidden', 'true');
      bar.appendChild(gap);
    },
    dispose: () => { bar.removeEventListener('keydown', onKey); bar.remove(); },
  };
}

/**
 * The element a toolbar works on, made in the same column: the toolbar goes
 * before it (`container.insertBefore(toolbar.element, body)`), and it takes
 * the room that is left.
 */
export function createToolbarBody(container: HTMLElement, className: string): HTMLElement {
  const body = document.createElement('div');
  body.className = `px-toolbar-body ${className}`;
  container.appendChild(body);
  return body;
}

/** Marks a toolbar button as on or off (Bold on a bold cell). A screen reader says "pressed". */
export function setToolbarPressed(button: HTMLElement, on: boolean): void {
  if (button.getAttribute('aria-pressed') !== String(on)) button.setAttribute('aria-pressed', String(on));
}

/**
 * Marks a toolbar button as one that opens a menu: the menu is said to a
 * screen reader, and a small chevron follows the button. `chevron: false`
 * for a button whose icon already says so (the three dots of More).
 */
export function markToolbarMenu(button: HTMLElement, withChevron = true): void {
  button.setAttribute('aria-haspopup', 'menu');
  if (!withChevron) return;
  button.classList.add('px-toolbar__menu');
  const chevron = createIconElement('chevron-down', 12);
  chevron.classList.add('px-toolbar__chevron');
  chevron.setAttribute('aria-hidden', 'true');
  button.appendChild(chevron);
}

// ── Ribbon ───────────────────────────────────────────────────────────────────
//
// A ribbon is a toolbar with tabs: a row of tab names, and under it the open
// tab's controls in named groups (Fonts, Alignment), each group's name under
// it. The tab row is a tablist (Left and Right move between tabs); each tab's
// controls are a toolbar that is one Tab stop: Tab comes to the control last
// used there (the first, before any was), the arrows walk the rest, and the
// next Tab leaves. A ribbon holds too many controls for each to be a stop.

export interface IKitRibbonOptions {
  /** What a screen reader calls the ribbon: "Sheet ribbon". */
  readonly label: string;
  /** The tabs' names, in order. The first is open. */
  readonly tabs: readonly string[];
  /** A tab was pressed (by the mouse, a finger, or Enter or Space on it). */
  readonly onTabPress?: (tab: string) => void;
}

export interface IKitRibbonGroup {
  /** The group itself (role="group", named). */
  readonly element: HTMLElement;
  /** Where the group's controls go. */
  readonly body: HTMLElement;
  /** A column of rows inside the group: each row is where controls go. */
  rows(count: number): HTMLElement[];
}

export interface IKitRibbon {
  readonly element: HTMLElement;
  /** The far end of the tab row, in view on every tab. */
  readonly trailing: HTMLElement;
  /** A named group of controls on a tab. */
  group(tab: string, label: string): IKitRibbonGroup;
  /** Opens a tab. */
  show(tab: string): void;
  /** Call after controls were added, or one was turned off or on: each tab keeps exactly one Tab stop, on a control that can take it. */
  settle(): void;
  /** The open tab's name. */
  current(): string;
  dispose(): void;
}

let ribbonSeq = 0;

export function createRibbon(container: HTMLElement | null | undefined, options: IKitRibbonOptions): IKitRibbon {
  const seq = ++ribbonSeq;
  const root = document.createElement('div');
  root.className = 'px-ribbon';
  // It can hold the keys itself (never by Tab): what a menu that belongs to the surface, not to a button, opens from.
  root.tabIndex = -1;
  const tabRow = document.createElement('div');
  tabRow.className = 'px-ribbon__tabrow';
  const list = document.createElement('div');
  list.className = 'px-ribbon__tabs';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', options.label);
  const trailing = document.createElement('div');
  trailing.className = 'px-ribbon__trailing';
  tabRow.append(list, trailing);
  root.appendChild(tabRow);

  const tabs = new Map<string, HTMLButtonElement>();
  const panels = new Map<string, { readonly panel: HTMLElement; readonly bar: IKitToolbar }>();
  let open = options.tabs[0] ?? '';

  const show = (name: string): void => {
    if (!tabs.has(name)) return;
    open = name;
    for (const [n, tab] of tabs) {
      const on = n === name;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      const p = panels.get(n);
      if (p) p.panel.hidden = !on;
    }
  };

  /** One Tab stop in a tab's controls: `keep`, or the one that had it, or the first that can take it. */
  const rove = (bar: HTMLElement, keep?: HTMLElement): void => {
    const all = Array.from(bar.querySelectorAll<HTMLElement>('button, [role="button"], input, select'));
    const able = all.filter((el) => el.matches(FOCUSABLE));
    const stop = keep && able.includes(keep) ? keep : able.find((el) => el.tabIndex === 0) ?? able[0];
    for (const el of all) el.tabIndex = el === stop ? 0 : -1;
  };
  const onFocusIn = (e: FocusEvent): void => {
    const bar = (e.currentTarget as HTMLElement);
    if (e.target instanceof HTMLElement && e.target !== bar) rove(bar, e.target);
  };

  options.tabs.forEach((name, i) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'px-ribbon__tab';
    tab.id = `px-ribbon-${seq}-tab-${i}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `px-ribbon-${seq}-panel-${i}`);
    tab.textContent = name;
    tab.addEventListener('click', () => { show(name); options.onTabPress?.(name); });
    list.appendChild(tab);
    tabs.set(name, tab);

    const panel = document.createElement('div');
    panel.className = 'px-ribbon__panel';
    panel.id = `px-ribbon-${seq}-panel-${i}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    const bar = createToolbar(panel, { label: `${name} tab` });
    bar.element.classList.add('px-ribbon__bar');
    bar.element.addEventListener('focusin', onFocusIn);
    root.appendChild(panel);
    panels.set(name, { panel, bar });
  });

  const onKey = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    const names = [...tabs.keys()];
    const at = names.findIndex((n) => tabs.get(n) === e.target);
    if (at < 0) return;
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? names.length - 1 : (at + (e.key === 'ArrowRight' ? 1 : -1) + names.length) % names.length;
    e.preventDefault();
    e.stopPropagation();
    show(names[to]);
    tabs.get(names[to])?.focus();
  };
  list.addEventListener('keydown', onKey);
  show(open);
  container?.appendChild(root);

  return {
    element: root,
    trailing,
    group: (tab, label) => {
      const bar = panels.get(tab)?.bar.element;
      const el = document.createElement('div');
      el.className = 'px-ribbon__group';
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', label);
      const body = document.createElement('div');
      body.className = 'px-ribbon__controls';
      const name = document.createElement('div');
      name.className = 'px-ribbon__name';
      name.setAttribute('aria-hidden', 'true');
      name.textContent = label;
      el.append(body, name);
      bar?.appendChild(el);
      return {
        element: el,
        body,
        rows: (count) => {
          const col = document.createElement('div');
          col.className = 'px-ribbon__col';
          const out: HTMLElement[] = [];
          for (let i = 0; i < count; i++) {
            const row = document.createElement('div');
            row.className = 'px-ribbon__row';
            col.appendChild(row);
            out.push(row);
          }
          body.appendChild(col);
          return out;
        },
      };
    },
    show,
    settle: () => { for (const p of panels.values()) rove(p.bar.element); },
    current: () => open,
    dispose: () => {
      list.removeEventListener('keydown', onKey);
      for (const p of panels.values()) { p.bar.element.removeEventListener('focusin', onFocusIn); p.bar.dispose(); }
      root.remove();
    },
  };
}

/** Makes a toolbar button a large one: its icon over its words (Paste, Conditional Format). */
export function markRibbonLarge(button: HTMLElement): void {
  button.classList.add('px-ribbon__large');
  const icon = button.querySelector<HTMLElement>('.svg-icon');
  if (!icon) return;
  icon.style.width = '20px';
  icon.style.height = '20px';
  const svg = icon.querySelector('svg');
  svg?.setAttribute('width', '20');
  svg?.setAttribute('height', '20');
}
