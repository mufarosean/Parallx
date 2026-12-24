// home-pdf-picture-probe.mjs — Home's feed shows a PDF by its first page; Help opens the AI User Guide.
//
// Boots the built app hidden with a new profile and a workspace holding one PDF and one text
// file, opens both as a person does (quick open), then reads Home's feed: the PDF's picture is
// an image of its page, the text file's is still its words on paper.
//
//   npm run probes -- home-pdf-picture
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot, openFile, tinyPdf } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
// No background indexing, suggestions or heartbeat: the probe is the only thing acting.
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
// Hidden is the default in test mode (electron/main.cjs). Never set PARALLX_SHOW_WINDOW without his word.

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, step = 250) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await wait(step); } }
/** Home's feed entries: each one's title and what its picture is. */
const entries = () => page.evaluate(() => Array.from(document.querySelectorAll('.home-entry')).filter((n) => n.getClientRects().length).map((n) => {
  const img = n.querySelector('img.home-thumb--image');
  const box = (img || n.querySelector('.home-thumb'))?.getBoundingClientRect();
  return { words: (n.innerText || '').replace(/\s+/g, ' ').slice(0, 80), image: img ? { jpeg: /^data:image\/jpeg;base64,/.test(img.src), bytes: img.src.length, drawnWide: img.naturalWidth, drawnTall: img.naturalHeight, loaded: img.complete && img.naturalWidth > 0 } : null, paper: !!n.querySelector('.home-thumb__sheet'), box: box ? { w: Math.round(box.width), h: Math.round(box.height) } : null };
}));

try {
  await fs.mkdir(path.join(workspace, 'Readings'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'Readings', 'mack-1994.pdf'), tinyPdf('Measuring the variability of chain ladder reserve estimates'));
  await fs.writeFile(path.join(workspace, 'Readings', 'notes.txt'), 'Chain ladder notes\n\nThe age-to-age factors are uncorrelated.');
  await launch();
  await openFile(page, 'mack-1994.pdf');
  await wait(2500);
  await openFile(page, 'notes.txt');
  await wait(1500);
  await run('home.open');
  const feed = await until(async () => { const e = await entries(); const pdf = e.find((x) => /mack-1994\.pdf/.test(x.words)); return pdf && pdf.image && pdf.image.loaded ? e : null; }, 25000);
  const all = feed || await entries();
  const pdf = all.find((x) => /mack-1994\.pdf/.test(x.words));
  const txt = all.find((x) => /notes\.txt/.test(x.words));
  await wait(800);
  await screenshot(app, page, path.join(shots, '1-home-pdf-picture.png'), { keepFocus: true }); await wait(300);
  await screenshot(app, page, path.join(shots, '1-home-pdf-picture.png'), { keepFocus: true });
  check('1. the PDF is in the feed with a picture of its first page: a drawn image, not the paper with an icon', !!pdf && !!pdf.image && pdf.image.jpeg && pdf.image.loaded && !pdf.paper, pdf || all);
  check('2. the picture is drawn at three times its box, for a sharp screen (288 wide), and holds a page, not a blank', !!pdf?.image && pdf.image.drawnWide === 288 && pdf.image.drawnTall > 300 && pdf.image.bytes > 2500, pdf?.image);
  check('3. it sits in the same box as every other picture of the feed', !!pdf?.box && !!txt?.box && pdf.box.w === txt.box.w && pdf.box.h === txt.box.h, { pdf: pdf?.box, txt: txt?.box });
  check('4. a text file is still its own words on paper', !!txt && txt.paper && !txt.image, txt);
  // The page itself is on the picture: its pixels are not one flat colour.
  const inked = await page.evaluate(async () => {
    const img = Array.from(document.querySelectorAll('.home-entry')).find((n) => /mack-1994\.pdf/.test(n.innerText || ''))?.querySelector('img.home-thumb--image');
    if (!img) return null;
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let dark = 0; let light = 0;
    for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; if (v < 300) dark++; else if (v > 700) light++; }
    return { dark, light, all: d.length / 4 };
  });
  check('5. the picture shows the page: white paper with its line of text in ink', !!inked && inked.dark > 20 && inked.light > inked.all * 0.8, inked);

  // ── Help's AI User Guide: a read-only tab, from the app's own folder ──
  // The editor's own tabs (the Open list in the sidebar names each tab too, and is not counted).
  const tabs = () => page.evaluate(() => Array.from(document.querySelectorAll('.editor-group [role="tab"]')).filter((n) => n.getClientRects().length && /AI User Guide/.test(n.textContent || '')).length);
  const helpBtn = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('[role="menuitem"], [role="button"], button')).find((n) => n.getClientRects().length && (n.textContent || '').trim() === 'Help'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (helpBtn) await page.mouse.click(helpBtn.x, helpBtn.y);
  const item = await until(() => page.evaluate(() => { const n = Array.from(document.querySelectorAll('[role="menuitem"]')).find((x) => x.getClientRects().length && /^AI User Guide/.test((x.textContent || '').trim())); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }), 5000);
  check('7. Help has AI User Guide', !!helpBtn && !!item, { helpBtn, item });
  if (item) await page.mouse.click(item.x, item.y); else await run('workbench.action.openAiUserGuide');
  const shown = await until(() => page.evaluate(() => { const h = Array.from(document.querySelectorAll('h1')).find((n) => n.getClientRects().length && /Parallx AI User Guide/.test(n.textContent || '')); return h ? { heading: h.textContent.trim(), editable: !!h.closest('[contenteditable="true"]'), dialog: !!Array.from(document.querySelectorAll('[role="dialog"]')).find((d) => d.getClientRects().length) } : null; }), 15000);
  await wait(600);
  await screenshot(app, page, path.join(shots, '2-ai-user-guide.png'), { keepFocus: true }); await wait(300);
  await screenshot(app, page, path.join(shots, '2-ai-user-guide.png'), { keepFocus: true });
  check('8. it opens the guide as a document in a tab named AI User Guide, with nothing asked (no dialog) and nothing to edit', !!shown && !shown.dialog && !shown.editable && (await tabs()) === 1, { shown, tabs: await tabs() });
  await run('home.open'); await wait(500);
  await run('workbench.action.openAiUserGuide'); await wait(1200);
  check('9. asked for again, the same tab comes back: there is one, not two', (await tabs()) === 1, await tabs());
  check('10. no error in the page', errors.length === 0, errors);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await screenshot(app, page, path.join(shots, 'stopped.png'), { keepFocus: true }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
