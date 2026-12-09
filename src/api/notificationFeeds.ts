// notificationFeeds.ts — what a tool keeps in the bell until it is answered.
//
// The bell's own notifications are what was said this session. A feed is a
// tool's list of things that wait on the user (a question, something it
// offers to do): the tool keeps them in its own store, so they outlive a
// restart, and they leave the bell when the tool says they are answered.
// The bell shows each with a reply box or buttons and hands the answer back
// to the tool. The core names no tool. Today only the core registers one
// (the companion, companionBell.ts); a feed's items go when it is disposed.
// Extensions cannot reach it yet: that needs an api.window entry.

import { type IDisposable } from '../platform/lifecycle.js';
import { Emitter, type Event } from '../platform/events.js';

/** One thing a tool keeps in the bell until the user answers it. */
export interface IWaitingNotice {
  /** Unique within its feed. */
  readonly id: string;
  readonly message: string;
  /** When it was raised (ms). */
  readonly ts: number;
  readonly severity?: 'information' | 'warning' | 'error';
  /** Shown as a reply box: the user's words go to the feed's `reply`. */
  readonly reply?: { readonly placeholder?: string };
  /** Buttons: the picked id goes to the feed's `act`. The first is the main one. */
  readonly actions?: readonly { readonly id: string; readonly title: string; readonly icon?: string }[];
}

export interface INotificationFeed {
  /** The tool's id, so the bell can say who is asking. */
  readonly source?: string;
  list(): readonly IWaitingNotice[] | Promise<readonly IWaitingNotice[]>;
  readonly onDidChange: Event<void>;
  act?(noticeId: string, actionId: string): void | Promise<void>;
  reply?(noticeId: string, text: string): void | Promise<void>;
}

/** A waiting notice and the feed it came from. */
export interface IWaitingEntry {
  readonly key: string;
  readonly feed: INotificationFeed;
  readonly notice: IWaitingNotice;
}

export class NotificationFeeds {
  private readonly _feeds = new Map<number, { feed: INotificationFeed; sub: IDisposable }>();
  private _next = 1;
  private readonly _onDidChange = new Emitter<void>();
  /** A feed came, went, or changed what it holds. */
  readonly onDidChange: Event<void> = this._onDidChange.event;

  register(feed: INotificationFeed): IDisposable {
    const n = this._next++;
    const sub = feed.onDidChange(() => this._onDidChange.fire());
    this._feeds.set(n, { feed, sub });
    this._onDidChange.fire();
    return {
      dispose: () => {
        const had = this._feeds.get(n);
        if (!had) return;
        had.sub.dispose();
        this._feeds.delete(n);
        this._onDidChange.fire();
      },
    };
  }

  /** Every waiting notice, newest first. A feed that cannot say is left out. */
  async waiting(): Promise<IWaitingEntry[]> {
    const out: IWaitingEntry[] = [];
    for (const [n, { feed }] of this._feeds) {
      try {
        for (const notice of await feed.list()) out.push({ key: `${n}:${notice.id}`, feed, notice });
      } catch { /* a feed that cannot list is skipped this time */ }
    }
    return out.sort((a, b) => b.notice.ts - a.notice.ts);
  }

  dispose(): void {
    for (const { sub } of this._feeds.values()) sub.dispose();
    this._feeds.clear();
    this._onDidChange.dispose();
  }
}
