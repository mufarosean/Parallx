// budget-bank-rules-acceptance.mjs — @acceptance for "Budget reads bank emails
// by rule" (docs/MASTER_LIST.md, agreed 2026-12-07). The owner: "think of the
// true design. We know all the different types of transactions, do the math so
// things balance out, instead of allowing AI to subjectively set the
// categories, we make rules that catch each type ... how do we take away the
// guessing from AI where we can be algorithmic about all this?"
//
// Written from the request before the build, by a verifier who is not the
// builder. The builder does not edit this file. Every line not marked [guard]
// failed on the app as it was when it was written (dev at 47a5c3b6); the lines
// marked [guard] passed then and must keep passing.
//
// Sign convention, unchanged: amount_cents > 0 = money out of account_id; a
// transfer is account_id = from, counter_account_id = to, amount +abs.
//
// The builder's calls, tested as the spec:
//   R. Rules first. Every Chase email of families 1-10 (below) is read by a
//      fixed rule; the model (api.lm) is never asked to classify or extract
//      it. Only the category stage may be called, and only for a purchase whose
//      merchant no rule or past choice covers. Families 10 and 11 make no row.
//      Each rule-read email's full body is kept in email_imports (a new column;
//      this probe reads any email_imports column whose name contains "body").
//   L. The daily summary is the record for checking and savings: each listed
//      line matched to at most one row and each row to at most one line (same
//      account, same direction, same amount, the alert's date within 4 days
//      before to 1 day after the summary date). A row linked to a line takes the
//      summary's date. Card purchases (family 2) are on the card, at the alert's
//      Date.
//   P. Card payment: family 7 (or 8 when no 7) + a checking summary out-line of
//      the same amount = ONE row: transfer, checking → card, +abs, confirmed.
//      Family 8 after a 7 (same card, amount, within 5 days) adds nothing; a
//      family 4 "You sent" to CHASE CREDIT CRD of the same amount is the same
//      payment.
//   M. Mortgage: family 4 (to JPMORGAN CHASE) + 9 + the summary line = ONE row:
//      transfer 9821 → 8233, +abs, confirmed.
//   T. Pairing: an out-line on one account's summary and an in-line of the same
//      amount on another's, same day, no alert naming either = ONE transfer.
//   U. A line no alert names and no pair explains: a row on that account, the
//      line's label as merchant, signed by direction, 'review', notes contain
//      "[from the daily summary: no alert named it]". Nothing dropped.
//   D. Deposits: family 5 or 6 + the in-line = one deposit row, negative,
//      confirmed; family 6's merchant is the sender's name.
//   O. Order does not matter (one sync, summaries first, alerts first).
//   H. Hand-edited rows (user_overridden=1) are never deleted or changed, and a
//      line they match gets no second row.
//   F. An email from the bank that no rule reads, which the model calls a
//      purchase: 'review', notes contain "[read by the model: no rule for this
//      email]".
//   C. Reconcile, for a checking or savings account: on how many days the
//      ledger matches the bank's daily summary ("4 of 5 days ...", text with
//      "of"), and each day that does not, with the amount off ("Sep 17",
//      "$75.00"). A day matches when the sum of that account's confirmed and
//      review rows that day equals the summary's deposits minus withdrawals.
//   X. __testables.rereadBankEmails(api, { apply }) fetches the bank emails
//      again from the first stored email's date. apply:false returns
//      { rowsNow, rowsAfter, daysMatchingNow, daysMatchingAfter, daysTotal }
//      (numbers) and writes no transaction; apply:true replaces rows from
//      rule-read emails that were not hand-edited, keeps every hand-edited row,
//      and then every summary day matches.
//
// How it is driven (seams that exist at 47a5c3b6, as in
// budget-ledger-integrity-acceptance.mjs; the builder may add exports but must
// keep these, and must add rereadBankEmails):
//   Part 1 (R L P M T U D H F, twice in a row): the REAL sync,
//     __testables.triggerSyncFromUI(api), __setDbBridge(bridge) on Node's
//     node:sqlite with every ext/budget/db/migrations file run in order. Gmail
//     is a fake MCP tool mcp__gmail__list_emails returning {id, from, subject,
//     snippet, receivedAt, body}; the bodies follow Chase's real layouts (HTML
//     entities, &zwnj; padding, footer text) with made-up names and amounts.
//     The model is a fake api.lm.sendChatRequest that records every call.
//     The day check is computed HERE from the stored rows, not taken from the
//     app.
//   Part 2 (O): the same emails on fresh databases, in three orders.
//   Part 3 (X): a database seeded like the owner's (rows the model made: a card
//     payment filed on the card, card 3528's payment twice, the $2,000 move to
//     savings missing) and rereadBankEmails on it; the fake Gmail here returns
//     only emails received on or after the `since` it is asked for.
//   Part 4 (C): the real app, hidden. Part 1's database file (plus one $75.00
//     row made by hand, so Sep 17 is off) is put where the app keeps Budget's
//     database, the app is launched, Reconcile is opened and the account picked
//     by the mouse, and the text is read off the page. The real app rather than
//     jsdom: renderReconcileSection is not exported, and the section is what a
//     person sees.
// Dates: September 2026, every email received at 12:00 UTC, so the local date
// is the same in any time zone from UTC-11 to UTC+11.
//
// Run (Windows; on Linux prefix xvfb-run -a):
//   node scripts/build.mjs && node tests/probes/budget-bank-rules-acceptance.mjs [outDir]
//   PARALLX_PROBE_BUILD=/path/to/built/tree node tests/probes/budget-bank-rules-acceptance.mjs [outDir]
// Screenshots (shots/reconcile-checking.png, shots/reconcile-savings.png) are
// for a person to look at, not judged here.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { PROJECT_ROOT, launchEnv, screenshot, toolList, setToolEnabled } from './scene.mjs';

const BUILD = process.env.PARALLX_PROBE_BUILD ? path.resolve(process.env.PARALLX_PROBE_BUILD) : PROJECT_ROOT;
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'budget-bank-rules');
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

// ── Migrations, as electron/database.cjs runs them ──
const MIGRATIONS = path.join(BUILD, 'ext', 'budget', 'db', 'migrations');
const migrationFiles = fss.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
function runMigrations(db) {
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))');
  for (const f of migrationFiles) {
    db.exec('BEGIN');
    try { db.exec(fss.readFileSync(path.join(MIGRATIONS, f), 'utf8')); db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw new Error(`${f}: ${e.message}`); }
  }
}
const cols = (db, t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);

const { __testables: T } = await import(pathToFileURL(path.join(BUILD, 'ext', 'budget', 'main.js')).href);
const norm = (p) => (p ?? []).map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
function useDb(sdb) {
  const wrap = (f) => async (sql, params) => { try { return f(sql, norm(params)); } catch (e) { return { error: { code: 'SQLITE', message: String(e?.message ?? e) } }; } };
  T.__setDbBridge({
    run: wrap((sql, p) => { sdb.prepare(sql).run(...p); return {}; }),
    get: wrap((sql, p) => ({ row: sdb.prepare(sql).get(...p) })),
    all: wrap((sql, p) => ({ rows: sdb.prepare(sql).all(...p) })),
    close: async () => ({}),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// The emails (Chase's layouts; every name and amount made up)
// ════════════════════════════════════════════════════════════════════════════
const FROM = 'Chase <no.reply.alerts@chase.com>';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const mdY = (d) => { const [y, m, dd] = d.split('-'); return `${MON[Number(m) - 1]} ${dd}, ${y}`; };
const weekday = (d) => WD[new Date(`${d}T12:00:00Z`).getUTCDay()];
const money = (c) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nextDay = (d) => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const zw = (n) => '&zwnj;&nbsp;'.repeat(n);
const footer = (id) => [
  '',
  'You are receiving this alert because you chose to get it. You can change your alert settings in the Chase Mobile&reg; app.',
  'Please don&#39;t reply to this automatically generated service email.',
  'Privacy Notice&nbsp;|&nbsp;Security&nbsp;|&nbsp;Contact us',
  'JPMorgan Chase Bank, N.A. Member FDIC',
  '&copy; 2026 JPMorgan Chase &amp; Co.',
  `Probe footer end ${id}.`,
].join('\n');
const E = [];
const mail = (id, family, received, subject, lines) => {
  const body = `${lines.join('\n')}\n${footer(id)}`;
  E.push({ id, family, from: FROM, subject, snippet: body.replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200), receivedAt: `${received}T12:00:00.000Z`, body });
};

// The summaries, with the running end-of-day balance (the bank's equation closes every day).
const SUMS = [];
const bal = { 9821: 500000, 6307: 1000000 };
function summary(id, l4, day, outs, ins, pad = 30) {
  const W = outs.reduce((s, [, c]) => s + c, 0); const D = ins.reduce((s, [, c]) => s + c, 0);
  bal[l4] += D - W;
  SUMS.push({ id, l4, day, net: D - W, lines: outs.length + ins.length });
  mail(id, 1, nextDay(day), `Your daily summary for account ending in (...${l4})`, [
    'Daily summary', zw(pad), `Account summary for ${weekday(day)}, ${mdY(day)}`, 'Account ending in', `(...${l4})`,
    'End of Day Balance', money(bal[l4]),
    'Total Withdrawals', money(W), ...outs.flatMap(([l, c]) => [`&bull; ${l}`, money(c)]),
    'Total Deposits', money(D), ...ins.flatMap(([l, c]) => [`&bull; ${l}`, money(c)]),
    'This may not be a complete list of your transactions. Check chase.com for the most up-to-date details.',
  ]);
}

// Alerts.
mail('a01', 5, '2026-09-10', 'Your $2,776.32 direct deposit posted to account ending in (...9821)',
  ['Deposit posted', 'You have a direct deposit of $2,776.32', 'Account ending in', '(...9821)', 'Posted', 'Sep 10, 2026 at 4:02 AM ET', 'Amount', '$2,776.32']);
mail('a02', 7, '2026-09-10', 'Your credit card payment is scheduled',
  ['Payment scheduled', 'Payment scheduled', 'Thank you for scheduling your credit card payment', 'Here are the details of your payment:', 'Account', 'Prime Visa(...7610)', 'Amount', '$593.70', 'Payment authorized on', 'Sep 10, 2026', 'Effective date', 'Sep 10, 2026', 'If you made your payment after 8 PM ET, it may be applied the next business day.']);
mail('a03', 4, '2026-09-10', 'You sent $593.70 from account ending in (...9821)',
  ['Transfer alert', 'You sent $593.70 to CHASE CREDIT CRD', 'Account ending in', '(...9821)', 'Sent on', 'Sep 10, 2026 at 6:10 AM ET', 'Recipient', 'CHASE CREDIT CRD', 'Amount', '$593.70']);
mail('a04', 2, '2026-09-11', 'You made a $145.78 transaction with HEB CURBSIDE',
  ['This transaction is above the level you set, see more here.', zw(120), 'Transaction alert', 'You made a $145.78 transaction', 'Account', 'Chase Freedom Flex Mastercard (...4945)', 'Date', 'Sep 11, 2026 at 9:22 AM ET', 'Merchant', 'HEB CURBSIDE', 'Amount', '$145.78']);
mail('a05', 3, '2026-09-11', 'Your debit card transaction of $58.25 from account ending in (…9821)',
  ['Transaction alert', 'You made a debit card transaction of $58.25 with PROBE FUNDRAISER', 'Account ending in', '(...9821)', 'Made on', 'Sep 11, 2026 at 1:39 PM ET', 'Description', 'PROBE FUNDRAISER', 'Amount', '$58.25']);
mail('a06', 10, '2026-09-12', 'Your automatic mortgage payment is scheduled',
  ['Your mortgage payment is on its way', zw(80), 'Auto-pay enabled', 'Your scheduled mortgage payment will be withdrawn soon', 'Make sure you have enough money in your pay-from account.', 'Account', '(…8233)', 'Payment date', '09/15/2026', 'Amount', '$904.76', 'Review account']);
mail('a07', 4, '2026-09-15', 'You sent $904.76 from account ending in (...9821)',
  ['Transfer alert', 'You sent $904.76 to JPMORGAN CHASE', 'Account ending in', '(...9821)', 'Sent on', 'Sep 15, 2026 at 4:36 AM ET', 'Recipient', 'JPMORGAN CHASE', 'Amount', '$904.76']);
mail('a08', 9, '2026-09-15', 'We received your mortgage payment',
  ['Thank you for your payment', zw(80), 'Payment received', 'Thank you for your mortgage payment', 'This payment has been applied to your account.', 'Account', '(…8233)', 'Payment amount', '$904.76', 'Review account']);
mail('a09', 6, '2026-09-14', 'You received money with Zelle®',
  ['Zelle&reg; payment', 'PROBE SENDER QUINN sent you money', 'Here are the details:', 'Amount', '$332.30', 'Sent on', 'Sep 14, 2026', 'Transaction number', '10000000001', 'Memo', 'Probe dinner']);
mail('a10', 7, '2026-09-16', 'Your credit card payment is scheduled',
  ['Payment scheduled', 'Payment scheduled', 'Thank you for scheduling your credit card payment', 'Here are the details of your payment:', 'Account', 'Chase Freedom Unlimited Visa (...3528)', 'Amount', '$122.09', 'Payment authorized on', 'Sep 16, 2026', 'Effective date', 'Sep 17, 2026', 'If you made your payment after 8 PM ET, it may be applied the next business day.']);
mail('a11', 8, '2026-09-17', 'We\'ve received your Chase Freedom Unlimited Visa payment',
  ['This payment has been applied to your account.', zw(120), 'Payment received', 'We\'ve received your credit card payment', 'This payment has been applied to your account.', 'Account', 'Chase Freedom Unlimited Visa (...3528)', 'Posted date', 'Sep 17, 2026', 'Payment amount', '$122.09']);
// F: from the bank, a layout no rule knows.
mail('a12', 'F', '2026-09-14', 'Your card had a charge',
  ['Probe notice', 'We noticed a charge of $19.99 to PROBE STREAMING on your card ending in 4945 on Sep 14, 2026.', 'If you do not recognize it, call us.']);
// Family 11: no money moved.
mail('a13', 11, '2026-09-13', 'Your latest statement is now available',
  ['Your statement is ready', 'Your statement for account ending in (...9821) is now available.', 'Sign in to see it.']);
mail('a14', 11, '2026-09-13', 'Your credit card statement is available',
  ['Your statement is ready', 'Chase Freedom Flex Mastercard (...4945)', 'Statement balance $1,234.56', 'Minimum payment due $35.00', 'Payment due date Oct 08, 2026']);
mail('a15', 11, '2026-09-14', 'Earn more with Chase',
  ['A probe offer', 'Get a $200 bonus when you open a new account.', 'Terms apply.']);

// The daily summaries (one per account per day, arriving the next morning).
summary('s01', 9821, '2026-09-10', [['Withdrawal', 59370]], [['Direct Deposit', 277632]]);
summary('s02', 9821, '2026-09-12', [['Debit Card', 5825], ['Chase QuickPay Debit', 4000]], []);
summary('s03', 9821, '2026-09-15', [['Withdrawal', 90476], ['Withdrawal', 200000]], [['Deposit', 33230]], 900); // padded past 3,000 characters
summary('s04', 9821, '2026-09-16', [['Withdrawal', 8659]], []);
summary('s05', 9821, '2026-09-17', [['Withdrawal', 12209]], [['Deposit', 400000]]);
summary('s06', 6307, '2026-09-15', [], [['Deposit', 200000]]);
summary('s07', 6307, '2026-09-16', [], []); // the empty day
summary('s08', 6307, '2026-09-17', [['Withdrawal', 400000]], []);

const byId = new Map(E.map((e) => [e.id, e]));
const RULE_READ = E.filter((e) => typeof e.family === 'number' && e.family <= 10);
const ALERTS = E.filter((e) => e.family !== 1); const SUMMARIES = E.filter((e) => e.family === 1);
const MARKERS = ['Account summary for', 'Transaction alert', 'Transfer alert', 'Deposit posted', 'Payment scheduled', 'Payment received', 'Auto-pay enabled', 'sent you money'];
const F_SUBJECT = byId.get('a12').subject;
console.log(`[fixtures] ${E.length} emails; the longest body ${Math.max(...E.map((e) => e.body.length))} characters`);

// ── A database like the owner's: his accounts, his past choices, one row he made by hand ──
const ACCTS = [['acc-chk', '9821', 'checking', 'Probe Checking'], ['acc-sav', '6307', 'savings', 'Probe Savings'],
  ['acc-flex', '4945', 'credit_card', 'Probe Flex'], ['acc-unl', '3528', 'credit_card', 'Probe Unlimited'],
  ['acc-prime', '7610', 'credit_card', 'Probe Prime'], ['acc-mtg', '8233', 'other', 'Probe Mortgage']];
const A = Object.fromEntries(ACCTS.map(([id, l4]) => [l4, id]));
const L4 = Object.fromEntries(ACCTS.map(([id, l4]) => [id, l4]));
function seed(db) {
  for (const [id, l4, kind, name] of ACCTS) db.prepare('INSERT INTO accounts (id, last_four, kind, display_name) VALUES (?,?,?,?)').run(id, l4, kind, name);
  db.prepare("INSERT INTO categories (id, name, kind, sort_order) VALUES ('cat-groc', 'Probe Groceries', 'expense', 1), ('cat-fun', 'Probe Fun', 'expense', 2)").run();
  const hand = db.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, account_id, status, notes, user_overridden, tx_type, source, category_id, categorization_source, created_at, updated_at)
                           VALUES (?,?,?,?,?,'confirmed',?,1,'purchase','manual',?,?,?,?)`);
  hand.run('hand-heb-1', 'HEB CURBSIDE', 9120, '2026-08-04', A[4945], null, 'cat-groc', 'manual', '2026-08-04T15:00:00.000Z', '2026-08-04T15:00:00.000Z');
  hand.run('hand-heb-2', 'HEB CURBSIDE', 11050, '2026-08-18', A[4945], null, 'cat-groc', 'manual', '2026-08-18T15:00:00.000Z', '2026-08-18T15:00:00.000Z');
  hand.run('hand-rent', 'Probe Landlord', 8659, '2026-09-16', A[9821], 'my own note', null, null, '2026-09-16T15:00:00.000Z', '2026-09-16T15:00:00.000Z');
}
const HAND = ['hand-heb-1', 'hand-heb-2', 'hand-rent'];

// ── The fake host: Gmail, the model, the window ──
function makeApi(list, { filterSince = false } = {}) {
  const log = { lm: [], gmailArgs: [], errors: [] };
  const api = {
    workspace: { getConfiguration: () => ({ get: (k, d) => (k === 'syncStartDate' ? '2026-01-01' : d) }) },
    mcp: {
      listTools: async () => [{ name: 'mcp__gmail__list_emails' }],
      invokeTool: async (_name, args) => {
        log.gmailArgs.push(args ?? {});
        const since = typeof args?.since === 'string' ? args.since.slice(0, 10) : null;
        const msgs = list().filter((e) => !filterSince || !since || e.receivedAt.slice(0, 10) >= since);
        return { content: JSON.stringify({ messages: msgs.map(({ id, from, subject, snippet, receivedAt, body }) => ({ id, from, subject, snippet, receivedAt, body })) }) };
      },
    },
    lm: {
      getActiveModel: () => 'probe-model',
      getModels: async () => [{ id: 'probe-model' }],
      sendChatRequest: (_model, msgs, opts) => {
        const text = (msgs ?? []).map((m) => String(m?.content ?? '')).join('\n');
        const props = Object.keys(opts?.format?.properties ?? {});
        log.lm.push({ text, props });
        const answer = text.includes(F_SUBJECT) || text.includes('PROBE STREAMING') && !/categor/i.test(text)
          ? { event_type: 'purchase', account_kind_hint: 'credit_card', category: 'Probe Fun',
              items: [{ merchant: 'PROBE STREAMING', amount: 19.99, card_last_four: '4945', from_last_four: null, to_last_four: null, account_kind_hint: 'credit_card', transaction_date: '2026-09-14', confidence: 'high' }] }
          : { event_type: 'other', account_kind_hint: 'other', items: [], accounts: [], category: 'Probe Fun' };
        return (async function* () { yield { content: JSON.stringify(answer), done: true }; })();
      },
    },
    window: {
      showWarningMessage: async (_m, ...actions) => actions.find((a) => /^Sync\b/.test(a?.title ?? '')) ?? undefined,
      showInformationMessage: async () => undefined,
      showErrorMessage: async (m) => { log.errors.push(m); return undefined; },
    },
  };
  return { api, log };
}
const sync = async (api) => T.triggerSyncFromUI(api).catch((e) => ({ thrown: String(e?.message ?? e) }));

// ── Reading the ledger back ──
const txOf = (db) => {
  const hasCounter = cols(db, 'transactions').includes('counter_account_id');
  return db.prepare(`SELECT id, gmail_message_id AS email, merchant, amount_cents AS cents, transaction_date AS date, status, notes, tx_type AS type,
                            account_id AS acct, ${hasCounter ? 'counter_account_id' : 'NULL'} AS counter, category_id AS cat, user_overridden AS uo, updated_at
                       FROM transactions ORDER BY transaction_date, amount_cents`).all().map((r) => ({ ...r }));
};
const brief = (r) => (r ? { id: r.id, acct: L4[r.acct] ?? r.acct, counter: L4[r.counter] ?? r.counter, cents: r.cents, date: r.date, type: r.type, status: r.status, merchant: r.merchant, notes: r.notes } : null);
const live = (rows) => rows.filter((r) => r.status === 'confirmed' || r.status === 'review');
const touching = (rows, l4) => live(rows).filter((r) => r.acct === A[l4] || r.counter === A[l4]);
const notesHas = (r, s) => String(r?.notes ?? '').includes(s);
const keyOf = (r) => [L4[r.acct] ?? r.acct, L4[r.counter] ?? r.counter, r.cents, r.date, r.type, r.status, String(r.merchant ?? '').trim().toLowerCase()].join('|');
const keySet = (rows) => live(rows).filter((r) => !HAND.includes(r.id)).map(keyOf).sort();
/** The day check, computed here: confirmed + review rows on the account that day, money in, against the summary's deposits minus withdrawals. */
function dayCheck(rows) {
  return SUMS.map((s) => {
    let netIn = 0;
    for (const r of live(rows)) {
      if (r.date !== s.day) continue;
      if (r.acct === A[s.l4]) netIn -= r.cents; else if (r.counter === A[s.l4]) netIn += r.cents;
    }
    return { l4: s.l4, day: s.day, bank: s.net, ledger: netIn, ok: netIn === s.net };
  });
}
const handSnap = (rows) => JSON.stringify(rows.filter((r) => HAND.includes(r.id)).sort((a, b) => a.id.localeCompare(b.id)));

// ════════════════════════════════════════════════════════════════════════════
// Part 1 — the real sync on every email, one database (a file: Part 4 opens it in the app)
// ════════════════════════════════════════════════════════════════════════════
const ledgerFile = path.join(root, 'part1-ledger.db');
const db1 = new DatabaseSync(ledgerFile);
runMigrations(db1); seed(db1); useDb(db1);
const handBefore = handSnap(txOf(db1));
const run1 = makeApi(() => E);
const res1 = await sync(run1.api);
console.log(`[part1] sync: ${JSON.stringify(res1)}; model asked ${run1.log.lm.length} times; errors ${JSON.stringify(run1.log.errors)}`);
const rows1 = txOf(db1);
const newRows1 = rows1.filter((r) => !HAND.includes(r.id));
console.log(`[part1] ${newRows1.length} new rows:\n  ${newRows1.map((r) => JSON.stringify(brief(r))).join('\n  ')}`);

check('[setup] the real sync ran through to the end (ok, no error shown)', res1?.ok === true && run1.log.errors.length === 0, { res1, errors: run1.log.errors }, { guard: true });

// ── R. Rules first ──
{
  const about = (c) => RULE_READ.filter((e) => c.text.includes(e.subject) || MARKERS.some((m) => c.text.includes(m))).map((e) => e.id);
  const asked = run1.log.lm.map((c) => ({ about: about(c), head: c.text.slice(0, 120) })).filter((c) => c.about.length);
  check('R1 the model is never asked about an email of families 1-10 (no call carries their subject or their template\'s wording)',
    asked.length === 0, { calls: run1.log.lm.length, about: asked.slice(0, 4) });
  const isCategory = (c) => (c.props.includes('category') && !c.props.includes('items') && !c.props.includes('event_type')) || (/categor/i.test(c.text) && !MARKERS.some((m) => c.text.includes(m)));
  const other = run1.log.lm.filter((c) => !c.text.includes(F_SUBJECT) && !isCategory(c)).map((c) => c.text.slice(0, 120));
  check('R2 every model call is either the category stage or about the email no rule reads (F)',
    other.length === 0, { notCategoryOrF: other.length, sample: other.slice(0, 3) });
  const heb = run1.log.lm.filter((c) => /HEB CURBSIDE/i.test(c.text)).map((c) => c.text.slice(0, 120));
  check('R3 the model is not asked about HEB CURBSIDE: two past picks of Probe Groceries cover it', heb.length === 0, heb.slice(0, 3));
  check('R4 the email no rule reads (F) does go to the model', run1.log.lm.some((c) => c.text.includes(F_SUBJECT)), run1.log.lm.length, { guard: true });
  const bodyCols = cols(db1, 'email_imports').filter((c) => /body/i.test(c));
  const missing = RULE_READ.filter((e) => {
    const row = bodyCols.length ? db1.prepare(`SELECT ${bodyCols.join(', ')} FROM email_imports WHERE gmail_message_id=?`).get(e.id) : null;
    return !row || !bodyCols.some((c) => String(row[c] ?? '').includes(`Probe footer end ${e.id}.`) && String(row[c] ?? '').length >= e.body.length * 0.9);
  }).map((e) => e.id);
  check('R5 every rule-read email\'s whole body is kept in email_imports (a *body* column holds it to its last footer line, the 4,800-character summary included)',
    bodyCols.length > 0 && missing.length === 0, { bodyCols, missing });
  const fromNoMoney = newRows1.filter((r) => ['a06', 'a13', 'a14', 'a15'].includes(r.email)).map(brief);
  check('R6 the mortgage-scheduled email (family 10) and the statement and offer emails (family 11) make no row', fromNoMoney.length === 0, fromNoMoney, { guard: true });
}

// ── L, P, M, T, U, D, H, F: the rows ──
{
  const chk = live(newRows1).filter((r) => r.acct === A[9821] || r.counter === A[9821]);
  const deb = chk.filter((r) => r.cents === 5825);
  check('L1 the debit card alert (made Sep 11) and the Sep 12 summary\'s "Debit Card $58.25": ONE row on 9821, +5825, dated the summary\'s day 2026-09-12, purchase, confirmed, PROBE FUNDRAISER',
    deb.length === 1 && deb[0].acct === A[9821] && deb[0].date === '2026-09-12' && deb[0].type === 'purchase' && deb[0].status === 'confirmed' && /probe fundraiser/i.test(deb[0].merchant ?? ''), deb.map(brief));
  const heb = touching(newRows1, 4945).filter((r) => r.cents === 14578);
  check('L2 the card purchase alert: ONE row on card 4945, +14578, at the alert\'s date 2026-09-11, purchase, confirmed, filed Probe Groceries from the past picks',
    heb.length === 1 && heb[0].acct === A[4945] && heb[0].date === '2026-09-11' && heb[0].type === 'purchase' && heb[0].status === 'confirmed' && heb[0].cat === 'cat-groc', heb.map(brief));
  const prime = touching(newRows1, 7610);
  check('P1 card 7610: scheduled (family 7) + "You sent $593.70 to CHASE CREDIT CRD" (family 4) + the Sep 10 summary line = ONE row: transfer 9821 → 7610, +59370, 2026-09-10, confirmed',
    prime.length === 1 && prime[0].acct === A[9821] && prime[0].counter === A[7610] && prime[0].cents === 59370 && prime[0].type === 'transfer' && prime[0].status === 'confirmed' && prime[0].date === '2026-09-10', prime.map(brief));
  const unl = touching(newRows1, 3528);
  check('P2 card 3528: scheduled (family 7) and received (family 8) + the Sep 17 summary line = ONE row: transfer 9821 → 3528, +12209, 2026-09-17, confirmed',
    unl.length === 1 && unl[0].acct === A[9821] && unl[0].counter === A[3528] && unl[0].cents === 12209 && unl[0].type === 'transfer' && unl[0].status === 'confirmed' && unl[0].date === '2026-09-17', unl.map(brief));
  const mtg = live(newRows1).filter((r) => r.cents === 90476 || r.cents === -90476 || r.acct === A[8233] || r.counter === A[8233]);
  // Changed 2026-12-30: a mortgage payment is money spent from the bank account, not a move between his accounts (bank-ledger.js says so since 2026-12).
  check('M1 the mortgage: "You sent $904.76 to JPMORGAN CHASE" + "We received your mortgage payment" + the Sep 15 line = ONE row: a purchase from 9821, +90476, 2026-09-15, confirmed',
    mtg.length === 1 && mtg[0].acct === A[9821] && !mtg[0].counter && mtg[0].cents === 90476 && mtg[0].type === 'purchase' && mtg[0].status === 'confirmed' && mtg[0].date === '2026-09-15', mtg.map(brief));
  const toSav = live(newRows1).filter((r) => Math.abs(r.cents) === 200000);
  check('T1 Sep 15: checking\'s "Withdrawal $2,000.00" and savings\' "Deposit $2,000.00", no alert = ONE row: transfer 9821 → 6307, +200000, confirmed',
    toSav.length === 1 && toSav[0].acct === A[9821] && toSav[0].counter === A[6307] && toSav[0].cents === 200000 && toSav[0].type === 'transfer' && toSav[0].status === 'confirmed' && toSav[0].date === '2026-09-15', toSav.map(brief));
  const back = live(newRows1).filter((r) => Math.abs(r.cents) === 400000);
  check('T2 Sep 17: savings\' "Withdrawal $4,000.00" and checking\'s "Deposit $4,000.00" = ONE row: transfer 6307 → 9821, +400000, confirmed',
    back.length === 1 && back[0].acct === A[6307] && back[0].counter === A[9821] && back[0].cents === 400000 && back[0].type === 'transfer' && back[0].status === 'confirmed' && back[0].date === '2026-09-17', back.map(brief));
  const qp = live(newRows1).filter((r) => r.cents === 4000 || r.cents === -4000);
  check('U1 the Sep 12 line "Chase QuickPay Debit $40.00" no alert names: ONE row on 9821, merchant "Chase QuickPay Debit", +4000, 2026-09-12, review, notes "[from the daily summary: no alert named it]"',
    qp.length === 1 && qp[0].acct === A[9821] && qp[0].merchant === 'Chase QuickPay Debit' && qp[0].date === '2026-09-12' && qp[0].status === 'review' && notesHas(qp[0], '[from the daily summary: no alert named it]'), qp.map(brief));
  const dd = live(newRows1).filter((r) => Math.abs(r.cents) === 277632);
  check('D1 the direct deposit alert + the Sep 10 "Direct Deposit" line: ONE deposit row on 9821, -277632, 2026-09-10, confirmed',
    dd.length === 1 && dd[0].acct === A[9821] && dd[0].cents === -277632 && dd[0].type === 'deposit' && dd[0].status === 'confirmed' && dd[0].date === '2026-09-10', dd.map(brief));
  const z = live(newRows1).filter((r) => Math.abs(r.cents) === 33230);
  check('D2 the Zelle email (sent Sep 14) + the Sep 15 "Deposit $332.30" line: ONE deposit row on 9821, -33230, 2026-09-15, confirmed, merchant the sender PROBE SENDER QUINN',
    z.length === 1 && z[0].acct === A[9821] && z[0].cents === -33230 && z[0].type === 'deposit' && z[0].status === 'confirmed' && z[0].date === '2026-09-15' && String(z[0].merchant ?? '').trim().toLowerCase() === 'probe sender quinn', z.map(brief));
  check('H1 the rows made by hand (two HEB picks, Probe Landlord) are unchanged', handSnap(rows1) === handBefore, { before: handBefore, after: handSnap(rows1) }, { guard: true });
  const rent = live(rows1).filter((r) => r.cents === 8659);
  check('H2 the Sep 16 line "Withdrawal $86.59" matches the hand-made Probe Landlord row: no second row', rent.length === 1 && rent[0].id === 'hand-rent', rent.map(brief), { guard: true });
  const f = live(newRows1).filter((r) => r.cents === 1999);
  check('F1 the bank email no rule reads, which the model calls a purchase: ONE row on 4945, +1999, review, notes "[read by the model: no rule for this email]"',
    f.length === 1 && f[0].acct === A[4945] && f[0].status === 'review' && notesHas(f[0], '[read by the model: no rule for this email]'), f.map(brief));
  const days = dayCheck(rows1);
  check(`DAY1 by this probe's own sum, every one of the ${SUMS.length} daily summaries (checking and savings, the empty day too) matches the ledger that day`,
    days.every((d) => d.ok), days.filter((d) => !d.ok));
  check('N1 eleven new rows in all, nothing more and nothing dropped (the ten above with HEB, and F)', newRows1.length === 11, { rows: newRows1.length });
}

// ── Twice in a row ──
{
  const again = makeApi(() => E);
  const r = await sync(again.api);
  const rows = txOf(db1);
  check('W1 the same emails synced a second time change no row', r?.ok === true && JSON.stringify(rows) === JSON.stringify(rows1), { r, before: rows1.length, after: rows.length }, { guard: true });
}

// The day off on purpose, for Part 4: a $75.00 row made by hand on checking, Sep 17, that no line names.
db1.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, account_id, status, user_overridden, tx_type, source)
             VALUES ('hand-extra', 'Probe Extra', 7500, '2026-09-17', ?, 'confirmed', 1, 'purchase', 'manual')`).run(A[9821]);
db1.close();

// ════════════════════════════════════════════════════════════════════════════
// Part 2 — order does not matter
// ════════════════════════════════════════════════════════════════════════════
const canonical = keySet(rows1);
async function inOrder(label, batches) {
  const db = new DatabaseSync(':memory:');
  runMigrations(db); seed(db); useDb(db);
  for (const b of batches) { const { api } = makeApi(() => b); await sync(api); }
  const k = keySet(txOf(db));
  db.close();
  return { label, same: JSON.stringify(k) === JSON.stringify(canonical), only: k.filter((x) => !canonical.includes(x)), missing: canonical.filter((x) => !k.includes(x)) };
}
for (const [name, batches] of [
  ['O1 the same emails handed over in reverse order, one sync', [[...E].reverse()]],
  ['O2 the alerts in one sync, the summaries in a later sync', [ALERTS, SUMMARIES]],
  ['O3 the summaries in one sync, the alerts in a later sync', [SUMMARIES, ALERTS]],
]) {
  const o = await inOrder(name, batches);
  check(`${name}: the same rows as all at once (account, counter, amount, date, type, status, merchant), and all at once gave the eleven`,
    o.same && canonical.length === 11, { canonical: canonical.length, only: o.only, missing: o.missing });
}
useDb(new DatabaseSync(':memory:')); // nothing below writes through the old bridge

// ════════════════════════════════════════════════════════════════════════════
// Part 3 — reread, on a ledger like the owner's
// ════════════════════════════════════════════════════════════════════════════
{
  const db = new DatabaseSync(':memory:');
  runMigrations(db); seed(db); useDb(db);
  const imp = db.prepare(`INSERT INTO email_imports (gmail_message_id, received_at, raw_subject, raw_snippet, is_transaction, is_balance, classifier_model, processed_at, malformed)
                          VALUES (?,?,?,?,?,?,'probe-old-model',?,0)`);
  for (const e of E) imp.run(e.id, e.receivedAt, e.subject, e.snippet, [1, 11, 10].includes(e.family) ? 0 : 1, e.family === 1 ? 1 : 0, e.receivedAt);
  db.prepare("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('last_synced_at', '\"2026-09-18T12:00:00.000Z\"')").run();
  const old = db.prepare(`INSERT INTO transactions (id, gmail_message_id, merchant, amount_cents, transaction_date, account_id, status, tx_type, extractor_model, user_overridden, notes, category_id, categorization_source)
                          VALUES (?,?,?,?,?,?,'confirmed',?,'probe-old-model',?,?,?,?)`);
  // What the model made of them: the 7610 payment on the card and again as a purchase, 3528 twice, no $2,000 or $4,000 move.
  old.run('old-dd', 'a01', null, -277632, '2026-09-10', A[9821], 'deposit', 0, null, null, null);
  old.run('old-prime', 'a02', 'Prime Visa', -59370, '2026-09-10', A[7610], 'transfer', 0, null, null, null);
  old.run('old-sent', 'a03', 'CHASE CREDIT CRD', 59370, '2026-09-10', A[9821], 'purchase', 0, null, null, null);
  old.run('old-heb', 'a04', 'HEB CURBSIDE', 14578, '2026-09-11', A[4945], 'purchase', 1, 'probe hand note', 'cat-groc', 'manual'); // he edited this one
  old.run('old-debit', 'a05', 'PROBE FUNDRAISER', 5825, '2026-09-11', A[9821], 'purchase', 0, null, null, null);
  old.run('old-mtg-sent', 'a07', 'JPMORGAN CHASE', 90476, '2026-09-15', A[9821], 'purchase', 0, null, null, null);
  old.run('old-mtg-recv', 'a08', 'Mortgage', -90476, '2026-09-15', A[8233], 'transfer', 0, null, null, null);
  old.run('old-zelle', 'a09', 'PROBE SENDER QUINN', -33230, '2026-09-14', A[9821], 'deposit', 0, null, null, null);
  old.run('old-unl-a', 'a10', 'Freedom Unlimited', -12209, '2026-09-16', A[3528], 'transfer', 0, null, null, null);
  old.run('old-unl-b', 'a11', 'Freedom Unlimited', -12209, '2026-09-17', A[3528], 'transfer', 0, null, null, null);
  old.run('old-f', 'a12', 'PROBE STREAMING', 1999, '2026-09-14', A[4945], 'purchase', 0, null, null, null);
  const KEEP = [...HAND, 'old-heb'];
  const keepSnap = (rows) => JSON.stringify(rows.filter((r) => KEEP.includes(r.id)).sort((a, b) => a.id.localeCompare(b.id)));
  const rows0 = txOf(db); const keep0 = keepSnap(rows0);
  const days0 = dayCheck(rows0);
  console.log(`[part3] seeded ${rows0.length} rows; by this probe's sum ${days0.filter((d) => d.ok).length} of ${days0.length} days match now`);

  const fn = T.rereadBankEmails;
  check('X0 __testables.rereadBankEmails is a function', typeof fn === 'function', typeof fn);
  const dry = makeApi(() => E, { filterSince: true });
  let cmp = null; let dryErr = null;
  if (typeof fn === 'function') { try { cmp = await fn(dry.api, { apply: false }); } catch (e) { dryErr = String(e?.message ?? e); } }
  const rowsDry = txOf(db);
  const nums = cmp && ['rowsNow', 'rowsAfter', 'daysMatchingNow', 'daysMatchingAfter', 'daysTotal'].every((k) => typeof cmp[k] === 'number' && Number.isFinite(cmp[k]));
  const mismatchNow = days0.filter((d) => !d.ok).length;
  check('X1 apply:false returns rowsNow, rowsAfter, daysMatchingNow, daysMatchingAfter, daysTotal as numbers: every day matches after, fewer match now, and daysMatchingNow agrees with this probe\'s own sum (daysTotal less the days that do not match)',
    !!nums && cmp.daysMatchingAfter === cmp.daysTotal && cmp.daysMatchingNow < cmp.daysMatchingAfter && [SUMS.length, SUMS.length - 1].includes(cmp.daysTotal) && cmp.daysMatchingNow === cmp.daysTotal - mismatchNow,
    { cmp, dryErr, mismatchNow, summaries: SUMS.length });
  check('X2 apply:false writes no transaction', !!fn && !dryErr && JSON.stringify(rowsDry) === JSON.stringify(rows0), { dryErr, before: rows0.length, after: rowsDry.length });
  const sinces = dry.log.gmailArgs.map((a) => a?.since ?? null);
  check('X3 it asks Gmail again from the first stored email\'s date (since on or before 2026-09-10), not from the last sync (Sep 18)',
    sinces.length > 0 && sinces.every((s) => typeof s === 'string' && s.slice(0, 10) <= '2026-09-10'), sinces);

  const wet = makeApi(() => E, { filterSince: true });
  let applyErr = null;
  if (typeof fn === 'function') { try { await fn(wet.api, { apply: true }); } catch (e) { applyErr = String(e?.message ?? e); } }
  const rowsA = txOf(db);
  const daysA = dayCheck(rowsA);
  check(`X4 after apply:true every one of the ${SUMS.length} summary days matches the ledger, by this probe's own sum`, !applyErr && daysA.every((d) => d.ok), { applyErr, off: daysA.filter((d) => !d.ok) });
  const prime = touching(rowsA, 7610); const unl = touching(rowsA, 3528);
  const sav = live(rowsA).filter((r) => r.acct === A[9821] && r.counter === A[6307] && r.cents === 200000 && r.date === '2026-09-15');
  const back = live(rowsA).filter((r) => r.acct === A[6307] && r.counter === A[9821] && r.cents === 400000 && r.date === '2026-09-17');
  check('X5 after apply: card 7610\'s payment is ONE transfer 9821 → 7610 (not on the card, not also a purchase); card 3528\'s is ONE transfer 9821 → 3528; the $2,000 move 9821 → 6307 and the $4,000 move back are there',
    prime.length === 1 && prime[0].acct === A[9821] && prime[0].counter === A[7610] && prime[0].cents === 59370
      && unl.length === 1 && unl[0].acct === A[9821] && unl[0].counter === A[3528] && unl[0].cents === 12209
      && sav.length === 1 && back.length === 1,
    { prime: prime.map(brief), unl: unl.map(brief), sav: sav.length, back: back.length });
  const heb = live(rowsA).filter((r) => r.acct === A[4945] && r.cents === 14578);
  check('X6 after apply: every hand-edited row is unchanged (the HEB row he edited from its email, the HEB picks, Probe Landlord), and the HEB email gets no second row beside his',
    typeof fn === 'function' && !applyErr && keepSnap(rowsA) === keep0 && heb.length === 1 && heb[0].id === 'old-heb', { ran: typeof fn === 'function' && !applyErr, kept: keepSnap(rowsA) === keep0, heb: heb.map(brief) });
  const askedAbout = [...dry.log.lm, ...wet.log.lm].filter((c) => RULE_READ.some((e) => c.text.includes(e.subject)) || MARKERS.some((m) => c.text.includes(m))).length;
  check('X7 the reread asks the model about no email of families 1-10', !!fn && askedAbout === 0, { askedAbout, calls: dry.log.lm.length + wet.log.lm.length });
  db.close();
}

// ════════════════════════════════════════════════════════════════════════════
// Part 4 — the real app: Reconcile's day check
// ════════════════════════════════════════════════════════════════════════════
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace');
// Budget keeps its database at <workspace>/.parallx/extensions/budget/data.db (the folder seen at 47a5c3b6);
// the manifest id's folder gets a copy too, in case the host ever names it by id.
const EXT_DIRS = ['budget', 'parallx.budget'].map((n) => path.join(ws, '.parallx', 'extensions', n));
for (const d of [path.join(appRoot, 'data'), ...EXT_DIRS]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
for (const d of EXT_DIRS) await fs.copyFile(ledgerFile, path.join(d, 'data.db'));
try { await fs.symlink(path.join(BUILD, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
const TOOL = 'parallx.budget';

let app; let page; const errors = [];
const wait = (ms) => page.waitForTimeout(ms);
const runCmd = (id, args = [], cap = 8_000) => page.evaluate(async ({ id, args, cap }) => {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' });
  try { return await Promise.race([svc.executeCommand(id, ...args), new Promise((r) => setTimeout(() => r('(still running)'), cap))]); } catch (e) { return `failed: ${String(e?.message || e).slice(0, 160)}`; }
}, { id, args, cap });
const centre = (sel) => page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
async function clickAt(p, ms = 600) { if (!p) return false; await page.mouse.click(p.x, p.y); await wait(ms); return true; }
async function pickOption(buttonPoint, optionLabel) {
  if (!(await clickAt(buttonPoint, 500))) return false;
  const p = await page.evaluate((optionLabel) => {
    const o = [...document.querySelectorAll('.ui-dropdown__list [role="option"]')].find((x) => x.getClientRects().length && (x.querySelector('.ui-dropdown__item-label')?.textContent ?? x.textContent ?? '').trim() === optionLabel);
    if (!o) return null; o.scrollIntoView({ block: 'nearest' }); const r = o.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, optionLabel);
  if (!p) { await page.keyboard.press('Escape'); await wait(300); return false; }
  return clickAt(p, 700);
}
/** Opens Reconcile, picks the account by the mouse, returns the section's text and every short block naming a date with an amount. */
async function reconcileFor(name, shot) {
  await runCmd('budget.openReconcile'); await wait(2_200);
  const picked = await pickOption(await centre('.editor-pane-container .budget-dd-slot .ui-dropdown__button'), name); await wait(1_500);
  const read = await page.evaluate(() => {
    const panes = [...document.querySelectorAll('.editor-pane-container')].filter((x) => x.getClientRects().length);
    const text = panes.map((p) => p.innerText).join('\n');
    const blocks = panes.flatMap((p) => [...p.querySelectorAll('*')]).filter((el) => el.getClientRects().length).map((el) => (el.innerText ?? '').replace(/\s+/g, ' ').trim()).filter((t) => t.length > 0 && t.length < 200);
    return { text, blocks };
  });
  await screenshot(app, page, path.join(shots, shot));
  return { picked, ...read };
}

let partFour = true;
try {
  app = await electron.launch({ args: ['.', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'], cwd: BUILD, env: launchEnv(appRoot) });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED|Cannot connect to Ollama at http:\/\/localhost:11434/.test(m.text())) errors.push(`console: ${m.text().slice(0, 300)}`); }); // Ollama is refused on purpose
  await page.setViewportSize({ width: 1400, height: 900 }).catch(() => {});
  await page.waitForSelector('[data-part-id="workbench.parts.titlebar"]', { state: 'attached', timeout: 90_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await wait(2_500);
  const t0 = (await toolList(page)).find((x) => x.id === TOOL);
  if (t0 && !t0.enabled) { await setToolEnabled(page, TOOL, true); await wait(4_000); }

  const chk = await reconcileFor('Probe Checking', 'reconcile-checking.png');
  console.log(`[part4] checking picked ${chk.picked}; text: ${JSON.stringify(chk.text.slice(0, 600))}`);
  check('C0 Reconcile opens on the ledger the sync wrote and Probe Checking is picked by the mouse', chk.picked === true && /Derived balance/.test(chk.text), { picked: chk.picked, text: chk.text.slice(0, 200) }, { guard: true });
  check('C1 Reconcile for Probe Checking says on how many days the ledger matches the bank: "4 of 5"', /\b4 of 5\b/.test(chk.text), chk.text.slice(0, 600));
  const named = chk.blocks.filter((t) => /Sep 17/.test(t) && /\$75\.00/.test(t));
  check('C2 it names the day that does not match, Sep 17, with the amount off, $75.00 (one block carries both)', named.length > 0, chk.blocks.filter((t) => /Sep 17|\$75\.00/.test(t)).slice(0, 6));
  const otherDays = chk.blocks.filter((t) => /\$75\.00/.test(t) && /Sep (10|12|15|16)\b/.test(t) && !/Sep 17/.test(t));
  check('C3 no day that matches is named as off', named.length > 0 && otherDays.length === 0, otherDays.slice(0, 4));
  const sav = await reconcileFor('Probe Savings', 'reconcile-savings.png');
  console.log(`[part4] savings picked ${sav.picked}; text: ${JSON.stringify(sav.text.slice(0, 400))}`);
  check('C4 Reconcile for Probe Savings says every day matches the bank ("3 of 3", or "2 of 2" if the empty day is not counted)', /\b(3 of 3|2 of 2)\b/.test(sav.text), sav.text.slice(0, 400));
  check('C5 no page errors in the app run', errors.length === 0, errors.slice(0, 5), { guard: true });
} catch (e) {
  partFour = false;
  console.log(`[part4] could not run: ${e?.stack ?? e}`);
  check('C the real-app part ran', false, String(e?.message ?? e));
} finally {
  if (app) await app.close().catch(() => {});
}

console.log(`\n${passed} passed, ${failed.length} failed${partFour ? '' : ' (part 4 did not finish)'}`);
process.exit(failed.length ? 1 : 0);
