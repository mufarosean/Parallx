// companion.js — what Budget tells the companion while it runs: its
// transactions (found by search and read by the AI), each recurring bill's
// next due date as something expected, and the reading of emails as it goes,
// email by email, into the record the owner watches. All of it leaves with
// the extension. The shaping is pure and tested in
// tests/unit/companionTools.test.ts.

const like = (query) => `%${String(query).replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

/** Each word of the query must be somewhere in the merchant, the notes or the category. */
export function budgetCompanionSearch(query, limit) {
  const words = String(query).split(/\s+/).filter(Boolean).slice(0, 8);
  const one = `(COALESCE(t.merchant,'') || ' ' || COALESCE(t.notes,'') || ' ' || COALESCE(c.name,'')) LIKE ? ESCAPE '\\'`;
  return {
    sql: `SELECT t.id, t.merchant, t.amount_cents, t.currency, t.transaction_date, t.status, t.notes, c.name AS category
  FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
  WHERE t.status IN ('confirmed','review')${words.map(() => ` AND ${one}`).join('')}
  ORDER BY t.transaction_date DESC LIMIT ?`,
    params: [...words.map(like), limit],
  };
}

export const BUDGET_COMPANION_RECENT_SQL = `
  SELECT t.id, t.merchant, t.amount_cents, t.currency, t.transaction_date, t.status, t.notes, c.name AS category
  FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
  WHERE t.status IN ('confirmed','review') ORDER BY t.transaction_date DESC LIMIT ?`;

export const BUDGET_COMPANION_BILLS_SQL = `
  SELECT id, display_name, merchant_pattern, cadence, avg_amount_cents, next_due_date
  FROM recurring_series WHERE cancelled = 0 AND next_due_date IS NOT NULL ORDER BY next_due_date`;


/** A stored day ('YYYY-MM-DD') as the start of that day here, not in UTC: the bill is due on his date. */
export function budgetLocalDay(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : NaN;
}

function money(cents, currency) {
  const n = (Math.abs(Number(cents) || 0) / 100).toFixed(2);
  return `${Number(cents) < 0 ? '-' : ''}${currency && currency !== 'USD' ? `${currency} ` : '$'}${n}`;
}

/** A transaction as a record: the merchant is its title. */
export function budgetCompanionRecord(row) {
  return {
    id: String(row.id),
    title: row.merchant || 'A transaction',
    text: [
      `${money(row.amount_cents, row.currency)} on ${row.transaction_date}.`,
      row.category ? `Category: ${row.category}.` : 'No category.',
      row.status === 'review' ? 'Waiting for review.' : '',
      row.notes || '',
    ].filter(Boolean).join(' '),
    uri: `parallx://budget/transaction/${row.id}`,
    updatedAt: budgetLocalDay(row.transaction_date) || undefined,
  };
}

/** A recurring bill as something expected: paid by its next due date. */
export function budgetCompanionBill(row) {
  const dueAt = budgetLocalDay(row.next_due_date);
  const name = row.display_name || row.merchant_pattern;
  return {
    id: String(row.id),
    objective: `${name} is due`,
    ...(Number.isFinite(dueAt) ? { dueAt } : {}),
    detail: `${row.cadence}, about ${money(row.avg_amount_cents, 'USD')}`,
  };
}

/** One line for a sync event, or null when it says nothing new. */
export function budgetSyncLine(evt) {
  const d = evt?.detail || {};
  if (evt?.kind !== 'progress') return null;
  if (evt.stage === 'fetched') return `${d.totalMessages} ${d.totalMessages === 1 ? 'email' : 'emails'} to read.`;
  if (evt.stage === 'classified') {
    const what = d.subject ? `"${d.subject}"` : 'an email with no subject';
    return `Email ${d.processed} of ${d.total}: ${what}${d.from ? ` from ${d.from}` : ''}, taken to be ${d.taken}.`;
  }
  if (evt.stage === 'recorded') {
    const kind = d.txType ? String(d.txType) : 'transaction';
    const amount = typeof d.amountCents === 'number' ? `, ${money(d.amountCents, 'USD')}` : '';
    return `Recorded a ${kind}${d.merchant ? ` at ${d.merchant}` : ''}${amount}${d.status === 'review' ? ', for you to review' : ''}.`;
  }
  return null;
}

/** How a sync ended, in words. */
export function budgetSyncSummary(counts = {}, cancelled = false) {
  if (cancelled) return 'Stopped before any email was read.';
  const recorded = (counts.confirmed || 0) + (counts.review || 0);
  const parts = [
    `${recorded} ${recorded === 1 ? 'transaction' : 'transactions'} recorded`,
    `${counts.confirmed || 0} confirmed`,
    `${counts.review || 0} for review`,
    `${counts.duplicates || 0} possible duplicates`,
    `${counts.snapshot || 0} balances`,
    `${counts.skipped || 0} already read`,
  ];
  if (counts.stalled) parts.push(`${counts.stalled} left for the next sync (the model stalled)`);
  if (counts.errors) parts.push(`${counts.errors} could not be classified`);
  return `${parts.join(', ')}.`;
}

/** Returns what to dispose when Budget is turned off. */
export function budgetRegisterCompanion(api, { all, onSyncEvent, onLedgerChanged }) {
  const companion = api.companion;
  if (!companion) return [];
  const out = [];
  if (typeof companion.registerRecords === 'function') {
    out.push(companion.registerRecords({
      kind: 'transaction',
      label: 'Transactions',
      search: async (query, limit) => { const q = budgetCompanionSearch(query, limit); return (await all(q.sql, q.params)).map(budgetCompanionRecord); },
      recent: async (limit) => (await all(BUDGET_COMPANION_RECENT_SQL, [limit])).map(budgetCompanionRecord),
    }));
  }
  if (typeof companion.registerExpectations === 'function') {
    out.push(companion.registerExpectations({
      list: async () => (await all(BUDGET_COMPANION_BILLS_SQL)).map(budgetCompanionBill),
      onDidChange: (listener) => { const off = onLedgerChanged(listener); return { dispose: off }; },
    }));
  }
  if (typeof companion.beginRun === 'function') {
    // The reading of emails, as it goes: one run in the record per sync.
    const runs = new Map();
    const off = onSyncEvent((evt) => {
      if (!evt || !evt.runId) return;
      if (evt.kind === 'start') { runs.set(evt.runId, companion.beginRun({ label: 'Reading emails for the budget' })); return; }
      const run = runs.get(evt.runId);
      if (!run) return;
      if (evt.kind === 'progress') { const line = budgetSyncLine(evt); if (line) run.report(line); return; }
      runs.delete(evt.runId);
      if (evt.kind === 'complete') run.end(budgetSyncSummary(evt.counts, evt.cancelled === true), { ok: true });
      else if (evt.kind === 'error') run.end(String(evt.message || 'It failed.'), { ok: false });
    });
    out.push({ dispose: off });
  }
  return out;
}
