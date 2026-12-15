// @acceptance: The AI changes a Mini-App where it is (mini_app_list, mini_app_read, mini_app_update)
//
//   1  mini_app_list names the app on its page with its page and block ids.
//   2  mini_app_read gives its whole source.
//   3  mini_app_update asks him first (requires approval).
//   4  With the page open, the same block shows the new version: one block, not a second
//      one, and the value the app kept is still there.
//   5  With the page closed, the change is there when it is opened.
//   6  No page errors.
//
//   xvfb-run -a node tests/probes/mini-app-edit-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-edit-acceptance'));
const appRoot = path.join(root, 'app'); const workspace = path.join(root, 'workspace');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE; delete env.PARALLX_SHOW_WINDOW; // hidden, always

const version = (v) => `title: Gravity Sandbox
<p id="v">${v}</p><p id="k"></p>
<script>parallx.state.get().then(async (s) => { if (!s) { await parallx.state.set({ drops: 7 }); s = { drops: 7 }; } k.textContent = 'kept ' + s.drops; });</script>`;

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(' ')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }

let app;
try {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' }).hasCommand?.('canvas.newPageWithBlock')), 60000);
  await sleep(2500);
  const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
  const tool = (name, args) => page.evaluate(async ({ name, args }) => {
    const t = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool(name);
    if (!t) return { missing: true };
    const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
    return { content: r.content, isError: !!r.isError, approval: t.permissionLevel };
  }, { name, args });
  const blocks = () => page.locator('.canvas-toolblock[data-block-type="parallx.chat.app"]');
  const read = (sel) => blocks().first().frameLocator('iframe').locator(sel).textContent({ timeout: 4000 }).catch(() => null);

  const pageId = await cmd('canvas.newPageWithBlock', 'parallx.chat.app', { src: version('v1') }, 'Toys');
  await until(async () => (await read('#k')) === 'kept 7', 15000);
  await sleep(1500); // the kept value is saved with the page

  const list = await tool('mini_app_list', {});
  const ids = /pageId (\S+), blockId ([^)\s]+)\)/.exec(list.content ?? '');
  check('1 mini_app_list names the app on its page with its ids', /Gravity Sandbox on page "Toys"/.test(list.content ?? '') && ids?.[1] === pageId, list);
  const src = await tool('mini_app_read', { pageId: ids?.[1], blockId: ids?.[2] });
  check('2 mini_app_read gives its whole source', src.content === version('v1'), src);

  const upd = await tool('mini_app_update', { pageId: ids?.[1], blockId: ids?.[2], source: version('v2') });
  check('3 mini_app_update asks him first', upd.approval === 'requires-approval', upd.approval);
  await until(async () => (await read('#v')) === 'v2', 15000);
  const open = { count: await blocks().count(), v: await read('#v'), k: await read('#k'), said: upd.content };
  check('4 the open page shows the new version in the same block, with its kept value', !upd.isError && open.count === 1 && open.v === 'v2' && open.k === 'kept 7', open);

  await cmd('workbench.action.closeActiveEditor'); await until(async () => (await blocks().count()) === 0, 8000);
  const upd3 = await tool('mini_app_update', { pageId: ids?.[1], blockId: ids?.[2], source: version('v3') });
  await cmd('canvas.openPage', pageId);
  await until(async () => (await read('#v')) === 'v3', 15000);
  const closed = { count: await blocks().count(), v: await read('#v'), k: await read('#k'), said: upd3.content };
  check('5 with the page closed, the change is there when it opens', !upd3.isError && closed.count === 1 && closed.v === 'v3' && closed.k === 'kept 7', closed);
  check('6 no page errors', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally { await app?.close().catch(() => {}); }
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
