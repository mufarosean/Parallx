// progress.js — Flashcards' cards as progress any tool can show.
//
// Offered through the core's progress-provider seam (the core command
// `progress.getRegistry`): every tag and every deck is a group, and a card's
// state is its last rating: Good or Easy good, Hard middling, Again poor,
// never reviewed the rest. A card is in its deck and in each of its tags, so
// groups cannot be added: `count` takes several together, each card once.
// Suspended cards and archived decks are left out,
// as they are out of study. There is no `open`: Flashcards has no screen for
// "the cards of this tag last rated Again", so a reader draws the bar plain.
// What it does open is its own Study over the groups' cards (`openWork` with
// 'items', a reader's door, or 'cards', a plan's task): a tag's session, a
// deck's, or one over every tag and deck asked; its `figure` says how many
// of them are due and new.
// The mapping is pure and tested in tests/unit/flashcardsProgress.test.ts.

/** Flashcards' words for the four states. */
export const FC_PROGRESS_WORDS = Object.freeze({ good: 'Good or Easy', middling: 'Hard', poor: 'Again', rest: 'Not reviewed' });

/** Every card in study with its deck and its latest review's rating (null: never reviewed). */
export const FC_PROGRESS_SQL = `
  SELECT c.tags, c.deck_id, d.name AS deck_name, r.rating AS last_rating
  FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id
  LEFT JOIN (
    SELECT card_id, rating, ROW_NUMBER() OVER (PARTITION BY card_id ORDER BY reviewed_at DESC, id DESC) AS n FROM fc_reviews
  ) r ON r.card_id = c.id AND r.n = 1
  WHERE c.suspended = 0 AND d.archived = 0`;

/** A rating (1 Again, 2 Hard, 3 Good, 4 Easy) as one of the four states. */
export function fcProgressState(rating) {
  const r = Number(rating);
  return r === 3 || r === 4 ? 'good' : r === 2 ? 'middling' : r === 1 ? 'poor' : 'rest';
}

/**
 * The groups of the rows FC_PROGRESS_SQL gives: one per tag (whatever its
 * case; named as first written) and one per deck, tags first, each in name
 * order: [{ group, label, total, good, middling, poor }]. A card counts in
 * its deck and in each of its tags.
 */
export function fcProgressGroups(rows) {
  const tags = new Map();
  const decks = new Map();
  const count = (map, key, group, label, state) => {
    let g = map.get(key);
    if (!g) { g = { group, label, total: 0, good: 0, middling: 0, poor: 0 }; map.set(key, g); }
    g.total += 1;
    if (state !== 'rest') g[state] += 1;
  };
  for (const row of rows || []) {
    const state = fcProgressState(row.last_rating);
    count(decks, row.deck_id, `deck:${row.deck_id}`, String(row.deck_name || ''), state);
    const seen = new Set();
    for (const tag of String(row.tags || '').split(',').map((t) => t.trim()).filter(Boolean)) {
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      count(tags, key, `tag:${key}`, tag, state);
    }
  }
  const byLabel = (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' });
  return [...[...tags.values()].sort(byLabel), ...[...decks.values()].sort(byLabel)];
}

/**
 * These groups taken together, each card once: a card in its deck and in two
 * of its tags is in three groups and is still one card. `groups` are the
 * keys fcProgressGroups gives ('tag:mack', 'deck:3'). Returns
 * { total, good, middling, poor }.
 */
export function fcProgressCount(rows, groups) {
  const wanted = new Set((groups || []).map(String));
  const out = { total: 0, good: 0, middling: 0, poor: 0 };
  for (const row of rows || []) {
    const tags = String(row.tags || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (!wanted.has(`deck:${row.deck_id}`) && !tags.some((t) => wanted.has(`tag:${t}`))) continue;
    const state = fcProgressState(row.last_rating);
    out.total += 1;
    if (state !== 'rest') out[state] += 1;
  }
  return out;
}

/** Every card in study with what makes it due: its state and when it comes due. */
export const FC_FIGURE_SQL = `
  SELECT c.tags, c.deck_id, c.state, c.due_at
  FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id
  WHERE c.suspended = 0 AND d.archived = 0`;

/** Is a card (a row of FC_PROGRESS_SQL or FC_FIGURE_SQL) in one of these groups ('tag:mack', 'deck:3')? */
function fcInGroups(row, wanted) {
  if (wanted.has(`deck:${row.deck_id}`)) return true;
  return String(row.tags || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).some((t) => wanted.has(`tag:${t}`));
}

/**
 * How many of these groups' cards are waiting, in Flashcards' words: "2 due
 * · 1 new of 4" (due: reviews whose time has come; new: never studied), each
 * card once. Nothing waiting: "4 cards, none due". No cards: ''.
 */
export function fcProgressFigure(rows, groups, now = Date.now()) {
  const wanted = new Set((groups || []).map(String));
  let total = 0; let due = 0; let fresh = 0;
  for (const row of rows || []) {
    if (!fcInGroups(row, wanted)) continue;
    total += 1;
    if (row.state === 'new') fresh += 1;
    else if (Number(row.due_at) <= now) due += 1;
  }
  if (!total) return '';
  const parts = [due ? `${due} due` : '', fresh ? `${fresh} new` : ''].filter(Boolean);
  return parts.length ? `${parts.join(' · ')} of ${total}` : `${total} ${total === 1 ? 'card' : 'cards'}, none due`;
}

/**
 * The Study session a set of groups opens in: one tag's (its cards of every
 * deck) or one deck's, as Flashcards always had them; several tags and decks
 * together are one Study over all their cards, each card once
 * ({ view: 'study', tags, deckIds }). Null when none is a group of ours.
 */
export function fcProgressRoute(groups) {
  const list = (groups || []).map(String);
  const tags = [...new Set(list.filter((g) => g.startsWith('tag:') && g.length > 4).map((g) => g.slice(4).trim().toLowerCase()).filter(Boolean))];
  const deckIds = [...new Set(list.map((g) => /^deck:(\d+)$/.exec(g)).filter(Boolean).map((m) => Number(m[1])))];
  if (tags.length + deckIds.length === 0) return null;
  if (tags.length === 1 && !deckIds.length) return { view: 'study', tag: tags[0] };
  if (!tags.length && deckIds.length === 1) return { view: 'study', deckId: deckIds[0] };
  return { view: 'study', ...(tags.length ? { tags } : {}), ...(deckIds.length ? { deckIds } : {}) };
}

/**
 * The cards a Study of several tags and decks holds, as a scope
 * ({ tags: lower-case, deckIds }); null for any other route (one tag, one
 * deck, the day's study), which Study draws as it always has.
 */
export function fcRouteScope(route) {
  if (!route || route.view !== 'study') return null;
  const tags = Array.isArray(route.tags) ? [...new Set(route.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))] : [];
  const deckIds = Array.isArray(route.deckIds) ? [...new Set(route.deckIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
  return tags.length || deckIds.length ? { tags, deckIds } : null;
}

/** Is a card ({ tags: 'a, b', deckId }) in a scope of fcRouteScope: in one of its decks, or wearing one of its tags. */
export function fcScopeHas(scope, card) {
  if (!scope || !card) return false;
  if (scope.deckIds.includes(Number(card.deckId))) return true;
  const tags = String(card.tags || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  return tags.some((t) => scope.tags.includes(t));
}

/** The key of a scope: the same tags and decks, in any order, are the same Study session. */
export function fcScopeKey(scope) {
  return `scope:${[...scope.tags.map((t) => `tag:${t}`), ...scope.deckIds.map((d) => `deck:${d}`)].sort().join('|')}`;
}

/** Items handed through the progress point as cards: the prompt is the front, the answer the back, and what else the sender knew is kept. */
export function fcCardsOfItems(items) {
  return (Array.isArray(items) ? items : []).filter((i) => i && typeof i === 'object').map(({ prompt, answer, ...more }) => ({ ...more, front: String(prompt || ''), back: String(answer || '') }));
}

/**
 * The provider: `all(sql)` reads Flashcards' database, `onDidChange` is its
 * data-change event, `openStudy(route)` opens Flashcards' Study on a route,
 * `addCards(args)` is flashcards.addCards.
 */
export function fcProgressProvider({ all, onDidChange, openStudy, addCards }) {
  return {
    // Cards another tool made, into a deck by name: what flashcards.addCards does, offered where no tool need name Flashcards.
    ...(typeof addCards === 'function' ? {
      addLabel: 'Flashcards',
      addItems: async (into, items) => {
        const r = await addCards({ deckName: String(into || ''), cards: fcCardsOfItems(items) });
        return Math.max(0, Number(r && r.count) || 0);
      },
    } : {}),
    id: 'flashcards.cards',
    displayName: 'Cards',
    toolId: 'parallx-community.flashcards',
    words: FC_PROGRESS_WORDS,
    workKinds: ['cards'],
    groups: async () => fcProgressGroups(await all(FC_PROGRESS_SQL)),
    count: async (groups) => fcProgressCount(await all(FC_PROGRESS_SQL), groups),
    figure: async (groups) => fcProgressFigure(await all(FC_FIGURE_SQL), groups),
    // A door's cards, or a plan's task of cards: Flashcards' own Study over those groups' cards only.
    openWork: async (work) => {
      if (!work || (work.what !== 'items' && work.what !== 'cards') || typeof openStudy !== 'function') return false;
      const route = fcProgressRoute(work.groups);
      if (!route) return false;
      await openStudy(route);
      return true;
    },
    onDidChange: (listener) => onDidChange(listener),
  };
}

/**
 * Run a core command that returns a live registry and hand the registry to
 * `use`. The command may land after this extension: it is tried again every
 * two seconds, six times in all, and never once `isLive()` says the
 * extension is off.
 */
export function fcWithRegistry(api, command, isLive, use, attempt = 0) {
  api.commands.executeCommand(command)
    .then((registry) => {
      if (!isLive()) return;
      if (!registry || typeof registry.register !== 'function') throw new Error('no registry');
      use(registry);
    })
    .catch(() => {
      if (attempt < 5 && isLive()) setTimeout(() => { if (isLive()) fcWithRegistry(api, command, isLive, use, attempt + 1); }, 2000);
    });
}
