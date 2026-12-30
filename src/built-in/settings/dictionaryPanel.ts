// dictionaryPanel.ts — the dictionary in Settings: the words a person saved.
//
// One field finds a word and, when it is not there, adds it. The list is
// plain words: pressing one edits it where it stands, and Remove shows on the
// row pointed at or focused. A word one slip from a common one carries that
// word beside it, quietly; pressing it corrects the entry. Under the words,
// only when there are any, the grammar rules turned off, with the way back.
//
// The words are Chromium's own list (services/writing/spellingWords.ts), so
// the page, the right-click menu and the checker never differ.

import { createBlock, createSection, createSurface, declareControl, showUndoToast } from '../../ui/kit.js';
import { InputBox } from '../../ui/inputBox.js';
import { addDisposableListener } from '../../ui/dom.js';
import { Disposable, DisposableStore, type IDisposable } from '../../platform/lifecycle.js';
import type { ISettingsPanel } from '../../services/settingsPanelRegistry.js';
import { spellingWords, type SpellingWords } from '../../services/writing/spellingWords.js';
import { fullChecker, type FullProgress } from '../../services/writing/fullChecker.js';
import { grammarChecker } from '../../services/writing/grammarChecker.js';
import { onDidChangeWritingSettings, rulesTurnedOff, turnRuleOn } from '../../services/writing/writingSettings.js';
import './dictionaryPanel.css';

export const DICTIONARY_PANEL_ID = 'dictionary';

/** Rows drawn at once; finding narrows the rest. */
const SHOWN = 400;

/** The words that match what is typed, those that begin with it first. */
export function findWords(words: readonly string[], typed: string): string[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [...words];
  const starts = words.filter((w) => w.toLowerCase().startsWith(q));
  return [...starts, ...words.filter((w) => !w.toLowerCase().startsWith(q) && w.toLowerCase().includes(q))];
}

export type MeantOf = (words: readonly string[]) => Promise<readonly (string | null)[]>;

class DictionaryPanel extends Disposable {
  private readonly _root: HTMLElement;
  private readonly _field: InputBox;
  private readonly _list: HTMLElement;
  private readonly _fuller: HTMLElement;
  private readonly _rules: HTMLElement;
  /** The controls of the rows now drawn. */
  private readonly _rows = this._register(new DisposableStore());
  private readonly _ruleRows = this._register(new DisposableStore());
  private readonly _fullRow = this._register(new DisposableStore());
  /** Word → the common word it is one slip from; null once looked up and none. */
  private readonly _meant = new Map<string, string | null>();
  private _editing = false;

  constructor(container: HTMLElement, private readonly _words: SpellingWords, private readonly _meantOf: MeantOf) {
    super();
    this._root = createBlock(container, 'div', { className: 'dictionary' });
    this._field = this._register(new InputBox(this._root, { placeholder: 'Find or add a word', ariaLabel: 'Find or add a word' }));
    this._register(declareControl(this._field.element, { id: 'settings.dictionary.word', label: 'Find or add a word', kind: 'input', state: () => ({ kind: 'value', value: this._field.value }) }));
    this._register(this._field.onDidChange(() => void this._draw()));
    this._register(this._field.onDidSubmit((v) => void this._add(v)));
    this._list = createBlock(this._root, 'ul', { className: 'dictionary__list', attrs: { 'aria-label': 'Saved words' } });
    this._fuller = createBlock(this._root, 'div', { className: 'dictionary__fuller' });
    this._rules = createBlock(this._root, 'div', { className: 'dictionary__rules' });
    this._register(_words.onDidChange(() => { if (!this._editing) void this._draw(); }));
    this._register(onDidChangeWritingSettings(() => this._drawRules()));
    void this._draw().then(() => this._lookForSlips());
    this._drawRules();
    this._register({ dispose: fullChecker.onProgress((p) => { if (!p.done) this._drawFuller(p); }) });
    void this._drawFuller();
  }

  /** Words of the kit's look that act: plain text, a button to the keyboard and to a screen reader. */
  private _word(host: HTMLElement, store: DisposableStore, options: { id: string; className: string; text: string; label: string; run: () => void }): HTMLElement {
    const el = createBlock(host, 'span', { className: options.className, text: options.text, attrs: { 'aria-label': options.label } });
    store.add(declareControl(el, { id: options.id, label: options.label }));
    store.add(addDisposableListener(el, 'click', options.run));
    return el;
  }

  private async _draw(focus?: string): Promise<void> {
    const all = await this._words.sorted();
    if (this._isGone()) return;
    const typed = this._field.value.trim();
    const found = findWords(all, typed);
    this._rows.clear();
    this._list.replaceChildren();
    if (typed && !all.includes(typed) && !/\s/.test(typed)) {
      const row = createBlock(this._list, 'li', { className: 'dictionary__row' });
      this._word(row, this._rows, { id: 'settings.dictionary.add', className: 'dictionary__word dictionary__word--add', text: `Add “${typed}”`, label: `Add ${typed}`, run: () => void this._add(typed) });
    }
    for (const word of found.slice(0, SHOWN)) this._drawRow(word);
    if (found.length > SHOWN) createBlock(this._list, 'li', { className: 'dictionary__note', text: `${found.length - SHOWN} more. Type to find one.` });
    if (all.length === 0 && !typed) createBlock(this._list, 'li', { className: 'dictionary__note', text: 'No words saved yet.' });
    if (focus) this._focusWord(focus);
  }

  private _isGone(): boolean { return !this._root.isConnected; }

  private _focusWord(word: string): void {
    this._list.querySelector<HTMLElement>(`[data-word="${CSS.escape(word)}"] .dictionary__word`)?.focus();
  }

  private _drawRow(word: string): void {
    const row = createBlock(this._list, 'li', { className: 'dictionary__row', attrs: { 'data-word': word } });
    this._rows.add(createSurface(row, { id: 'settings.dictionary.saved', owner: 'settings', label: word, instance: word }));
    this._word(row, this._rows, { id: 'settings.dictionary.edit', className: 'dictionary__word', text: word, label: `${word}, edit`, run: () => this._edit(row, word) });
    const meant = this._meant.get(word);
    if (meant) this._word(row, this._rows, { id: 'settings.dictionary.correct', className: 'dictionary__meant', text: `${meant}?`, label: `Change ${word} to ${meant}`, run: () => void this._change(word, meant) });
    this._word(row, this._rows, { id: 'settings.dictionary.remove', className: 'dictionary__act', text: 'Remove', label: `Remove ${word}`, run: () => void this._remove(row, word) });
  }

  private _edit(row: HTMLElement, word: string): void {
    this._editing = true;
    row.replaceChildren();
    const box = new InputBox(row, { value: word, ariaLabel: `Spelling of ${word}` });
    box.element.classList.add('dictionary__edit');
    let done = false;
    const finish = (value: string | null, keys: boolean): void => {
      if (done) return;
      done = true;
      this._editing = false;
      const next = value?.trim() ?? '';
      const ok = next && next !== word && !/\s/.test(next);
      void (ok ? this._words.change(word, next) : Promise.resolve(false)).then((changed) => this._draw(keys ? (changed ? next : word) : undefined));
    };
    this._rows.add(box);
    this._rows.add(box.onDidSubmit((v) => finish(v, true)));
    this._rows.add(box.onDidCancel(() => finish(null, true)));
    // Escape leaves the field, not Settings.
    this._rows.add(addDisposableListener(box.element, 'keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); }));
    this._rows.add(addDisposableListener(box.inputElement, 'blur', () => finish(box.value, false)));
    box.focus();
    box.select();
  }

  private async _add(value: string): Promise<void> {
    const word = value.trim();
    if (!word || !(await this._words.add(word))) return;
    this._field.value = '';
    await this._draw();
    this._list.querySelector(`[data-word="${CSS.escape(word)}"]`)?.scrollIntoView({ block: 'nearest' });
    void this._lookForSlips();
  }

  private async _change(word: string, next: string): Promise<void> {
    if (!(await this._words.change(word, next))) return;
    await this._draw(next);
    showUndoToast({ message: `“${word}” changed to “${next}”`, undo: async () => { await this._words.change(next, word); } });
  }

  private async _remove(row: HTMLElement, word: string): Promise<void> {
    const beside = (row.nextElementSibling ?? row.previousElementSibling)?.getAttribute('data-word') ?? undefined;
    const byKeys = row.contains(document.activeElement);
    if (!(await this._words.remove(word))) return;
    if (byKeys) await this._draw(beside);
    showUndoToast({ message: `“${word}” removed from the dictionary`, undo: async () => { await this._words.add(word); } });
  }

  /** Asks which saved words look like slips; the answers arrive after the list is up. */
  private async _lookForSlips(): Promise<void> {
    const ask = (await this._words.sorted()).filter((w) => !this._meant.has(w));
    if (ask.length === 0) return;
    const answers = await this._meantOf(ask);
    ask.forEach((w, i) => this._meant.set(w, answers[i] ?? null));
    if (!this._isGone() && !this._editing && answers.some(Boolean)) await this._draw((document.activeElement?.closest('.dictionary__row') as HTMLElement | null)?.dataset['word']);
  }

  /** The fuller grammar checker, until it is here: one line, and what to press. */
  private async _drawFuller(now?: FullProgress, trouble?: string): Promise<void> {
    const status = now ? { ready: false, bytes: now.total, settingUp: true } : await fullChecker.status();
    if (this._isGone()) return;
    this._fullRow.clear();
    this._fuller.replaceChildren();
    if (!status || status.ready) return;
    const mb = (n: number): number => Math.round(n / 1e6);
    const section = createSection(this._fuller, 'Grammar');
    const row = createBlock(section, 'div', { className: 'dictionary__row dictionary__row--set-up' });
    createBlock(row, 'span', { className: 'dictionary__rule', text: now ? `Fetching the fuller checker, ${mb(now.received)} of ${mb(now.total)} MB` : 'A fuller checker catches about twice as many mistakes.' });
    if (status.settingUp) this._word(row, this._fullRow, { id: 'settings.dictionary.fullerStop', className: 'dictionary__act', text: 'Stop', label: 'Stop fetching', run: () => fullChecker.cancel() });
    else this._word(row, this._fullRow, { id: 'settings.dictionary.fullerSetUp', className: 'dictionary__act', text: `Set Up, ${mb(status.bytes)} MB`, label: `Set up the fuller grammar checker, ${mb(status.bytes)} MB`, run: () => {
      void this._drawFuller({ received: 0, total: status.bytes });
      void fullChecker.setUp().then((r) => this._drawFuller(undefined, r.ok || r.error === 'Stopped.' ? undefined : r.error));
    } });
    createBlock(section, 'div', { className: 'dictionary__note', attrs: trouble ? { role: 'alert' } : {}, text: trouble ? `It was not set up. ${trouble}` : 'LanguageTool, with a Java of its own. Fetched once; what you write stays on this computer.' });
  }

  private _drawRules(): void {
    this._ruleRows.clear();
    this._rules.replaceChildren();
    const rules = rulesTurnedOff();
    if (rules.length === 0) return;
    const list = createBlock(createSection(this._rules, 'Grammar rules turned off'), 'ul', { className: 'dictionary__list' });
    for (const { rule, example } of rules) {
      const row = createBlock(list, 'li', { className: 'dictionary__row' });
      this._ruleRows.add(createSurface(row, { id: 'settings.dictionary.ruleOff', owner: 'settings', label: example, instance: rule }));
      createBlock(row, 'span', { className: 'dictionary__rule', text: example });
      this._word(row, this._ruleRows, { id: 'settings.dictionary.ruleOn', className: 'dictionary__act', text: 'Turn On', label: `Turn on the rule for ${example}`, run: () => void turnRuleOn(rule) });
    }
  }

  override dispose(): void {
    super.dispose();
    this._root.remove();
  }
}

export function createDictionaryPanel(words: SpellingWords = spellingWords, meantOf: MeantOf = (w) => grammarChecker.meant(w)): ISettingsPanel {
  return {
    id: DICTIONARY_PANEL_ID,
    label: 'Dictionary',
    order: 71,
    description: 'Words you have saved. They are not marked as mistakes anywhere you type.',
    render: (container): IDisposable => new DictionaryPanel(container, words, meantOf),
  };
}
