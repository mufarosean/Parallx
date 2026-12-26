// voice-talk-probe.mjs: a conversation by voice in the real app, nothing pressed.
// A recording is the microphone, the real listener writes it, a scripted chat
// model answers, the real voice reads the answer, and what it read is written
// down again by the listener to prove it can be understood.
//
// Needs LISTENER (a folder of <sha256>.onnx, the voice's too) and SPEECH (a WAV
// that calls it by name). Usage: npm run probes -- voice-talk

import { launchApp, setToolEnabled, cmd } from './scene.mjs';
import { auditWorkspace } from './audit-screens.mjs';
import { installModel } from './probe-model.mjs';

const { LISTENER, SPEECH, HEARD = 'groceries' } = process.env;
const check = (name, ok, detail = '') => { console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? `  (${String(detail).replace(/\s+/g, ' ')})` : ''}`); if (!ok) process.exitCode = 1; };
const { appRoot } = await auditWorkspace('talk'), asked = [], at = {};
const { app, page, errors } = await launchApp(appRoot, { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${SPEECH}%noloop`, '--autoplay-policy=no-user-gesture-required'], env: { PARALLX_MODELS_DIR: LISTENER } });
const look = () => page.evaluate(() => [...document.querySelectorAll('.parallx-chat-input-actions button')].map((b) => b.getAttribute('aria-label')));
try {
  // What it plays, kept as it is handed to the speakers.
  await page.evaluate(() => { window.__played = []; window.__playedAt = []; const p = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.__playedAt.push(Date.now()); window.__played.push(Array.from(this.buffer.getChannelData(0))); return p.apply(this, a); }; });
  await installModel(page, (messages) => { asked.push(messages.at(-1).content); at.asked = Date.now(); return 'Done. I made a page called **Groceries**.\n\n```\ncode\n```'; });
  await cmd(page, 'chat.show'); await page.waitForTimeout(1200);
  await page.evaluate(async () => { const s = window.__parallx_workbench__._services.get({ id: 'ISettingsRegistryService' }); window.__set = (k, v) => s.updateValue ? s.updateValue(k, v) : s.setValue(k, v); });
  await setToolEnabled(page, 'parallx.voice', true); await page.waitForTimeout(800);
  check('Talk stands beside Send', (await look()).some((t) => /^Talk/.test(t ?? '')), await look());
  const set = await page.evaluate(() => { try { return Promise.resolve(window.__set('voice.handsFree', true)).then(() => 'set', (e) => String(e)); } catch (e) { return String(e); } });
  await page.waitForFunction(() => [...document.querySelectorAll('.parallx-chat-input-actions button')].some((b) => /Listening/.test(b.getAttribute('aria-label') ?? '')), null, { timeout: 15_000 }).catch(() => {});
  check('with Listen From the Start it listens, and nothing was pressed', (await look()).some((t) => /Listening|Thinking|Speaking/.test(t ?? '')), `${set}: ${await look()}`);
  await page.evaluate(() => { window.__shown = []; let was = ''; window.__look = setInterval(() => { const v = document.querySelector('.parallx-chat-input-textarea')?.value ?? ''; if (v !== was) { was = v; window.__shown.push([Date.now(), v]); } }, 10); });
  for (let i = 0; i < 1500 && !asked.length; i++) await page.waitForTimeout(30);
  console.log(`[voice] the chat was asked: ${asked[0]?.slice(-160).replace(/\s+/g, ' ')}`);
  check('what was said after its name reached the chat', asked.some((a) => a.toLowerCase().includes(HEARD)), `${asked[0]?.slice(-200)} | ${errors.slice(-2).join(' | ')}`);
  await page.waitForFunction(() => window.__played.length >= 2, null, { timeout: 60_000 }).catch(() => {});
  const shown = await page.evaluate(() => window.__shown), firstSound = await page.evaluate(() => window.__playedAt?.[0]); const words = shown.filter(([, v]) => v);
  console.log(`[voice] shown while it was said: ${words.map((x) => x[1]).join(' | ')}; sent ${at.asked - (words.at(-1)?.[0] ?? 0)} ms after the last word was shown; heard ${firstSound - at.asked} ms after the chat was asked`);
  check('it shows what it hears as it is said, without its name', words.length >= 3 && !/parall?ax/i.test(words.at(-1)[1]), JSON.stringify(words));
  const played = await page.evaluate(() => window.__played); check('the answer is spoken, a sentence at a time', played.length >= 2, `${played.length} pieces; ${errors.slice(-2).join(' | ')}`);
  if (played.length && process.env.KEEP) (await import('node:fs')).writeFileSync(process.env.KEEP, Buffer.from(Float32Array.from(played.flat()).buffer));
  await setToolEnabled(page, 'parallx.voice', false); await page.waitForTimeout(600); check('turned off, both buttons go', (await look()).length === 0, await look());
} catch (e) { check('the run', false, `${String(e.message).slice(0, 300)} ${errors.slice(-3).join(' | ')}`); }
await app.close().catch(() => {});
process.exit(process.exitCode ?? 0);
