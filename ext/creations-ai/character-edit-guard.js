// character-edit-guard.js — Creations' character tools: what a chat edit may not do by accident
//
// A model tends to send the line it changed and take the rest of the field as
// kept. Written as the field, that line erases a page of backstory. So a text
// that would lose most of a long field is refused with what would go, unless
// the call says the user wants it that short; and a field is emptied only
// when it is named. Pure functions, no imports.

/** A field, or a section of one, this long that would lose more than half of itself is refused. */
const LONG_TEXT = 300;
/** How much of what would be lost a refusal shows. */
const SHOWN = 2500;

const chars = (t) => String(t || '').trim().length;
const num = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/**
 * The fields an `erase` or `shorten` argument names: `{ keys, problems }`.
 * One name or a list of them; `fieldOf(name)` gives a name's field, or nothing.
 */
export function eraseList(value, argument, fieldOf) {
  const keys = [];
  const problems = [];
  for (const raw of value == null || value === '' ? [] : Array.isArray(value) ? value : [value]) {
    const key = typeof raw === 'string' ? fieldOf(raw) : undefined;
    if (key === 'name' && argument === 'erase') problems.push('erase names the name: a character keeps one. To rename, send name in changes.');
    else if (!key) problems.push(`${argument} names ${JSON.stringify(raw)}, which is not a field: it is a list of field names, like ["backstory"].`);
    else if (!keys.includes(key)) keys.push(key);
  }
  return { keys, problems };
}

/**
 * Why a field may not become `next`, or ''. `sent` is what the call held: the
 * whole field, or only the sections that change, which are then judged
 * against the ones they replace.
 */
export function lossOf(key, before, next, sent) {
  const was = chars(before);
  const goes = was - chars(next);
  const replaced = goes + chars(sent);
  if (replaced < LONG_TEXT || chars(sent) * 2 >= replaced) return '';
  const old = String(before).trim();
  return `${key} would go from ${num(was)} characters to ${num(chars(next))}, and most of what it says would be lost. It says now:\n${old.length > SHOWN ? `${old.slice(0, SHOWN)}...` : old}\n  Send it whole with your change in it; if the user wants it that short, name it in "shorten".`;
}

/** " (1,900 characters, now 1,950)", for the answer's line about a field. */
export function sizeText(before, after) {
  return chars(after) ? ` (${num(chars(before))} characters, now ${num(chars(after))})` : ` (${num(chars(before))} characters)`;
}

/** Why an edit that changed nothing changed nothing, when it is not that the card says it already. */
export function heldBack(plan) {
  return plan.notes.some((n) => /came empty/.test(n)) ? 'the fields came empty, and an empty field is left as it is' : '';
}

const kindProblem = (args, wants) => {
  for (const [key, ok, want] of wants) if (args[key] !== undefined && args[key] !== null && args[key] !== '' && !ok(args[key])) return `${key} must be ${want}; got ${JSON.stringify(args[key]).slice(0, 80)}.`;
  return '';
};
const isTrueOrFalse = (v) => typeof v === 'boolean';

/** Why a find cannot be run as asked: a filter it cannot read would answer about the whole roster. '' when it can. */
export function findArgsProblem(args) {
  return kindProblem(args || {}, [
    ['query', (v) => typeof v === 'string', 'words, as text'],
    ['names', (v) => typeof v === 'string' || (Array.isArray(v) && v.every((n) => typeof n === 'string')), 'a list of names'],
    ['full', isTrueOrFalse, 'true or false'],
    ['offset', (v) => Number.isInteger(v) && v >= 0, 'a whole number, 0 or more'],
  ]);
}

/** Why an edit call cannot be read, or ''. `changes` is parsed already when it came as JSON text. */
export function editArgsProblem(args) {
  const wrong = kindProblem(args, [
    ['changes', (v) => typeof v === 'object' && !Array.isArray(v), 'an object of the fields that change, like {"appearance": "..."}'],
    ['undo', isTrueOrFalse, 'true or false'],
    ['allowSameName', isTrueOrFalse, 'true or false'],
  ]);
  if (wrong || args.undo !== true) return wrong;
  const more = ['changes', 'erase', 'connect', 'disconnect'].filter((k) => args[k] && Object.keys(args[k]).length);
  return more.length ? `undo goes alone, and ${more.join(', ')} came with it: undo first, then change it in another call.` : '';
}

/** The changed fields a card read back from its file does not hold as planned. */
export function notStored(plan, sheet) {
  return plan.changed.map((c) => c.key).filter((k) => String(sheet[k] || '').trim() !== String(plan.sheet[k] || '').trim());
}
