// mathCompletions.ts — what the formula field offers for the word being typed
//
// First the symbols already used in this page's formulas, then the words the
// reader knows. Pure: the text, the caret and the page's symbols in; the
// offers out.

import { ACCENTS, BIG, CONSTANTS, FUNCTIONS, GREEK, OPERATORS, STRUCTURE, TEMPLATES, knownWord } from './mathVocabulary.js';

export interface MathOffer {
  /** What the list shows and a screen reader says. */
  readonly label: string;
  /** Drawn beside the label. */
  readonly latex: string;
  /** What is typed for him in place of `from`–`to`. */
  readonly place: string;
  readonly from: number;
  readonly to: number;
}

export interface MathOffers {
  readonly offers: readonly MathOffer[];
  /** The word means something as it stands (`pi`, `C`): Enter finishes the
   *  formula and does not take an offer nobody asked for. */
  readonly complete: boolean;
}

const MOST = 5;
const NONE: MathOffers = { offers: [], complete: true };

const WORDS: ReadonlyArray<{ word: string; latex: string; place: string }> = [
  ...TEMPLATES.map((t) => ({ word: t.word, latex: t.latex, place: t.place })),
  ...[...GREEK].map((w) => ({ word: w, latex: `\\${w}`, place: w })),
  ...Object.entries(CONSTANTS).filter(([w]) => !['infty', 'oo'].includes(w)).map(([w, latex]) => ({ word: w, latex: latex.replace(/^\^/, '{}^'), place: w })),
  ...Object.entries(FUNCTIONS).map(([w, latex]) => ({ word: w, latex, place: w })),
  ...Object.entries(BIG).filter(([w]) => !['int', 'prod', 'lim'].includes(w)).map(([w, latex]) => ({ word: w, latex, place: w })),
  ...Object.entries(OPERATORS).filter(([w, latex]) => w.length > 3 && latex.startsWith('\\')).map(([w, latex]) => ({ word: w, latex, place: w })),
];

export function offersAt(text: string, caret: number, used: readonly { words: string; latex: string }[]): MathOffers {
  const before = text.slice(0, caret);
  if (/[A-Za-z]/.test(text[caret] ?? '')) return NONE;
  const typed = /(\\?)([A-Za-z]+(?:[_^][A-Za-z0-9,]*)?)$/.exec(before);
  if (!typed) return NONE;
  const [whole, slash, word] = typed;
  const from = caret - whole.length;
  // Under a symbol the letters are an index, not a word.
  if (/[_^]$/.test(before.slice(0, from))) return NONE;
  const offers: MathOffer[] = [];
  const add = (label: string, latex: string, place: string, start: number): void => {
    if (offers.length < MOST && !offers.some((o) => o.label === label)) offers.push({ label, latex, place, from: start, to: caret });
  };
  const lead = /([A-Za-z]+)\s+$/.exec(before.slice(0, from));
  const marked = lead && lead[1] in ACCENTS ? { text: `${lead[1]} ${whole}`, from: from - lead[0].length } : null;
  if (!slash) {
    for (const s of used) {
      if (marked) { if (s.words !== marked.text && s.words.startsWith(marked.text)) add(s.words, s.latex, s.words, marked.from); continue; }
      const symbol = s.words.replace(/^[a-z]+ (?=.)/, (m) => (m.trim() in ACCENTS ? '' : m));
      if (s.words !== word && (symbol.startsWith(word) || s.words.startsWith(word))) add(s.words, s.latex, s.words, from);
    }
  }
  if (word.length >= 2 || slash) {
    const starts = WORDS.filter((w) => w.word.startsWith(word) && !(w.word === word && w.place === word)).sort((a, b) => a.word.length - b.word.length);
    for (const w of starts) add(w.word, w.latex, slash && w.place === w.word ? `\\${w.word}` : w.place, from);
  }
  return { offers, complete: !slash && (word.length === 1 || /[_^]/.test(word) || knownWord(word)) };
}

/** Is a longer word being typed (`sig`)? Then the formula drawn stays as it was. */
export function halfTyped(text: string, caret: number): boolean {
  const word = /[A-Za-z]{2,}$/.exec(text.slice(0, caret))?.[0];
  if (!word || /[A-Za-z]/.test(text[caret] ?? '') || knownWord(word)) return false;
  if (/[_^][A-Za-z]*$/.test(text.slice(0, caret))) return false;
  return WORDS.some((w) => w.word.startsWith(word)) || [...STRUCTURE].some((w) => w.startsWith(word));
}

/** The next (or previous) empty place `()` from the caret; -1 when there is none. */
export function emptyPlace(text: string, caret: number, back: boolean): number {
  const at = back ? text.lastIndexOf('()', caret - 2) : text.indexOf('()', caret);
  return at < 0 || (back && caret < 2) ? -1 : at + 1;
}
