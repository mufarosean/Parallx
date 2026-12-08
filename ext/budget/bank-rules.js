// Bank emails read by fixed rules. A bank's alert emails are templates: the
// same labels ("Account", "Amount", "Merchant") in the same order every time,
// so reading one is a lookup, not a judgement. Each rule below is data: the
// subject that picks it and what it reads from the body. An email no rule
// picks is left for the model, and what the model reads goes to Review.
//
// A reading is one of:
//   { rule, kind: 'summary', account, date, eodCents, outCents, inCents, lines: [{ dir: 'out'|'in', label, cents }] }
//   { rule, kind: 'event', event, account, counter, counterKind, cents, date, merchant }
//   { rule, kind: 'notice' }              (no money moved: a statement, a schedule notice)
// `account` and `counter` are last fours or null; `cents` is always positive;
// `event` is purchase | card_credit | deposit | card_payment | mortgage_payment | sent;
// `amountUnknown` marks an alert that names a charge but not its amount.

const ENTITIES = { bull: '•', zwnj: '', nbsp: ' ', reg: '®', amp: '&', copy: '©', quot: '"', apos: "'", rsquo: '’', lsquo: '‘', hellip: '…' };

/** Plain, single-spaced text: entities decoded, invisible padding removed. */
export function flattenEmailText(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&([a-z]+);/gi, (m, n) => (n.toLowerCase() in ENTITIES ? ENTITIES[n.toLowerCase()] : m))
    .replace(/[​-‍͏­﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MONEY = String.raw`\$([\d,]+\.\d{2})`;
const LAST4 = String.raw`\((?:\.\.\.|…)(\d{4})\)`;
const DATE = String.raw`([A-Z][a-z]{2}) (\d{1,2}), (\d{4})`;

export function moneyToCents(s) {
  return Math.round(Number(String(s).replace(/,/g, '')) * 100);
}

function ymd(mon, day, year) {
  const m = MONTHS[String(mon).slice(0, 3).toLowerCase()];
  if (!m) return null;
  return `${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function pick(text, pattern) {
  const m = text.match(new RegExp(pattern));
  return m || null;
}

/** Card names as the bank writes them, kept for the row's payee. */
function cardName(text) {
  const m = pick(text, String.raw`Account ([A-Za-z][A-Za-z ®]*?) ?${LAST4}`);
  return m ? m[1].trim() : null;
}

function summaryLines(segment, dir) {
  const lines = [];
  for (const m of segment.matchAll(new RegExp(String.raw`• ([^•$]+?) ${MONEY}`, 'g'))) {
    lines.push({ dir, label: m[1].trim(), cents: moneyToCents(m[2]) });
  }
  return lines;
}

/**
 * The rules, in the order they are tried. `subject` picks the rule; `read`
 * gets the flattened body and subject and returns the reading, or null when
 * the body does not carry what the rule needs (then the model reads it).
 */
export const BANK_RULES = [
  {
    id: 'daily_summary',
    subject: /^Your daily summary for account ending in/i,
    read(t) {
      const head = pick(t, String.raw`Account summary for [A-Za-z]+, ${DATE} Account ending in ${LAST4} End of Day Balance -?${MONEY}`);
      const out = pick(t, String.raw`Total Withdrawals ${MONEY}(.*?)Total Deposits ${MONEY}(.*?)(?:This may not be a complete list|$)`);
      if (!head || !out) return null;
      const negative = new RegExp(String.raw`End of Day Balance -\$`).test(t);
      const lines = [...summaryLines(out[2], 'out'), ...summaryLines(out[4], 'in')];
      return {
        kind: 'summary',
        account: head[4],
        date: ymd(head[1], head[2], head[3]),
        eodCents: (negative ? -1 : 1) * moneyToCents(head[5]),
        outCents: moneyToCents(out[1]),
        inCents: moneyToCents(out[3]),
        lines,
      };
    },
  },
  {
    id: 'card_purchase',
    subject: /^You made (?:a \$[\d,.]+|an online, phone, or mail) transaction with /i,
    read(t) {
      const m = pick(t, String.raw`Transaction alert You made (?:a ${MONEY}|an online, phone, or mail) transaction Account .*?${LAST4} Date ${DATE}.*? Merchant (.+?) Amount ${MONEY}`);
      if (!m) return null;
      return { kind: 'event', event: 'purchase', account: m[2], accountKind: 'credit_card', counter: null, cents: moneyToCents(m[7]), date: ymd(m[3], m[4], m[5]), merchant: m[6].trim() };
    },
  },
  {
    id: 'debit_card',
    subject: /^Your debit card transaction of \$/i,
    read(t) {
      const m = pick(t, String.raw`debit card transaction of ${MONEY} with .*? Account ending in ${LAST4} Made on ${DATE}.*? Description (.+?) Amount ${MONEY}`);
      if (!m) return null;
      return { kind: 'event', event: 'purchase', account: m[2], accountKind: 'checking', counter: null, cents: moneyToCents(m[7]), date: ymd(m[3], m[4], m[5]), merchant: m[6].trim() };
    },
  },
  {
    id: 'sent',
    subject: /^You sent \$[\d,.]+ from account ending in/i,
    read(t) {
      const m = pick(t, String.raw`You sent ${MONEY} to .*? Account ending in ${LAST4} Sent on ${DATE}.*? Recipient (.+?) Amount ${MONEY}`);
      if (!m) return null;
      return { kind: 'event', event: 'sent', account: m[2], accountKind: 'checking', counter: null, cents: moneyToCents(m[7]), date: ymd(m[3], m[4], m[5]), merchant: m[6].trim() };
    },
  },
  {
    id: 'direct_deposit',
    subject: /direct deposit posted to account ending in/i,
    read(t) {
      const m = pick(t, String.raw`direct deposit of ${MONEY} Account ending in ${LAST4} Posted ${DATE}`);
      if (!m) return null;
      return { kind: 'event', event: 'deposit', account: m[2], accountKind: 'checking', counter: null, cents: moneyToCents(m[1]), date: ymd(m[3], m[4], m[5]), merchant: 'Direct Deposit' };
    },
  },
  {
    // A check deposited by phone: "received", then "accepted" for the same deposit.
    id: 'check_deposit',
    subject: /^We (?:received|accepted) your check deposit/i,
    read(t, received, subject) {
      const m = pick(t, String.raw`Account ${LAST4} Received ([A-Z][a-z]+) (\d{1,2}), (\d{4}).*? Amount ${MONEY}`);
      if (!m) return null;
      return { kind: 'event', event: 'deposit', confirms: /accepted/i.test(subject), account: m[1], accountKind: 'checking', counter: null, cents: moneyToCents(m[5]), date: ymd(m[2], m[3], m[4]), merchant: 'Check deposit' };
    },
  },
  {
    id: 'zelle_received',
    subject: /^You received money with Zelle/i,
    read(t) {
      const m = pick(t, String.raw`payment (.+?) sent you money .*?Amount ${MONEY} Sent on ${DATE}`);
      if (!m) return null;
      return { kind: 'event', event: 'deposit', account: null, accountKind: 'checking', counter: null, cents: moneyToCents(m[2]), date: ymd(m[3], m[4], m[5]), merchant: m[1].trim() };
    },
  },
  {
    id: 'card_payment_scheduled',
    subject: /^Your credit card payment is scheduled/i,
    read(t) {
      const m = pick(t, String.raw`Account (.+?) ?${LAST4} Amount ${MONEY} Payment authorized on ${DATE}(?: Effective date ${DATE})?`);
      if (!m) return null;
      const date = m[7] ? ymd(m[7], m[8], m[9]) : ymd(m[4], m[5], m[6]);
      return { kind: 'event', event: 'card_payment', account: null, accountKind: 'checking', counter: m[2], counterKind: 'credit_card', cents: moneyToCents(m[3]), date, merchant: m[1].trim() };
    },
  },
  {
    id: 'card_payment_received',
    subject: /^We've received your .+ payment$/i,
    read(t) {
      const m = pick(t, String.raw`Account (.+?) ?${LAST4} Posted date ${DATE} Payment amount ${MONEY}`);
      if (!m) return null;
      return { kind: 'event', event: 'card_payment', confirms: true, account: null, accountKind: 'checking', counter: m[2], counterKind: 'credit_card', cents: moneyToCents(m[6]), date: ymd(m[3], m[4], m[5]), merchant: m[1].trim() };
    },
  },
  {
    id: 'mortgage_received',
    subject: /^We received your mortgage payment/i,
    read(t, received) {
      const m = pick(t, String.raw`Account ${LAST4} Payment amount ${MONEY}`);
      if (!m) return null;
      return { kind: 'event', event: 'mortgage_payment', account: null, accountKind: 'checking', counter: m[1], counterKind: 'other', cents: moneyToCents(m[2]), date: received, merchant: 'Mortgage' };
    },
  },
  {
    // The bank's gas station alert comes when the charge is authorised, before
    // the amount is known, and no other alert follows: the row waits for it.
    id: 'gas_station',
    subject: /^You used your card at a gas station/i,
    read(t) {
      const m = pick(t, String.raw`Account .*?${LAST4} Posted on ${DATE}.*? Merchant (.+?) You enrolled`);
      if (!m) return null;
      return { kind: 'event', event: 'purchase', account: m[1], accountKind: 'credit_card', counter: null, cents: 0, amountUnknown: true, date: ymd(m[2], m[3], m[4]), merchant: m[5].trim() };
    },
  },
  {
    // Points turned into money: a statement credit lands on the card; cash goes
    // to a bank account the email does not name (its summary line names it).
    id: 'cash_back',
    subject: /^Your cash back is on the way/i,
    read(t, received) {
      const acct = pick(t, String.raw`Account \.\.\.(\d{4})`);
      const credit = pick(t, String.raw`Statement credit ${MONEY}`);
      const cash = pick(t, String.raw`Cash amount ${MONEY}`);
      if (!acct || (!credit && !cash)) return null;
      if (credit) return { kind: 'event', event: 'card_credit', account: acct[1], accountKind: 'credit_card', counter: null, cents: moneyToCents(credit[1]), date: received, merchant: 'Cash back' };
      return { kind: 'event', event: 'deposit', account: null, accountKind: 'checking', counter: null, cents: moneyToCents(cash[1]), date: received, merchant: 'Cash back' };
    },
  },
  { id: 'fraud_check', subject: /^Action Needed: Please confirm this transaction/i, read: () => ({ kind: 'notice' }) },
  { id: 'mortgage_scheduled', subject: /^Your automatic mortgage payment is scheduled/i, read: () => ({ kind: 'notice' }) },
  { id: 'statement', subject: /statement is (?:now )?available$/i, read: () => ({ kind: 'notice' }) },
];

/**
 * The reading of one email, or null when no rule reads it. `msg` carries
 * subject, body (or snippet) and receivedAt; `localDay` is the email's own
 * date in the user's time zone, used where the bank gives no date.
 */
export function readBankEmail(msg, localDay) {
  const subject = flattenEmailText(msg && msg.subject);
  const text = flattenEmailText((msg && (msg.body || msg.snippet)) || '');
  const rule = BANK_RULES.find((r) => r.subject.test(subject));
  if (!rule) return noMoneyFromTheBank(msg, subject, text);
  const reading = rule.read(text, localDay || null, subject);
  if (!reading || (reading.kind !== 'notice' && (!reading.date || !(reading.cents > 0 || reading.amountUnknown || reading.kind === 'summary')))) return null;
  return { rule: rule.id, ...reading };
}

/** The bank these rules know, by the address its emails come from. */
const BANK_SENDER = /@(?:[a-z0-9-]+\.)*chase\.com\b/i;
/** Its addresses that send offers, never account activity. */
const OFFER_SENDER = /@mcmap\.chase\.com\b/i;
/** An account of the user's, as the bank writes one: (...9821), ending in 9821, ...9821. */
const NAMES_AN_ACCOUNT = /\((?:\.\.\.|…)\d{4}\)|ending in:? ?\(?(?:\.\.\.|…)?\d{4}|\.\.\.\d{4}/i;

/**
 * An email from the bank that no rule reads but that cannot move money in the
 * ledger: an offer, or one that names none of the user's accounts (a row
 * needs an account). It is a notice, and the model is not asked. Anything
 * else is left for the model.
 */
function noMoneyFromTheBank(msg, subject, text) {
  const from = String((msg && msg.from) || '');
  if (!BANK_SENDER.test(from)) return null;
  if (OFFER_SENDER.test(from)) return { rule: 'offer', kind: 'notice' };
  if (!NAMES_AN_ACCOUNT.test(subject + ' ' + text)) return { rule: 'names_no_account', kind: 'notice' };
  return null;
}
