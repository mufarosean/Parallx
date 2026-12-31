// dateTimeField.ts — the app's own date and time fields.
//
// Chromium's <input type="date|time"> draws its own calendar and spinner in
// the operating system's style, not the app's, and reads oddly to a screen
// reader. These are buttons that show the value in words and open a picker
// drawn with the app's tokens:
//
//   DateField: a month grid. Arrows move a day or a week, Page Up/Down a
//   month, Home/End the week's ends, Enter picks, Escape closes; Today jumps.
//   TimeField: a field to type a time ("2:30 pm", "1430", "9") over a list
//   in 15-minute steps. Up/Down move the list, Enter picks, Escape closes.
//
// Values are plain strings, as the native inputs had: YYYY-MM-DD and HH:MM.
// Day arithmetic is done on UTC dates, so no time zone can shift a day.

import { Disposable, toDisposable } from '../platform/lifecycle.js';
import { Emitter, type Event } from '../platform/events.js';
import { attachPopupDismiss, keepTabInside, layoutPopup } from './dom.js';
import { createIconElement } from './iconRegistry.js';
import './dateTimeField.css';

const DAY_MS = 86_400_000;

// ─── Pure helpers (tested) ───────────────────────────────────────────────────

export interface Ymd { readonly y: number; readonly m: number; readonly d: number }

export function parseYmd(value: string): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!m) return null;
  const ymd = { y: +m[1], m: +m[2] - 1, d: +m[3] };
  const t = new Date(Date.UTC(ymd.y, ymd.m, ymd.d));
  return t.getUTCMonth() === ymd.m && t.getUTCDate() === ymd.d ? ymd : null;
}

/** A typed date: YYYY-MM-DD, the month and day with or without a leading zero. */
export function parseTypedYmd(value: string): Ymd | null {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(value ?? '');
  return m ? parseYmd(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`) : null;
}

export function formatYmd(d: Ymd): string {
  return `${String(d.y).padStart(4, '0')}-${String(d.m + 1).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
}

export function addDays(d: Ymd, n: number): Ymd {
  const t = new Date(Date.UTC(d.y, d.m, d.d) + n * DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
}

/** The same day of the month `n` months on, held to the month's last day. */
export function addMonths(d: Ymd, n: number): Ymd {
  const first = new Date(Date.UTC(d.y, d.m + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return { y: first.getUTCFullYear(), m: first.getUTCMonth(), d: Math.min(d.d, last) };
}

const weekday = (d: Ymd): number => new Date(Date.UTC(d.y, d.m, d.d)).getUTCDay();
const sameDay = (a: Ymd | null, b: Ymd | null): boolean => !!a && !!b && a.y === b.y && a.m === b.m && a.d === b.d;
const utcFmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' });

/**
 * "Thu 15 Oct 2026": the day before the month, as the app writes a date
 * ("22 January 2027"), whatever order the system's locale puts them in; the
 * names are the locale's. Options without both a day and a month (a weekday
 * alone) are the locale's own.
 */
export function dateWords(d: Ymd, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }): string {
  const fmt = utcFmt(opts);
  const at = Date.UTC(d.y, d.m, d.d);
  if (!opts.day || !opts.month) return fmt.format(at);
  const parts = fmt.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return [part('weekday'), part('day'), part('month'), part('year')].filter(Boolean).join(' ');
}

/**
 * A typed time as HH:MM, or null: "2", "2pm", "2:30 pm", "2.30p", "14:30",
 * "1430", "noon", "midnight". A bare hour from 1 to 11 without am/pm reads as
 * written in a 24-hour day (2 is 02:00), like the native field.
 */
export function parseTime(text: string): string | null {
  const t = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  if (t === 'noon') return '12:00';
  if (t === 'midnight') return '00:00';
  const m = /^(\d{1,2})(?:[:.h]?(\d{2}))?(a|am|p|pm)?$/.exec(t);
  if (!m) return null;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  const ap = m[3];
  if (min > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (h === 12) h = 0;
    if (ap.startsWith('p')) h += 12;
  } else if (h > 23) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** "2:30 PM" for "14:30", in the system's own hour format. */
export function timeWords(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return utcFmt({ hour: 'numeric', minute: '2-digit' }).format(Date.UTC(1970, 0, 1, h, m));
}

// ─── The field button both share ─────────────────────────────────────────────

abstract class PickerField extends Disposable {
  readonly element: HTMLButtonElement;
  private readonly _text: HTMLSpanElement;
  protected _popup: HTMLElement | null = null;
  private _detach: (() => void) | null = null;
  protected readonly _onDidChange = this._register(new Emitter<string>());
  readonly onDidChange: Event<string> = this._onDidChange.event;

  constructor(container: HTMLElement | null, protected readonly _label: string, icon: string, popupRole: 'dialog' | 'listbox') {
    super();
    this.element = document.createElement('button');
    this.element.type = 'button';
    this.element.className = 'px-pickfield';
    this.element.setAttribute('aria-haspopup', popupRole);
    this.element.setAttribute('aria-expanded', 'false');
    this._text = document.createElement('span');
    this._text.className = 'px-pickfield__text';
    this.element.append(this._text, createIconElement(icon, 14));
    this.element.addEventListener('click', () => (this._popup ? this.close() : this.open()));
    this.element.addEventListener('keydown', (e) => {
      if ((e.key === 'ArrowDown' || (e.altKey && e.key === 'ArrowDown')) && !this._popup) { e.preventDefault(); this.open(); }
    });
    container?.appendChild(this.element);
    this._register(toDisposable(() => { this.close(false); this.element.remove(); }));
  }

  get disabled(): boolean { return this.element.disabled; }
  set disabled(v: boolean) { this.element.disabled = v; if (v) this.close(false); }

  /** `words` on the field; `spoken` (when longer) for screen readers. */
  protected _show(words: string, spoken = words): void {
    this._text.textContent = words;
    this.element.setAttribute('aria-label', `${this._label}, ${spoken}`);
  }

  protected abstract _build(popup: HTMLElement): HTMLElement | null;

  open(): void {
    if (this._popup || this.element.disabled) return;
    const popup = document.createElement('div');
    popup.className = 'px-picker';
    document.body.appendChild(popup);
    this._popup = popup;
    const focusFirst = this._build(popup);
    layoutPopup(popup, this.element.getBoundingClientRect(), { position: 'below', gap: 4 });
    const dismiss = attachPopupDismiss([popup, this.element], () => this.close(true));
    // Tab and Shift+Tab go round the picker's own stops: the popup is on the body, outside any dialog's own Tab loop.
    const loop = keepTabInside(popup);
    this._detach = () => { dismiss(); loop.dispose(); };
    this.element.setAttribute('aria-expanded', 'true');
    focusFirst?.focus();
  }

  close(returnFocus = true): void {
    if (!this._popup) return;
    const hadFocus = this._popup.contains(document.activeElement);
    this._popup.remove();
    this._popup = null;
    this._detach?.();
    this._detach = null;
    this.element.setAttribute('aria-expanded', 'false');
    if (returnFocus || hadFocus) this.element.focus();
  }
}

// ─── DateField ───────────────────────────────────────────────────────────────

/** What a date field may be given beyond its value and name. */
export interface IDateFieldMore {
  /** Shown while the field has no date (its value ''): "Choose a date" when left out. */
  readonly placeholder?: string;
  /** YYYY-MM-DD: the day the month opens on while the field has no date (today when left out). The field stays empty until a day is picked. */
  readonly prefill?: string;
}

export class DateField extends PickerField {
  /** The day chosen; null while there is none (a field opened with ''). */
  private _value: Ymd | null;
  /** The day the keyboard is on inside the open grid. */
  private _cursor: Ymd;
  private readonly _placeholder: string;
  private readonly _prefill: Ymd | null;
  /** What was typed on the closed field, handed to the typed field of the popup it opens. */
  private _typed = '';

  constructor(container: HTMLElement | null, options: { value: string; ariaLabel: string } & IDateFieldMore) {
    super(container, options.ariaLabel, 'calendar', 'dialog');
    this._placeholder = options.placeholder || 'Choose a date';
    this._prefill = parseYmd(options.prefill ?? '');
    this._value = options.value === '' ? null : parseYmd(options.value) ?? today();
    this._cursor = this._value ?? this._prefill ?? today();
    this._showDate(this._value);
    // Typed into as well as picked: a digit typed on the field opens it with the typed field holding it.
    this.element.addEventListener('keydown', (e) => {
      if (this._popup || e.altKey || e.ctrlKey || e.metaKey || !/^[0-9]$/.test(e.key)) return;
      e.preventDefault();
      this._typed = e.key;
      this.open();
    });
  }

  /** The year only when it is not this one, so the field stays short; with no day, the placeholder. */
  private _showDate(d: Ymd | null): void {
    this.element.classList.toggle('px-pickfield--empty', !d);
    if (!d) { this._show(this._placeholder, 'none chosen'); return; }
    const full = dateWords(d);
    this._show(d.y === today().y ? dateWords(d, { weekday: 'short', month: 'short', day: 'numeric' }) : full, full);
  }

  /** YYYY-MM-DD, or '' while no day is chosen. */
  get value(): string { return this._value ? formatYmd(this._value) : ''; }
  /** A day (YYYY-MM-DD), or '' to empty the field; anything else is ignored. */
  set value(v: string) {
    if (v === '') { this._value = null; this._showDate(null); return; }
    const d = parseYmd(v);
    if (!d) return;
    this._value = d;
    this._showDate(d);
  }

  private _pick(d: Ymd): void {
    const changed = !sameDay(d, this._value);
    this.value = formatYmd(d);
    this.close(true);
    if (changed) this._onDidChange.fire(this.value);
  }

  protected _build(popup: HTMLElement): HTMLElement | null {
    popup.classList.add('px-datepicker');
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-label', `Choose ${this._label.toLowerCase()}`);
    this._cursor = this._value ?? this._prefill ?? today();
    // A date far off is quicker typed: the field above the month takes YYYY-MM-DD, shows that month as it is typed, and Enter picks it.
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'px-timepicker__input px-datepicker__input';
    input.placeholder = 'Type a date, like 2027-04-20';
    input.setAttribute('aria-label', `Type ${this._label.toLowerCase()}`);
    const month = document.createElement('div');
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid');
      const d = parseTypedYmd(input.value);
      if (d) { this._cursor = d; this._paint(month); }
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      const d = parseTypedYmd(input.value);
      if (d) this._pick(d);
      else input.setAttribute('aria-invalid', 'true');
    });
    // A digit typed over the month begins a date in the field: Enter then picks what was typed, not the day under the keys.
    month.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !/^[0-9]$/.test(e.key)) return;
      e.preventDefault();
      input.value = e.key;
      input.focus();
      input.setSelectionRange(1, 1);
    });
    popup.append(input, month);
    const day = this._paint(month);
    // Opened by typing: the keys stay in the typed field, after what was typed.
    if (!this._typed) return day;
    input.value = this._typed;
    this._typed = '';
    input.addEventListener('focus', () => input.setSelectionRange(input.value.length, input.value.length), { once: true });
    return input;
  }

  /** Draw the month holding the cursor; returns the day button to focus. */
  private _paint(popup: HTMLElement): HTMLElement {
    const field = this;
    return paintMonth(popup, { get cursor() { return field._cursor; }, set cursor(d: Ymd) { field._cursor = d; }, get value() { return field._value; } }, (d) => this._pick(d));
  }
}

/** What a painted month reads and moves: the day the keys are on, and the day chosen (if any). */
interface MonthState { cursor: Ymd; readonly value: Ymd | null }

/**
 * Draw the month holding the cursor into `popup` (the date field's popup, or
 * a small month set in a page); returns the day button to focus. Pressing a
 * day calls `pick`; moving by the keys or the month buttons draws it again.
 */
function paintMonth(popup: HTMLElement, s: MonthState, pick: (d: Ymd) => void): HTMLElement {
  popup.replaceChildren();
  const c = s.cursor;
  const head = document.createElement('div');
  head.className = 'px-datepicker__head';
  const title = document.createElement('span');
  title.className = 'px-datepicker__title';
  title.setAttribute('aria-live', 'polite');
  title.textContent = utcFmt({ month: 'long', year: 'numeric' }).format(Date.UTC(c.y, c.m, 1));
  const nav = (icon: string, label: string, n: number): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'px-btn px-btn--ghost px-btn--icon px-btn--sm';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.appendChild(createIconElement(icon, 14));
    // The month is drawn again, so focus goes to the new copy of this button.
    b.addEventListener('click', () => { s.cursor = addMonths(s.cursor, n); paintMonth(popup, s, pick); popup.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)?.focus(); });
    return b;
  };
  head.append(nav('chevron-left', 'Previous Month', -1), title, nav('chevron-right', 'Next Month', 1));
  popup.appendChild(head);

  const grid = document.createElement('div');
  grid.className = 'px-datepicker__grid';
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', title.textContent ?? '');
  const first = { y: c.y, m: c.m, d: 1 };
  const start = addDays(first, -weekday(first));
  const headRow = document.createElement('div');
  headRow.setAttribute('role', 'row');
  headRow.className = 'px-datepicker__row';
  for (let i = 0; i < 7; i++) {
    const h = document.createElement('span');
    h.setAttribute('role', 'columnheader');
    h.className = 'px-datepicker__dow';
    const day = addDays(start, i);
    h.textContent = dateWords(day, { weekday: 'narrow' });
    h.setAttribute('aria-label', dateWords(day, { weekday: 'long' }));
    headRow.appendChild(h);
  }
  grid.appendChild(headRow);
  const now = today();
  let focus: HTMLButtonElement | null = null;
  for (let w = 0; w < 6; w++) {
    const row = document.createElement('div');
    row.setAttribute('role', 'row');
    row.className = 'px-datepicker__row';
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, w * 7 + i);
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'gridcell');
      b.className = 'px-datepicker__day';
      b.textContent = String(d.d);
      b.setAttribute('aria-label', dateWords(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }));
      if (d.m !== c.m) b.classList.add('px-datepicker__day--out');
      if (sameDay(d, now)) { b.classList.add('px-datepicker__day--today'); b.setAttribute('aria-current', 'date'); }
      b.setAttribute('aria-selected', String((!!s.value && sameDay(d, s.value))));
      const isCursor = sameDay(d, c);
      b.tabIndex = isCursor ? 0 : -1;
      if (isCursor) focus = b;
      b.addEventListener('click', () => pick(d));
      row.appendChild(b);
    }
    grid.appendChild(row);
  }
  grid.addEventListener('keydown', (e) => {
    const step: Record<string, () => Ymd> = {
      ArrowLeft: () => addDays(s.cursor, -1), ArrowRight: () => addDays(s.cursor, 1),
      ArrowUp: () => addDays(s.cursor, -7), ArrowDown: () => addDays(s.cursor, 7),
      PageUp: () => addMonths(s.cursor, e.shiftKey ? -12 : -1), PageDown: () => addMonths(s.cursor, e.shiftKey ? 12 : 1),
      Home: () => addDays(s.cursor, -weekday(s.cursor)), End: () => addDays(s.cursor, 6 - weekday(s.cursor)),
    };
    if (step[e.key]) {
      e.preventDefault();
      e.stopPropagation();
      s.cursor = step[e.key]();
      paintMonth(popup, s, pick).focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      pick(s.cursor);
    }
  });
  popup.appendChild(grid);

  const foot = document.createElement('div');
  foot.className = 'px-datepicker__foot';
  const todayBtn = document.createElement('button');
  todayBtn.type = 'button';
  todayBtn.className = 'px-btn px-btn--ghost px-btn--sm';
  todayBtn.textContent = 'Today';
  todayBtn.addEventListener('click', () => pick(today()));
  foot.appendChild(todayBtn);
  popup.appendChild(foot);
  return focus ?? todayBtn;
}

/** A month set in a page (not a popup): the day pressed is the one marked. */
export interface ISmallMonth {
  readonly element: HTMLElement;
  /** Mark another day (and show its month), without calling `onPick`. */
  setValue(value: string): void;
}

/**
 * A small month to find a day by: arrows walk the days, Page Up and Down the
 * months, Enter or a press picks. `onPick` gets the day as YYYY-MM-DD.
 */
export function createSmallMonth(container: HTMLElement | null, options: { ariaLabel: string; value?: string; onPick: (value: string) => void }): ISmallMonth {
  const element = document.createElement('div');
  element.className = 'px-datepicker px-smallmonth';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', options.ariaLabel);
  const state = { cursor: parseYmd(options.value ?? '') ?? today(), value: parseYmd(options.value ?? '') as Ymd | null };
  const pick = (d: Ymd): void => {
    state.value = d;
    state.cursor = d;
    const hadFocus = element.contains(document.activeElement);
    const day = paintMonth(element, state, pick);
    if (hadFocus) day.focus();
    options.onPick(formatYmd(d));
  };
  paintMonth(element, state, pick);
  container?.appendChild(element);
  return {
    element,
    setValue(value: string) {
      const d = parseYmd(value);
      if (!d) return;
      state.value = d;
      state.cursor = d;
      paintMonth(element, state, pick);
    },
  };
}

function today(): Ymd {
  const n = new Date();
  return { y: n.getFullYear(), m: n.getMonth(), d: n.getDate() };
}

// ─── TimeField ───────────────────────────────────────────────────────────────

/** Every 15 minutes of a day, as HH:MM. */
export const TIME_STEPS: readonly string[] = Array.from({ length: 96 }, (_, i) =>
  `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);

/** The list step nearest a time (the one at or just before it). */
export function nearestStep(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return Math.max(0, Math.min(95, h * 4 + Math.floor(m / 15)));
}

export class TimeField extends PickerField {
  private _value: string;

  constructor(container: HTMLElement | null, options: { value: string; ariaLabel: string }) {
    super(container, options.ariaLabel, 'clock', 'listbox');
    this._value = parseTime(options.value) ?? '09:00';
    this._show(timeWords(this._value));
  }

  get value(): string { return this._value; }
  set value(v: string) {
    const t = parseTime(v);
    if (!t) return;
    this._value = t;
    this._show(timeWords(t));
  }

  private _pick(t: string): void {
    const changed = t !== this._value;
    this.value = t;
    this.close(true);
    if (changed) this._onDidChange.fire(this._value);
  }

  protected _build(popup: HTMLElement): HTMLElement | null {
    popup.classList.add('px-timepicker');
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'px-timepicker__input';
    input.placeholder = 'Type a time, like 2:30 pm';
    input.setAttribute('aria-label', `Type ${this._label.toLowerCase()}`);
    const list = document.createElement('div');
    list.className = 'px-timepicker__list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', this._label);
    list.id = `px-timepicker-${Math.random().toString(36).slice(2)}`;
    input.setAttribute('aria-controls', list.id);
    let active = nearestStep(this._value);
    const options = TIME_STEPS.map((t, i) => {
      const o = document.createElement('div');
      o.className = 'px-timepicker__option';
      o.setAttribute('role', 'option');
      o.id = `${list.id}-${i}`;
      o.textContent = timeWords(t);
      o.setAttribute('aria-selected', String(t === this._value));
      o.addEventListener('click', () => this._pick(t));
      list.appendChild(o);
      return o;
    });
    const setActive = (i: number): void => {
      options[active]?.classList.remove('px-timepicker__option--active');
      active = Math.max(0, Math.min(options.length - 1, i));
      options[active].classList.add('px-timepicker__option--active');
      input.setAttribute('aria-activedescendant', options[active].id);
      options[active].scrollIntoView?.({ block: 'nearest' });
    };
    input.addEventListener('input', () => {
      const t = parseTime(input.value);
      if (t) setActive(nearestStep(t));
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActive(active + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        this._pick(parseTime(input.value) ?? TIME_STEPS[active]);
      }
    });
    popup.append(input, list);
    // Open on the current time, a few rows from the top.
    setActive(active);
    list.scrollTop = Math.max(0, options[active].offsetTop - list.clientHeight / 3);
    return input;
  }
}
