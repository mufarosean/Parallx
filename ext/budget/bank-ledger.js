// The ledger's rule-made rows, built from the bank's own emails.
//
// The daily summary is the record for checking and savings: every line it
// lists becomes exactly one row on that account, that day. Alerts do not add
// money, they name lines: a card payment, a paycheck, a debit card charge. A
// withdrawal on one of the user's accounts and a deposit of the same sum on
// another the same day is a transfer between them. A line nothing names waits
// in Review with the bank's own label. Card purchases (no summary covers a
// card) are rows on the card from their alert.
//
// The plan is a pure function of the readings and the rows the rules did not
// make (hand-edited rows, rows the model read): those are kept as they are
// and count against the lines they match, so nothing is recorded twice.
// Row ids are derived from the emails, so building again gives the same rows.


export const TAG_UNNAMED_LINE = '[from the daily summary: no alert named it]';
export const TAG_NO_FROM = '[transfer: account it came from not named]';
export const TAG_NO_ACCOUNT = '[account: not named in the email]';
export const TAG_NO_AMOUNT = '[amount: not in the email]';
export const TAG_NOT_IN_SUMMARY = "[not in the bank's daily summary]";
export const RULE_MODEL_PREFIX = 'rule:';

/** An alert is matched to a summary line dated up to this many days after it. */
const LINE_AFTER_ALERT_DAYS = 4;
/** ...or this many days before it (an email that reports the day after). */
const LINE_BEFORE_ALERT_DAYS = 1;
/** A card charge may post for this share of its alert's sum, or up to this much more (a tip). */
const POSTED_LOW = 0.5;
const POSTED_HIGH = 1.5;
/** A card payment's two emails (scheduled, received) are one payment within this many days. */
const SAME_PAYMENT_DAYS = 5;

function dayDiff(a, b) {
  return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
}

function lineWindowHolds(alertDate, lineDate) {
  const d = dayDiff(lineDate, alertDate);
  return d >= -LINE_BEFORE_ALERT_DAYS && d <= LINE_AFTER_ALERT_DAYS;
}

/** One summary per account and day: a second copy of the same day's email adds nothing. */
export function summariesOf(readings) {
  const byKey = new Map();
  for (const r of readings) {
    if (r.reading.kind !== 'summary') continue;
    const key = r.reading.account + '|' + r.reading.date;
    if (!byKey.has(key)) byKey.set(key, { gmailId: r.gmailId, ...r.reading });
  }
  return [...byKey.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * The alerts grouped into movements of money: a card payment's scheduled and
 * received emails and the "You sent" to the card are one payment; a mortgage
 * payment and the "You sent" to the lender are one.
 */
function movementsOf(readings) {
  const events = readings
    .filter((r) => r.reading.kind === 'event')
    .map((r) => ({ gmailId: r.gmailId, ...r.reading }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.gmailId < b.gmailId ? -1 : 1));
  const moves = [];
  const near = (m, e, days) => m.cents === e.cents && Math.abs(dayDiff(m.date, e.date)) <= days;
  for (const e of events.filter((x) => x.event === 'card_payment')) {
    const same = moves.find((m) => m.kind === 'card_payment' && m.counter === e.counter && near(m, e, SAME_PAYMENT_DAYS));
    if (same) { same.sources.push(e.gmailId); if (!e.confirms && same.confirmsOnly) { same.date = e.date; same.confirmsOnly = false; } continue; }
    moves.push({ kind: 'card_payment', sources: [e.gmailId], rule: e.rule, bankAccount: null, dir: 'out', counter: e.counter, cents: e.cents, date: e.date, merchant: e.merchant, confirmsOnly: !!e.confirms });
  }
  for (const e of events.filter((x) => x.event === 'mortgage_payment')) {
    const same = moves.find((m) => m.kind === 'mortgage' && m.counter === e.counter && near(m, e, SAME_PAYMENT_DAYS));
    if (same) { same.sources.push(e.gmailId); continue; }
    moves.push({ kind: 'mortgage', sources: [e.gmailId], rule: e.rule, bankAccount: null, dir: 'out', counter: e.counter, cents: e.cents, date: e.date, merchant: e.merchant });
  }
  for (const e of events.filter((x) => x.event === 'sent')) {
    const toCard = /CHASE CREDIT CRD/i.test(e.merchant);
    const toLender = /JPMORGAN CHASE/i.test(e.merchant);
    const joins = (toCard || toLender)
      && moves.find((m) => m.kind === (toCard ? 'card_payment' : 'mortgage') && !m.sent && near(m, e, SAME_PAYMENT_DAYS));
    if (joins) { joins.sources.push(e.gmailId); joins.sent = true; joins.bankAccount = e.account; continue; }
    if (toCard) {
      moves.push({ kind: 'card_payment', sources: [e.gmailId], rule: e.rule, bankAccount: e.account, dir: 'out', counter: null, cents: e.cents, date: e.date, merchant: e.merchant, sent: true });
      continue;
    }
    moves.push({ kind: 'purchase', sources: [e.gmailId], rule: e.rule, bankAccount: e.account, dir: 'out', cents: e.cents, date: e.date, merchant: e.merchant });
  }
  for (const e of events.filter((x) => x.event === 'purchase' || x.event === 'deposit' || x.event === 'card_credit')) {
    if (e.event === 'card_credit' || (e.event === 'purchase' && e.accountKind === 'credit_card')) {
      moves.push({ kind: 'card_purchase', sources: [e.gmailId], rule: e.rule, card: e.account, cents: e.event === 'card_credit' ? -e.cents : e.cents, amountUnknown: !!e.amountUnknown, date: e.date, merchant: e.merchant });
      continue;
    }
    // A second email that only confirms a deposit already told (a check "accepted" after "received") adds nothing.
    const told = e.event === 'deposit' && moves.find((m) => m.kind === 'deposit' && m.rule === e.rule && m.bankAccount === e.account && near(m, e, SAME_PAYMENT_DAYS));
    if (told && (e.confirms || told.confirmsOnly)) { told.sources.push(e.gmailId); if (!e.confirms) told.confirmsOnly = false; continue; }
    moves.push({ kind: e.event, sources: [e.gmailId], rule: e.rule, bankAccount: e.account, dir: e.event === 'deposit' ? 'in' : 'out', cents: e.cents, date: e.date, merchant: e.merchant, confirmsOnly: !!e.confirms });
  }
  for (const m of moves) m.id = RULE_MODEL_PREFIX + m.sources.slice().sort()[0];
  return moves;
}

/** The legs a kept row has on accounts: money out of account_id, into counter_account_id. */
function legsOf(row) {
  const legs = [];
  const cents = Math.abs(Number(row.amount_cents) || 0);
  const date = row.transaction_date;
  if (row.account_id) legs.push({ accountId: row.account_id, dir: Number(row.amount_cents) > 0 ? 'out' : 'in', cents, date });
  if (row.counter_account_id) legs.push({ accountId: row.counter_account_id, dir: Number(row.amount_cents) > 0 ? 'in' : 'out', cents, date });
  return legs;
}

/**
 * Plan the rule-made rows. `readings`: [{ gmailId, reading }]. `kept`: rows
 * the rules do not own (any status but deleted). `accounts`: Map last four ->
 * account id. Returns { rows, summaries }; each row carries the columns to
 * write and `sources` (the emails it came from).
 */
// A deposit this small on a savings account, with no alert naming it, is the
// bank's interest (Chase lists it in the summary as a plain "Deposit").
const INTEREST_BELOW_CENTS = 100;
// How long after a card charge a payment of exactly that charge may come.
const PAYS_CHARGE_DAYS = 35;

export function planBankLedger(readings, kept, accounts, { savings = new Set() } = {}) {
  const acct = (l4) => (l4 ? accounts.get(l4) || null : null);
  const summaries = summariesOf(readings);
  // A kept row stands for its email's money unless it carries none: a $0
  // placeholder, or a row the user hid as a duplicate (the money is real, his
  // row was the copy). A row he hid as ignored still stands: that is his call.
  const covers = (r) => r.status !== 'deleted' && Number(r.amount_cents) !== 0 && !(r.status === 'hidden' && /\[hidden: duplicate\]/.test(r.notes || ''));
  const standing = kept.filter(covers);
  const keptEmails = new Set(standing.map((r) => r.gmail_message_id).filter(Boolean));
  // An email a kept row came from is already in the ledger: it makes no row,
  // but it still claims its bank line, so the line is not recorded twice.
  const allMoves = movementsOf(readings);
  for (const m of allMoves) m.kept = m.sources.some((g) => keptEmails.has(g));
  const moves = allMoves.filter((m) => !m.kept);

  // Every line of every summary, in date order.
  const lines = [];
  for (const s of summaries) {
    s.lines.forEach((l, i) => lines.push({ id: s.gmailId + '#' + i, gmailId: s.gmailId, accountId: acct(s.account), last4: s.account, date: s.date, ...l, taken: false }));
  }

  // Kept rows first: each of their legs takes the line it matches.
  // When a kept row's leg takes a line at the bank its email named, that
  // email's alert has found its line too, and does not take a second one.
  for (const r of standing) {
    for (const leg of legsOf(r)) {
      const line = lines.find((l) => !l.taken && l.accountId === leg.accountId && l.dir === leg.dir && l.cents === leg.cents && lineWindowHolds(leg.date, l.date));
      if (!line) continue;
      line.taken = true;
      const own = r.gmail_message_id && allMoves.find((m) => m.kept && !m.line && m.sources.includes(r.gmail_message_id) && (!m.bankAccount || m.bankAccount === line.last4));
      if (own) own.line = line;
    }
  }

  // Then the alerts: the closest line on the same account (or any of the
  // user's accounts, when the email did not name one).
  const bankMoves = allMoves.filter((m) => m.kind !== 'card_purchase');
  for (const line of lines) {
    if (line.taken) continue;
    let best = null;
    for (const m of bankMoves) {
      if (m.line || m.dir !== line.dir || m.cents !== line.cents) continue;
      if (m.bankAccount && m.bankAccount !== line.last4) continue;
      if (!lineWindowHolds(m.date, line.date)) continue;
      const score = (m.bankAccount ? 0 : 100) + Math.abs(dayDiff(line.date, m.date));
      if (!best || score < best.score) best = { m, score };
    }
    if (best) { best.m.line = line; line.taken = true; }
  }

  // A card charge often posts for another sum than its alert said (a tip, a
  // pending amount): an alert and a "Debit Card" line left over on the same
  // account, each the other's only candidate in the window, are one charge,
  // and the bank's sum is the one kept.
  const leftLines = lines.filter((l) => !l.taken && l.dir === 'out' && /^Debit Card$/i.test(l.label));
  const leftAlerts = bankMoves.filter((m) => !m.line && m.kind === 'purchase' && m.dir === 'out' && m.rule === 'debit_card');
  const fits = (m, l) => (!m.bankAccount || m.bankAccount === l.last4) && lineWindowHolds(m.date, l.date)
    && l.cents >= m.cents * POSTED_LOW && l.cents <= m.cents * POSTED_HIGH;
  for (const m of leftAlerts) {
    const cands = leftLines.filter((l) => !l.taken && fits(m, l));
    if (cands.length !== 1 || leftAlerts.filter((x) => !x.line && fits(x, cands[0])).length !== 1) continue;
    m.line = cands[0]; cands[0].taken = true;
    m.alertCents = m.cents; m.cents = cands[0].cents;
  }
  // The latest day each account's summaries reach: an alert whose window
  // ends before it and that no line took is not in the bank's record.
  const reached = new Map();
  for (const s of summaries) {
    const r = reached.get(s.account) || { first: s.date, last: s.date };
    if (s.date < r.first) r.first = s.date;
    if (s.date > r.last) r.last = s.date;
    reached.set(s.account, r);
  }

  // Card payments the summaries confirm all came from one account: one they
  // do not cover (before the summaries began, or today's) came from it too.
  const payers = new Set(moves.filter((m) => m.kind === 'card_payment' && m.line).map((m) => m.line.last4));
  const payer = payers.size === 1 ? [...payers][0] : null;

  const rows = [];
  const base = { ai_confidence: 'high', tx_type_source: 'rule', card_last_four: null, counter_account_id: null, notes: null, status: 'confirmed' };
  for (const m of moves) {
    const extractor = RULE_MODEL_PREFIX + m.rule;
    const gmail = m.sources.slice().sort()[0];
    if (m.kind === 'card_purchase') {
      rows.push({ ...base, id: m.id, sources: m.sources, gmail_message_id: gmail, extractor_model: extractor, tx_type: 'purchase', merchant: m.merchant, amount_cents: m.cents, transaction_date: m.date, account_id: acct(m.card), card_last_four: m.card,
        ...(m.amountUnknown ? { status: 'review', notes: TAG_NO_AMOUNT } : {}) });
      continue;
    }
    const from = m.line ? m.line.accountId : acct(m.bankAccount || (m.kind === 'card_payment' ? payer : null));
    const date = m.line ? m.line.date : m.date;
    const row = { ...base, id: m.id, sources: m.sources, gmail_message_id: gmail, extractor_model: extractor, merchant: m.merchant, transaction_date: date };
    if (m.kind === 'mortgage') {
      // A mortgage payment is money spent from the bank account, not a move
      // between his accounts: the loan is not an account he keeps.
      Object.assign(row, { tx_type: 'purchase', account_id: from, amount_cents: m.cents });
      if (!from) Object.assign(row, { status: 'review', notes: TAG_NO_ACCOUNT });
    } else if (m.kind === 'card_payment') {
      const to = acct(m.counter);
      if (from) Object.assign(row, { tx_type: 'transfer', account_id: from, counter_account_id: to, amount_cents: m.cents });
      else Object.assign(row, { tx_type: 'transfer', account_id: to, amount_cents: -m.cents, status: 'review', notes: TAG_NO_FROM });
    } else if (m.kind === 'deposit') {
      Object.assign(row, { tx_type: 'deposit', account_id: from, amount_cents: -m.cents });
      if (!from) Object.assign(row, { status: 'review', notes: TAG_NO_ACCOUNT });
    } else {
      Object.assign(row, { tx_type: 'purchase', account_id: from, amount_cents: m.cents });
      if (!from) Object.assign(row, { status: 'review', notes: TAG_NO_ACCOUNT });
      if (m.alertCents != null) row.notes = `[alert said ${(m.alertCents / 100).toFixed(2)}; the bank posted ${(m.cents / 100).toFixed(2)}]`;
    }
    const span = m.bankAccount && reached.get(m.bankAccount);
    if (!m.line && from && span && dayDiff(m.date, span.first) >= LINE_BEFORE_ALERT_DAYS && dayDiff(span.last, m.date) > LINE_AFTER_ALERT_DAYS) {
      row.status = 'review';
      row.notes = [row.notes, TAG_NOT_IN_SUMMARY].filter(Boolean).join(' ');
    }
    rows.push(row);
  }

  // Lines nothing named: a same-day pair between two accounts is a transfer;
  // the rest wait in Review under the bank's own label.
  const open = lines.filter((l) => !l.taken);
  for (const out of open.filter((l) => l.dir === 'out')) {
    if (out.taken) continue;
    const into = open.find((l) => !l.taken && l.dir === 'in' && l.date === out.date && l.cents === out.cents && l.accountId !== out.accountId);
    if (!into) continue;
    out.taken = true; into.taken = true;
    rows.push({ ...base, id: 'pair:' + out.id, sources: [out.gmailId, into.gmailId], gmail_message_id: out.gmailId, extractor_model: RULE_MODEL_PREFIX + 'summary_pair', tx_type: 'transfer', merchant: 'Transfer', amount_cents: out.cents, transaction_date: out.date, account_id: out.accountId, counter_account_id: into.accountId });
  }
  // A withdrawal no alert names, equal to a charge on one card in the weeks
  // before, is that charge paid off (Chase sends no "payment scheduled" for
  // a payment of a single charge). Each charge is paid once; two cards with
  // the same charge leave it in Review.
  const charges = allMoves.filter((m) => m.kind === 'card_purchase' && m.card && m.cents > 0);
  const paidOff = new Set();
  for (const l of open.filter((x) => !x.taken && x.dir === 'out' && /^Withdrawal$/i.test(x.label))) {
    const fits = charges.filter((m) => !paidOff.has(m) && m.cents === l.cents && acct(m.card) && acct(m.card) !== l.accountId
      && dayDiff(l.date, m.date) >= 0 && dayDiff(l.date, m.date) <= PAYS_CHARGE_DAYS);
    if (!fits.length || new Set(fits.map((m) => m.card)).size !== 1) continue;
    const m = fits.sort((a, b) => dayDiff(b.date, a.date))[0];
    paidOff.add(m); l.taken = true;
    rows.push({ ...base, id: 'line:' + l.id, sources: [l.gmailId], gmail_message_id: l.gmailId, extractor_model: RULE_MODEL_PREFIX + 'pays_card_charge', tx_type: 'transfer', merchant: 'Card payment', amount_cents: l.cents, transaction_date: l.date, account_id: l.accountId, counter_account_id: acct(m.card), notes: `[pays the ${m.merchant || 'card'} charge of ${m.date}]` });
  }
  for (const l of open.filter((x) => !x.taken)) {
    if (l.dir === 'in' && l.cents < INTEREST_BELOW_CENTS && savings.has(l.accountId)) {
      rows.push({ ...base, id: 'line:' + l.id, sources: [l.gmailId], gmail_message_id: l.gmailId, extractor_model: RULE_MODEL_PREFIX + 'savings_interest', tx_type: 'deposit', merchant: 'Interest', amount_cents: -l.cents, transaction_date: l.date, account_id: l.accountId, status: 'confirmed', notes: null });
      continue;
    }
    rows.push({ ...base, id: 'line:' + l.id, sources: [l.gmailId], gmail_message_id: l.gmailId, extractor_model: RULE_MODEL_PREFIX + 'daily_summary', tx_type: l.dir === 'in' ? 'deposit' : 'purchase', merchant: l.label, amount_cents: l.dir === 'in' ? -l.cents : l.cents, transaction_date: l.date, account_id: l.accountId, status: 'review', notes: TAG_UNNAMED_LINE });
  }
  return { rows, summaries };
}

/**
 * The bank's day check: for each account and day a summary covers, what the
 * bank says moved (deposits minus withdrawals) and what the ledger's
 * confirmed and review rows say. `rows` carry account_id, counter_account_id,
 * amount_cents, transaction_date, status.
 */
export function bankDayCheck(summaries, rows, accounts) {
  const net = new Map();
  for (const r of rows) {
    if (r.status !== 'confirmed' && r.status !== 'review') continue;
    const c = Number(r.amount_cents) || 0;
    if (r.account_id) { const k = r.account_id + '|' + r.transaction_date; net.set(k, (net.get(k) || 0) - c); }
    if (r.counter_account_id) { const k = r.counter_account_id + '|' + r.transaction_date; net.set(k, (net.get(k) || 0) + c); }
  }
  return summaries.map((s) => {
    const accountId = accounts.get(s.account) || null;
    const bank = s.inCents - s.outCents;
    const ledger = net.get(accountId + '|' + s.date) || 0;
    return { accountId, last4: s.account, date: s.date, bankCents: bank, ledgerCents: ledger, matches: bank === ledger };
  });
}

// ─── Storage ───────────────────────────────────────────────────────────────

/**
 * The stored readings. Only those of emails the ledger took in (imported by
 * rule) unless `pendingToo`: a reread's comparison reads emails it has not
 * taken in yet, and they stay out of the ledger until the reread is applied.
 */
export async function loadReadings(db, { pendingToo = false } = {}) {
  const rows = await db.all(
    `SELECT gmail_message_id, reading FROM bank_readings` +
    (pendingToo ? '' : ` WHERE gmail_message_id IN (SELECT gmail_message_id FROM email_imports WHERE classifier_model LIKE '${RULE_MODEL_PREFIX}%')`) +
    ' ORDER BY received_at, gmail_message_id');
  const out = [];
  for (const r of rows) {
    try { out.push({ gmailId: r.gmail_message_id, reading: JSON.parse(r.reading) }); } catch { /* an unreadable reading is read again on the next reread */ }
  }
  return out;
}

export async function storeReading(db, gmailId, receivedAt, reading) {
  await db.run(
    `INSERT INTO bank_readings (gmail_message_id, rule, reading, received_at) VALUES (?,?,?,?)
       ON CONFLICT(gmail_message_id) DO UPDATE SET rule=excluded.rule, reading=excluded.reading, read_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    [gmailId, reading.rule, JSON.stringify(reading), receivedAt],
  );
}

/** Every account the readings name, created when new, as a Map last four -> id. */
export async function accountsForReadings(readings, upsertAccount) {
  const kinds = new Map();
  const note = (l4, kind) => { if (l4 && (!kinds.has(l4) || kinds.get(l4) === 'other')) kinds.set(l4, kind || 'other'); };
  for (const { reading: r } of readings) {
    if (r.kind === 'summary') note(r.account, 'other');
    if (r.kind !== 'event') continue;
    note(r.account, r.accountKind);
    if (r.event !== 'mortgage_payment') note(r.counter, r.counterKind);
  }
  const map = new Map();
  for (const [l4, kind] of kinds) {
    const a = await upsertAccount(l4, kind, null);
    if (a) map.set(l4, a.id);
  }
  return map;
}

/**
 * Drop deleted rows after 30 days, except rows the rules made: their trash
 * entry is what keeps the next build from writing them back.
 */
export async function purgeOldTrash(db) {
  await db.run(`DELETE FROM transactions_trash WHERE deleted_at < datetime('now','-30 days')
    AND id NOT LIKE 'rule:%' AND id NOT LIKE 'line:%' AND id NOT LIKE 'pair:%'`);
}

/**
 * True when a name is the bank's label for a line of its daily summary
 * ("Zelle Debit", "Debit Card", "Withdrawal"): it names no payee, so no
 * category rule may be learned from it.
 */
export async function isBankLineLabel(db, merchant) {
  if (!merchant) return false;
  return !!(await db.get(`SELECT 1 AS x FROM transactions WHERE id LIKE 'line:%' AND LOWER(merchant)=LOWER(?) LIMIT 1`, [String(merchant).trim()]));
}

/** The ids of the accounts known to be savings. */
export async function savingsAccounts(db) {
  return new Set((await db.all(`SELECT id FROM accounts WHERE kind='savings'`)).map((r) => r.id));
}

/** Rows the rules do not own: kept as they are, and counted against the lines. */
export async function loadKeptRows(db, { without } = {}) {
  const rows = await db.all(
    `SELECT id, gmail_message_id, account_id, counter_account_id, amount_cents, transaction_date, status, user_overridden, extractor_model, notes
       FROM transactions WHERE status <> 'deleted'
        AND (user_overridden = 1 OR extractor_model IS NULL OR extractor_model NOT LIKE '${RULE_MODEL_PREFIX}%')`,
  );
  return without ? rows.filter((r) => !without(r)) : rows;
}

/**
 * Write the plan: new rows inserted (a purchase gets its category from
 * `categorize`), rows already there updated in place (their category kept),
 * rule-made rows the plan no longer holds removed. A row the user edited is
 * never touched. Snapshots for each summary are added once.
 */
export async function applyBankPlan(db, plan, { categorize, accountKindOf } = {}) {
  const now = new Date().toISOString();
  const existing = new Map((await db.all(
    `SELECT id, user_overridden, category_id FROM transactions WHERE extractor_model LIKE '${RULE_MODEL_PREFIX}%'`,
  )).map((r) => [r.id, r]));
  // A row the user deleted stays deleted: building again does not bring it back (Restore does).
  const trashed = new Set((await db.all('SELECT id FROM transactions_trash')).map((r) => r.id));
  const planned = new Set();
  let added = 0;
  let addedReview = 0;
  for (const r of plan.rows) {
    planned.add(r.id);
    const had = existing.get(r.id);
    if ((had && Number(had.user_overridden) === 1) || (!had && trashed.has(r.id))) continue;
    const cols = [r.gmail_message_id, r.merchant, r.amount_cents, r.card_last_four, r.transaction_date, r.account_id, r.counter_account_id, r.tx_type, r.ai_confidence, r.extractor_model, r.status, r.notes, r.tx_type_source];
    if (had) {
      await db.run(
        `UPDATE transactions SET gmail_message_id=?, merchant=?, amount_cents=?, card_last_four=?, transaction_date=?, account_id=?, counter_account_id=?,
                tx_type=?, ai_confidence=?, extractor_model=?, status=?, notes=?, tx_type_source=?, updated_at=? WHERE id=?`,
        [...cols, now, r.id],
      );
      continue;
    }
    const cat = r.tx_type === 'purchase' && r.status === 'confirmed' && categorize ? await categorize(r.merchant, r) : null;
    await db.run(
      `INSERT INTO transactions (gmail_message_id, merchant, amount_cents, card_last_four, transaction_date, account_id, counter_account_id,
                                 tx_type, ai_confidence, extractor_model, status, notes, tx_type_source,
                                 category_id, categorizer_model, categorization_source, matched_rule_id, id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [...cols, cat ? cat.categoryId : null, cat ? cat.model : null, cat ? cat.source : null, cat ? cat.ruleId || null : null, r.id],
    );
    added++;
    if (r.status === 'review') addedReview++;
  }
  let removed = 0;
  for (const [id, had] of existing) {
    if (planned.has(id) || Number(had.user_overridden) === 1) continue;
    await db.run('DELETE FROM transactions WHERE id=?', [id]);
    removed++;
  }
  for (const s of plan.summaries) {
    const accountId = plan.accounts ? plan.accounts.get(s.account) || null : null;
    const kind = accountKindOf ? await accountKindOf(accountId) : 'other';
    await db.run(
      `INSERT OR IGNORE INTO balance_snapshots (id, gmail_message_id, account_id, account_last_four, kind, balance_cents, snapshot_date)
       VALUES (?,?,?,?,?,?,?)`,
      ['snap:' + s.gmailId, s.gmailId, accountId, s.account, kind || 'other', s.eodCents, s.date],
    );
  }
  return { added, addedReview, removed, rows: plan.rows.length };
}

/** Plan from what is stored, then write it. */
export async function rebuildBankLedger(db, { upsertAccount, categorize, accountKindOf }) {
  const readings = await loadReadings(db);
  if (readings.length === 0) return { added: 0, addedReview: 0, removed: 0, rows: 0 };
  const accounts = await accountsForReadings(readings, upsertAccount);
  const plan = planBankLedger(readings, await loadKeptRows(db), accounts, { savings: await savingsAccounts(db) });
  plan.accounts = accounts;
  return applyBankPlan(db, plan, { categorize, accountKindOf });
}

/** The day check for one account, from what is stored (Reconcile shows it). */
export async function bankDaysForAccount(db, accountId) {
  const acc = await db.get('SELECT last_four FROM accounts WHERE id=?', [accountId]);
  if (!acc || !acc.last_four) return [];
  const readings = (await loadReadings(db)).filter((r) => r.reading.kind === 'summary' && r.reading.account === acc.last_four);
  if (readings.length === 0) return [];
  const rows = await db.all(
    `SELECT account_id, counter_account_id, amount_cents, transaction_date, status FROM transactions
      WHERE (account_id=? OR counter_account_id=?) AND status IN ('confirmed','review')`, [accountId, accountId]);
  return bankDayCheck(summariesOf(readings), rows, new Map([[acc.last_four, accountId]]));
}

