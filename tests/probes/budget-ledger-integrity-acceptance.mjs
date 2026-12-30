// budget-ledger-integrity-acceptance.mjs — @acceptance for "Budget ledger
// integrity": the checking and savings ledger balances month by month (start
// balance email + the month's transactions predicts the end balance email).
// The owner: "lets fix what we can fix systematically, and we may have to fix
// the already stored data." The sign convention does not change: amount_cents
// positive = money out of the row's account, negative = money in.
//
// Written from the request before the build, by a verifier who is not the
// builder. The builder does not edit this file. Every line not marked [guard]
// failed on the app as it was when it was written (dev at 9bd4baca); the lines
// marked [guard] passed then and must keep passing.
//
// The builder's calls, tested as the spec:
//   D. Dates. The extract stage's transaction_date and the balance stage's
//      snapshot_date are kept only if a real calendar date no more than 45 days
//      before and no more than 3 days after the email's receivedAt (local date);
//      otherwise the email's local date, and a transaction row's notes carry
//      `[date read as <what the model said>]`.
//   U. Duplicates at import: a new item goes to 'review' with
//      `[possible duplicate of <id>]` when a confirmed/review row has the same
//      amount_cents, a date within 2 days and (a) the same normalised merchant
//      ("SQ *BLUE BOTTLE #123" = "Blue Bottle"), rows from the SAME email
//      included, or (b) with no merchant, the same account. Nothing deleted.
//      U1/U3 changed 2026-12-07 by the verifier: the first row may be 'review' as
//      well as 'confirmed', because the owner's decision "Budget reads bank
//      emails by rule" (docs/MASTER_LIST.md, point 5) sends every model-read
//      row to Review; the second row must still be in review naming the first.
//   T. Transfers name both accounts: the extract schema gains from_last_four and
//      to_last_four (nullable strings); transactions.counter_account_id (migration
//      budget_019_*.sql); a transfer is account_id = from, counter_account_id =
//      to, amount_cents = +abs. Only the receiving account named: account_id = it,
//      amount_cents = -abs, counter NULL, 'review', `[transfer: account it came
//      from not named]`. Reconcile's derived balance, the Transactions account
//      filter and the chat tool's accountId filter count the counter leg (opposite
//      sign). The editor: Type Transfer → "From account" + a "To account" dropdown
//      that saves counter_account_id; other types: no second field.
//   A. No last four: the classify stage's account_kind_hint matching exactly one
//      non-archived account of that kind gives the row that account; otherwise
//      'review' with `[account: not named in the email]`.
//   M. Migration 019 repairs stored data once, deletes nothing: bad or
//      out-of-window transaction dates → the email's date + `[date read as <old>]`
//      (no email: untouched); balance_snapshots likewise (date only); exact
//      duplicate confirmed rows with user_overridden=0 (same account_id,
//      amount_cents, transaction_date, LOWER(TRIM(merchant))) → every row after
//      the earliest-created goes to 'review' with `[possible duplicate of
//      <earliest id>]`; user_overridden=1 rows never touched.
//
// How it is driven (and the seams it relies on, all existing at 9bd4baca; the
// builder may add exports but must keep these):
//   Part 1 (D, U, T schema + import + chat tool, A): the REAL sync,
//     `__testables.triggerSyncFromUI(api)` from ext/budget/main.js, with
//     `__testables.__setDbBridge(bridge)` pointing at a real SQLite (Node's
//     built-in node:sqlite, in memory) on which every ext/budget/db/migrations
//     file was run in order, as electron/database.cjs does. Gmail is a fake MCP
//     tool `mcp__gmail__list_emails`; the model is a fake `api.lm.sendChatRequest`
//     that answers every stage of an email with one JSON object carrying every
//     stage's fields (event_type, account_kind_hint, items, snapshot_date,
//     accounts, category), so it does not depend on how the prompts are worded.
//     `api.window.showWarningMessage` returns the "Sync N Emails" action.
//     Also `__testables.budgetToolQueryTransactions` (the chat tool) and
//     `budgetStageSchema('extract')` from ext/budget/ai-schemas.js.
//   Part 2 (M): node:sqlite, migrations up to budget_018 run, the owner's kind of
//     bad rows seeded, then every later migration file run in order.
//   Part 3 (T editor, Reconcile, Transactions filter): the real app, hidden
//     (better-sqlite3 inside Electron, the real migration runner, Ollama on
//     localhost:11434 refused, --mute-audio). Accounts come in through the CSV
//     import, the transfer is made in the editor by mouse, the Reconcile cards
//     and the filtered list are read off the page, the stored row read from
//     Budget's database file after the app closes. The real app, not a DOM seam,
//     because the editor, Reconcile and the filter are all on one path a person
//     takes, and no existing export opens the editor.
// Dates are fixed in March 2026 with emails received at 12:00 UTC, so the local
// date is the same in any time zone from UTC-11 to UTC+11.
//
// Run (Windows; on Linux prefix xvfb-run -a):
//   node scripts/build.mjs && node tests/probes/budget-ledger-integrity-acceptance.mjs [outDir]
//   PARALLX_PROBE_BUILD=/path/to/built/tree node tests/probes/budget-ledger-integrity-acceptance.mjs [outDir]
// A screenshot (shots/editor-transfer-dark.png) of the editor with Type
// Transfer is for a person to look at, not judged here.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { PROJECT_ROOT, launchEnv, screenshot, toolList, setToolEnabled } from './scene.mjs';

const BUILD = process.env.PARALLX_PROBE_BUILD ? path.resolve(process.env.PARALLX_PROBE_BUILD) : PROJECT_ROOT;
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'budget-ledger-integrity');
await fs.rm(root, { recursive: true, force: true });
const shots = path.join(root, 'shots');
await fs.mkdir(shots, { recursive: true });
console.log(`[probe] build: ${BUILD}`);

let passed = 0; const failed = [];
const check = (name, ok, got, { guard = false } = {}) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${guard ? '[guard] ' : ''}${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
  if (ok) passed += 1; else failed.push(name);
};
const safe = (f, fallback = null) => { try { return f(); } catch (e) { return fallback ?? { error: String(e?.message ?? e) }; } };

const MIGRATIONS = path.join(BUILD, 'ext', 'budget', 'db', 'migrations');
const migrationFiles = fss.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
const migNo = (f) => Number(/^budget_(\d+)_/.exec(f)?.[1] ?? NaN);
function runMigrations(db, files) {
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))');
  for (const f of files) {
    db.exec('BEGIN');
    try { db.exec(fss.readFileSync(path.join(MIGRATIONS, f), 'utf8')); db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw new Error(`${f}: ${e.message}`); }
  }
}
const cols = (db, t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);

// ════════════════════════════════════════════════════════════════════════════
// Part 1 — the real sync, scripted model answers, real SQLite
// ════════════════════════════════════════════════════════════════════════════
const mainUrl = pathToFileURL(path.join(BUILD, 'ext', 'budget', 'main.js')).href;
const schemaUrl = pathToFileURL(path.join(BUILD, 'ext', 'budget', 'ai-schemas.js')).href;
const { __testables: T } = await import(mainUrl);
const { budgetStageSchema } = await import(schemaUrl);

const sdb = new DatabaseSync(':memory:');
runMigrations(sdb, migrationFiles);
const norm = (p) => (p ?? []).map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
const wrap = (f) => async (sql, params) => { try { return f(sql, norm(params)); } catch (e) { return { error: { code: 'SQLITE', message: String(e?.message ?? e) } }; } };
T.__setDbBridge({
  run: wrap((sql, p) => { sdb.prepare(sql).run(...p); return {}; }),
  get: wrap((sql, p) => ({ row: sdb.prepare(sql).get(...p) })),
  all: wrap((sql, p) => ({ rows: sdb.prepare(sql).all(...p) })),
  close: async () => ({}),
});

const at = (d) => `${d}T12:00:00.000Z`;
const item = (o) => ({ merchant: null, amount: 0, card_last_four: null, from_last_four: null, to_last_four: null, account_kind_hint: 'checking', transaction_date: '2026-03-01', confidence: 'high', ...o });
/** Each email: what Gmail returns, and the one answer the model gives at every stage. */
const EMAILS = [
  { id: 'e01', subject: 'Your daily account summary', received: '2026-03-01',
    answer: { event_type: 'balance_summary', account_kind_hint: 'checking', snapshot_date: '2026-03-01', accounts: [
      { account_kind: 'checking', account_last_four: '1111', balance: 1000 },
      { account_kind: 'savings', account_last_four: '2222', balance: 5000 },
      { account_kind: 'savings', account_last_four: '4444', balance: 300 }] } },
  { id: 'e02', subject: 'Account balance alert', received: '2026-03-31',
    answer: { event_type: 'balance_summary', account_kind_hint: 'checking', snapshot_date: '2326-03-31', accounts: [{ account_kind: 'checking', account_last_four: '1111', balance: 1200 }] } },
  { id: 'e03', subject: 'Purchase year typo', received: '2026-03-10',
    answer: { event_type: 'purchase', account_kind_hint: 'checking', items: [item({ merchant: 'Probe Hardware', amount: 20, card_last_four: '1111', transaction_date: '2326-03-09' })] } },
  { id: 'e04', subject: 'Purchase impossible date', received: '2026-03-02',
    answer: { event_type: 'purchase', account_kind_hint: 'checking', items: [item({ merchant: 'Probe Books', amount: 15, card_last_four: '1111', transaction_date: '2026-02-30' })] } },
  { id: 'e05', subject: 'Purchase long ago', received: '2026-03-20',
    answer: { event_type: 'purchase', account_kind_hint: 'checking', items: [item({ merchant: 'Probe Garden', amount: 31, card_last_four: '1111', transaction_date: '2026-01-15' })] } },
  { id: 'e06', subject: 'Three purchases', received: '2026-03-12',
    answer: { event_type: 'purchase', account_kind_hint: 'checking', items: [
      item({ merchant: 'Probe Bakery', amount: 8, card_last_four: '1111', transaction_date: '2026-03-09' }),
      item({ merchant: 'Probe Florist', amount: 17, card_last_four: '1111', transaction_date: '2026-03-15' }),
      item({ merchant: 'Probe Tailor', amount: 41, card_last_four: '1111', transaction_date: '2026-03-16' })] } },
  { id: 'e07', subject: 'Blue Bottle receipt', received: '2026-03-05',
    answer: { event_type: 'purchase', account_kind_hint: 'checking', items: [item({ merchant: 'Blue Bottle', amount: 4.5, card_last_four: '1111', transaction_date: '2026-03-05' })] } },
  { id: 'e08', subject: 'Card charge posted', received: '2026-03-06',
    answer: { event_type: 'purchase', account_kind_hint: 'checking', items: [item({ merchant: 'SQ *BLUE BOTTLE #123', amount: 4.5, card_last_four: '1111', transaction_date: '2026-03-06' })] } },
  { id: 'e09', subject: 'Two lines', received: '2026-03-07',
    answer: { event_type: 'purchase', account_kind_hint: 'checking', items: [
      item({ merchant: 'Corner Deli', amount: 12, card_last_four: '1111', transaction_date: '2026-03-07' }),
      item({ merchant: 'Corner Deli', amount: 12, card_last_four: '1111', transaction_date: '2026-03-07' })] } },
  { id: 'e10', subject: 'Deposit received', received: '2026-03-14',
    answer: { event_type: 'deposit', account_kind_hint: 'checking', items: [item({ merchant: null, amount: -1000, card_last_four: '1111', transaction_date: '2026-03-14' })] } },
  { id: 'e11', subject: 'Deposit posted', received: '2026-03-15',
    answer: { event_type: 'deposit', account_kind_hint: 'checking', items: [item({ merchant: null, amount: -1000, card_last_four: '1111', transaction_date: '2026-03-15' })] } },
  { id: 'e12', subject: 'Transfer to savings', received: '2026-03-16',
    answer: { event_type: 'transfer', account_kind_hint: 'checking', items: [item({ merchant: 'Savings', amount: 500, card_last_four: '1111', from_last_four: '1111', to_last_four: '2222', transaction_date: '2026-03-16' })] } },
  { id: 'e13', subject: 'Transfer received', received: '2026-03-17',
    answer: { event_type: 'transfer', account_kind_hint: 'savings', items: [item({ merchant: 'Savings', amount: 250, card_last_four: null, from_last_four: null, to_last_four: '2222', account_kind_hint: 'savings', transaction_date: '2026-03-17' })] } },
  { id: 'e14', subject: 'Debit purchase', received: '2026-03-18',
    answer: { event_type: 'purchase', account_kind_hint: 'checking', items: [item({ merchant: 'Probe Cinema', amount: 9, card_last_four: null, account_kind_hint: 'checking', transaction_date: '2026-03-18' })] } },
  { id: 'e15', subject: 'Savings purchase', received: '2026-03-19',
    answer: { event_type: 'purchase', account_kind_hint: 'savings', items: [item({ merchant: 'Probe Kiosk', amount: 7, card_last_four: null, account_kind_hint: 'savings', transaction_date: '2026-03-19' })] } },
];
const bySubject = new Map(EMAILS.map((e) => [e.subject, e]));
const lmAsked = [];
const syncErrors = [];
const fakeApi = {
  workspace: { getConfiguration: () => ({ get: (k, d) => (k === 'syncStartDate' ? '2026-01-01' : d) }) },
  mcp: {
    listTools: async () => [{ name: 'mcp__gmail__list_emails' }],
    invokeTool: async () => ({ content: JSON.stringify({ messages: EMAILS.map((e) => ({ id: e.id, subject: e.subject, snippet: e.subject, receivedAt: at(e.received), body: e.subject })) }) }),
  },
  lm: {
    getActiveModel: () => 'probe-model',
    getModels: async () => [{ id: 'probe-model' }],
    sendChatRequest: (_model, msgs) => {
      const text = (msgs ?? []).map((m) => String(m?.content ?? '')).join('\n');
      const subject = /Subject: ([^\n]*)/.exec(text)?.[1]?.trim() ?? '';
      const e = bySubject.get(subject);
      lmAsked.push(subject);
      const answer = JSON.stringify({ category: 'Other', ...(e?.answer ?? { event_type: 'other', account_kind_hint: 'other' }) });
      return (async function* () { yield { content: answer, done: true }; })();
    },
  },
  window: {
    showWarningMessage: async (_m, ...actions) => actions.find((a) => /^Sync\b/.test(a?.title ?? '')) ?? undefined,
    showInformationMessage: async () => undefined,
    showErrorMessage: async (m) => { syncErrors.push(m); return undefined; },
  },
};
const syncResult = await T.triggerSyncFromUI(fakeApi).catch((e) => ({ thrown: String(e?.message ?? e) }));
console.log(`[part1] sync: ${JSON.stringify(syncResult)}; model asked ${lmAsked.length} times; errors ${JSON.stringify(syncErrors)}`);
const txCols = cols(sdb, 'transactions');
const sel = `id, gmail_message_id AS email, merchant, amount_cents AS cents, transaction_date AS date, status, notes, account_id AS acct${txCols.includes('counter_account_id') ? ', counter_account_id AS counter' : ''}`;
const rowsOf = (email) => sdb.prepare(`SELECT ${sel} FROM transactions WHERE gmail_message_id=? ORDER BY created_at, rowid`).all(email).map((r) => ({ ...r }));
const one = (email) => rowsOf(email)[0] ?? null;
const acctId = (l4) => sdb.prepare('SELECT id FROM accounts WHERE last_four=?').get(l4)?.id ?? null;
const notesHas = (r, s) => String(r?.notes ?? '').includes(s);
const brief = (r) => (r ? { date: r.date, status: r.status, notes: r.notes, acct: r.acct, counter: r.counter, cents: r.cents } : null);

check('[setup] the real sync ran through to the end with the scripted model (ok, no error)', syncResult?.ok === true && syncErrors.length === 0, { syncResult, syncErrors }, { guard: true });

// ── D. Dates ──
{
  const r3 = one('e03'); const r4 = one('e04'); const r5 = one('e05'); const tailor = rowsOf('e06').find((r) => r.merchant === 'Probe Tailor');
  check('D1 a model date in the wrong century (2326-03-09, email received 2026-03-10) is stored as the email\'s date 2026-03-10, notes "[date read as 2326-03-09]"',
    r3?.date === '2026-03-10' && notesHas(r3, '[date read as 2326-03-09]'), brief(r3));
  check('D2 a date that is not a calendar date (2026-02-30), one 64 days before the email (2026-01-15) and one 4 days after it (2026-03-16) each become the email\'s date, notes "[date read as …]"',
    r4?.date === '2026-03-02' && notesHas(r4, '[date read as 2026-02-30]') && r5?.date === '2026-03-20' && notesHas(r5, '[date read as 2026-01-15]') && tailor?.date === '2026-03-12' && notesHas(tailor, '[date read as 2026-03-16]'),
    { e04: brief(r4), e05: brief(r5), tailor: brief(tailor) });
  const bakery = rowsOf('e06').find((r) => r.merchant === 'Probe Bakery'); const florist = rowsOf('e06').find((r) => r.merchant === 'Probe Florist');
  check('D3 a date 3 days before the email and one 3 days after it are kept as the model read them, no "[date read as" tag',
    bakery?.date === '2026-03-09' && florist?.date === '2026-03-15' && !notesHas(bakery, '[date read as') && !notesHas(florist, '[date read as'),
    { bakery: brief(bakery), florist: brief(florist) }, { guard: true });
  const snap = safe(() => sdb.prepare("SELECT snapshot_date AS date, account_last_four AS l4 FROM balance_snapshots WHERE gmail_message_id='e02'").all().map((r) => ({ ...r })), []);
  check('D4 a balance email whose snapshot_date reads 2326-03-31 (received 2026-03-31) is stored at 2026-03-31',
    snap.length === 1 && snap[0].date === '2026-03-31', snap);
}

// ── U. Duplicates ──
{
  const a = one('e07'); const b = one('e08');
  // The first row may wait in Review: the owner's bank-rules decision (MASTER_LIST point 5) sends model-read rows there.
  check('U1 "SQ *BLUE BOTTLE #123" $4.50 a day after "Blue Bottle" $4.50 on the same card goes to review, notes "[possible duplicate of <the Blue Bottle row>]"; the Blue Bottle row stays (confirmed, or review as a model-read row) and is not itself marked a duplicate',
    !!a && (a.status === 'confirmed' || a.status === 'review') && !notesHas(a, '[possible duplicate of') && b?.status === 'review' && notesHas(b, `[possible duplicate of ${a.id}]`), { first: brief(a), second: brief(b) });
  const d = rowsOf('e09');
  const tagged = d.filter((r) => r.status === 'review' && d.some((o) => o.id !== r.id && notesHas(r, `[possible duplicate of ${o.id}]`)));
  check('U2 two identical lines (Corner Deli $12.00, same day) in ONE email: both stored, one of them in review naming the other as its possible duplicate',
    d.length === 2 && tagged.length === 1, d.map(brief));
  const p = one('e10'); const q = one('e11');
  check('U3 a deposit with no merchant, $1,000 into the same account a day after another: the second goes to review naming the first; the first stays (confirmed, or review as a model-read row) and is not itself marked a duplicate',
    !!p && (p.status === 'confirmed' || p.status === 'review') && !notesHas(p, '[possible duplicate of') && q?.status === 'review' && notesHas(q, `[possible duplicate of ${p.id}]`), { first: brief(p), second: brief(q) });
  const n = sdb.prepare('SELECT COUNT(*) AS n FROM transactions').get().n;
  const want = EMAILS.reduce((s, e) => s + (e.answer.items?.length ?? 0), 0);
  check(`U4 nothing dropped or hidden at import: ${want} items in, ${want} rows, none hidden`, n === want && sdb.prepare("SELECT COUNT(*) AS n FROM transactions WHERE status='hidden'").get().n === 0, { rows: n, want }, { guard: true });
  check('U5 a deposit still stores negative (money in): -100000 cents', p?.cents === -100000, brief(p), { guard: true });
}

// ── T. Transfers (sync side) ──
{
  const ext = safe(() => budgetStageSchema('extract', {})?.properties?.items?.items?.properties ?? {}, {});
  const nullableStr = (s) => !!s && [].concat(s.type ?? []).includes('string') && [].concat(s.type ?? []).includes('null');
  check('T1 the extract stage\'s schema asks for from_last_four and to_last_four, each a string or null',
    nullableStr(ext.from_last_four) && nullableStr(ext.to_last_four), { from_last_four: ext.from_last_four ?? null, to_last_four: ext.to_last_four ?? null });
  const c1111 = acctId('1111'); const s2222 = acctId('2222');
  const r12 = one('e12');
  check('T2 a transfer naming both accounts (1111 → 2222, $500): one row, account_id = 1111\'s account, counter_account_id = 2222\'s account, amount +50000',
    txCols.includes('counter_account_id') && rowsOf('e12').length === 1 && r12?.acct === c1111 && !!s2222 && r12?.counter === s2222 && r12?.cents === 50000,
    { hasColumn: txCols.includes('counter_account_id'), row: brief(r12), c1111, s2222 });
  const r13 = one('e13');
  check('T3 a transfer naming only the receiving account (→ 2222, $250): account_id = 2222\'s account, amount -25000, counter NULL, review, "[transfer: account it came from not named]"',
    txCols.includes('counter_account_id') && r13?.acct === s2222 && r13?.cents === -25000 && r13?.counter === null && r13?.status === 'review' && notesHas(r13, '[transfer: account it came from not named]'),
    { hasColumn: txCols.includes('counter_account_id'), row: brief(r13), s2222 });
  const res = await T.budgetToolQueryTransactions({ accountId: s2222, status: 'all' }).catch((e) => ({ content: `threw ${e?.message}` }));
  const ids = safe(() => JSON.parse(res.content).transactions.map((t) => t.id), []);
  check('T4 the chat tool\'s accountId filter on the savings account (2222) lists the 1111 → 2222 transfer (its counter leg)',
    !!r12 && Array.isArray(ids) && ids.includes(r12.id), { asked: s2222, got: ids, transfer: r12?.id });
}

// ── A. Rows with no account ──
{
  const c1111 = acctId('1111');
  const r14 = one('e14'); const r15 = one('e15');
  check('A1 a purchase with no last four, classified "checking", with exactly one checking account: the row gets that account',
    !!c1111 && r14?.acct === c1111, { row: brief(r14), checking: c1111 });
  check('A2 a purchase with no last four, classified "savings", with two savings accounts: no account, review, "[account: not named in the email]"',
    r15?.acct === null && r15?.status === 'review' && notesHas(r15, '[account: not named in the email]'), brief(r15));
}

// ════════════════════════════════════════════════════════════════════════════
// Part 2 — migration 019 on a database like the owner's
// ════════════════════════════════════════════════════════════════════════════
{
  const mdb = new DatabaseSync(':memory:');
  const before = migrationFiles.filter((f) => migNo(f) <= 18);
  const after = migrationFiles.filter((f) => migNo(f) > 18);
  runMigrations(mdb, before);
  const ins = (sql, ...p) => mdb.prepare(sql).run(...p);
  ins("INSERT INTO accounts (id, last_four, kind, display_name) VALUES ('acc-chk', '1111', 'checking', 'Checking 1111')");
  ins("INSERT INTO email_imports (gmail_message_id, received_at, is_transaction, is_balance) VALUES ('m1', '2026-03-10T12:00:00.000Z', 1, 1)");
  const tx = (id, email, merchant, cents, date, { notes = null, uo = 0, created = '2026-03-10T13:00:00.000Z' } = {}) =>
    ins(`INSERT INTO transactions (id, gmail_message_id, merchant, amount_cents, transaction_date, account_id, status, notes, user_overridden, created_at, tx_type)
         VALUES (?,?,?,?,?,'acc-chk','confirmed',?,?,?,'purchase')`, id, email, merchant, cents, date, notes, uo, created);
  tx('b1', 'm1', 'Probe Hardware', 2000, '2326-03-09', { notes: 'my own note' });
  tx('b2', 'm1', 'Probe Books', 1500, '2026-02-30');
  tx('b3', 'm1', 'Probe Garden', 3100, '2026-01-01');
  tx('b4', 'm1', 'Probe Bakery', 800, '2026-03-08');
  tx('b5', null, 'Probe Manual', 900, '2326-01-01');
  tx('b6', 'm1', 'Probe Mine', 700, '2326-05-05', { uo: 1 });
  tx('d1', null, 'Corner Deli', 1200, '2026-03-08', { created: '2026-03-08T10:00:00.000Z' });
  tx('d2', null, ' corner deli ', 1200, '2026-03-08', { created: '2026-03-08T11:00:00.000Z' });
  tx('d3', null, 'Corner Deli', 1200, '2026-03-08', { created: '2026-03-08T12:00:00.000Z', uo: 1 });
  ins("INSERT INTO balance_snapshots (id, gmail_message_id, account_id, account_last_four, kind, balance_cents, snapshot_date) VALUES ('s1','m1','acc-chk','1111','checking',100000,'2326-03-31')");
  ins("INSERT INTO balance_snapshots (id, gmail_message_id, account_id, account_last_four, kind, balance_cents, snapshot_date) VALUES ('s2','m1','acc-chk','1111','checking',100000,'2026-03-09')");
  let migErr = null;
  try { runMigrations(mdb, after); } catch (e) { migErr = String(e.message); }
  const r = Object.fromEntries(mdb.prepare('SELECT id, transaction_date AS date, status, notes FROM transactions').all().map((x) => [x.id, { ...x }]));
  const s = Object.fromEntries(mdb.prepare('SELECT id, snapshot_date AS date FROM balance_snapshots').all().map((x) => [x.id, x.date]));
  check('M0 a migration budget_019_*.sql follows budget_018 and runs on a database at 018 without error',
    after.some((f) => /^budget_019_.+\.sql$/.test(f)) && !migErr, { after, migErr });
  check('M1 stored rows with a date in the wrong century, a date that is not a calendar date, or one 68 days before their email get the email\'s date (2026-03-10) and "[date read as <old>]", the owner\'s own note kept',
    r.b1?.date === '2026-03-10' && notesHas(r.b1, '[date read as 2326-03-09]') && notesHas(r.b1, 'my own note')
      && r.b2?.date === '2026-03-10' && notesHas(r.b2, '[date read as 2026-02-30]')
      && r.b3?.date === '2026-03-10' && notesHas(r.b3, '[date read as 2026-01-01]'),
    { b1: r.b1, b2: r.b2, b3: r.b3 });
  check('M2 untouched: a date inside the window, a row with no email, a row the owner changed (user_overridden=1); and nothing deleted',
    r.b4?.date === '2026-03-08' && !r.b4?.notes && r.b5?.date === '2326-01-01' && !r.b5?.notes && r.b6?.date === '2326-05-05' && !r.b6?.notes
      && Object.keys(r).length === 9 && Object.keys(s).length === 2,
    { b4: r.b4, b5: r.b5, b6: r.b6, rows: Object.keys(r).length, snaps: Object.keys(s).length }, { guard: true });
  check('M3 a stored balance snapshot dated 2326-03-31 gets its email\'s date 2026-03-10; one dated 2026-03-09 is kept',
    s.s1 === '2026-03-10' && s.s2 === '2026-03-09', s);
  check('M4 exact duplicates among confirmed rows ("Corner Deli" / " corner deli ", same account, amount, day): the later one goes to review with "[possible duplicate of d1]", the earliest stays confirmed, the owner-changed copy untouched',
    r.d1?.status === 'confirmed' && r.d2?.status === 'review' && notesHas(r.d2, '[possible duplicate of d1]') && r.d3?.status === 'confirmed' && !r.d3?.notes,
    { d1: r.d1, d2: r.d2, d3: r.d3 });
}

// ════════════════════════════════════════════════════════════════════════════
// Part 3 — the real app: the editor, Reconcile, the Transactions filter
// ════════════════════════════════════════════════════════════════════════════
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
/** Chooses `label` in Transactions' Filter list, then closes it with Escape (the keys go back to Filter). */
async function chooseFilter(label) {
  const mid = (sel, text) => page.evaluate(({ sel, text }) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length && (!text || (x.textContent ?? '').trim() === text)); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, { sel, text });
  const open = await mid('.editor-pane-container [data-px-id="budget.tx.filter"]'); if (!open) return false;
  await page.mouse.click(open.x, open.y); await wait(500);
  const at = await mid('.context-menu [role^="menuitem"]', label); if (at) { await page.mouse.click(at.x, at.y); await wait(500); }
  await page.keyboard.press('Escape'); await wait(1_500);
  return !!at;
}

try { await fs.symlink(path.join(BUILD, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
const TOOL = 'parallx.budget';
const ELECTRON = path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const sqlScript = path.join(root, 'sql.cjs');
await fs.writeFile(sqlScript, `
const Database = require(${JSON.stringify(path.join(PROJECT_ROOT, 'node_modules', 'better-sqlite3'))});
const db = new Database(process.argv[2], { readonly: true });
const out = [];
for (const s of JSON.parse(process.argv[3])) { try { out.push(db.prepare(s.sql).all(...(s.args || []))); } catch (e) { out.push({ error: e.message }); } }
db.close();
console.log(JSON.stringify(out));
`);
function sql(dbPath, statements) {
  const r = spawnSync(ELECTRON, [sqlScript, dbPath, JSON.stringify(statements)], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`sql: ${r.stderr || r.stdout}`);
  return JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
}
async function budgetDb() {
  const dir = path.join(ws, '.parallx', 'extensions');
  for (const n of ['budget', TOOL, ...(await fs.readdir(dir).catch(() => [])).filter((x) => /budget/i.test(x))]) {
    const p = path.join(dir, n, 'data.db');
    try { await fs.access(p); return p; } catch { /* next */ }
  }
  return null;
}

let app; let page; const errors = [];
const wait = (ms) => page.waitForTimeout(ms);
async function launch() {
  app = await electron.launch({ args: ['.', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'], cwd: BUILD, env: launchEnv(appRoot) });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED|Cannot connect to Ollama at http:\/\/localhost:11434/.test(m.text())) errors.push(`console: ${m.text().slice(0, 300)}`); }); // Ollama is refused on purpose
  await page.setViewportSize({ width: 1400, height: 900 }).catch(() => {});
  await page.waitForSelector('[data-part-id="workbench.parts.titlebar"]', { state: 'attached', timeout: 90_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await page.waitForTimeout(2_500);
}
const runCmd = (id, args = [], cap = 8_000) => page.evaluate(async ({ id, args, cap }) => {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' });
  try { return await Promise.race([svc.executeCommand(id, ...args), new Promise((r) => setTimeout(() => r('(still running)'), cap))]); } catch (e) { return `failed: ${String(e?.message || e).slice(0, 160)}`; }
}, { id, args, cap });
const centre = (sel) => page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
async function clickAt(p, ms = 600) { if (!p) return false; await page.mouse.click(p.x, p.y); await wait(ms); return true; }
/** The editor drawer's field labels, in order. */
const drawerLabels = () => page.evaluate(() => [...document.querySelectorAll('.budget-drawer .budget-field-label')].filter((l) => l.getClientRects().length).map((l) => (l.textContent ?? '').trim()));
/** The value a drawer dropdown shows, by its field's label. */
const drawerValue = (label) => page.evaluate((label) => {
  const f = [...document.querySelectorAll('.budget-drawer .budget-field')].find((x) => x.getClientRects().length && (x.querySelector('.budget-field-label')?.textContent ?? '').trim() === label);
  return f ? (f.querySelector('.ui-dropdown__button')?.textContent ?? '').trim() : null;
}, label);
/** Opens a dropdown (by its button) and picks the option with this label, by the mouse. */
async function pickOption(buttonPoint, optionLabel) {
  if (!(await clickAt(buttonPoint, 500))) return false;
  const p = await page.evaluate((optionLabel) => {
    const o = [...document.querySelectorAll('.ui-dropdown__list [role="option"]')].find((x) => x.getClientRects().length && (x.querySelector('.ui-dropdown__item-label')?.textContent ?? x.textContent ?? '').trim() === optionLabel);
    if (!o) return null; o.scrollIntoView({ block: 'nearest' }); const r = o.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, optionLabel);
  if (!p) { await page.keyboard.press('Escape'); await wait(300); return false; }
  return clickAt(p, 700);
}
const drawerDropdown = (label) => page.evaluate((label) => {
  const f = [...document.querySelectorAll('.budget-drawer .budget-field')].find((x) => x.getClientRects().length && (x.querySelector('.budget-field-label')?.textContent ?? '').trim() === label);
  const b = f?.querySelector('.ui-dropdown__button'); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, label);
async function typeIn(label, text) {
  const p = await page.evaluate((label) => {
    const f = [...document.querySelectorAll('.budget-drawer .budget-field')].find((x) => x.getClientRects().length && (x.querySelector('.budget-field-label')?.textContent ?? '').trim() === label);
    const i = f?.querySelector('input'); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, label);
  if (!(await clickAt(p, 200))) return false;
  await page.keyboard.press('Control+A'); await page.keyboard.type(text, { delay: 10 }); await wait(200);
  return true;
}
const paneDropdown = () => centre('.editor-pane-container .budget-dd-slot .ui-dropdown__button');
const cents = (t) => { const m = /(-?)\$([\d,]+)\.(\d{2})/.exec(t ?? ''); return m ? (m[1] ? -1 : 1) * (Number(m[2].replace(/,/g, '')) * 100 + Number(m[3])) : null; };
/** Reconcile: the Derived balance card for an account picked by the mouse, in cents. */
async function derivedFor(accountName) {
  await runCmd('budget.openReconcile'); await wait(2_200);
  await pickOption(await paneDropdown(), accountName); await wait(1_200);
  return page.evaluate(() => {
    const c = [...document.querySelectorAll('.editor-pane-container .budget-card')].find((x) => x.getClientRects().length && (x.querySelector('.budget-card-label')?.textContent ?? '').trim() === 'Derived balance');
    return c ? (c.querySelector('.budget-card-value')?.textContent ?? '').trim() : null;
  }).then((t) => ({ text: t, cents: cents(t) }));
}

let partThree = true;
try {
  await launch();
  const t0 = (await toolList(page)).find((x) => x.id === TOOL);
  if (t0 && !t0.enabled) { await setToolEnabled(page, TOOL, true); await wait(4_000); }
  // Two accounts and one purchase each, through the CSV import (the real path that creates accounts).
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const csv = ['date,merchant,amount,type,account,last_four', `${today},Probe Grocer,42.50,purchase,Probe Checking,4242`, `${today},Probe Cafe,6.25,purchase,Probe Savings,5151`].join('\n');
  await runCmd('budget.openImportExport'); await wait(2_500);
  if (await clickAt(await centre('.editor-pane-container [data-px-id="budget.import.text"]'), 300)) {
    await page.keyboard.type(csv, { delay: 2 }); await wait(400);
    await clickAt(await centre('.editor-pane-container [data-px-id="budget.import.run"]'), 3_000);
  }
  const savBefore = await derivedFor('Probe Savings');
  const chkBefore = await derivedFor('Probe Checking');
  console.log(`[part3] derived before: savings ${savBefore.text}, checking ${chkBefore.text}`);

  // The editor: Add Transaction…, Expense first, then Transfer.
  await runCmd('budget.openTransactions'); await wait(2_200);
  const opened = await clickAt(await centre('[data-px-id="budget.addTransaction"]'), 1_200);
  const asExpense = await drawerLabels();
  check('E0 the editor with Type Expense has one "Account" field and no "To account"',
    opened && asExpense.includes('Account') && !asExpense.includes('To account'), { opened, labels: asExpense }, { guard: true });
  const typed = await pickOption(await drawerDropdown('Type'), 'Transfer');
  const asTransfer = await drawerLabels();
  check('E1 Type set to Transfer by the mouse: the account field reads "From account" and a "To account" dropdown appears (no plain "Account")',
    typed && asTransfer.includes('From account') && asTransfer.includes('To account') && !asTransfer.includes('Account'), { typed, labels: asTransfer });
  await screenshot(app, page, path.join(shots, 'editor-transfer-dark.png'), { keepFocus: true });
  // Fill it: Probe Move, $25, From Probe Checking, To Probe Savings; Add Transaction.
  await typeIn('Merchant', 'Probe Move');
  await typeIn('Amount', '25');
  const fromPicked = await pickOption(await drawerDropdown(asTransfer.includes('From account') ? 'From account' : 'Account'), 'Probe Checking');
  const toPicked = await pickOption(await drawerDropdown('To account'), 'Probe Savings');
  const saved = await clickAt(await centre('[data-px-id="budget.txEditor.save"]'), 2_000);
  console.log(`[part3] editor: from ${fromPicked}, to ${toPicked}, saved ${saved}`);

  // The Transactions account filter on Probe Savings lists the transfer.
  await runCmd('budget.openTransactions'); await wait(2_200);
  const filterPicked = await chooseFilter('Probe Savings');
  await wait(1_000);
  const listed = await page.evaluate(() => [...document.querySelectorAll('.editor-pane-container .budget-tx-row')].filter((x) => x.getClientRects().length).map((x) => (x.textContent ?? '').replace(/\s+/g, ' ').trim()));
  check('E2 the Transactions account filter set to Probe Savings (by the mouse) lists the Probe Checking → Probe Savings transfer, and Probe Cafe',
    filterPicked && listed.some((t) => t.includes('Probe Move')) && listed.some((t) => t.includes('Probe Cafe')), { filterPicked, listed });

  // The row opened again keeps both accounts.
  const rowAt = await page.evaluate(() => { const r = [...document.querySelectorAll('.editor-pane-container .budget-tx-row')].find((x) => x.getClientRects().length && (x.textContent ?? '').includes('Probe Move')); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  if (!rowAt) { await chooseFilter('All Accounts'); }
  const reopenAt = rowAt ?? await page.evaluate(() => { const r = [...document.querySelectorAll('.editor-pane-container .budget-tx-row')].find((x) => x.getClientRects().length && (x.textContent ?? '').includes('Probe Move')); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  const reopened = await clickAt(reopenAt, 1_500);
  const again = { from: await drawerValue('From account'), to: await drawerValue('To account') };
  check('E3 the transfer opened again shows From account "Probe Checking" and To account "Probe Savings"',
    reopened && again.from === 'Probe Checking' && again.to === 'Probe Savings', { reopened, ...again });
  await page.keyboard.press('Escape'); await wait(600);

  // Reconcile counts the counter leg with the opposite sign.
  const savAfter = await derivedFor('Probe Savings');
  const chkAfter = await derivedFor('Probe Checking');
  check('E4 Reconcile\'s derived balance: Probe Savings up $25.00 and Probe Checking down $25.00 after the $25 transfer between them',
    savBefore.cents !== null && savAfter.cents !== null && savAfter.cents - savBefore.cents === 2500 && chkAfter.cents - chkBefore.cents === -2500,
    { savings: [savBefore.text, savAfter.text], checking: [chkBefore.text, chkAfter.text] });

  await app.close(); app = null;
  const dbPath = await budgetDb();
  const [accts, moved] = dbPath ? sql(dbPath, [
    { sql: 'SELECT id, last_four FROM accounts' },
    { sql: "SELECT account_id, counter_account_id, amount_cents, tx_type FROM transactions WHERE merchant='Probe Move'" },
  ]) : [[], { error: 'no database' }];
  const idOf = (l4) => (Array.isArray(accts) ? accts.find((a) => a.last_four === l4)?.id : null) ?? null;
  const m = Array.isArray(moved) ? moved : [];
  check('E5 stored: the transfer made in the editor is account_id = Probe Checking, counter_account_id = Probe Savings, amount +2500, type transfer',
    m.length === 1 && m[0].account_id === idOf('4242') && !!idOf('5151') && m[0].counter_account_id === idOf('5151') && m[0].amount_cents === 2500 && m[0].tx_type === 'transfer',
    { moved, checking: idOf('4242'), savings: idOf('5151') });
  check('E6 no page errors in the app run', errors.length === 0, errors.slice(0, 5), { guard: true });
} catch (e) {
  partThree = false;
  console.log(`[part3] could not run: ${e?.stack ?? e}`);
  check('E the real-app part ran', false, String(e?.message ?? e));
} finally {
  if (app) await app.close().catch(() => {});
}

console.log(`\n${passed} passed, ${failed.length} failed${partThree ? '' : ' (part 3 did not finish)'}`);
process.exit(failed.length ? 1 : 0);
