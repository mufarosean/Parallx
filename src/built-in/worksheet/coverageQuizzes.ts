// coverageQuizzes.ts — Worksheets: a series of quizzes that together cover the bank.
//
// PURE (unit-tested in tests/unit/worksheetCoverageQuizzes.test.ts). The owner's
// way before an exam: some fifteen quizzes of randomized problems, every paper in
// each, that between them go through the whole bank. Given the bank's problems
// (id and paper), how many quizzes and how many problems each, this says which
// problems each quiz holds:
//   - the bank is laid out in one pass, each paper's problems (in a shuffled
//     order) spread evenly along it, so any stretch of it holds the papers in
//     proportion to their size: every paper in a quiz with room for one of
//     each, and a quiz never two of one paper while it lacks another;
//   - each quiz takes first the earliest problem still to come of each paper
//     (while it has room for one of each), then the rest in the pass's order,
//     a new shuffled pass laid when one runs out: so every paper is in every
//     quiz, even one too small to last the series or across the end of a
//     pass, and the rest of the bank is used before anything repeats;
//   - no quiz holds a problem twice; each quiz's order is shuffled.
// `rng` is injected so a test can make the draw repeatable.

export interface CoverageItem { readonly id: number; readonly paper: string }

function shuffle<T>(list: T[], rng: () => number): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * One pass over the bank: each paper's problems shuffled, the k-th of a paper
 * of n placed at (k + ½) / n along the pass, so every stretch holds the papers
 * in proportion; papers at the same place come in a random order.
 */
function pass(byPaper: number[][], rng: () => number): number[] {
  const order = shuffle(byPaper.map((_, p) => p), rng);
  const placed: { at: number; tie: number; id: number }[] = [];
  byPaper.forEach((ids, p) => shuffle(ids, rng).forEach((id, k) => placed.push({ at: (k + 0.5) / ids.length, tie: order.indexOf(p), id })));
  placed.sort((a, b) => a.at - b.at || a.tie - b.tie);
  return placed.map((x) => x.id);
}

/** The quizzes of a coverage series: `count` lists of item ids, each of `size` (or the bank, when smaller). */
export function buildCoverageQuizzes(items: readonly CoverageItem[], count: number, size: number, rng: () => number = Math.random): number[][] {
  const n = Math.max(0, Math.floor(count));
  const bank = items.filter((it) => it && Number.isFinite(it.id));
  if (!n || !bank.length) return [];
  const papers = [...new Set(bank.map((it) => it.paper || ''))].sort();
  const byPaper = papers.map((p) => bank.filter((it) => (it.paper || '') === p).map((it) => it.id));
  const per = Math.max(1, Math.min(Math.floor(size), bank.length));
  const paperOf = new Map<number, number>();
  byPaper.forEach((ids, p) => ids.forEach((id) => paperOf.set(id, p)));
  let queue: number[] = [];
  /** The earliest problem in the passes that `ok` accepts, taken out; a new pass is laid when none is. */
  const takeFirst = (ok: (id: number) => boolean): number | null => {
    for (let tries = 0; tries < 3; tries++) {
      const at = queue.findIndex(ok);
      if (at >= 0) return queue.splice(at, 1)[0];
      queue = [...queue, ...pass(byPaper, rng)];
    }
    return null;
  };
  const quizzes: number[][] = [];
  for (let q = 0; q < n; q++) {
    const holding = new Set<number>();
    const has = new Set<number>();
    const put = (id: number | null) => { if (id == null) return false; holding.add(id); has.add(paperOf.get(id) as number); return true; };
    // One of each paper first, while the quiz has room for one of each: the earliest of it still to come.
    if (per >= papers.length) for (const p of shuffle(papers.map((_, i) => i), rng)) put(takeFirst((id) => paperOf.get(id) === p && !holding.has(id)));
    // Then the rest in the passes' order; a quiz too small for every paper never holds two of one.
    while (holding.size < per) {
      const small = per < papers.length;
      if (!put(takeFirst((id) => !holding.has(id) && (!small || !has.has(paperOf.get(id) as number))))) break;
    }
    quizzes.push(shuffle([...holding], rng));
  }
  return quizzes;
}
