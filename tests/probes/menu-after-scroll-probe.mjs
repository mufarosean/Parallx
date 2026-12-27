// menu-after-scroll-probe.mjs: scroll the Explorer and right-click at once.
// The browser tells of the scroll late; the menu that has just opened stays.
// A scroll made while it is open still closes it.
//
// Usage: npm run probes -- menu-after-scroll
import path from 'node:path';
import fs from 'node:fs/promises';
import { launchApp } from './scene.mjs';
import { auditWorkspace } from './audit-screens.mjs';
const check = (name, ok, more = '') => { console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (${String(more).slice(0, 300)})`}`); if (!ok) process.exitCode = 1; };
const { appRoot } = await auditWorkspace('menu-scroll'), { app, page } = await launchApp(appRoot); const wait = (ms) => page.waitForTimeout(ms);
try {
  const folder = await page.evaluate(() => decodeURIComponent(new URL([...document.querySelectorAll('.explorer-tree .tree-node')].find((e) => /alpha\.md/.test(e.textContent)).getAttribute('data-uri')).pathname)).then((p) => path.dirname(process.platform === 'win32' ? p.slice(1) : p));
  for (let i = 10; i < 50; i++) await fs.writeFile(path.join(folder, `file-${i}.txt`), `${i}`);
  await page.waitForFunction(() => document.querySelectorAll('.explorer-tree .tree-node').length > 40, null, { timeout: 15_000 }); await wait(800);
  const open = () => page.evaluate(() => !!document.querySelector('.explorer-context-menu')?.getClientRects().length); let stayed = 0; const N = 6;
  for (let i = 0; i < N; i++) {
    const at = await page.evaluate((top) => { const t = document.querySelector('.explorer-tree'); t.scrollTop = top; const b = t.getBoundingClientRect(); return { x: b.left + 70, y: b.top + b.height / 2, moved: t.scrollTop }; }, 60 + 50 * i);
    await page.mouse.click(at.x, at.y, { button: 'right' }); await wait(500); if (await open()) stayed++; await page.keyboard.press('Escape'); await wait(300);
  }
  check('scrolled, then right-clicked at once: the menu stays every time', stayed === N, `${stayed} of ${N}`);
  const b = await page.evaluate(() => { const r = document.querySelector('.explorer-tree').getBoundingClientRect(); return { x: r.left + 70, y: r.top + r.height / 2 }; });
  await page.mouse.click(b.x, b.y, { button: 'right' }); await wait(500); const was = await open(); const tops = await page.evaluate(async () => { const t = document.querySelector('.explorer-tree'), from = t.scrollTop; let told = 0; window.addEventListener('scroll', () => told++, true); t.scrollTop = from > 100 ? from - 90 : from + 90; await new Promise((r) => setTimeout(r, 400)); return [from, t.scrollTop, told, document.activeElement?.className, document.documentElement.dataset.pxModes]; }); await wait(500);
  check('the list scrolled under an open menu still closes it', was && !(await open()), `${was}, then ${await open()}, ${JSON.stringify(tops)}`);
} catch (e) { check('the run', false, e.message); }
await app.close().catch(() => {}); process.exit(process.exitCode ?? 0);
