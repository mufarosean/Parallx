// likelyMeant.ts — is a saved word a slip of a common one? "recieve" is one
// swap from "receive". A name is never questioned: only a word in small
// letters, or one whose own letters are merely in another order, and never
// one that is just a longer or shorter form of the other (covariate, covariates).

/** Edits between two words, a swap of two neighbours counting as one; stops at 2. */
export function slips(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let ea = a.length;
  let eb = b.length;
  while (ea > i && eb > i && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const x = a.slice(i, ea);
  const y = b.slice(i, eb);
  if (x.length <= 1 && y.length <= 1) return 1;
  return x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0] ? 1 : 2;
}

/** The first of `offered` that `word` is one slip from; null when it reads as a word of its own. */
export function likelyMeant(word: string, offered: readonly string[]): string | null {
  if (word.length < 5 || !/^\p{L}+$/u.test(word) || word === word.toUpperCase()) return null;
  const capital = word[0] !== word[0].toLowerCase();
  if (word.slice(1) !== word.slice(1).toLowerCase()) return null;
  const low = word.toLowerCase();
  for (const raw of offered) {
    const other = raw.toLowerCase();
    if (!/^\p{L}+$/u.test(other) || slips(low, other) !== 1) continue;
    if (low.startsWith(other) || other.startsWith(low)) continue;
    const reordered = [...low].sort().join('') === [...other].sort().join('');
    if (capital && !reordered) continue;
    return capital ? other[0].toUpperCase() + other.slice(1) : other;
  }
  return null;
}
