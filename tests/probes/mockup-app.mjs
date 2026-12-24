// mockup-app.mjs — a helper for mock-ups drawn inside the real app.
//
// A mock-up of a surface is the app itself with the option put into it: the
// script boots the built app hidden in a new profile, changes the page's own
// DOM (the app's classes and --px-* tokens, never a look-alike frame) and
// photographs it. Not a probe: nothing is checked. Used by the `mockups` skill.
//
//   import { boot } from './mockup-app.mjs';
//   const { app, page, run, shot, wait } = await boot(folder);
//   await page.evaluate(() => { /* put the option into the page */ });
//   await shot('1A');   // → <folder>/shots/1A.png
//
// The app's page refuses injected <script> tags; use page.evaluate.
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';
export const repo = path.resolve(import.meta.dirname, '../..');
export async function boot(rootArg, { args = [] } = {}) { // args: more switches, such as --force-device-scale-factor=2 for a sharp picture
  const root = path.resolve(rootArg);
  const appRoot = path.join(root, 'app'); const workspace = path.join(root, 'workspace'); const shots = path.join(root, 'shots');
  for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
  await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
  delete env.ELECTRON_RUN_AS_NODE; delete env.PARALLX_SHOW_WINDOW;
  const app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu', ...args], cwd: repo, env, timeout: 90000 });
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(2500);
  const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
  const shot = async (n) => { const f = path.join(shots, `${n}.png`); await screenshot(app, page, f, { keepFocus: true }); await wait(300); await screenshot(app, page, f, { keepFocus: true }); };
  const nav = async () => { const c = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => /activitybar.*canvas/i.test(n.getAttribute('data-px-id')) && n.getClientRects().length); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); if (c) await page.mouse.click(c.x, c.y); await wait(1200); };
  return { app, page, wait, run, shot, nav, shots };
}
