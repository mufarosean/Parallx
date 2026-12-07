// pdfPosition.ts — the PDF viewer's position, told to the open editors
//
// The viewer hears every page change ('pagechanging'), many a second while
// the wheel turns. Whoever lists open editors needs only where the reader
// is, so the position is told at once, then at most once an interval, and
// the last page seen is always told in the end.

/** Tell `set` the page reached: the first at once, then at most every `ms`, always ending on the latest. Disposed, it tells nothing more. */
export function createPositionReporter(set: (position: { page: number; pages: number }) => void, ms = 250): ((page: number, pages: number) => void) & { dispose(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: { page: number; pages: number } | undefined;
  let disposed = false;
  const tell = (p: { page: number; pages: number }): void => {
    try { set(p); } catch { /* the listener's own */ }
  };
  const release = (): void => {
    timer = undefined;
    if (!waiting || disposed) return;
    const p = waiting;
    waiting = undefined;
    tell(p);
    timer = setTimeout(release, ms);
  };
  const report = ((page: number, pages: number) => {
    if (disposed) return;
    const p = { page, pages };
    if (timer === undefined) { tell(p); timer = setTimeout(release, ms); return; }
    waiting = p;
  }) as ((page: number, pages: number) => void) & { dispose(): void };
  report.dispose = () => {
    disposed = true;
    waiting = undefined;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return report;
}
