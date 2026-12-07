// study-header-width-probe.mjs — Study's page header on Home, Plan and Papers at 1280 and 820 px wide, dark and
// light: the title is never cut, nothing in the header overlaps anything else in it, and nothing in it runs past
// the pane's edge.
//
// The seeded workspace of the accessibility audit (audit-seed.mjs: the subject "Seeded Subject" with its plan and
// its papers, Mack holding a guide, a source and a notes page). The window is set to each width (deviceScaleFactor
// 1 under xvfb), each screen opened by its command, its header measured in the page and a screenshot taken of the
// window. The numbers come from the laid-out page (getBoundingClientRect, scrollWidth), not from the CSS.
//
//   xvfb-run -a node tests/probes/study-header-width-probe.mjs [outDir]
import path from 'node:path';
import fs from 'node:fs/promises';
import { PROJECT_ROOT, launchApp, cmd, setToolEnabled } from './scene.mjs';
import { seedBeforeLaunch, seedAfterLaunch } from './audit-seed.mjs';

const outDir = path.resolve(process.argv[2] || path.join(PROJECT_ROOT, 'test-results', 'study-header-width'));
await fs.rm(outDir, { recursive: true, force: true });
const shots = path.join(outDir, 'shots');
const appRoot = path.join(outDir, 'app');
const ws = path.join(outDir, 'workspace');
for (const d of [shots, path.join(appRoot, 'data'), ws]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
try { await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* ok */ }

const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name} :: ${typeof got === 'string' ? got : JSON.stringify(got)}`); if (!ok) problems.push(name); };
const SCREENS = [
  { label: 'Home', run: ['study.openHome'] },
  { label: 'Plan', run: ['study.openPlan', 'Seeded Subject'] },
  { label: 'Papers', run: ['study.openUnit', 'Seeded Subject', 'Mack'] }, // lands on Papers with Mack shown
];

/** In the page: the Study header in front, measured. */
function measure() {
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const head = Array.from(document.querySelectorAll('.px-page-header')).filter(shown).find((h) => h.closest('[data-part-id="workbench.parts.editor"]'));
  if (!head) return null;
  const pane = head.closest('.editor-pane, .ui-editor-pane, [data-px-surface]') || head.parentElement;
  const zone = head.parentElement; // the header and Study's side group (.st-home__side) beside or under it
  const pr = pane.getBoundingClientRect();
  const title = head.querySelector('.px-page-header__title');
  const tr = title.getBoundingClientRect();
  const r4 = (r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
  // The parts a person reads or presses: the title, the line under it, each control, each figure.
  const parts = [title, head.querySelector('.px-page-header__subtitle'), ...zone.querySelectorAll('button, [role="button"], [role="tab"], a[href], .st-home__stat')]
    .filter(shown).filter((e, i, all) => !all.some((o, j) => j !== i && o !== e && o.contains(e) && o.matches('.st-home__stat')));
  const named = (e) => (e.getAttribute('aria-label') || e.textContent || e.className).trim().replace(/\s+/g, ' ').slice(0, 40);
  const overlaps = [];
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const a = parts[i].getBoundingClientRect(); const b = parts[j].getBoundingClientRect();
    if (parts[i].contains(parts[j]) || parts[j].contains(parts[i])) continue;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left); const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 1 && h > 1) overlaps.push(`${named(parts[i])} / ${named(parts[j])} (${Math.round(w)}x${Math.round(h)})`);
  }
  const outside = parts.filter((e) => { const r = e.getBoundingClientRect(); return r.right > pr.right + 1 || r.left < pr.left - 1; }).map((e) => `${named(e)} ${r4(e.getBoundingClientRect())}`);
  // Cut: wider than its box with overflow hidden, an ellipsis, or a box narrower than one line of its text would need.
  const ts = getComputedStyle(title);
  const cut = title.scrollWidth > title.clientWidth + 1 || ts.textOverflow === 'ellipsis' && title.scrollWidth > title.clientWidth || tr.right > pr.right + 1;
  return { title: title.textContent.trim(), titleBox: r4(tr), titleLines: Math.round(tr.height / (parseFloat(ts.lineHeight) || tr.height)), pane: r4(pr), cut, overlaps, outside, parts: parts.length };
}

const seedPre = await seedBeforeLaunch(ws);
const { app, page, errors } = await launchApp(appRoot);
const mode = async (m) => { await cmd(page, 'settings.openAppearance'); await page.waitForTimeout(800); await page.evaluate((m) => Array.from(document.querySelectorAll(`[data-px-id="appearance.mode.${m}"]`)).find((e) => e.getClientRects().length)?.click(), m); await page.waitForTimeout(800); await page.keyboard.press('Escape'); await page.waitForTimeout(300); };
try {
  for (const id of ['parallx-community.flashcards', 'parallx-community.study']) await setToolEnabled(page, id, true);
  await page.waitForTimeout(3_000);
  await seedAfterLaunch(page, seedPre);
  for (const theme of ['dark', 'light']) {
    await mode(theme);
    for (const width of [1280, 820]) {
      await app.evaluate(({ BrowserWindow }, w) => { const win = BrowserWindow.getAllWindows()[0]; win.setContentSize(w, 900); }, width);
      await page.setViewportSize({ width, height: 900 }).catch(() => {});
      await page.waitForTimeout(800);
      for (const s of SCREENS) {
        await page.keyboard.press('Escape');
        const opened = await cmd(page, ...s.run);
        await page.waitForTimeout(1_800);
        const m = opened === true ? await page.evaluate(measure) : null;
        const file = path.join(shots, `${s.label.toLowerCase()}-${width}-${theme}.png`);
        const b64 = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')).catch(() => null);
        if (b64) await fs.writeFile(file, Buffer.from(b64, 'base64'));
        const vw = await page.evaluate(() => [innerWidth, devicePixelRatio]);
        const tag = `${s.label} ${width} ${theme}`;
        if (!m) { check(`${tag}: the header is on screen`, false, { opened }); continue; }
        check(`${tag}: the title "${m.title}" is not cut (window ${vw[0]} px, scale ${vw[1]})`, !m.cut, { titleBox: m.titleBox, pane: m.pane, lines: m.titleLines });
        check(`${tag}: nothing in the header overlaps (${m.parts} parts)`, m.overlaps.length === 0, m.overlaps);
        check(`${tag}: nothing in the header runs past the pane`, m.outside.length === 0, m.outside);
      }
    }
  }
} finally {
  await app.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.filter((e) => e.startsWith('pageerror')).length}`);
for (const e of errors.filter((e) => e.startsWith('pageerror')).slice(0, 5)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
