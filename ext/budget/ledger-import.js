// ledger-import.js: where one imported line lands in the ledger, so a checking
// or savings month can be balanced (start balance email + the month's rows =
// end balance email). Three questions the sync asks of each line:
//   • which date: emailWindowDate keeps a date the model read only when it is
//     a real date close to its email;
//   • which account, signed how: placeImportedItem (a transfer names both its
//     ends; a line with no account takes your only one of its kind);
//   • already in: findImportDuplicate.
// amount_cents is always "+ = out of account_id"; counter_account_id is where
// a transfer's money went (migration budget_019).

import { normalizeMerchant } from './past-choices.js';

/** 'YYYY-MM-DD' moved by whole days (UTC arithmetic, so no clock change shifts it). */
export function addDays(ymd, days) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// A statement-style alert can describe last month; a scheduled payment can be
// announced a few days ahead. Anything further from its email (a year typed
// as 2326, a February 30, a date from another email) takes the email's own date,
// and `misread` says what was read so the row can carry it.
const EMAIL_DATE_DAYS_BEFORE = 45;
const EMAIL_DATE_DAYS_AFTER = 3;

/** The date to store for what the model `read`, given the email's own local day. */
export function emailWindowDate(read, emailDay) {
  const text = typeof read === 'string' ? read.trim() : '';
  const real = /^\d{4}-\d{2}-\d{2}$/.test(text) && addDays(text, 0) === text;
  if (real && text >= addDays(emailDay, -EMAIL_DATE_DAYS_BEFORE) && text <= addDays(emailDay, EMAIL_DATE_DAYS_AFTER)) {
    return { date: text, misread: null };
  }
  return { date: emailDay, misread: text ? text.slice(0, 40).replace(/[\]\n]/g, ' ') : null };
}

/**
 * Which account an imported item belongs to, and how it is signed there.
 * A transfer names both ends: account_id = where the money left,
 * counter_account_id = where it went, the amount positive. When only the
 * receiving end is known the row sits on that account as money in and goes to
 * Review to ask where it came from. An item with no account named takes your
 * only account of its kind, if you have just one; otherwise Review asks which.
 * `deps`: { db, upsertAccount, normalizeAccountKind, dollarsToCents } from the sync.
 * Returns { accountId, counterId, cents (null: keep the model's), review, tags }.
 */
export async function placeImportedItem(deps, item, txType, kindHint) {
  const { db, upsertAccount, normalizeAccountKind, dollarsToCents } = deps;
  const out = { accountId: null, counterId: null, cents: null, review: false, tags: [] };
  if (txType === 'transfer' && (item.from_last_four || item.to_last_four)) {
    const kindFor = (l4) => (l4 && l4 === item.card_last_four ? kindHint : 'other');
    const from = item.from_last_four ? await upsertAccount(item.from_last_four, kindFor(item.from_last_four), null) : null;
    const to = item.to_last_four ? await upsertAccount(item.to_last_four, kindFor(item.to_last_four), null) : null;
    const size = Math.abs(dollarsToCents(item.amount));
    if (from) {
      out.accountId = from.id;
      out.counterId = to && to.id !== from.id ? to.id : null;
      out.cents = size;
      return out;
    }
    if (to) {
      out.accountId = to.id;
      out.cents = -size;
      out.review = true;
      out.tags.push('[transfer: account it came from not named]');
      return out;
    }
  }
  if (item.card_last_four) {
    const acct = await upsertAccount(item.card_last_four, kindHint, null);
    out.accountId = acct ? acct.id : null;
    return out;
  }
  const kind = normalizeAccountKind(kindHint);
  const only = kind !== 'other'
    ? await db.all('SELECT id FROM accounts WHERE kind=? AND archived=0 LIMIT 2', [kind]).catch(() => [])
    : [];
  if (only.length === 1) { out.accountId = only[0].id; return out; }
  out.review = true;
  out.tags.push('[account: not named in the email]');
  return out;
}

const payeeKey = (m) => (m ? (normalizeMerchant(m) || String(m).trim().toLowerCase()) : '');

/**
 * An earlier row that is likely the same money: the same amount within two
 * days, and the same payee once spelling is set aside (rows from the same
 * email included); with no payee, the same account. A transfer is matched by
 * its ends instead: one move between your accounts often arrives twice, as
 * "sent" from one and "received" by the other, signed and named differently
 * on each, so any earlier transfer of the same size within two days that
 * touches one of the same accounts is it. Returns { id } or null.
 */
export async function findImportDuplicate(db, cents, merchant, dateYmd, accountId, transfer = null) {
  if (transfer) {
    const ends = [accountId, transfer.counterId].filter(Boolean);
    if (!ends.length) return null;
    const marks = ends.map(() => '?').join(',');
    const hit = await db.get(
      `SELECT id FROM transactions
        WHERE tx_type='transfer' AND ABS(amount_cents)=? AND status IN ('confirmed','review')
          AND ABS(julianday(transaction_date) - julianday(?)) <= 2
          AND (account_id IN (${marks}) OR counter_account_id IN (${marks}))
        ORDER BY created_at, rowid LIMIT 1`,
      [Math.abs(cents), dateYmd, ...ends, ...ends],
    ).catch(() => null);
    return hit ? { id: hit.id } : null;
  }
  const key = payeeKey(merchant);
  if (!key && !accountId) return null;
  const rows = await db.all(
    `SELECT id, merchant, account_id FROM transactions
      WHERE amount_cents=? AND status IN ('confirmed','review')
        AND ABS(julianday(transaction_date) - julianday(?)) <= 2
      ORDER BY created_at, rowid`,
    [cents, dateYmd],
  ).catch(() => []);
  const hit = rows.find((r) => (key ? payeeKey(r.merchant) === key : r.account_id === accountId));
  return hit ? { id: hit.id } : null;
}
