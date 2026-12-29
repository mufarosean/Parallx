// pageEditSignals.ts — the heartbeat notices work on pages, not only files.
//
// The heartbeat's interval review runs only when something happened, and
// what counted was file changes (source and text files), index completion,
// workspace changes and tools' signals. Canvas signalled a page's creation
// and nothing more, so a day spent writing pages never woke a review. Each
// page the user edits now sends one "edited page" signal, at most once per
// page every ten minutes (a typing session is one signal, not one per save).
// Only the user's real edits count (onDidEditPage): not a save the editor
// makes for itself, nor what the AI wrote. They are ongoing work, not a
// gesture: habit detection does not learn them (habit: false).
//
// The activity journal gets every real edit from the same event, with who
// made it and how much changed.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { PageEditEvent } from './canvasTypes.js';
import { addChanges, editChangeText, type PageEditChange } from './pageEditChange.js';
import { COALESCE_WINDOW_MS, type IActivityJournalService } from '../../services/activityJournalService.js';

/** One signal per page per this long. */
export const PAGE_EDIT_SIGNAL_GAP_MS = 10 * 60_000;

/** The signal for an edit, or null while the page signalled within the gap. */
export function pageEditSignal(last: Map<string, number>, pageId: string, title: string | undefined, now: number): Record<string, unknown> | null {
  const prev = last.get(pageId);
  if (prev !== undefined && now - prev < PAGE_EDIT_SIGNAL_GAP_MS) return null;
  last.set(pageId, now);
  if (last.size > 500) last.delete(last.keys().next().value as string); // the oldest goes; it would signal again
  return { source: 'canvas', kind: 'page-edited', title: `edited page "${title?.trim() || 'Untitled'}"`, severity: 'info', actor: 'user', habit: false };
}

export function registerPageEditSignals(
  onDidEditPage: (listener: (e: PageEditEvent) => void) => IDisposable,
  signal: (payload: Record<string, unknown>) => void,
  now: () => number = Date.now,
): IDisposable {
  const last = new Map<string, number>();
  return onDidEditPage(({ pageId, page, by }) => {
    if (by !== 'user') return;
    const payload = pageEditSignal(last, pageId, page?.title, now());
    if (payload) signal(payload);
  });
}

/** Every real edit of a page, in the journal: whose it was and how much changed. `ref` tells two pages of one title apart. */
export function registerPageEditJournal(onDidEditPage: (listener: (e: PageEditEvent) => void) => IDisposable, journal: IActivityJournalService): IDisposable {
  // The journal folds what follows within its window into one line; that line says the sum.
  let sum: { key: string; at: number; change: PageEditChange } | null = null;
  return onDidEditPage(({ pageId, page, by, change }) => {
    const key = `${by}:${pageId}`, at = Date.now();
    sum = { key, at, change: sum && sum.key === key && at - sum.at < COALESCE_WINDOW_MS ? addChanges(sum.change, change) : change };
    journal.note({ actor: by, source: 'canvas', verb: 'edited', object: `page "${page.title?.trim() || 'Untitled'}"`, detail: editChangeText(sum.change), ref: `page:${pageId}` });
  });
}
