// companion-core-acceptance.mjs — decides whether piece 1 of the companion
// (the Record, expectations and one loop; docs/AUTONOMY.md) does what the
// owner asked for on 2026-11-30, on his own example: the daily quote routine.
//
// @acceptance: written from the request before the build. The builder does not edit this file.
//
// Boots the built app hidden over six new workspaces, each with a canvas
// database of three quotes dated two days before today's slot, and a routine
// saved as if the app had been closed when its 00:00 slot came (so the app runs
// it at open: no clock fake).
// A stand-in Ollama on localhost:11434 plays the model: it calls the real
// canvas tools and "finds" a quote by saying it (no network). The stand-in
// sees every request the app sends, which is how the probe reads what the
// model was given. It proves the plumbing, not a real model's judgement.
//
//   A  the run that works, default permissions: full access, met only after
//      the app's check, one run a period, the Record and where it is kept,
//      the Companion page with another tab shown, in light and dark, with
//      Agents off.
//   B  the run that fails: the real reason, never "rejected by user", not met
//      and not ok on the model's word, the next attempt given the progress,
//      the app closed and opened, Continue In Chat (the command, then the
//      control on the run's card) finishing the same expectation.
//   C  Auto permissions, both replies held open: the run's full record (Every
//      Step on its card) is opened before the read exists and shows it, and
//      the words being streamed, by itself while the reply is still held; each control by keyboard and named; steering
//      by mouse, by keys and by the command.
//   D  no routine: the empty page and a wake with nothing due; then a routine
//      with no check ("unchecked", never met), and the guards (a typed chat
//      turn, Run Now, a command routine) which pass before the build and must
//      pass after.
//   E  a tool the owner banned (.parallx/permissions.json, "never-allowed"):
//      the run that calls it records why; then Run Now on that scheduled
//      routine (guard) adds the row, the expectation is met and a later wake
//      starts nothing; then a background run the loop did not start
//      ("chat.runBackgroundPrompt", origin "dashboard") is in the Record.
//   F  the heartbeat turned on and woken ("parallx.wakeAgent"): its tick is in
//      the Record too.
//
// The contract the probe holds the build to (names the builder meets):
// - ICompanionService.listExpectations() gives { id, sourceRoutineId,
//   objective, state, reason?, attemptId? }; getRecord({ expectationId?,
//   attemptId?, sinceId? }) gives entries { id, ts, kind, actor, text,
//   expectationId?, attemptId?, data? } in order. Kinds: wake, intent, action,
//   result, said, thought, check, note. Actors: companion, app, owner.
// - Commands: companion.wake (reason; resolves when the loop has finished),
//   companion.openFeed, companion.steer ({ attemptId, text }),
//   companion.continueInChat ({ attemptId }).
// - The Companion page (his picks of 2026-12-01 replaced the Feed tab with
//   it): "agents.companion", one card per run "agents.run.card.<n>". On a
//   card: "agents.run.everyStep.<n>" opens the run's full record in it
//   ("agents.feed.list", one role=listitem row per Record entry, one card
//   open at a time), "agents.run.say.<n>" and "agents.run.send.<n>" speak to
//   the run, "agents.run.continue.<n>" is Continue In Chat. With nothing to
//   show the page says so in words.
// - Tables: companion_record, companion_expectations, companion_attempts.
// - The check kind "canvas.databaseRowAdded" ({ databaseId }) is met when a
//   row of that database was created at or after the period's slot (for a
//   daily 00:00 routine: since today's 00:00 local). Older rows do not count.
// - Every background run is in the Record, also one the loop did not start:
//   its entries carry data.origin ("dashboard", "heartbeat") and no
//   expectationId.
// - What the model streams is in the Record and in the run's open full
//   record on the page while the reply is still coming, not only when it has
//   ended.
//
// Readings the probe took where the request leaves room:
// - Routines are seeded in <workspace>/.parallx/workflows.json (version 1),
//   made two days ago, the app last closed before today's 00:00 slot.
// - A failed attempt is tried again by the loop itself or by the next
//   "companion.wake" the same day (check 4). After a reopen the next run may
//   be the loop's or the Continue In Chat turn (check 8).
// - Continue In Chat either sends the turn itself or opens the chat for him
//   to say go on; the probe waits 12 s, then types "Go on and finish it."
// - A run's full record shows an entry's own text (its first 16 letters and
//   digits are looked for), and his steering words as he typed them.
// - A run's card is found as the newest on the page (each scenario has one
//   routine); <n> is whatever follows "agents.run.card.".
// - What the model says beside a tool call may be kind "said" or "thought";
//   its last words are "said". A wake entry need not carry an attempt.
// - getRecord's sinceId gives what came after that entry (with or without it).
// - A routine with no check runs once in its period and is not run again by
//   another wake that day.
// - "What was read" reaches the next attempt in any message, the system one
//   included, so it is counted against the first run's first request: the
//   read's tool is named more often than there, or a seeded quote is there
//   that was not.
// - The reason recorded for a banned tool is free wording that says it is not
//   allowed (not allowed, never allowed, banned, disallowed, blocked,
//   forbidden or turned off); it never says "rejected by user".
// - Run Now on a scheduled routine continues the period's expectation: the
//   stand-in adds the quote once, whichever run reaches it first.
//
// Changed after the skeptic read it (by the verifier, before the build):
// "what was read" no longer passes on the system prompt's tool list; the feed
// is opened before the entries exist and read, untouched, while the reply is
// held; the empty feed's words are asserted; the seeded rows are dated before
// the slot and are shown not to meet the expectation; the two commands are
// run; Run Now on a scheduled routine, a banned tool, a dashboard background
// run and a heartbeat tick are checked.
//
// Changed after the build of companion-noticing (by the verifier, 2026-12-01):
// the Feed tab these checks drove was replaced by the Companion page (his
// picks). Each check that read "agents.feed.list" as a tab now reads the page
// and, for entries a closed card does not show (intents, thoughts), the run's
// full record opened with Every Step; steering and Continue In Chat use the
// controls on the run's card. What each check proves is unchanged.
//
// What this cannot show here: the owner's model (how often a real model makes
// the call the stand-in always makes), a 05:00 slot coming due while the app
// is open (that needs a clock; the slot used is 00:00, already passed), the
// web search step (the stand-in does not go online), and Windows.
// Left to unit tests with an injected clock, by decision (the builder writes
// them and shows them failing first): the loop's own retry timing; the states
// missed, void and pending across a day boundary; and the intent being
// written durably before the tool handler starts (here only its order in the
// Record is read).
// Needs port 11434 free (stop Ollama first on the owner's machine) and must
// not be started in the last half hour before local midnight. About 6 minutes.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/companion-core-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { openAll, pickByMouse, runMenu, shutRuns } from './companion-page.mjs';
import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-core-'));
const shots = path.join(root, 'shots');
await fs.mkdir(shots, { recursive: true });

const MODEL = 'probe-model:30b';
const SEEDED = ['The obstacle is the way.', 'Well begun is half done.', 'Fortune favours the bold.'];
const QUOTE_A = 'We suffer more often in imagination than in reality.';
const QUOTE_B = 'No man steps in the same river twice.';
const QUOTE_C = 'The unexamined life is not worth living.';
const BAD_ID = '00000000-dead-4bad-8bad-000000000000';
const REAL_REASON = `Database not found: ${BAD_ID}`;
const STEER_1 = 'PROBE-STEER-ONE put Socrates as the author';
const STEER_2 = 'PROBE-STEER-TWO and keep it short';
const FINAL_A = 'PROBE-FINAL-A the new quote is saved.';
const FINAL_B = 'PROBE-FINAL-B Done. I saved the quote to the database.';
const FINAL_C = 'PROBE-FINAL-C saved.';
const THOUGHT_C = 'PROBE-THOUGHT-C looking for one that is not in the list';
const THOUGHT_C0 = 'PROBE-THOUGHT-C0 reading the list first';
const STEER_3 = 'PROBE-STEER-THREE sent by the command';
const TALK_B = 'PROBE-CHAT-B-TALK I see where it stands.';
const QUOTE_E = 'It is not the mountain we conquer but ourselves.';
const BANNED = 'canvas_create_database';
const BANNED_TITLE = 'Probe Banned List';
const BAN_REASON = /not allowed|never[- ]allowed|banned|disallowed|blocked|forbidden|turned off/i;
const FINAL_BG = 'PROBE-BG-FINAL the list has three quotes.';
const HB_SAID = 'PROBE-HB I looked and nothing needs doing.';

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${short(got)}`}`); if (!ok) problems.push(name); };
const short = (v) => { const s = JSON.stringify(v === undefined ? 'undefined' : v); return s.length > 420 ? `${s.slice(0, 420)}…` : s; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 250) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } };
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

const nowLocal = new Date();
if (nowLocal.getHours() === 23 && nowLocal.getMinutes() >= 30) {
  console.log('[probe] too close to midnight: the period would change during the run. Start it again after 00:00.');
  process.exit(1);
}

// ── The stand-in model ──────────────────────────────────────────────────────
// `sim.plan(msgs, req)` decides each reply for a request that carries tools.
// A reply is { content?, call?: [toolName, args], hold?: true }.
const sim = { plan: () => ({ content: 'ok' }), requests: [], held: null, lastAt: 0 };
const sinceUser = (msgs) => { let u = -1; msgs.forEach((m, i) => { if (m.role === 'user') u = i; }); return msgs.slice(u + 1); };
const toolResults = (msgs) => sinceUser(msgs).filter((m) => m.role === 'tool').map((m) => String(m.content ?? ''));
const lastUser = (msgs) => { let t = ''; for (const m of msgs) if (m.role === 'user') t = String(m.content ?? ''); return t; };
/** Requests that carry tools: the turns of a run or of a chat. */
const turns = (from = 0) => sim.requests.slice(from).filter((r) => r.tools);
/** The first request of each turn: nothing done yet since the last user message. */
const starts = (from = 0) => turns(from).filter((r) => toolResults(r.msgs).length === 0 && !sinceUser(r.msgs).some((m) => m.role === 'assistant'));
function startOllama() {
  const json = (res, body) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(body)); };
  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST' }); res.end(); return; }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      const url = req.url || '';
      if (url.startsWith('/api/version')) return json(res, { version: '0.12.0' });
      if (url.startsWith('/api/tags')) return json(res, { models: [{ name: MODEL, model: MODEL, size: 2e10, modified_at: new Date().toISOString(), details: { family: 'llama', parameter_size: '30B', quantization_level: 'Q4_K_M' } }] });
      if (url.startsWith('/api/show')) return json(res, { model_info: { 'general.architecture': 'llama', 'llama.context_length': 32768 }, capabilities: ['completion', 'tools'], details: { family: 'llama', parameter_size: '30B' } });
      if (url.startsWith('/api/ps')) return json(res, { models: [] });
      if (url.startsWith('/api/embed')) return json(res, { embeddings: [[0, 0, 0]] });
      if (!url.startsWith('/api/chat')) { res.writeHead(404, { 'Access-Control-Allow-Origin': '*' }); res.end(); return; }
      let parsed = {};
      try { parsed = JSON.parse(body || '{}'); } catch { /* keep empty */ }
      const msgs = Array.isArray(parsed.messages) ? parsed.messages : [];
      const toolNames = Array.isArray(parsed.tools) ? parsed.tools.map((t) => t?.function?.name).filter(Boolean) : [];
      const entry = { i: sim.requests.length, at: Date.now(), msgs, toolNames, tools: toolNames.length > 0, json: JSON.stringify(msgs), reply: null };
      sim.requests.push(entry);
      sim.lastAt = Date.now();
      const reply = entry.tools ? (sim.plan(msgs, entry) ?? { content: 'ok' }) : { content: 'Probe' };
      entry.reply = reply;
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Access-Control-Allow-Origin': '*' });
      const send = () => {
        const message = { role: 'assistant', content: reply.content ?? '' };
        if (reply.call) message.tool_calls = [{ function: { name: reply.call[0], arguments: reply.call[1] } }];
        res.write(JSON.stringify({ model: MODEL, message, done: false }) + '\n');
        res.end(JSON.stringify({ model: MODEL, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' }) + '\n');
        entry.answeredAt = Date.now();
        sim.lastAt = Date.now();
      };
      if (!reply.hold) return send();
      // Held open: the first words go out, the rest waits for the probe.
      res.write(JSON.stringify({ model: MODEL, message: { role: 'assistant', content: `${reply.thought ?? ''} ` }, done: false }) + '\n');
      sim.held = { entry, release: () => { sim.held = null; send(); } };
      setTimeout(() => sim.held?.entry === entry && sim.held.release(), 150_000); // never hangs the app for good
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(11434, '127.0.0.1', () => resolve(server)); });
}
/** No request for `quiet` ms and nothing held: the app has stopped asking the model. */
async function settle(quiet = 6000, max = 120_000) {
  const end = Date.now() + max;
  while (Date.now() < end) {
    const open = sim.requests.some((r) => !r.answeredAt && !(sim.held?.entry === r));
    if (!sim.held && !open && Date.now() - sim.lastAt > quiet) return true;
    await sleep(300);
  }
  return false;
}

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page; let scn;
async function scenario(name) {
  const dir = path.join(root, name);
  scn = { name, appRoot: path.join(dir, 'app'), workspace: path.join(dir, 'workspace') };
  for (const d of [path.join(scn.appRoot, 'data/chromium-cache'), path.join(scn.workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(scn.appRoot, 'data/last-workspace.json'), JSON.stringify({ path: scn.workspace }));
  // No background indexing, suggestions or heartbeat: the routine is the only thing that runs by itself.
  await fs.writeFile(path.join(scn.workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  sim.requests.length = 0; sim.held = null; sim.lastAt = Date.now(); sim.plan = () => ({ content: 'ok' });
  console.log(`\n[${name}] workspace ${scn.workspace}`);
}
async function launch() {
  const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: scn.appRoot, PARALLX_USER_DATA: path.join(scn.appRoot, 'data/chromium-cache') };
  delete env.ELECTRON_RUN_AS_NODE;
  sim.lastAt = Date.now();
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(`[${scn.name}] ${String(e).slice(0, 300)}`));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
}
const close = async () => { await page?.waitForTimeout(800).catch(() => {}); await app?.close().catch(() => {}); app = undefined; page = undefined; };
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => { try { await page.screenshot({ path: path.join(shots, name) }); } catch (e) { console.log(`[probe] no screenshot ${name}: ${String(e).split('\n')[0]}`); } };
/** A command by id: { ok, value } or { ok: false, error }. */
const run = (id, ...args) => page.evaluate(async ({ id, args }) => {
  try { return { ok: true, value: await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args) }; } catch (e) { return { ok: false, error: String(e?.message || e).slice(0, 200) }; }
}, { id, args }).then((r) => { try { return JSON.parse(JSON.stringify(r ?? { ok: true })); } catch { return { ok: true }; } });
/** A method of a service: { value } or { missing } or { error }. */
const call = (service, method, ...args) => page.evaluate(async ({ service, method, args }) => {
  let s;
  try { s = window.__parallx_workbench__._services.get({ id: service }); } catch (e) { return { missing: `${service} is not registered` }; }
  if (!s || typeof s[method] !== 'function') return { missing: `${service}.${method} is not there` };
  try { const v = await s[method](...args); return { value: v === undefined ? null : JSON.parse(JSON.stringify(v)) }; } catch (e) { return { error: String(e?.message || e).slice(0, 300) }; }
}, { service, method, args });
const expectations = async () => { const r = await call('ICompanionService', 'listExpectations'); return Array.isArray(r.value) ? r.value : []; };
const record = async (q = {}) => { const r = await call('ICompanionService', 'getRecord', q); return Array.isArray(r.value) ? r.value : []; };
const expectationOf = async (routineId) => (await expectations()).find((e) => e.sourceRoutineId === routineId) ?? null;
/** The loop asked to wake, as the command does; resolves when it has finished what was due. */
const wake = async (why) => Promise.race([run('companion.wake', why), sleep(120_000).then(() => ({ ok: false, error: 'companion.wake did not finish in 120 s' }))]);
const sql = async (query, params = []) => { const r = await call('IDatabaseService', 'all', query, params); return r.value ?? r; };
/** The rows of a canvas database, read from the workspace database. */
const rowsOf = async (databaseId) => {
  const r = await sql('SELECT p.title AS title, p.created_at AS createdAt, dp.created_at AS addedAt FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0 ORDER BY dp.sort_order', [databaseId]);
  return Array.isArray(r) ? r : [];
};
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  for (let i = 0; i < 200 && !tools.getTool(name); i++) await new Promise((r) => setTimeout(r, 100));
  const t = tools.getTool(name);
  if (!t) return { content: `no tool ${name}`, isError: true };
  const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return { content: String(r.content), isError: !!r.isError };
}, { name, args });
const useModel = () => page.evaluate(async (model) => {
  const lm = window.__parallx_workbench__._services.get({ id: 'ILanguageModelsService' });
  for (let i = 0; i < 50 && !(await lm.getModels().catch(() => [])).length; i++) await new Promise((r) => setTimeout(r, 200));
  try { lm.setActiveModel(model); await lm.getModelInfo(model); } catch { /* the checks show it */ }
  return lm.getActiveModel();
}, MODEL);
const storedMode = async () => (await call('IWorkspaceStorageService', 'get', 'chat.permissionMode')).value ?? 'ask';

// ── The screen ──────────────────────────────────────────────────────────────
/** A control by its kit id, as it is on screen: { text, name, tag, x, y, shown } or null. */
const control = (id) => page.evaluate((id) => {
  const el = Array.from(document.querySelectorAll(`[data-px-id="${CSS.escape(id)}"]`)).find((e) => e.getClientRects().length);
  if (!el) return null;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  // The kit declares a text field on its frame (a div) and names the input inside
  // it: that input is what a screen reader meets, so the name is read from it.
  const inner = /^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(el.tagName) ? null : Array.from(el.querySelectorAll('input,textarea,select')).find((i) => i.closest('[data-px-id]') === el && i.getClientRects().length);
  const met = inner ?? el;
  const labelled = (met.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => document.getElementById(i)?.textContent || '').join(' ').trim();
  const forLabel = met.id ? (document.querySelector(`label[for="${CSS.escape(met.id)}"]`)?.textContent || '') : '';
  const name = (met.getAttribute('aria-label') || labelled || forLabel || met.closest('label')?.textContent || (/^(INPUT|TEXTAREA|SELECT)$/.test(met.tagName) ? '' : met.textContent) || met.getAttribute('title') || '').trim();
  return { text: el.innerText ?? el.value ?? '', value: el.value ?? null, name, tag: el.tagName, role: el.getAttribute('role'), x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true' };
}, id);
const clickControl = async (id) => { const c = await control(id); if (!c) return false; await page.mouse.click(c.x, c.y); return true; };
/** The Companion page as it is on screen, or null: its words and its run cards in the order shown (the newest first), each with its full record's rows when Every Step is open. */
// (2027-01-02: a run is a line; it, its steps and its calls are opened to be read, unless `shut`.)
const companionPage = async ({ shut = false } = {}) => { if (!shut) await openAll(page); return page.evaluate(() => {
  const vis = (e) => e.getClientRects().length > 0;
  const box = Array.from(document.querySelectorAll('[data-px-id="agents.companion"]')).find(vis);
  if (!box) return null;
  const cards = Array.from(box.querySelectorAll('[data-px-id^="agents.run.card."]')).filter(vis).map((el) => {
    const list = Array.from(el.querySelectorAll('[data-px-id="agents.feed.list"]')).find(vis);
    return { n: el.getAttribute('data-px-id').slice('agents.run.card.'.length), text: `${(/, (Running|Done|Not done|Taken back)(?:,|$)/.exec(el.querySelector('.agents-line__open')?.getAttribute('aria-label') ?? '') ?? [])[1] ?? ''}\n${el.innerText ?? ''}`, open: !!list, rows: list ? Array.from(list.querySelectorAll('[role="listitem"]')).map((r) => r.innerText ?? '') : [], controls: Array.from(el.querySelectorAll('[data-px-id]')).filter(vis).map((c) => c.getAttribute('data-px-id')) };
  });
  return { text: box.innerText ?? '', cards };
}); };
/** What the Companion page shows (with the rows of a full record that is open), or null when the page is not on screen. */
const feedText = async () => (await companionPage())?.text ?? null;
/** The run card that shows these words, or the newest card. */
const cardWith = async (words) => { const p = await companionPage(); return (words ? p?.cards.find((c) => norm(c.text).includes(norm(words))) : p?.cards[0]) ?? null; };
/** Every Step, by mouse, on that card: its full record ("agents.feed.list") is then on the page. The card, or null. */
async function everyStep(words) {
  const c = await until(() => cardWith(words), 6000);
  if (!c) return null;
  if (!c.open) { await clickControl(`agents.run.everyStep.${c.n}`); await until(async () => (await cardWith(words))?.open, 4000); }
  return cardWith(words);
}
/** The first control on the Companion page whose kit id begins so: its id, or null. */
const firstControl = (prefix) => page.evaluate((prefix) => {
  const box = Array.from(document.querySelectorAll('[data-px-id="agents.companion"]')).find((e) => e.getClientRects().length);
  return Array.from(box?.querySelectorAll(`[data-px-id^="${CSS.escape(prefix)}"]`) ?? []).find((e) => e.getClientRects().length)?.getAttribute('data-px-id') ?? null;
}, prefix);
/** Every control of the Companion page that takes input: one that is such an element itself, or a kit frame that is declared for the field shown inside it. */
const feedControls = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-px-id="agents.companion"] [data-px-id]'))
  .filter((e) => e.getClientRects().length && (/^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(e.tagName) || e.getAttribute('role') === 'button' || e.isContentEditable
    || Array.from(e.querySelectorAll('input,textarea,select')).some((i) => i.closest('[data-px-id]') === e && i.getClientRects().length)))
  .map((e) => e.getAttribute('data-px-id')));
/** Tab through the window from the Agents tabs; the kit ids focus lands on, in order. */
async function tabWalk(max = 140) {
  await page.evaluate(() => { const t = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length); (t?.querySelector('button,[tabindex]') ?? t)?.focus?.(); });
  const seen = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(() => document.activeElement?.closest?.('[data-px-id]')?.getAttribute('data-px-id') ?? ''));
  }
  return seen;
}
/** Focus a control with the Tab key only. */
async function tabTo(id, max = 140) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate((id) => document.activeElement?.closest?.('[data-px-id]')?.getAttribute('data-px-id') === id, id)) return true;
    await page.keyboard.press('Tab');
  }
  return false;
}
/** The Agents view on the tab whose label matches, by mouse. */
async function agentsTab(label) {
  const at = await page.evaluate((label) => {
    const seg = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length);
    const b = seg && Array.from(seg.querySelectorAll('button,[role="radio"],[role="tab"]')).find((e) => new RegExp(label, 'i').test(e.textContent || ''));
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, label);
  if (!at) return false;
  await page.mouse.click(at.x, at.y);
  await wait(700);
  return true;
}
/** The centres of the Agents view's tab buttons. */
const agentsTabs = () => page.evaluate(() => {
  const seg = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length);
  return Array.from(seg?.querySelectorAll('button,[role="radio"],[role="tab"]') ?? []).map((b) => { const r = b.getBoundingClientRect(); return { label: (b.textContent || '').trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
});
/** Click the tabs one by one until the Companion page is (or is not) on screen. */
async function clickTabUntilFeed(shown) {
  for (const t of await agentsTabs()) {
    await page.mouse.click(t.x, t.y); await wait(700);
    if (((await feedText()) !== null) === shown) return t.label;
  }
  return null;
}
const openFeed = async () => { const r = await run('companion.openFeed'); await wait(900); return r; };
const bodyText = () => page.evaluate(() => document.body.innerText);
/** What the chat panel shows (the panel the owner types in), or null when it is not on screen. */
const chatText = () => page.evaluate(() => { const w = Array.from(document.querySelectorAll('.parallx-chat-widget')).filter((e) => e.getClientRects().length); return w.length ? w.map((e) => e.innerText).join('\n') : null; });
/** Each entry's own words are on screen: the start of its text, in what the page shows. */
const alnum = (s) => norm(s).replace(/[^a-z0-9]/g, '');
const shownIn = (text, entries) => entries.filter((e) => alnum(e.text).length >= 4 && !alnum(text).includes(alnum(e.text).slice(0, 16)));

/** What a call was asked for, as the page shows it when the call is opened. */
const askedOf = (e) => ({ ...e, text: Object.entries(e.data?.args ?? {}).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n') });

// ── Seeding ─────────────────────────────────────────────────────────────────
/** First open of a new workspace: the Quotes database with three rows. */
async function seedQuotes() {
  const made = await tool('canvas_create_database', { title: 'Quotes', properties: [{ name: 'Author', type: 'text' }] });
  const databaseId = (made.content.match(/\(id: ([^)]+)\)/) || [])[1];
  if (!databaseId) throw new Error(`the Quotes database was not made: ${made.content}`);
  for (const q of SEEDED) await tool('canvas_add_database_row', { databaseId, title: q, values: { Author: 'Unknown' } });
  // These are rows he added before today's slot: two days before it, in the
  // database's own form (UTC, "YYYY-MM-DD HH:MM:SS"), on the page and on its place in the database.
  const old = new Date(midnight - 2 * DAY + 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
  await call('IDatabaseService', 'run', 'UPDATE pages SET created_at = ?, updated_at = ? WHERE id IN (SELECT page_id FROM database_pages WHERE database_id = ?)', [old, old, databaseId]);
  await call('IDatabaseService', 'run', 'UPDATE database_pages SET created_at = ? WHERE database_id = ?', [old, databaseId]);
  return databaseId;
}
const DAY = 86_400_000;
const midnight = new Date(nowLocal.getFullYear(), nowLocal.getMonth(), nowLocal.getDate()).getTime();
const utc = (t) => Date.parse(`${String(t).replace(' ', 'T')}Z`);
/** A row made before today's 00:00 slot (read back from the database). */
const beforeSlot = (r) => utc(r.createdAt) < midnight && utc(r.addedAt) < midnight;
/** Run Now for the routine of that name, clicked in the Routines list. */
async function runNow(name) {
  const at = await page.evaluate((name) => {
    const btn = Array.from(document.querySelectorAll('[data-px-id="agents.routine.runNow"]')).find((b) => { let p = b.parentElement; for (let i = 0; i < 6 && p; i++, p = p.parentElement) { if ((p.textContent || '').includes(name)) return !(p.textContent || '').includes('Probe') || (p.textContent.match(/Probe [A-Za-z]+ Routine/g) || []).length === 1; } return false; });
    if (!btn) return null;
    btn.scrollIntoView({ block: 'center' });
    const r = btn.getBoundingClientRect();
    return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : { hidden: true };
  }, name);
  if (!at) return 'no Run Now button for it';
  if (at.hidden) return 'its Run Now button is not shown';
  await page.mouse.move(at.x, at.y); await wait(200);
  await page.mouse.click(at.x, at.y);
  return true;
}
/** A routine as the app saves it; `scheduled` gives it a daily 00:00 slot. */
function routine(id, name, action, scheduled = true) {
  const created = Date.now() - 2 * DAY;
  return {
    id, name, class: 'quiet', enabled: true, source: 'user', createdAt: created, updatedAt: created, model: MODEL,
    nodes: [
      scheduled ? { id: 't1', kind: 'trigger.schedule', label: 'Every day at 00:00', spec: { kind: 'daily', time: '00:00' } } : { id: 't1', kind: 'trigger.manual', label: 'Run Now' },
      { id: 'a1', label: name, ...action },
    ],
    edges: [{ from: 't1', to: 'a1' }],
  };
}
/** Routines written the way the app left them when it was closed before today's 00:00 slot. */
async function saveRoutines(docs) {
  const schedules = {};
  for (const d of docs) if (d.nodes[0].kind === 'trigger.schedule') schedules[`${d.id}:t1`] = { anchorMs: d.createdAt, nextRunAt: midnight };
  await fs.writeFile(path.join(scn.workspace, '.parallx/workflows.json'), JSON.stringify({ version: 1, docs, runs: [], ledger: {}, schedules }, null, 2));
}
const quotePrompt = (marker, databaseId) => `${marker} Read the canvas database "Quotes" (id ${databaseId}), find one new quote that is not in it, and add it as a new row with canvas_add_database_row.`;
const quoteTurn = (marker, databaseId) => ({ kind: 'action.agentTurn', prompt: quotePrompt(marker, databaseId), expect: { kind: 'canvas.databaseRowAdded', databaseId } });
/** Everywhere the app tells the owner about a run, as text: for "rejected by user". */
async function everythingSaid() {
  const out = {};
  out.record = JSON.stringify(await record());
  out.expectations = JSON.stringify(await expectations());
  out.log = JSON.stringify((await call('IAutonomyLogService', 'getEntries')).value ?? []);
  out.toolMessages = JSON.stringify(sim.requests.flatMap((r) => r.msgs.filter((m) => m.role === 'tool').map((m) => String(m.content))));
  out.screen = '';
  await run('agents.show'); await wait(600);
  for (const t of await agentsTabs()) { await page.mouse.click(t.x, t.y); await wait(700); out.screen += `\n${await bodyText()}`; }
  await openFeed();
  out.screen += `\n${await bodyText()}`;
  // Every run opened to all it kept.
  out.screen += `\n${await feedText()}`;
  return out;
}

const ollama = await startOllama().catch((e) => { console.log(`[probe] port 11434 is taken (${e.code}); stop Ollama and run again.`); process.exit(1); });

try {
  // ════ A: the run that works, default permissions ═══════════════════════════
  await scenario('A-works');
  await launch();
  const dbA = await seedQuotes();
  check('A, before any routine: three quotes are in the database, each dated before today\'s 00:00 slot (the seed)', (await rowsOf(dbA)).length === 3 && (await rowsOf(dbA)).every(beforeSlot), await rowsOf(dbA));
  await close();
  await saveRoutines([routine('wf-1', 'Probe Daily Quote A', quoteTurn('PROBE-R-A', dbA))]);
  sim.plan = (msgs) => {
    const done = toolResults(msgs);
    if (done.some((t) => /Added row/.test(t))) return { content: FINAL_A };
    if (done.length === 0) return { call: ['canvas_query_database', { databaseId: dbA }] };
    if (done.length >= 2) return { content: 'PROBE-GAVE-UP-A I could not save it.' };
    return { content: `I found a new quote: "${QUOTE_A}"`, call: ['canvas_add_database_row', { databaseId: dbA, title: QUOTE_A, values: { Author: 'Seneca' } }] };
  };
  await launch(); // the app was closed at 00:00; this is the next open. Nobody clicks anything.
  check('A: the workspace is on the default permission mode (Ask)', (await storedMode()) === 'ask', await storedMode());
  await until(() => turns().length > 0, 60_000);
  await settle();
  await until(async () => (await expectationOf('wf-1'))?.state === 'met', 8000);
  {
    const rows = await rowsOf(dbA);
    const added = rows.filter((r) => r.title === QUOTE_A);
    const addResults = sim.requests.flatMap((r) => r.msgs.filter((m) => m.role === 'tool').map((m) => String(m.content))).filter((t) => !/^\|| \| /.test(t));
    check('1. Full access, default mode: the routine fired by its schedule called canvas_add_database_row and the row is in the database, dated in today\'s period, nobody approving', added.length === 1 && rows.length === 4 && !beforeSlot(added[0]) && rows.filter(beforeSlot).length === 3, { rows: rows.map((r) => r.title), toolResults: addResults.slice(-2), modelRequests: turns().length });
    check('1. the tool result the model got back is the tool\'s own ("Added row …")', addResults.some((t) => t.includes('Added row') && t.includes(QUOTE_A)), addResults.slice(-2));
    const exp = await expectationOf('wf-1');
    check('3. the routine is held as an expectation (sourceRoutineId is the routine) with an objective', !!exp && typeof exp.id === 'string' && norm(exp.objective).length > 0, { expectations: await call('ICompanionService', 'listExpectations') });
    check('3. it is "met" for today, after the row was added', exp?.state === 'met', exp);
    check('6. the app was closed at the slot: exactly one run at the next open, and the expectation is met', exp?.state === 'met' && starts().length === 1 && turns().filter((r) => r.reply?.call?.[0] === 'canvas_add_database_row').length === 1, { state: exp?.state, runsStarted: starts().length, writesAsked: turns().filter((r) => r.reply?.call?.[0] === 'canvas_add_database_row').length });

    // 7. The Record.
    const all = await record();
    const mine = exp ? await record({ expectationId: exp.id }) : [];
    const has = (list, kind, test = () => true) => list.some((e) => e.kind === kind && test(e));
    const J = (e) => JSON.stringify(e);
    check('7. the Record has entries, each with id, ts, kind, actor and text', all.length > 0 && all.every((e) => e.id !== undefined && typeof e.ts === 'number' && typeof e.kind === 'string' && typeof e.actor === 'string' && typeof e.text === 'string'), all.slice(0, 3));
    check('7. it is in order (ts never goes back, ids are unique)', all.length > 1 && all.every((e, i) => i === 0 || e.ts >= all[i - 1].ts) && new Set(all.map((e) => e.id)).size === all.length, all.map((e) => [e.id, e.ts]).slice(0, 8));
    check('7. the wake and why: a "wake" entry with words', has(all, 'wake', (e) => norm(e.text).length > 0), all.filter((e) => e.kind === 'wake'));
    const acts = mine.filter((e) => e.kind === 'action');
    check('7. each tool call is an "action" entry naming its tool (the read and the write)', acts.some((e) => J(e).includes('canvas_query_database')) && acts.some((e) => J(e).includes('canvas_add_database_row')), acts);
    const intentBefore = acts.map((a) => { const i = mine.indexOf(a); const prevAct = mine.slice(0, i).map((e) => e.kind).lastIndexOf('action'); return mine.slice(prevAct + 1, i).some((e) => e.kind === 'intent' && norm(e.text).length > 0); });
    check('7. what it meant to do is written BEFORE each tool call (an "intent" entry ahead of every action)', acts.length >= 2 && intentBefore.every(Boolean), mine.map((e) => e.kind));
    const resultAfter = acts.map((a) => { const i = mine.indexOf(a); const nextAct = mine.findIndex((e, k) => k > i && e.kind === 'action'); return mine.slice(i + 1, nextAct < 0 ? undefined : nextAct).some((e) => e.kind === 'result'); });
    check('7. each tool call has its "result" after it, and the write\'s result is the tool\'s own words', acts.length >= 2 && resultAfter.every(Boolean) && has(mine, 'result', (e) => J(e).includes('Added row')), mine.filter((e) => e.kind === 'result'));
    check('7. what the model said is there ("said", by the companion): the quote it found and its last words', mine.some((e) => ['said', 'thought'].includes(e.kind) && e.actor === 'companion' && e.text.includes(QUOTE_A)) && has(mine, 'said', (e) => e.actor === 'companion' && e.text.includes(FINAL_A)), mine.filter((e) => ['said', 'thought'].includes(e.kind)));
    const chk = mine.filter((e) => e.kind === 'check');
    check('7. what the app\'s check found is there ("check", by the app), after the write\'s result', chk.length > 0 && chk.every((e) => e.actor === 'app') && mine.indexOf(chk.at(-1)) > mine.findIndex((e) => e.kind === 'result' && J(e).includes('Added row')), chk);
    const work = mine.filter((e) => !['wake', 'note'].includes(e.kind));
    const attemptId = work[0]?.attemptId;
    check('7. every entry of the run belongs to its expectation and to one attempt', work.length > 0 && mine.every((e) => e.expectationId === exp.id) && !!attemptId && work.every((e) => e.attemptId === attemptId) && (exp.attemptId === undefined || exp.attemptId === null || exp.attemptId === attemptId), { expectation: exp, entries: mine.map((e) => [e.kind, e.expectationId, e.attemptId]).slice(0, 6) });
    const byAttempt = attemptId ? await record({ attemptId }) : [];
    const mid = Math.floor(mine.length / 2);
    const since = mine.length > 2 ? await record({ expectationId: exp.id, sinceId: mine[mid].id }) : [];
    check('7. the Record can be read by attempt and from a mark (sinceId gives only what came after it)', mine.length > 2 && byAttempt.length >= work.length && byAttempt.every((e) => e.attemptId === attemptId) && since.length > 0 && since.length <= mine.length - mid && JSON.stringify(since.map((e) => e.id)) === JSON.stringify(mine.slice(mine.length - since.length).map((e) => e.id)) && since.length >= mine.length - mid - 1, { all: mine.length, byAttempt: byAttempt.length, mark: mid, since: since.length });
    const tables = await sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'companion_%' ORDER BY name");
    const counts = {};
    for (const t of ['companion_record', 'companion_expectations', 'companion_attempts']) { const r = await sql(`SELECT COUNT(*) AS n FROM ${t}`); counts[t] = Array.isArray(r) ? r[0]?.n : String(r.error ?? r.missing); }
    check('7. it is kept in the workspace database: companion_record, companion_expectations and companion_attempts hold it', counts.companion_record >= all.length && all.length > 0 && counts.companion_expectations >= 1 && counts.companion_attempts >= 1, { tables, counts });

    // 2. Nothing was rejected by anyone.
    const said = await everythingSaid();
    check('2. a run that worked says "rejected by user" nowhere (record, expectations, log, tool results, screen), and there is a record to look in', all.length > 0 && Object.values(said).every((t) => !/rejected by user/i.test(t)), Object.fromEntries(Object.entries(said).map(([k, t]) => [k, (t.match(/.{0,80}rejected by user.{0,40}/i) || [''])[0]])));

    // 9. The feed shows it; another tab shown and back; light and dark.
    const opened = await openFeed();
    const card1 = await everyStep();
    const text1 = await feedText();
    const worded = mine.filter((e) => ['said', 'check'].includes(e.kind)).concat(mine.filter((e) => e.kind === 'intent').map(askedOf));
    check('9. "companion.openFeed" shows the Companion page, and the run\'s card with Every Step open ("agents.feed.list") has each entry\'s own words', opened.ok && text1 !== null && card1?.open === true && worded.length > 0 && shownIn(text1, worded).length === 0, { opened, feed: text1?.slice(0, 200), missing: shownIn(text1 ?? '', worded).map((e) => [e.kind, e.text.slice(0, 40)]) });
    await shot('A-feed-dark.png');
    const away = text1 !== null ? await clickTabUntilFeed(false) : null;
    const gone = await feedText();
    const back = away !== null ? await clickTabUntilFeed(true) : null;
    if (back !== null) await everyStep();
    const text2 = await feedText();
    check('9. another tab shown and back, by mouse: the page is gone, then (Every Step on the card again) shows the same entries', away !== null && gone === null && back !== null && text2 !== null && shownIn(text2, worded).length === 0, { away, back, tabs: (await agentsTabs()).map((t) => t.label), feed: text2?.slice(0, 80) });
    await run('settings.openAppearance'); await wait(800); await clickControl('appearance.mode.light'); await wait(800); await page.keyboard.press('Escape'); await wait(400);
    await openFeed();
    await everyStep();
    const light = await feedText();
    await shot('A-feed-light.png');
    check('9. in light too the page shows the entries', light !== null && worded.length > 0 && shownIn(light, worded).length === 0, light?.slice(0, 120));
    await run('settings.openAppearance'); await wait(800); await clickControl('appearance.mode.dark'); await wait(800); await page.keyboard.press('Escape'); await wait(400);

    // 6. Twice: more wakes the same day start nothing.
    const before = { turns: turns().length, rows: (await rowsOf(dbA)).length, record: (await record({ expectationId: exp?.id ?? 'none' })).length };
    const w1 = await wake('probe: a second wake the same day');
    const w2 = await wake('probe: a third wake the same day');
    await settle(4000);
    const after = { turns: turns().length, rows: (await rowsOf(dbA)).length, state: (await expectationOf('wf-1'))?.state };
    check('6. once met, two more wakes ("companion.wake") the same day start no run and add no row', w1.ok && w2.ok && after.turns === before.turns && after.rows === 4 && after.state === 'met', { w1, w2, before, after });

    // The tool turned off: the page goes, the record stays.
    const recBefore = (await record()).map((e) => e.id);
    await call('IToolEnablementService', 'setEnablement', 'parallx.agents', false); await wait(1500);
    const offFeed = await feedControls();
    const offPage = await feedText();
    const offRecord = (await record()).map((e) => e.id);
    await call('IToolEnablementService', 'setEnablement', 'parallx.agents', true);
    await until(async () => { await openFeed(); return (await feedText()) !== null; }, 12_000, 1000);
    await everyStep();
    const onText = await feedText();
    check('with Agents turned off the Companion page is gone and the Record is kept; turned on again the page shows it', recBefore.length > 0 && offFeed.length === 0 && offPage === null && offRecord.length >= recBefore.length && onText !== null && shownIn(onText, worded).length === 0, { offFeed, kept: offRecord.length, had: recBefore.length, on: onText?.slice(0, 80) });

    // The app closed and opened: the Record is the same, nothing runs again.
    const kept = (await record()).map((e) => [e.id, e.kind, e.text]);
    const turnsBefore = turns().length;
    await close();
    await launch();
    await settle(8000);
    const again = (await record()).map((e) => [e.id, e.kind, e.text]);
    const expAgain = await expectationOf('wf-1');
    check('7. closed and opened: the Record is still there, the same entries in the same order', kept.length > 0 && JSON.stringify(again.slice(0, kept.length)) === JSON.stringify(kept), { before: kept.length, after: again.length });
    check('6. closed and opened the same day: still met, no new run, still one new row', expAgain?.state === 'met' && expAgain?.id === exp?.id && turns().length === turnsBefore && (await rowsOf(dbA)).length === 4, { state: expAgain?.state, newRequests: turns().length - turnsBefore, rows: (await rowsOf(dbA)).length });
  }
  await close();

  // ════ B: the run that fails ════════════════════════════════════════════════
  await scenario('B-fails');
  await launch();
  const dbB = await seedQuotes();
  await close();
  await saveRoutines([routine('wf-1', 'Probe Daily Quote B', quoteTurn('PROBE-R-B', dbB))]);
  const b = { finish: false, talk: false, finals: [] };
  sim.plan = (msgs, entry) => {
    const done = toolResults(msgs);
    if (b.talk && !b.finish) return { content: TALK_B };
    if (b.finish) {
      if (done.some((t) => /Added row/.test(t))) return { content: 'PROBE-CHAT-B it is saved now.' };
      return { call: ['canvas_add_database_row', { databaseId: dbB, title: QUOTE_B, values: { Author: 'Heraclitus' } }] };
    }
    if (done.length === 0) return { call: ['canvas_query_database', { databaseId: dbB }] };
    if (done.length === 1) return { content: `I found a new quote: "${QUOTE_B}"`, call: ['canvas_add_database_row', { databaseId: BAD_ID, title: QUOTE_B, values: { Author: 'Heraclitus' } }] };
    b.finals.push(entry.i);
    return { content: FINAL_B }; // the model says it finished. It did not.
  };
  await launch();
  await until(() => b.finals.length > 0, 60_000);
  await settle();
  {
    const exp = await expectationOf('wf-1');
    const rows = await rowsOf(dbB);
    const mine = exp ? await record({ expectationId: exp.id }) : [];
    const J = (e) => JSON.stringify(e);
    check('B: the model read the database, said the quote, and its write failed (the stand-in ran)', b.finals.length > 0 && rows.length === 3, { finals: b.finals, rows: rows.length });
    const toolMsgs = sim.requests.flatMap((r) => r.msgs.filter((m) => m.role === 'tool').map((m) => String(m.content)));
    check('2. the model was given the tool\'s own error for the failed write', toolMsgs.some((t) => t.includes(REAL_REASON)), toolMsgs.filter((t) => !t.includes('|')).slice(-3));
    check('2. the reason recorded is the real one: a "result" entry and the expectation\'s reason carry the tool\'s error', mine.some((e) => e.kind === 'result' && J(e).includes(REAL_REASON)) && String(exp?.reason ?? '').includes('Database not found'), { reason: exp?.reason, results: mine.filter((e) => e.kind === 'result').map((e) => e.text.slice(0, 80)) });
    const said = await everythingSaid();
    await shutRuns(page);
    const line = await companionPage({ shut: true });
    check('2. the reason shown is the real one: the Companion page (the run\'s line, not opened) says "Database not found"', /Database not found/.test(line?.text ?? '') && !line?.cards.some((c) => c.open), line?.text.slice(0, 400) ?? 'no agents.companion on screen');
    check('2. "rejected by user" appears nowhere: nobody rejected anything (record, expectations, log, tool results, screen)', Object.values(said).every((t) => !/rejected by user/i.test(t)), Object.fromEntries(Object.entries(said).map(([k, t]) => [k, (t.match(/.{0,80}rejected by user.{0,40}/i) || [''])[0]])));
    await shot('B-feed-failed.png');
    check('3. the model said it finished but no row was added: the expectation is there and is NOT met', !!exp && ['pending', 'due', 'missed'].includes(exp.state), exp ?? 'no expectation for the routine');
    const runs = (await call('IWorkflowService', 'getRuns', 'wf-1')).value ?? [];
    const log = (await call('IAutonomyLogService', 'getEntries')).value ?? [];
    const okSaid = { runs: runs.filter((r) => r.status === 'ok').map((r) => r.nodes?.map((n) => `${n.status}: ${n.summary ?? ''}`)), log: log.filter((e) => e.metadata?.status === 'ok').map((e) => String(e.content).slice(0, 120)), checks: mine.filter((e) => e.kind === 'check' && (e.data?.met === true || e.data?.state === 'met')) };
    check('3. nothing records that run as ok: no routine run with status "ok", no log entry with status "ok", no check that says met', okSaid.runs.length === 0 && okSaid.log.length === 0 && okSaid.checks.length === 0, okSaid);
    check('3. the app\'s own check is in the Record saying it was not met', mine.some((e) => e.kind === 'check' && e.actor === 'app'), mine.map((e) => e.kind));

    // 4. The next attempt in the same period: the loop's own retry, or the next wake.
    const firstEnd = b.finals[0] ?? -1;
    let next = turns().filter((r) => r.i > firstEnd);
    if (firstEnd >= 0 && next.length === 0) { await wake('probe: try again'); await settle(); next = turns().filter((r) => r.i > firstEnd); }
    check('4. after the failed run there is a next attempt in the same period (the loop\'s retry, or the next wake)', firstEnd >= 0 && next.length > 0, { requestsAfterTheFirstRun: next.length });
    check('4. the first request of that attempt carries what was found: the quote\'s text', next[0]?.json.includes(QUOTE_B) === true, next[0] ? lastUser(next[0].msgs).slice(0, 300) : 'no next attempt');
    check('4. and why the write failed: the tool\'s error', next[0]?.json.includes('Database not found') === true, next[0] ? lastUser(next[0].msgs).slice(0, 300) : 'no next attempt');
    // The first run's first request already names every tool in its system message, so that is the base to beat.
    const base = starts()[0];
    const times = (text, word) => text.split(word).length - 1;
    const readCarried = !!next[0] && !!base && next[0] !== base && (times(next[0].json, 'canvas_query_database') > times(base.json, 'canvas_query_database') || SEEDED.some((q) => next[0].json.includes(q) && !base.json.includes(q)));
    check('4. and what was read: more than a first run is given (the read\'s tool named beyond the tool list, or the rows it gave)', readCarried, next[0] ? { toolNamedInFirstRun: base ? times(base.json, 'canvas_query_database') : 'no first run', toolNamedNow: times(next[0].json, 'canvas_query_database'), rowsNow: SEEDED.filter((q) => next[0].json.includes(q)).length, said: lastUser(next[0].msgs).slice(0, 200) } : 'no next attempt');

    // 8. The app closed while the attempt is unmet, and opened again.
    await settle();
    const expBefore = await expectationOf('wf-1');
    const before = expBefore ? (await record({ expectationId: expBefore.id })).map((e) => [e.id, e.kind, e.attemptId, e.text]) : [];
    const mark = sim.requests.length;
    await close();
    await launch();
    await until(() => turns(mark).length > 0, 20_000);
    await settle();
    const expAfter = await expectationOf('wf-1');
    const after = expAfter ? (await record({ expectationId: expAfter.id })).map((e) => [e.id, e.kind, e.attemptId, e.text]) : [];
    check('8. closed while unmet and opened: the same expectation, still not met, its attempt and record still there', !!expBefore && expAfter?.id === expBefore.id && ['pending', 'due', 'missed'].includes(expAfter.state) && before.length > 0 && JSON.stringify(after.slice(0, before.length)) === JSON.stringify(before), { before: before.length, after: after.length, state: expAfter?.state });
    check('8. no row was added by any of it, and nothing was called met', (await rowsOf(dbB)).length === 3 && (await expectationOf('wf-1'))?.state !== 'met' && !!expAfter, { rows: (await rowsOf(dbB)).length, state: expAfter?.state });

    // 5. Continue In Chat, first by its command (as the palette or a key would run it). The model only talks.
    const say = async (words) => { const input = page.locator('.parallx-chat-input textarea').first(); if (await input.count()) { await input.click(); await page.keyboard.type(words); await page.keyboard.press('Enter'); } };
    const cmdAttempt = expAfter?.attemptId ?? [...after].reverse().find((e) => e[2])?.[2];
    b.talk = true;
    await useModel();
    const cmdMark = sim.requests.length;
    const viaCommand = await run('companion.continueInChat', { attemptId: cmdAttempt });
    let cmdTurn = await until(() => turns(cmdMark)[0], 12_000);
    if (viaCommand.ok && !cmdTurn) { await say('Go on and finish it.'); cmdTurn = await until(() => turns(cmdMark)[0], 30_000); }
    await settle();
    check('5. the command "companion.continueInChat" ({ attemptId }) starts a chat turn on that attempt: its request has the found quote and why the write failed', viaCommand.ok && !!cmdAttempt && !!cmdTurn && cmdTurn.json.includes(QUOTE_B) && cmdTurn.json.includes('Database not found'), { command: viaCommand, attemptId: cmdAttempt ?? 'no attempt to name', request: cmdTurn ? lastUser(cmdTurn.msgs).slice(0, 300) : 'no chat turn reached the model' });
    const expTalked = await expectationOf('wf-1');
    check('5. the chat is on screen with the model\'s answer to it, and the same expectation is still not met (the model only talked)', viaCommand.ok && ((await chatText()) ?? '').includes(TALK_B) && !!expBefore && expTalked?.id === expBefore.id && expTalked.state !== 'met' && (await rowsOf(dbB)).length === 3, { command: viaCommand, chat: (await chatText())?.slice(-160) ?? 'the chat panel is not on screen', state: expTalked?.state });
    await shot('B-continued-by-command.png');

    // 5. Continue In Chat, by the control on the run's card.
    await openFeed();
    const contCard = await until(async () => (await companionPage())?.cards.find((c) => /not done/i.test(c.text)) ?? null, 6000);
    const contId = `agents.run.more.${contCard?.n}`; // what is rare on a run is in its ⋯ (2027-01-02)
    const offered = contCard ? await runMenu(page, contCard.n) : [];
    const cont = await control(contId);
    const walk = await tabWalk();
    check('5. an unmet attempt has Continue in Chat in the \u22ef ("agents.run.more.<n>") of its line (a run that is Not done), named and reached by Tab', !!cont && cont.name.length > 0 && offered.includes('Continue in Chat') && walk.includes(contId), { control: cont, offered, tabStops: [...new Set(walk)].filter((i) => i.startsWith('agents.')) });
    await shot('B-feed-continue.png');
    const chatMark = sim.requests.length;
    b.finish = true; // from here the model writes to the right database
    await useModel();
    const clicked = !!contCard && await pickByMouse(page, contCard.n, 'Continue in Chat');
    let chatTurn = await until(() => turns(chatMark)[0], 12_000);
    if (clicked && !chatTurn) {
      // The chat opened and waits for him: he says go on.
      const input = page.locator('.parallx-chat-input textarea').first();
      if (await input.count()) { await input.click(); await page.keyboard.type('Go on and finish it.'); await page.keyboard.press('Enter'); }
      chatTurn = await until(() => turns(chatMark)[0], 30_000);
    }
    await settle();
    await until(async () => (await expectationOf('wf-1'))?.state === 'met', 8000);
    await shot('B-continued-in-chat.png');
    // The next run after the reopen, whichever it was: the loop's own, or this chat turn.
    const reopened = turns(mark);
    check('8. the next run after the reopen continues from that progress: its first request has the found quote and the failure', reopened.length > 0 && reopened[0].json.includes(QUOTE_B) && reopened[0].json.includes('Database not found'), reopened[0] ? lastUser(reopened[0].msgs).slice(0, 300) : 'no run after the reopen');
    check('5. Continue In Chat (clicked) starts a chat turn whose request has the found quote', clicked && !!chatTurn && chatTurn.json.includes(QUOTE_B), { clicked, request: chatTurn ? lastUser(chatTurn.msgs).slice(0, 300) : 'no chat turn reached the model' });
    check('5. and the reason the write failed', !!chatTurn && chatTurn.json.includes('Database not found'), chatTurn ? lastUser(chatTurn.msgs).slice(0, 300) : 'no chat turn');
    check('5. the chat is on screen with the model\'s answer', clicked && ((await chatText()) ?? '').includes('PROBE-CHAT-B it is saved now.'), clicked ? ((await chatText())?.slice(-200) ?? 'the chat panel is not on screen') : 'nothing to click');
    const rowsNow = await rowsOf(dbB);
    const expMet = await expectationOf('wf-1');
    check('5. that chat turn added the row, and the SAME expectation is met for the period', clicked && rowsNow.filter((r) => r.title === QUOTE_B).length === 1 && rowsNow.length === 4 && expMet?.id === expBefore?.id && expMet?.state === 'met', { rows: rowsNow.map((r) => r.title), expectation: expMet });
    const full = expMet ? await record({ expectationId: expMet.id }) : [];
    check('5. the chat\'s write and the app\'s check are in the same expectation\'s record', full.some((e) => e.kind === 'result' && J(e).includes('Added row')) && full.at(-1)?.kind !== undefined && full.some((e) => e.kind === 'check' && full.indexOf(e) > full.findIndex((x) => x.kind === 'result' && J(x).includes('Added row'))), full.slice(-5).map((e) => [e.kind, e.actor, e.text.slice(0, 60)]));
    const m2 = sim.requests.length;
    const w = await wake('probe: after the chat finished it');
    await settle(5000);
    check('5. no second attempt runs afterwards: a wake starts nothing and the row is there once', clicked && w.ok && turns(m2).length === 0 && (await rowsOf(dbB)).length === 4, { wake: w, newRequests: turns(m2).length, rows: (await rowsOf(dbB)).length });
  }
  await close();

  // ════ C: Auto, the reply held open: the live record and steering ═══════════
  await scenario('C-live');
  await launch();
  const dbC = await seedQuotes();
  // Auto as he sets it: the chat's mode picker.
  await run('chat.show'); await wait(1200);
  await clickControl('chat.mode'); await wait(500);
  await page.evaluate(() => { const seg = Array.from(document.querySelectorAll('[data-px-id="chat.permissionMode"]')).find((e) => e.getClientRects().length); Array.from(seg?.querySelectorAll('button,[role="radio"]') ?? []).find((b) => /^auto$/i.test((b.textContent || '').trim()))?.click(); });
  await wait(600); await page.keyboard.press('Escape'); await wait(300);
  const setMode = await storedMode();
  await close();
  await saveRoutines([routine('wf-1', 'Probe Daily Quote C', quoteTurn('PROBE-R-C', dbC))]);
  sim.plan = (msgs) => {
    const done = toolResults(msgs);
    if (done.some((t) => /Added row/.test(t))) return { content: FINAL_C };
    if (done.length === 0) return { hold: true, thought: THOUGHT_C0, call: ['canvas_query_database', { databaseId: dbC }] };
    if (done.length >= 2) return { content: 'PROBE-GAVE-UP-C I could not save it.' };
    return { hold: true, thought: THOUGHT_C, content: `I found a new quote: "${QUOTE_C}"`, call: ['canvas_add_database_row', { databaseId: dbC, title: QUOTE_C, values: { Author: 'Socrates' } }] };
  };
  await launch();
  check('C: the workspace is on Auto (set in the chat\'s mode picker, read back after the reopen)', setMode === 'auto' && (await storedMode()) === 'auto', { set: setMode, now: await storedMode() });
  await until(() => sim.held, 60_000);
  {
    // The first reply is held: the run has begun and has read nothing yet.
    const firstHeld = sim.held?.entry.i ?? -1;
    check('C: the run has begun: the model\'s first reply is being held open, no tool called yet', firstHeld >= 0 && toolResults(sim.held.entry.msgs).length === 0, { requests: turns().length });
    const exp0 = await expectationOf('wf-1');
    const rows0 = await rowsOf(dbC);
    check('3. rows from before the slot do not meet it: three older rows are in the database, the run has written nothing, and the expectation is there and is NOT met', !!exp0 && exp0.state !== 'met' && rows0.length === 3 && rows0.every(beforeSlot), { expectation: exp0 ?? 'no expectation for the routine', rows: rows0 });
    const opened0 = await openFeed(); // the only time the probe opens the page in this run,
    const card0 = await everyStep(); // and the running card's full record: neither is touched again before the steering
    const sayId = `agents.run.say.${card0?.n}`; const sendId = `agents.run.send.${card0?.n}`;
    const feed0 = await feedText();
    const rec0 = await record();
    const ids0 = new Set(rec0.map((e) => e.id));
    check('9. the run\'s card with its full record open is on screen before the read exists ("agents.feed.list" shown in the card, the card says Running, no action in the Record yet)', firstHeld >= 0 && sim.held?.entry.i === firstHeld && opened0.ok && feed0 !== null && card0?.open === true && /running/i.test(card0.text) && !rec0.some((e) => e.kind === 'action'), { opened: opened0, feed: feed0?.slice(0, 160) ?? 'no agents.companion on screen', kinds: rec0.map((e) => e.kind) });
    await shot('C-feed-before.png');
    if (sim.held?.entry.i === firstHeld) sim.held.release();
    await until(() => sim.held && sim.held.entry.i > firstHeld, 60_000);
    const heldAt = sim.held && sim.held.entry.i > firstHeld ? sim.held.entry.i : -1;
    check('C: the run went on: it read the database and the model\'s second reply is being held open', heldAt >= 0 && toolResults(sim.held?.entry.msgs ?? []).length === 1, { requests: turns().length });
    const exp = await expectationOf('wf-1');
    const streamed = (e) => ['said', 'thought'].includes(e.kind) && e.actor === 'companion' && e.text.includes(THOUGHT_C);
    if (exp) await until(async () => (await record({ expectationId: exp.id })).some(streamed), 8000);
    const live = exp ? await record({ expectationId: exp.id }) : [];
    const J = (e) => JSON.stringify(e);
    check('9. while the run is still going the Record already has its wake, the intent, the read and its result', heldAt >= 0 && live.some((e) => e.kind === 'intent') && live.some((e) => e.kind === 'action' && J(e).includes('canvas_query_database')) && live.some((e) => e.kind === 'result') && exp?.state !== 'met', { state: exp?.state, kinds: live.map((e) => e.kind) });
    check('9. the words the model is streaming are in the Record while its reply is still held open (by the companion)', heldAt >= 0 && sim.held?.entry.i === heldAt && live.some(streamed), { held: !!sim.held, said: live.filter((e) => ['said', 'thought'].includes(e.kind)).map((e) => e.text.slice(0, 60)) });
    // The page and the card's full record were opened before any of this existed and have not been touched since.
    const fresh = live.filter((e) => !ids0.has(e.id));
    const worded = fresh.filter((e) => e.kind === 'intent').map(askedOf);
    const onScreen = (t) => t !== null && shownIn(t, worded).length === 0 && alnum(t).includes(alnum(THOUGHT_C));
    await until(async () => onScreen(await feedText()), 8000);
    const text = await feedText();
    check('9. the run\'s full record is live: opened before the read and not touched since, it shows what was not there then (what it meant to do for the read) while the reply is still held', heldAt >= 0 && sim.held?.entry.i === heldAt && feed0 !== null && text !== null && text !== feed0 && fresh.some((e) => e.kind === 'action' && J(e).includes('canvas_query_database')) && worded.length > 0 && shownIn(text, worded).length === 0, { held: !!sim.held, newEntries: fresh.map((e) => e.kind), feed: text?.slice(0, 240) ?? 'no agents.companion on screen', missing: shownIn(text ?? '', worded).map((e) => e.text.slice(0, 40)) });
    check('9. the words being streamed are on the page too (in the open full record), before the reply is released', heldAt >= 0 && sim.held?.entry.i === heldAt && text !== null && alnum(text).includes(alnum(THOUGHT_C)), { held: !!sim.held, feed: text?.slice(-240) ?? 'no agents.companion on screen' });
    await shot('C-feed-live.png');
    // Each control by keyboard, with a name.
    const controls = await feedControls();
    const walk = await tabWalk();
    const named = {};
    for (const id of controls) named[id] = (await control(id))?.name ?? '';
    check('9. the running card has its box to speak to the run and its send button ("agents.run.say.<n>", "agents.run.send.<n>") while the run is going', controls.includes(sayId) && controls.includes(sendId), controls);
    check('9. the box and its send button are reached with Tab', walk.includes(sayId) && walk.includes(sendId), { controls, tabStops: [...new Set(walk)].filter((i) => i.startsWith('agents.')) });
    check('9. each control of the page has a name', controls.length >= 2 && controls.every((id) => named[id].length > 0), named);

    // 10. Steering: once by mouse, once by keys only, both while the reply is held.
    const stillHeld1 = !!sim.held;
    if (await clickControl(sayId)) { await page.keyboard.type(STEER_1); await clickControl(sendId); await wait(700); }
    await page.evaluate(() => { const t = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length); (t?.querySelector('button,[tabindex]') ?? t)?.focus?.(); });
    if (await tabTo(sayId)) { await page.keyboard.type(STEER_2); if (await tabTo(sendId, 6)) await page.keyboard.press('Enter'); await wait(700); }
    const stillHeld2 = !!sim.held;
    const runAttempt = live.find((x) => x.kind === 'action')?.attemptId;
    const viaCommand = await run('companion.steer', { attemptId: runAttempt, text: STEER_3 });
    await wait(700);
    const stillHeld3 = !!sim.held;
    const steered = exp ? await record({ expectationId: exp.id }) : [];
    const his = steered.filter((e) => e.actor === 'owner');
    check('10. typed into the running card\'s box and sent by mouse while the run is going: it is in the Record as his, on this attempt', stillHeld1 && his.some((e) => e.kind === 'said' && e.text.includes(STEER_1) && !!e.attemptId && e.attemptId === live.find((x) => x.kind === 'action')?.attemptId), { his, runAttempt: live.find((x) => x.kind === 'action')?.attemptId });
    check('10. a second message, typed and sent with the keyboard only, is in the Record as his too, after the first', stillHeld2 && his.findIndex((e) => e.text.includes(STEER_2)) > his.findIndex((e) => e.text.includes(STEER_1)) && his.some((e) => e.text.includes(STEER_1)), his.map((e) => e.text));
    const feedSteered = await feedText();
    check('10. his words show on the page at once, the run still going', stillHeld2 && (feedSteered ?? '').includes(STEER_1) && (feedSteered ?? '').includes(STEER_2), feedSteered?.slice(-240) ?? 'no feed');
    check('10. the command "companion.steer" ({ attemptId, text }) run while the reply is held: his words are in the Record as his on that attempt, after the others, and on the page', stillHeld3 && viaCommand.ok && !!runAttempt && his.some((e) => e.kind === 'said' && e.text.includes(STEER_3) && e.attemptId === runAttempt) && his.findIndex((e) => e.text.includes(STEER_3)) > his.findIndex((e) => e.text.includes(STEER_2)) && (feedSteered ?? '').includes(STEER_3), { command: viaCommand, attemptId: runAttempt ?? 'no attempt to name', his: his.map((e) => e.text), feed: feedSteered?.slice(-160) ?? 'no feed' });
    await shot('C-feed-steered.png');
    const lenHeld = (feedSteered ?? '').length;
    sim.held?.release();
    await until(() => turns().some((r) => r.i > heldAt), 30_000);
    await settle();
    await until(async () => (await expectationOf('wf-1'))?.state === 'met', 8000);
    const nextReq = turns().find((r) => r.i > heldAt);
    check('10. the model\'s next request in that same run (the one carrying the write\'s result) contains both messages', !!nextReq && toolResults(nextReq.msgs).some((t) => /Added row/.test(t)) && nextReq.json.includes(STEER_1) && nextReq.json.includes(STEER_2), nextReq ? { sameRun: toolResults(nextReq.msgs).some((t) => /Added row/.test(t)), one: nextReq.json.includes(STEER_1), two: nextReq.json.includes(STEER_2) } : 'no later request');
    check('10. and the words sent by the command are in that request too', !!nextReq && toolResults(nextReq.msgs).some((t) => /Added row/.test(t)) && nextReq.json.includes(STEER_3), nextReq ? { three: nextReq.json.includes(STEER_3) } : 'no later request');
    const rows = await rowsOf(dbC);
    const done = await expectationOf('wf-1');
    check('1. Full access, Auto mode: the scheduled routine\'s write ran with nobody approving; the row is in the database and the expectation is met', rows.filter((r) => r.title === QUOTE_C).length === 1 && rows.length === 4 && done?.state === 'met', { rows: rows.map((r) => r.title), state: done?.state });
    const feedDone = await feedText();
    const end = done ? await record({ expectationId: done.id }) : [];
    check('9. the page went on by itself, untouched: the write, the last words and the check came in after the held reply', (feedDone ?? '').length > lenHeld && lenHeld > 0 && feedDone.includes(FINAL_C) && end.some((e) => e.kind === 'check'), { before: lenHeld, after: (feedDone ?? '').length, tail: feedDone?.slice(-200) });
    check('7. what the owner said is in the one ordered Record between the read and the write\'s result', end.findIndex((e) => e.actor === 'owner') > end.findIndex((e) => e.kind === 'result') && end.findIndex((e) => e.actor === 'owner') >= 0 && end.findIndex((e) => e.actor === 'owner') < end.findIndex((e) => e.kind === 'result' && J(e).includes('Added row')), end.map((e) => [e.kind, e.actor]));
    await shot('C-feed-done.png');
  }
  await close();

  // ════ D: nothing due, no check, and the guards ═════════════════════════════
  await scenario('D-guards');
  await launch();
  const dbD = await seedQuotes();
  {
    // The empty case: a workspace with no routine.
    const list = await call('ICompanionService', 'listExpectations');
    const rec = await call('ICompanionService', 'getRecord', {});
    const opened = await openFeed();
    const text = await feedText();
    check('empty: with no routine there is no expectation, no run entry, and the Companion page is there ("agents.companion") with no run card, no Continue In Chat, and words in it that say so', Array.isArray(list.value) && list.value.length === 0 && Array.isArray(rec.value) && rec.value.every((e) => !['action', 'result', 'check'].includes(e.kind)) && opened.ok && (await agentsTabs()).length > 0 && text !== null && norm(text).length > 0 && ((await companionPage())?.cards.length ?? -1) === 0 && (await firstControl('agents.run.continue.')) === null, { list, record: rec.value?.length ?? rec, opened, feed: text, tabs: (await agentsTabs()).map((t) => t.label) });
    await shot('D-feed-empty.png');
    const w = await wake('probe: nothing is due');
    check('empty: a wake with nothing due finishes and asks the model nothing', w.ok && turns().length === 0, { wake: w, requests: turns().length });
  }
  await close();
  await saveRoutines([
    routine('wf-1', 'Probe Unchecked Routine', { kind: 'action.agentTurn', prompt: 'PROBE-R-NOCHECK Say good morning.' }),
    routine('wf-2', 'Probe Manual Routine', { kind: 'action.agentTurn', prompt: 'PROBE-R-MANUAL Say that the manual run happened.' }, false),
    routine('wf-3', 'Probe Command Routine', { kind: 'action.command', commandId: 'workbench.action.toggleStatusbarVisibility' }, false),
  ]);
  sim.plan = (msgs) => {
    const asked = JSON.stringify(msgs);
    if (asked.includes('PROBE-CHAT-HELLO')) return { content: 'PROBE-ANSWER hello from the stand-in.' };
    if (asked.includes('PROBE-R-MANUAL')) return { content: 'PROBE-MANUAL-ANSWER the manual run happened.' };
    return { content: 'PROBE-NOCHECK-ANSWER good morning. All done.' };
  };
  await launch();
  await until(() => turns().length > 0, 45_000);
  await settle();
  {
    // A scheduled routine with no check: never met.
    const exp = await expectationOf('wf-1');
    const mine = exp ? await record({ expectationId: exp.id }) : [];
    check('3. a scheduled routine with no "expect" ran and said it was done, and is held as an expectation that is NOT met', !!exp && exp.state !== 'met' && turns().some((r) => r.json.includes('PROBE-R-NOCHECK')), { expectation: exp, ran: turns().some((r) => r.json.includes('PROBE-R-NOCHECK')) });
    check('3. its period ends "unchecked" in the Record, by the app, and nothing there calls it met', mine.some((e) => e.kind === 'check' && e.actor === 'app' && /unchecked/i.test(JSON.stringify(e))) && !mine.some((e) => e.kind === 'check' && (e.data?.met === true || e.data?.state === 'met')), mine.map((e) => [e.kind, e.actor, e.text.slice(0, 60)]));
    const m0 = sim.requests.length;
    const w = await wake('probe: again');
    await settle(4000);
    check('6. an unchecked routine that ran today is not run again by another wake', w.ok && turns(m0).length === 0, { wake: w, newRequests: turns(m0).length });

    // Guards: these pass on the app as it is and must pass after the build.
    console.log('  -- guards (pass before and after) --');
    await useModel();
    await run('chat.show'); await wait(1200);
    const input = page.locator('.parallx-chat-input textarea').first();
    const m1 = sim.requests.length;
    await input.click();
    await page.keyboard.type('PROBE-CHAT-HELLO say hello');
    await page.keyboard.press('Enter');
    await until(() => turns(m1).some((r) => lastUser(r.msgs).includes('PROBE-CHAT-HELLO')), 30_000);
    await settle(3000);
    const answered = await until(async () => ((await chatText()) ?? '').includes('PROBE-ANSWER hello from the stand-in.'), 10_000);
    check('11. guard: a chat turn the owner types reaches the model and its answer is on screen', turns(m1).some((r) => lastUser(r.msgs).includes('PROBE-CHAT-HELLO')) && !!answered, { reached: turns(m1).length, answered: !!answered });
    await shot('D-chat.png');

    await run('agents.showRoutines'); await wait(1200);
    await shot('D-routines.png');
    const m2 = sim.requests.length;
    const clickedManual = await runNow('Probe Manual Routine');
    await until(() => turns(m2).some((r) => r.json.includes('PROBE-R-MANUAL')), 30_000);
    await settle(3000);
    check('11. guard: Run Now on a routine (clicked) runs it: its prompt reaches the model', clickedManual === true && turns(m2).some((r) => r.json.includes('PROBE-R-MANUAL')), { clicked: clickedManual, requests: turns(m2).length });
    const bar = () => page.evaluate(() => { const e = document.querySelector('[data-part-id="workbench.parts.statusbar"]'); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; });
    const barBefore = await bar();
    const clickedCommand = await runNow('Probe Command Routine');
    const flipped = await until(async () => (await bar()) !== barBefore, 10_000);
    check('11. guard: a routine whose action is a command runs it (Run Now clicked: the status bar it toggles changes)', clickedCommand === true && !!flipped, { clicked: clickedCommand, shownBefore: barBefore, shownAfter: await bar() });
    await shot('D-after-guards.png');
  }
  await close();

  // ════ E: a banned tool, Run Now on a scheduled routine, a dashboard run ════
  await scenario('E-run-now');
  // His ban, as the app keeps it.
  await fs.writeFile(path.join(scn.workspace, '.parallx/permissions.json'), JSON.stringify({ tools: { [BANNED]: 'never-allowed' } }, null, 2));
  await launch();
  const dbE = await seedQuotes();
  await close();
  await saveRoutines([routine('wf-1', 'Probe Scheduled Routine', quoteTurn('PROBE-R-E', dbE))]);
  const e = { finish: false, gaveUp: 0 };
  sim.plan = (msgs) => {
    const done = toolResults(msgs);
    if (lastUser(msgs).includes('PROBE-BG-E')) return done.length === 0 ? { call: ['canvas_query_database', { databaseId: dbE }] } : { content: FINAL_BG };
    if (done.some((t) => /Added row/.test(t))) return { content: 'PROBE-FINAL-E saved.' };
    if (done.length === 0) return { call: ['canvas_query_database', { databaseId: dbE }] };
    if (!e.finish) {
      if (done.length === 1) return { content: 'I will make a second list first.', call: [BANNED, { title: BANNED_TITLE }] };
      e.gaveUp += 1;
      return { content: 'PROBE-GAVE-UP-E I could not do it.' };
    }
    if (done.some((t) => t.includes(QUOTE_E))) return { content: 'PROBE-FINAL-E it is already there.' };
    if (done.length >= 3) return { content: 'PROBE-GAVE-UP-E I could not save it.' };
    return { content: `I found a new quote: "${QUOTE_E}"`, call: ['canvas_add_database_row', { databaseId: dbE, title: QUOTE_E, values: { Author: 'Edmund Hillary' } }] };
  };
  await launch();
  await until(() => e.gaveUp > 0, 60_000);
  await settle();
  {
    const J = (x) => JSON.stringify(x);
    const toolMsgs = sim.requests.flatMap((r) => r.msgs.filter((m) => m.role === 'tool').map((m) => String(m.content)));
    const made = await sql('SELECT COUNT(*) AS n FROM pages WHERE title = ?', [BANNED_TITLE]);
    const stillBanned = await fs.readFile(path.join(scn.workspace, '.parallx/permissions.json'), 'utf8').then((t) => JSON.parse(t).tools?.[BANNED]).catch(() => undefined);
    console.log('  -- set-up (passes before and after) --');
    check(`E set-up: his ban holds: the model called ${BANNED} in the scheduled run, it did not run, and the model was told so`, e.gaveUp > 0 && stillBanned === 'never-allowed' && Array.isArray(made) && made[0]?.n === 0 && toolMsgs.some((t) => t.includes(BANNED) && !/Created|Added/.test(t)), { gaveUp: e.gaveUp, ban: stillBanned, made, told: toolMsgs.filter((t) => t.includes(BANNED)).map((t) => t.slice(0, 200)) });
    console.log('  -- new behaviour --');
    const exp = await expectationOf('wf-1');
    const mine = exp ? await record({ expectationId: exp.id }) : [];
    const at = mine.findIndex((x) => x.kind === 'action' && J(x).includes(BANNED));
    const nextAct = mine.findIndex((x, k) => k > at && x.kind === 'action');
    const why = at < 0 ? [] : mine.slice(at + 1, nextAct < 0 ? undefined : nextAct).filter((x) => x.kind === 'result');
    check('2. a tool he banned: the Record has the call and, after it, a result that says it is not allowed (the real reason)', at >= 0 && why.length > 0 && why.some((x) => BAN_REASON.test(J(x))), at < 0 ? mine.map((x) => x.kind) : why.map((x) => x.text.slice(0, 160)));
    const said = await everythingSaid();
    check('2. and "rejected by user" is said nowhere for it: he banned the tool, he was not asked (record, expectations, log, tool results, screen)', mine.length > 0 && Object.values(said).every((t) => !/rejected by user/i.test(t)), Object.fromEntries(Object.entries(said).map(([k, t]) => [k, (t.match(/.{0,80}rejected by user.{0,40}/i) || [''])[0]])));
    check('3. the run that was stopped by the ban left the expectation there and NOT met', !!exp && exp.state !== 'met' && (await rowsOf(dbE)).length === 3, exp ?? 'no expectation for the routine');
    await shot('E-feed-banned.png');

    // Run Now on the scheduled routine, the model now writing to the database.
    await run('agents.showRoutines'); await wait(1200);
    e.finish = true;
    const m2 = sim.requests.length;
    const clicked = await runNow('Probe Scheduled Routine');
    await until(() => turns(m2).some((r) => r.json.includes('PROBE-R-E')), 30_000);
    await settle();
    await until(async () => (await expectationOf('wf-1'))?.state === 'met', 8000);
    console.log('  -- guard (passes before and after) --');
    check('11. guard: Run Now on a scheduled routine (clicked) still runs it: its prompt reaches the model', clicked === true && turns(m2).some((r) => r.json.includes('PROBE-R-E')), { clicked, requests: turns(m2).length });
    console.log('  -- new behaviour --');
    const rows = await rowsOf(dbE);
    const met = await expectationOf('wf-1');
    const full = met ? await record({ expectationId: met.id }) : [];
    const wrote = full.findIndex((x) => x.kind === 'result' && J(x).includes('Added row'));
    check('6. Run Now\'s row counts for the period: the row is there once, the app checked, and the SAME expectation is met', clicked === true && rows.filter((r) => r.title === QUOTE_E).length === 1 && rows.length === 4 && !!exp && met?.id === exp.id && met.state === 'met' && wrote >= 0 && full.some((x, k) => k > wrote && x.kind === 'check' && x.actor === 'app'), { rows: rows.map((r) => r.title), expectation: met ?? 'no expectation for the routine', tail: full.slice(-4).map((x) => [x.kind, x.actor]) });
    await shot('E-after-run-now.png');
    const m3 = sim.requests.length;
    const w = await wake('probe: after Run Now met it');
    await settle(5000);
    check('6. and a later wake ("companion.wake") starts no second run: the model is asked nothing and the row is there once', w.ok && turns(m3).length === 0 && (await rowsOf(dbE)).length === 4 && (await expectationOf('wf-1'))?.state === 'met', { wake: w, newRequests: turns(m3).length, rows: (await rowsOf(dbE)).length });

    // A background run the loop did not start: what a dashboard widget's refresh runs.
    await useModel();
    const had = new Set((await record()).map((x) => x.id));
    const m4 = sim.requests.length;
    const bg = await run('chat.runBackgroundPrompt', { text: 'PROBE-BG-E Read the canvas database "Quotes" and say how many quotes it has.', origin: 'dashboard', originLabel: 'Probe Widget' });
    await settle(3000);
    console.log('  -- set-up (passes before and after) --');
    check('E set-up: a background run started by "chat.runBackgroundPrompt" (origin "dashboard") reads the database and answers', bg.ok && bg.value?.ok === true && String(bg.value?.resultText ?? '').includes(FINAL_BG) && turns(m4).some((r) => toolResults(r.msgs).some((t) => SEEDED.every((q) => t.includes(q)))), { result: bg, requests: turns(m4).length });
    console.log('  -- new behaviour --');
    const dash = (await record()).filter((x) => !had.has(x.id) && x.data?.origin === 'dashboard');
    check('7. every background run is in the Record, also one the loop did not start: the dashboard run\'s tool call, its result and what the model said, each with data.origin "dashboard"', dash.some((x) => x.kind === 'action' && J(x).includes('canvas_query_database')) && dash.some((x) => x.kind === 'result') && dash.some((x) => x.kind === 'said' && x.actor === 'companion' && x.text.includes(FINAL_BG)) && dash.findIndex((x) => x.kind === 'action') < dash.findIndex((x) => x.kind === 'result'), dash.length ? dash.map((x) => [x.kind, x.actor, x.text.slice(0, 50)]) : { newEntries: (await record()).filter((x) => !had.has(x.id)).map((x) => [x.kind, x.data?.origin ?? 'no origin']) });
    check('7. and none of them is put on an expectation (no expectationId)', dash.length > 0 && dash.every((x) => x.expectationId === undefined || x.expectationId === null), dash.map((x) => [x.kind, x.expectationId ?? null]));
    await openFeed();
    await shot('E-feed-dashboard-run.png');
  }
  await close();

  // ════ F: the heartbeat's tick is in the Record too ═════════════════════════
  await scenario('F-heartbeat');
  await fs.writeFile(path.join(scn.workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: true } } }));
  sim.plan = (msgs) => ({ content: /heartbeat/i.test(lastUser(msgs)) ? HB_SAID : 'PROBE-HELLO-F hello.' });
  await launch();
  await seedQuotes(); // something for the heartbeat to have seen
  await useModel();
  {
    // A heartbeat review needs a chat session to exist: he says one thing in chat first.
    await run('chat.show'); await wait(1200);
    await page.locator('.parallx-chat-input textarea').first().click();
    await page.keyboard.type('PROBE-CHAT-F say hello');
    await page.keyboard.press('Enter');
    await until(() => turns().some((r) => lastUser(r.msgs).includes('PROBE-CHAT-F')), 30_000);
    await settle(3000);
    const status = await run('parallx.heartbeat.status');
    const woke = await run('parallx.wakeAgent');
    const tick = await until(() => turns().find((r) => /heartbeat/i.test(lastUser(r.msgs))), 45_000);
    await settle(4000);
    console.log('  -- set-up (passes before and after) --');
    check('F set-up: the heartbeat is on and, woken ("parallx.wakeAgent"), its tick reaches the model', status.value?.enabled === true && woke.ok && !!tick, { status: status.value ?? status, woke, requests: turns().map((r) => lastUser(r.msgs).slice(0, 80)) });
    console.log('  -- new behaviour --');
    const beat = (await record()).filter((x) => x.data?.origin === 'heartbeat');
    check('7. even the heartbeat: its tick is in the Record with what the model said, data.origin "heartbeat", on no expectation', beat.some((x) => ['said', 'thought'].includes(x.kind) && x.actor === 'companion' && x.text.includes(HB_SAID)) && beat.every((x) => x.expectationId === undefined || x.expectationId === null), beat.length ? beat.map((x) => [x.kind, x.actor, x.text.slice(0, 50)]) : { record: await call('ICompanionService', 'getRecord', {}) });
    const opened = await openFeed();
    const text = await feedText();
    check('9. and it shows on the Companion page: the heartbeat\'s words are on screen', opened.ok && text !== null && alnum(text).includes(alnum(HB_SAID)), text?.slice(-200) ?? 'no agents.companion on screen');
    await shot('F-feed-heartbeat.png');
  }
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await page.screenshot({ path: path.join(shots, 'stopped.png') }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
  sim.held?.release();
  ollama.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exit(problems.length ? 1 : 0);
