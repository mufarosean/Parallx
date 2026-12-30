// voice-page-probe.mjs — spoken words are written on a page, at its cursor, with a recording
// played into the microphone and the real listener.
//
// Needs the listener's models (LISTENER=folder with <sha256>.onnx files) and a WAV of speech (SPEECH, SAYS).
// Usage: npm run probes -- voice-page
import path from 'node:path';
import fs from 'node:fs/promises';
import { launchApp, setToolEnabled, cmd, screenshot, PROJECT_ROOT } from './scene.mjs';
import { auditWorkspace } from './audit-screens.mjs';

const { LISTENER, SPEECH, SAYS = 'I have a dream' } = process.env;
const shots = path.join(PROJECT_ROOT, 'test-results/voice-page-probe/shots'); await fs.mkdir(shots, { recursive: true });
const check = (name, ok, detail = '') => { console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? `  (${String(detail).replace(/\s+/g, ' ')})` : ''}`); if (!ok) process.exitCode = 1; };
if (!LISTENER || !SPEECH) { console.log('needs LISTENER and SPEECH'); process.exit(1); }
const { appRoot } = await auditWorkspace('voice-page');
const { app, page } = await launchApp(appRoot, { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${SPEECH}`], env: { PARALLX_MODELS_DIR: LISTENER } });
const text = () => page.evaluate(() => [...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent)?.innerText ?? '');
try {
  await setToolEnabled(page, 'parallx.voice', true);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool('canvas_create_page', { title: 'Spoken', markdown: 'My notes:\n\nThe end.' }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }); });
  await page.waitForTimeout(Number(process.env.WARM ?? 12_000));
  const line = page.locator('.canvas-tiptap-editor:visible p', { hasText: 'My notes' });
  await line.click(); await page.keyboard.press('End'); await page.keyboard.press('Control+Shift+Space');
  await page.waitForFunction(() => document.querySelector('.canvas-listening'), null, { timeout: 5_000 }).catch(() => {});
  check('the page shows that it is listening', await page.locator('.canvas-listening:visible').count() === 1);
  await page.waitForFunction(() => /My notes: \S+ \S+ \S+/.test([...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent)?.innerText ?? ''), null, { timeout: 40_000 }).catch(() => {});
  await page.waitForTimeout(6_000); await screenshot(app, page, path.join(shots, 'listening.png'));
  await page.keyboard.press('Control+Shift+Space');
  await page.waitForFunction(() => !document.querySelector('.canvas-listening'), null, { timeout: 45_000 }).catch(() => {}); // a slow machine is still writing the last words
  const said = await text(); console.log(`[voice] ${said.replace(/\n+/g, ' | ')}`);
  check('what was said is on the page, at the cursor, a space after what was there', said.includes('My notes: ') && said.toLowerCase().includes(SAYS.toLowerCase()) && said.trim().endsWith('The end.'), said);
  check('stopped, the mark is gone', await page.locator('.canvas-listening').count() === 0);
  check('the chat box was left alone', !(await page.locator('.parallx-chat-input-textarea').first().inputValue().catch(() => '')));
  await line.click(); await page.keyboard.press('End'); // the screenshot takes the keyboard away
  await page.keyboard.press('Control+Shift+Space'); await page.waitForFunction((n) => ([...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent)?.innerText.length ?? 0) > n + 8, said.length, { timeout: 30_000 }).catch(() => {});
  const more = await text(); await page.keyboard.press('Escape'); await page.waitForTimeout(1_000);
  check('Escape takes back only what was just said', more.length > said.length && await text() === said, `${more} -> ${await text()}`);
} catch (e) { check('the run', false, String(e.message).slice(0, 300)); }
await app.close().catch(() => {}); process.exit(process.exitCode ?? 0);
