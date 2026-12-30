// budget-overview-redesign-acceptance.mjs — @acceptance for "Budget Overview
// redesign" (docs/MASTER_LIST.md, picked 2026-12-08: 1A 2A 3A). The owner:
// "It's not about tracking spending. First it is knowing the balances of my
// Checking and Savings. Then it is tracking spending, overall, and by category
// plan. ... Subscriptions could be its own tab." And: "Currently there are
// things being pulled as subscriptions that are not, how do I fix these?"
//
// Written from the request before the build, by a verifier who is not the
// builder. The builder does not edit this file. Every line not marked [guard]
// failed on the app as it was when it was written (dev at aa92ebee); the lines
// marked [guard] passed then and must keep passing.
//
// What a person sees, as the spec:
//   1A. The Overview opens with one card per checking and savings account
//       (never a credit card): its name with last four, the latest balance
//       snapshot, "as of <date>" (the snapshot's date), the change since the
//       last balance of the previous month ("+$4,271.52 since Nov 30", or
//       "No change since Nov 30"), and a small three-month line (a graphic
//       with a name a screen reader reads). Under the cards, one line from the
//       bank day check for THIS month: "Every day this month matches the bank",
//       or naming the day(s) off. A day of last month that is off is not named.
//   2A. Below the balances, "Spending this month": "$X left of $Y planned",
//       "$Z spent", a line comparing with today's share of the month (it names
//       today and either today's share as a percent or the plan's even-pace
//       amount for today), then the categories that have spending, ordered by
//       share of their plan used, each "$spent of $planned"; then "N more
//       categories with nothing spent yet". A category with no limit gets a
//       plan seeded from the average of the last three FULL months of
//       CONFIRMED purchases in it, rounded to $10, and the page says the plan
//       came from the last three months. "Edit Plan" opens Plan.
//   3A. A "Subscriptions" section in the Budget column: the monthly and yearly
//       totals, tabs "Active N", "Less often N", "Stopped N", rows with payee,
//       monthly price, cadence, next charge date; flags for a price rise
//       ("Up from $8.64 in <month>"), a varying price ("Varies $9.73 to
//       $33.94"), and two spellings of one payee joined into one row. A
//       grocery store with wildly varying amounts every week is not a
//       subscription; a payee filed under Utilities is not a subscription.
//       Each row has "Not a Subscription"; once used, the payee is gone from
//       every tab (it is not "Stopped") and stays gone after the app is
//       closed and opened and detection runs again.
//
// The builder's calls, tested as the spec:
//   - "Varies": a steady monthly gap (same day each month) with prices within
//     a band (here the largest is 3.5x the smallest) is a subscription whose
//     price varies. The grocery store's amounts span 38x ($3.98 to $153.00),
//     weekly: not a subscription.
//   - "Less often" includes a quarterly charge seen four times within a year.
//   - "Stopped": a monthly charge seen three times whose last charge is more
//     than two months back.
//   - The monthly total is the active and less-often ones as a monthly amount
//     (any reasonable reading of the varying one's price); never the stopped
//     one or the bill. The yearly total is twelve times it (within $1).
//
// Data: every number is seeded, relative to today's date in this computer's
// zone (the app reads the date; its zone is this computer's in a fresh profile),
// so the figures do not depend on the day the probe runs. Every purchase is on
// the credit card, so the checking day check is only the seeded summaries.
//
// How it is driven: the seeded database is put where the app keeps Budget's
// database, the app is launched hidden (Ollama refused, --mute-audio), and the
// Budget column's rows, the Overview's links, the Subscriptions tabs and the
// row action are pressed with the mouse. Text is read off the page. Launch 2
// (after a row is added by hand so every day this month matches, and the app
// is closed and opened) reads the day line again and checks "Not a
// Subscription" held, after pressing any "Detect" control the app offers.
//
// Run (Windows; on Linux prefix xvfb-run -a):
//   npm run build && node tests/probes/budget-overview-redesign-acceptance.mjs [outDir]
//   PARALLX_PROBE_BUILD=/path/to/built/tree node tests/probes/budget-overview-redesign-acceptance.mjs [outDir]
// Screenshots (shots/*.png) are for a person to look at, not judged here.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { PROJECT_ROOT, launchEnv, screenshot, toolList, setToolEnabled } from './scene.mjs';

const BUILD = process.env.PARALLX_PROBE_BUILD ? path.resolve(process.env.PARALLX_PROBE_BUILD) : PROJECT_ROOT;
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'budget-overview-redesign');
await fs.rm(root, { recursive: true, force: true });
const shots = path.join(root, 'shots');
await fs.mkdir(shots, { recursive: true });
console.log(`[probe] build: ${BUILD}`);

let passed = 0; const failed = [];
const check = (name, ok, got, { guard = false } = {}) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${guard ? '[guard] ' : ''}${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
  if (ok) passed += 1; else failed.push(name);
};

// ════════════════════════════════════════════════════════════════════════════
// Dates, relative to today
// ════════════════════════════════════════════════════════════════════════════
const NOW = new Date();
const TY = NOW.getFullYear(); const TM0 = NOW.getMonth(); const TD = NOW.getDate();
const dim = (y, m0) => new Date(y, m0 + 1, 0).getDate();
const DAYS = dim(TY, TM0);
/** The month `off` months from this one: { y, m0, days }. */
const mon = (off) => { const d = new Date(TY, TM0 + off, 1); return { y: d.getFullYear(), m0: d.getMonth(), days: dim(d.getFullYear(), d.getMonth()) }; };
/** YYYY-MM-DD for day `day` of the month `off` months away (clamped to the month). */
const ymd = (off, day) => { const m = mon(off); return `${m.y}-${String(m.m0 + 1).padStart(2, '0')}-${String(Math.min(day, m.days)).padStart(2, '0')}`; };
const lastOf = (off) => ymd(off, 31);
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** A date as a person reads it: "Nov 30" or "November 30". */
const dateRe = (iso) => { const m0 = Number(iso.slice(5, 7)) - 1; const d = Number(iso.slice(8, 10)); return `(?:${SHORT[m0]}|${LONG[m0]})\\.? ${d}(?!\\d)`; };
const monthNameRe = (off) => `(?:${LONG[mon(off).m0]}|${SHORT[mon(off).m0]}\\b)`;
const LATEST_DAY = Math.max(1, TD - 1); // the latest balance: yesterday, or today on the 1st
const D1 = ymd(0, 1); const DL = ymd(0, LATEST_DAY);
console.log(`[dates] today ${ymd(0, TD)} (day ${TD} of ${DAYS}); latest balance ${DL}; last month ends ${lastOf(-1)}`);

// ── Money as the app prints it ("$1,600.00"), or whole dollars when there are no cents ──
const fmt = (c) => `$${Math.floor(Math.abs(c) / 100).toLocaleString('en-US')}.${String(Math.abs(c) % 100).padStart(2, '0')}`;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const moneyRe = (c) => (c % 100 === 0 ? `(?:${esc(fmt(c))}|${esc(`$${(c / 100).toLocaleString('en-US')}`)}(?![.\\d]))` : esc(fmt(c)));
const amountsIn = (t) => [...String(t).matchAll(/\$([\d,]+(?:\.\d{2})?)/g)].map((m) => Math.round(Number(m[1].replace(/,/g, '')) * 100));

// ════════════════════════════════════════════════════════════════════════════
// The seeded ledger
// ════════════════════════════════════════════════════════════════════════════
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

const ACCTS = [['acc-chk', '9821', 'checking', 'Probe Checking'], ['acc-sav', '6307', 'savings', 'Probe Savings'], ['acc-flex', '4945', 'credit_card', 'Probe Flex']];
// [id, name, monthly limit in cents or null]
const CATS = [
  ['cat-groc', 'Probe Groceries', 60000], ['cat-fun', 'Probe Fun', 10000], ['cat-dine', 'Probe Dining', 20000],
  ['cat-subs', 'Probe Subscriptions', 10000], ['cat-util', 'Utilities', 20000], ['cat-trav', 'Probe Travel', 30000],
  ['cat-gift', 'Probe Gifts', 5000], ['cat-coffee', 'Probe Coffee', null],
];
const TX = []; // [merchant, cents, date, category, status]
const buy = (merchant, cents, date, cat, status = 'confirmed') => TX.push([merchant, cents, date, cat, status]);

// This month, all on the 1st.
buy('PROBE GROCER', 45000, D1, 'cat-groc');
buy('PROBE ARCADE', 9000, D1, 'cat-fun');
buy('PROBE BISTRO', 5000, D1, 'cat-dine');
buy('Netflix.com', 1549, D1, 'cat-subs');
buy('PROBE MUSIC', 1099, D1, 'cat-subs');
buy('PROBE CLOUD', 2110, D1, 'cat-subs');
buy('PROBE POWER CO', 12000, D1, 'cat-util');
buy('PROBE CAFE ZERO', 2000, D1, 'cat-coffee');
// Subscriptions and the bill, the four months before.
const NETFLIX = ['Netflix.com', 'NETFLIX.COM', 'Netflix.com', 'NETFLIX.COM']; // M-4..M-1
const MUSIC = [864, 864, 864, 1099]; // the price rose after M-2
const CLOUD = [3394, 973, 2745, 1830];
for (let i = 0; i < 4; i++) {
  const off = i - 4;
  buy(NETFLIX[i], 1549, ymd(off, 1), 'cat-subs');
  buy('PROBE MUSIC', MUSIC[i], ymd(off, 1), 'cat-subs');
  buy('PROBE CLOUD', CLOUD[i], ymd(off, 1), 'cat-subs');
  buy('PROBE POWER CO', 12000, ymd(off, 1), 'cat-util');
}
// Stopped: three months at the gym, the last one three months back.
for (const off of [-5, -4, -3]) buy('PROBE GYM', 4000, ymd(off, 20), 'cat-subs');
// Less often: every three months.
for (const off of [-11, -8, -5, -2]) buy('PROBE QUARTERLY', 3000, ymd(off, 5), 'cat-subs');
// The grocery store, weekly, amounts all over the place.
{
  const GROC = [398, 15300, 676, 8810, 4125, 12040, 1235];
  const start = new Date(mon(-4).y, mon(-4).m0, 2); const end = new Date(TY, TM0, 1);
  let i = 0;
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 7), i++) {
    buy('PROBE GROCER', GROC[i % GROC.length], `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, 'cat-groc');
  }
}
// Coffee, no limit: confirmed $41 / $52 / $63 in the last three full months (average $52, plan $50).
// Older and unconfirmed purchases must not count: $500 four months back, $300 in review.
buy('PROBE CAFE ONE', 2100, ymd(-1, 4), 'cat-coffee'); buy('PROBE BAKERY ONE', 2000, ymd(-1, 18), 'cat-coffee');
buy('PROBE CAFE TWO', 3000, ymd(-2, 6), 'cat-coffee'); buy('PROBE BAKERY TWO', 2200, ymd(-2, 21), 'cat-coffee');
buy('PROBE CAFE THREE', 6300, ymd(-3, 9), 'cat-coffee');
buy('PROBE CAFE FOUR', 50000, ymd(-4, 12), 'cat-coffee');
buy('PROBE CAFE REVIEW', 30000, ymd(-2, 11), 'cat-coffee', 'review');

// The expected plan.
const PLAN = { 'cat-groc': 60000, 'cat-fun': 10000, 'cat-dine': 20000, 'cat-subs': 10000, 'cat-util': 20000, 'cat-trav': 30000, 'cat-gift': 5000, 'cat-coffee': 5000 };
const SPENT = { 'cat-groc': 45000, 'cat-fun': 9000, 'cat-dine': 5000, 'cat-subs': 1549 + 1099 + 2110, 'cat-util': 12000, 'cat-coffee': 2000 };
const PLANNED = Object.values(PLAN).reduce((s, c) => s + c, 0); // 160000
const SPENT_ALL = Object.values(SPENT).reduce((s, c) => s + c, 0); // 77758
const LEFT = PLANNED - SPENT_ALL; // 82242
const NAME = Object.fromEntries(CATS.map(([id, n]) => [id, n]));
const ORDER = Object.keys(SPENT).sort((a, b) => SPENT[b] / PLAN[b] - SPENT[a] / PLAN[a]); // by share of plan used
console.log(`[plan] ${fmt(LEFT)} left of ${fmt(PLANNED)} planned, ${fmt(SPENT_ALL)} spent; order ${ORDER.map((c) => NAME[c]).join(' > ')}`);

// Balances: [account, date, cents]
const SNAPS = [
  ['acc-chk', lastOf(-3), 410000], ['acc-chk', ymd(-2, 15), 480000], ['acc-chk', lastOf(-2), 450000], ['acc-chk', ymd(-1, 15), 520000], ['acc-chk', lastOf(-1), 500000],
  ['acc-sav', lastOf(-3), 1100000], ['acc-sav', lastOf(-2), 1150000], ['acc-sav', lastOf(-1), 1200000],
  ['acc-flex', lastOf(-1), -100000], ['acc-flex', DL, -123456],
];
if (LATEST_DAY > 1) SNAPS.push(['acc-chk', D1, 700000], ['acc-sav', D1, 1200000]);
SNAPS.push(['acc-chk', DL, 927152], ['acc-sav', DL, 1200000]);

// The bank's daily summaries, as the rules store them: day 1 this month is off by $75.00 on
// checking; the last day of last month is off by $33.00 (last month: not to be named).
const SUMMARIES = [
  ['sum-chk-prev', '9821', lastOf(-1), [['out', 'Withdrawal', 3300]]],
  ['sum-chk-1', '9821', D1, [['out', 'Withdrawal', 7500]]],
  ['sum-sav-1', '6307', D1, []],
];
if (LATEST_DAY > 1) SUMMARIES.push(['sum-chk-l', '9821', DL, []], ['sum-sav-l', '6307', DL, []]);

function seed(db) {
  for (const [id, l4, kind, name] of ACCTS) db.prepare('INSERT INTO accounts (id, last_four, kind, display_name) VALUES (?,?,?,?)').run(id, l4, kind, name);
  CATS.forEach(([id, name, limit], i) => db.prepare("INSERT INTO categories (id, name, kind, monthly_limit_cents, sort_order) VALUES (?,?,'expense',?,?)").run(id, name, limit, i + 1));
  const ins = db.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, account_id, status, user_overridden, tx_type, source, category_id, categorization_source, created_at, updated_at)
                          VALUES (?,?,?,?,'acc-flex',?,0,'purchase','manual',?,'manual',?,?)`);
  TX.forEach(([m, c, d, cat, st], i) => ins.run(`seed-${i}`, m, c, d, st, cat, `${d}T15:00:00.000Z`, `${d}T15:00:00.000Z`));
  const kindOf = Object.fromEntries(ACCTS.map(([id, l4, kind]) => [id, { l4, kind }]));
  SNAPS.forEach(([acc, d, c], i) => db.prepare('INSERT INTO balance_snapshots (id, account_id, account_last_four, kind, balance_cents, snapshot_date, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(`snap-${i}`, acc, kindOf[acc].l4, kindOf[acc].kind, c, d, `${d}T13:00:00.${String(i).padStart(3, '0')}Z`));
  for (const [id, l4, d, lines] of SUMMARIES) {
    const outCents = lines.filter((l) => l[0] === 'out').reduce((s, l) => s + l[2], 0);
    const inCents = lines.filter((l) => l[0] === 'in').reduce((s, l) => s + l[2], 0);
    const received = `${d}T23:00:00.000Z`;
    db.prepare("INSERT INTO email_imports (gmail_message_id, received_at, raw_subject, is_transaction, is_balance, classifier_model) VALUES (?,?,?,0,1,'rule:daily_summary')")
      .run(id, received, `Your daily summary for account ending in (...${l4})`);
    const reading = { rule: 'daily_summary', kind: 'summary', account: l4, date: d, eodCents: 0, outCents, inCents, lines: lines.map(([dir, label, cents]) => ({ dir, label, cents })) };
    db.prepare('INSERT INTO bank_readings (gmail_message_id, rule, reading, received_at) VALUES (?,?,?,?)').run(id, 'daily_summary', JSON.stringify(reading), received);
  }
}

const ledgerFile = path.join(root, 'seed-ledger.db');
{
  const db = new DatabaseSync(ledgerFile);
  runMigrations(db); seed(db); db.close();
}

// ════════════════════════════════════════════════════════════════════════════
// The app
// ════════════════════════════════════════════════════════════════════════════
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace');
// Budget keeps its database at <workspace>/.parallx/extensions/<id>/data.db; both folder names get it.
const EXT_DIRS = ['budget', 'parallx.budget'].map((n) => path.join(ws, '.parallx', 'extensions', n));
for (const d of [path.join(appRoot, 'data'), ...EXT_DIRS]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
for (const d of EXT_DIRS) await fs.copyFile(ledgerFile, path.join(d, 'data.db'));
try { await fs.symlink(path.join(BUILD, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
const TOOL = 'parallx.budget';
const COLUMN = '.view[data-view-id="budget.nav"]';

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
  await wait(2_500);
  const t0 = (await toolList(page)).find((x) => x.id === TOOL);
  if (t0 && !t0.enabled) { await setToolEnabled(page, TOOL, true); await wait(4_000); }
}
async function close() { if (app) await app.close().catch(() => {}); app = null; }

const centre = (sel) => page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
async function showColumn() {
  const shown = await page.evaluate((C) => { const v = document.querySelector(C); return !!v && v.getClientRects().length > 0; }, COLUMN);
  if (shown) return true;
  const at = await centre('.activity-bar-item[data-icon-id="budget-container"]');
  if (at) { await page.mouse.click(at.x, at.y); await wait(1_400); }
  return page.evaluate((C) => { const v = document.querySelector(C); return !!v && v.getClientRects().length > 0; }, COLUMN);
}
/** Presses the Budget column's row named `label` with the mouse. */
async function pressSection(label, ms = 2_500) {
  await showColumn();
  const at = await page.evaluate(({ label, C }) => {
    const nameOf = (e) => ((e.querySelector('.budget-label, .px-btn__label')?.textContent) || e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').replace(/\s*\d+$/, '').trim();
    const e = [...(document.querySelector(C)?.querySelectorAll('a, button, [role="link"], [role="button"], [role="option"]') ?? [])].find((x) => x.getClientRects().length && nameOf(x) === label);
    if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + Math.min(40, r.width / 2), y: r.y + r.height / 2 };
  }, { label, C: COLUMN });
  if (!at) return false;
  await page.mouse.click(at.x, at.y); await wait(ms);
  return true;
}
/** The visible Budget page's text. */
const paneText = () => page.evaluate(() => [...document.querySelectorAll('.editor-pane-container')].filter((x) => x.getClientRects().length).map((p) => p.innerText).join('\n'));
/**
 * The smallest visible blocks of the page whose text matches every pattern
 * (none of their children does): { t, y, x, graphic, graphicName }.
 */
const blocks = (patterns, { flags = 'i' } = {}) => page.evaluate(({ patterns, flags }) => {
  const res = patterns.map((p) => new RegExp(p, flags));
  const panes = [...document.querySelectorAll('.editor-pane-container')].filter((x) => x.getClientRects().length);
  const all = panes.flatMap((p) => [p, ...p.querySelectorAll('*')]).filter((el) => el.getClientRects().length);
  const textOf = (el) => (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const hit = (el) => { const t = textOf(el); return res.every((r) => r.test(t)); };
  const hits = all.filter(hit);
  const minimal = hits.filter((el) => !hits.some((o) => o !== el && el.contains(o)));
  return minimal.map((el) => {
    const r = el.getBoundingClientRect();
    const g = el.querySelector('svg, canvas, [role="img"]');
    const named = [...el.querySelectorAll('svg, canvas, [role="img"]')].map((x) => x.getAttribute('aria-label') || x.querySelector?.('title')?.textContent || x.getAttribute('title') || '').find((n) => n.trim());
    return { t: textOf(el).slice(0, 400), y: Math.round(r.y + (el.closest('.editor-pane-container')?.scrollTop ?? 0)), x: Math.round(r.x), graphic: !!g, graphicName: named || null };
  });
}, { patterns, flags });
/** Visible page elements that carry a name or tooltip: { t: visible text, title, label }. */
const named = () => page.evaluate(() => [...document.querySelectorAll('.editor-pane-container [title], .editor-pane-container [aria-label]')]
  .filter((e) => e.getClientRects().length && e.closest('.editor-pane-container').getClientRects().length)
  .map((e) => ({ t: (e.innerText ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), title: e.getAttribute('title') || '', label: e.getAttribute('aria-label') || '' })));
/** A block widened to the smallest ancestor that also matches `also`: a card is the name plus its figures. */
const cardOf = (patterns) => blocks(patterns);
/** Presses (mouse) the visible control in the page whose name matches `re`; resolves its name or null. */
async function pressControl(re, { scope = '.editor-pane-container', within = null, button = 'left', menuOnly = false } = {}) {
  const at = await page.evaluate(({ re, scope, within, menuOnly }) => {
    const rx = new RegExp(re, 'i');
    const nameOf = (e) => (e.getAttribute('aria-label') || e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim();
    const SEL = menuOnly ? '[role="menuitem"], [role="menu"] button, [role="menu"] [role="button"]' : 'button, a, [role="button"], [role="tab"], [role="link"], [role="menuitem"]';
    let roots = [...document.querySelectorAll(scope)].filter((x) => x.getClientRects().length);
    if (within) {
      const wr = new RegExp(within, 'i');
      const all = roots.flatMap((p) => [...p.querySelectorAll('*')]).filter((el) => el.getClientRects().length && wr.test((el.innerText ?? '').replace(/\s+/g, ' ')) && /\$\d/.test(el.innerText ?? ''));
      const minimal = all.filter((el) => !all.some((o) => o !== el && el.contains(o)));
      // The payee's row: from the smallest block naming it, up to the nearest ancestor holding exactly one
      // matching control (one with more is the list, and its first control would be another row's).
      const matching = (el) => [...el.querySelectorAll(SEL)].filter((x) => x.getClientRects().length && rx.test(nameOf(x)));
      roots = minimal.map((el) => { let a = el; while (a && matching(a).length === 0) a = a.parentElement; return a && matching(a).length === 1 ? a : null; }).filter(Boolean);
    }
    const e = roots.flatMap((p) => [...p.querySelectorAll(SEL)]).find((x) => x.getClientRects().length && rx.test(nameOf(x)));
    if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, name: nameOf(e), focusable: e.tabIndex >= 0 && !e.disabled };
  }, { re, scope, within, menuOnly });
  if (!at) return null;
  await page.mouse.click(at.x, at.y, { button }); await wait(1_500);
  return at;
}
/** Takes "Not a Subscription" for the row naming `payee`: a button in the row, or its menu. Resolves how it was reached. */
async function notASubscription(payee) {
  const direct = await pressControl('^not a subscription', { within: payee });
  if (direct) { await confirmIfAsked(); return { via: 'row button', ...direct }; }
  // A menu on the row: its "more" button, or a right-click.
  const more = await pressControl('more|actions|options|⋯|…', { within: payee });
  let item = more ? await pressControl('^not a subscription', { scope: 'body', menuOnly: true }) : null;
  if (!item) {
    const row = (await blocks([esc(payee), '\\$\\d']))[0];
    if (row) {
      const at = await page.evaluate((p) => { const els = [...document.querySelectorAll('.editor-pane-container *')].filter((e) => e.getClientRects().length && (e.innerText ?? '').includes(p) && /\$\d/.test(e.innerText ?? '')); const m = els.filter((e) => !els.some((o) => o !== e && e.contains(o)))[0]; if (!m) return null; const r = m.getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 }; }, payee);
      if (at) { await page.mouse.click(at.x, at.y, { button: 'right' }); await wait(800); item = await pressControl('^not a subscription', { scope: 'body', menuOnly: true }); }
    }
  }
  if (item) { await confirmIfAsked(); return { via: more ? 'row menu' : 'right-click menu', ...item, focusable: !!(more?.focusable ?? item.focusable) }; }
  await page.keyboard.press('Escape').catch(() => {});
  return null;
}
async function confirmIfAsked() {
  const dlg = await page.evaluate(() => !![...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].find((d) => d.getClientRects().length));
  if (dlg) await pressControl('^(not a subscription|confirm|yes|ok)$', { scope: '[role="dialog"], [role="alertdialog"]' });
}
/** The tab control whose text is `label` then a count: returns the count, or null. */
const tabCount = (label) => page.evaluate((label) => {
  const rx = new RegExp(`^${label}\\W*(\\d+)\\W*$`, 'i');
  const e = [...document.querySelectorAll('.editor-pane-container button, .editor-pane-container [role="tab"], .editor-pane-container [role="button"]')]
    .find((x) => x.getClientRects().length && rx.test((x.innerText ?? x.textContent ?? '').replace(/\s+/g, ' ').trim()));
  return e ? Number((e.innerText ?? e.textContent).replace(/\s+/g, ' ').trim().match(rx)[1]) : null;
}, label);
const pressTab = (label) => pressControl(`^${label}\\W*\\d+\\W*$`);

let ranAll = true;
try {
  // ══════════════════════════════════════════════════════════════════════════
  // Launch 1 — the Overview, then Subscriptions
  // ══════════════════════════════════════════════════════════════════════════
  await launch();
  const opened = await pressSection('Overview');
  await wait(1_500);
  const ov = await paneText();
  console.log(`[overview] ${JSON.stringify(ov.slice(0, 1600))}`);
  await screenshot(app, page, path.join(shots, 'overview.png'));
  // The Overview's checks were written again 2026-12-30, when he had it redrawn: "That first row should be the
  // Checking Balance, Savings Balance and the overall progress for the month ... The charts should be able to be
  // switched ... You are mixing insights with UI". Whole dollars, nothing under a balance, one chart, his categories.
  check('G1 the Budget column\'s Overview row opens the Overview on the seeded ledger', opened && /Monthly Budget/.test(ov), { opened, text: ov.slice(0, 200) }, { guard: true });
  const usd = (c) => `$${Math.round(c / 100).toLocaleString('en-US')}`;
  const blocksOf = () => page.evaluate(() => [...document.querySelectorAll('.editor-pane-container .budget-ov-block')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return { name: e.getAttribute('aria-label'), text: e.innerText.replace(/\s+/g, ' ').trim(), x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right) }; }));
  const bl = await blocksOf(); const B = Object.fromEntries(bl.map((b) => [b.name, b]));
  check('B1 the first row is Checking, Savings and Monthly Budget, in that order, on one line', ['Checking', 'Savings', 'Monthly Budget'].every((n) => B[n]?.y === B.Checking.y) && B.Checking.x < B.Savings.x && B.Savings.x < B['Monthly Budget'].x, bl);
  check(`B2 a balance is its name and its amount in whole dollars, nothing else: ${usd(927152)} and ${usd(1200000)}; no credit card`, B.Checking?.text === `Checking ${usd(927152)}` && B.Savings?.text === `Savings ${usd(1200000)}` && !/Probe Flex|1,234/.test(ov), bl.slice(0, 3));
  check(`B3 Monthly Budget is what was spent of what is planned: ${usd(SPENT_ALL)} of ${usd(PLANNED)}`, B['Monthly Budget']?.text === `Monthly Budget ${usd(SPENT_ALL)} of ${usd(PLANNED)}`, B['Monthly Budget']);
  check('B4 no cents, no "since", "usual", "left", "today" or sync line on the page', !/\$[\d,]+\.\d\d/.test(ov) && !/since|usual|\bleft\b|today|synced|new\b/i.test(ov), ov.slice(0, 600));
  check('B5 the blocks\' edges line up: the chart under the first two, Categories under the third', B.Chart?.x === B.Checking?.x && B.Chart?.right === B.Savings?.right && B.Categories?.x === B['Monthly Budget']?.x && B.Categories?.right === B['Monthly Budget']?.right && B.Chart?.y === B.Categories?.y, bl);
  const chartNow = () => page.evaluate(() => { const e = document.querySelector('.editor-pane-container .budget-ch-plot'); return e && { name: e.getAttribute('aria-label'), says: e.getAttribute('aria-valuetext'), last: Number(e.getAttribute('aria-valuemax')), bars: e.querySelectorAll('rect').length, lines: e.querySelectorAll('polyline').length, months: [...e.querySelectorAll('.budget-ch-tick')].map((t) => t.textContent) }; });
  const chartsSeen = {};
  for (const n of ['Savings', 'Spending', 'Net Income', 'Checking']) { await pressControl(`^${n}$`); chartsSeen[n] = await chartNow(); }
  check('C1 the chart switches between Checking, Savings (lines), Spending and Net Income (a bar a month, back to the first in the ledger)',
    ['Checking', 'Savings', 'Spending', 'Net Income'].every((n) => chartsSeen[n]?.name === `${n} chart`) && chartsSeen.Checking.lines === 1 && chartsSeen.Savings.lines === 1 && chartsSeen.Spending.bars === 12 && chartsSeen['Net Income'].bars === 12, chartsSeen);
  check(`C2 each ends on the amount the page shows: Checking ${usd(927152)}, Spending ${usd(SPENT_ALL)}`, chartsSeen.Checking.says?.endsWith(usd(927152)) && chartsSeen.Spending.says?.endsWith(usd(SPENT_ALL)), chartsSeen);
  await page.focus('.editor-pane-container .budget-ch-plot'); await page.keyboard.press('Home'); await wait(200);
  const byKeys = await chartNow(); const readOut = await page.evaluate(() => document.querySelector('.editor-pane-container .budget-ch-tip:not([hidden])')?.textContent);
  check('C3 by the arrow keys it reads out another day', !!readOut && byKeys.says?.endsWith(readOut) && byKeys.says !== chartsSeen.Checking.says, { byKeys, readOut });
  // Pressing it opens what is behind it (his word, 2026-12-30: "whya r ethe rgaphs not inetractible?", then "Open its transactions").
  const barAt = (n) => page.evaluate((n) => { const b = document.querySelector('.editor-pane-container .budget-ch-plot').getBoundingClientRect(), r = document.querySelectorAll('.editor-pane-container .budget-ch-bar')[n].getBoundingClientRect(); return { x: r.x + r.width / 2, y: b.y + b.height * 0.7, top: r.y }; }, n);
  await pressControl('^Spending$'); await wait(400);
  const second = await barAt(10); await page.mouse.move(second.x - 6, second.y); await page.mouse.move(second.x, second.y); await wait(400);
  const tip = await page.evaluate(() => { const t = document.querySelector('.editor-pane-container .budget-ch-tip:not([hidden])'); if (!t) return null; const r = t.getBoundingClientRect(); return { text: t.textContent, x: r.x + r.width / 2, bottom: r.bottom, marked: [...document.querySelectorAll('[data-px-id="budget.overview.chart"] [aria-checked="true"]')].map((b) => b.textContent).join(), bright: document.querySelectorAll('.budget-ch-bar.is-now, .budget-ch-bar.is-at').length }; });
  await screenshot(app, page, path.join(shots, 'overview-chart-hover.png'));
  check('C4 pointed at, a bar says its amount right above itself, and it alone is lit', !!tip && /^\$[\d,]+$/.test(tip.text) && Math.abs(tip.x - second.x) < 3 && tip.bottom <= second.top && second.top - tip.bottom < 14 && tip.bright === 1 && tip.marked === 'Spending', { tip, second });
  const inTx = () => page.evaluate(() => ({ title: document.querySelector('.editor-pane-container .px-page-header__title')?.textContent, month: document.querySelector('.editor-pane-container .budget-ov-month-label')?.textContent, filter: document.querySelector('[data-px-id="budget.tx.filter"]')?.getAttribute('aria-label'), chips: [...document.querySelectorAll('.budget-tx-narrow button')].map((b) => b.innerText.trim()) }));
  await page.mouse.click(second.x, second.y); await wait(1_800);
  const lastMonth = `${LONG[mon(-1).m0]} ${mon(-1).y}`;
  const t1 = await inTx();
  check(`C5 pressed: Transactions on ${lastMonth}, spending only`, t1.month === lastMonth && t1.filter === 'Filter: Spending', t1);
  await pressSection('Overview'); await wait(800);
  await pressControl('^Weeks$'); const weeks = await chartNow(); await pressControl('^Days$'); const days = await chartNow();
  check('C7 the time frame under it: the weeks of the month shown, or its days', weeks.bars >= Math.ceil(TD / 7) && weeks.bars <= 6 && days.bars === TD, { weeks, days });
  await screenshot(app, page, path.join(shots, 'overview-days.png'));
  await pressControl('^Weeks$'); const wk = await barAt(0); await page.mouse.move(wk.x, wk.y); await page.mouse.click(wk.x, wk.y); await wait(1_800);
  const t3 = await inTx();
  check('C8 a week pressed: Transactions from its first day to its last', t3.chips.length === 1 && t3.filter === 'Filter: Spending' && t3.chips[0].startsWith(`${SHORT[TM0]} 1`), t3);
  await pressSection('Overview'); await wait(600); await pressControl('^Days$');
  await pressControl('^Checking$'); await wait(400);
  await page.focus('.editor-pane-container .budget-ch-plot'); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await wait(1_800);
  const t2 = await inTx();
  check('C6 a day of Checking, by Enter: Transactions on that day and that account', t2.chips.length === 1 && t2.filter === 'Filter: Probe Checking', t2);
  await pressSection('Overview'); await wait(800); await pressControl('^Months$');
  const catsNow = () => page.evaluate(() => [...document.querySelectorAll('.editor-pane-container .budget-ov-cat')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  const cats0 = await catsNow();
  check('S1 each category is what was spent of its budget; Coffee, with no limit, of its three-month average ($50)', CATS.every(([id, n]) => cats0.includes(`${n} ${usd(SPENT[id] ?? 0)} of ${usd(PLAN[id])}`)), cats0);
  const editSeen = () => page.evaluate(() => getComputedStyle(document.querySelector('.editor-pane-container .budget-ov-edit')).opacity);
  await page.mouse.move(700, 130); await page.evaluate(() => document.activeElement?.blur()); await wait(400);
  const away = await editSeen(); const spot = await page.evaluate(() => { const r = document.querySelector('.editor-pane-container .budget-ov-cats').getBoundingClientRect(); return { x: r.x + 60, y: r.y + 24 }; });
  for (let i = 0; i < 6; i++) { await page.mouse.move(spot.x + i * 4, spot.y + i); await wait(150); }
  const over = await editSeen();
  check('S2 Edit shows only when Categories is pointed at', away === '0' && over === '1', { away, over });
  await page.click('.editor-pane-container .budget-ov-edit'); await wait(600);
  await screenshot(app, page, path.join(shots, 'overview-edit.png'));
  await page.click('.budget-ov-pop [data-px-id="budget.overview.show.cat-fun"]'); await wait(900);
  const less = await catsNow(); const stillOpen = await page.evaluate(() => !!document.querySelector('.budget-ov-pop'));
  const menu = await page.evaluate(() => { const p = document.querySelector('.budget-ov-pop'); return p && { fields: p.querySelectorAll('input').length, words: [...p.querySelectorAll('button')].map((b) => b.innerText.trim()), text: p.innerText.replace(/\s+/g, ' ').trim(), lefts: new Set([...p.querySelectorAll('button')].map((b) => { const r = document.createRange(); r.selectNodeContents(b); return Math.round(r.getBoundingClientRect().x); })).size }; });
  check('S3 in the menu, Fun unticked: it leaves the page behind at once, the menu stays open', less.length === cats0.length - 1 && !less.some((t) => t.startsWith('Probe Fun')) && stillOpen, { less, stillOpen });
  check('S4 the menu only chooses what shows: every category\'s name, lined up, no amount and no field', !!menu && menu.fields === 0 && !/[$\d]/.test(menu.text) && CATS.every(([, n]) => menu.words.includes(n)) && menu.lefts === 1, menu);
  await page.keyboard.press('Escape'); await wait(500);
  check('S5 Escape closes it, the keys on Edit', await page.evaluate(() => !document.querySelector('.budget-ov-pop') && document.activeElement?.classList.contains('budget-ov-edit')), null);
  await page.click('.editor-pane-container .budget-ov-cat >> nth=0'); await wait(1_800);
  const txText = await paneText();
  check('S6 a category pressed: Transactions, on that category', /Transactions/.test(txText) && txText.includes(less[0].split(' $')[0]), txText.slice(0, 200));

  // ── 3A. Subscriptions ──
  const subOpened = await pressSection('Subscriptions', 3_500);
  const sub = subOpened ? await paneText() : '';
  console.log(`[subscriptions] ${JSON.stringify(sub.slice(0, 1600))}`);
  if (subOpened) await screenshot(app, page, path.join(shots, 'subscriptions-active.png'));
  check('U1 the Budget column has a "Subscriptions" row that opens the Subscriptions page', subOpened && /subscription/i.test(sub), { subOpened, text: sub.slice(0, 160) });
  const nActive = await tabCount('Active'); const nLess = await tabCount('Less often'); const nStopped = await tabCount('Stopped');
  check('U2 tabs "Active 3", "Less often 1", "Stopped 1"', nActive === 3 && nLess === 1 && nStopped === 1, { nActive, nLess, nStopped });
  const monthBlocks = subOpened ? await blocks(['month', '\\$\\d']) : []; const yearBlocks = subOpened ? await blocks(['year', '\\$\\d']) : [];
  const Ms = monthBlocks.flatMap((b) => amountsIn(b.t)).filter((c) => c >= 3621 && c <= 7042);
  const Ys = yearBlocks.flatMap((b) => amountsIn(b.t));
  check('U3 the monthly total (active and less-often only: $36.21 to $70.42, never the gym or the power bill) and the yearly total, twelve times it',
    Ms.some((m) => Ys.some((y) => Math.abs(y - 12 * m) <= 100)), { month: monthBlocks.map((b) => b.t).slice(0, 4), year: yearBlocks.map((b) => b.t).slice(0, 4) });
  const netflixRows = subOpened ? await blocks(['netflix', '\\$\\d']) : [];
  check('U4 Netflix.com and NETFLIX.COM are ONE row', netflixRows.length === 1, netflixRows.map((b) => b.t));
  const nf = netflixRows[0]?.t ?? '';
  check(`U5 its row: ${fmt(1549)}, a monthly cadence, next charge ${ymd(1, 1)}`,
    nf.includes(fmt(1549)) && /month|\/mo\b/i.test(nf) && new RegExp(dateRe(ymd(1, 1)), 'i').test(nf), nf);
  const music = subOpened ? await blocks(['PROBE MUSIC', '\\$\\d']) : [];
  check(`U6 PROBE MUSIC is flagged "Up from $8.64 in ${LONG[mon(-2).m0]}"`, music.some((b) => new RegExp(`up from \\$8\\.64 in ${monthNameRe(-2)}`, 'i').test(b.t)), music.map((b) => b.t));
  const cloud = subOpened ? await blocks(['PROBE CLOUD', '\\$\\d']) : [];
  check('U7 PROBE CLOUD is flagged "Varies $9.73 to $33.94"', cloud.some((b) => /varies \$9\.73 to \$33\.94/i.test(b.t)), cloud.map((b) => b.t));

  // Not subscriptions, on any tab.
  const seenOn = {};
  for (const tab of ['Less often', 'Stopped', 'Active']) {
    const p = await pressTab(tab);
    seenOn[tab] = p ? await paneText() : null;
    if (p) await screenshot(app, page, path.join(shots, `subscriptions-${tab.toLowerCase().replace(/\s+/g, '-')}.png`));
  }
  check('U8 the Less often tab lists PROBE QUARTERLY, the Stopped tab PROBE GYM, the Active tab neither',
    /PROBE QUARTERLY/.test(seenOn['Less often'] ?? '') && /PROBE GYM/.test(seenOn.Stopped ?? '') && !/PROBE GYM|PROBE QUARTERLY/.test(seenOn.Active ?? '-'),
    Object.fromEntries(Object.entries(seenOn).map(([k, v]) => [k, v === null ? 'no tab' : v.slice(0, 300)])));
  const anyTab = Object.values(seenOn).filter(Boolean).join('\n') + '\n' + sub;
  check('U9 the grocery store (weekly, $3.98 to $153.00) is on no tab', subOpened && !/PROBE GROCER/i.test(anyTab), anyTab.match(/.{0,60}PROBE GROCER.{0,60}/gi) ?? (subOpened ? [] : 'no page'));
  check('U10 the payee filed under Utilities (PROBE POWER CO) is on no tab', subOpened && !/PROBE POWER/i.test(anyTab), anyTab.match(/.{0,60}PROBE POWER.{0,60}/gi) ?? (subOpened ? [] : 'no page'));
  check('U11 the coffee places (one charge each) are on no tab', subOpened && !/PROBE (CAFE|BAKERY)/i.test(anyTab), anyTab.match(/PROBE (CAFE|BAKERY)[^\n]{0,40}/gi) ?? (subOpened ? [] : 'no page'));

  // Not a Subscription.
  const nas = subOpened ? await notASubscription('PROBE MUSIC') : null;
  await wait(1_500);
  const afterNas = subOpened ? await paneText() : '';
  if (subOpened) await screenshot(app, page, path.join(shots, 'subscriptions-after-not-a-subscription.png'));
  check('N1 PROBE MUSIC\'s row has a "Not a Subscription" action, a named control the keys can reach', !!nas && nas.focusable === true, nas);
  const activeAfter = await tabCount('Active'); const stoppedAfter = await tabCount('Stopped');
  check('N2 once used, PROBE MUSIC leaves the Active list (Active 2)', !!nas && !/PROBE MUSIC/.test(afterNas) && activeAfter === 2, { activeAfter, music: afterNas.match(/.{0,40}PROBE MUSIC.{0,40}/g) });
  const stoppedTab = await pressTab('Stopped');
  const stoppedText = stoppedTab ? await paneText() : '';
  const lessTab = await pressTab('Less often');
  const lessText = lessTab ? await paneText() : '';
  check('N3 it is not "Stopped" (Stopped still 1, PROBE MUSIC on no tab)', !!nas && stoppedAfter === 1 && !!stoppedTab && !/PROBE MUSIC/.test(stoppedText) && !/PROBE MUSIC/.test(lessText), { stoppedAfter, stopped: stoppedText.slice(0, 200) });
  check('G3 no page errors in launch 1', errors.length === 0, errors.slice(0, 5), { guard: true });
  await close();

  // ══════════════════════════════════════════════════════════════════════════
  // Between launches: a hand-made row so day 1 matches the bank ($75.00 checking → card)
  // ══════════════════════════════════════════════════════════════════════════
  for (const d of EXT_DIRS) {
    const db = new DatabaseSync(path.join(d, 'data.db'));
    db.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, account_id, counter_account_id, status, user_overridden, tx_type, source, created_at, updated_at)
                VALUES ('hand-fix', 'Card payment', 7500, ?, 'acc-chk', 'acc-flex', 'confirmed', 1, 'transfer', 'manual', ?, ?)`).run(D1, `${D1}T16:00:00.000Z`, `${D1}T16:00:00.000Z`);
    db.close();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Launch 2 — closed and opened again
  // ══════════════════════════════════════════════════════════════════════════
  const errorsBefore = errors.length;
  await launch();
  await pressSection('Overview'); await wait(1_500);
  const ov2 = await paneText();
  await screenshot(app, page, path.join(shots, 'overview-every-day.png'));
  // Changed 2026-12-15, owner's request: "why does every little piece have hardcoded notes in the surface???" (only a mismatch is said)
  const kept = await page.evaluate(() => [...document.querySelectorAll('.editor-pane-container .budget-ov-cat')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  check('B10 after closing and opening: the categories chosen and the chart left on are kept; no bank line', !kept.some((t) => t.startsWith('Probe Fun')) && kept.some((t) => t.startsWith('Probe Groceries')) && !/bank/i.test(ov2)
    && await page.evaluate(() => document.querySelector('.budget-ch-plot')?.getAttribute('aria-label') === 'Checking chart'), kept);
  // Detection again: any "Detect" control the app offers, on Subscriptions and in Plan's Bills.
  await pressSection('Subscriptions', 3_500);
  const det1 = await pressControl('^(detect|find|look for|scan|refresh)');
  await wait(2_000);
  await page.evaluate(async () => { const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' }); try { await svc.executeCommand('budget.openRecurring'); } catch { /* gone */ } });
  await wait(2_500);
  const det2 = await pressControl('^detect');
  await wait(2_500);
  console.log(`[launch2] detect pressed: subscriptions ${det1?.name ?? 'none'}, bills ${det2?.name ?? 'none'}`);
  await pressSection('Subscriptions', 3_500);
  const subs2 = [await paneText()];
  for (const tab of ['Active', 'Less often', 'Stopped']) if (await pressTab(tab)) subs2.push(await paneText());
  await screenshot(app, page, path.join(shots, 'subscriptions-after-reopen.png'));
  const active2 = await tabCount('Active');
  check('N4 after closing, opening and detecting again, PROBE MUSIC is still on no tab (Active 2) and Netflix is still there',
    !!nas && !subs2.join('\n').includes('PROBE MUSIC') && /netflix/i.test(subs2.join('\n')) && active2 === 2, { active2, music: subs2.join('\n').match(/.{0,40}PROBE MUSIC.{0,40}/g), detect: [det1?.name ?? null, det2?.name ?? null] });
  check('G4 no page errors in launch 2', errors.length === errorsBefore, errors.slice(errorsBefore, errorsBefore + 5), { guard: true });
} catch (e) {
  ranAll = false;
  console.log(`[probe] could not run to the end: ${e?.stack ?? e}`);
  check('the app run finished', false, String(e?.message ?? e));
} finally {
  await close();
}

console.log(`\n${passed} passed, ${failed.length} failed${ranAll ? '' : ' (did not finish)'}`);
process.exit(failed.length ? 1 : 0);
