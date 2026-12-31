// budget-account-kind-probe.mjs: an account set to Savings in its Edit form (Net Worth, right-click,
// Edit…: his word, 2026-12-31) stays Savings, named so (its last four only beside another Savings), after the app is closed and
// opened (twice), even though its bank balance rows still say checking.
// (One purchase is seeded so the Overview is past its empty-ledger state.)
// Run: npm run build && node tests/probes/budget-account-kind-probe.mjs [outDir]
//      PARALLX_PROBE_BUILD=<built tree> to run against another build.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { PROJECT_ROOT, launchEnv, screenshot, toolList, setToolEnabled } from './scene.mjs';

const BUILD = process.env.PARALLX_PROBE_BUILD ? path.resolve(process.env.PARALLX_PROBE_BUILD) : PROJECT_ROOT;
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'budget-account-kind');
await fs.rm(root, { recursive: true, force: true });
const shots = path.join(root, 'shots'); await fs.mkdir(shots, { recursive: true });

let passed = 0; const failed = [];
const check = (name, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (ok) passed++; else failed.push(name); };

// ── Seed: one checking account (default name), bank balance rows that say checking ──
const NOW = new Date();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DL = iso(new Date(NOW.getFullYear(), NOW.getMonth(), Math.max(1, NOW.getDate() - 1)));
const PREV = iso(new Date(NOW.getFullYear(), NOW.getMonth(), 0));
const MIG = path.join(BUILD, 'ext', 'budget', 'db', 'migrations');
const seedFile = path.join(root, 'seed.db');
{
  const db = new DatabaseSync(seedFile);
  db.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  for (const f of fss.readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) { db.exec(fss.readFileSync(path.join(MIG, f), 'utf8')); db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f); }
  db.prepare("INSERT INTO accounts (id, last_four, kind, display_name) VALUES ('acc-x','5555','checking','Checking ••5555')").run();
  db.prepare("INSERT INTO accounts (id, last_four, kind, display_name) VALUES ('acc-y','7777','checking','Checking ••7777')").run();
  const snap = db.prepare("INSERT INTO balance_snapshots (id, account_id, account_last_four, kind, balance_cents, snapshot_date, created_at) VALUES (?,?,?,'checking',?,?,?)");
  snap.run('bank-x1', 'acc-x', '5555', 500000, PREV, `${PREV}T13:00:00.000Z`); snap.run('bank-x2', 'acc-x', '5555', 650000, DL, `${DL}T13:00:00.000Z`);
  snap.run('bank-y1', 'acc-y', '7777', 100000, PREV, `${PREV}T13:00:00.000Z`); snap.run('bank-y2', 'acc-y', '7777', 120000, DL, `${DL}T13:00:00.000Z`);
  db.prepare("INSERT INTO transactions (id, merchant, amount_cents, transaction_date, account_id, status, user_overridden, tx_type, source, created_at, updated_at) VALUES ('t1','PROBE SHOP',1200,?,'acc-y','confirmed',0,'purchase','manual',?,?)").run(DL, DL + 'T15:00:00.000Z', DL + 'T15:00:00.000Z');
  db.close();
}
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace');
const EXT_DIRS = ['budget', 'parallx.budget'].map((n) => path.join(ws, '.parallx', 'extensions', n));
for (const d of [path.join(appRoot, 'data'), ...EXT_DIRS]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
for (const d of EXT_DIRS) await fs.copyFile(seedFile, path.join(d, 'data.db'));
try { await fs.symlink(path.join(BUILD, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }

let app; let page; const errors = [];
const wait = (ms) => page.waitForTimeout(ms);
const COLUMN = '.view[data-view-id="budget.nav"]';
async function launch() {
  app = await electron.launch({ args: ['.', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'], cwd: BUILD, env: launchEnv(appRoot) });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (r) => r.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.setViewportSize({ width: 1400, height: 900 }).catch(() => {});
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 90_000 });
  await wait(2_500);
  const t = (await toolList(page)).find((x) => x.id === 'parallx.budget');
  if (t && !t.enabled) { await setToolEnabled(page, 'parallx.budget', true); await wait(4_000); }
}
const close = async () => { if (app) await app.close().catch(() => {}); app = null; };
async function pressSection(label) {
  const shown = await page.evaluate((C) => !!document.querySelector(C)?.getClientRects().length, COLUMN);
  if (!shown) { const at = await page.evaluate(() => { const e = document.querySelector('.activity-bar-item[data-icon-id="budget-container"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); if (at) { await page.mouse.click(at.x, at.y); await wait(1_400); } }
  const at = await page.evaluate(({ label, C }) => {
    const e = [...(document.querySelector(C)?.querySelectorAll('a, button, [role="button"], [role="option"]') ?? [])].find((x) => x.getClientRects().length && (x.innerText || x.getAttribute('aria-label') || '').replace(/\s+/g, ' ').replace(/\s*\d+$/, '').trim() === label);
    if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + Math.min(40, r.width / 2), y: r.y + r.height / 2 };
  }, { label, C: COLUMN });
  if (!at) return false;
  await page.mouse.click(at.x, at.y); await wait(3_000); return true;
}
const pressAt = async (at, o) => { if (at) { await page.mouse.click(at.x, at.y, o); await wait(700); } return !!at; };
const spot = (sel, text) => page.evaluate(({ sel, text }) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length && x.innerText.trim().startsWith(text)); if (!e) return null; const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }, { sel, text });
/** The accounts' rows on Net Worth: { name, kind }. */
const accountRows = () => page.evaluate(() => [...document.querySelectorAll('li.budget-worth-row')].filter((r) => r.getClientRects().length).map((r) => ({ name: r.children[0].innerText.trim(), kind: r.children[1].innerText.trim() })));
const paneText = () => page.evaluate(() => [...document.querySelectorAll('.editor-pane-container')].filter((x) => x.getClientRects().length).map((p) => p.innerText).join('\n'));
const diskKinds = () => EXT_DIRS.map((d) => { const db = new DatabaseSync(path.join(d, 'data.db')); try { return db.prepare("SELECT id, kind, display_name FROM accounts ORDER BY id").all().map((r) => `${r.id}:${r.kind}:${r.display_name}`).join(' '); } finally { db.close(); } });

try {
  // Launch 1: choose Savings for ••5555 with the mouse.
  await launch();
  const opened = await pressSection('Net Worth and Goals');
  const before = await accountRows();
  check('the Accounts page lists both seeded accounts as Checking', opened && before.length === 2 && before.every((r) => r.kind === 'Checking'), { opened, before });
  const trig = await pressAt(await spot('li.budget-worth-row', 'Checking ••5555'), { button: 'right' }) && await pressAt(await spot('.context-menu [role^="menuitem"]', 'Edit…'));
  await pressAt(await spot('.budget-drawer .ui-dropdown__button', 'Checking'));
  const opt = await pressAt(await spot('.ui-dropdown__list .ui-dropdown__item', 'Savings'));
  await pressAt(await spot('.budget-drawer .px-btn--primary', 'Save')); await wait(1_500);
  const after = await accountRows();
  await screenshot(app, page, path.join(shots, 'accounts-after-choice.png'));
  check('picking Savings in its form makes the row Savings, named so, the form gone', !!opt && after.some((r) => r.name === 'Savings' && r.kind === 'Savings'), { trig: !!trig, opt: !!opt, after });
  check('the other account is untouched', after.some((r) => r.name === 'Checking' && r.kind === 'Checking'), after);
  await close();
  console.log(`[disk after launch 1] ${diskKinds().join(' | ')}`);

  // Launches 2 and 3: the startup repair runs each time; the choice must hold.
  for (const n of [2, 3]) {
    await launch();
    await pressSection('Net Worth and Goals');
    const rows = await accountRows();
    check(`after reopen ${n - 1}: ••5555 is still Savings, named so`, rows.some((r) => r.name === 'Savings' && r.kind === 'Savings') && rows.length === 2, rows);
    await pressSection('Overview');
    await wait(4_000);
    const ov = await paneText();
    await screenshot(app, page, path.join(shots, `overview-reopen-${n - 1}.png`));
    check(`after reopen ${n - 1}: the Overview counts it with Savings ($6,500), and the other account alone as Checking ($1,200)`, /Savings\s+\$6,500\b/.test(ov) && /Checking\s+\$1,200\b/.test(ov), ov.slice(0, 400));
    await close();
  }
  console.log(`[disk after launch 3] ${diskKinds().join(' | ')}`);
  check('no page errors', errors.length === 0, errors.slice(0, 5));
} catch (e) {
  check('the run finished', false, String(e?.stack ?? e));
} finally { await close(); }
console.log(`\n${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
