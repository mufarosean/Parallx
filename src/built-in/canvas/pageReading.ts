// pageReading.ts — a page looked at and not changed is recorded as read
//
// Opening a page says little and editing it is something else. While a page
// is on screen this keeps how far down it was seen and for how long; when it
// leaves the screen, one line says so.

import type { IDisposable } from '../../platform/lifecycle.js';

/** A glance shorter than this, with no scrolling, is not reading. */
const GLANCE_MS = 15_000;
/** Time with no scroll, key, press or pointer movement beyond this is not counted: the person is away. */
const AWAY_MS = 120_000;

/** "to the end, 2 min", "the first 40%, 30 s"; null for a glance. */
export function readingText(seen: number, ms: number, scrolled: boolean): string | null {
  if (!scrolled && ms < GLANCE_MS) return null;
  const share = seen >= 0.97 ? 'to the end' : `the first ${Math.max(5, Math.round(seen * 20) * 5)}%`;
  const time = ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`;
  return `${share}, ${time}`;
}

export function watchReading(scroller: HTMLElement, note: (detail: string) => void, now: () => number = Date.now): IDisposable {
  let on = false, since = 0, spent = 0, last = 0, seen = 0, scrolled = false;
  const look = (): void => { if (scroller.scrollHeight > 0) seen = Math.max(seen, Math.min(1, (scroller.scrollTop + scroller.clientHeight) / scroller.scrollHeight)); };
  const settle = (): void => { if (on) { spent += Math.max(0, Math.min(now(), last + AWAY_MS) - since); since = now(); } };
  const alive = (): void => { if (!on) return; if (now() - last > AWAY_MS) { settle(); since = now(); } last = now(); };
  const show = (): void => { if (on) return; on = true; since = last = now(); look(); };
  const leave = (): void => {
    if (!on) return;
    settle(); on = false;
    const text = readingText(seen, spent, scrolled);
    spent = 0; seen = 0; scrolled = false;
    if (text) note(text);
  };
  const onScroll = (): void => { if (on && scroller.scrollTop > 0) { scrolled = true; look(); alive(); } };
  const observer = new IntersectionObserver((entries) => { if (entries[entries.length - 1]!.isIntersecting && !document.hidden) show(); else leave(); });
  const onHidden = (): void => { if (document.hidden) leave(); else if (scroller.offsetParent) show(); };
  observer.observe(scroller);
  scroller.addEventListener('scroll', onScroll, { passive: true });
  for (const e of ['keydown', 'pointerdown', 'pointermove'] as const) scroller.addEventListener(e, alive, { passive: true });
  document.addEventListener('visibilitychange', onHidden);
  return { dispose() {
    leave(); observer.disconnect(); scroller.removeEventListener('scroll', onScroll);
    for (const e of ['keydown', 'pointerdown', 'pointermove'] as const) scroller.removeEventListener(e, alive);
    document.removeEventListener('visibilitychange', onHidden);
  } };
}
