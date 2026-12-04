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
//   - the quizzes are cut from that pass in order, a new shuffled pass when it
//     runs out, so the series uses the whole bank before anything repeats;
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
  let queue: number[] = [];
  const quizzes: number[][] = [];
  for (let q = 0; q < n; q++) {
    const quiz: number[] = [];
    const holding = new Set<number>();
    while (quiz.length < per) {
      if (!queue.length) queue = pass(byPaper, rng);
      // A problem this quiz holds already (a new pass began inside it) waits for the next quiz.
      const at = queue.findIndex((id) => !holding.has(id));
      if (at < 0) { queue = [...queue, ...pass(byPaper, rng)]; continue; }
      const [id] = queue.splice(at, 1);
      holding.add(id); quiz.push(id);
    }
    quizzes.push(shuffle(quiz, rng));
  }
  return quizzes;
}
