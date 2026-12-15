// Reread the bank's emails by rule. The ledger made before the rules (each
// email read by the model) is compared with the ledger the rules make from
// the same emails, day by day against the bank's daily summaries, and only
// replaced when asked. Rows the user edited are kept in both.

import { readBankEmail } from './bank-rules.js';
import {
  RULE_MODEL_PREFIX, storeReading, loadReadings, accountsForReadings, loadKeptRows,
  planBankLedger, applyBankPlan, bankDayCheck, savingsAccounts,
} from './bank-ledger.js';

/**
 * Keep one email: its full text, and what the rule read, if a rule reads it.
 * Returns the reading or null.
 */
export async function recordRuleReading(db, msg, reading, bodyText, { live = true } = {}) {
  const now = new Date().toISOString();
  if (!reading || !live) {
    // Not taken in (no rule reads it, or a reread only comparing): keep its
    // text if it was imported, and leave the ledger as it is.
    await db.run('UPDATE email_imports SET body_text=? WHERE gmail_message_id=?', [bodyText || null, msg.id]);
    if (reading) await storeReading(db, msg.id, msg.receivedAt || now, { ...reading, email: { subject: msg.subject || null, snippet: msg.snippet || null, body: bodyText || null } });
    return reading;
  }
  await db.run(
    `INSERT INTO email_imports (gmail_message_id, received_at, raw_subject, raw_snippet, is_transaction, is_balance, classifier_model, processed_at, malformed, body_text)
     VALUES (?,?,?,?,?,?,?,?,0,?)
     ON CONFLICT(gmail_message_id) DO UPDATE SET body_text=excluded.body_text`,
    [msg.id, msg.receivedAt || now, msg.subject || null, msg.snippet || null,
      reading.kind === 'event' ? 1 : 0, reading.kind === 'summary' ? 1 : 0,
      RULE_MODEL_PREFIX + reading.rule, now, bodyText || null],
  );
  await storeReading(db, msg.id, msg.receivedAt || now, reading);
  return reading;
}

const LIVE = (r) => r.status === 'confirmed' || r.status === 'review';

/**
 * `fetchAll(sinceIso)` returns the bank's emails (with bodies) since a date;
 * leave it out to use the readings already stored. With `apply` false nothing
 * in the ledger changes and the comparison is returned; with `apply` true the
 * rows the model made from emails a rule reads (not edited by the user) are
 * marked deleted, the rules' rows written, and the comparison returned.
 */
export async function rereadBankEmails(db, { fetchAll, localDay, upsertAccount, categorize, accountKindOf, apply = false }) {
  let fetched = 0;
  if (fetchAll) {
    const first = await db.get('SELECT MIN(received_at) AS d FROM email_imports');
    const messages = await fetchAll(first && first.d ? first.d : null);
    for (const m of messages || []) {
      if (!m || !m.id) continue;
      fetched++;
      await recordRuleReading(db, m, readBankEmail(m, localDay(m.receivedAt)), m.body || null, { live: false });
    }
  }
  const readings = await loadReadings(db, { pendingToo: true });
  const ruleEmails = new Set(readings.map((r) => r.gmailId));
  const live = readings.filter((r) => r.reading.kind !== 'notice');
  // Comparing only: accounts are looked up, never added or changed, so Cancel
  // leaves the account list as it was.
  const lookUp = async (l4) => (await db.get('SELECT id FROM accounts WHERE last_four=?', [l4]))
    || (await db.get('SELECT account_id AS id FROM account_aliases WHERE last_four=?', [l4]).catch(() => null)) || { id: `new:${l4}` };
  const accounts = await accountsForReadings(live, apply ? upsertAccount : lookUp);

  const all = await db.all(
    `SELECT id, gmail_message_id, account_id, counter_account_id, amount_cents, transaction_date, status, user_overridden, extractor_model, notes,
            category_id, categorizer_model, categorization_source, matched_rule_id
       FROM transactions WHERE status <> 'deleted'`,
  );
  const ruleMade = (r) => String(r.extractor_model || '').startsWith(RULE_MODEL_PREFIX);
  const replaced = (r) => Number(r.user_overridden) !== 1 && !ruleMade(r) && ruleEmails.has(r.gmail_message_id);
  const kept = await loadKeptRows(db, { without: replaced });
  const plan = planBankLedger(live, kept, accounts, { savings: await savingsAccounts(db) });
  plan.accounts = accounts;

  const after = all.filter((r) => !replaced(r) && !(ruleMade(r) && Number(r.user_overridden) !== 1)).concat(plan.rows);
  const matching = (rows) => bankDayCheck(plan.summaries, rows, accounts).filter((d) => d.matches).length;
  const result = {
    fetched,
    readByRule: ruleEmails.size,
    rowsNow: all.filter(LIVE).length,
    rowsAfter: after.filter(LIVE).length,
    rowsReplaced: all.filter((r) => replaced(r) && LIVE(r)).length,
    daysTotal: plan.summaries.length,
    daysMatchingNow: matching(all),
    daysMatchingAfter: matching(after),
  };
  if (!apply) return result;

  const now = new Date().toISOString();
  // Applied: every email read becomes part of the ledger, read by its rule.
  for (const { gmailId, reading } of readings) {
    const e = reading.email || {};
    await db.run(
      `INSERT INTO email_imports (gmail_message_id, received_at, raw_subject, raw_snippet, is_transaction, is_balance, classifier_model, processed_at, malformed, body_text)
       SELECT gmail_message_id, received_at, ?, ?, ?, ?, ?, ?, 0, ? FROM bank_readings WHERE gmail_message_id=?
       ON CONFLICT(gmail_message_id) DO UPDATE SET classifier_model=excluded.classifier_model, is_transaction=excluded.is_transaction, is_balance=excluded.is_balance`,
      [e.subject || null, e.snippet || null, reading.kind === 'event' ? 1 : 0, reading.kind === 'summary' ? 1 : 0, RULE_MODEL_PREFIX + reading.rule, now, e.body || null, gmailId],
    );
  }
  for (const r of all.filter(replaced)) {
    await db.run(`UPDATE transactions SET status='deleted', updated_at=? WHERE id=?`, [now, r.id]);
  }
  for (const id of ruleEmails) {
    await db.run(`DELETE FROM balance_snapshots WHERE gmail_message_id=? AND id NOT LIKE 'snap:%'`, [id]);
  }
  // A row made from the same email as a replaced one keeps the category it had.
  const had = new Map(all.filter((r) => replaced(r) && r.category_id).map((r) => [r.gmail_message_id, r]));
  const keepCategory = async (merchant, row) => {
    const old = (row.sources || []).map((g) => had.get(g)).find(Boolean);
    if (old) return { categoryId: old.category_id, model: old.categorizer_model, source: old.categorization_source, ruleId: old.matched_rule_id };
    return categorize ? categorize(merchant, row) : null;
  };
  await applyBankPlan(db, plan, { categorize: keepCategory, accountKindOf });
  return { ...result, applied: true };
}
