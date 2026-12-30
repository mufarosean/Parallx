// mathRender.ts — drawing a formula, and saying plainly why one cannot be drawn
//
// The page, the formula editor and its list of completions draw through here,
// so a formula that cannot be drawn never shows the renderer's red source: the
// caller keeps what it had and says the reason in words.

import katex from 'katex';
import { createBlock } from '../../../ui/kit.js';

/** Draw `latex` in `target`. False when it cannot be drawn; `target` is then as it was. */
export function drawMath(target: HTMLElement, latex: string, display: boolean): boolean {
  const next = createBlock(null, 'span');
  try {
    katex.render(latex, next, { displayMode: display, throwOnError: true, strict: false });
  } catch {
    return false;
  }
  target.replaceChildren(...next.childNodes);
  return true;
}

/** What is wrong with this LaTeX, as one plain sentence; null when it can be drawn. */
export function mathProblem(latex: string): string | null {
  try {
    katex.renderToString(latex, { throwOnError: true, strict: false });
    return null;
  } catch (err) {
    const said = err instanceof Error ? err.message : String(err);
    const unknown = /Undefined control sequence: (\\[a-zA-Z]+|\\.)/.exec(said)?.[1];
    if (unknown) return `${unknown} is not a command this can draw.`;
    if (/Double (sub|super)script/.test(said)) return 'One symbol has two of the same index.';
    if (/Expected '\\right'|\\right/.test(said)) return 'A bracket is still open.';
    if (/Expected '}'|Unexpected end|got 'EOF'/.test(said)) return 'A brace is still open.';
    return 'This is not a whole formula yet.';
  }
}

// ── Formulas wider than their place ─────────────────────────────────────────

/** Below this share of its size a formula is no longer easy to read: it scrolls instead. */
const SMALLEST = 0.72;

/**
 * Make the drawn formula fit `box`: it shrinks, down to a readable size, and
 * past that scrolls inside its own box. The size goes in a custom property so
 * the printed page, which has its own width, is not given the screen's.
 */
export function fitMath(box: HTMLElement, content: () => number): void {
  box.style.removeProperty('--canvas-math-fit');
  box.classList.remove('canvas-math-scrolls');
  const room = box.clientWidth;
  const wants = content();
  if (!room || wants <= room + 1) return;
  // A little less than fits: a mark over the first letter reaches past its own width.
  const share = Math.max(SMALLEST, Math.floor((room / wants) * 100 - 1) / 100);
  box.style.setProperty('--canvas-math-fit', String(share));
  box.classList.toggle('canvas-math-scrolls', wants * share > room + 1);
}

/** Run `fit` when `box` changes width and once the math fonts are here. Returns what stops it. */
export function watchWidth(box: HTMLElement, fit: () => void): () => void {
  let stopped = false; let last = -1;
  const again = (): void => { if (!stopped) fit(); };
  void document.fonts?.ready?.then(again);
  document.fonts?.addEventListener?.('loadingdone', again);
  const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    if (box.clientWidth === last) return;
    last = box.clientWidth;
    again();
  });
  seen?.observe(box);
  return () => { stopped = true; seen?.disconnect(); document.fonts?.removeEventListener?.('loadingdone', again); };
}
