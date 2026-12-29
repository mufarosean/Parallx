// cardEdits.js — what an edit does to the cards it names, worked out before anything is written
//
// Pure functions over cards: which patch each card gets, what would be lost
// without anyone having said so (then the edit is refused), and the words
// that say what changed. The tool that writes is chatEdit.js.

import { FC_FLAG_WORDS, readNewCard } from './toolArgs.js';

/** Text this long that would lose more than half of itself is a rewrite nobody asked to be short. */
const LONG_TEXT = 300;

export const clipText = (t, max) => { const flat = String(t || '').replace(/\s+/g, ' ').trim(); return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat; };
export const tagsOf = (card) => String(card.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
export const idList = (ids) => ids.map((id) => `#${id}`).join(', ');
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const has = (list, tag) => list.some((t) => t.toLowerCase() === tag.toLowerCase());
const rubricLines = (card) => (card.rubric || []).map((p) => (p.required ? p.text : `${p.text} (optional)`));

/** A card's tags after an edit: added and removed ones by name, all of them only when a whole list was sent. */
function tagsAfter(card, set, cleared) {
  let tags = cleared ? [] : set.tags ? [...set.tags] : tagsOf(card);
  for (const t of set.addTags || []) if (!has(tags, t)) tags.push(t);
  if (set.removeTags) tags = tags.filter((t) => !has(set.removeTags, t));
  return tags;
}

function refuseLoss(card, field, before, after, set) {
  if (set.shorten || before.length < LONG_TEXT || after.length * 2 >= before.length) return;
  throw new Error(`the new ${field} of #${card.id} has ${after.length} characters where the card has ${before.length}, so most of it would be lost. It says now:\n${clipText(before, 1200)}\nSend the whole ${field} with your change in it, or shorten: true in set when the user wants it that short.`);
}

/**
 * The patch each target gets from `set` (as readSet read it): `Map(id → patch)`.
 * Throws when the edit would lose something it does not name.
 */
export function planUpdate(targets, set) {
  const clear = set.clear || [];
  const both = clear.filter((k) => set[k] !== undefined);
  if (both.length) throw new Error(`${both.join(', ')} is both set and in clear: say one or the other.`);
  if (!Object.keys(set).some((k) => !['replaceTags', 'shorten'].includes(k))) {
    throw new Error('set changes nothing. It takes front, back, notes, addTags, removeTags, tags with replaceTags, deckName, suspended, flag, importance, importanceReason, recallMode, rubric, and clear for the fields to empty.');
  }
  if ((set.front !== undefined || set.back !== undefined) && targets.length > 1) throw new Error('front and back can only be set on a single card; select one id.');
  if (targets.length > 1) {
    for (const [field, own] of [['notes', (c) => String(c.notes || '').trim()], ['rubric', (c) => rubricLines(c).join('\n')]]) {
      if (set[field] === undefined) continue;
      const theirs = targets.filter((c) => own(c));
      if (theirs.length) throw new Error(`${plural(theirs.length, 'card')} (${idList(theirs.slice(0, 20).map((c) => c.id))}) already ha${theirs.length === 1 ? 's' : 've'} ${field} of their own, which this would overwrite. Change those one card at a time.`);
    }
  }
  if (set.tags && !set.replaceTags) {
    const losing = targets.filter((c) => tagsOf(c).some((t) => !has(set.tags, t) && !has(set.removeTags || [], t)));
    if (losing.length) {
      const lost = [...new Set(losing.flatMap((c) => tagsOf(c).filter((t) => !has(set.tags, t) && !has(set.removeTags || [], t))))];
      throw new Error(`tags replaces every tag, and ${plural(losing.length, 'card')} would lose ${lost.slice(0, 20).join(', ')}${lost.length > 20 ? ` and ${lost.length - 20} more` : ''}. To add tags use addTags, to take some off use removeTags; send replaceTags: true with tags only when the user wants the others gone.`);
    }
  }
  const patches = new Map();
  for (const card of targets) {
    const patch = {};
    for (const field of ['front', 'back', 'notes']) {
      if (set[field] === undefined) continue;
      refuseLoss(card, field, String(card[field] || ''), set[field], set);
      patch[field] = set[field];
    }
    if (set.rubric) {
      const now = rubricLines(card);
      if (!set.shorten && now.length - set.rubric.length > 1) throw new Error(`the new rubric of #${card.id} has ${plural(set.rubric.length, 'point')} where the card has ${now.length}: ${now.join(' / ')}. Send every point, or shorten: true in set when the user wants fewer.`);
      patch.rubric = set.rubric;
    }
    for (const field of ['suspended', 'flag', 'importance', 'importanceReason', 'recallMode']) if (set[field] !== undefined) patch[field] = set[field];
    if (set.tags || set.addTags || set.removeTags || clear.includes('tags')) patch.tags = tagsAfter(card, set, clear.includes('tags')).join(',');
    if (clear.includes('notes')) patch.notes = '';
    if (clear.includes('flag')) patch.flag = 0;
    if (clear.includes('importance')) patch.importance = 0;
    if (clear.includes('importanceReason')) patch.importanceReason = '';
    if (clear.includes('rubric')) patch.rubric = [];
    patches.set(card.id, patch);
  }
  return patches;
}

/** The fields an edit names, for its first line: "back, tags, flag Red". */
export function fieldWords(set) {
  const words = [];
  for (const f of ['front', 'back', 'notes']) if (set[f] !== undefined) words.push(f);
  if (set.tags || set.addTags || set.removeTags) words.push('tags');
  if (set.suspended !== undefined) words.push(set.suspended ? 'suspended' : 'unsuspended');
  if (set.flag !== undefined) words.push(`flag ${flagWord(set.flag)}`);
  if (set.importance !== undefined) words.push(`importance ${set.importance}`);
  if (set.importanceReason !== undefined) words.push('importance reason');
  if (set.recallMode) words.push(`recall mode ${set.recallMode}`);
  if (set.rubric) words.push(`rubric (${plural(set.rubric.length, 'point')})`);
  if (set.deckName) words.push(`deck "${set.deckName}"`);
  for (const f of set.clear || []) words.push(`${f} cleared`);
  return words.join(', ');
}
const flagWord = (v) => { const w = FC_FLAG_WORDS[v || 0] || 'none'; return w === 'none' ? w : w[0].toUpperCase() + w.slice(1); };

/** What is different between a card before and after, in words; [] when nothing is. */
export function cardDiff(before, after, deckNames) {
  const out = [];
  const say = (name, a, b) => { if (a !== b) out.push(`${name} ${a || 'none'} → ${b || 'none'}`); };
  for (const f of ['front', 'back', 'notes']) {
    const a = String(before[f] || ''); const b = String(after[f] || '');
    if (a !== b) out.push(`${f} "${clipText(a, 80)}" (${a.length} characters) → "${clipText(b, 80)}" (${b.length})`);
  }
  if (before.tags !== after.tags) {
    const was = tagsOf(before); const is = tagsOf(after);
    const gone = was.filter((t) => !has(is, t)); const come = is.filter((t) => !has(was, t));
    if (gone.length) out.push(`tags removed: ${gone.join(', ')}`);
    if (come.length) out.push(`tags added: ${come.join(', ')}`);
    if (gone.length || come.length) out.push(`tags now: ${is.join(', ') || 'none'}`);
  }
  say('flag', flagWord(before.flag), flagWord(after.flag));
  say('importance', String(before.importance || 0), String(after.importance || 0));
  say('importance reason', before.importanceReason, after.importanceReason);
  say('recall mode', before.recallMode, after.recallMode);
  if (!!before.suspended !== !!after.suspended) out.push(after.suspended ? 'now suspended' : 'no longer suspended');
  if (rubricLines(before).join('\n') !== rubricLines(after).join('\n')) out.push(`rubric ${plural(rubricLines(before).length, 'point')} → ${rubricLines(after).length}`);
  if (before.deckId !== after.deckId) out.push(`deck ${deckNames.get(before.deckId) || before.deckId} → ${deckNames.get(after.deckId) || after.deckId}`);
  return out;
}

/** The text of cards about to go that the kept card does not hold. */
export function textNotCarried(keep, gone) {
  const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const kept = [keep.front, keep.back, keep.notes].map(flat).join('\n');
  return gone.map((c) => {
    const parts = [['Q', c.front], ['A', c.back], ['Notes', c.notes]].filter(([, t]) => flat(t) && !kept.includes(flat(t)));
    return parts.length ? `  #${c.id} ${parts.map(([k, t]) => `${k}: ${clipText(t, 300)}`).join(' · ')}` : '';
  }).filter(Boolean);
}

const sameCardKey = (front, back) => [front, back].map((t) => String(t).replace(/<br\s*\/?\s*>/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase()).join('\u0001');

/**
 * The cards of a create call: `make` those to write, `skipped` a sentence for
 * each that is not (unreadable, no front or back, or there already), numbered
 * as they were sent. `existing` is what the deck holds.
 */
export function planCreate(cards, existing) {
  const make = [];
  const skipped = [];
  const seen = new Map(existing.map((c) => [sameCardKey(c.front, c.back), `#${c.id}`]));
  let there = 0;
  cards.forEach((given, i) => {
    const n = i + 1;
    let card;
    try { card = readNewCard(given, n); } catch (e) { skipped.push(e.message); return; }
    const lacks = ['front', 'back'].filter((k) => !card[k]);
    if (lacks.length) { skipped.push(`card ${n} has no ${lacks.join(' and no ')}.`); return; }
    const key = sameCardKey(card.front, card.back);
    if (seen.has(key)) { there++; skipped.push(`card ${n} is in the deck already, as ${seen.get(key)}.`); return; }
    seen.set(key, `card ${n} of this call`);
    make.push(card);
  });
  return { make, skipped, there };
}
