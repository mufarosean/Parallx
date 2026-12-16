// @acceptance: A Mini-App runs its own Python on his machine (Allow Python…, parallx.python.run)
//
//   1  Before he allows it, run rejects naming Allow Python…; the block offers Allow Python….
//   2  Allow Python… shows the app's Python; Allow keeps it.
//   3  The app's Python runs in the workspace's real environment with the app's
//      input and the app gets its reply (a sum and the Python version).
//   4  A part that fails rejects with its error (ZeroDivisionError).
//   5  Changed Python is asked about again and does not run until allowed.
//   6  No page errors.
//
//   xvfb-run -a node tests/probes/mini-app-python-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { openBlockList } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-python-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

const app = (op) => `title: Adder
<p id="r"></p><p id="e"></p>
<script type="text/python" data-name="add">
import sys
reply({"sum": sum(INPUT["xs"]) ${op}, "py": sys.version_info[0]})
</script>
<script type="text/python" data-name="boom">
1 / 0
</script>
<script>
parallx.python.run('add', { xs: [1, 2, 3, 4] }).then((v) => { r.textContent = 'sum ' + v.sum + ' py' + v.py; }, (err) => { r.textContent = 'refused: ' + err.message; });
parallx.python.run('boom', null).then(() => { e.textContent = 'no error'; }, (err) => { e.textContent = 'failed: ' + err.message; });
</script>`;

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(' ')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }

let electronApp;
try {
  electronApp = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  const page = await electronApp.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' }).hasCommand?.('canvas.newPageWithBlock')), 60000);
  await sleep(2500);
  const made = await page.evaluate(async () => {
    const py = window.__parallx_workbench__._services.get({ id: 'IPythonEnvService' });
    await py.setEnabled(true);
    return py.createEnv();
  });
  check('0 the workspace has a real Python environment', made?.ok === true, made);
  const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
  await cmd('canvas.newPageWithBlock', 'parallx.chat.app', { src: app('') }, 'Adder');
  const block = page.locator('.canvas-toolblock[data-block-type="parallx.chat.app"]').first();
  const read = (sel) => block.frameLocator('iframe').locator(sel).textContent({ timeout: 4000 }).catch(() => null);
  await until(async () => (await read('#r'))?.length > 0, 15000);
  const before = await read('#r');
  check('1 before he allows it, run says to use Allow Python…', /^refused: .*Allow Python…/.test(before ?? ''), before);
  await openBlockList(block); const allow = block.getByRole('button', { name: /Allow Python/ });
  check('1 the block offers Allow Python…', await allow.isVisible().catch(() => false), null);

  await allow.click();
  const dlg = page.locator('.px-dialog').filter({ visible: true }).last();
  await dlg.waitFor({ timeout: 5000 });
  const shown = await dlg.textContent();
  check('2 Allow Python… shows the app\'s Python, every part', shown.includes('reply({"sum": sum(INPUT["xs"])') && shown.includes('1 / 0'), shown.slice(0, 300));
  await dlg.getByRole('button', { name: 'Allow', exact: true }).click();
  await until(async () => (await read('#r'))?.startsWith('sum'), 30000);
  const ran = { r: await read('#r'), e: await read('#e') };
  check('3 the app\'s Python ran in the real environment and the app got its reply', ran.r === 'sum 10 py3', ran);
  await until(async () => (await read('#e'))?.startsWith('failed'), 15000);
  const failed = await read('#e');
  check('4 a failing part rejects with its error', /ZeroDivisionError/.test(failed ?? ''), failed);
  await openBlockList(block); await block.locator('.canvas-toolblock__panel button').first().waitFor();
  check('2 once allowed, the block no longer offers Allow Python…', !(await allow.isVisible().catch(() => false)), null);

  // Change the Python: it must be asked about again, and not run.
  await openBlockList(block); await block.getByRole('button', { name: 'Edit Source' }).click();
  const ta = block.locator('textarea');
  await ta.fill(app('+ 100'));
  await block.getByRole('button', { name: 'Done' }).click();
  await until(async () => (await read('#r'))?.length > 0 && !(await read('#r')).startsWith('sum 10'), 15000);
  const changed = await read('#r');
  await openBlockList(block);
  check('5 changed Python does not run until allowed again, and the block asks again', /^refused: .*Allow Python…/.test(changed ?? '') && await allow.isVisible().catch(() => false), changed);
  check('6 no page errors', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await electronApp?.close().catch(() => {});
}
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
