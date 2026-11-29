// tool-page-tabs-probe.mjs: a tool's page (Tools and Extensions) driven by
// keyboard only. Tab reaches the tablist, the arrow keys move to Feature
// Contributions and Runtime Status, the content under the tabs changes, the
// focused tab shows a ring. Screenshots of each tab, light and dark.
//
// xvfb-run -a node tests/probes/tool-page-tabs-probe.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { launchApp, cmd, screenshot, PROJECT_ROOT } from './scene.mjs';

const outDir = path.resolve(process.argv[2] ?? path.join(PROJECT_ROOT, 'test-results', 'tool-page-tabs'));
await fs.mkdir(outDir, { recursive: true });
const appRoot = path.join(outDir, 'app');
const ws = path.join(outDir, 'workspace');
for (const d of [path.join(appRoot, 'data'), ws]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
try { await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
const { app, page, errors } = await launchApp(appRoot);
let fails = 0; let n = 0;
const check = (ok, what, got) => { n++; if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${got !== undefined ? ` :: ${typeof got === 'string' ? got : JSON.stringify(got)}` : ''}`); };

const focusInfo = () => page.evaluate(() => {
  const a = document.activeElement;
  const tablist = a?.closest?.('[role="tablist"]');
  const cs = a ? getComputedStyle(a) : null;
  const content = document.querySelector('.tool-editor-navbar')?.nextElementSibling;
  return {
    role: a?.getAttribute?.('role') ?? null, text: (a?.textContent ?? '').trim().slice(0, 60),
    selected: a?.getAttribute?.('aria-selected') ?? null, tablistName: tablist?.getAttribute('aria-label') ?? null,
    focusVisible: a?.matches?.(':focus-visible') ?? false,
    outline: cs ? `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}` : null, boxShadow: cs?.boxShadow ?? null,
    content: (content?.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 160),
    tabsInOrder: tablist ? Array.from(tablist.querySelectorAll('[role="tab"]')).map((t) => `${t.textContent.trim()}:${t.getAttribute('tabindex')}`) : [],
  };
});
const ringShows = (f) => (f.outline && !/^none/.test(f.outline) && !/ 0px /.test(f.outline)) || (f.boxShadow && f.boxShadow !== 'none');

async function run(theme) {
  const r = await cmd(page, 'canvas.openAppLink', 'parallx://place/tools/tool?id=parallx.planner');
  check(r === true, `[${theme}] tool page opens`, r);
  await page.waitForTimeout(1500);
  // Start the Tab run from the page body, then Tab until a tab has focus.
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  let f = null; let presses = 0;
  for (; presses < 200; presses++) {
    await page.keyboard.press('Tab');
    f = await focusInfo();
    if (f.role === 'tab') break;
  }
  check(f?.role === 'tab', `[${theme}] Tab reaches a tab (after ${presses + 1} presses)`, f?.text);
  check(f?.tablistName === 'About this tool', `[${theme}] tablist has a name`, f?.tablistName);
  check(f?.text === 'Details' && f?.selected === 'true', `[${theme}] the tab reached is Details, selected`, `${f?.text} ${f?.selected}`);
  check(f?.tabsInOrder.filter((t) => t.endsWith(':0')).length === 1, `[${theme}] one tab stop in the tablist`, f?.tabsInOrder);
  check(f?.focusVisible && ringShows(f), `[${theme}] focus ring on Details`, `${f?.focusVisible} ${f?.outline} | ${f?.boxShadow}`);
  const detailsContent = f.content;
  await screenshot(app, page, path.join(outDir, `${theme}-1-details.png`), { keepFocus: true });

  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
  let g = await focusInfo();
  if (g.selected !== 'true') { await page.keyboard.press('Enter'); await page.waitForTimeout(400); g = await focusInfo(); }
  check(g.text === 'Feature Contributions', `[${theme}] ArrowRight focuses Feature Contributions`, g.text);
  check(g.selected === 'true', `[${theme}] Feature Contributions selected`, g.selected);
  check(g.content !== detailsContent && g.content.length > 0, `[${theme}] content changed to Feature Contributions`, g.content);
  check(g.focusVisible && ringShows(g), `[${theme}] focus ring on Feature Contributions`, `${g.focusVisible} ${g.outline} | ${g.boxShadow}`);
  await screenshot(app, page, path.join(outDir, `${theme}-2-contributions.png`), { keepFocus: true });

  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
  let h = await focusInfo();
  if (h.selected !== 'true') { await page.keyboard.press('Enter'); await page.waitForTimeout(400); h = await focusInfo(); }
  check(h.text === 'Runtime Status', `[${theme}] ArrowRight focuses Runtime Status`, h.text);
  check(h.selected === 'true', `[${theme}] Runtime Status selected`, h.selected);
  check(h.content !== g.content && h.content !== detailsContent && h.content.length > 0, `[${theme}] content changed to Runtime Status`, h.content);
  check(h.focusVisible && ringShows(h), `[${theme}] focus ring on Runtime Status`, `${h.focusVisible} ${h.outline} | ${h.boxShadow}`);
  await screenshot(app, page, path.join(outDir, `${theme}-3-status.png`), { keepFocus: true });

  // Wrap and Home: ArrowRight from the last goes back to Details or stays; Home goes to Details.
  await page.keyboard.press('Home'); await page.waitForTimeout(250);
  let i = await focusInfo();
  if (i.selected !== 'true') { await page.keyboard.press('Enter'); await page.waitForTimeout(400); i = await focusInfo(); }
  check(i.text === 'Details' && i.content === detailsContent, `[${theme}] Home back to Details, content as before`, `${i.text} | ${i.content.slice(0, 60)}`);
  // Tab once more leaves the tablist (one stop).
  await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  const j = await focusInfo();
  check(j.tablistName !== 'About this tool', `[${theme}] one Tab leaves the tablist`, `${j.role} ${j.text} in ${j.tablistName}`);
}

try {
  await run('dark');
  // Light mode as a person turns it on: Appearance's Light.
  await cmd(page, 'settings.openAppearance'); await page.waitForTimeout(800);
  await page.evaluate(() => Array.from(document.querySelectorAll('[data-px-id="appearance.mode.light"]')).find((e) => e.getClientRects().length)?.click());
  await page.waitForTimeout(800); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check(/rgb\((2[0-9]{2}|1[89][0-9]), /.test(bg), 'light mode on (body background light)', bg);
  await run('light');
} finally {
  const errs = errors.filter((e) => !/Cannot connect to Ollama/.test(e)); // no Ollama in a hidden run
  check(errs.length === 0, 'no page errors (besides the absent Ollama)', errs.slice(0, 3));
  await app.close().catch(() => {});
}
console.log(`[result] ${n - fails}/${n} ok, screenshots in ${outDir}`);
process.exit(fails ? 1 : 0);
