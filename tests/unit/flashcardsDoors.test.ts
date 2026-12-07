// flashcardsDoors.test.ts — Flashcards through a paper's door (piece 4 of
// the Study rebuild): its provider opens its own Study over a group's cards
// only (a door's 'items', a plan's task of 'cards'), and says in its own
// words how many of them are due and new.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { fcProgressFigure, fcProgressRoute, fcProgressProvider, FC_FIGURE_SQL } from '../../ext/flashcards/progress.js';

const NOW = 1_000_000_000;
const DAY = 86_400_000;
const card = (tags: string, deck: number, state: string, due: number) => ({ tags, deck_id: deck, state, due_at: state === 'new' ? 0 : NOW + due * DAY });
const rows = [
  card('Mack (1994)', 1, 'review', -1), card('Mack (1994)', 1, 'review', -1), card('Mack (1994)', 1, 'new', 0), card('Mack (1994)', 1, 'review', 10),
  card('Valuation Basics', 1, 'review', -4), card('Valuation Basics', 1, 'new', 0),
  card('Clark', 2, 'review', 5), card('', 1, 'learning', -5),
];

describe('fcProgressFigure', () => {
  it('says the cards due and new of these groups, of how many, each card once', () => {
    expect(fcProgressFigure(rows, ['tag:mack (1994)'], NOW)).toBe('2 due · 1 new of 4');
    expect(fcProgressFigure(rows, ['tag:valuation basics'], NOW)).toBe('1 due · 1 new of 2');
    expect(fcProgressFigure(rows, ['tag:clark'], NOW)).toBe('1 card, none due');
    // A card in its deck and its tag is one card.
    expect(fcProgressFigure(rows, ['tag:mack (1994)', 'deck:1'], NOW)).toBe('4 due · 2 new of 7');
    expect(fcProgressFigure(rows, ['tag:nobody'], NOW)).toBe('');
  });
});

describe('fcProgressRoute', () => {
  it('is a tag\'s Study for a tag, a deck\'s for a deck, the tag first', () => {
    expect(fcProgressRoute(['tag:mack (1994)'])).toEqual({ view: 'study', tag: 'mack (1994)' });
    expect(fcProgressRoute(['deck:3', 'tag:clark'])).toEqual({ view: 'study', tag: 'clark' });
    expect(fcProgressRoute(['deck:3'])).toEqual({ view: 'study', deckId: 3 });
    expect(fcProgressRoute(['other'])).toBeNull();
    expect(fcProgressRoute([])).toBeNull();
  });
});

describe('the provider through a door', () => {
  const make = () => {
    const routes: any[] = [];
    const p = fcProgressProvider({ all: async (sql: string) => (sql === FC_FIGURE_SQL ? rows : []), onDidChange: () => ({ dispose() {} }), openStudy: async (r: any) => { routes.push(r); } });
    return { p, routes };
  };

  it('opens its own Study over the group\'s cards for a door and for a plan\'s task of cards', async () => {
    const { p, routes } = make();
    expect(await p.openWork({ what: 'items', groups: ['tag:valuation basics'] })).toBe(true);
    expect(await p.openWork({ what: 'cards', groups: ['tag:mack (1994)'], title: 'Cards of Mack (1994)' })).toBe(true);
    expect(routes).toEqual([{ view: 'study', tag: 'valuation basics' }, { view: 'study', tag: 'mack (1994)' }]);
  });

  it('says no to work that is not its own, and to groups that are not its', async () => {
    const { p, routes } = make();
    expect(await p.openWork({ what: 'new', groups: ['tag:clark'] })).toBe(false);
    expect(await p.openWork({ what: 'problems', groups: ['tag:clark'] })).toBe(false);
    expect(await p.openWork({ what: 'items', groups: ['x'] })).toBe(false);
    expect(routes).toEqual([]);
  });

  it('gives its figure from its own data', async () => {
    const { p } = make();
    // Read against the clock now (every review of the rows here is long due by it).
    expect(await p.figure(['tag:mack (1994)'])).toBe('3 due · 1 new of 4');
  });
});
