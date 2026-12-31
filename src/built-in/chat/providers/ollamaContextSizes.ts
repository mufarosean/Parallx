// ollamaContextSizes.ts: the size a model runs at when nobody picked one.
//
// One answer, read by the request sent to Ollama, the turn's token budget
// and the context meter alike, so the meter never names a size the model
// was not given. In order: the size it is loaded at (another size would
// make Ollama load it again), the largest size known to fit on this card,
// and its own length capped at AUTO_MAX_CONTEXT. A size once picked is not
// a default: it may have been a small one for a quick task, or too large.
//
// "Known to fit" is learned from real loads, the user's own picks included,
// and never guessed: a load counts when Ollama says it is all on the card
// AND the card still has room. The second half matters because Windows can
// move a model off a full card without Ollama noticing (a 31B model at 128K
// was reported on the card and wrote 4 tokens a second).

import { Emitter, type Event } from '../../../platform/events.js';
import { Disposable } from '../../../platform/lifecycle.js';

/** Where a model never run before starts. */
export const AUTO_MAX_CONTEXT = 65_536;
/** A size under this was named by a short task, not chosen to run a model at. */
const SMALLEST_KEPT_SIZE = 8_192;
/** Free memory a loaded model must leave on the card for its size to count as fitting. */
export const CARD_ROOM_MIB = 768;

/** The graphics card's memory now, in MiB; undefined when it cannot be read. */
export type CardReader = () => Promise<{ readonly freeMiB: number } | undefined>;

export class OllamaContextSizes extends Disposable {
  private readonly _lastNamed = new Map<string, number>();
  private readonly _fits = new Map<string, number>();
  private readonly _looked = new Set<string>();
  private _readCard: CardReader | undefined;
  private readonly _onDidLearnFit = this._register(new Emitter<{ readonly modelId: string; readonly numCtx: number }>());
  readonly onDidLearnFit: Event<{ readonly modelId: string; readonly numCtx: number }> = this._onDidLearnFit.event;

  setCardReader(read: CardReader): void { this._readCard = read; }

  /** Fits learned in earlier sessions. */
  restoreFits(fits: Readonly<Record<string, number>>): void {
    for (const [modelId, numCtx] of Object.entries(fits)) if (modelId && numCtx > 0) this._fits.set(modelId, Math.floor(numCtx));
  }
  /** Sizes last named in earlier sessions. */
  restoreNamed(sizes: Readonly<Record<string, number>>): void {
    for (const [modelId, numCtx] of Object.entries(sizes)) if (modelId && !this._lastNamed.has(modelId)) this.noteNamed(modelId, Math.floor(numCtx));
  }

  noteNamed(modelId: string, numCtx: number): void { if (numCtx >= SMALLEST_KEPT_SIZE) this._lastNamed.set(modelId, numCtx); }
  hasFit(modelId: string): boolean { return this._fits.has(modelId); }
  learnFit(modelId: string, numCtx: number): void {
    this._fits.set(modelId, numCtx);
    this._onDidLearnFit.fire({ modelId, numCtx });
  }

  /** The size `modelId` runs at with none picked; 0 when nothing is known of it yet. */
  sizeFor(modelId: string, loadedAt: number, ownLength: number | undefined): number {
    return loadedAt || this._fits.get(modelId) || Math.min(ownLength ?? 0, AUTO_MAX_CONTEXT);
  }

  /** The size for a request that names none: with nothing seen loaded yet, the size named a moment ago, so it does not make the model load again. Never 0. */
  sizeForUnnamed(modelId: string, loadedAt: number, ownLength: number | undefined): number {
    return loadedAt || this._fits.get(modelId) || this._lastNamed.get(modelId) || Math.min(ownLength || AUTO_MAX_CONTEXT, AUTO_MAX_CONTEXT);
  }

  /** What watching a load the app sized found (ollamaContextFit.ts). A large size Ollama calls "on the card" is left to noteLoad, which reads the card. */
  noteWatched(modelId: string, tried: number, fit: number): void {
    if (fit < tried || fit <= AUTO_MAX_CONTEXT) this.learnFit(modelId, fit);
  }

  /** A model is loaded: learn from it whether its size fits this card. Each load is looked at once. */
  async noteLoad(load: { readonly modelId: string; readonly where: 'gpu' | 'partial' | 'cpu'; readonly contextLength?: number }): Promise<void> {
    const { modelId, where, contextLength: size = 0 } = load;
    const fit = this._fits.get(modelId) ?? 0;
    if (where !== 'gpu') {
      // A size that fitted before no longer does: start again from the safe one.
      if (size > AUTO_MAX_CONTEXT && size <= fit) this.learnFit(modelId, AUTO_MAX_CONTEXT);
      return;
    }
    const key = `${modelId}@${size}`;
    if (size <= Math.max(fit, AUTO_MAX_CONTEXT) || !this._readCard || this._looked.has(key)) return;
    this._looked.add(key);
    const card = await this._readCard().catch(() => undefined);
    if (card && card.freeMiB >= CARD_ROOM_MIB && size > (this._fits.get(modelId) ?? 0)) this.learnFit(modelId, size);
  }
}
