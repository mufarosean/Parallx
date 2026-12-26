// voice-dictate-probe.mjs: spoken words land in the chat box, in the real app,
// with a recording played into the microphone and the real listener.
// Off, the button is gone; not set up, it asks before it fetches anything.
//
// Needs the listener's three models (LISTENER=folder with <sha256>.onnx files) and a
// WAV file of speech (SPEECH=file.wav, SAYS='words it must hold').
// Usage: npm run probes -- voice-dictate

import path from 'node:path';
import fs from 'node:fs/promises';
import { launchApp, setToolEnabled, cmd, screenshot, PROJECT_ROOT } from './scene.mjs';
import { auditWorkspace } from './audit-screens.mjs';
import { installModel } from './probe-model.mjs';

const { LISTENER, SPEECH, SAYS = 'I have a dream' } = process.env;
const shots = path.join(PROJECT_ROOT, 'test-results/voice-dictate-probe/shots'); await fs.mkdir(shots, { recursive: true });
const check = (name, ok, detail = '') => { console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? `  (${String(detail).replace(/\s+/g, ' ')})` : ''}`); if (!ok) process.exitCode = 1; };
const { appRoot } = await auditWorkspace('voice');
const { app, page, errors } = await launchApp(appRoot, { args: SPEECH ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${SPEECH}`] : [], env: { PARALLX_MODELS_DIR: LISTENER ?? path.join(appRoot, 'no-models') } });
const mic = page.locator('.parallx-chat-input-actions button').first(), box = page.locator('.parallx-chat-input-textarea').first();
try {
  await installModel(page, () => 'Understood.'); await cmd(page, 'chat.show'); await page.waitForTimeout(1500);
  check('turned off, the chat has no microphone', await mic.count() === 0);
  await setToolEnabled(page, 'parallx.voice', true); await page.waitForTimeout(1200);
  check('turned on, it stands beside Send', await mic.isVisible() && /Speak/.test(await mic.getAttribute('aria-label') ?? ''));
  await screenshot(app, page, path.join(shots, '1-idle.png'));
  if (!LISTENER) {
    await mic.click(); await page.waitForTimeout(700);
    check('not set up, it says what it would fetch and waits', /660 MB/.test(await page.evaluate(() => document.body.innerText)));
  } else {
    await box.fill('Note:'); await mic.click(); const t0 = Date.now();
    await page.waitForFunction(() => (document.querySelector('.parallx-chat-input-textarea')?.value.length ?? 0) > 12, null, { timeout: 40_000 });
    console.log(`[voice] first words after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${await box.inputValue()}`);
    await screenshot(app, page, path.join(shots, '2-listening.png'));
    check('while it listens the button says so', await mic.getAttribute('aria-pressed') === 'true' && /Stop/.test(await mic.getAttribute('aria-label') ?? ''));
    await page.waitForTimeout(6_000); const t1 = Date.now(); await mic.click(); await page.waitForFunction(() => /Speak/.test(document.querySelector('.parallx-chat-input-actions button')?.getAttribute('aria-label') ?? ''), null, { timeout: 40_000 });
    const said = await box.inputValue(); console.log(`[voice] written ${((Date.now() - t1) / 1000).toFixed(1)} s after the end: ${said}`);
    check('what was said is in the box, after what was there', said.startsWith('Note: ') && said.toLowerCase().includes(SAYS.toLowerCase()), said);
    await screenshot(app, page, path.join(shots, '3-written.png'));
    await box.fill('Keep me'); await mic.click(); await page.waitForTimeout(2_500); await page.keyboard.press('Escape'); await page.waitForTimeout(1_500);
    check('Escape stops it and puts back what was there', await box.inputValue() === 'Keep me' && await mic.getAttribute('aria-pressed') === 'false', await box.inputValue());
  }
  await setToolEnabled(page, 'parallx.voice', false); await page.waitForTimeout(700); check('turned off again, the button goes', await mic.count() === 0);
} catch (e) { check('the run', false, `${String(e.message).slice(0, 300)} ${errors.slice(-3).join(' | ')} box: ${await box.inputValue().catch(() => '')}`); await screenshot(app, page, path.join(shots, 'failed.png')).catch(() => {}); }
await app.close().catch(() => {});
process.exit(process.exitCode ?? 0);
