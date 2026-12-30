// spellingWords.ts — the words a person saved to the dictionary, in the window.
//
// The list itself is Chromium's (electron/spelling.cjs); this holds the copy
// the window works from, so the menu, the Settings page and the checkers see
// one list and hear of each change. Read the first time something asks.

import { Emitter, type Event } from '../../platform/events.js';

interface SpellingBridge {
  listWords(): Promise<string[]>;
  addWord(word: string): Promise<boolean>;
  removeWord(word: string): Promise<boolean>;
}

const bridgeOf = (): SpellingBridge | undefined =>
  (globalThis as { parallxElectron?: { spelling?: SpellingBridge } }).parallxElectron?.spelling;

export class SpellingWords {
  private _words: Set<string> | undefined;
  private _loading: Promise<ReadonlySet<string>> | undefined;
  private readonly _onDidChange = new Emitter<void>();
  readonly onDidChange: Event<void> = this._onDidChange.event;

  constructor(private readonly _bridge: () => SpellingBridge | undefined = bridgeOf) {}

  /** The words, once read. */
  load(): Promise<ReadonlySet<string>> {
    if (this._words) return Promise.resolve(this._words);
    return this._loading ??= (async () => {
      const list = await this._bridge()?.listWords().catch(() => []) ?? [];
      this._words = new Set(list);
      this._loading = undefined;
      return this._words;
    })();
  }

  /** In order, as a dictionary has them. */
  async sorted(): Promise<string[]> {
    return [...await this.load()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }

  /** Is this exact word saved? False until the list has been read (`load`). */
  has(word: string): boolean { return this._words?.has(word) ?? false; }

  /** Saves a word; false when it is not one word, or could not be saved. */
  async add(word: string): Promise<boolean> {
    const clean = word.trim();
    const words = await this.load() as Set<string>;
    if (words.has(clean)) return true;
    if (!clean || /\s/.test(clean) || !(await this._bridge()?.addWord(clean))) return false;
    words.add(clean);
    this._onDidChange.fire();
    return true;
  }

  async remove(word: string): Promise<boolean> {
    const words = await this.load() as Set<string>;
    if (!words.has(word) || !(await this._bridge()?.removeWord(word))) return false;
    words.delete(word);
    this._onDidChange.fire();
    return true;
  }

  /** Changes a saved word's spelling: the new one is saved before the old one goes. */
  async change(from: string, to: string): Promise<boolean> {
    if (from === to.trim()) return true;
    return await this.add(to) && await this.remove(from);
  }
}

/** The window's one list. */
export const spellingWords = new SpellingWords();
