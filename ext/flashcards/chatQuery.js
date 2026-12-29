// chatQuery.js — the chat tool that reads the cards, and the selector both chat tools use
//
// flashcards.query answers questions about the collection: find, count, due,
// decks, stats, read a card, similar, duplicates, what was deleted. Every
// card is named by its #id. A list that stops early says how many there are
// and which offset goes on; a filter that cannot be read is refused, because
// a dropped one answers about other cards than were asked for (toolArgs.js).
// `deps` is main.js's data layer.

import { FC_CARD_STATES, FC_DUE_WINDOWS, FC_FLAG_WORDS, FC_RECALL_WORDS, readQueryCall } from './toolArgs.js';
import { idList, plural, tagsOf } from './cardEdits.js';
import { FC_EMB_DIMS, fcCardEmbedText, fcTrigramSimilarity, fcVecBlob } from './similarity.js';

const DAY = 24 * 60 * 60 * 1000;
const CARDS_IN_FULL = 100;
const flagName = (v) => { const w = FC_FLAG_WORDS[v || 0] || 'none'; return w[0].toUpperCase() + w.slice(1); };

export const WHERE_SCHEMA = {
  type: 'object',
  description: 'Which cards, all conditions combined. Leave out what does not matter; anything unknown is refused.',
  properties: {
    deckName: { type: 'string' },
    ids: { type: 'array', items: { type: 'string' }, description: 'Card ids like "#123".' },
    tag: { type: 'string', description: 'One tag.' },
    query: { type: 'string', description: 'Two or three key words, not a sentence. All must appear in the front, back, notes, tags or deck name, case-insensitive; when no card has them all, find and count fall back to the cards holding the most of them. For meaning rather than words, use action similar.' },
    matchAny: { type: 'boolean', description: 'query: match cards containing ANY of the words instead of all.' },
    state: { type: 'string', enum: FC_CARD_STATES },
    suspended: { type: 'boolean' },
    flag: { type: 'string', enum: FC_FLAG_WORDS },
    minImportance: { type: 'number', description: '0 to 100' },
    recallMode: { type: 'string', enum: FC_RECALL_WORDS },
    due: { type: 'string', enum: FC_DUE_WINDOWS },
  },
};

export const deckByName = (decks, name) => {
  const n = String(name || '').trim().toLowerCase();
  return decks.find((d) => String(d.name).toLowerCase() === n) || null;
};
export const noDeck = (decks, name) => `No deck named "${name}". Decks: ${decks.map((d) => d.name).join(', ') || 'none'}.`;
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };

// A search answers "is this covered?", so its words and its excerpts have to
// carry the meaning: small words do not count, and a line shows the part of
// the answer that matched.
const QUERY_FILLER = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'on', 'at', 'as', 'by', 'and', 'or', 'for', 'from', 'with', 'is', 'are', 'be', 'do', 'does', 'did', 'can', 'we', 'i', 'my', 'me', 'have', 'has', 'what', 'which', 'how', 'why', 'that', 'this', 'it', 'any', 'card', 'cards', 'flashcard', 'flashcards']);
/** The words of a query that carry meaning, punctuation stripped, no repeats. */
const meaningWords = (query) => {
  const words = [...new Set(String(query || '').toLowerCase().split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean))];
  const kept = words.filter((w) => w.length > 2 && !QUERY_FILLER.has(w));
  return kept.length ? kept : words;
};
const cardHaystack = (c, names) => [c.front, c.back, c.notes, c.tags, names.get(c.deckId)].map((t) => String(t || '').toLowerCase()).join('\n');

/**
 * The cards a selector (as readWhere read it) names, over every deck; the
 * conditions combine with AND. `missing` are ids no card has.
 */
export function selectFrom(all, where, decks) {
  const names = new Map(decks.map((d) => [d.id, String(d.name)]));
  let cards = all;
  if (where.deckName) {
    const d = deckByName(decks, where.deckName);
    if (!d) return { cards: [], missing: [], error: noDeck(decks, where.deckName) };
    cards = cards.filter((c) => c.deckId === d.id);
  }
  const missing = (where.ids || []).filter((id) => !all.some((c) => c.id === id));
  if (where.ids) cards = cards.filter((c) => where.ids.includes(c.id));
  if (where.tag) { const t = where.tag.toLowerCase(); cards = cards.filter((c) => tagsOf(c).some((x) => x.toLowerCase() === t)); }
  if (where.query) {
    const terms = where.query.toLowerCase().split(/\s+/).filter(Boolean);
    cards = cards.filter((c) => { const hay = cardHaystack(c, names); return where.matchAny ? terms.some((t) => hay.includes(t)) : terms.every((t) => hay.includes(t)); });
  }
  if (where.state) cards = cards.filter((c) => c.state === where.state);
  if (where.suspended !== undefined) cards = cards.filter((c) => c.suspended === where.suspended);
  if (where.flag !== undefined) cards = cards.filter((c) => (c.flag || 0) === where.flag);
  if (where.minImportance !== undefined) cards = cards.filter((c) => (c.importance || 0) >= where.minImportance);
  if (where.recallMode) cards = cards.filter((c) => c.recallMode === where.recallMode);
  if (where.due === 'new') cards = cards.filter((c) => !c.suspended && c.state === 'new');
  else if (where.due) {
    const end = where.due === 'today' ? endOfToday() : where.due === 'week' ? Date.now() + 7 * DAY : Date.now();
    cards = cards.filter((c) => !c.suspended && c.state !== 'new' && c.dueAt > 0 && c.dueAt <= end);
  }
  return { cards, missing };
}

/** Cards holding some of the words, the most words first. Reading only: a write never widens its own selector. */
const rankByWords = (cards, words, names) => {
  const floor = words.length >= 4 ? 2 : 1;
  return cards
    .map((c) => { const hay = cardHaystack(c, names); return { card: c, hits: words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0) }; })
    .filter((r) => r.hits >= floor)
    .sort((x, y) => y.hits - x.hits || (y.card.importance || 0) - (x.card.importance || 0) || y.card.createdAt - x.card.createdAt);
};

/**
 * Part of a list, cut to what was asked for and to the room the chat gives
 * (`room` characters): `{ lines, head, tail }`. `head` says which part it is;
 * `tail` how to read on, or '' at the end of the list.
 */
export function pageOf(items, { offset = 0, limit, room = 0, line, gap = '\n' }) {
  const lines = [];
  let used = 0;
  for (const item of items.slice(offset, offset + limit)) {
    const text = line(item);
    if (room && lines.length && used + text.length > room) break;
    used += text.length + gap.length;
    lines.push(text);
  }
  const end = offset + lines.length;
  const head = lines.length === items.length ? '' : offset ? `, ${offset + 1} to ${end}` : `, first ${lines.length}`;
  const past = offset > 0 && offset >= items.length ? `\nThe list ends at ${items.length}: offset ${offset} is past it.` : '';
  return { lines, head, tail: past || (end < items.length ? `\n${items.length - end} more. To read on, call again with offset: ${end}.` : '') };
}

export function fcRegisterQueryTool(api, context, deps) {
  const { truncate } = deps;
  /** The stretch of a text holding the most query words: a line then shows WHY the card matched. */
  const excerptAround = (text, words, max) => {
    const flat = String(text || '').replace(/\s+/g, ' ').trim();
    if (flat.length <= max) return flat;
    const low = flat.toLowerCase();
    const hits = words.map((w) => low.indexOf(w)).filter((i) => i >= 0);
    if (hits.length === 0) return truncate(flat, max);
    let best = 0;
    let bestScore = -1;
    for (const hit of hits) {
      const start = Math.max(0, Math.min(hit - Math.floor(max / 5), flat.length - max));
      const win = low.slice(start, start + max);
      const score = words.reduce((n, w) => n + (win.includes(w) ? 1 : 0), 0);
      if (score > bestScore) { bestScore = score; best = start; }
    }
    return `${best > 0 ? '…' : ''}${flat.slice(best, best + max).trim()}${best + max < flat.length ? '…' : ''}`;
  };
  const SUSPENDED_MEANS = 'Suspended: the user took this card out of study on purpose. Leave it suspended, and do not write a new card for what it says, unless the user asks.';
  const READ_BEFORE_JUDGING = 'Each line is an excerpt. Read a card in full (action card) before saying what it covers or does not cover.';
  const cardLine = (c, names, words) => [
    `#${c.id}`, names.get(c.deckId) || `deck ${c.deckId}`,
    `Q: ${truncate(c.front, 140)}`, `A: ${words && words.length ? excerptAround(c.back, words, 220) : truncate(c.back, 160)}`,
    c.state, c.reps ? `reps ${c.reps}` : '', c.suspended ? 'suspended by the user' : '', c.tags ? `tags: ${c.tags}` : '',
    c.importance ? `importance ${c.importance}` : '', c.flag ? `flag ${flagName(c.flag)}` : '',
    c.recallMode && c.recallMode !== 'recognition' ? `mode ${c.recallMode}` : '',
  ].filter(Boolean).join(' · ');
  const cardFull = (c, names) => [
    `Card #${c.id} · deck: ${names.get(c.deckId) || c.deckId} · type: ${c.cardType}${c.suspended ? ' · suspended' : ''}`,
    `Front:\n${c.front}`, `Back:\n${c.back}`,
    c.notes ? `Notes:\n${c.notes}` : '', c.tags ? `Tags: ${c.tags}` : '',
    c.importance ? `Importance: ${c.importance}${c.importanceReason ? ` (${c.importanceReason})` : ''}` : '',
    c.flag ? `Flag: ${flagName(c.flag)}` : '',
    `Recall mode: ${c.recallMode}${c.rubric?.length ? `\nRubric:\n${c.rubric.map((pt) => `- ${pt.text}${pt.required ? '' : ' (optional)'}`).join('\n')}` : ''}`,
    `State: ${c.state} · reps ${c.reps || 0} · lapses ${c.lapses || 0}${c.dueAt ? ` · due ${new Date(c.dueAt).toLocaleDateString()}` : ''}`,
    c.suspended ? SUSPENDED_MEANS : '',
  ].filter(Boolean).join('\n');
  const breakdown = (cards, names) => {
    const by = (key) => { const m = new Map(); for (const c of cards) for (const k of key(c)) m.set(k, (m.get(k) || 0) + 1); return [...m.entries()].sort((x, y) => y[1] - x[1]); };
    const say = (pairs) => pairs.map(([k, n]) => `${k} ${n}`).join(', ') || 'none';
    const tags = by((c) => tagsOf(c));
    return [
      `By deck: ${say(by((c) => [names.get(c.deckId) || `deck ${c.deckId}`]))}`, `By state: ${say(by((c) => [c.state]))}`,
      tags.length ? `Top tags: ${say(tags.slice(0, 12))}${tags.length > 12 ? ` (${tags.length} tags in all)` : ''}` : '',
      `Suspended: ${cards.filter((c) => c.suspended).length}`,
    ].filter(Boolean).join('\n');
  };
  const fail = (content) => ({ content, isError: true });

  async function readCards({ where, room, names }) {
    if (!where.ids) return fail('Give the card ids to read, like ["#123"].');
    const found = []; const missing = []; const left = [];
    let used = 0;
    for (const id of where.ids) {
      const c = left.length ? null : await deps.card(id);
      const text = c ? cardFull(c, names) : '';
      if (left.length || found.length >= 20 || (room && found.length && used + text.length > room)) { left.push(id); continue; }
      if (!c) { missing.push(id); continue; }
      used += text.length;
      found.push(text);
    }
    const notes = [missing.length ? `No card ${idList(missing)}.` : '', left.length ? `Not shown, for want of room: ${idList(left)}. Read them in another call.` : ''].filter(Boolean);
    return found.length ? { content: [...found, ...notes].join('\n\n') } : fail(notes.join(' '));
  }

  async function similar({ call, where, decks, names, limit }) {
    const text = call.text || where.query || '';
    if (!text) return fail('similar needs text: the topic or question to compare against.');
    const deck = where.deckName ? deckByName(decks, where.deckName) : null;
    if (where.deckName && !deck) return fail(noDeck(decks, where.deckName));
    const all = await deps.allCards(deck ? deck.id : null);
    const byId = new Map(all.map((c) => [c.id, c]));
    let hits = [];
    let method = 'trigram';
    try {
      if (await deps.embeddingsReady()) {
        const vec = await deps.embeddings().embedQuery(text);
        if (Array.isArray(vec) && vec.length === FC_EMB_DIMS) {
          const k = Math.max(limit * 3, 60);
          const rows = await deps.db.all(
            `SELECT v.card_id, v.distance FROM (SELECT card_id, distance FROM fc_card_embeddings WHERE embedding MATCH ? AND k = ${k} ORDER BY distance) v
             JOIN fc_cards c ON c.id = CAST(v.card_id AS INTEGER)${deck ? ' WHERE c.deck_id = ?' : ''} ORDER BY v.distance`,
            deck ? [fcVecBlob(vec), deck.id] : [fcVecBlob(vec)],
          );
          hits = rows.map((r) => ({ id: Number(r.card_id), similarity: 1 - Number(r.distance) })).filter((h) => byId.has(h.id));
          method = 'meaning';
        }
      }
    } catch (e) { console.warn('[Flashcards] similar: embedding search skipped:', e?.message); }
    if (method === 'trigram') {
      const probe = text.toLowerCase();
      hits = all.map((c) => ({ id: c.id, similarity: fcTrigramSimilarity(probe, fcCardEmbedText(c.front, c.back).toLowerCase()) })).filter((h) => h.similarity > 0).sort((x, y) => y.similarity - x.similarity);
    }
    const probeWords = meaningWords(text);
    const list = hits.slice(0, limit).map((h) => `${Math.round(h.similarity * 100)}% · ${cardLine(byId.get(h.id), names, probeWords)}`);
    const top = hits[0]?.similarity ?? 0;
    const verdict = method === 'meaning'
      ? `Top match ${Math.round(top * 100)}%: above about 75% is usually the same topic, 60 to 75% a neighbouring one, below 60% usually not covered; read the cards to decide.`
      : `Top match ${Math.round(top * 100)}% by word overlap (embeddings unavailable): above about 50% is usually the same topic.`;
    return { content: `Closest cards to "${text}"${deck ? ` in "${deck.name}"` : ''} (by ${method}), ${list.length} of ${all.length}. ${verdict}\n${list.join('\n') || '(none)'}` };
  }

  async function duplicates({ call, where, decks, limit, offset, room }) {
    const targetDecks = where.deckName ? [deckByName(decks, where.deckName)].filter(Boolean) : decks;
    if (where.deckName && targetDecks.length === 0) return fail(noDeck(decks, where.deckName));
    const groups = [];
    const methods = new Set();
    for (const deck of targetDecks) {
      const { pairs, method } = await deps.sweepPairs(deck.id);
      methods.add(method);
      const kept = call.minSimilarity !== undefined ? pairs.filter((pr) => pr.similarity >= call.minSimilarity) : pairs;
      if (kept.length === 0) continue;
      const byId = new Map((await deps.allCards(deck.id)).map((c) => [c.id, c]));
      for (const cl of deps.clusterPairs(kept)) groups.push({ deck, cl, byId, top: Math.max(...cl.pairs.map((pr) => pr.similarity)) });
    }
    if (groups.length === 0) return { content: `No likely duplicates${targetDecks.length === 1 ? ` in "${targetDecks[0].name}"` : ' in any deck'}.` };
    groups.sort((x, y) => y.top - x.top);
    const page = pageOf(groups.map((g, i) => ({ ...g, n: i + 1 })), { offset, limit, room, gap: '\n\n', line: (g) => {
      const members = g.cl.cardIds.map((id) => {
        const c = g.byId.get(id);
        if (!c) return `  #${id}`;
        const facts = [c.state, c.reps ? `${c.reps} reviews` : 'never reviewed', c.importance ? `importance ${c.importance}` : '', c.tags ? `tags: ${c.tags}` : '', c.suspended ? 'suspended' : ''].filter(Boolean).join(', ');
        return `  #${c.id} Q: ${truncate(c.front, 100)} · A: ${truncate(c.back, 70)} [${facts}]`;
      });
      const sims = g.cl.pairs.map((pr) => `#${pr.a}~#${pr.b} ${Math.round(pr.similarity * 100)}%`).join(', ');
      return `Group ${g.n}${targetDecks.length > 1 ? ` · ${g.deck.name}` : ''} (${sims}):\n${members.join('\n')}`;
    } });
    return { content: `${plural(groups.length, 'candidate group')}${targetDecks.length === 1 ? ` in "${targetDecks[0].name}"` : ' across every deck'} (${[...methods].join('/')} scan)${page.head}. Judge each: keep the card with the review history, merge what the others add with flashcards.edit apply/merge, or delete; near-misses that test different things stay.\n\n${page.lines.join('\n\n')}${page.tail}` };
  }

  /** Filters an action does not use are refused: its answer would be about more cards than were asked for. */
  const USES = { decks: [], stats: [], deleted: [], card: ['ids'], similar: ['deckName', 'query'], duplicates: ['deckName'] };

  async function run(args, budget) {
    let call;
    try { call = readQueryCall(args); } catch (e) { return fail(`Nothing was read. ${e.message}`); }
    const { action, where } = call;
    const unused = USES[action] ? Object.keys(where).filter((k) => !USES[action].includes(k)) : [];
    if (unused.length) return fail(`Nothing was read. Action ${action} cannot filter by ${unused.join(', ')}${USES[action].length ? `; it takes ${USES[action].join(' and ')}` : ''}. Use find, count or due with those.`);
    if (call.text && action !== 'similar') return fail(`Nothing was read. text goes with action similar; for ${action} give the words in query.`);
    const decks = await deps.decks();
    const names = new Map(decks.map((d) => [d.id, d.name]));
    const limit = Math.min(200, call.limit || 30);
    const offset = call.offset || 0;
    // Room for the lines, some kept back for the words around them.
    const room = budget > 0 ? Math.max(500, budget - 600) : 0;
    const q = { call, where, decks, names, limit, offset, room };

    if (action === 'decks') return { content: decks.length === 0 ? 'No decks yet.' : decks.map((d) => `- ${d.name}: ${d.total} cards, ${d.dueCount} due, ${d.newCount} new`).join('\n') };
    if (action === 'stats') {
      const st = await deps.stats();
      return { content: [
        `Reviews today: ${st.today.reviews}${st.today.correctPct !== null ? ` (${st.today.correctPct}% correct)` : ''}`,
        `30-day retention: ${st.retention30 !== null ? `${st.retention30}%` : 'n/a'}`,
        `Cards: new ${st.counts.new}, learning ${st.counts.learning + st.counts.relearning}, reviewing ${st.counts.review}, suspended ${st.counts.suspended}, total ${st.counts.total}`,
        st.streak != null ? `Study streak: ${st.streak} days` : '',
      ].filter(Boolean).join('\n') };
    }
    if (action === 'deleted') {
      const gone = await deps.copies.deleted();
      if (gone.cards.length + gone.decks.length === 0) return { content: 'No card was deleted in the last 30 days.' };
      const whole = gone.decks.map((d) => `Deck "${d.name}" was deleted with ${plural(d.ids.length, 'card')} on ${new Date(d.at).toLocaleString()}: flashcards.edit restore with deckName brings it back whole.\n`).join('');
      if (!gone.cards.length) return { content: whole.trim() };
      const page = pageOf(gone.cards, { offset, limit, room, line: (c) => `#${c.id} · ${c.deckName || 'no deck'} · Q: ${truncate(c.front, 140)} · A: ${truncate(c.back, 100)} · ${plural(c.reviews, 'review')} · deleted ${new Date(c.at).toLocaleString()}` });
      return { content: `${whole}${plural(gone.cards.length, 'card')} deleted in the last 30 days${page.head}. flashcards.edit restore with their ids brings them back:\n${page.lines.join('\n')}${page.tail}` };
    }
    if (action === 'card') return readCards(q);
    if (action === 'similar') return similar(q);
    if (action === 'duplicates') return duplicates(q);

    if (action === 'due' && !where.due) where.due = 'now';
    const all = await deps.allCards();
    const sel = selectFrom(all, where, decks);
    if (sel.error) return fail(sel.error);
    const cards = sel.cards;
    const missing = sel.missing.length ? `\nNo card ${idList(sel.missing)}.` : '';
    const words = where.query ? meaningWords(where.query) : [];
    // No card holds every word of the query: that is a fact about the
    // words, not about coverage. Say which cards hold the most of them.
    let closest = [];
    if (cards.length === 0 && words.length > 1 && !where.matchAny && action !== 'due') {
      const rest = selectFrom(all, { ...where, query: undefined }, decks);
      if (!rest.error) closest = rankByWords(rest.cards, words, names);
    }
    const closestHead = `No card holds all of: ${words.join(', ')}. ${closest.length} hold${closest.length === 1 ? 's' : ''} some of them, closest first`;
    if (action === 'count') {
      const what = [where.query ? `about "${where.query}"` : '', where.deckName ? `in "${where.deckName}"` : '', where.tag ? `tagged ${where.tag}` : ''].filter(Boolean).join(' ');
      if (closest.length) {
        const near = closest.slice(0, Math.min(limit, 10)).map((r) => `  ${r.hits} of ${words.length} words · #${r.card.id} ${truncate(r.card.front, 90)}${r.card.suspended ? ' · suspended by the user' : ''}`).join('\n');
        return { content: `${closestHead}${closest.length > 10 ? ', first 10 (find lists them all)' : ''}:\n${near}\n${READ_BEFORE_JUDGING}${missing}` };
      }
      if (cards.length === 0) return { content: `${`0 cards ${what}`.trim()}${where.query ? '. No card holds these words. That is not yet "not covered": action similar searches by meaning.' : '.'}${missing}` };
      const sample = cards.slice(0, Math.min(limit, 10)).map((c) => `  #${c.id} ${truncate(c.front, 90)}`).join('\n');
      return { content: `${`${plural(cards.length, 'card')} ${what}`.trim()}.\n${breakdown(cards, names)}\nExamples:\n${sample}${missing}` };
    }
    if (action === 'due') {
      const summary = await deps.dueSummary();
      const head = [
        `Due now: ${summary.due} · New waiting: ${summary.fresh} · Total: ${summary.total}`,
        ...decks.map((d) => `- ${d.name}: ${d.dueCount} due, ${d.newCount} new (${d.total} cards)`),
      ];
      const page = pageOf(cards, { offset, limit, room, line: (c) => cardLine(c, names) });
      return { content: `${head.join('\n')}\n\n${plural(cards.length, 'card')} due ${where.due}${page.head}:\n${page.lines.join('\n') || '(none)'}${page.tail}` };
    }
    // find
    const cap = call.full ? Math.min(limit, CARDS_IN_FULL) : limit;
    const gap = call.full ? '\n\n' : '\n';
    if (closest.length) {
      const page = pageOf(closest, { offset, limit: cap, room, gap, line: (r) => `${r.hits} of ${words.length} words${call.full ? `\n${cardFull(r.card, names)}` : ` · ${cardLine(r.card, names, words)}`}` });
      return { content: `${closestHead}${page.head}:\n${page.lines.join(gap)}${page.tail}${call.full ? '' : `\n${READ_BEFORE_JUDGING}`}${missing}` };
    }
    if (cards.length === 0) return { content: `No cards match.${where.query ? ' No card holds these words. That is not yet "not covered": try fewer words, or action similar to search by meaning.' : ''}${missing}` };
    const sort = call.sort || 'newest';
    const sorted = [...cards].sort((x, y) => (sort === 'oldest' ? x.createdAt - y.createdAt || x.id - y.id
      : sort === 'importance' ? (y.importance || 0) - (x.importance || 0) || y.createdAt - x.createdAt
        : sort === 'due' ? (x.dueAt || Infinity) - (y.dueAt || Infinity) || x.id - y.id
          : sort === 'reps' ? (y.reps || 0) - (x.reps || 0) || x.id - y.id
            : y.createdAt - x.createdAt || x.id - y.id));
    const page = pageOf(sorted, { offset, limit: cap, room, gap, line: (c) => (call.full ? cardFull(c, names) : cardLine(c, names, words)) });
    return { content: `${cards.length} match${cards.length === 1 ? '' : 'es'}${page.head}${call.full ? page.head ? ' in full' : ', in full' : ''}:\n${call.full ? '\n' : ''}${page.lines.join(gap)}${page.tail}${words.length && !call.full ? `\n${READ_BEFORE_JUDGING}` : ''}${missing}` };
  }

  context.subscriptions.push(api.chat.registerTool('flashcards.query', {
    description:
      'Read the user\'s flashcards. Actions: find (list matching cards), count (how many, by deck/state/tag; use it for '
      + '"do I have cards on X" and "how many cards about X"), due (what is due now/today/this week, with per-deck '
      + 'totals), decks (list decks), stats (reviews, retention, counts), card (read cards in full by id; do this '
      + 'before saying a topic is or is not covered, a search line is only an excerpt), '
      + 'duplicates (scan a deck, or every deck, for near-duplicate pairs; you then judge which are true duplicates '
      + 'and use flashcards.edit to delete or merge), similar (the cards closest in MEANING to a text, for coverage '
      + 'questions and for thinning a chapter), deleted (cards deleted in the last 30 days, which flashcards.edit restore '
      + 'brings back). Every card is identified by #id. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['find', 'count', 'due', 'decks', 'stats', 'card', 'duplicates', 'similar', 'deleted'] },
        text: { type: 'string', description: 'similar: the topic or question to compare against.' },
        full: { type: 'boolean', description: 'find: return every card\'s complete front, back and notes instead of one line each (max 100 a call).' },
        sort: { type: 'string', enum: ['newest', 'oldest', 'importance', 'due', 'reps'], description: 'find: order of the list (default newest).' },
        where: WHERE_SCHEMA,
        ids: { type: 'array', items: { type: 'string' }, description: 'card: the ids to read in full. Shortcut for where.ids.' },
        deckName: { type: 'string', description: 'duplicates: the deck to scan (omit to scan every deck). Shortcut for where.deckName.' },
        query: { type: 'string', description: 'Shortcut for where.query.' },
        matchAny: { type: 'boolean', description: 'Shortcut for where.matchAny.' },
        tag: { type: 'string', description: 'Shortcut for where.tag.' },
        state: { type: 'string', enum: FC_CARD_STATES, description: 'Shortcut for where.state.' },
        suspended: { type: 'boolean', description: 'Shortcut for where.suspended.' },
        flag: { type: 'string', enum: FC_FLAG_WORDS, description: 'Shortcut for where.flag.' },
        minImportance: { type: 'number', description: 'Shortcut for where.minImportance.' },
        recallMode: { type: 'string', enum: FC_RECALL_WORDS, description: 'Shortcut for where.recallMode.' },
        due: { type: 'string', enum: FC_DUE_WINDOWS, description: 'due: the window (default now). Shortcut for where.due.' },
        limit: { type: 'number', description: 'Cards or groups to list (default 30, max 200).' },
        offset: { type: 'number', description: 'Skip this many of the list: how to read on when a list stopped early.' },
        minSimilarity: { type: 'number', description: 'duplicates: only pairs at least this similar, 0 to 1 (default the app threshold).' },
      },
      required: ['action'],
    },
    requiresConfirmation: false,
    handler: async (args, _token, invocation) => {
      try { return await run(args, Number(invocation?.resultCharBudget) || 0); } catch (err) { return fail(`Failed: ${err.message}`); }
    },
  }));
}
