// Budget: bank emails read by fixed rules, and the ledger built from them.
// Fixtures are made up; their layout is the bank's real one.
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { readBankEmail, flattenEmailText } from '../../ext/budget/bank-rules.js';
// @ts-expect-error plain JS module
import { planBankLedger, bankDayCheck, TAG_UNNAMED_LINE } from '../../ext/budget/bank-ledger.js';

const FOOT = ' You are receiving this alert because this transaction is more than the amount you chose. Securely access your accounts with the Chase Mobile &reg; app.';
const PAD = ' &zwnj;'.repeat(40);

function summary(acct: string, day: string, eod: string, outs: [string, string][], ins: [string, string][]) {
  const total = (xs: [string, string][]) => xs.reduce((s, [, v]) => s + Number(v.replace(/,/g, '')), 0).toLocaleString('en-US', { minimumFractionDigits: 2 });
  const list = (xs: [string, string][]) => xs.map(([l, v]) => ` &bull; ${l} $${v}`).join('');
  return {
    subject: `Your daily summary for account ending in (...${acct})`,
    body: `Daily summary\nAccount summary for Thursday, ${day}\nAccount ending in (...${acct})\nEnd of Day Balance $${eod}\nTotal Withdrawals $${outs.length ? total(outs) : '0.00'}${list(outs)}\nTotal Deposits $${ins.length ? total(ins) : '0.00'}${list(ins)}\nThis may not be a complete list of your transactions.`,
  };
}

const EMAILS: Record<string, { subject: string; body: string }> = {
  cardPurchase: { subject: 'You made a $45.10 transaction with CORNER BAKERY', body: `This transaction is above the level you set, see more here.${PAD} Transaction alert You made a $45.10 transaction Account Chase Freedom Flex Mastercard (...1111) Date Oct 2, 2026 at 9:22 AM ET Merchant CORNER BAKERY Amount $45.10${FOOT}` },
  debit: { subject: 'Your debit card transaction of $12.34 from account ending in (…2222)', body: `Transaction alert You made a debit card transaction of $12.34 with TACO PLACE Account ending in (...2222) Made on Oct 3, 2026 at 1:39 PM ET Description TACO PLACE Amount $12.34${FOOT}` },
  deposit: { subject: 'Your $1,500.00 direct deposit posted to account ending in (...2222)', body: `Deposit posted You have a direct deposit of $1,500.00 Account ending in (...2222) Posted Oct 2, 2026 at 4:02 AM ET Amount $1,500.00${FOOT}` },
  scheduled: { subject: 'Your credit card payment is scheduled', body: `Payment scheduled Payment scheduled Thank you for scheduling your credit card payment Here are the details of your payment: Account Prime Visa(...3333) Amount $210.00 Payment authorized on Oct 2, 2026 Effective date Oct 2, 2026 If you made your payment between 8 PM and 11:59 PM ET` },
  received: { subject: "We've received your Chase Freedom Unlimited Visa payment", body: `This payment has been applied to your account.${PAD} Payment received We've received your credit card payment This payment has been applied to your account. Account Chase Freedom Unlimited Visa (...4444) Posted date Oct 5, 2026 Payment amount $80.00 Find more information` },
  scheduled4444: { subject: 'Your credit card payment is scheduled', body: `Payment scheduled Thank you for scheduling your credit card payment Here are the details of your payment: Account Chase Freedom Unlimited Visa(...4444) Amount $80.00 Payment authorized on Oct 4, 2026 Effective date Oct 4, 2026 If you` },
  mortgage: { subject: 'We received your mortgage payment', body: `Manage your account on Chase Mobile&reg; app. Payment received Thank you for your mortgage payment This payment has been applied to your account. Account (…5555) Payment amount $700.00 Review account` },
  sentLender: { subject: 'You sent $700.00 from account ending in (...2222)', body: `Transfer alert You sent $700.00 to JPMORGAN CHASE Account ending in (...2222) Sent on Oct 5, 2026 at 4:36 AM ET Recipient JPMORGAN CHASE Amount $700.00${FOOT}` },
  zelle: { subject: 'You received money with Zelle®', body: `Zelle® payment PAT EXAMPLE sent you money Here are the details: Amount $25.00 Sent on Oct 06, 2026 Transaction number 123 Memo lunch PAT EXAMPLE is registered` },
  autopay: { subject: 'Your automatic mortgage payment is scheduled', body: `Auto-pay enabled Your scheduled mortgage payment will be withdrawn soon. Account (…5555) Payment date 10/05/2026 Amount $700.00 Review account` },
};

const read = (e: { subject: string; body: string }, day = '2026-10-06') => readBankEmail(e, day);

describe('bank rules read each Chase template without the model', () => {
  it('decodes the padding and entities the emails carry', () => {
    expect(flattenEmailText('a &bull; b&zwnj;&zwnj; c &reg;\n d')).toBe('a • b c ® d');
  });

  it('reads every money family', () => {
    expect(read(EMAILS.cardPurchase)).toMatchObject({ rule: 'card_purchase', event: 'purchase', account: '1111', cents: 4510, date: '2026-10-02', merchant: 'CORNER BAKERY' });
    expect(read(EMAILS.debit)).toMatchObject({ rule: 'debit_card', account: '2222', cents: 1234, date: '2026-10-03', merchant: 'TACO PLACE' });
    expect(read(EMAILS.deposit)).toMatchObject({ rule: 'direct_deposit', event: 'deposit', account: '2222', cents: 150000 });
    expect(read(EMAILS.scheduled)).toMatchObject({ rule: 'card_payment_scheduled', counter: '3333', cents: 21000, date: '2026-10-02' });
    expect(read(EMAILS.received)).toMatchObject({ rule: 'card_payment_received', counter: '4444', cents: 8000, confirms: true });
    expect(read(EMAILS.mortgage, '2026-10-05')).toMatchObject({ rule: 'mortgage_received', counter: '5555', cents: 70000, date: '2026-10-05' });
    expect(read(EMAILS.sentLender)).toMatchObject({ rule: 'sent', account: '2222', merchant: 'JPMORGAN CHASE', cents: 70000 });
    expect(read(EMAILS.zelle)).toMatchObject({ rule: 'zelle_received', event: 'deposit', merchant: 'PAT EXAMPLE', cents: 2500, date: '2026-10-06' });
    expect(read(EMAILS.autopay)).toMatchObject({ rule: 'mortgage_scheduled', kind: 'notice' });
  });

  it('reads a daily summary line by line', () => {
    const s = read(summary('2222', 'Oct 2, 2026', '3,100.00', [['Withdrawal', '210.00'], ['Chase QuickPay Debit', '75.00']], [['Direct Deposit', '1,500.00']]));
    expect(s).toMatchObject({ rule: 'daily_summary', account: '2222', date: '2026-10-02', eodCents: 310000, outCents: 28500, inCents: 150000 });
    expect(s.lines).toEqual([
      { dir: 'out', label: 'Withdrawal', cents: 21000 },
      { dir: 'out', label: 'Chase QuickPay Debit', cents: 7500 },
      { dir: 'in', label: 'Direct Deposit', cents: 150000 },
    ]);
  });

  it('reads online orders, gas stations, cash back and check deposits', () => {
    expect(read({ subject: 'You made an online, phone, or mail transaction with SHOP', body: 'Transaction alert You made an online, phone, or mail transaction Account Chase Freedom Unlimited Visa (...4444) Date Feb 4, 2026 at 10:58 AM ET Merchant SHOP Amount $2.15 Let us monitor' }))
      .toMatchObject({ rule: 'card_purchase', account: '4444', cents: 215, merchant: 'SHOP' });
    expect(read({ subject: 'You used your card at a gas station', body: 'Transaction made Your gas station transaction Here are the details: Account Chase Freedom Unlimited Visa (...4444) Posted on Nov 26, 2026 at 7:02 PM ET Merchant FUEL STOP 12 You enrolled to receive this alert' }))
      .toMatchObject({ rule: 'gas_station', account: '4444', amountUnknown: true, merchant: 'FUEL STOP 12' });
    expect(read({ subject: 'Your cash back is on the way!', body: 'Ultimate Rewards order summary Account ...1111 Order date 02/25/2026 Statement credit $127.59 Points redeemed 12,759' }, '2026-02-25'))
      .toMatchObject({ rule: 'cash_back', event: 'card_credit', account: '1111', cents: 12759 });
    expect(read({ subject: 'We received your check deposit', body: 'We received your check deposit Account (...2222) Received February 28, 2026 10:10 AM ET Amount $2,049.71 Review account' }))
      .toMatchObject({ rule: 'check_deposit', account: '2222', cents: 204971, date: '2026-02-28', confirms: false });
  });

  it('knows the bank emails that cannot move money, without the model', () => {
    expect(readBankEmail({ from: 'Chase <offers@mcmap.chase.com>', subject: 'A new card for you', body: 'Card ending in 1111' }, '2026-10-01')).toMatchObject({ rule: 'offer', kind: 'notice' });
    expect(readBankEmail({ from: 'Chase <no.reply.alerts@chase.com>', subject: 'Earn more', body: 'Get a $200 bonus.' }, '2026-10-01')).toMatchObject({ rule: 'names_no_account', kind: 'notice' });
    // One that names the card without the "in" can move money: it is the model's to read, never dropped.
    expect(readBankEmail({ from: 'Chase <alerts@chase.com>', subject: 'Your charge', body: 'Your Visa card ending 4242 was charged $15.99 at Probeflix.' }, '2026-10-01')).toBeNull();
    expect(readBankEmail({ from: 'Chase <no.reply.alerts@chase.com>', subject: 'Your card had a charge', body: 'A charge of $19.99 on your card ending in 4945.' }, '2026-10-01')).toBeNull();
    expect(readBankEmail({ from: 'Other Bank <alerts@otherbank.com>', subject: 'Earn more', body: 'Get a bonus.' }, '2026-10-01')).toBeNull();
  });

  it('leaves an email no rule knows, or a template that changed, for the model', () => {
    expect(read({ subject: 'Your offers are expiring', body: 'Earn more points' })).toBeNull();
    expect(read({ subject: 'You made a $5.00 transaction with X', body: 'A new layout with no labels' })).toBeNull();
  });
});

describe('what the user decided stays decided', () => {
  // A real SQLite with every Budget migration, as the app runs them.
  async function ledgerDb() {
    const { createRequire } = await import('node:module');
    const { readFileSync, readdirSync } = await import('node:fs');
    const path = await import('node:path');
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const sdb = new DatabaseSync(':memory:');
    const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
    for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
    const db = { get: async (q: string, p: any[] = []) => sdb.prepare(q).get(...p), all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p), run: async (q: string, p: any[] = []) => sdb.prepare(q).run(...p) };
    const upsertAccount = async (l4: string, kind: string) => {
      const had = sdb.prepare('SELECT id FROM accounts WHERE last_four=?').get(l4); if (had) return had;
      sdb.prepare('INSERT INTO accounts (id,last_four,kind,display_name) VALUES (?,?,?,?)').run('a' + l4, l4, ['checking', 'savings', 'credit_card'].includes(kind) ? kind : 'other', 'Account ' + l4);
      return { id: 'a' + l4 };
    };
    return { sdb, db, upsertAccount };
  }
  const debit = { id: 'g1', receivedAt: '2026-10-03T12:00:00Z', subject: 'Your debit card transaction of $12.34 from account ending in (…2222)', body: EMAILS.debit.body };
  const ids = (sdb: any) => sdb.prepare(`SELECT id FROM transactions WHERE status <> 'deleted' ORDER BY id`).all().map((r: any) => r.id);

  it('a rule-made row the user deletes is not brought back by the next build', async () => {
    // @ts-expect-error plain JS module
    const { rebuildBankLedger } = await import('../../ext/budget/bank-ledger.js');
    // @ts-expect-error plain JS module
    const { recordRuleReading } = await import('../../ext/budget/bank-reread.js');
    const { sdb, db, upsertAccount } = await ledgerDb();
    await recordRuleReading(db, debit, readBankEmail(debit, '2026-10-03'), debit.body);
    await rebuildBankLedger(db, { upsertAccount });
    expect(ids(sdb)).toEqual(['rule:g1']);
    sdb.prepare(`INSERT INTO transactions_trash (id, row_json, deleted_at) SELECT id, '{}', 'now' FROM transactions WHERE id='rule:g1'`).run();
    sdb.prepare(`DELETE FROM transactions WHERE id='rule:g1'`).run();
    await rebuildBankLedger(db, { upsertAccount });
    expect(ids(sdb)).toEqual([]);
  });

  it('the trash purge keeps a deleted rule-made row deleted after 30 days', async () => {
    // @ts-expect-error plain JS module
    const { rebuildBankLedger, purgeOldTrash } = await import('../../ext/budget/bank-ledger.js');
    // @ts-expect-error plain JS module
    const { recordRuleReading } = await import('../../ext/budget/bank-reread.js');
    const { sdb, db, upsertAccount } = await ledgerDb();
    await recordRuleReading(db, debit, readBankEmail(debit, '2026-10-03'), debit.body);
    await rebuildBankLedger(db, { upsertAccount });
    sdb.prepare(`INSERT INTO transactions_trash (id, row_json, deleted_at) SELECT id, '{}', '2020-01-01 00:00:00' FROM transactions WHERE id='rule:g1'`).run();
    sdb.prepare(`INSERT INTO transactions_trash (id, row_json, deleted_at) VALUES ('hand-made', '{}', '2020-01-01 00:00:00')`).run();
    sdb.prepare(`DELETE FROM transactions WHERE id='rule:g1'`).run();
    await purgeOldTrash(db);
    expect(sdb.prepare('SELECT id FROM transactions_trash ORDER BY id').all().map((r: any) => r.id)).toEqual(['rule:g1']);
    await rebuildBankLedger(db, { upsertAccount });
    expect(ids(sdb)).toEqual([]);
  });

  it('the bank line label ("Zelle Debit") is not a payee, so no rule is learned from it', async () => {
    // @ts-expect-error plain JS module
    const { isBankLineLabel } = await import('../../ext/budget/bank-ledger.js');
    const { sdb, db } = await ledgerDb();
    sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status) VALUES ('line:s1#0', 'Zelle Debit', 3600, '2026-11-12', 'review')`).run();
    sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status) VALUES ('rule:g1', 'HEB', 1234, '2026-11-12', 'confirmed')`).run();
    expect(await isBankLineLabel(db, 'Zelle Debit')).toBe(true);
    expect(await isBankLineLabel(db, 'zelle debit')).toBe(true);
    expect(await isBankLineLabel(db, 'HEB')).toBe(false);
  });

  it('a reread that is only compared (Cancel) leaves the ledger as it was, also at the next build', async () => {
    // @ts-expect-error plain JS module
    const { rebuildBankLedger } = await import('../../ext/budget/bank-ledger.js');
    // @ts-expect-error plain JS module
    const { rereadBankEmails } = await import('../../ext/budget/bank-reread.js');
    const { sdb, db, upsertAccount } = await ledgerDb();
    sdb.prepare(`INSERT INTO email_imports (gmail_message_id, received_at, processed_at, classifier_model) VALUES ('first', '2026-10-01T00:00:00Z', 'now', 'm')`).run();
    const cmp = await rereadBankEmails(db, { fetchAll: async () => [debit], localDay: (iso: string) => iso.slice(0, 10), upsertAccount, apply: false });
    expect(cmp.rowsAfter).toBe(1);
    expect(sdb.prepare('SELECT COUNT(*) AS n FROM accounts').get().n).toBe(0);
    await rebuildBankLedger(db, { upsertAccount });
    expect(ids(sdb)).toEqual([]);
    await rereadBankEmails(db, { fetchAll: null, localDay: (iso: string) => iso.slice(0, 10), upsertAccount, apply: true });
    expect(ids(sdb)).toEqual(['rule:g1']);
  });
});

describe('the ledger built from the readings', () => {
  const ids = new Map([['1111', 'card1'], ['2222', 'chk'], ['3333', 'card3'], ['4444', 'card4'], ['5555', 'mort'], ['6666', 'sav']]);
  const R = (id: string, e: { subject: string; body: string }, day?: string) => ({ gmailId: id, reading: read(e, day) });

  function oneMonth() {
    return [
      R('a1', EMAILS.cardPurchase), R('a2', EMAILS.debit), R('a3', EMAILS.deposit), R('a4', EMAILS.scheduled),
      R('a5', EMAILS.scheduled4444), R('a6', EMAILS.received), R('a7', EMAILS.sentLender), R('a8', EMAILS.mortgage, '2026-10-06'),
      R('s1', summary('2222', 'Oct 2, 2026', '3,000.00', [['Withdrawal', '210.00']], [['Direct Deposit', '1,500.00']])),
      R('s2', summary('2222', 'Oct 3, 2026', '2,987.66', [['Debit Card', '12.34']], [])),
      R('s3', summary('2222', 'Oct 4, 2026', '2,907.66', [['Withdrawal', '80.00']], [])),
      R('s4', summary('2222', 'Oct 5, 2026', '1,207.66', [['Withdrawal', '700.00'], ['Withdrawal', '1,000.00']], [])),
      R('s5', summary('6666', 'Oct 5, 2026', '9,000.00', [], [['Deposit', '1,000.00']])),
      R('s6', summary('2222', 'Oct 6, 2026', '1,132.66', [['Chase QuickPay Debit', '75.00']], [])),
    ];
  }

  it('makes one row per movement of money, and every day matches the bank', () => {
    const plan = planBankLedger(oneMonth(), [], ids);
    const rows = plan.rows.map((r: any) => [r.transaction_date, r.tx_type, r.account_id, r.counter_account_id, r.amount_cents, r.status]);
    expect(rows).toEqual(expect.arrayContaining([
      ['2026-10-02', 'purchase', 'card1', null, 4510, 'confirmed'],
      ['2026-10-02', 'transfer', 'chk', 'card3', 21000, 'confirmed'],
      ['2026-10-02', 'deposit', 'chk', null, -150000, 'confirmed'],
      ['2026-10-03', 'purchase', 'chk', null, 1234, 'confirmed'],
      ['2026-10-04', 'transfer', 'chk', 'card4', 8000, 'confirmed'],
      ['2026-10-05', 'purchase', 'chk', null, 70000, 'confirmed'],
      ['2026-10-05', 'transfer', 'chk', 'sav', 100000, 'confirmed'],
      ['2026-10-06', 'purchase', 'chk', null, 7500, 'review'],
    ]));
    expect(plan.rows).toHaveLength(8);
    expect(plan.rows.find((r: any) => r.amount_cents === 7500).notes).toBe(TAG_UNNAMED_LINE);
    const days = bankDayCheck(plan.summaries, plan.rows, ids);
    expect(days.filter((d: any) => !d.matches)).toEqual([]);
  });

  it('gives the same rows whatever order the emails come in', () => {
    const key = (p: any) => p.rows.map((r: any) => `${r.id}|${r.transaction_date}|${r.account_id}|${r.counter_account_id}|${r.amount_cents}|${r.status}`).sort();
    expect(key(planBankLedger(oneMonth().reverse(), [], ids))).toEqual(key(planBankLedger(oneMonth(), [], ids)));
  });

  it('a row kept by hand takes its line, so the line is not recorded twice', () => {
    const hand = { id: 'h1', gmail_message_id: null, account_id: 'chk', counter_account_id: null, amount_cents: 7500, transaction_date: '2026-10-06', status: 'confirmed', user_overridden: 1 };
    const plan = planBankLedger(oneMonth(), [hand], ids);
    expect(plan.rows.some((r: any) => r.amount_cents === 7500)).toBe(false);
    expect(bankDayCheck(plan.summaries, [...plan.rows, hand], ids).every((d: any) => d.matches)).toBe(true);
  });

  it('an email a kept row came from still claims its bank line: no second row for it', () => {
    const edited = { id: 'old', gmail_message_id: 'a4', account_id: 'card3', counter_account_id: null, amount_cents: 21000, transaction_date: '2026-10-02', status: 'confirmed', user_overridden: 1 };
    const plan = planBankLedger(oneMonth(), [edited], ids);
    expect(plan.rows.some((r: any) => r.amount_cents === 21000)).toBe(false);
    const oct2 = bankDayCheck(plan.summaries, [...plan.rows, edited], ids).find((d: any) => d.date === '2026-10-02' && d.last4 === '2222');
    expect(oct2.matches).toBe(false); // his row is on the card, so Reconcile shows the day his edit and the bank disagree
  });

  it('an edited alert row and its alert take one line between them, so a second equal charge still waits in Review', () => {
    const two = summary('2222', 'Oct 3, 2026', '1.00', [['Debit Card', '12.34'], ['Debit Card', '12.34']], []);
    const edited = { id: 'k1', gmail_message_id: 'a2', account_id: 'chk', counter_account_id: null, amount_cents: 1234, transaction_date: '2026-10-03', status: 'confirmed', user_overridden: 1, notes: null };
    const plan = planBankLedger([R('a2', EMAILS.debit), R('s2', two)], [edited], ids);
    expect(plan.rows.map((r: any) => [r.amount_cents, r.status, r.notes])).toEqual([[1234, 'review', TAG_UNNAMED_LINE]]);
  });

  it('a checking withdrawal no alert names, equal to one card\'s recent charge, is a payment to that card', () => {
    const paid = summary('2222', 'Oct 19, 2026', '1.00', [['Withdrawal', '45.10']], []);
    const plan = planBankLedger([R('a1', EMAILS.cardPurchase), R('s9', paid)], [], ids);
    const rows = plan.rows.map((r: any) => [r.transaction_date, r.tx_type, r.account_id, r.counter_account_id, r.amount_cents, r.status]);
    expect(rows).toEqual(expect.arrayContaining([
      ['2026-10-02', 'purchase', 'card1', null, 4510, 'confirmed'],
      ['2026-10-19', 'transfer', 'chk', 'card1', 4510, 'confirmed'],
    ]));
    expect(plan.rows).toHaveLength(2);
    // Two cards with that charge: which one was paid is not known, so it waits.
    const other = { subject: 'You made a $45.10 transaction with CORNER BAKERY', body: EMAILS.cardPurchase.body.replace('(...1111)', '(...3333)') };
    const two = planBankLedger([R('a1', EMAILS.cardPurchase), R('a9', other), R('s9', paid)], [], ids);
    expect(two.rows.find((r: any) => r.transaction_date === '2026-10-19').status).toBe('review');
    // A charge more than 35 days before is not what was paid.
    const late = summary('2222', 'Nov 20, 2026', '1.00', [['Withdrawal', '45.10']], []);
    expect(planBankLedger([R('a1', EMAILS.cardPurchase), R('s9', late)], [], ids).rows.find((r: any) => r.transaction_date === '2026-11-20').status).toBe('review');
  });

  it('a small deposit on savings that no alert names is interest, confirmed; on checking it still waits', () => {
    const sav = summary('6666', 'Oct 23, 2026', '9,000.52', [], [['Deposit', '0.52']]);
    const chk = summary('2222', 'Oct 23, 2026', '1.40', [], [['Deposit', '0.40']]);
    const big = summary('6666', 'Oct 24, 2026', '9,500.52', [], [['Deposit', '500.00']]);
    const plan = planBankLedger([R('s1', sav), R('s2', chk), R('s3', big)], [], ids, { savings: new Set(['sav']) });
    const rows = plan.rows.map((r: any) => [r.account_id, r.amount_cents, r.tx_type, r.merchant, r.status]);
    expect(rows).toEqual(expect.arrayContaining([
      ['sav', -52, 'deposit', 'Interest', 'confirmed'],
      ['chk', -40, 'deposit', 'Deposit', 'review'],
      ['sav', -50000, 'deposit', 'Deposit', 'review'],
    ]));
    expect(plan.rows.find((r: any) => r.merchant === 'Interest').notes ?? null).toBe(null);
  });

  it('a kept row that carries no money ($0, or hidden as a duplicate) does not stand in for its email', () => {
    const zero = { id: 'z', gmail_message_id: 'a4', account_id: 'chk', counter_account_id: null, amount_cents: 0, transaction_date: '2026-10-02', status: 'hidden', user_overridden: 1, notes: null };
    const dup = { id: 'd', gmail_message_id: 'a5', account_id: 'chk', counter_account_id: 'card4', amount_cents: 8000, transaction_date: '2026-10-04', status: 'hidden', user_overridden: 1, notes: '[hidden: duplicate]' };
    const plan = planBankLedger(oneMonth(), [zero, dup], ids);
    expect(plan.rows.some((r: any) => r.amount_cents === 21000 && r.status === 'confirmed')).toBe(true);
    expect(plan.rows.some((r: any) => r.amount_cents === 8000 && r.status === 'confirmed')).toBe(true);
    expect(bankDayCheck(plan.summaries, plan.rows, ids).every((d: any) => d.matches)).toBe(true);
  });

  it('a card charge that posts for another sum (a tip) is one row at the bank\'s sum', () => {
    const debit = { subject: 'Your debit card transaction of $40.00 from account ending in (…2222)', body: 'Transaction alert You made a debit card transaction of $40.00 with RIDE CO Account ending in (...2222) Made on Oct 6, 2026 at 1:39 PM ET Description RIDE CO Amount $40.00' };
    const plan = planBankLedger([R('d1', debit), R('s1', summary('2222', 'Oct 7, 2026', '1.00', [['Debit Card', '46.00']], []))], [], ids);
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0]).toMatchObject({ account_id: 'chk', amount_cents: 4600, transaction_date: '2026-10-07', merchant: 'RIDE CO', status: 'confirmed' });
    expect(plan.rows[0].notes).toBe('[alert said 40.00; the bank posted 46.00]');
  });

  it('a card payment no summary covers comes from the account every other one came from', () => {
    const early = { subject: 'Your credit card payment is scheduled', body: 'Payment scheduled Here are the details of your payment: Account Prime Visa(...3333) Amount $50.00 Payment authorized on Sep 1, 2026 Effective date Sep 1, 2026 If you' };
    const plan = planBankLedger([...oneMonth(), R('e1', early)], [], ids);
    expect(plan.rows.find((r: any) => r.id === 'rule:e1')).toMatchObject({ tx_type: 'transfer', account_id: 'chk', counter_account_id: 'card3', amount_cents: 5000, status: 'confirmed' });
  });

  it('a day the ledger does not explain is named with what is off', () => {
    const plan = planBankLedger(oneMonth(), [], ids);
    const without = plan.rows.filter((r: any) => r.amount_cents !== 1234);
    const off = bankDayCheck(plan.summaries, without, ids).filter((d: any) => !d.matches);
    expect(off).toEqual([expect.objectContaining({ date: '2026-10-03', bankCents: -1234, ledgerCents: 0 })]);
  });
});
