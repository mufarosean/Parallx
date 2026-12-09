// notificationCenter.ts — the notifications panel the activity bar's bell
// opens: what the app and its tools have said this session, newest first,
// split into New (since the panel was last opened) and Earlier, each with
// who said it and when, and dismissable one by one or all at once.
//
// The notification service keeps the history; this keeps when each arrived
// (it listens from boot) and when the panel was last opened, which is what
// "unread" means. Above them, what tools keep waiting on an answer
// (notificationFeeds.ts): those count in the bell until they are answered.

import { Disposable } from '../platform/lifecycle.js';
import { Emitter, type Event } from '../platform/events.js';
import { $, attachPopupDismiss, layoutPopup } from '../ui/dom.js';
import { createButton, createEmptyState, createIconButton, createInput, createRow, createSectionLabel, createSurface } from '../ui/kit.js';
import { formatRelativeTime } from '../ui/relativeTime.js';
import type { INotification, NotificationService } from '../api/notificationService.js';
import type { IWaitingEntry } from '../api/notificationFeeds.js';


export class NotificationCenter extends Disposable {
  private readonly _arrived = new Map<string, number>();
  private readonly _dismissed = new Set<string>();
  private _lastOpenedAt = 0;
  private _panel: HTMLElement | null = null;
  private _anchor: HTMLElement | null = null;
  private _detach: (() => void) | null = null;
  private _waiting: IWaitingEntry[] = [];
  private _waitingShape = '';
  private _reading = 0;
  /** What he has typed in a reply box and not sent, kept while the panel redraws. */
  private readonly _drafts = new Map<string, string>();
  private readonly _sending = new Set<string>();

  private readonly _onDidChangeUnread = this._register(new Emitter<number>());
  /** The number of notifications that arrived since the panel was last opened. */
  readonly onDidChangeUnread: Event<number> = this._onDidChangeUnread.event;

  constructor(
    private readonly _service: NotificationService,
    /** A tool's name as the user knows it, from the id a notification carries. */
    private readonly _toolName: (toolId: string) => string | undefined,
  ) {
    super();
    this._register(_service.onDidShowNotification((n) => {
      this._arrived.set(n.id, Date.now());
      this._onDidChangeUnread.fire(this.unread);
      if (this._panel) this._render();
    }));
    this._register(_service.feeds.onDidChange(() => { void this._readWaiting(); }));
    void this._readWaiting();
  }

  /** What tools keep waiting on an answer, newest first. */
  get waiting(): readonly IWaitingEntry[] { return this._waiting; }

  private async _readWaiting(): Promise<void> {
    const n = ++this._reading;
    const list = await this._service.feeds.waiting();
    if (n !== this._reading) return;
    // A tool's lists change often (a run starts, a check ends): redraw only when what waits changed.
    const shape = JSON.stringify(list.map((w) => [w.key, w.notice.message, w.notice.severity, !!w.notice.reply, w.notice.actions?.map((a) => a.title)]));
    this._waiting = list;
    if (shape === this._waitingShape) return;
    this._waitingShape = shape;
    for (const key of [...this._drafts.keys()]) if (!list.some((w) => w.key === key)) this._drafts.delete(key);
    this._onDidChangeUnread.fire(this.unread);
    if (this._panel) this._render();
  }

  get isOpen(): boolean { return !!this._panel; }

  /** New since the panel was last opened, and everything still waiting on an answer. */
  get unread(): number {
    const fresh = this._panel ? 0 : this._visible().filter((n) => (this._arrived.get(n.id) ?? 0) > this._lastOpenedAt).length;
    return fresh + this._waiting.length;
  }

  private _visible(): readonly INotification[] {
    return this._service.history.filter((n) => !this._dismissed.has(n.id));
  }

  /** Open beside `anchor` (the bell), or close if open. */
  toggle(anchor: HTMLElement | null): void {
    if (this._panel) { this.hide(); return; }
    this._anchor = anchor;
    const panel = $('div.parallx-notification-center');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Notifications');
    panel.tabIndex = -1;
    createSurface(panel, { id: 'notificationCenter', owner: 'core', label: 'Notifications' });
    this._panel = panel;
    document.body.appendChild(panel);
    this._render();
    const at = anchor?.getBoundingClientRect();
    // Under the bell in the title bar; without one, the top right corner.
    if (at && (at.width || at.height)) layoutPopup(panel, at, { position: 'below', gap: 6 });
    else layoutPopup(panel, { x: window.innerWidth - panel.offsetWidth - 12, y: 36 });
    this._detach = attachPopupDismiss(anchor ? [panel, anchor] : [panel], () => this.hide());
    panel.focus();
    anchor?.classList.add('active');
    // Opened is seen: the badge keeps only what waits; New stays marked until it closes.
    this._onDidChangeUnread.fire(this.unread);
  }

  hide(): void {
    if (!this._panel) return;
    const hadFocus = this._panel.contains(document.activeElement);
    this._panel.remove();
    this._panel = null;
    this._detach?.();
    this._detach = null;
    // What was new has been seen.
    this._lastOpenedAt = Date.now();
    this._onDidChangeUnread.fire(this.unread);
    this._anchor?.classList.remove('active');
    if (hadFocus) this._anchor?.focus();
  }

  private _render(): void {
    const panel = this._panel;
    if (!panel) return;
    // Where the keys were, so a redraw (an item answered, a new one come) keeps them in the panel.
    const focused = document.activeElement as HTMLElement | null;
    const hadFocus = !!focused && panel.contains(focused);
    const typing = focused?.closest<HTMLElement>('[data-waiting]')?.dataset.waiting;
    const at = typing ? [...panel.querySelectorAll<HTMLElement>('[data-waiting]')].findIndex((r) => r.dataset.waiting === typing) : -1;
    const was = focused?.tagName === 'INPUT' ? null : focused?.textContent;
    panel.replaceChildren();
    const items = this._visible();

    const header = $('div.parallx-notification-center-header');
    const title = $('span.parallx-notification-center-title');
    title.textContent = 'Notifications';
    header.appendChild(title);
    if (items.length > 0) {
      createButton(header, {
        id: 'notificationCenter.clearAll', label: 'Clear All', icon: 'check-check', kind: 'ghost', size: 'sm', title: 'Clear every notification.',
        onClick: () => { for (const n of items) this._dismissed.add(n.id); this._service.dismissAll(); this._render(); this._onDidChangeUnread.fire(this.unread); },
      });
    }
    panel.appendChild(header);

    const list = $('div.parallx-notification-center-list');
    panel.appendChild(list);
    if (items.length === 0 && this._waiting.length === 0) {
      createEmptyState(list, { icon: 'check-circle', headline: "You're all caught up", hint: 'What the app and your tools tell you shows here.' });
      if (hadFocus) panel.focus();
      return;
    }
    if (this._waiting.length > 0) {
      createSectionLabel(list, 'Waiting on you').classList.add('parallx-notification-center-group');
      for (const w of this._waiting) list.appendChild(this._renderWaiting(w));
      const rows = [...list.querySelectorAll<HTMLElement>('[data-waiting]')];
      const same = typing ? rows.find((r) => r.dataset.waiting === typing) : undefined;
      // The same row's box; else the row that took the answered one's place, or the last one.
      const row = same ?? (at >= 0 ? rows[Math.min(at, rows.length - 1)] : undefined);
      const own = same && (was === null ? same.querySelector<HTMLElement>('input') : [...same.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === was));
      const target = own || row?.querySelector<HTMLElement>('input, button');
      if (typing) target?.focus();
    }
    if (hadFocus && !panel.contains(document.activeElement)) panel.focus();
    let group = '';
    for (const n of items) {
      const arrived = this._arrived.get(n.id);
      const g = (arrived ?? 0) > this._lastOpenedAt ? 'New' : 'Earlier';
      if (g !== group) { group = g; createSectionLabel(list, g).classList.add('parallx-notification-center-group'); }
      list.appendChild(this._renderRow(n, arrived));
    }
  }

  /** The words and who said them when: the kit's row, styled as a notice. */
  private _text(row: HTMLElement, message: string, meta: string): void {
    const text = createRow(row, { name: message, detail: meta });
    text.classList.add('parallx-notification-center-body');
    text.querySelector('.px-row__name')?.classList.add('parallx-notification-center-message');
    text.querySelector('.px-row__detail')?.classList.add('parallx-notification-center-meta');
  }

  private _renderRow(n: INotification, arrived: number | undefined): HTMLElement {
    const row = $('div.parallx-notification-center-item');
    row.dataset.severity = n.severity;
    // The kind is one pigment dot, drawn by the stylesheet from data-severity (as on the notice itself).
    this._text(row, n.message, [n.source ? (this._toolName(n.source) ?? n.source) : 'Parallx', arrived ? formatRelativeTime(arrived, 'long') : null].filter(Boolean).join(' · '));
    createIconButton(row, {
      id: `notificationCenter.dismiss.${n.id}`, icon: 'close', size: 'sm', title: 'Dismiss',
      onClick: () => { this._dismissed.add(n.id); this._render(); this._onDidChangeUnread.fire(this.unread); },
    }).classList.add('parallx-notification-center-dismiss');
    return row;
  }

  /** Send what he typed in a waiting item's box (notificationCenter.reply). */
  async reply(key: string): Promise<void> {
    const w = this._waiting.find((e) => e.key === key);
    const words = (this._drafts.get(key) ?? '').trim();
    if (!w?.feed.reply || !words || this._sending.has(key)) return;
    this._drafts.delete(key);
    await this._settle(key, () => w.feed.reply!(w.notice.id, words));
  }

  /** Answer a waiting item with one of its buttons (notificationCenter.answer). */
  async answer(key: string, actionId: string): Promise<void> {
    const w = this._waiting.find((e) => e.key === key);
    if (!w?.feed.act || this._sending.has(key)) return;
    await this._settle(key, () => w.feed.act!(w.notice.id, actionId));
  }

  private async _settle(key: string, work: () => void | Promise<void>): Promise<void> {
    this._sending.add(key);
    const row = this._panel ? [...this._panel.querySelectorAll<HTMLElement>('[data-waiting]')].find((r) => r.dataset.waiting === key) : undefined;
    row?.setAttribute('aria-busy', 'true');
    try { await work(); } catch (err) {
      void this._service.error(`It could not be answered: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this._sending.delete(key);
      row?.removeAttribute('aria-busy');
      void this._readWaiting();
    }
  }

  private _renderWaiting(w: IWaitingEntry): HTMLElement {
    const { feed, notice } = w;
    const row = $('div.parallx-notification-center-item.parallx-notification-center-waiting');
    row.dataset.severity = notice.severity ?? 'information';
    row.dataset.waiting = w.key;
    this._text(row, notice.message, [feed.source ? (this._toolName(feed.source) ?? feed.source) : 'Parallx', formatRelativeTime(notice.ts, 'long')].join(' · '));
    // A group named by its words, so a screen reader says which notice Not Now or Reply answers.
    const words = row.querySelector<HTMLElement>('.px-row__name');
    if (words) { words.id = `notificationCenter.words.${w.key}`; row.setAttribute('role', 'group'); row.setAttribute('aria-labelledby', words.id); }
    const answer = row.querySelector<HTMLElement>('.px-row__text')!;
    if (notice.reply && feed.reply) {
      const input = createInput(answer, {
        id: `notificationCenter.reply.${w.key}`, label: `Reply to: ${notice.message}`, placeholder: notice.reply.placeholder ?? 'Your answer',
        value: this._drafts.get(w.key) ?? '', onSubmit: () => { void this.reply(w.key); },
      });
      input.element.classList.add('parallx-notification-center-reply');
      input.element.addEventListener('input', () => this._drafts.set(w.key, input.value));
    }
    const buttons = [
      ...(notice.reply && feed.reply ? [{ label: 'Reply', icon: 'send', title: 'Send your answer.', command: 'notificationCenter.reply', args: [w.key] }] : []),
      ...(feed.act ? (notice.actions ?? []).map((a) => ({ label: a.title, icon: a.icon ?? 'check', title: a.title, command: 'notificationCenter.answer', args: [w.key, a.id] })) : []),
    ];
    buttons.forEach((b, i) => {
      createButton(answer, { id: `notificationCenter.${b.command === 'notificationCenter.reply' ? 'send' : `act.${b.args[1]}`}.${w.key}`, label: b.label, icon: b.icon, kind: i === 0 ? 'primary' : 'ghost', size: 'sm', title: b.title, command: b.command, args: b.args })
        .classList.add('parallx-notification-center-answer');
    });
    return row;
  }

  override dispose(): void {
    this.hide();
    super.dispose();
  }
}
