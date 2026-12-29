// tool-values.js: how Budget's AI tools read what a model sent and show it a
// row. Pure, so each rule is tested without a database.
//
// Reading: a value not given, null and "" all mean "leave it"; a value that
// cannot be read is an error naming what is accepted, never dropped and never
// turned into a default. Money crosses this line in dollars both ways: the
// ledger's cents never reach the model, so it cannot send cents back as
// dollars.

/** The sign of an amount, in the words every schema carries. */
export const AMOUNT_RULE = 'Dollars, not cents: 45 is $45.00. Positive is money out (a purchase, a fee); negative is money in (a refund is a negative purchase). '
  + 'Income (tx_type deposit) is always stored negative, and a transfer keeps the side it is on, whichever sign you send.';

/** What a model can put right by itself: said back to it, with nothing done. */
export class ToolInputError extends Error {}

const shown = (v) => {
  const text = typeof v === 'string' ? `"${v}"` : JSON.stringify(v);
  return text && text.length > 80 ? `${text.slice(0, 80)}…` : String(text);
};
const isGiven = (v) => v !== undefined && v !== null && !(typeof v === 'string' && !v.trim());

/** Refuse any argument the tool does not read: a dropped one would run another call than the one asked for. */
export function checkNames(args, allowed) {
  const unknown = Object.keys(args || {}).filter((k) => !allowed.includes(k) && isGiven(args[k]));
  if (unknown.length) throw new ToolInputError(`No argument ${unknown.map((k) => `"${k}"`).join(', ')}. Accepted: ${allowed.join(', ')}.`);
}

export function readText(v, name) {
  if (!isGiven(v)) return undefined;
  if (typeof v !== 'string' && typeof v !== 'number') throw new ToolInputError(`${name} must be text; got ${shown(v)}.`);
  return String(v).trim();
}

export function needText(v, name, what = '') {
  const text = readText(v, name);
  if (text === undefined) throw new ToolInputError(`${name} is required${what ? `: ${what}` : ''}`);
  return text;
}

function readNumber(v, name, accepted) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*[-+]?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new ToolInputError(`${name} could not be read: ${shown(v)}. Send ${accepted}.`);
  return n;
}

/** Dollars as sent, in whole cents; undefined when not given. */
export function readCents(v, name = 'amount') {
  if (!isGiven(v)) return undefined;
  const n = readNumber(v, name, 'a plain number of dollars, such as 45 or 45.5, with no $ or comma');
  const cents = Math.round(n * 100);
  if (!Number.isSafeInteger(cents) || Math.abs(n * 100 - cents) > 1e-4) throw new ToolInputError(`${name} must be dollars and whole cents, such as 45.25; got ${shown(v)}.`);
  return cents === 0 ? 0 : cents;
}

/** A whole number from `min`; above `max` is `max` (a capped read says what it left out). */
export function readCount(v, name, { fallback, min = 1, max = Number.MAX_SAFE_INTEGER }) {
  if (!isGiven(v)) return fallback;
  const n = readNumber(v, name, `a whole number from ${min}`);
  if (!Number.isInteger(n) || n < min) throw new ToolInputError(`${name} must be a whole number from ${min}; got ${shown(v)}.`);
  return Math.min(n, max);
}

export function readFlag(v, name) {
  if (!isGiven(v)) return undefined;
  const s = String(v).trim().toLowerCase();
  if (s === 'true') return true;
  if (s === 'false') return false;
  throw new ToolInputError(`${name} must be true or false; got ${shown(v)}.`);
}

export function readChoice(v, name, allowed, hint = '') {
  if (!isGiven(v)) return undefined;
  const hit = allowed.find((a) => a.toLowerCase() === String(v).trim().toLowerCase());
  if (!hit) throw new ToolInputError(`${name} must be one of ${allowed.join(', ')}; got ${shown(v)}.${hint ? ` ${hint}` : ''}`);
  return hit;
}

/** Whether 'YYYY-MM-DD' is a day of the calendar: a February 30 is not. */
export function isRealDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

export function readDay(v, name) {
  if (!isGiven(v)) return undefined;
  const text = String(v).trim();
  if (!isRealDay(text)) throw new ToolInputError(`${name} must be a real date as YYYY-MM-DD; got ${shown(v)}.`);
  return text;
}

export function readMonth(v, name) {
  if (!isGiven(v)) return undefined;
  const text = String(v).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) throw new ToolInputError(`${name} must be a month as YYYY-MM, such as 2027-01; got ${shown(v)}.`);
  return text;
}

/** First day to last, checked against each other. */
export function checkSpan(from, to) {
  if (from && to && from > to) throw new ToolInputError(`from (${from}) is after to (${to}). Give both ends of the span, the earlier first.`);
}

/** The names of fields to empty. */
export function readClear(v, allowed) {
  if (!isGiven(v)) return [];
  const list = Array.isArray(v) ? v : [v];
  return [...new Set(list.map((x) => readChoice(x, 'clear', allowed)).filter(Boolean))];
}

/** The text a rule matches, usable as it is asked to match. */
export function checkRulePattern(pattern, matchType) {
  if (pattern.length < 2) throw new ToolInputError(`merchant must be at least 2 characters; "${pattern}" would match almost every payee.`);
  if (matchType !== 'regex') return;
  let re;
  try { re = new RegExp(pattern, 'i'); } catch (err) { throw new ToolInputError(`merchant is not a valid regex: ${err.message}. For plain text use matchType contains.`); }
  if (re.test('')) throw new ToolInputError(`The regex "${pattern}" matches every payee. Make it name the merchant.`);
}

/**
 * The cents to store for a row of this type. Income is money in, so negative
 * whatever sign it came with; a transfer's sign says which of its two
 * accounts the row stands on, so it stays as the row has it.
 */
export function storedCents(cents, txType, currentCents = 0) {
  const size = Math.abs(cents);
  if (txType === 'deposit') return size === 0 ? 0 : -size;
  if (txType === 'transfer' && size !== 0) return currentCents < 0 ? -size : size;
  return cents;
}

export const dollars = (cents) => Math.round(Number(cents) || 0) / 100;

function direction(cents, txType) {
  if (txType === 'transfer') return 'between your own accounts';
  if (!cents) return 'no amount';
  if (cents > 0) return txType === 'deposit' ? 'needs checking: typed as income but stored as money out' : 'money out';
  return txType === 'purchase' ? 'money in (a refund)' : 'money in';
}

/** A ledger row as the model reads it: dollars, and the names the write tools take. */
export function txForModel(row, { full = false } = {}) {
  const cents = Number(row.amount_cents) || 0;
  const out = {
    id: row.id,
    transaction_date: row.transaction_date,
    merchant: row.merchant ?? null,
    amount: dollars(cents),
    direction: direction(cents, row.tx_type),
    tx_type: row.tx_type ?? null,
    category: row.category_name ?? null,
    status: row.status,
  };
  if (row.currency && row.currency !== 'USD') out.currency = row.currency;
  if (row.card_last_four) out.card_last_four = row.card_last_four;
  if (row.notes) out.notes = row.notes;
  if (!full) return out;
  const known = new Set([...Object.keys(out), 'amount_cents', 'category_id', 'category_name']);
  for (const [k, v] of Object.entries(row)) {
    if (known.has(k) || v === null || v === undefined || v === '') continue;
    if (k.endsWith('_cents')) out[k.slice(0, -'_cents'.length)] = dollars(v);
    else out[k] = v;
  }
  return out;
}

/**
 * A page of a list as text: the counts first, so a cut anywhere later still
 * leaves them, and as many rows as fit in `room` characters (the chat's own
 * limit for one answer). `more` says what is left and how to read it.
 */
export function pageText({ head = {}, key, rows, total, offset = 0, room = 0 }) {
  const build = (n) => {
    const next = offset + n;
    const left = Math.max(0, total - next);
    return JSON.stringify({
      ...head,
      total,
      shown: n,
      ...(offset ? { offset } : {}),
      ...(left ? { more: n
        ? `${left} more not shown. Call again with offset ${next}. Do not count or add up these rows as if they were all.`
        : 'The next row does not fit in one answer.' } : {}),
      [key]: rows.slice(0, n),
    });
  };
  let n = rows.length;
  let text = build(n);
  while (room > 0 && text.length > room && n > 1) {
    n = Math.max(1, Math.min(n - 1, Math.floor(n * (room / text.length))));
    text = build(n);
  }
  return text;
}
