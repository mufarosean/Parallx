// split-tabs-probe.mjs: one page, one tab. Opening a page that is open on
// another side goes there; Split Editor moves the tab in front; a tab on its
// own stays and the new side offers Start; dragging a tab to an edge moves it.
//
// Usage: npm run probes -- split-tabs
import path from 'node:path';
import fs from 'node:fs/promises';
import { launchApp, cmd, screenshot, PROJECT_ROOT } from './scene.mjs';
import { auditWorkspace } from './audit-screens.mjs';
const shots = path.join(PROJECT_ROOT, 'test-results/split-tabs-probe'); await fs.mkdir(shots, { recursive: true });
const check = (name, ok, more = '') => { console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (${String(more).slice(0, 300)})`}`); if (!ok) process.exitCode = 1; };
const { appRoot } = await auditWorkspace('split-tabs'), { app, page, errors } = await launchApp(appRoot); const wait = (ms) => page.waitForTimeout(ms);
const sides = () => page.evaluate(() => [...document.querySelectorAll('.editor-tab-bar')].map((b) => [b.getBoundingClientRect().left, [...b.querySelectorAll('[role=tab]')].map((t) => (t.getAttribute('aria-label') || t.textContent).replace(/[×✕].*/, '').trim())]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
const once = (s, name) => s.flat().filter((t) => t.startsWith(name)).length === 1;
const split = (i) => page.locator('button[aria-label="Split Editor Right"]').nth(i).click();
try {
  await cmd(page, 'workbench.action.closeAllEditors').catch(() => {}); await cmd(page, 'home.open').catch(() => {}); await cmd(page, 'dashboard.open'); await wait(1200);
  let s = await sides(); console.log('[probe] start', JSON.stringify(s));
  await split(0); await wait(900); s = await sides(); check('Split takes the tab in front to the new side, once', s.length === 2 && once(s, 'Dashboard') && s[1].length === 1, JSON.stringify(s)); await screenshot(app, page, path.join(shots, '1-split.png'));
  await page.locator('.editor-tab-bar [role=tab]', { hasText: 'Home' }).first().click(); await wait(400); await cmd(page, 'dashboard.open'); await wait(700); s = await sides();
  check('opening Dashboard from the other side goes to the one that is open', once(s, 'Dashboard'), JSON.stringify(s));
  const one = s.findIndex((x) => x.length === 1); await split(one); await wait(900); s = await sides(); check('a tab on its own stays, and the new side is empty', s.length === 3 && once(s, 'Dashboard') && s.some((x) => !x.length), JSON.stringify(s));
  const start = await page.evaluate(() => [...document.querySelectorAll('.editor-group-empty:not(.hidden)')].map((e) => ({ text: e.innerText.replace(/\s+/g, ' '), hit: (() => { const b = e.querySelector('button'); if (!b) return false; const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })() })));
  check('the empty side offers something to open, and it can be pressed', start.length === 1 && /Open something on this side/.test(start[0].text) && start[0].hit, JSON.stringify(start)); await screenshot(app, page, path.join(shots, '2-empty-side.png')); await wait(500); await screenshot(app, page, path.join(shots, '2-empty-side.png')); // a hidden window's picture can be one change behind
  await page.locator('.editor-group-empty:not(.hidden) button', { hasText: 'New Page' }).click(); await wait(1500); s = await sides(); check('what is picked there opens on that side', s.length === 3 && s.every((x) => x.length > 0), JSON.stringify(s)); await screenshot(app, page, path.join(shots, '3-filled.png'));
  await cmd(page, 'workbench.action.showOnBothSides'); await wait(900); const both = await sides(); check('Show This Page on Both Sides still does, when asked', both.flat().length === s.flat().length + 1, JSON.stringify(both));
  const mine = errors.filter((e) => !/Ollama|Embedding|Indexing/.test(e)); check('no errors', !mine.length, mine.join(' | '));
} catch (e) { check('the run', false, `${e.message} ${errors.slice(-2).join(' | ')}`); await screenshot(app, page, path.join(shots, 'failed.png')).catch(() => {}); }
await app.close().catch(() => {}); process.exit(process.exitCode ?? 0);
