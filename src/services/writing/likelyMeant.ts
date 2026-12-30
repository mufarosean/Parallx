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

/** Words often saved with a slip in them. A short list on purpose: a hint beside a saved word, not a spelling checker. */
const OFTEN_MISSPELLED = `accept accident accommodate achieve acquire across actually address adjacent advice aggressive alone amateur among analysis annual another answer
apparent appearance argument assessment assumption atheist audience available average awful balance basically because beginning behavior being believe beneath between bizarre
boundary business calendar category ceiling cemetery certain changeable character chief choice claims coefficient colleague column coming commission committee common comparison
completely concede conceive confident conscience conscious consensus consider consistent continue controversy convenience correct correlation could country courage criticism
curiosity current decision definite definitely dependent describe despite develop development difference difficult disappear disappoint discipline distribution during efficient
eight embarrass emergency enough entirely environment equipment equivalent especially estimate everything exactly exaggerate excellent except existence expect expense experience
experiment explanation exposure familiar favorite finally financial foreign formula forward friend frequency frequently further generally government grammar grateful guarantee
guard guidance happened harass height hierarchy history humorous hypothesis identical immediately important incidentally increase independent indicate influence information
insurance intelligence interest interpret interrupt judgment jewelry knowledge language length lesson library license likelihood literature maintenance management manager maneuver
material measure medicine millennium minimum minute mischievous missing model necessary neighbor nineteen noticeable occasion occasionally occur occurred occurrence official
opinion opportunity ordinary original parallel parameter particular people perform perhaps permanent persuade physical piece planning possession possible practical practice
precede preferred premium prepare principal principle privilege probability probably problem procedure proceed process professor program promise pronunciation propose protein
psychology purpose pursue quality quantity quarter question questionnaire really reason receive recent recipe recognize recommend reference referred regression regular relevant
religious remember repetition research reserve residual restaurant result rhythm safety scale schedule science secretary seize separate sergeant several severity significant
similar sincerely society special specific standard statement statistics straight strategy strength strict subtle succeed success sufficient summary supersede suppose surprise
system technique temperature tendency their themselves therefore thorough though thought threshold through together tomorrow tonight tongue toward tragedy triangle truly twelfth
typical unfortunately unknown until unusual upper usual usually vacuum validate value variable variance variety vehicle village visible volume weather weight weird welcome where
whether which whole women worth would writing written year yesterday`.split(/\s+/);

/** The common word a saved one is a slip of, or null. */
export const commonWordMeant = (word: string): string | null => (OFTEN_MISSPELLED.includes(word.toLowerCase()) ? null : likelyMeant(word, OFTEN_MISSPELLED));
