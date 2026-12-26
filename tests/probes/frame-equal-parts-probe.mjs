// frame-equal-parts-probe.mjs — buttons that belong together are equal, measured in the running app.
//
// The rule (CLAUDE.md, equalPartsCompliance.test.ts): every part of a switch and every button that
// answers a dialog, a menu or a card is as wide as the longest one, and none has its words cut.
//
// Boots the built app hidden with every tool on, goes round the tools' pages, a menu and the
// dialogs, and measures every switch and every row of answers in sight.
//
//   npm run probes -- frame-equal-parts
import fs from 'node:fs/promises'; import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';
const root = path.resolve(process.argv[2] || `test-results/probe-frame-equal-parts-${Date.now()}`);
await fs.mkdir(path.join(root, 'app', 'ext'), { recursive: true });
for (const d of await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(repo, 'ext', d.name), path.join(root, 'app', 'ext', d.name)).catch(() => {});
await fs.mkdir(path.join(root, 'workspace'), { recursive: true });
const { app, page, wait, run, shot, shots } = await boot(root);
const problems = []; const errors = []; const seen = new Set();
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got).slice(0, 900)}`}`); if (!ok) problems.push(name); };
/** Every switch and row in sight: how many, and those with uneven parts, cut words or parts outside the row. */
const measure = async (name, atLeast = 1) => {
  const m = await page.evaluate(() => {
    const GROUPS = '.ui-segmented-control, .px-btn-row, .canvas-conceptmap__seg, .px-mode-toggle, .px-font-row, .mo-browse-seg, .mo-ce-seg, .dtimer__modes';
    const off = []; const names = [];
    for (const g of document.querySelectorAll(GROUPS)) {
      const parts = [...g.children].filter((b) => b.tagName === 'BUTTON' && b.getClientRects().length);
      if (parts.length < 2 || !g.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const words = parts.map((b) => b.textContent.trim().slice(0, 24)); const w = parts.map((b) => b.getBoundingClientRect().width);
      names.push(words.join(' | '));
      if (Math.max(...w) - Math.min(...w) > 1) off.push(`uneven: ${words.map((t, i) => `${t} ${Math.round(w[i])}`).join(' | ')}`);
      for (const b of parts) if (b.scrollWidth > b.clientWidth + 1) off.push(`cut: "${b.textContent.trim()}" needs ${b.scrollWidth}, has ${b.clientWidth}`);
      const r = g.getBoundingClientRect(); if (parts.some((b) => b.getBoundingClientRect().right > r.right + 1)) off.push(`outside its row: ${words.join(' | ')}`);
    }
    return { names, off };
  });
  m.names.forEach((n) => seen.add(n));
  check(`${name}: ${m.names.length} in sight, all equal`, m.off.length === 0 && m.names.length >= atLeast, m);
  await shot(name.toLowerCase().replace(/[^a-z]+/g, '-'));
};
const go = async (id, ...args) => { await Promise.race([run(id, ...args).catch(() => {}), wait(1500)]); await wait(700); };
try {
  await page.evaluate(async () => { const S = window.__parallx_workbench__._services; const en = S.get({ id: 'IToolEnablementService' }); for (const t of S.get({ id: 'IToolRegistryService' }).getAll()) { const id = t.description?.manifest?.id || t.manifest?.id || t.id; try { if (!en.isEnabled?.(id)) await en.setEnablement(id, true); } catch { /* fixed on */ } } });
  await wait(7000);
  const ids = await page.evaluate(() => [...document.querySelectorAll('.sidebar-tools [data-px-id^="activitybar."]')].map((n) => n.getAttribute('data-px-id')));
  for (const id of ids) {
    const p = await page.evaluate((id) => { const n = document.querySelector(`[data-px-id="${id}"]`); n?.scrollIntoView({ block: 'nearest' }); const r = n?.getBoundingClientRect(); return r?.height ? { x: r.x + 60, y: r.y + r.height / 2 } : null; }, id);
    if (p) { await page.mouse.click(p.x, p.y); await wait(1100); await measure(id.replace('activitybar.', ''), 0); }
  }
  for (const [id, least] of [['settings.open', 1], ['settings.openAppearance', 1], ['planner.open', 0], ['agents.show', 0], ['agents.showHistory', 0], ['worksheet.open', 0]]) { await go(id); await measure(id, least); if (id.startsWith('settings.')) { await page.keyboard.press('Escape'); await wait(400); } }
  for (const place of ['worksheet/new-quiz', 'worksheet/quiz', 'worksheet/builder', 'budget/transactions', 'budget/plan', 'budget/subscriptions', 'creations/characters', 'creations/settings', 'study/papers', 'media-organizer/colour']) { await go('canvas.openAppLink', `parallx://place/${place}`); await measure(place, 0); }
  await go('planner.open'); await go('planner.newTask'); await wait(800); await measure('A menu: the Planner’s new task', 1);
  await page.keyboard.press('Escape'); await wait(400);
  await page.evaluate(() => { void window.__parallx_workbench__._services.get({ id: 'INotificationService' }).warn?.('Delete the page?', { title: 'Delete All Versions' }, { title: 'Keep' }); }); await wait(700);
  await measure('A notice with two answers', 0);
  await go('canvas.newPage'); await go('canvas.showTemplatePicker'); await measure('A dialog: templates', 0);
  await page.keyboard.press('Escape'); await wait(300);
  await go('canvas.openAppLink', 'parallx://place/home/home'); await page.evaluate(() => { const n = document.querySelector('.sidebar-tools .column-row'); n?.click(); }); await wait(1500); await measure('Home', 2); // it has a feed by now
  // Every kind of row and a long, a narrow and a many-part switch, with the app's own styles.
  await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'equal-rows'; host.style.cssText = 'position:fixed;top:60px;left:300px;width:420px;z-index:9999;display:flex;flex-direction:column;gap:12px;background:var(--px-bg-elevated);padding:16px';
    const row = (mod, words) => { const r = document.createElement('div'); r.className = `px-btn-row ${mod}`; for (const w of words) { const b = document.createElement('button'); b.className = 'px-btn px-btn--secondary'; b.textContent = w; r.appendChild(b); } host.appendChild(r); };
    row('', ['OK', 'Restore This Version']); row('px-btn-row--end', ['Cancel', 'Save Position']); row('px-btn-row--fill', ['Delete', 'Cancel', 'Save']); row('px-btn-row--pairs', ['Delete', 'Open in Exam Planner', 'Cancel', 'Save']); row('px-btn-row--wrap', ['Allow', 'Allow This Task', 'Reject', 'Stop Task']);
    document.body.appendChild(host);
  });
  await measure('Every kind of row', 5);
  check('no error in the page', errors.length === 0, errors);
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems.push('the probe stopped'); } finally { await app.close().catch(() => {}); }
console.log(`[probe] ${seen.size} different groups: ${[...seen].join('; ')}`);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
