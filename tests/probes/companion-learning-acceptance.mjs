// companion-learning-acceptance.mjs — decides whether piece 5 of the companion
// (Learning: it watches when he usually clears what a tool holds as due, uses
// that to stay quiet until his usual time has passed, keeps count of what he
// said back, and shows all of it on a Learned page; docs/AUTONOMY.md,
// docs/MASTER_LIST.md "The companion", his pick 6A) does what the owner asked
// for: "it learns to anticipate, learns patterns, not stupid patterns like,
// you opened this tab, no, real workflows, it helps you, suggests things to
// you".
//
// @acceptance: written from the request before the build. The builder does not edit this file.
//
// Boots the built app hidden over one new app root, three times. A tiny
// extension the probe writes into <appRoot>/data/extensions
// ("probe-lab.orchard", shown as "Probe Orchard") stands for any tool: it
// holds expectations through `api.companion.registerExpectations`. A stand-in
// Ollama on localhost:11434 plays the model (silent in a noticing turn). No
// network is used.
//
// A clock cannot be moved, so EARLIER DAYS ARE SEEDED BY SQL (rows in
// companion_observations for the days before today, through IDatabaseService,
// then the app is closed and opened); TODAY's observation is made for real:
// the tool holds a thing as due, the loop looks, the tool says it is met, the
// loop looks again.
//
//   1  nothing learned: the empty lists, the five tabs, the empty page. Seed.
//   2  the habits as seeded (two days are not one; day 25 is outside the 21);
//      the page (rows, words, Forget, light and dark, away and back); a due
//      thing before its usual time is left; past it, one turn that says so;
//      today's observation (and what is not one: gone, tool off); the page
//      updating in place; his verdicts and three "not now" running; the chat
//      tool; Forget by the button, the command and the service.
//   3  closed and opened: forgotten stays forgotten; Agents turned off.
//
// The contract the probe holds the build to (names the builder meets):
// - Table companion_observations (key, day 'YYYY-MM-DD' local, at ms,
//   objective, tool), one row a key a day; key is 'tool:<toolId>:<id>'.
// - ICompanionService.noticing.learning: listHabits() -> [{ key, objective,
//   toolName, usualMinute, spreadMinutes, seen, windowDays: 21, weight,
//   used, lastSeenAt }]; listVerdicts() -> [{ about, doIt, notNow, stop,
//   notNowRunning, lastAt }]; forget(key).
// - Commands "companion.wake", "companion.openLearned",
//   "companion.forgetLearned" ({ key }). Model tool "companion_learned".
// - Agents view: "agents.tab" with Companion, Routines, Learned, History,
//   Mind; page "agents.learned"; rows "agents.learned.habit.<n>"; buttons
//   "agents.learned.forget.<n>" named "Forget: <objective>".
//
// Readings the probe took where the request leaves room (also in the report):
// - The seeded `tool` column holds the tool's shown name ("Probe Orchard").
// - A time of day is read as "9:18 AM" / "9:18am" or "09:18" / "9:18".
// - "Not looked at" also means the brief of a later turn about another thing
//   does not name it.
// - A new dueAt (still past) makes a thing new to noticing (piece 4 looks at
//   a thing once for each due time), so a thing left alone after three "not
//   now" is given a new dueAt and must still get no turn, beside a control
//   thing that does.
// - A forgotten habit is either gone from listHabits() or listed with
//   used false; on the page its row is gone or says "Forgotten", with no
//   Forget button.
// - "Left alone until <date>": the row holds those words and, after them, the
//   day of the month a week from now.
// - The empty state: the page is there, has words, and has no habit row, no
//   Forget button, no "Usually by" and no "Not now".
// - Notices are raised by the handler of companion_tell.
//
// What this cannot show here: that a real fortnight of his days teaches it
// well (the days are seeded); his own model's judgement (the stand-in says
// nothing); a week passing (that a thing left alone comes back); Windows.
// Needs port 11434 free and refuses to start within 4 hours of local midnight
// either side (the seeded times are 3 and 4 hours from now). About 4 minutes.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/companion-learning-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-learning-'));
const shots = path.join(root, 'shots');
await fs.mkdir(shots, { recursive: true });

const MODEL = 'probe-model:30b';
const ORCHARD = 'probe-lab.orchard';
const ORCHARD_NAME = 'Probe Orchard';
const AGENTS = 'parallx.agents';
const HOUR = 3_600_000; const DAY = 86_400_000;
const exId = (id) => `tool:${ORCHARD}:${id}`;

const t0 = new Date();
if (t0.getHours() < 4 || t0.getHours() >= 20) {
  console.log('[probe] within 4 hours of local midnight: the seeded usual times (3 and 4 hours from now) would fall on another day. Start it between 04:00 and 20:00.');
  process.exit(1);
}
const NOW_MIN = t0.getHours() * 60 + t0.getMinutes();
const pad = (n) => String(n).padStart(2, '0');
const dayAt = (daysAgo, minute = 0) => new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - daysAgo, 0, minute);
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TODAY = dayKey(t0);

// What the tool holds. `min` is the time of day the earlier days were seeded at, `days` which days ago.
const AHEAD = { id: 'x-ahead', objective: 'PROBE-EXP-AHEAD water the seedlings', min: NOW_MIN + 180, days: [1, 2, 3, 4] };
const BEHIND = { id: 'x-behind', objective: 'PROBE-EXP-BEHIND shut the hen house', min: NOW_MIN - 180, days: [1, 2, 3, 4, 25] };
const KEEP = { id: 'x-keep', objective: 'PROBE-EXP-KEEP wind the clock', min: NOW_MIN - 240, days: [1, 2, 3, 4, 5] };
const NEW = { id: 'x-new', objective: 'PROBE-EXP-NEW sharpen the scythe', min: NOW_MIN - 60, days: [1] };
const GONE = { id: 'x-gone', objective: 'PROBE-EXP-GONE mend the gate', min: NOW_MIN - 60, days: [2] };
const OFF = { id: 'x-off', objective: 'PROBE-EXP-OFF feed the bees', min: NOW_MIN - 60, days: [1] };
const NAG = { id: 'x-nag', objective: 'PROBE-EXP-NAG rake the gravel' };
const CTRL = { id: 'x-ctrl', objective: 'PROBE-EXP-CTRL count the hives' };
const SEEDED = [AHEAD, BEHIND, KEEP, NEW, GONE, OFF];
const due = (x, ago = 2 * HOUR) => ({ id: x.id, objective: x.objective, dueAt: Date.now() - ago });
const ahead = (x) => ({ id: x.id, objective: x.objective, dueAt: Date.now() + 3 * DAY });
const OFFER_NAG = 'PROBE-OFFER-NAG write the gravel note';
const SILENT = 'PROBE-SILENT nothing here is worth saying.';

const problems = [];
const errors = [];
const short = (v) => { const s = JSON.stringify(v === undefined ? 'undefined' : v); return s.length > 520 ? `${s.slice(0, 520)}…` : s; };
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${short(got)}`}`); if (!ok) problems.push(name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 250) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } };
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const has = (text, words) => norm(text).includes(norm(words));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.011;
/** `lead` then this time of day, as a 12-hour or a 24-hour clock writes it. */
const saysTime = (text, lead, minute) => {
  const h = Math.floor(minute / 60); const m = pad(minute % 60);
  return new RegExp(`${lead.toLowerCase()} (0?${h}:${m}(?! ?[ap]\\.?m)|${h % 12 || 12}:${m} ?${h < 12 ? 'a' : 'p'}\\.?m)`).test(norm(text));
};

// ── The stand-in model ──────────────────────────────────────────────────────
// A run that names a marker in `sim.scripts` gets that final text. Any other
// run with tools that names a probe expectation is a noticing turn: it says
// SILENT and calls nothing. Every request is kept.
const sim = { scripts: {}, requests: [], lastAt: 0, noticeTurns: [] };
const fresh = (msgs) => { let u = -1; msgs.forEach((m, i) => { if (m.role === 'user') u = i; }); return !msgs.slice(u + 1).some((m) => m.role === 'tool' || m.role === 'assistant'); };
const turns = (from = 0) => sim.requests.slice(from).filter((r) => r.tools);
function plan(msgs, entry) {
  const key = Object.keys(sim.scripts).find((k) => entry.json.includes(k));
  if (key) return { content: sim.scripts[key] };
  if (/PROBE-EXP-/.test(entry.json)) { if (fresh(msgs)) sim.noticeTurns.push({ i: entry.i, json: entry.json }); return { content: SILENT }; }
  return { content: 'ok' };
}
function startOllama() {
  const json = (res, body) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(body)); };
  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST' }); res.end(); return; }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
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
      const entry = { i: sim.requests.length, at: Date.now(), tools: toolNames.length > 0, json: JSON.stringify(msgs) };
      sim.requests.push(entry);
      const reply = entry.tools ? plan(msgs, entry) : { content: 'Probe' };
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Access-Control-Allow-Origin': '*' });
      res.write(JSON.stringify({ model: MODEL, message: { role: 'assistant', content: reply.content ?? '' }, done: false }) + '\n');
      res.end(JSON.stringify({ model: MODEL, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' }) + '\n');
      entry.answeredAt = Date.now(); sim.lastAt = Date.now();
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(11434, '127.0.0.1', () => resolve(server)); });
}
/** No request for `quiet` ms: the app has stopped asking the model. */
async function settle(quiet = 2500, max = 60_000) {
  const end = Date.now() + max;
  while (Date.now() < end) { if (!sim.requests.some((r) => !r.answeredAt) && Date.now() - sim.lastAt > quiet) return true; await sleep(300); }
  return false;
}

// ── The tiny extension ──────────────────────────────────────────────────────
function orchardActivate(api, context, DATA) {
  const st = { companion: typeof api.companion, errors: [] };
  const own = (d) => { if (d && typeof d.dispose === 'function') context.subscriptions.push(d); return d; };
  let expectations = DATA.expectations.slice();
  const listeners = new Set();
  own(api.commands.registerCommand('probeOrchard.state', () => JSON.parse(JSON.stringify(st))));
  try { own(api.companion.registerExpectations({ list: async () => expectations.slice(), onDidChange: (listener) => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; } })); } catch (e) { st.errors.push(String((e && e.message) || e)); }
  own(api.commands.registerCommand('probeOrchard.setExpectations', (list) => { expectations = list; for (const l of listeners) l(); return { ok: true }; }));
}
/** Written while the app is closed: what the tool holds when it next starts. */
async function installOrchard(expectations) {
  const dir = path.join(scn.appRoot, 'data/extensions', ORCHARD);
  await fs.mkdir(dir, { recursive: true });
  const commands = ['state', 'setExpectations'].map((c) => ({ id: `probeOrchard.${c}`, title: `Probe Orchard ${c}`, category: 'Probe Orchard' }));
  await fs.writeFile(path.join(dir, 'parallx-manifest.json'), JSON.stringify({ manifestVersion: 1, id: ORCHARD, name: ORCHARD_NAME, version: '0.0.1', publisher: 'probe-lab', description: 'A tiny tool the acceptance probe installs: it expects things of an orchard.', main: 'main.js', activationEvents: ['*'], engines: { parallx: '^0.1.0' }, contributes: { commands } }, null, 2));
  await fs.writeFile(path.join(dir, 'main.js'), `const DATA = ${JSON.stringify({ expectations })};\n${orchardActivate.toString()}\nexport async function activate(api, context) { orchardActivate(api, context, DATA); }\nexport async function deactivate() {}\n`);
}

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page; let scn;
async function scenario(name) {
  const dir = path.join(root, name);
  await fs.rm(dir, { recursive: true, force: true }); // an outDir used before: nothing of that run is left
  scn = { name, appRoot: path.join(dir, 'app'), workspace: path.join(dir, 'workspace') };
  for (const d of [path.join(scn.appRoot, 'data/chromium-cache'), path.join(scn.workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(scn.appRoot, 'data/last-workspace.json'), JSON.stringify({ path: scn.workspace }));
  // No background indexing, suggestions or heartbeat: the loop, the tool and the probe are the only things acting.
  await fs.writeFile(path.join(scn.workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  console.log(`\n[${name}] workspace ${scn.workspace}`);
}
async function launch() {
  const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: scn.appRoot, PARALLX_USER_DATA: path.join(scn.appRoot, 'data/chromium-cache') };
  delete env.ELECTRON_RUN_AS_NODE;
  sim.lastAt = Date.now();
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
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
/** A method of a service (`pathTo` walks into it): { value } or { missing } or { error }. */
const call = (service, method, ...args) => page.evaluate(async ({ service, method, args }) => {
  const [name, ...into] = service.split('.');
  let s;
  try { s = window.__parallx_workbench__._services.get({ id: name }); } catch (e) { return { missing: `${name} is not registered` }; }
  for (const k of into) s = s?.[k];
  if (!s || typeof s[method] !== 'function') return { missing: `${service}.${method} is not there` };
  try { const v = await s[method](...args); return { value: v === undefined ? null : JSON.parse(JSON.stringify(v)) }; } catch (e) { return { error: String(e?.message || e).slice(0, 300) }; }
}, { service, method, args });
const LEARNING = 'ICompanionService.noticing.learning';
/** What it has learned, as the service lists it: an array, or null when it cannot say. */
const habits = async () => { const r = await call(LEARNING, 'listHabits'); return Array.isArray(r.value) ? r.value : null; };
const told = async () => { const r = await call(LEARNING, 'listVerdicts'); return Array.isArray(r.value) ? r.value : null; };
const habitOf = (list, x) => list?.find((h) => h.key === exId(x.id)) ?? null;
const expectations = async () => { const r = await call('ICompanionService', 'listExpectations'); return Array.isArray(r.value) ? r.value : []; };
const record = async () => { const r = await call('ICompanionService', 'getRecord', {}); return Array.isArray(r.value) ? r.value : []; };
const after = async (mark) => (await record()).filter((e) => e.id > mark);
const lastId = async () => (await record()).reduce((m, e) => Math.max(m, e.id), 0);
const notices = async () => { const r = await call('ICompanionService', 'listNotices'); return Array.isArray(r.value) ? r.value : []; };
const wake = async (why) => Promise.race([run('companion.wake', why), sleep(90_000).then(() => ({ ok: false, error: 'companion.wake did not finish in 90 s' }))]);
const enable = (toolId, on) => call('IToolEnablementService', 'setEnablement', toolId, on);
const sql = async (query, params = []) => { const r = await call('IDatabaseService', 'all', query, params); return Array.isArray(r.value) ? r.value : []; };
const sqlRun = (query, params = []) => call('IDatabaseService', 'run', query, params);
const rowsToday = async () => (await sql('SELECT key, day, at, objective, tool FROM companion_observations WHERE day = ? ORDER BY key', [TODAY]));
const rowsOf = async (x) => (await sql('SELECT COUNT(*) AS n FROM companion_observations WHERE key = ?', [exId(x.id)]))[0]?.n ?? null;
/** A model tool's handler, as the chat would call it. */
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  for (let i = 0; i < 30 && !tools.getTool(name); i++) await new Promise((r) => setTimeout(r, 100));
  const t = tools.getTool(name);
  if (!t) return { content: `no tool ${name}`, isError: true };
  try { const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }); return { content: String(r.content), isError: !!r.isError }; } catch (e) { return { content: String(e?.message || e), isError: true }; }
}, { name, args });
const useModel = () => page.evaluate(async (model) => {
  const lm = window.__parallx_workbench__._services.get({ id: 'ILanguageModelsService' });
  for (let i = 0; i < 50 && !(await lm.getModels().catch(() => [])).length; i++) await new Promise((r) => setTimeout(r, 200));
  try { lm.setActiveModel(model); await lm.getModelInfo(model); } catch { /* the checks show it */ }
}, MODEL);
const orchard = async () => { const r = await run('probeOrchard.state'); return r.ok && r.value && typeof r.value === 'object' ? r.value : null; };
const orchardOn = async () => { await enable(ORCHARD, true); return until(orchard, 40_000, 500); };
/** The tool now holds this list; waited for until the companion reads it so. */
async function hold(list) {
  await run('probeOrchard.setExpectations', list);
  await until(async () => same((await expectations()).filter((e) => e.toolId === ORCHARD).map((e) => e.id).sort(), list.map((e) => exId(e.id)).sort()), 8000, 400);
}
/** The noticing turns that began after `mark`: their "wake" entries. */
const noticingWakes = async (mark) => (await after(mark)).filter((e) => e.kind === 'wake' && e.data?.noticing === true);
/** Wake the loop, wait for what it starts to end. The noticing wakes since `mark`. */
async function look(mark, why, expectTurn = false) {
  await wake(why);
  if (expectTurn) await until(async () => (await noticingWakes(mark)).length > 0, 15_000, 1000);
  await settle();
  return noticingWakes(mark);
}
async function briefOf(wakeEntry) {
  if (!wakeEntry) return null;
  const rest = (await record()).filter((e) => e.id > wakeEntry.id);
  const next = rest.findIndex((e) => e.kind === 'wake');
  return (next < 0 ? rest : rest.slice(0, next)).find((e) => e.kind === 'brief') ?? null;
}
/** A notice about a thing, raised as the model would, then his reaction to it. */
async function tellAndReact(text, about, verdict, offer) {
  const said = await tool('companion_tell', { text, about, ...(offer ? { offer } : {}) });
  const n = await until(async () => (await notices()).find((x) => has(x.text, text)) ?? null, 4000, 400);
  const r = n ? await call('ICompanionService', 'react', n.id, verdict) : { error: 'no notice was listed' };
  await wait(400);
  return { told: !said.isError, notice: !!n, reacted: !r.missing && !r.error, detail: said.isError ? said.content : r.error ?? r.missing };
}

// ── The screen ──────────────────────────────────────────────────────────────
/** The Learned page as it is on screen, or null: its words, its two sections, its habit rows and Forget buttons. */
const learned = () => page.evaluate(() => {
  const vis = (e) => e.getClientRects().length > 0;
  const box = Array.from(document.querySelectorAll('[data-px-id="agents.learned"]')).find(vis);
  if (!box) return null;
  const title = (h) => (h.textContent || '').replace(/\s+/g, ' ').trim();
  const heads = Array.from(box.querySelectorAll('h1,h2,h3,h4,h5,[role="heading"]')).filter(vis);
  const sections = {};
  heads.forEach((h, i) => { const r = document.createRange(); r.setStartAfter(h); if (heads[i + 1]) r.setEndBefore(heads[i + 1]); else r.setEndAfter(box.lastChild ?? box); sections[title(h)] = r.toString().replace(/\s+/g, ' ').trim(); });
  const sectionOf = (el) => { let s = null; for (const h of heads) if (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) s = title(h); return s; };
  const b = box.getBoundingClientRect();
  const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1; };
  const rows = Array.from(box.querySelectorAll('[data-px-id^="agents.learned.habit."]')).filter(vis).map((el) => ({ n: Number(el.getAttribute('data-px-id').slice('agents.learned.habit.'.length)), text: el.innerText ?? '', section: sectionOf(el), inside: inside(el) }));
  const forgets = Array.from(box.querySelectorAll('[data-px-id^="agents.learned.forget."]')).filter(vis).map((el) => ({ id: el.getAttribute('data-px-id'), n: Number(el.getAttribute('data-px-id').slice('agents.learned.forget.'.length)), name: (el.getAttribute('aria-label') || el.textContent || '').trim(), tag: el.tagName, inside: inside(el) }));
  return { text: box.innerText ?? '', heads: heads.map(title), sections, rows, forgets, overflowX: box.scrollWidth - box.clientWidth, theme: getComputedStyle(box).color };
});
const rowWith = (p, words) => p?.rows.find((r) => has(r.text, words)) ?? null;
const usedWord = (row) => (!row ? null : has(row.text, 'Not used yet') ? 'Not used yet' : has(row.text, 'Forgotten') ? 'Forgotten' : /\bused\b/i.test(row.text) ? 'Used' : null);
const fits = (p) => !!p && p.overflowX <= 1 && p.rows.every((r) => r.inside) && p.forgets.every((f) => f.inside);
const agentsTabs = () => page.evaluate(() => {
  const seg = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length);
  if (!seg) return null;
  return Array.from(seg.querySelectorAll('button,[role="radio"],[role="tab"]')).map((b) => { const r = b.getBoundingClientRect(); return { label: (b.textContent || '').trim(), chosen: b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true', x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
});
const clickTab = async (label) => { const t = (await agentsTabs())?.find((x) => norm(x.label) === norm(label)); if (!t) return false; await page.mouse.click(t.x, t.y); await wait(700); return true; };
const chosenTab = async () => (await agentsTabs())?.find((t) => t.chosen)?.label ?? null;
const openLearned = async () => { const r = await run('companion.openLearned'); await wait(900); return r; };
/** With Tab only, from the Agents tabs, go to this control. True when focus is on it. */
async function tabTo(id, max = 140) {
  await page.evaluate(() => { const t = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length); (t?.querySelector('button,[tabindex]') ?? t)?.focus?.(); });
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((id) => !!document.activeElement?.closest?.(`[data-px-id="${CSS.escape(id)}"]`), id)) return true;
  }
  return false;
}
async function lightDark(mode) {
  await run('settings.openAppearance'); await wait(800);
  const c = await page.evaluate((id) => { const el = Array.from(document.querySelectorAll(`[data-px-id="${id}"]`)).find((e) => e.getClientRects().length); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, `appearance.mode.${mode}`);
  if (c) await page.mouse.click(c.x, c.y);
  await wait(800); await page.keyboard.press('Escape'); await wait(400);
  return !!c;
}

const ollama = await startOllama().catch((e) => { console.log(`[probe] port 11434 is taken (${e.code}); stop Ollama and run again.`); process.exit(1); });
const started = Date.now();

try {
  await scenario('L-learning');
  const pending = [AHEAD, BEHIND, NEW, NAG].map(ahead);
  await installOrchard(pending);

  // ════ 1: nothing learned ═══════════════════════════════════════════════════
  await launch();
  const on = await orchardOn();
  await useModel();
  await settle();
  console.log('  -- set-up (passes before and after) --');
  check('set-up: the tool is on and the companion reads its four expectations, none of them due', !!on && on.companion === 'object' && on.errors.length === 0 && same((await expectations()).filter((e) => e.toolId === ORCHARD).map((e) => e.state), ['pending', 'pending', 'pending', 'pending']), { tool: on, held: (await expectations()).filter((e) => e.toolId === ORCHARD) });
  console.log('  -- new behaviour --');
  {
    const h = await call(LEARNING, 'listHabits'); const v = await call(LEARNING, 'listVerdicts');
    check('B/D empty: with nothing seen and nothing said back, listHabits() and listVerdicts() of ICompanionService.noticing.learning both answer an empty list', same(h.value, []) && same(v.value, []), { listHabits: h, listVerdicts: v });
    const opened = await openLearned();
    const tabs = await agentsTabs();
    const p = await learned();
    check('F. the Agents view\'s tabs are Companion, Routines, Learned, History, Mind, in that order', same((tabs ?? []).map((t) => t.label), ['Companion', 'Routines', 'Learned', 'History', 'Mind']), tabs?.map((t) => t.label) ?? 'no agents.tab on screen');
    check('F. "companion.openLearned" opens the page: the tab chosen is Learned and "agents.learned" is on screen', opened.ok && (await chosenTab()) === 'Learned' && p !== null, { command: opened, chosen: await chosenTab(), page: p === null ? 'no agents.learned on screen' : 'shown' });
    check('F empty: with nothing learned the page has an empty state in words and no rows: no habit row, no Forget button, no "Usually by", no "Not now"', p !== null && norm(p.text).length > 10 && p.rows.length === 0 && p.forgets.length === 0 && !has(p.text, 'Usually by') && !has(p.text, 'Not now'), p === null ? 'no agents.learned on screen' : { text: p.text.slice(0, 200), rows: p.rows.length, forgets: p.forgets.length });
    await shot('1-learned-empty.png');
  }
  // The earlier days, by SQL: a clock cannot be moved.
  let seedErrors = 0;
  for (const x of SEEDED) for (const d of x.days) {
    const at = dayAt(d, x.min);
    const r = await sqlRun('INSERT INTO companion_observations (key, day, at, objective, tool) VALUES (?, ?, ?, ?, ?)', [exId(x.id), dayKey(at), at.getTime(), x.objective, ORCHARD_NAME]);
    if (r.error || r.missing || r.value?.error) seedErrors++;
  }
  const seededRows = (await sql('SELECT COUNT(*) AS n FROM companion_observations'))[0]?.n ?? null;
  console.log('  -- set-up --');
  check('set-up: the earlier days are seeded by SQL into companion_observations (17 rows: four days for two things, five for a third, one day for three more, one row 25 days old), none for today', seedErrors === 0 && seededRows === 17 && (await rowsToday()).length === 0, { seedErrors, rows: seededRows, today: await rowsToday() });
  await close();

  // ════ 2: what it learned, and what it does with it ═════════════════════════
  await launch();
  await orchardOn();
  await useModel();
  await settle();
  console.log('  -- new behaviour --');
  let h0 = await habits();
  {
    const a = habitOf(h0, AHEAD); const b = habitOf(h0, BEHIND); const k = habitOf(h0, KEEP);
    check('B. after the app is opened again listHabits() lists exactly the three things seen on two days or more; one day is not a habit', !!h0 && same(h0.map((h) => h.key).sort(), [AHEAD, BEHIND, KEEP].map((x) => exId(x.id)).sort()), h0 ?? await call(LEARNING, 'listHabits'));
    check('B. a habit seen on four days: objective, toolName "Probe Orchard", usualMinute the seeded time of day, spreadMinutes a number, seen 4, windowDays 21, weight 4/(4+4) = 0.5, used, lastSeenAt yesterday\'s; the row 25 days old is not counted', !!b && b.objective === BEHIND.objective && b.toolName === ORCHARD_NAME && b.usualMinute === BEHIND.min && typeof b.spreadMinutes === 'number' && b.spreadMinutes >= 0 && b.seen === 4 && b.windowDays === 21 && near(b.weight, 0.5) && b.used === true && b.lastSeenAt === dayAt(1, BEHIND.min).getTime() && !!a && a.usualMinute === AHEAD.min && a.used === true, { behind: b, ahead: a, seededMinute: BEHIND.min });
    check('B. five days: seen 5, weight 5/(5+4), used', !!k && k.seen === 5 && near(k.weight, 5 / 9) && k.used === true && k.usualMinute === KEEP.min, k ?? 'no habit for it');
  }
  {
    // F. The page with habits on it.
    await openLearned();
    const p = await learned();
    const order = (h0 ?? []).map((h) => h.objective);
    check('F. the page has the two sections as headings, "Your usual times" then "What you told it"', !!p && same(p.heads.filter((t) => ['your usual times', 'what you told it'].includes(norm(t))).map(norm), ['your usual times', 'what you told it']), p?.heads ?? 'no agents.learned on screen');
    check('F. under "Your usual times" there is one row for each habit, "agents.learned.habit.1" to ".3", in the order listHabits() gives', !!p && p.rows.length === 3 && same(p.rows.map((r) => r.n), [1, 2, 3]) && p.rows.every((r, i) => has(r.text, order[i]) && norm(r.section) === 'your usual times'), p ? { rows: p.rows.map((r) => [r.n, r.section, r.text.slice(0, 70)]), order } : 'no agents.learned on screen');
    const rb = rowWith(p, BEHIND.objective); const rk = rowWith(p, KEEP.objective);
    check('F. a row says the objective, the tool\'s name, "Usually by <its time>", "Seen on 4 of the last 21 days" and "Used" (five days: "Seen on 5 of the last 21 days")', !!rb && has(rb.text, ORCHARD_NAME) && saysTime(rb.text, 'Usually by', BEHIND.min) && has(rb.text, 'Seen on 4 of the last 21 days') && usedWord(rb) === 'Used' && !!rk && has(rk.text, 'Seen on 5 of the last 21 days') && saysTime(rk.text, 'Usually by', KEEP.min), { behind: rb?.text, keep: rk?.text, minute: BEHIND.min });
    check('F. each row has a Forget button, "agents.learned.forget.<n>", a button named "Forget: <that row\'s objective>"', !!p && p.forgets.length === 3 && p.rows.every((r, i) => { const f = p.forgets.find((x) => x.n === r.n); return !!f && norm(f.name) === norm(`Forget: ${order[i]}`) && f.tag === 'BUTTON'; }), p?.forgets ?? 'no agents.learned on screen');
    await shot('2-learned-habits-dark.png');
    const went = await lightDark('light');
    const pl = await learned();
    await shot('2-learned-habits-light.png');
    await lightDark('dark');
    check('F. in dark and in light the three rows are shown and nothing runs off the panel\'s side', fits(p) && went && fits(pl) && pl.rows.length === 3 && pl.theme !== p.theme, { dark: p && { overflowX: p.overflowX, rows: p.rows.map((r) => r.inside), theme: p.theme }, light: pl && { overflowX: pl.overflowX, rows: pl.rows.map((r) => r.inside), theme: pl.theme }, went });
    const away = await clickTab('Routines'); const gone = await learned(); const back = await clickTab('Learned');
    check('F. another tab shown (clicked) and Learned clicked again: the same three rows', away && gone === null && back && (await learned())?.rows.length === 3, { away, whileAway: gone === null ? 'gone' : 'still shown', back, rows: (await learned())?.rows.length ?? 'no agents.learned on screen' });
  }

  // ── C. The habit is used ───────────────────────────────────────────────────
  let held = [due(AHEAD), ...[BEHIND, NEW, NAG].map(ahead)];
  {
    const mark = await lastId(); const m = sim.requests.length;
    await hold(held);
    await look(mark, 'probe: one thing is due, before his usual time');
    const w = await look(mark, 'probe: and once more');
    check('C. a thing is due, he usually does it three hours from now (a used habit): two wakes start no noticing turn and ask the model nothing', (await expectations()).some((e) => e.id === exId(AHEAD.id) && e.state !== 'pending' && e.state !== 'met') && w.length === 0 && turns(m).length === 0, { state: (await expectations()).find((e) => e.id === exId(AHEAD.id))?.state, noticing: w.length, requests: turns(m).length });
  }
  {
    const mark = await lastId(); const m = sim.requests.length;
    held = [held[0], due(BEHIND), ...[NEW, NAG].map(ahead)];
    await hold(held);
    const w = await look(mark, 'probe: a second thing is due, past his usual time', true);
    const brief = await briefOf(w[0]);
    const t = sim.noticeTurns.filter((x) => x.i >= m);
    check('C. a second thing is due and his usual time for it passed three hours ago: "companion.wake" gives one noticing turn, about that thing and not about the first; its brief says "He usually does this by <his usual time>" and "seen on 4 of the last 21 days"', w.length === 1 && t.length === 1 && !!brief && has(brief.text, BEHIND.objective) && !has(brief.text, AHEAD.objective) && saysTime(brief.text, 'He usually does this by', BEHIND.min) && has(brief.text, 'seen on 4 of the last 21 days'), { noticing: w.length, modelTurns: t.length, brief: brief?.text ?? 'no brief' });
    check('C. and the model was told the same in that turn\'s request', t.length === 1 && saysTime(t[0].json, 'He usually does this by', BEHIND.min) && has(t[0].json, 'seen on 4 of the last 21 days'), t.length ? t[0].json.slice(-500) : 'no noticing turn reached the model');
  }

  // ── A/B. Today's observation, made for real ────────────────────────────────
  {
    await openLearned(); // the page stays open while it learns
    const before = await learned();
    const mark = await lastId();
    held = [held[0], held[1], due(NEW), due(GONE), due(OFF), due(NAG)];
    await hold(held);
    await look(mark, 'probe: four more are due', true); // the look that sees them due
    const none = await rowsToday();
    const tCleared = Date.now();
    held = [held[0], { ...held[1], state: 'met' }, ahead(NEW), held[4], held[5]]; // one met, one moved three days on, one gone
    await hold(held);
    await look(mark, 'probe: he did two of them');
    await look(mark, 'probe: and looked twice');
    const rows = await rowsToday();
    const rb = rows.find((r) => r.key === exId(BEHIND.id));
    check('A. a due thing the tool now says is met, and one whose dueAt moved three days on: one observation each for today in companion_observations (key, day, at now, objective, tool), made by the look after, none before it; a thing that disappeared is not one; looking twice adds none', none.length === 0 && same(rows.map((r) => r.key), [exId(BEHIND.id), exId(NEW.id)].sort()) && !!rb && rb.day === TODAY && rb.at >= tCleared && rb.at <= Date.now() && rb.objective === BEHIND.objective && [ORCHARD_NAME, ORCHARD].includes(rb.tool), { beforeClearing: none.length, rows });
    const h = await habits(); const b = habitOf(h, BEHIND); const n = habitOf(h, NEW);
    check('B. its habit grew by exactly one day: seen 5, weight 5/(5+4), the usual time unchanged (the median), lastSeenAt today\'s', !!b && b.seen === 5 && near(b.weight, 5 / 9) && b.usualMinute === BEHIND.min && b.lastSeenAt === rb?.at, b ?? 'no habit for it');
    check('B. a thing seen yesterday and today is now a habit: seen 2, weight 2/(2+4), not used yet; the one that disappeared and the one still due are not habits', !!n && n.seen === 2 && near(n.weight, 2 / 6) && n.used === false && !habitOf(h, GONE) && !habitOf(h, OFF) && h.length === 4, h ?? 'listHabits() gave no list');
    const p = await until(async () => { const q = await learned(); return rowWith(q, NEW.objective) ? q : null; }, 6000, 500);
    const rn = rowWith(p, NEW.objective); const rb2 = rowWith(p, BEHIND.objective);
    check('F. the page, left open, updated in place: a fourth row for the new habit saying "Seen on 2 of the last 21 days" and "Not used yet", and the other now "Seen on 5 of the last 21 days"', before?.rows.length === 3 && !!p && p.rows.length === 4 && !!rn && has(rn.text, 'Seen on 2 of the last 21 days') && usedWord(rn) === 'Not used yet' && !!rb2 && has(rb2.text, 'Seen on 5 of the last 21 days'), { before: before?.rows.length ?? 'no agents.learned on screen', rows: (await learned())?.rows.map((r) => r.text.slice(0, 120)) ?? 'no agents.learned on screen' });
    await shot('2-learned-after-today.png');
  }

  // ── D. His verdicts ────────────────────────────────────────────────────────
  {
    sim.scripts[OFFER_NAG] = 'PROBE-DOIT-FINAL the gravel note is written.';
    const about = exId(NAG.id);
    const steps = [await tellAndReact('PROBE-TELL-NAG-0 the gravel wants raking.', about, 'do-it', OFFER_NAG)];
    await settle();
    for (let i = 1; i <= 3; i++) steps.push(await tellAndReact(`PROBE-TELL-NAG-${i} the gravel still wants raking.`, about, 'not-now'));
    console.log('  -- set-up --');
    check('set-up: four notices about one thing were raised (companion_tell) and he reacted to each: Do It once, then Not Now three times running', steps.every((s) => s.told && s.notice && s.reacted) && (await notices()).length === 0, steps);
    console.log('  -- new behaviour --');
    const v = await told();
    check('D. listVerdicts() has one entry for that thing: about its id, doIt 1, notNow 3, stop 0, notNowRunning 3, lastAt now', !!v && v.length === 1 && v[0].about === about && v[0].doIt === 1 && v[0].notNow === 3 && v[0].stop === 0 && v[0].notNowRunning === 3 && v[0].lastAt >= started && v[0].lastAt <= Date.now(), v ?? await call(LEARNING, 'listVerdicts'));
    // Due again (a new due time, so noticing would look at it afresh), beside a control thing.
    const mark = await lastId(); const m = sim.requests.length;
    held = [...held.filter((x) => x.id !== NAG.id), due(NAG, 30 * 60_000), due(CTRL)];
    await hold(held);
    const w = await look(mark, 'probe: the nagged thing is due again, and another', true);
    const brief = await briefOf(w[0]);
    const w2 = await look(await lastId(), 'probe: and once more');
    check('D. after "not now" three times running that thing is left alone: due again with a new due time beside another due thing, the one noticing turn is about the other and its brief does not name it; a wake after it starts none', w.length === 1 && w2.length === 0 && !!brief && has(brief.text, CTRL.objective) && !has(brief.text, NAG.objective) && !sim.noticeTurns.filter((x) => x.i >= m).some((x) => has(x.json, NAG.objective)), { noticing: w.length, brief: brief?.text ?? 'no brief' });
    await openLearned();
    const sec = Object.entries((await learned())?.sections ?? {}).find(([k]) => norm(k) === 'what you told it')?.[1] ?? null;
    const untilDay = new Date(Date.now() + 7 * DAY).getDate();
    check('F. under "What you told it" there is a row for that thing: its objective or id, "Do it 1, Not now 3, Stop 0", and "Left alone until <the date a week from now>"', sec !== null && (has(sec, NAG.objective) || has(sec, about)) && has(sec, 'Do it 1, Not now 3, Stop 0') && new RegExp(`left alone until [^.]{0,24}\\b0?${untilDay}\\b`).test(norm(sec)), sec ?? 'no such section on screen');
    await shot('2-learned-verdicts.png');
  }

  // ── G. Chat knows the same ─────────────────────────────────────────────────
  {
    const r = await tool('companion_learned', {});
    const t = r.content;
    check('G. the model tool "companion_learned" (no arguments) names each habit\'s objective, its usual time and the days seen, and the verdict tally', !r.isError && [AHEAD, BEHIND, KEEP, NEW].every((x) => has(t, x.objective)) && saysTime(t, '', BEHIND.min) && saysTime(t, '', AHEAD.min) && /\b5\b/.test(t) && /\b21\b/.test(t) && (has(t, NAG.objective) || has(t, exId(NAG.id))) && /not now\D{0,3}3\b/i.test(t) && /do it\D{0,3}1\b/i.test(t), r);
  }

  // ── E. Forget ──────────────────────────────────────────────────────────────
  {
    await openLearned();
    const p = await learned();
    const f = p?.forgets.find((x) => norm(x.name) === norm(`Forget: ${BEHIND.objective}`)) ?? null;
    const keyed = f ? await tabTo(f.id) : false;
    if (keyed) { await page.keyboard.press('Enter'); await wait(1200); }
    const h = await habits(); const p2 = await learned(); const row = rowWith(p2, BEHIND.objective);
    check('E. Forget on a habit\'s row, reached by Tab and pressed with Enter: its observations are deleted, listHabits() has no used habit for it, its row is gone or says "Forgotten" with no Forget button, and the other rows keep theirs', keyed && (await rowsOf(BEHIND)) === 0 && !!h && !h.some((x) => x.key === exId(BEHIND.id) && x.used) && !!p2 && !p2.forgets.some((x) => has(x.name, BEHIND.objective)) && (row === null || usedWord(row) === 'Forgotten') && p2.forgets.some((x) => has(x.name, KEEP.objective)), { keyed, button: f, rowsLeft: await rowsOf(BEHIND), habit: habitOf(h, BEHIND), row: row?.text, forgets: p2?.forgets.map((x) => x.name) ?? 'no agents.learned on screen' });
    await shot('2-learned-forgotten.png');
    // The command, on the habit that kept a due thing from being looked at.
    const mark = await lastId();
    const c1 = await run('companion.forgetLearned', { key: exId(AHEAD.id) }); const c2 = await run('companion.forgetLearned', { key: exId(AHEAD.id) });
    const h2 = await habits();
    check('E. the command "companion.forgetLearned" ({ key }), run twice: its observations are deleted and listHabits() has no used habit for it', c1.ok && c2.ok && (await rowsOf(AHEAD)) === 0 && !!h2 && !h2.some((x) => x.key === exId(AHEAD.id) && x.used), { commands: [c1, c2], rowsLeft: await rowsOf(AHEAD), habit: habitOf(h2, AHEAD) });
    const w = await look(mark, 'probe: the habit is forgotten', true);
    const brief = await briefOf(w[0]);
    check('E. forgotten, the habit is no longer used: the thing it kept quiet (still due, three hours before the old usual time) now gets its noticing turn, with no "He usually does this by"', c1.ok && w.length === 1 && !!brief && has(brief.text, AHEAD.objective) && !has(brief.text, 'He usually does this by'), { noticing: w.length, brief: brief?.text ?? 'no brief' });
    const s = await call(LEARNING, 'forget', exId(KEEP.id));
    const h3 = await habits();
    check('E. ICompanionService.noticing.learning.forget(key) does the same for a third; the habit not forgotten is still listed', !s.missing && !s.error && (await rowsOf(KEEP)) === 0 && !!h3 && !h3.some((x) => x.key === exId(KEEP.id) && x.used) && habitOf(h3, NEW)?.seen === 2, { answer: s, rowsLeft: await rowsOf(KEEP), habits: h3 });
  }

  // ── A. A tool turned off is not him doing it ───────────────────────────────
  {
    const mark = await lastId();
    await enable(ORCHARD, false);
    await until(async () => !(await expectations()).some((e) => e.toolId === ORCHARD), 8000, 400);
    await look(mark, 'probe: the tool is off');
    const rows = await rowsToday();
    check('A. the tool turned off while two of its things were due (both seen due by a look): no observation for them; today\'s rows are still only the one he did', !(await expectations()).some((e) => e.toolId === ORCHARD) && same(rows.map((r) => r.key), [exId(NEW.id)]), { heldNow: (await expectations()).filter((e) => e.toolId === ORCHARD).length, rows });
  }
  await close();

  // ════ 3: closed and opened ═════════════════════════════════════════════════
  await launch();
  await useModel();
  await settle();
  {
    const h = await habits(); const v = await told();
    const left = await sql('SELECT key FROM companion_observations WHERE key IN (?, ?, ?)', [AHEAD, BEHIND, KEEP].map((x) => exId(x.id)));
    check('E. after the app is closed and opened the three forgotten are still forgotten (no used habit, no observations), the habit kept is still seen 2, and his verdicts are as they were (not now 3, running 3)', !!h && !h.some((x) => [AHEAD, BEHIND, KEEP].some((y) => x.key === exId(y.id)) && x.used) && left.length === 0 && habitOf(h, NEW)?.seen === 2 && !!v && v.length === 1 && v[0].notNow === 3 && v[0].notNowRunning === 3 && v[0].doIt === 1, { habits: h, verdicts: v, observationsLeft: left.length });
    const opened = await openLearned();
    const p = await learned(); const rn = rowWith(p, NEW.objective);
    check('F. and the Learned page shows the same: the kept habit\'s row with a Forget button, no Forget for the forgotten, his "Do it 1, Not now 3, Stop 0"', opened.ok && !!rn && usedWord(rn) === 'Not used yet' && p.forgets.length === 1 && has(p.forgets[0].name, NEW.objective) && has(p.text, 'Do it 1, Not now 3, Stop 0') && fits(p), p ? { rows: p.rows.map((r) => r.text.slice(0, 100)), forgets: p.forgets.map((f) => f.name), text: p.text.slice(0, 300) } : { command: opened, page: 'no agents.learned on screen' });
    await shot('3-learned-reopened.png');
    // H. Agents turned off.
    const off = await enable(AGENTS, false);
    await wait(1500);
    const hOff = await habits(); const vOff = await told();
    check('H. with Agents turned off the service still lists the habits and his verdicts, and the page and its tabs are gone', !off.error && !off.missing && !!h && same(hOff, h) && !!v && same(vOff, v) && p !== null && (await learned()) === null && (await agentsTabs()) === null, { off, habits: hOff, verdicts: vOff, pageBefore: p === null ? 'was not there' : 'was there', pageNow: (await learned()) === null ? 'gone' : 'still shown', tabs: (await agentsTabs())?.length ?? 'gone' });
    await enable(AGENTS, true);
    await wait(1500);
    const again = await openLearned();
    check('H. turned on again, "companion.openLearned" shows the page with the kept habit', again.ok && !!rowWith(await learned(), NEW.objective), { command: again, page: (await learned())?.text.slice(0, 200) ?? 'no agents.learned on screen' });
  }
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await page.screenshot({ path: path.join(shots, 'stopped.png') }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
  ollama.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] ran ${Math.round((Date.now() - started) / 1000)} s; shots: ${shots}`);
process.exit(problems.length ? 1 : 0);
