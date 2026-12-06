// dayStrip.ts — the kit's day strip (api.ui.createDayStrip; its own file
// because kit.ts is at its size budget): a row of days, one of them shown. Each day is a button with its name, a
// figure (its hours, or "Off"), a thin bar of how far it is along, and one
// more line (what the day holds). One day is pressed: the one whose detail the
// page shows. Left and Right (Home, End) move between the days, one of them
// is in the Tab order, Enter or Space shows the day the focus is on. Each
// day's whole name is spoken in full (`label`); the day that is today is
// marked by more than colour (its name underlined, at every width), is
// aria-current="date" and says so in its name. Two marks, two meanings:
// pressed is the day shown, current is today; they may be one day or two,
// and neither turns the other off. A day the person set himself (`pinned`)
// carries a pin, and says so in its name.

import { declareControl, type IKitControlDeclaration } from './kit.js';
import { createBlock } from './block.js';
import { createIconElement } from './iconRegistry.js';
import './dayStrip.css';

export interface IKitDayStripDay {
  /** The day's key, handed to onChange (a date). */
  readonly value: string;
  /** Its short name: "Sat 5". */
  readonly name: string;
  /** Its figure: "3 h", "Off". */
  readonly figure: string;
  /** One more line: what the day holds ("Mack", "Day off"). */
  readonly sub?: string;
  /** How far along the day is, 0 to 1; left out, no bar is drawn. */
  readonly progress?: number;
  /** A day without work: drawn with a dashed edge. */
  readonly off?: boolean;
  readonly today?: boolean;
  /** A day the person set himself (its hours, a day off, a paper put on it): drawn with a pin; its `label` says so in words. */
  readonly pinned?: boolean;
  /** The day spoken in full: "Saturday 5 December, today, 3 h planned, Mack (1994)". */
  readonly label: string;
}

export interface IKitDayStripOptions extends IKitControlDeclaration {
  readonly id: string;
  /** What the strip is: "This week". */
  readonly label: string;
  readonly days: readonly IKitDayStripDay[];
  /** The day shown. */
  readonly value?: string;
  /** Called when the person presses another day. */
  readonly onChange?: (value: string) => void;
}

export interface IKitDayStrip {
  readonly element: HTMLElement;
  /** The day shown. Setting it marks that day without calling onChange. */
  value: string;
  /** Draw other days (another week, new figures) in the same element; the focus stays on the day it was on. */
  update(days: readonly IKitDayStripDay[], value?: string): void;
  dispose(): void;
}

export function createDayStrip(container: HTMLElement | null | undefined, options: IKitDayStripOptions): IKitDayStrip {
  const root = createBlock(null, 'div', { className: 'px-day-strip', attrs: { role: 'group', 'aria-label': options.label } });
  let value = options.value ?? '';
  let buttons: HTMLButtonElement[] = [];

  const mark = (): void => {
    const tabbed = buttons.find((b) => b.dataset.value === value) ?? buttons[0];
    for (const b of buttons) {
      const on = b.dataset.value === value;
      b.setAttribute('aria-pressed', String(on));
      b.tabIndex = b === tabbed ? 0 : -1;
    }
  };

  const draw = (days: readonly IKitDayStripDay[]): void => {
    const active = document.activeElement as HTMLElement | null;
    const focused = active && root.contains(active) ? buttons.indexOf(active as HTMLButtonElement) : -1;
    root.replaceChildren();
    buttons = [];
    root.style.setProperty('--px-day-strip-n', String(Math.max(1, days.length)));
    for (const day of days) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `px-day-strip__day${day.off ? ' px-day-strip__day--off' : ''}${day.today ? ' px-day-strip__day--today' : ''}`;
      btn.dataset.value = day.value;
      if (day.today) btn.setAttribute('aria-current', 'date');
      btn.setAttribute('aria-label', day.label);
      btn.title = day.label;
      const head = createBlock(btn, 'span', { className: 'px-day-strip__head' });
      createBlock(head, 'span', { className: 'px-day-strip__name', text: day.name });
      const figure = createBlock(head, 'span', { className: 'px-day-strip__figure', text: day.figure });
      if (day.pinned) { const pin = createIconElement('pin', 11); pin.classList.add('px-day-strip__pin'); pin.setAttribute('aria-hidden', 'true'); pin.setAttribute('title', 'Set by you'); figure.prepend(pin); }
      const bar = createBlock(btn, 'span', { className: 'px-day-strip__bar' });
      if (day.progress === undefined) bar.classList.add('px-day-strip__bar--none');
      else createBlock(bar, 'span').style.width = `${Math.round(Math.min(1, Math.max(0, day.progress)) * 100)}%`;
      createBlock(btn, 'span', { className: 'px-day-strip__sub', text: day.sub ?? '' });
      btn.addEventListener('click', () => {
        if (day.value === value) return;
        value = day.value;
        mark();
        options.onChange?.(value);
      });
      buttons.push(btn);
      root.appendChild(btn);
    }
    mark();
    if (focused >= 0) (buttons[Math.min(focused, buttons.length - 1)])?.focus();
  };

  root.addEventListener('keydown', (e) => {
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : -1;
    if (next < 0 || next >= buttons.length || next === i) return;
    e.preventDefault();
    buttons[i].tabIndex = -1;
    buttons[next].tabIndex = 0;
    buttons[next].focus();
  });

  draw(options.days);
  if (container) container.appendChild(root);
  const reg = declareControl(root, { id: options.id, label: options.label, hint: options.hint, when: options.when, kind: 'segmented', state: () => ({ kind: 'value', value }) });
  // A group of buttons, each pressed or not: not the radio group a segmented switch is.
  root.setAttribute('role', 'group');

  return {
    element: root,
    get value() { return value; },
    set value(v: string) { value = v; mark(); },
    update(days, v) { if (v !== undefined) value = v; draw(days); },
    dispose() { reg.dispose(); root.remove(); },
  };
}
