// chat-context-reuse-probe.mjs: the real app, hidden, with a stand-in for
// Ollama (no model is asked). Two things a local chat depends on:
//  1. the size: the context meter, the request and "Default" all name the
//     same number, and Default grows to a size that has fitted on the card;
//  2. the prompt: each message's prompt starts with the last one word for
//     word, so the engine need not read the chat again.
import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'parallx-ctxreuse-'));
const ws = path.join(root, 'ws'), appRoot = path.join(root, 'app'), cards = path.join(root, 'cards.json');
const memoryIndex = path.join(ws, '.parallx', 'memory', 'MEMORY.md');
for (const d of [path.dirname(memoryIndex), path.join(ws, 'Notes'), path.join(appRoot, 'data', 'chromium-cache')]) fs.mkdirSync(d, { recursive: true });
for (const t of ['chain ladder variance', 'credibility weights', 'growth curves', 'risk margins']) {
  fs.writeFileSync(path.join(ws, 'Notes', `${t}.md`), `# ${t}\n\n` + Array.from({ length: 12 }, (_, k) => `## ${t} part ${k}\n\nThe note on ${t} number ${k} says the estimate depends on ${t} and on reserve data.`).join('\n\n'));
}
fs.writeFileSync(memoryIndex, '# Memory\n\n- likes short answers\n');
fs.writeFileSync(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
fs.writeFileSync(cards, JSON.stringify([{ name: 'Test card', vramMiB: 32607, freeMiB: 1277, driver: '600' }]));

const problems = [];
const check = (name, ok, seen) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` :: ${JSON.stringify(seen)}`}`); if (!ok) problems.push(name); };

const MODEL = 'stand-in:latest', GB = 2 ** 30;
let loaded = 0;
const chats = [];
const vector = (text) => {
  const v = new Array(768).fill(0);
  for (const w of String(text).toLowerCase().match(/[a-z0-9]+/g) ?? []) { let h = 2166136261; for (const c of w) h = Math.imul(h ^ c.charCodeAt(0), 16777619); v[(h >>> 0) % 768]++; }
  const s = Math.hypot(...v) || 1;
  return v.map((x) => x / s);
};
async function ollama(route) {
  const rq = route.request(), p = new URL(rq.url()).pathname;
  const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  const details = { family: 'standin', families: ['standin'], parameter_size: '35B', quantization_level: 'Q4_K_M', format: 'gguf' };
  const tag = (name, size, d) => ({ name, model: name, modified_at: '2026-12-01T00:00:00Z', size, digest: name, details: d });
  if (p === '/api/version') return json({ version: '0.40.26' });
  if (p === '/api/tags') return json({ models: [tag(MODEL, 20e9, details), tag('nomic-embed-text:latest', 3e8, { family: 'nomic-bert', families: ['nomic-bert'] })] });
  if (p === '/api/ps') return json({ models: loaded ? [{ name: MODEL, model: MODEL, size: 22 * GB, size_vram: 22 * GB, context_length: loaded, details }] : [] });
  if (p === '/api/show') {
    return json(String(rq.postDataJSON().model).startsWith('nomic')
      ? { details: { family: 'nomic-bert' }, model_info: { 'nomic-bert.context_length': 2048 }, capabilities: ['embedding'] }
      : { details, model_info: { 'general.architecture': 'standin', 'standin.context_length': 1048576 }, capabilities: ['completion', 'tools', 'thinking'] });
  }
  if (p === '/api/embed') return json({ model: 'n', embeddings: [].concat(rq.postDataJSON().input).map(vector) });
  if (p === '/api/chat') {
    const b = rq.postDataJSON();
    chats.push(b); loaded = b.options?.num_ctx;
    const line = (o) => JSON.stringify({ model: MODEL, created_at: new Date().toISOString(), ...o }) + '\n';
    return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: line({ message: { role: 'assistant', content: 'Noted: it depends on the data.' }, done: false }) + line({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 5000, eval_count: 9 }) });
  }
  return route.abort('connectionrefused');
}

const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_HIDDEN_PROBE: '1', PARALLX_TEST_GPU_CARDS_FILE: cards, PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data', 'chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ args: ['.', '--mute-audio'], cwd: REPO, env });
try {
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, ollama);
  const page = await app.firstWindow();
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 60_000 });
  await page.waitForTimeout(5000);
  const command = (c) => page.evaluate((id) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id), c);
  await command('chat.show'); await page.waitForTimeout(1200);

  const say = async (text) => {
    const from = chats.length;
    const input = page.locator('.parallx-chat-input textarea').first();
    await input.click(); await input.fill(text); await page.keyboard.press('Enter');
    await page.waitForFunction((t) => window.__parallx_workbench__._services.get({ id: 'IChatService' }).getSessions().some((s) => !s.requestInProgress && s.messages.some((p) => p.request.text === t && p.response.isComplete)), text, { timeout: 30_000 });
    await page.waitForTimeout(1200); // the look at /api/ps after an answer
    return chats.slice(from).find((b) => b.messages.some((m) => String(m.content).endsWith(text)));
  };
  const chip = page.locator('.parallx-chat-engine-chip').first();
  const shown = async () => `${await chip.textContent()} | ${await chip.getAttribute('title')}`;
  /** The size slider, by keyboard: Home is Default, End the largest size offered. */
  const pick = async (key) => {
    await chip.click();
    await page.locator('.parallx-chat-engine-slider input').focus();
    await page.keyboard.press(key); await page.waitForTimeout(300);
    const says = await page.locator('.parallx-chat-engine-ctx').textContent();
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    return says;
  };

  // ── The prompt ──
  const bodies = [await say('What do my notes say about chain ladder variance?'), await say('And credibility weights?')];
  fs.appendFileSync(memoryIndex, '- sits the exam in autumn\n');
  bodies.push(await say('Now compare growth curves with risk margins.'), await say('What is common to all of them?'));
  for (let k = 1; k < bodies.length; k++) {
    const was = bodies[k - 1], now = bodies[k];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const differs = was.messages.findIndex((m, i) => !same(m, now.messages[i]));
    check(`message ${k + 1} starts with the whole prompt of message ${k}, tools included`, same(was.tools, now.tools) && differs === -1, { differs, of: was.messages.length, was: String(was.messages[differs]?.content).slice(0, 200), now: String(now.messages[differs]?.content).slice(0, 200) });
  }
  check('what was saved to memory in between reached the model', JSON.stringify(bodies[2].messages.slice(bodies[1].messages.length)).includes('sits the exam in autumn'), bodies[2].messages.at(-2));
  check('notes were found and sent, so there was something to keep', bodies[1].messages.some((m) => /Retrieved Context/.test(m.content)), bodies[1].messages.map((m) => m.role));

  // ── The size ──
  check('Default asks for 64K for a model never run', bodies[0].options.num_ctx === 65536, bodies[0].options);
  check('and the chip under the chat says 64K', / · 64K/.test(await shown()) && !/256K|1M/.test(await shown()), await shown());
  await pick('End');
  const big = await say('And with excess layers?');
  check('a picked 256K is what is asked for', big.options.num_ctx === 262144, big.options);
  await command('chat.newSession'); await page.waitForTimeout(1000);
  const says = await pick('Home');
  check('the slider names what Default is', /Model default \(256K\)/.test(says), says);
  loaded = 0;
  // The app looks at what is loaded every 30 seconds; until then it believes the last answer.
  await page.waitForTimeout(31_000);
  const later = await say('One more on risk margins please.');
  check('Default is now 256K, the size that fitted on the card', later.options.num_ctx === 262144, later.options);
  check('and the chip says so', / · 256K/.test(await shown()), await shown());
  const kept = JSON.stringify(JSON.parse(fs.readFileSync(path.join(appRoot, 'data', 'global-storage.json'), 'utf8')));
  check('and that is kept for the next start', /contextFits[^}]*stand-in:latest[^}]*262144/.test(kept), (kept.match(/chat\.contextFits.{0,120}/) ?? [])[0]);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
} finally {
  await app.close().catch(() => {});
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
process.exitCode = problems.length ? 1 : 0;
