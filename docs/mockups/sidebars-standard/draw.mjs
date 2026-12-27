// draw.mjs — draws the standard into the running app and photographs it.
//   xvfb-run -a node docs/mockups/sidebars-standard/draw.mjs <work folder> <looks: abc> <modes: dark,light>
import fs from 'node:fs/promises'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { boot, repo } from '../../../tests/probes/mockup-app.mjs'; import { TOOLS } from './content.mjs'; import { CSS, html, iconsUsed } from './parts.mjs';
const root = path.resolve(process.argv[2]), looks = (process.argv[3] ?? 'abc').split(''), modes = (process.argv[4] ?? 'dark').split(','), only = process.argv[5]?.split(','), whole = process.argv[6] === 'whole'; // whole: the column as it is, with the tool list and Open; else the tool's part alone, 760 high
await fs.rm(root, { recursive: true, force: true }); await fs.mkdir(path.join(root, 'app/ext'), { recursive: true });
for (const d of await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(repo, 'ext', d.name), path.join(root, 'app/ext', d.name)).catch(() => {});
const names = new Set(iconsUsed()); for (const t of Object.values(TOOLS)) for (const p of [...t.parts, ...(t.foot ?? [])]) { if (p.icon) names.add(p.icon); for (const m of p.marks ?? []) names.add(m); }
const ICONS = JSON.parse(execFileSync('node', [path.join(repo, '.claude/skills/mockups/icons.mjs'), ...[...names].filter((n) => n !== 'ai')], { encoding: 'utf8' }));
const { app, page, wait, run, shot, shots } = await boot(root, { args: ['--force-device-scale-factor=2'] });
await app.evaluate(({ BrowserWindow }, H) => { BrowserWindow.getAllWindows()[0].setSize(1440, H); }, whole ? 1180 : 1500); await wait(600);
await page.evaluate(async () => { const S = window.__parallx_workbench__._services; const en = S.get({ id: 'IToolEnablementService' }); for (const t of S.get({ id: 'IToolRegistryService' }).getAll()) { const id = t.description?.manifest?.id || t.manifest?.id || t.id; try { if (!en.isEnabled?.(id)) await en.setEnablement(id, true); } catch { /* fixed on */ } } }); await wait(8000);
await page.evaluate((css) => { const s = new CSSStyleSheet(); s.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }, CSS);
const boxes = {};
for (const mode of modes) {
  if (mode === 'light') { await run('settings.openAppearance'); await wait(1200); await page.click('[data-px-id="appearance.mode.light"]'); await wait(900); await page.keyboard.press('Escape'); await wait(500); }
  for (const look of looks) for (const [name, t] of Object.entries(TOOLS)) {
    if (only && !only.includes(name)) continue;
    const at = await page.evaluate((name) => { const n = [...document.querySelectorAll('.sidebar-tools [data-px-id^="activitybar."]')].find((n) => n.querySelector('.activity-bar-item-name')?.textContent.trim() === name); const r = n?.getBoundingClientRect(); return r?.height ? { x: r.x + 60, y: r.y + r.height / 2 } : null; }, name);
    if (at) { await page.mouse.click(at.x, at.y); await wait(900); await page.mouse.move(900, 900); await wait(200); } // the tool really opened, so it is the one lit
    const box = await page.evaluate(async ([name, markup, whole]) => {
      const content = document.querySelector('.sidebar-content'); content.querySelector(':scope > .sx')?.remove(); for (const e of content.children) if (!whole || e.matches('.sidebar-header, .sidebar-views')) e.style.display = 'none'; content.style.display = 'flex'; content.style.flexDirection = 'column'; const views = content.querySelector(':scope > .sidebar-views'); (views ?? content.lastElementChild).insertAdjacentHTML('afterend', markup); if (views) content.querySelector('.sx').style.order = getComputedStyle(views).order; if (!whole) { const x = content.querySelector('.sx'); x.style.flex = 'none'; x.style.height = '760px'; }
      const side = document.querySelector('[data-part-id="workbench.parts.sidebar"]').getBoundingClientRect(), sx = content.querySelector('.sx').getBoundingClientRect(); return { side: [side.x, side.y, side.width, side.height], sx: [sx.x, sx.y, sx.width, sx.height] };
    }, [name, html(name, t, look, ICONS), whole]); await wait(250);
    const id = `${look}-${mode}-${name.toLowerCase().replace(/\W+/g, '-')}`; boxes[id] = box; await shot(id);
  }
}
await fs.writeFile(path.join(root, 'boxes.json'), JSON.stringify(boxes)); await app.close(); console.log('drawn', Object.keys(boxes).length); process.exit(0);
