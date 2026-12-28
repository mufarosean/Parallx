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
    check('not set up, it says what it would fetch and waits', /1322 MB/.test(await page.evaluate(() => document.body.innerText)));
  } else {
    await page.waitForTimeout(Number(process.env.WARM ?? 12_000)); // it loads its listener a little after it is turned on
    await box.fill('Note:');
    // What a person sees: every change of the box, and when.
    await page.evaluate(() => { const b = document.querySelector('.parallx-chat-input-textarea'), t0 = performance.now(); window.__seen = []; let was = b.value; window.__look = setInterval(() => { if (b.value !== was) { was = b.value; window.__seen.push([Math.round(performance.now() - t0), was]); } }, 10); });
    await mic.click(); await page.waitForTimeout(60); check('the button is lit at once', await mic.getAttribute('aria-pressed') === 'true');
    await page.waitForFunction(() => window.__seen.length > 2, null, { timeout: 40_000 });
    await screenshot(app, page, path.join(shots, '2-listening.png'));
    check('while it listens the button says so', /Stop/.test(await mic.getAttribute('aria-label') ?? ''));
    await page.waitForTimeout(Number(process.env.SPEAKS ?? 8_000)); const during = await box.inputValue(); await mic.click(); await page.waitForTimeout(80); check('stopped, the words are there and the button is free', /Speak/.test(await mic.getAttribute('aria-label') ?? '') && (await box.inputValue()).length > 40, await box.inputValue());
    await page.waitForTimeout(6_000); const seen = await page.evaluate(() => { clearInterval(window.__look); return window.__seen; }); const said = await box.inputValue();
    const live = seen.slice(1).filter(([t], i) => t - seen[i][0] < 3_000), gaps = live.map(([t], i) => t - (i ? live[i - 1][0] : seen[0][0])).sort((a, b) => a - b), grew = seen.slice(0, -1).filter(([, w], i) => i && w.startsWith(seen[i - 1][1])).length;
    console.log(`[voice] first words ${seen[0][0]} ms after the press; ${seen.length} changes, ${gaps[gaps.length >> 1]} ms between them (longest ${gaps.at(-1)}): ${said}`);
    // At a pause the careful listener gives what was just written its full stops and capitals; the words themselves only ever grow at the end.
    const bare = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').trim(), swapped = [...seen.map((x) => x[1]), said].findIndex((w, i, a) => i > 0 && !bare(w).startsWith(bare(a[i - 1])));
    check('no word is changed once it is written, during or after', swapped < 0, swapped > 0 ? `${seen[swapped - 1][1].slice(-90)} -> ${(seen[swapped]?.[1] ?? said).slice(-90)}` : '');
    const count = (t) => t.split(/\s+/).length, lost = seen.slice(1).filter(([, w], i) => count(w) < count(seen[i][1]) - 1).length;
    if (process.env.SENTENCES) { console.log(`[voice] still speaking: ${during}`); check('sentences end while it is still being said', (during.match(/[.?!](?=\s)/g) ?? []).length >= Number(process.env.SENTENCES), during); }
    check('words come a few at a time, and none are lost', seen.length > 12 && lost === 0 && grew > seen.length / 2, JSON.stringify(seen.map((x) => x[1].slice(-24))).slice(0, 700));
    check('what was said is in the box, after what was there', said.startsWith('Note: ') && said.toLowerCase().includes(SAYS.toLowerCase()), said);
    await screenshot(app, page, path.join(shots, '3-written.png'));
    await box.fill('Keep me'); await mic.click(); await page.waitForTimeout(2_500); await page.keyboard.press('Escape'); await page.waitForTimeout(1_500);
    check('Escape stops it and puts back what was there', await box.inputValue() === 'Keep me' && await mic.getAttribute('aria-pressed') === 'false', await box.inputValue());
  }
  await setToolEnabled(page, 'parallx.voice', false); await page.waitForTimeout(700); check('turned off again, the button goes', await mic.count() === 0);
} catch (e) { check('the run', false, `${String(e.message).slice(0, 300)} ${errors.slice(-3).join(' | ')} box: ${await box.inputValue().catch(() => '')}`); await screenshot(app, page, path.join(shots, 'failed.png')).catch(() => {}); }
await app.close().catch(() => {});
process.exit(process.exitCode ?? 0);
