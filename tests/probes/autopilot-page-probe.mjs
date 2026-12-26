// autopilot-page-probe.mjs: Autopilot can read a page longer than the screen:
// its words are in what it reads, scrolling brings new ones, and the end is said.
// With a real model (LLAMA and GGUF, probe-model.mjs) it is also given the job he
// saw fail four times: read a page through and say what is wrong with it.
import path from 'node:path';
import { launchApp, setToolEnabled, cmd, screenshot, PROJECT_ROOT } from './scene.mjs';
import { auditWorkspace } from './audit-screens.mjs';
import { installModel, localModel } from './probe-model.mjs';
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${more}`}`); };
const { appRoot } = await auditWorkspace('autopilot-page'), { app, page } = await launchApp(appRoot);
try {
  await setToolEnabled(page, 'parallx.autopilot', true); await page.waitForTimeout(1500);
  await cmd(page, 'canvas.newPage'); await page.waitForTimeout(1200);
  await page.keyboard.type('Long Page'); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  for (let i = 1; i <= 24; i++) { await page.keyboard.type(`${i === 19 ? 'TODO fix this sentence before' : `Line ${i} talks about the letter ${String.fromCharCode(96 + i)}`}`); await page.keyboard.press('Enter'); }
  await page.waitForTimeout(500);
  const read = () => page.evaluate(() => { const c = window.__parallx_workbench__._services.get({ id: 'ICommandService' }); return c.executeCommand('autopilot.readScreen').then((r) => ({ text: r.text, areas: r.areas.map((a) => ({ id: a.id, name: a.name, more: a.more })) })); });
  const scroll = (target, text) => page.evaluate((s) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('autopilot.act', s), { action: 'scroll', target, text });
  let r = await read(); if (process.env.SHOW) console.log(r.text, JSON.stringify(r.areas));
  await scroll('A', 'top'); r = await read(); check('it reads the words at the top of the page', /Line 1 talks/.test(r.text), r.text.slice(0, 900));
  check('and not those out of sight', !/Line 24 talks/.test(r.text)); check('the page is the first area, and says there is more', /Area A .*Main page.*down/i.test(r.text), r.text.slice(-400));
  let seen = r.text, n = 0; while (n < 12 && /Area A [^\n]*down/.test(r.text)) { await scroll('A', 'down'); r = await read(); seen += r.text; n++; }
  check('going down it reads every line', Array.from({ length: 24 }, (_, i) => (i === 18 ? 'TODO fix' : `Line ${i + 1} talks`)).every((l) => seen.includes(l)));
  check('and is told when it has reached the end', /Area A [^\n]*the end/i.test(r.text), r.text.slice(-400));
  await screenshot(app, page, path.join(PROJECT_ROOT, 'test-results/autopilot-page.png'));
  const model = await localModel();
  if (model) {
    await installModel(page, model); await scroll('A', 'top'); await cmd(page, 'dashboard.open').catch(() => {}); await page.waitForTimeout(800); const from = Date.now();
    const out = await page.evaluate((job) => { const c = window.__parallx_workbench__._services.get({ id: 'ICommandService' }); const end = setTimeout(() => void c.executeCommand('autopilot.stop'), 400_000); return c.executeCommand('autopilot.doJob', job).then((x) => { clearTimeout(end); return x; }); }, 'Read-only visual inspection of a canvas page. Open the canvas page titled "Long Page", scroll through it from top to bottom, and tell me which line does not belong or looks unfinished. Do not edit anything.');
    console.log(`[page] ${Math.round((Date.now() - from) / 1000)}s, ${out.steps.length} steps. ${out.ok ? 'Done' : 'Not done'}: ${out.said}`); for (const [i, x] of out.steps.entries()) console.log(`   ${i + 1}. ${x.did} (${String(x.thought).slice(0, 110)}) → ${String(x.came).slice(0, 110)}`);
    check('a real model reads the page through and says what is wrong', out.ok && (/TODO|fix this/i.test(out.said) || (/\b19\b/.test(out.said) && !/talks/i.test(out.said))), out.said);
  }
} catch (e) { check('the probe ran', false, String(e.message).slice(0, 300)); }
await app.close(); console.log(`[probe] ${bad ? `${bad} failed` : 'all ok'}`); process.exit(bad ? 1 : 0);
