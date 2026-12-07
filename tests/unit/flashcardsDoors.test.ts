// flashcardsDoors.test.ts — Flashcards through a paper's door (piece 4 of
// the Study rebuild): its provider opens its own Study over a group's cards
// only (a door's 'items', a plan's task of 'cards'), and says in its own
// words how many of them are due and new.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { fcProgressFigure, fcProgressRoute, fcProgressProvider, fcRouteScope, fcScopeHas, FC_FIGURE_SQL } from '../../ext/flashcards/progress.js';
// @ts-expect-error — JS module with no types
import { fcPlaceOfRoute, fcRouteOfPlace } from '../../ext/flashcards/places.js';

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
  it('is a tag\'s Study for a tag, a deck\'s for a deck, and every tag and deck asked together for several', () => {
    expect(fcProgressRoute(['tag:mack (1994)'])).toEqual({ view: 'study', tag: 'mack (1994)' });
    expect(fcProgressRoute(['deck:3', 'tag:clark'])).toEqual({ view: 'study', tags: ['clark'], deckIds: [3] });
    expect(fcProgressRoute(['tag:mack (1994)', 'tag:mack ch 2', 'deck:3'])).toEqual({ view: 'study', tags: ['mack (1994)', 'mack ch 2'], deckIds: [3] });
    expect(fcProgressRoute(['tag:mack', 'tag:Mack', 'other'])).toEqual({ view: 'study', tag: 'mack' });
    expect(fcProgressRoute(['deck:3'])).toEqual({ view: 'study', deckId: 3 });
    expect(fcProgressRoute(['other'])).toBeNull();
    expect(fcProgressRoute([])).toBeNull();
  });
});

describe('a Study over several tags and decks', () => {
  const cards = [
    { id: 1, tags: 'Mack (1994)', deckId: 1 }, { id: 2, tags: 'Mack Ch 2, Other', deckId: 1 }, { id: 3, tags: '', deckId: 3 },
    { id: 4, tags: 'Clark', deckId: 2 }, { id: 5, tags: 'mack (1994)x', deckId: 2 },
  ];
  it('holds the cards of any tag or deck asked, each card once, and no other', () => {
    const scope = fcRouteScope(fcProgressRoute(['tag:mack (1994)', 'tag:mack ch 2', 'deck:3']));
    expect(cards.filter((c) => fcScopeHas(scope, c)).map((c) => c.id)).toEqual([1, 2, 3]);
    // One tag or one deck is the Study it always was: no scope of several.
    expect(fcRouteScope({ view: 'study', tag: 'clark' })).toBeNull();
    expect(fcRouteScope({ view: 'study', deckId: 3 })).toBeNull();
  });
  it('is a place an address carries, and comes back the same', () => {
    const route = fcProgressRoute(['tag:mack (1994)', 'tag:mack ch 2', 'deck:3']);
    expect(fcRouteOfPlace(fcPlaceOfRoute(route))).toEqual(route);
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

  it('opens one Study over every tag and deck a door counts, not the first tag only', async () => {
    const { p, routes } = make();
    expect(await p.openWork({ what: 'items', groups: ['tag:mack (1994)', 'tag:mack ch 2', 'deck:3'] })).toBe(true);
    expect(await p.openWork({ what: 'cards', groups: ['tag:mack (1994)', 'deck:3'], title: 'Cards of Mack (1994)' })).toBe(true);
    expect(routes).toEqual([{ view: 'study', tags: ['mack (1994)', 'mack ch 2'], deckIds: [3] }, { view: 'study', tags: ['mack (1994)'], deckIds: [3] }]);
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
