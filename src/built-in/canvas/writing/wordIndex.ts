// wordIndex.ts — the words and names a person uses on their pages, and the
// one that finishes what they are typing.
//
// Plain data, no editor and no storage. Each page's words are counted; a
// word is offered only when one ending stands well clear of every other,
// counting the short words too ("the" is why "the" is never finished as
// "therefore"). The page being written counts more than the rest.

/** Letters a word needs before it is worth finishing, and the least a Tab must save. */
const LONG_ENOUGH = 6;
const LEAST_SAVED = 3;
/** Letters typed before anything is offered. */
export const LEAST_TYPED = 3;
/** The page being written, against another page. */
const HERE = 4;
/** How far ahead the best must be. */
const CLEAR = 2;
/** A longer name ("Bornhuetter-Ferguson method") is offered when this much of the shorter one's use is that. */
const MOSTLY = 0.6;

const TOKEN = /(?<![\p{L}\p{N}_/\\@#.])\p{L}(?:[\p{L}\p{M}'’-]*\p{L})?(?![\p{L}\p{N}_/\\@]|\.\p{L})/gu;
const SMALL_STARTS = new Set(['The', 'A', 'An', 'In', 'On', 'At', 'For', 'From', 'To', 'This', 'That', 'These', 'Those', 'When', 'If', 'As', 'Our', 'His', 'Her', 'My', 'Its', 'It', 'And', 'But', 'Or', 'With', 'By', 'Is', 'Are', 'Why', 'How', 'What', 'Where']);

const capital = (w: string): boolean => w[0] !== w[0].toLowerCase();
const spacesIn = (w: string): number => w.split(' ').length - 1;
const lettersIn = (w: string): number => w.replace(/[^\p{L}]/gu, '').length;

/** How often each word, and each name of several words, stands in these blocks. */
export function countTerms(blocks: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (term: string): void => { counts.set(term, (counts.get(term) ?? 0) + 1); };
  const starts: string[] = [];
  for (const block of blocks) {
    const words = [...block.matchAll(TOKEN)].map((m) => ({ word: m[0].replace(/['’]s$/, ''), whole: m[0], from: m.index, to: m.index + m[0].length }));
    for (let i = 0; i < words.length; i++) {
      const { word, from } = words[i];
      if (word.length < 3) continue;
      // A capital at the head of a sentence says nothing about the word.
      if (capital(word) && word.slice(1) === word.slice(1).toLowerCase() && !word.includes('-') && /(^|[.!?:•\n]["”')]*\s*)$/.test(block.slice(0, from))) starts.push(word);
      else add(word);
    }
    // Names of several words: capitals side by side, and the small word that follows them.
    for (let i = 0; i < words.length;) {
      if (!capital(words[i].word)) { i++; continue; }
      let j = i;
      while (j + 1 < words.length && j - i < 3 && capital(words[j + 1].word) && words[j].whole === words[j].word && block.slice(words[j].to, words[j + 1].from) === ' ') j++;
      const first = SMALL_STARTS.has(words[i].word) ? i + 1 : i;
      if (first <= j) {
        const name = block.slice(words[first].from, words[j].from) + words[j].word;
        if (j > first) add(name);
        const next = words[j + 1];
        if (next && !capital(next.word) && next.word.length >= 4 && words[j].whole === words[j].word && block.slice(words[j].to, next.from) === ' ') add(`${name} ${next.word}`);
      }
      i = j + 1;
    }
  }
  for (const word of starts) {
    const small = word.toLowerCase();
    if (counts.has(small)) add(small);
    else if (counts.has(word)) add(word);
    else if (word.length < LONG_ENOUGH) add(small);
  }
  return counts;
}

export class WordIndex {
  private readonly _pages = new Map<string, Map<string, number>>();
  private readonly _totals = new Map<string, number>();
  /** First three letters, small → the terms that begin so. */
  private readonly _byStart = new Map<string, Set<string>>();

  get size(): number { return this._totals.size; }

  /** Puts a page's words in, in place of what it had; null takes the page out. */
  setPage(pageId: string, blocks: readonly string[] | null): void {
    for (const [term, n] of this._pages.get(pageId) ?? []) {
      const left = (this._totals.get(term) ?? 0) - n;
      if (left > 0) { this._totals.set(term, left); continue; }
      this._totals.delete(term);
      this._byStart.get(startOf(term))?.delete(term);
    }
    this._pages.delete(pageId);
    if (!blocks) return;
    const counts = countTerms(blocks);
    this._pages.set(pageId, counts);
    for (const [term, n] of counts) {
      this._totals.set(term, (this._totals.get(term) ?? 0) + n);
      const start = startOf(term);
      let set = this._byStart.get(start);
      if (!set) this._byStart.set(start, set = new Set());
      set.add(term);
    }
  }

  /** What would finish the word at the end of `before`, or '' when nothing is clearly it. */
  finish(before: string, pageId: string): string {
    const typed = /(?:^|[^\p{L}\p{N}_/\\@#.'’-])((?:\p{Lu}[\p{L}'’-]*[ ]){0,2}\p{L}[\p{L}\p{M}'’-]*)$/u.exec(before)?.[1];
    if (!typed) return '';
    const atStart = /(^|[.!?:\n]["”')]*\s+)$/.test(before.slice(0, before.length - typed.length));
    // "Cape C": the name begun words ago first, then the word itself.
    for (let q = typed; ; q = q.slice(q.indexOf(' ') + 1)) {
      const found = this._best(q, pageId, atStart && q === typed);
      if (found || !q.includes(' ')) return found;
    }
  }

  private _best(q: string, pageId: string, atStart: boolean): string {
    if (lettersIn(q) < LEAST_TYPED) return '';
    const here = this._pages.get(pageId);
    const small = atStart && q.slice(1) === q.slice(1).toLowerCase() ? q.toLowerCase() : q;
    const spaces = spacesIn(q);
    const found: { term: string; score: number; total: number }[] = [];
    for (const term of this._byStart.get(startOf(q)) ?? []) {
      if (!term.startsWith(q) && !term.startsWith(small)) continue;
      const total = this._totals.get(term) ?? 0;
      found.push({ term, total, score: total + (HERE - 1) * (here?.get(term) ?? 0) });
    }
    // First the one word that is meant, short ones in the running too.
    const words = found.filter((f) => spacesIn(f.term) === spaces).sort((a, b) => b.score - a.score || a.term.length - b.term.length);
    const top = words[0];
    if (!top) return '';
    // "reserve" and "reserves": the shorter one, whose letters both share.
    let best = words.filter((f) => f !== top && top.term.startsWith(f.term) && f.score * 2 >= top.score).sort((a, b) => a.term.length - b.term.length)[0] ?? top;
    const stem = best.term;
    if (words.some((f) => !f.term.startsWith(stem) && f.score * CLEAR > top.score)) return '';
    // Then the whole name, when that is nearly always what follows.
    for (;;) {
      const now = best;
      const longer = found.find((f) => f.term.startsWith(`${now.term} `) && spacesIn(f.term) === spacesIn(now.term) + 1
        && f.total >= (capital(f.term.slice(now.term.length + 1)) ? 2 : 3) && f.total >= MOSTLY * now.total);
      if (!longer) break;
      best = longer;
    }
    const rest = best.term.slice(q.length);
    return best.total >= 2 && lettersIn(best.term) >= LONG_ENOUGH && rest.length >= LEAST_SAVED ? rest : '';
  }
}

const startOf = (term: string): string => term.slice(0, 3).toLowerCase();
