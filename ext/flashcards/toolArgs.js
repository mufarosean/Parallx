// toolArgs.js — reading what a model sends to the flashcard tools, strictly
//
// A filter that is dropped widens a write to the whole deck, and a value read
// as a default clears what the card had. So everything a call carries is
// either read exactly or refused in words that name what is accepted. A value
// not given, null, "" and an empty list all mean "not said"; clearing a field
// has its own argument (`set.clear`).

export const FC_FLAG_WORDS = ['none', 'red', 'amber', 'green', 'blue'];
export const FC_CARD_STATES = ['new', 'learning', 'review', 'relearning'];
export const FC_DUE_WINDOWS = ['now', 'today', 'week', 'new'];
export const FC_RECALL_WORDS = ['recognition', 'conceptual', 'list', 'formula'];
export const FC_CLEARABLE = ['notes', 'tags', 'flag', 'importance', 'importanceReason', 'rubric'];
/** As the card keeps them: a longer rubric or reason is refused, not cut. */
const RUBRIC_MOST = 12;
const REASON_MOST = 300;

export const absent = (v) => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);

const shown = (v) => { const s = JSON.stringify(v) ?? String(v); return s.length > 60 ? `${s.slice(0, 57)}...` : s; };
const bad = (want, v) => { throw new Error(`must be ${want}; got ${shown(v)}`); };

const text = (v) => (typeof v === 'string' ? v.trim() : bad('text', v));
const flagOn = (v) => (typeof v === 'boolean' ? v : bad('true or false, without quotes', v));
const oneOf = (words) => (v) => {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return words.includes(s) ? s : bad(`one of ${words.join(', ')}`, v);
};
const numberIn = (min, max) => (v) => (typeof v === 'number' && v >= min && v <= max ? v : bad(max === Infinity ? `a number, ${min} or more` : `a number from ${min} to ${max}`, v));
const countFrom = (min) => (v) => (Number.isInteger(v) && v >= min ? v : bad(`a whole number, ${min} or more`, v));

/** The value a flag word stands for: 0 none, 1 red, 2 amber, 3 green, 4 blue. */
const flag = (v) => {
  const s = String(v).trim().toLowerCase();
  const at = FC_FLAG_WORDS.indexOf(s);
  return at >= 0 ? at : bad(`one of ${FC_FLAG_WORDS.join(', ')}`, v);
};

/** One card id: 12, "12", "#12" or "card #12", and nothing looser. */
export function readCardId(v) {
  const m = /^(?:card\s*)?#?(\d+)$/i.exec(typeof v === 'number' || typeof v === 'string' ? String(v).trim() : '');
  return m && Number(m[1]) > 0 ? Number(m[1]) : bad('a card id like "#123"', v);
}
const cardIds = (v) => [...new Set((Array.isArray(v) ? v : [v]).map(readCardId))];

/** Tags as a list; a tag cannot hold a comma, so "a, b" is two. */
const tagList = (v) => {
  if (!Array.isArray(v) || v.some((t) => typeof t !== 'string')) bad('a list of tags like ["ch2"]', v);
  return [...new Set(v.flatMap((t) => t.split(',')).map((t) => t.trim().replace(/^#/, '')).filter(Boolean))];
};
const oneTag = (v) => text(v).replace(/^#/, '').trim();
const points = (v) => {
  const list = typeof v === 'string' ? v.split('\n') : v;
  if (!Array.isArray(list) || list.some((p) => typeof p !== 'string')) bad('a list of points, each a string', v);
  const kept = list.flatMap((p) => p.split('\n')).map((p) => p.trim()).filter(Boolean);
  return kept.length <= RUBRIC_MOST ? kept : bad(`at most ${RUBRIC_MOST} points`, `${kept.length} points`);
};
const reason = (v) => (text(v).length <= REASON_MOST ? text(v) : bad(`at most ${REASON_MOST} characters`, `${text(v).length} characters`));
const clearList = (v) => (Array.isArray(v) ? v : [v]).map((k) => (FC_CLEARABLE.includes(k) ? k : bad(`a list of ${FC_CLEARABLE.join(', ')}`, v)));
const asIs = (v) => v;

export const FC_WHERE = {
  deckName: text, ids: cardIds, tag: oneTag, query: text, matchAny: flagOn, state: oneOf(FC_CARD_STATES), suspended: flagOn,
  flag, minImportance: numberIn(0, 100), recallMode: oneOf(FC_RECALL_WORDS), due: oneOf(FC_DUE_WINDOWS),
};
const CARD_FIELDS = { front: text, back: text, notes: text, tags: tagList, importance: numberIn(0, 100), importanceReason: reason, recallMode: oneOf(FC_RECALL_WORDS), rubric: points };
const SET_FIELDS = { ...CARD_FIELDS, addTags: tagList, removeTags: tagList, replaceTags: flagOn, deckName: text, suspended: flagOn, flag, clear: clearList, shorten: flagOn };
const CHANGE_FIELDS = { op: oneOf(['update', 'delete', 'merge']), ids: cardIds, set: asIs, keepId: readCardId, mergeIds: cardIds };
const EDIT_FIELDS = {
  action: oneOf(['create', 'update', 'delete', 'merge', 'apply', 'restore']), keepId: readCardId, mergeIds: cardIds, changes: asIs, deckName: text,
  cards: asIs, ids: cardIds, where: asIs, set: asIs, dryRun: flagOn, expectCount: countFrom(1), redo: flagOn,
};
const QUERY_FIELDS = {
  ...FC_WHERE, action: oneOf(['find', 'count', 'due', 'decks', 'stats', 'card', 'duplicates', 'similar', 'deleted']), text, full: flagOn,
  sort: oneOf(['newest', 'oldest', 'importance', 'due', 'reps']), where: asIs, limit: countFrom(1), offset: countFrom(0), minSimilarity: numberIn(0, 1),
};

/** What a wrong name was probably meant to be. */
const MEANT = { tags: 'tag', deck: 'deckName', name: 'deckName', id: 'ids', cards: 'ids', text: 'query', search: 'query', importance: 'minImportance', question: 'front', answer: 'back', tag: 'tags' };

/** `given` read by `fields`: only what was said, each value exact. Throws naming every key and value it cannot read. */
function readFields(given, fields, place) {
  if (absent(given)) return {};
  const inside = place ? `${place}.` : '';
  if (typeof given !== 'object' || Array.isArray(given)) throw new Error(`${place || 'the arguments'} must be an object with any of ${Object.keys(fields).join(', ')}; got ${shown(given)}.`);
  const out = {};
  const wrong = [];
  let unknown = false;
  for (const [key, value] of Object.entries(given)) {
    if (!Object.prototype.hasOwnProperty.call(fields, key)) {
      unknown = true;
      const meant = MEANT[key];
      wrong.push(`${inside}${key} is not a field${meant && fields[meant] ? `: did you mean ${meant}?` : '.'}`);
      continue;
    }
    if (absent(value)) continue;
    try { out[key] = fields[key](value); } catch (e) { wrong.push(`${inside}${key} ${e.message}.`); }
  }
  if (unknown) wrong.push(`${place || 'The call'} takes ${Object.keys(fields).join(', ')}.`);
  if (wrong.length) throw new Error(wrong.join(' '));
  return out;
}

export const readWhere = (given) => readFields(given, FC_WHERE, 'where');
export const readSet = (given) => readFields(given, SET_FIELDS, 'set');
export const readNewCard = (given, n) => readFields(given, CARD_FIELDS, `card ${n}`);
export const readChange = (given, n) => readFields(given, CHANGE_FIELDS, `change ${n}`);

/** Whether a selector names any cards: `matchAny` alone does not. */
export const namesCards = (where) => Object.keys(where).some((k) => k !== 'matchAny');

/** An edit call, its selector read; `ids` beside `where` are part of it. */
export function readEditCall(args) {
  const call = readFields(args, EDIT_FIELDS, '');
  if (!call.action) throw new Error('action must be create, update, delete, merge, apply or restore.');
  const where = readWhere(call.where);
  if (call.ids && where.ids && call.ids.join() !== where.ids.join()) throw new Error('ids and where.ids name different cards: send one of them.');
  return { ...call, where: call.ids ? { ...where, ids: call.ids } : where };
}

/** A query call; every selector field may be written beside `where` or inside it. */
export function readQueryCall(args) {
  const call = readFields(args, QUERY_FIELDS, '');
  const where = readWhere(call.where);
  for (const key of Object.keys(FC_WHERE)) {
    if (call[key] === undefined) continue;
    if (where[key] !== undefined && String(where[key]) !== String(call[key])) throw new Error(`${key} is given twice, as ${shown(call[key])} and as ${shown(where[key])} in where: send one of them.`);
    where[key] = call[key];
  }
  return { ...call, action: call.action || 'find', where };
}
