// worksheetCoverageQuizzes.test.ts — the coverage series (src/built-in/worksheet/coverageQuizzes.ts):
// every paper in each quiz, the whole bank used before anything repeats, no quiz
// holding a problem twice, papers sharing a quiz by their size, a random draw.

import { describe, it, expect } from 'vitest';
import { buildCoverageQuizzes } from '../../src/built-in/worksheet/coverageQuizzes';

const bankOf = (sizes: Record<string, number>) => {
  let id = 1;
  return Object.entries(sizes).flatMap(([paper, n]) => Array.from({ length: n }, () => ({ id: id++, paper })));
};
const seeded = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('a coverage series', () => {
  const even = bankOf({ Mack: 6, Venter: 6, Clark: 6, Brosius: 6 });
  const paperOf = (id: number) => even.find((x) => x.id === id)!.paper;

  it('uses every problem once when the series is the bank, every paper in each quiz', () => {
    const qs = buildCoverageQuizzes(even, 6, 4, seeded(7));
    expect(qs).toHaveLength(6);
    expect(qs.flat().sort((a, b) => a - b)).toEqual(even.map((x) => x.id));
    for (const q of qs) expect(new Set(q.map(paperOf)).size).toBe(4);
  });

  it('uses the whole bank before any problem again, none twice in a quiz, no quiz two of a paper while another is missing', () => {
    const qs = buildCoverageQuizzes(even, 15, 2, seeded(3));
    const firstPass = new Set<number>();
    let repeatedEarly = false;
    for (const id of qs.flat()) { if (firstPass.size < even.length) { if (firstPass.has(id)) repeatedEarly = true; firstPass.add(id); } }
    expect(repeatedEarly).toBe(false);
    for (const q of qs) { expect(new Set(q).size).toBe(q.length); expect(new Set(q.map(paperOf)).size).toBe(q.length); }
  });

  it("shares a quiz by the papers' sizes, and draws differently each time", () => {
    const uneven = bankOf({ Mack: 12, Venter: 9, Clark: 9, Brosius: 6 });
    const qs = buildCoverageQuizzes(uneven, 3, 12, seeded(11));
    const paper = (id: number) => uneven.find((x) => x.id === id)!.paper;
    for (const q of qs) {
      const n = (p: string) => q.filter((id) => paper(id) === p).length;
      expect([n('Mack'), n('Venter'), n('Clark'), n('Brosius')]).toEqual([4, 3, 3, 2]);
    }
    expect(JSON.stringify(buildCoverageQuizzes(even, 6, 4, seeded(1)))).not.toBe(JSON.stringify(buildCoverageQuizzes(even, 6, 4, seeded(2))));
  });

  it('makes nothing from an empty bank or no quizzes', () => {
    expect(buildCoverageQuizzes([], 15, 2)).toEqual([]);
    expect(buildCoverageQuizzes(even, 0, 2)).toEqual([]);
  });
});
