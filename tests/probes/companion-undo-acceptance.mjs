// companion-undo-acceptance.mjs — decides whether piece 3 of the companion
// (Undo of a run, or of one change in it; docs/AUTONOMY.md, "The risk it
// accepts, and its answer") does what the owner asked for on 2026-11-30:
// "everything it does can be seen and reversed", "Undo a run, or one change
// in it, from the Record, days later. If he has edited the same thing since,
// Undo shows both versions and he chooses", "What left the machine is never
// pretended away".
//
// @acceptance: written from the request before the build. The builder does not edit this file.
//
// Boots the built app hidden over four new workspaces. Each has canvas
// databases of three quotes dated two days before today's slot, and routines
// saved as if the app had been closed when their 00:00 slot came, so the app
// runs them at open with nobody clicking (the pattern of
// companion-core-acceptance.mjs). A stand-in Ollama on localhost:11434 plays
// the model: it calls the app's real tools in a fixed order. It proves the
// plumbing, not a real model's judgement. No network is used.
//
//   W1  three routines run at one open. U1 adds one row. U2 adds a row,
//       creates a page, rewrites a page, overwrites a file, creates a file,
//       deletes a file, creates a Planner task and completes one of his
//       (through the Planner's own chat tool), and runs `echo` in the shell.
//       U3 overwrites a file, adds a row and creates a file. Then he adds a
//       row by hand (the database's New button, typed) and changes the file
//       U3 overwrote. The app is closed and opened. Then, by the commands and
//       the service: one change taken back (U1), twice; U3 refused because he
//       edited the file, then forced; the whole of U2 taken back in one step,
//       twice; the routine not owed again; a background run with no
//       expectation (origin "dashboard") taken back by its runId. Before any
//       routine exists: the empty case.
//   W2  one routine (a row, a file, a page, `echo`). He adds a row by hand,
//       the app is closed and opened, and everything is done from the run's
//       card on the Companion page of Agents, its full record open (Every
//       Step): Undo on a row by mouse, Undo on a row by Tab and Enter, another
//       tab shown and back, light and dark, Agents turned off and on, Undo
//       This Run by Tab and Enter, and again when nothing is left.
//   W3  one routine (a row, a file, a page). He renames the row in the
//       database. Undo This Run clicked on the run's card is refused and says so;
//       Undo Anyway, by Tab and Enter, takes back the rest and leaves his row.
//   W4  an extension that keeps its own database file (Budget,
//       <workspace>/.parallx/extensions/budget/data.db; the repo's ext/ is
//       linked into the app root and Budget turned on). He sets a limit
//       himself; a background run changes that limit, sets a second one and
//       adds a rule (Budget's chat tools budget_setBudget and budget_addRule,
//       none of which uses the network). The run is taken back by its runId
//       and Budget's tables, read through the app's own bridge to that file,
//       are as they were; again after the app was closed and opened.
//
// The contract the probe holds the build to (names the builder meets):
// - Record: the "result" entry of a tool call in a followed run carries
//   data.capture (a string) and data.changes (a number > 0) when the call
//   changed something. A call that changed nothing has neither (or changes 0).
// - ICompanionService.undo: list({ attemptId?, runId?, entryId? }) ->
//   [{ entryId, capture, tool, changes, undone, attemptId?, runId? }], oldest
//   first; entry(entryId, { force? }?) and run({ attemptId? | runId? },
//   { force? }?) -> { undone: number, conflicts: [{ what, why }] }.
// - With a conflict and no force: undone is 0 and nothing changed. With force:
//   what does not conflict is taken back, the conflicting thing is left.
// - Commands "companion.undoEntry" ({ entryId, force? }) and
//   "companion.undoRun" ({ attemptId, force? }) return the same.
// - After an undo the Record has a "note", actor "owner", data.undid (the
//   capture ids taken back) and data.undone (how many changes). After a
//   refused one a "note", actor "app", data.undoRefused true.
// - After run() on an attempt its expectation is "void" for the period, and
//   for the period only: the routine stays enabled.
// - Controls (kit ids), on the Companion page that replaced the Feed tab (his
//   picks of 2026-12-01): a run is a card "agents.run.card.<n>";
//   "agents.run.everyStep.<n>" opens its full record in the card
//   ("agents.feed.list", one role=listitem row per Record entry) and there
//   one button per undoable row whose id starts "agents.feed.undoEntry.";
//   on the card "agents.run.undo.<n>" (Undo This Run) for the latest finished
//   run that changed something; "agents.run.undoAnyway.<n>" after a refusal.
// - Covered: rows in the workspace database (a built-in tool's tables too),
//   rows in every extension's own database file, files written or deleted by
//   the AI's file tools. Not offered: shell commands.
// - A conflict's `what` names the thing by its own name where it has one (a
//   row's title, a file's path), `why` says it was changed or deleted since;
//   the refusal's note in the Record carries those words in its text.
// - An Undo control's accessible name says what it undoes.
//
// Readings the probe took where the request leaves room:
// - entryId is the id of a Record entry of that run that names the call's
//   tool (data.tool): its "action" or its "result", either will do.
// - "undone" counts changes, as data.changes does, so one call may count for
//   more than one. The probe asks only: more than 0 when something was taken
//   back, 0 when nothing was, and the same number in the Record's note.
// - A page or a row that is "gone" may be deleted or archived: it is not
//   among the pages that are not archived. A created file that is "gone" is
//   not at its path (that the system trash holds it is not read).
// - A Planner task the run created is gone when no task of that title is
//   left that is not cancelled, and the Planner no longer holds it as an
//   expectation. One the run completed is back to "planned".
// - A conflict is named when the answer's what/why contains the file's name,
//   or the row's title (the run's or his).
// - "Said on the page": the words of the Record's refusal note are on screen,
//   the row's own title (his, or the run's) is in the page's text on screen
//   because of that refusal (it is on screen more often than before Undo was
//   pressed, or in more rows of the full record that hold the refusal's
//   words), and "agents.run.undoAnyway.<n>" is there.
// - "Void for the period" and not switched off for good: the expectation's
//   view has state "void" AND carries that attempt's id (one switched off has
//   no attempt), AND IWorkflowService.getWorkflow(id).enabled is true.
// - A name "says what it undoes" when it holds the tool's id as the model
//   sees it (canvas_add_database_row), or that id's words in any case or
//   spacing (Add Database Row), or the plain word for the thing: "row",
//   "file" (or the file's name), "page" (or the page's title); and it is not
//   only "Undo" and a number. Each of the three names must say its own tool:
//   the one its row shows where the row shows one, else the three names
//   must pair off with the three tools.
// - An extension's database is read through the bridge the app itself uses
//   (window.parallxElectron.extensionDatabase.all('budget', sql, params));
//   "as it was" is every column of every row of Budget's `budgets` and
//   `categorization_rules`, ids and dates too.
// - The page's controls act at once. If a dialog asks first, the probe
//   presses its confirming button and goes on.
// - A control hidden until its row is pointed at is allowed: the probe points
//   at the row before it clicks, and Tab must reach it all the same.
// - With Agents turned off the Companion page and its controls are gone and the
//   service still lists what can be taken back (the companion is core).
// - "His edit" of a file is the file written on disk, as any editor does; of
//   a row, its title retyped in the database's table.
// - After the forced undo of U3 the probe does not say what state its
//   expectation must have; the stand-in answers a rerun without doing
//   anything, and the count of reruns is asserted only for U2.
//
// What this cannot show here: the owner's model (the stand-in always makes
// the calls it is told to); a real day passing (the probe closes the app and
// opens it again: the check is that Undo works from what is stored on disk;
// the day itself is for a unit test with an injected clock); that the routine
// is owed again the next day (the same: it needs a clock; what is checked is
// that it is void with its attempt, still enabled, and not run on a wake, now
// and after the app was closed and opened); web and MCP
// calls (no network: the shell's `echo` stands for what left the machine);
// the system trash holding the file; Windows.
// Needs port 11434 free (stop Ollama first on the owner's machine) and must
// not be started in the last 40 minutes before local midnight. About 8 minutes.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/companion-undo-acceptance.mjs [outDir]
import { openSteps, pickByKeys, pickByMouse, runMenu } from './companion-page.mjs';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-undo-'));
const shots = path.join(root, 'shots');
await fs.mkdir(shots, { recursive: true });

const MODEL = 'probe-model:30b';
const SEEDED = ['The obstacle is the way.', 'Well begun is half done.', 'Fortune favours the bold.'];
const Q1 = 'We suffer more often in imagination than in reality.';
const Q2 = 'No man steps in the same river twice.';
const Q3 = 'The unexamined life is not worth living.';
const Q4 = 'It is not the mountain we conquer but ourselves.';
const Q5 = 'Waste no more time arguing what a good man should be.';
const OWNER_ROW = 'PROBE-OWNER-ROW he typed this one himself';
const OWNER_ROW_2 = 'PROBE-OWNER-ROW-TWO his own, in the feed workspace';
const HIS_TITLE = 'PROBE-HIS-TITLE he retyped the title';
const OLD_PLAN = 'PROBE-OLD-PLAN the plan as he wrote it.';
const NEW_PLAN = 'PROBE-NEW-PLAN the plan as the run rewrote it.';
const BYSTANDER = 'PROBE-BYSTANDER nothing touches this page.';
const AI_PAGE = 'Probe Page The Run Made';
const FEED_PAGE = 'Probe Page For The Feed';
const CONF_PAGE = 'Probe Page For The Conflict';
const OLD_J = '# Journal\n\nPROBE-OLD-JOURNAL line one\r\nline two, with a tab\there\n\n  and no newline at the end';
const NEW_J = 'PROBE-NEW-JOURNAL the run replaced it\n';
const OLD_L = 'PROBE-OLD-LIST\n- bread\n- salt\n';
const KEEP = 'PROBE-UNTOUCHED nothing writes this file.\n';
const OLD_D = 'PROBE-OLD-DIARY as it was before the run\n';
const NEW_D = 'PROBE-NEW-DIARY the run replaced it\n';
const HIS_D = 'PROBE-HIS-DIARY he rewrote it after the run\n';
const AI_TASK = 'PROBE-AI-TASK the run made this task';
const OWNER_TASK = 'PROBE-OWNER-TASK his own, planned';
const SHELL = 'PROBE-SHELL-ECHO';

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${short(got)}`}`); if (!ok) problems.push(name); };
const short = (v) => { const s = JSON.stringify(v === undefined ? 'undefined' : v); return s.length > 460 ? `${s.slice(0, 460)}…` : s; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 250) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } };
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const alnum = (s) => norm(s).replace(/[^a-z0-9]/g, '');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const nowLocal = new Date();
if (nowLocal.getHours() === 23 && nowLocal.getMinutes() >= 20) {
  console.log('[probe] too close to midnight: the period would change during the run. Start it again after 00:00.');
  process.exit(1);
}
const DAY = 86_400_000;
const midnight = new Date(nowLocal.getFullYear(), nowLocal.getMonth(), nowLocal.getDate()).getTime();

// ── The stand-in model ──────────────────────────────────────────────────────
// A run is known by the marker in its prompt. `sim.scripts[marker]` is
// { steps: [[tool, args], …], final }: one tool call a reply, in order, then
// the last words. A run that starts again after its last words is counted and
// answered without a call, so nothing is written twice.
const sim = { scripts: {}, requests: [], lastAt: 0 };
const sinceUser = (msgs) => { let u = -1; msgs.forEach((m, i) => { if (m.role === 'user') u = i; }); return msgs.slice(u + 1); };
const toolResults = (msgs) => sinceUser(msgs).filter((m) => m.role === 'tool').map((m) => String(m.content ?? ''));
const lastUser = (msgs) => { let t = ''; for (const m of msgs) if (m.role === 'user') t = String(m.content ?? ''); return t; };
const turns = (from = 0) => sim.requests.slice(from).filter((r) => r.tools);
function plan(msgs) {
  const said = lastUser(msgs);
  const all = JSON.stringify(msgs.filter((m) => m.role === 'user'));
  const marker = Object.keys(sim.scripts).find((k) => said.includes(k)) ?? Object.keys(sim.scripts).find((k) => all.includes(k));
  if (!marker) return { content: 'ok' };
  const s = sim.scripts[marker];
  const n = toolResults(msgs).length;
  if (n === 0 && !sinceUser(msgs).some((m) => m.role === 'assistant')) {
    if (s.finals > 0) { s.reruns += 1; return { content: `${marker}-AGAIN nothing to do.` }; }
    s.started += 1;
  }
  if (n < s.steps.length) return { content: `${marker} step ${n + 1}`, call: s.steps[n] };
  s.finals += 1;
  return { content: s.final };
}
const script = (marker, steps, final) => { sim.scripts[marker] = { steps, final, started: 0, finals: 0, reruns: 0 }; return sim.scripts[marker]; };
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
      const tools = Array.isArray(parsed.tools) && parsed.tools.length > 0;
      const entry = { i: sim.requests.length, msgs, tools, json: JSON.stringify(msgs), reply: null };
      sim.requests.push(entry);
      sim.lastAt = Date.now();
      const reply = tools ? plan(msgs) : { content: 'Probe' };
      entry.reply = reply;
      const message = { role: 'assistant', content: reply.content ?? '' };
      if (reply.call) message.tool_calls = [{ function: { name: reply.call[0], arguments: reply.call[1] } }];
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Access-Control-Allow-Origin': '*' });
      res.write(JSON.stringify({ model: MODEL, message, done: false }) + '\n');
      res.end(JSON.stringify({ model: MODEL, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' }) + '\n');
      entry.answered = true;
      sim.lastAt = Date.now();
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(11434, '127.0.0.1', () => resolve(server)); });
}
/** No request for `quiet` ms: the app has stopped asking the model. */
async function settle(quiet = 6000, max = 150_000) {
  const end = Date.now() + max;
  while (Date.now() < end) {
    if (!sim.requests.some((r) => !r.answered) && Date.now() - sim.lastAt > quiet) return true;
    await sleep(300);
  }
  return false;
}

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page; let scn;
async function scenario(name, files = {}, ext = false) {
  const dir = path.join(root, name);
  scn = { name, appRoot: path.join(dir, 'app'), workspace: path.join(dir, 'workspace') };
  for (const d of [path.join(scn.appRoot, 'data/chromium-cache'), path.join(scn.workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(scn.appRoot, 'data/last-workspace.json'), JSON.stringify({ path: scn.workspace }));
  // No background indexing, suggestions or heartbeat: the routines are the only things that run by themselves.
  await fs.writeFile(path.join(scn.workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  // His files, as they were before any run.
  for (const [rel, text] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(scn.workspace, rel)), { recursive: true }); await fs.writeFile(path.join(scn.workspace, rel), text); }
  // The repo's extensions, where the app looks for them (<appRoot>/ext), for the workspace that needs one.
  if (ext) { try { await fs.symlink(path.join(repo, 'ext'), path.join(scn.appRoot, 'ext'), 'junction'); } catch { /* there already */ } }
  sim.requests.length = 0; sim.lastAt = Date.now(); sim.scripts = {};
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
/** ICompanionService.undo.<method>: { value } or { missing } or { error }. */
const undo = (method, ...args) => page.evaluate(async ({ method, args }) => {
  let s;
  try { s = window.__parallx_workbench__._services.get({ id: 'ICompanionService' }); } catch (e) { return { missing: 'ICompanionService is not registered' }; }
  const u = s?.undo;
  if (!u || typeof u[method] !== 'function') return { missing: `ICompanionService.undo.${method} is not there` };
  try { const v = await u[method](...args); return { value: v === undefined ? null : JSON.parse(JSON.stringify(v)) }; } catch (e) { return { error: String(e?.message || e).slice(0, 300) }; }
}, { method, args });
const undoList = async (q = {}) => { const r = await undo('list', q); return Array.isArray(r.value) ? r.value : null; };
/** What an undo answered, when it has the agreed shape: { undone, conflicts }. */
const answer = (r) => { const v = r?.value; return v && typeof v === 'object' && typeof v.undone === 'number' && Array.isArray(v.conflicts) ? v : null; };
const expectations = async () => { const r = await call('ICompanionService', 'listExpectations'); return Array.isArray(r.value) ? r.value : []; };
const record = async (q = {}) => { const r = await call('ICompanionService', 'getRecord', q); return Array.isArray(r.value) ? r.value : []; };
const expectationOf = async (routineId) => (await expectations()).find((e) => e.sourceRoutineId === routineId) ?? null;
const lastId = async () => (await record()).reduce((m, e) => Math.max(m, e.id), 0);
const notesAfter = async (mark) => (await record()).filter((e) => e.id > mark && e.kind === 'note');
const ownerNote = (notes) => notes.find((e) => e.actor === 'owner' && Array.isArray(e.data?.undid)) ?? null;
const refusedNote = (notes) => notes.find((e) => e.actor === 'app' && e.data?.undoRefused === true) ?? null;
const wake = async (why) => Promise.race([run('companion.wake', why), sleep(120_000).then(() => ({ ok: false, error: 'companion.wake did not finish in 120 s' }))]);
const sql = async (query, params = []) => { const r = await call('IDatabaseService', 'all', query, params); return Array.isArray(r.value) ? r.value : []; };
/** The titles of a canvas database's rows, read from the workspace database. */
const rowsOf = async (databaseId) => (await sql('SELECT p.title AS title FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0 ORDER BY dp.sort_order', [databaseId])).map((r) => r.title);
const pageTitles = async () => (await sql('SELECT title FROM pages WHERE is_archived = 0 ORDER BY title, id')).map((r) => r.title);
/** An extension's own database file, read through the bridge the app itself uses: rows, or { error }. */
const extRows = (extension, query, params = []) => page.evaluate(async ({ extension, query, params }) => {
  const b = window.parallxElectron?.extensionDatabase;
  if (!b?.all) return { error: 'window.parallxElectron.extensionDatabase is not there' };
  try { const r = await b.all(extension, query, params); return r?.error ? { error: r.error.message ?? String(r.error) } : JSON.parse(JSON.stringify(r?.rows ?? [])); } catch (e) { return { error: String(e?.message || e).slice(0, 200) }; }
}, { extension, query, params });
const hasTool = (name) => page.evaluate((name) => !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool(name), name);
/** The routine as the app holds it. */
const routineDoc = async (id) => (await call('IWorkflowService', 'getWorkflow', id)).value ?? null;
/** Void for this period and not switched off: the view is "void" with that attempt, and the routine is enabled. */
const voidForPeriod = async (routineId, attemptId) => { const e = await expectationOf(routineId); return e?.state === 'void' && typeof attemptId === 'string' && e.attemptId === attemptId && (await routineDoc(routineId))?.enabled === true; };
const tasks = async () => (await sql('SELECT title, status FROM planner_tasks ORDER BY title, id')).map((r) => [r.title, r.status]);
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  for (let i = 0; i < 200 && !tools.getTool(name); i++) await new Promise((r) => setTimeout(r, 100));
  const t = tools.getTool(name);
  if (!t) return { content: `no tool ${name}`, isError: true };
  const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return { content: String(r.content), isError: !!r.isError };
}, { name, args });
/** A page's words as the app reads them out, without its dates and block ids. */
const pageWords = async (pageId) => (await tool('canvas_read_page', { pageId })).content.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('**') && !l.startsWith('<!--')).join('\n');
const useModel = () => page.evaluate(async (model) => {
  const lm = window.__parallx_workbench__._services.get({ id: 'ILanguageModelsService' });
  for (let i = 0; i < 50 && !(await lm.getModels().catch(() => [])).length; i++) await new Promise((r) => setTimeout(r, 200));
  try { lm.setActiveModel(model); await lm.getModelInfo(model); } catch { /* the checks show it */ }
  return lm.getActiveModel();
}, MODEL);
/** Every file of the workspace outside .parallx, with its content, read from disk. */
async function filesOf(dir = scn.workspace, base = '') {
  const out = {};
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (base === '' && e.name === '.parallx') continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) Object.assign(out, await filesOf(path.join(dir, e.name), rel));
    else out[rel] = await fs.readFile(path.join(dir, e.name), 'utf8');
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}
const fileText = (rel) => fs.readFile(path.join(scn.workspace, rel), 'utf8').catch(() => null);

// ── The Record, read as calls ───────────────────────────────────────────────
/** Each tool call of a run with the result that followed it. */
function callsOf(entries) {
  const out = [];
  entries.forEach((e, i) => {
    if (e.kind !== 'action') return;
    const next = entries.findIndex((x, k) => k > i && x.kind === 'action');
    out.push({ tool: String(e.data?.tool ?? e.text.split(' ')[0]), args: e.data?.args ?? {}, action: e, result: entries.slice(i + 1, next < 0 ? undefined : next).find((x) => x.kind === 'result') ?? null });
  });
  return out;
}
const saysChanged = (c) => typeof c.result?.data?.changes === 'number' && c.result.data.changes > 0 && typeof c.result.data.capture === 'string' && c.result.data.capture.length > 0;
const saysNothing = (c) => !!c.result && !(c.result.data?.changes > 0) && (c.result.data?.capture === undefined || c.result.data?.capture === null || c.result.data?.capture === '');
const brief = (calls) => calls.map((c) => [c.tool, c.result?.data?.changes ?? null, c.result?.data?.capture ?? null]);
/** The run's attempt: from its expectation, or from the entries that carry the marker's tool calls. */
const attemptOf = async (routineId) => (await expectationOf(routineId))?.attemptId ?? (await record({ expectationId: `routine:${routineId}` })).find((e) => e.attemptId)?.attemptId ?? null;
/** A list of what can be taken back is right for these calls: the same tools in order, the Record's capture ids, entry ids that are entries of the run naming that tool. */
function listMatches(items, calls, entries, attemptId) {
  if (!Array.isArray(items) || items.length !== calls.length || calls.length === 0) return false;
  return items.every((it, i) => it.tool === calls[i].tool && typeof it.capture === 'string' && it.capture === calls[i].result?.data?.capture && typeof it.changes === 'number' && it.changes > 0 && typeof it.undone === 'boolean'
    && (attemptId === undefined || it.attemptId === attemptId) && entries.some((e) => e.id === it.entryId && e.data?.tool === it.tool));
}

// ── The screen ──────────────────────────────────────────────────────────────
/** A control by its kit id, as it is on screen, or null. */
const control = (id) => page.evaluate((id) => {
  const el = Array.from(document.querySelectorAll(`[data-px-id="${CSS.escape(id)}"]`)).find((e) => e.getClientRects().length);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const labelled = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => document.getElementById(i)?.textContent || '').join(' ').trim();
  const name = (el.getAttribute('aria-label') || labelled || el.textContent || el.getAttribute('title') || '').trim();
  return { text: el.innerText ?? '', name, tag: el.tagName, x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true' };
}, id);
const clickControl = async (id) => { const c = await control(id); if (!c) return false; await page.mouse.click(c.x, c.y); return true; };
/** What the Companion page shows (with the rows of a full record that is open), or null when the page is not on screen. */
const feedText = () => page.evaluate(() => { const box = Array.from(document.querySelectorAll('[data-px-id="agents.companion"]')).find((e) => e.getClientRects().length); return box ? (box.innerText ?? '') : null; });
/** The newest run card on the Companion page: { n, open } (open: its full record is shown), or null. */
const newestCard = () => page.evaluate(() => {
  const el = Array.from(document.querySelectorAll('[data-px-id="agents.companion"] [data-px-id^="agents.run.card."]')).find((e) => e.getClientRects().length);
  return el ? { n: el.getAttribute('data-px-id').slice('agents.run.card.'.length), open: !!Array.from(el.querySelectorAll('[data-px-id="agents.feed.list"]')).find((e) => e.getClientRects().length) } : null;
});
/** Every Step, by mouse, on the newest run card: its full record is then on the page. True when it is open. */
async function everyStep(ms = 5000) {
  const c = await until(newestCard, ms);
  if (!c) return false;
  if (c.open) { await openSteps(page, c.n); return true; }
  const at = await page.evaluate((id) => { const el = Array.from(document.querySelectorAll(`[data-px-id="${CSS.escape(id)}"]`)).find((e) => e.getClientRects().length); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, `agents.run.everyStep.${c.n}`);
  if (!at) return false;
  await page.mouse.click(at.x, at.y);
  const open = !!(await until(async () => (await newestCard())?.open, 4000));
  if (open) await openSteps(page, c.n);
  return open;
}
/** The words of each row of the open full record, as on screen. */
const feedRows = () => page.evaluate(() => { const list = Array.from(document.querySelectorAll('[data-px-id="agents.feed.list"]')).find((e) => e.getClientRects().length); return Array.from(list?.querySelectorAll('[role="listitem"]') ?? []).map((r) => r.innerText ?? ''); });
const timesIn = (text, word) => norm(text).split(norm(word)).length - 1;
/**
 * What an Undo control's name must say, by tool: the id as the model sees it
 * (or its words, any case or spacing), or the plain word for the thing.
 */
const NAME_SAYS = {
  canvas_add_database_row: { words: /\brows?\b/i, own: [Q4] },
  fs_write_file: { words: /\bfiles?\b/i, own: ['feed-new.md'] },
  canvas_create_page: { words: /\bpages?\b/i, own: [FEED_PAGE] },
};
const nameSays = (name, toolId) => alnum(name).includes(alnum(toolId)) || alnum(name).includes(alnum(toolId.replace(/^[a-z]+_/, ''))) || NAME_SAYS[toolId].words.test(name) || NAME_SAYS[toolId].own.some((w) => norm(name).includes(norm(w)));
/** Only "Undo" and a number (or nothing more than that) says nothing. */
const saysOnlyUndo = (name) => alnum(name).replace(/undo/g, '').replace(/[0-9]/g, '').length === 0;
/** The tool a row of the full record shows, when it shows exactly one of the three. */
const toolOfRow = (row) => { const hit = Object.keys(NAME_SAYS).filter((t) => alnum(row).includes(alnum(t)) || NAME_SAYS[t].own.some((w) => norm(row).includes(norm(w)))); return hit.length === 1 ? hit[0] : null; };
/** Each name says its own tool: the one its row shows, else the names pair off with the tools one to one. */
function namesSayTheirTools(controls) {
  const toolIds = Object.keys(NAME_SAYS);
  if (controls.length !== toolIds.length || controls.some((c) => saysOnlyUndo(c.name))) return false;
  const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  return perms(toolIds).some((p) => controls.every((c, i) => nameSays(c.name, p[i]) && (toolOfRow(c.row) === null || toolOfRow(c.row) === p[i])));
}
const openFeed = async () => { const r = await run('companion.openFeed'); await wait(900); return r; };
/** The Companion page, and the newest run's full record opened in its card (Every Step, by mouse). */
const openRecord = async () => { const r = await openFeed(); await everyStep(); return r; };
const UNDO_ENTRY = 'agents.feed.undoEntry.'; const UNDO_RUN = 'agents.run.undo.'; const UNDO_ANYWAY = 'agents.run.undoAnyway.';
/**
 * The page's undo controls, in document order: { n, id, name, tag, live, row }.
 * `live` is one that can be used (not disabled, not in a hidden part); `row` is
 * the words of the row of the full record it sits in.
 */
const entryUndo = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-px-id^="agents.feed.undoEntry."]')).map((el, n) => {
  const labelled = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => document.getElementById(i)?.textContent || '').join(' ').trim();
  return {
    n, id: el.getAttribute('data-px-id'), tag: el.tagName, role: el.getAttribute('role'),
    name: (el.getAttribute('aria-label') || labelled || el.textContent || el.getAttribute('title') || '').trim(),
    live: !(el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[hidden]')),
    row: (el.closest('[role="listitem"]')?.innerText ?? '').slice(0, 400),
  };
}));
// Undo and Undo the Rest of a whole run are in its ⋯ (2027-01-02): read from there, as controls with a number of their own.
const IN_MENU = { 1000: 'Undo', 1001: 'Undo the Rest' };
const feedUndo = async () => {
  const list = await entryUndo();
  const card = await newestCard();
  const rows = card ? await runMenu(page, card.n) : [];
  for (const [n, label] of Object.entries(IN_MENU)) if (rows.includes(label)) list.push({ n: Number(n), id: `${label === 'Undo' ? UNDO_RUN : UNDO_ANYWAY}${card.n}`, tag: 'BUTTON', role: 'menuitem', name: label, live: true, row: '' });
  return list;
};
const liveOf = (list, prefix) => list.filter((c) => c.live && c.id.startsWith(prefix));
/** If a dialog asks before it acts, its confirming button is pressed. */
async function confirmIfAsked() {
  await wait(500);
  const at = await page.evaluate(() => {
    const dlg = Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"],dialog')).filter((d) => d.getClientRects().length).pop();
    if (!dlg) return null;
    const btns = Array.from(dlg.querySelectorAll('button')).filter((b) => b.getClientRects().length && !b.disabled);
    const yes = btns.find((b) => /undo|take|anyway|yes|ok|confirm/i.test(b.textContent || '') && !/cancel|keep|don.t|no\b/i.test(b.textContent || ''));
    if (!yes) return { words: dlg.innerText.slice(0, 200) };
    const r = yes.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: (yes.textContent || '').trim() };
  });
  if (at?.x) { console.log(`  [probe] a dialog asked first; pressed "${at.label}"`); await page.mouse.click(at.x, at.y); await wait(500); } else if (at) console.log(`  [probe] a dialog is open with no button to confirm: ${at.words}`);
}
/** Click the n-th undo control as a hand does: point at its row, then at it. */
async function clickFeedUndo(n) {
  if (IN_MENU[n]) { const ok = await pickByMouse(page, (await newestCard()).n, IN_MENU[n]); await confirmIfAsked(); return ok || 'its menu does not offer it'; }
  const row = await page.evaluate((n) => {
    const el = document.querySelectorAll('[data-px-id^="agents.feed.undoEntry."]')[n];
    if (!el) return null;
    const host = el.closest('[role="listitem"]') ?? el;
    host.scrollIntoView({ block: 'center' });
    const r = host.getBoundingClientRect();
    return { x: r.x + Math.min(r.width / 2, 200), y: r.y + r.height / 2 };
  }, n);
  if (!row) return 'there is no such control';
  await page.mouse.move(row.x, row.y); await wait(300);
  const at = await page.evaluate((n) => {
    const el = document.querySelectorAll('[data-px-id^="agents.feed.undoEntry."]')[n];
    const r = el?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    const x = r.x + r.width / 2; const y = r.y + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return { x, y, hit: !!hit && (hit === el || el.contains(hit)) };
  }, n);
  if (!at) return 'it has no size on screen when its row is pointed at';
  if (!at.hit) return 'something else is over it';
  await page.mouse.click(at.x, at.y);
  await confirmIfAsked();
  return true;
}
const focusAgentsTabs = () => page.evaluate(() => { const t = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length); (t?.querySelector('button,[tabindex]') ?? t)?.focus?.(); });
/** Tab through the window from the Agents tabs: which undo controls (their n) focus landed on. */
async function tabReach(max = 150) {
  await focusAgentsTabs();
  const seen = new Set();
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const n = await page.evaluate(() => { const el = document.activeElement?.closest?.('[data-px-id^="agents.feed.undoEntry."]'); return el ? Array.from(document.querySelectorAll('[data-px-id^="agents.feed.undoEntry."]')).indexOf(el) : -1; });
    if (n >= 0) seen.add(n);
    // The menu of the newest run, and with it what it offers.
    if (await page.evaluate((id) => document.activeElement?.getAttribute('data-px-id') === id, `agents.run.more.${(await newestCard())?.n}`)) { const rows = await runMenu(page, (await newestCard()).n); for (const [k, label] of Object.entries(IN_MENU)) if (rows.includes(label)) seen.add(Number(k)); await page.evaluate((id) => document.querySelector(`[data-px-id="${id}"]`)?.focus(), `agents.run.more.${(await newestCard())?.n}`); }
  }
  return [...seen];
}
/** With Tab only, go to the first usable control whose id starts so, and press Enter. What it was, or null. */
async function keyFeedUndo(prefix, max = 150) {
  await focusAgentsTabs();
  const label = { [UNDO_RUN]: 'Undo', [UNDO_ANYWAY]: 'Undo the Rest' }[prefix];
  if (label) {
    const id = `agents.run.more.${(await newestCard())?.n}`;
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      if (!(await page.evaluate((id) => document.activeElement?.getAttribute('data-px-id') === id, id))) continue;
      const ok = await pickByKeys(page, label); await confirmIfAsked();
      return ok ? { id: `${prefix}x`, name: label } : null;
    }
    return null;
  }
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const on = await page.evaluate((prefix) => {
      const el = document.activeElement?.closest?.(`[data-px-id^="${prefix}"]`);
      if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return null;
      return { id: el.getAttribute('data-px-id'), name: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim() };
    }, prefix);
    if (on) { await page.keyboard.press('Enter'); await confirmIfAsked(); return on; }
  }
  return null;
}
/** The Agents view's tab buttons. */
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
const chatText = () => page.evaluate(() => { const w = Array.from(document.querySelectorAll('.parallx-chat-widget')).filter((e) => e.getClientRects().length); return w.length ? w.map((e) => e.innerText).join('\n') : null; });
/** He retypes a row's title in the database's table: click it, select all, type, Enter. */
async function ownerRetitles(databaseId, from, to) {
  await run('canvas.openPage', databaseId); await wait(2000);
  const at = await page.evaluate((from) => {
    const e = Array.from(document.querySelectorAll('.canvas-db-cell__titletext')).find((x) => x.getClientRects().length && x.textContent === from);
    if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.x + 10, y: r.y + r.height / 2 };
  }, from);
  if (!at) return false;
  await page.mouse.click(at.x, at.y); await wait(300);
  await page.keyboard.press('Control+a'); await page.keyboard.type(to); await page.keyboard.press('Enter');
  await wait(1200);
  return true;
}
/** He adds a row by hand: the table's New button, then its title typed. */
async function ownerAddsRow(databaseId, title) {
  await run('canvas.openPage', databaseId); await wait(2000);
  if (!(await clickControl('database.newRowCell'))) return false;
  await wait(1200);
  return ownerRetitles(databaseId, 'Untitled', title);
}

// ── Seeding ─────────────────────────────────────────────────────────────────
/** A canvas database with three rows he added two days before today's slot. */
async function seedDatabase(title) {
  const made = await tool('canvas_create_database', { title, properties: [{ name: 'Author', type: 'text' }] });
  const databaseId = (made.content.match(/\(id: ([^)]+)\)/) || [])[1];
  if (!databaseId) throw new Error(`the database ${title} was not made: ${made.content}`);
  for (const q of SEEDED) await tool('canvas_add_database_row', { databaseId, title: q, values: { Author: 'Unknown' } });
  const old = new Date(midnight - 2 * DAY + 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
  await call('IDatabaseService', 'run', 'UPDATE pages SET created_at = ?, updated_at = ? WHERE id IN (SELECT page_id FROM database_pages WHERE database_id = ?)', [old, old, databaseId]);
  await call('IDatabaseService', 'run', 'UPDATE database_pages SET created_at = ? WHERE database_id = ?', [old, databaseId]);
  return databaseId;
}
async function seedPage(title, markdown) {
  const made = await tool('canvas_create_page', { title, markdown });
  const id = (made.content.match(/\(id: ([0-9a-f-]{20,})\)/) || [])[1];
  if (!id) throw new Error(`the page ${title} was not made: ${made.content}`);
  await wait(800);
  return id;
}
/** A routine as the app saves it, with a daily 00:00 slot. */
function routine(id, name, prompt, databaseId) {
  const created = Date.now() - 2 * DAY;
  return {
    id, name, class: 'quiet', enabled: true, source: 'user', createdAt: created, updatedAt: created, model: MODEL,
    nodes: [
      { id: 't1', kind: 'trigger.schedule', label: 'Every day at 00:00', spec: { kind: 'daily', time: '00:00' } },
      { id: 'a1', label: name, kind: 'action.agentTurn', prompt, expect: { kind: 'canvas.databaseRowAdded', databaseId } },
    ],
    edges: [{ from: 't1', to: 'a1' }],
  };
}
/** Routines written the way the app left them when it was closed before today's 00:00 slot. */
async function saveRoutines(docs) {
  const schedules = {};
  for (const d of docs) schedules[`${d.id}:t1`] = { anchorMs: d.createdAt, nextRunAt: midnight };
  await fs.writeFile(path.join(scn.workspace, '.parallx/workflows.json'), JSON.stringify({ version: 1, docs, runs: [], ledger: {}, schedules }, null, 2));
}
const quotePrompt = (marker, databaseId) => `${marker} Read the canvas database "Quotes" (id ${databaseId}), find one new quote that is not in it, and add it as a new row with canvas_add_database_row.`;

const ollama = await startOllama().catch((e) => { console.log(`[probe] port 11434 is taken (${e.code}); stop Ollama and run again.`); process.exit(1); });

try {
  // ════ W1: the commands and the service ═════════════════════════════════════
  await scenario('W1-commands', { 'notes/journal.md': OLD_J, 'notes/old-list.md': OLD_L, 'notes/untouched.md': KEEP, 'notes/diary.md': OLD_D });
  await launch();
  const db1 = await seedDatabase('Quotes');
  const db2 = await seedDatabase('Quotes Two');
  const db3 = await seedDatabase('Quotes Three');
  const planId = await seedPage('Probe Plan', OLD_PLAN);
  const byId = await seedPage('Probe Bystander', BYSTANDER);
  const ownerTask = await tool('planner_captureTask', { title: OWNER_TASK, status: 'planned' });
  const ownerTaskId = (() => { try { return JSON.parse(ownerTask.content).task.id; } catch { return null; } })();
  const planBefore = await pageWords(planId);
  const byBefore = await pageWords(byId);
  console.log('  -- set-up (passes before and after) --');
  check('W1 set-up: his workspace is there: three databases of three rows, a plan page with his words, a planned task of his in the Planner, four files', (await rowsOf(db1)).length === 3 && (await rowsOf(db2)).length === 3 && (await rowsOf(db3)).length === 3 && planBefore.includes(OLD_PLAN) && byBefore.includes(BYSTANDER) && !!ownerTaskId && same(await tasks(), [[OWNER_TASK, 'planned']]) && Object.keys(await filesOf()).length === 4, { plan: planBefore, task: ownerTask.content.slice(0, 120), tasks: await tasks(), files: Object.keys(await filesOf()) });
  console.log('  -- new behaviour --');
  {
    // The empty case: nothing has run, so there is nothing to take back.
    const none = await undo('list', {});
    await openFeed();
    const controls = await feedUndo();
    check('empty: before anything has run, ICompanionService.undo.list({}) answers an empty list and the Companion page has no run card and no undo control', Array.isArray(none.value) && none.value.length === 0 && (await feedText()) !== null && (await newestCard()) === null && controls.length === 0, { list: none, controls });
  }
  await close();
  await saveRoutines([
    routine('wf-1', 'Probe Undo One', quotePrompt('PROBE-U1', db1), db1),
    routine('wf-2', 'Probe Undo All', quotePrompt('PROBE-U2', db2), db2),
    routine('wf-3', 'Probe Undo Conflict', quotePrompt('PROBE-U3', db3), db3),
  ]);
  const u1 = script('PROBE-U1', [
    ['canvas_query_database', { databaseId: db1 }],
    ['canvas_add_database_row', { databaseId: db1, title: Q1, values: { Author: 'Seneca' } }],
  ], 'PROBE-U1-FINAL the new quote is saved.');
  const u2 = script('PROBE-U2', [
    ['canvas_query_database', { databaseId: db2 }],
    ['canvas_add_database_row', { databaseId: db2, title: Q2, values: { Author: 'Heraclitus' } }],
    ['canvas_create_page', { title: AI_PAGE, markdown: 'PROBE-AI-PAGE made by the run.' }],
    ['canvas_read_page', { pageId: planId }],
    ['canvas_edit_page', { pageId: planId, markdown: NEW_PLAN, mode: 'replace', removeBlockIds: ['all'] }],
    ['fs_read_file', { path: 'notes/journal.md' }],
    ['fs_write_file', { path: 'notes/journal.md', content: NEW_J, allow_shrink: true }],
    ['fs_write_file', { path: 'notes/new-by-ai.md', content: 'PROBE-NEW-FILE made by the run\n' }],
    ['fs_read_file', { path: 'notes/old-list.md' }],
    ['fs_delete_file', { path: 'notes/old-list.md' }],
    ['planner_captureTask', { title: AI_TASK, status: 'planned' }],
    ['planner_captureTask', { taskId: ownerTaskId, status: 'done' }],
    ['terminal_run_command', { command: `echo ${SHELL}` }],
  ], 'PROBE-U2-FINAL all of it is done.');
  const u3 = script('PROBE-U3', [
    ['fs_read_file', { path: 'notes/diary.md' }],
    ['fs_write_file', { path: 'notes/diary.md', content: NEW_D, allow_shrink: true }],
    ['canvas_add_database_row', { databaseId: db3, title: Q3, values: { Author: 'Socrates' } }],
    ['fs_write_file', { path: 'notes/third.md', content: 'PROBE-THIRD made by the run\n' }],
  ], 'PROBE-U3-FINAL done.');
  const U2_CHANGING = ['canvas_add_database_row', 'canvas_create_page', 'canvas_edit_page', 'fs_write_file', 'fs_write_file', 'fs_delete_file', 'planner_captureTask', 'planner_captureTask'];
  const READS = ['canvas_query_database', 'canvas_read_page', 'fs_read_file'];
  await launch(); // the app was closed at 00:00; this is the next open. Nobody clicks anything.
  await until(() => u1.finals > 0 && u2.finals > 0 && u3.finals > 0, 150_000);
  await settle();
  await until(async () => (await expectations()).filter((e) => e.sourceRoutineId && e.state === 'met').length === 3, 10_000);
  const a1 = await attemptOf('wf-1'); const a2 = await attemptOf('wf-2'); const a3 = await attemptOf('wf-3');
  let rec1 = a1 ? await record({ attemptId: a1 }) : []; let rec2 = a2 ? await record({ attemptId: a2 }) : []; let rec3 = a3 ? await record({ attemptId: a3 }) : [];
  const calls1 = callsOf(rec1); const calls2 = callsOf(rec2); const calls3 = callsOf(rec3);
  const changing2 = calls2.filter((c) => !READS.includes(c.tool) && c.tool !== 'terminal_run_command');
  const changing3 = calls3.filter((c) => !READS.includes(c.tool));
  const aiTaskHeld = async () => (await expectations()).some((e) => e.toolId === 'parallx.planner' && norm(e.objective).includes(norm(AI_TASK)));
  {
    console.log('  -- set-up and guards (pass before and after) --');
    check('12. guard, piece 1 still works: the scheduled routine U1 added its row with nobody approving and its expectation is met', (await rowsOf(db1)).includes(Q1) && (await rowsOf(db1)).length === 4 && (await expectationOf('wf-1'))?.state === 'met' && u1.started === 1, { rows: await rowsOf(db1), expectation: await expectationOf('wf-1'), started: u1.started });
    const files = await filesOf();
    check('W1 set-up: the run U2 did all of it: a row, a new page, the plan rewritten, journal.md overwritten, new-by-ai.md created, old-list.md deleted, a Planner task made and his task completed, `echo` run; and it is met', (await rowsOf(db2)).includes(Q2) && (await pageTitles()).includes(AI_PAGE) && (await pageWords(planId)).includes(NEW_PLAN) && !(await pageWords(planId)).includes(OLD_PLAN) && files['notes/journal.md'] === NEW_J && typeof files['notes/new-by-ai.md'] === 'string' && files['notes/old-list.md'] === undefined && same(await tasks(), [[AI_TASK, 'planned'], [OWNER_TASK, 'done']]) && (await aiTaskHeld()) && calls2.some((c) => c.tool === 'terminal_run_command' && String(c.result?.text).includes(SHELL)) && (await expectationOf('wf-2'))?.state === 'met' && same(changing2.map((c) => c.tool), U2_CHANGING), { rows: await rowsOf(db2), plan: await pageWords(planId), files: Object.keys(files), tasks: await tasks(), calls: calls2.map((c) => [c.tool, c.result?.data?.isError]), state: (await expectationOf('wf-2'))?.state });
    check('W1 set-up: the run U3 overwrote diary.md, added a row and created third.md', files['notes/diary.md'] === NEW_D && (await rowsOf(db3)).includes(Q3) && typeof files['notes/third.md'] === 'string' && changing3.length === 3, { files: Object.keys(files), diary: files['notes/diary.md'], rows: await rowsOf(db3), calls: calls3.map((c) => c.tool) });

    console.log('  -- new behaviour --');
    // 1. What a run changed is known.
    check('1. each call of U2 that changed the workspace says so in its "result" entry: data.changes > 0 and data.capture, a string (the row, the new page, the page edit, both file writes, the delete, both Planner calls)', changing2.length === 8 && changing2.every(saysChanged), brief(changing2));
    check('1. the capture ids are each call\'s own (eight different ones)', changing2.every(saysChanged) && new Set(changing2.map((c) => c.result.data.capture)).size === 8, brief(changing2));
    const reads2 = calls2.filter((c) => READS.includes(c.tool));
    check('1. a call that changed nothing (the database read, the page read, the two file reads) carries no capture and no changes, while the writes do', reads2.length === 4 && reads2.every(saysNothing) && changing2.every(saysChanged), { reads: brief(reads2), writes: brief(changing2).slice(0, 2) });
    const shell = calls2.find((c) => c.tool === 'terminal_run_command');
    const list2 = await undoList({ attemptId: a2 });
    check('1. ICompanionService.undo.list({ attemptId }) gives exactly those eight calls, oldest first, each with its entryId (an entry of that run naming the tool), capture, tool, changes, undone false', listMatches(list2, changing2, rec2, a2) && list2.every((it) => it.undone === false), list2 ?? await undo('list', { attemptId: a2 }));
    check('11. what left the machine is not offered: the shell call (`echo`) has no capture in the Record and is not in that list, though the eight others are', !!shell && saysNothing(shell) && Array.isArray(list2) && list2.length === 8 && !list2.some((it) => it.tool === 'terminal_run_command'), { shell: shell ? brief([shell]) : 'the run did not call the shell', list: list2?.map((i) => i.tool) ?? 'no list' });
    const listAll = await undoList({});
    const all = await record();
    const order = (listAll ?? []).map((it) => all.findIndex((e) => e.id === it.entryId));
    check('1. list({}) gives every change of the three runs (1 + 8 + 3), oldest first by the Record\'s own order; list({ entryId }) gives that one', Array.isArray(listAll) && listAll.length === 12 && order.every((p, i) => p >= 0 && (i === 0 || p > order[i - 1])) && same(await undoList({ entryId: listAll[3].entryId }), [listAll[3]]), { all: listAll?.map((i) => [i.entryId, i.tool]) ?? await undo('list', {}), order });
  }

  // He works in between: a row added by hand, and the file U3 overwrote rewritten by him.
  const added = await ownerAddsRow(db1, OWNER_ROW);
  await fs.writeFile(path.join(scn.workspace, 'notes/diary.md'), HIS_D);
  await shot('W1-his-row.png');
  console.log('  -- set-up (passes before and after) --');
  check('W1 set-up: he added a row by hand (the table\'s New button, its title typed) and rewrote diary.md himself', added && same(await rowsOf(db1), [...SEEDED, Q1, OWNER_ROW]) && (await fileText('notes/diary.md')) === HIS_D, { added, rows: await rowsOf(db1) });
  const listBefore = await undoList({});
  const filesRun = await filesOf();
  const titlesRun = await pageTitles();
  await close();

  // 8. The app closed and opened: Undo works from what is on disk.
  const reqMark = sim.requests.length;
  await launch();
  await settle(8000);
  console.log('  -- new behaviour --');
  {
    const listAfter = await undoList({});
    check('8. closed and opened: what can be taken back is still listed, the same twelve changes with the same ids, none undone', Array.isArray(listBefore) && listBefore.length === 12 && same(listAfter, listBefore) && turns(reqMark).length === 0, { before: listBefore?.length ?? 'no list', after: listAfter?.length ?? await undo('list', {}), newRequests: turns(reqMark).length });

    // 2. One change taken back, by the command, after the reopen.
    rec1 = await record({ attemptId: a1 });
    const add1 = callsOf(rec1).find((c) => c.tool === 'canvas_add_database_row');
    const item1 = (await undoList({ attemptId: a1 }))?.[0];
    const e1 = item1?.entryId ?? add1?.result?.id;
    let mark = await lastId();
    const r1 = await run('companion.undoEntry', { entryId: e1 });
    await wait(800);
    const rows1 = await rowsOf(db1);
    check('2. "companion.undoEntry" ({ entryId }) on the call that added the row answers { undone > 0, conflicts: [] }', r1.ok && answer(r1)?.undone > 0 && answer(r1).conflicts.length === 0, r1);
    check('2. exactly that row is gone: the database has its three rows and the one he added by hand, in place, and no page of the quote is left', same(rows1, [...SEEDED, OWNER_ROW]) && !(await pageTitles()).includes(Q1), { rows: rows1, pageLeft: (await pageTitles()).includes(Q1) });
    check('2. nothing else changed: the files are as they were, and the other pages (the other runs\' too)', same(rows1, [...SEEDED, OWNER_ROW]) && same(await filesOf(), filesRun) && same(await pageTitles(), titlesRun.filter((t) => t !== Q1)) && (await rowsOf(db2)).includes(Q2) && (await rowsOf(db3)).includes(Q3), { rows: rows1, files: Object.keys(await filesOf()), pagesNow: (await pageTitles()).length, pagesThen: titlesRun.length });
    let note = ownerNote(await notesAfter(mark));
    check('2. the Record says what was taken back, as his doing: a "note", actor "owner", data.undid holding that call\'s capture id, data.undone the number answered, with words', !!note && norm(note.text).length > 0 && !!item1 && same(note.data.undid, [item1.capture]) && note.data.undone === answer(r1)?.undone, note ?? (await notesAfter(mark)));
    check('2. and the list now says that change is undone', (await undoList({ entryId: e1 }))?.[0]?.undone === true, await undo('list', { entryId: e1 }));

    // 9. Twice.
    mark = await lastId();
    const again = await run('companion.undoEntry', { entryId: e1 });
    const againSvc = await undo('entry', e1);
    await wait(500);
    check('9. the same change taken back a second time (the command, then the service) changes nothing and says so without an error: { undone: 0, conflicts: [] } both times, the rows as they were', again.ok && answer(again)?.undone === 0 && answer(again).conflicts.length === 0 && answer(againSvc)?.undone === 0 && answer(againSvc).conflicts.length === 0 && same(await rowsOf(db1), [...SEEDED, OWNER_ROW]) && !ownerNote(await notesAfter(mark)), { command: again, service: againSvc, rows: await rowsOf(db1) });

    // 6. He edited the file since: refused, then forced.
    const list3 = (await undoList({ attemptId: a3 })) ?? [];
    const diaryItem = list3.find((it) => rec3.some((e) => e.id === it.entryId && e.data?.args?.path === 'notes/diary.md')) ?? list3[0];
    const before3 = { files: await filesOf(), rows: await rowsOf(db3), titles: await pageTitles() };
    mark = await lastId();
    const refused = await undo('run', { attemptId: a3 });
    await wait(600);
    const conf = answer(refused);
    check('6. he rewrote diary.md after the run: undo.run({ attemptId }) without force answers { undone: 0 } and names the conflict (what and why, in words, naming diary.md)', !!conf && conf.undone === 0 && conf.conflicts.length >= 1 && conf.conflicts.every((c) => typeof c.what === 'string' && c.what.length > 0 && typeof c.why === 'string' && c.why.length > 0) && JSON.stringify(conf.conflicts).includes('diary.md'), refused);
    check('6. and nothing at all was changed: his diary.md, the run\'s row and its other file are all still there', !!conf && same({ files: await filesOf(), rows: await rowsOf(db3), titles: await pageTitles() }, before3) && (await fileText('notes/diary.md')) === HIS_D, { diary: await fileText('notes/diary.md'), rows: await rowsOf(db3), files: Object.keys(await filesOf()) });
    let no = refusedNote(await notesAfter(mark));
    check('6. the Record says nothing was taken back and why: a "note", actor "app", data.undoRefused true, naming diary.md, and no note of an undo', !!no && norm(no.text).length > 0 && JSON.stringify(no).includes('diary.md') && !ownerNote(await notesAfter(mark)), no ?? (await notesAfter(mark)));
    mark = await lastId();
    const refusedOne = await run('companion.undoEntry', { entryId: diaryItem?.entryId ?? calls3.find((c) => c.tool === 'fs_write_file')?.result?.id });
    check('6. the one change alone ("companion.undoEntry" on the diary.md write) is refused the same way: { undone: 0 }, one conflict, the file as he left it', refusedOne.ok && answer(refusedOne)?.undone === 0 && answer(refusedOne).conflicts.length === 1 && (await fileText('notes/diary.md')) === HIS_D && !!refusedNote(await notesAfter(mark)), refusedOne);
    mark = await lastId();
    const forced = await run('companion.undoRun', { attemptId: a3, force: true });
    await wait(800);
    check('6. asked again with force ("companion.undoRun", { attemptId, force: true }): the rest of the run is taken back (its row gone, third.md gone) and his diary.md stays exactly as he left it', forced.ok && answer(forced)?.undone > 0 && same(await rowsOf(db3), SEEDED) && (await fileText('notes/third.md')) === null && (await fileText('notes/diary.md')) === HIS_D, { answer: forced, rows: await rowsOf(db3), third: await fileText('notes/third.md'), diary: await fileText('notes/diary.md') });
    note = ownerNote(await notesAfter(mark));
    const others3 = list3.filter((it) => it !== diaryItem).map((it) => it.capture).sort();
    check('6. the Record\'s note of it holds the two capture ids taken back and not the diary\'s', !!note && list3.length === 3 && same([...note.data.undid].sort(), others3) && note.data.undone === answer(forced)?.undone, note ?? (await notesAfter(mark)));

    // 3, 4, 5. The whole of U2 in one step.
    const sum2 = (await undoList({ attemptId: a2 })) ?? [];
    mark = await lastId();
    const whole = await run('companion.undoRun', { attemptId: a2 });
    await wait(1000);
    const files = await filesOf();
    check('3. "companion.undoRun" ({ attemptId }) on the run that made eight changes answers { undone > 0, conflicts: [] }', whole.ok && answer(whole)?.undone > 0 && answer(whole).conflicts.length === 0, whole);
    check('3. the row it added is gone: the database has its three rows again', whole.ok && same(await rowsOf(db2), SEEDED), await rowsOf(db2));
    check('3. the page it created is gone, and the page it rewrote is back to his words exactly', whole.ok && !(await pageTitles()).includes(AI_PAGE) && (await pageWords(planId)) === planBefore && !(await pageWords(planId)).includes(NEW_PLAN), { made: (await pageTitles()).includes(AI_PAGE), plan: await pageWords(planId), was: planBefore });
    check('4. the file it overwrote is back to exactly its earlier content, byte for byte (journal.md, read from disk)', files['notes/journal.md'] === OLD_J, files['notes/journal.md']);
    check('4. the file it created is gone from the workspace (new-by-ai.md), and the file it deleted is back with its content (old-list.md)', whole.ok && files['notes/new-by-ai.md'] === undefined && files['notes/old-list.md'] === OLD_L, { files: Object.keys(files), oldList: files['notes/old-list.md'] ?? null });
    check('5. a built-in tool\'s own tables (they are in the workspace database; an extension\'s own database file is W4): the Planner task the run made is gone, his task the run completed is "planned" again, and the Planner no longer holds the run\'s task as an expectation', same(await tasks(), [[OWNER_TASK, 'planned']]) && !(await aiTaskHeld()), { tasks: await tasks(), held: await aiTaskHeld() });
    const expectFiles = { ...filesRun, 'notes/journal.md': OLD_J, 'notes/old-list.md': OLD_L };
    delete expectFiles['notes/new-by-ai.md']; delete expectFiles['notes/third.md'];
    const expectTitles = titlesRun.filter((t) => ![Q1, Q2, Q3, AI_PAGE].includes(t));
    check('3. nothing else in the workspace changed: after the three undos the files are his (untouched.md, his diary.md), the pages are the ones from before the runs and his row, the bystander page reads the same', whole.ok && same(files, Object.fromEntries(Object.entries(expectFiles).sort(([a], [b]) => a.localeCompare(b)))) && same(await pageTitles(), expectTitles) && (await pageWords(byId)) === byBefore && files['notes/untouched.md'] === KEEP && same(await rowsOf(db1), [...SEEDED, OWNER_ROW]), { files: Object.keys(files), pages: await pageTitles(), expected: expectTitles });
    note = ownerNote(await notesAfter(mark));
    check('3. the Record has one note of it, his: data.undid holds the eight capture ids, data.undone the number answered', !!note && sum2.length === 8 && same([...note.data.undid].sort(), sum2.map((i) => i.capture).sort()) && note.data.undone === answer(whole)?.undone && (await undoList({ attemptId: a2 }))?.every((i) => i.undone === true), note ?? (await notesAfter(mark)));

    // 7. Not owed again.
    const exp2 = await expectationOf('wf-2');
    check('7. after the whole run was taken back its expectation is "void" for the period, not due', exp2?.state === 'void', exp2);
    check('7. void for this period only, not switched off for good: the expectation still carries that run\'s attempt (its view has attemptId, which one switched off has not) and the routine is still enabled (IWorkflowService.getWorkflow("wf-2").enabled true)', exp2?.state === 'void' && !!a2 && exp2.attemptId === a2 && (await routineDoc('wf-2'))?.enabled === true, { expectation: exp2, attempt: a2, routineEnabled: (await routineDoc('wf-2'))?.enabled ?? 'no routine' });
    await wait(8000); // the loop is left to itself
    const m7 = sim.requests.length;
    const w1 = await wake('probe: after the run was undone');
    const w2 = await wake('probe: and once more');
    await settle(5000);
    check('7. the loop does not run that routine again by itself, and two "companion.wake" start no run: the model is asked nothing, no row is added, it stays void', (await expectationOf('wf-2'))?.state === 'void' && w1.ok && w2.ok && u2.reruns === 0 && u2.started === 1 && turns(m7).length === 0 && same(await rowsOf(db2), SEEDED), { state: (await expectationOf('wf-2'))?.state, w1, w2, reruns: u2.reruns, newRequests: turns(m7).length, rows: await rowsOf(db2) });

    // 9. Twice, for a run.
    const snap = { files: await filesOf(), titles: await pageTitles(), tasks: await tasks() };
    mark = await lastId();
    const whole2 = await run('companion.undoRun', { attemptId: a2 });
    const whole3 = await undo('run', { attemptId: a2 });
    await wait(500);
    check('9. the same run taken back a second and a third time (the command, the service) changes nothing and says so without an error: { undone: 0, conflicts: [] }', whole2.ok && answer(whole2)?.undone === 0 && answer(whole2).conflicts.length === 0 && answer(whole3)?.undone === 0 && answer(whole3).conflicts.length === 0 && same({ files: await filesOf(), titles: await pageTitles(), tasks: await tasks() }, snap) && !ownerNote(await notesAfter(mark)), { command: whole2, service: whole3 });

    // A background run that belongs to no expectation, taken back by its runId.
    await useModel();
    script('PROBE-BG', [['fs_write_file', { path: 'notes/from-widget.md', content: 'PROBE-BG-FILE\n' }]], 'PROBE-BG-FINAL written.');
    const known = new Set(((await undoList({})) ?? []).map((i) => i.entryId));
    const bg = await run('chat.runBackgroundPrompt', { text: 'PROBE-BG Write the note.', origin: 'dashboard', originLabel: 'Probe Widget' });
    await settle(3000);
    console.log('  -- set-up (passes before and after) --');
    check('W1 set-up: a background run the loop did not start ("chat.runBackgroundPrompt", origin "dashboard") wrote a file', bg.ok && (await fileText('notes/from-widget.md')) === 'PROBE-BG-FILE\n', { bg, file: await fileText('notes/from-widget.md') });
    console.log('  -- new behaviour --');
    const fresh = ((await undoList({})) ?? []).filter((i) => !known.has(i.entryId));
    const runId = fresh[0]?.runId;
    const byRun = await undo('run', { runId });
    await wait(600);
    check('3. a run with no expectation can be taken back too: its change is listed with a runId, and undo.run({ runId }) removes the file it wrote', fresh.length === 1 && fresh[0].tool === 'fs_write_file' && typeof runId === 'string' && runId.length > 0 && same(await undoList({ runId }), [{ ...fresh[0], undone: true }]) && answer(byRun)?.undone > 0 && (await fileText('notes/from-widget.md')) === null, { listed: fresh, answer: byRun, file: await fileText('notes/from-widget.md') });

    console.log('  -- guards (pass before and after) --');
    check('12. guard: the row he added by hand was touched by none of the undos (it is there once, after the three older rows), and his file is as he left it', same((await rowsOf(db1)).filter((t) => t !== Q1), [...SEEDED, OWNER_ROW]) && (await fileText('notes/diary.md')) === HIS_D && (await fileText('notes/untouched.md')) === KEEP, { rows: await rowsOf(db1), diary: await fileText('notes/diary.md') });
    script('PROBE-CHAT-HELLO', [], 'PROBE-ANSWER hello from the stand-in.');
    await run('chat.show'); await wait(1200);
    const m1 = sim.requests.length;
    await page.locator('.parallx-chat-input textarea').first().click();
    await page.keyboard.type('PROBE-CHAT-HELLO say hello');
    await page.keyboard.press('Enter');
    await until(() => turns(m1).some((r) => lastUser(r.msgs).includes('PROBE-CHAT-HELLO')), 30_000);
    await settle(3000);
    const answered = await until(async () => ((await chatText()) ?? '').includes('PROBE-ANSWER hello from the stand-in.'), 10_000);
    check('12. guard: an ordinary chat turn he types reaches the model and its answer is on screen', turns(m1).some((r) => lastUser(r.msgs).includes('PROBE-CHAT-HELLO')) && !!answered, { reached: turns(m1).length, answered: !!answered });
  }
  await close();

  // 7 again, after the app was closed and opened: still void for the period, still enabled, still not run.
  {
    const m7 = sim.requests.length;
    await launch();
    await settle(8000);
    const w1 = await wake('probe: after the undo and a restart');
    const w2 = await wake('probe: and once more');
    await settle(5000);
    const exp2 = await expectationOf('wf-2');
    const asked = turns(m7).filter((r) => r.json.includes('PROBE-U2')).length;
    console.log('  -- new behaviour --');
    check('7. after the app was closed and opened the undone routine is still void for this period only: state "void", the same attempt on its view, the routine still enabled', exp2?.state === 'void' && !!a2 && exp2.attemptId === a2 && (await routineDoc('wf-2'))?.enabled === true, { expectation: exp2, attempt: a2, routineEnabled: (await routineDoc('wf-2'))?.enabled ?? 'no routine' });
    check('7. and after that restart the loop still does not run it: the open itself and two "companion.wake" ask the model nothing for it, no row is added, it stays void and enabled', await voidForPeriod('wf-2', a2) && w1.ok && w2.ok && u2.reruns === 0 && u2.started === 1 && asked === 0 && same(await rowsOf(db2), SEEDED), { state: (await expectationOf('wf-2'))?.state, w1, w2, reruns: u2.reruns, started: u2.started, requestsNamingIt: asked, rows: await rowsOf(db2) });
    await close();
  }

  // ════ W2: from the run's card ══════════════════════════════════════════════
  await scenario('W2-feed', { 'notes/untouched.md': KEEP });
  await launch();
  const db4 = await seedDatabase('Quotes');
  await close();
  await saveRoutines([routine('wf-1', 'Probe Undo Feed', quotePrompt('PROBE-U4', db4), db4)]);
  const u4 = script('PROBE-U4', [
    ['canvas_query_database', { databaseId: db4 }],
    ['canvas_add_database_row', { databaseId: db4, title: Q4, values: { Author: 'Edmund Hillary' } }],
    ['fs_write_file', { path: 'notes/feed-new.md', content: 'PROBE-FEED-FILE made by the run\n' }],
    ['canvas_create_page', { title: FEED_PAGE, markdown: 'PROBE-FEED-PAGE made by the run.' }],
    ['terminal_run_command', { command: `echo ${SHELL}` }],
  ], 'PROBE-U4-FINAL done.');
  await launch();
  await until(() => u4.finals > 0, 90_000);
  await settle();
  await until(async () => (await expectationOf('wf-1'))?.state === 'met', 8000);
  const added2 = await ownerAddsRow(db4, OWNER_ROW_2);
  const state4 = async () => ({ row: (await rowsOf(db4)).includes(Q4), file: (await fileText('notes/feed-new.md')) !== null, page: (await pageTitles()).includes(FEED_PAGE), his: (await rowsOf(db4)).includes(OWNER_ROW_2), rows: (await rowsOf(db4)).length });
  console.log('  -- set-up (passes before and after) --');
  check('W2 set-up: the run added a row, wrote feed-new.md, created a page and ran `echo`; then he added a row by hand', added2 && same(await state4(), { row: true, file: true, page: true, his: true, rows: 5 }) && (await expectationOf('wf-1'))?.state === 'met', await state4());
  await close();
  await launch(); // "days later": the app was closed and is opened again
  await settle(8000);
  console.log('  -- new behaviour --');
  {
    const a4 = await attemptOf('wf-1');
    await openFeed();
    await wait(600);
    const closed = await feedUndo(); // before Every Step is opened
    await everyStep();
    let ctl = await feedUndo();
    const entryCtl = () => liveOf(ctl, UNDO_ENTRY);
    const runCtl = () => liveOf(ctl, UNDO_RUN);
    await shot('W2-feed-undo-dark.png');
    check('10. after the reopen the run\'s full record (Every Step on its card) has one Undo control for each call that changed something (three: ids start "agents.feed.undoEntry."), each a button inside a row of it', entryCtl().length === 3 && entryCtl().every((c) => (c.tag === 'BUTTON' || c.role === 'button') && c.row.length > 0), ctl);
    check('10. each has an accessible name and the three names differ', entryCtl().length === 3 && entryCtl().every((c) => c.name.length > 0) && new Set(entryCtl().map((c) => norm(c.name))).size === 3, entryCtl().map((c) => c.name));
    check('10. each name says what it undoes: it holds its own call\'s tool (canvas_add_database_row, fs_write_file, canvas_create_page: the id, its words, or the plain word row / file / page) and is not only "Undo" and a number', entryCtl().length === 3 && namesSayTheirTools(entryCtl()), entryCtl().map((c) => ({ name: c.name, rowShows: toolOfRow(c.row), onlyUndo: saysOnlyUndo(c.name) })));
    check('10. the finished run that changed something has Undo This Run ("agents.run.undo.<n>") on its card, there before Every Step is opened too, one button, named', runCtl().length === 1 && liveOf(closed, UNDO_RUN).length === 1 && runCtl()[0].name.length > 0 && (runCtl()[0].tag === 'BUTTON' || runCtl()[0].role === 'button'), { closed: closed.map((c) => c.id), open: ctl.filter((c) => c.id.startsWith(UNDO_RUN)) });
    check('11. no Undo is offered on the shell call or on the read: no undo control sits in a row of `echo` or of canvas_query_database, while the three others are there', entryCtl().length === 3 && !ctl.some((c) => c.id.startsWith(UNDO_ENTRY) && (c.row.includes(SHELL) || c.row.includes('terminal_run_command') || c.row.includes('canvas_query_database') || SEEDED.every((q) => c.row.includes(q)))), ctl.map((c) => [c.id, c.row.slice(0, 60)]));
    const reached = await tabReach();
    check('10. every one of them is reached by Tab (the three Undo controls and Undo This Run)', ctl.length >= 4 && [...entryCtl(), ...runCtl()].every((c) => reached.includes(c.n)), { controls: ctl.map((c) => [c.n, c.id]), reachedByTab: reached });

    // Light, and another tab shown and back.
    await run('settings.openAppearance'); await wait(800); await clickControl('appearance.mode.light'); await wait(800); await page.keyboard.press('Escape'); await wait(400);
    await openRecord();
    await shot('W2-feed-undo-light.png');
    const light = await feedUndo();
    await run('settings.openAppearance'); await wait(800); await clickControl('appearance.mode.dark'); await wait(800); await page.keyboard.press('Escape'); await wait(400);
    await openRecord();
    const away = await clickTabUntilFeed(false);
    const gone = await feedUndo();
    const back = await clickTabUntilFeed(true);
    await wait(500);
    await everyStep();
    ctl = await feedUndo();
    check('10. in light, and after another tab was shown and the Companion page shown again (by mouse, Every Step on the card again), the same controls are there: three Undo and Undo This Run', liveOf(light, UNDO_ENTRY).length === 3 && liveOf(light, UNDO_RUN).length === 1 && away !== null && gone.length === 0 && back !== null && entryCtl().length === 3 && runCtl().length === 1, { light: light.map((c) => c.id), away, whileAway: gone.length, back, now: ctl.map((c) => c.id) });

    // Undo on the row's call, by mouse.
    const rowCtl = entryCtl().find((c) => c.row.includes('canvas_add_database_row') || c.row.includes(Q4) || c.name.includes(Q4)) ?? entryCtl()[0];
    let mark = await lastId();
    const clicked = rowCtl ? await clickFeedUndo(rowCtl.n) : 'no Undo control to click';
    await wait(1000);
    check('10. Undo on the row\'s call, clicked: exactly that row is gone (the three older rows and his own stay), the run\'s file and page are untouched', clicked === true && same(await state4(), { row: false, file: true, page: true, his: true, rows: 4 }), { clicked, control: rowCtl ?? null, state: await state4() });
    let note = ownerNote(await notesAfter(mark));
    check('10. it did what the command does: the Record has his note with one capture id, the list says that change is undone, and the run\'s full record on the page shows the note\'s words', clicked === true && !!note && note.data.undid.length === 1 && ((await undoList({ attemptId: a4 })) ?? []).filter((i) => i.undone).length === 1 && (await everyStep(), alnum((await feedText()) ?? '').includes(alnum(note.text).slice(0, 16))), note ?? (await notesAfter(mark)));
    ctl = await feedUndo();
    check('10. that row\'s Undo is no longer offered: two Undo controls are left', clicked === true && entryCtl().length === 2, ctl.map((c) => [c.id, c.live, c.name]));
    await shot('W2-feed-after-one.png');

    // Undo on the next one, by Tab and Enter.
    mark = await lastId();
    const keyed = await keyFeedUndo(UNDO_ENTRY);
    await wait(1000);
    const after2 = await state4();
    check('10. Undo on a call, by Tab and Enter only: one more change is taken back (the file or the page, not both), his row stays', !!keyed && keyed.name.length > 0 && after2.row === false && after2.his === true && after2.rows === 4 && (after2.file !== after2.page), { keyed, state: after2 });
    note = ownerNote(await notesAfter(mark));
    check('10. and the Record has his note of it with one capture id; one Undo control is left', !!keyed && !!note && note.data.undid.length === 1 && liveOf(await feedUndo(), UNDO_ENTRY).length === 1, { note: note ?? (await notesAfter(mark)), controls: (await feedUndo()).map((c) => [c.id, c.live]) });

    // The tool turned off: the page goes, what can be taken back stays known.
    const listOn = await undoList({ attemptId: a4 });
    await call('IToolEnablementService', 'setEnablement', 'parallx.agents', false); await wait(1500);
    const offControls = await feedUndo();
    const listOff = await undoList({ attemptId: a4 });
    const offState = await state4();
    await call('IToolEnablementService', 'setEnablement', 'parallx.agents', true);
    await until(async () => { await openFeed(); return (await feedText()) !== null; }, 12_000, 1000);
    await wait(600);
    await everyStep();
    ctl = await feedUndo();
    check('with Agents turned off the Companion page\'s undo controls are gone, nothing was changed by it, and the service still lists the run\'s three changes (two undone); turned on again the one Undo left and Undo This Run are back', offControls.length === 0 && Array.isArray(listOn) && listOn.length === 3 && same(listOff, listOn) && listOn.filter((i) => i.undone).length === 2 && same(offState, after2) && entryCtl().length === 1 && runCtl().length === 1, { offControls: offControls.length, listOff: listOff?.map((i) => [i.tool, i.undone]) ?? 'no list', back: ctl.map((c) => [c.id, c.live]) });

    // Undo This Run, by Tab and Enter.
    mark = await lastId();
    const keyedRun = await keyFeedUndo(UNDO_RUN);
    await wait(1200);
    check('10. Undo This Run, by Tab and Enter only: what was left of the run is taken back (the row, the file and the page are all gone now), his row and the three older rows stay, untouched.md is as it was', !!keyedRun && same(await state4(), { row: false, file: false, page: false, his: true, rows: 4 }) && (await fileText('notes/untouched.md')) === KEEP, { keyed: keyedRun, state: await state4() });
    note = ownerNote(await notesAfter(mark));
    check('10. it did what the command does: his note in the Record with the one capture id that was left, every change of the run listed as undone, and the routine\'s expectation "void" for this period (its attempt on the view, the routine still enabled)', !!keyedRun && !!note && note.data.undid.length === 1 && ((await undoList({ attemptId: a4 })) ?? []).length === 3 && (await undoList({ attemptId: a4 })).every((i) => i.undone) && (await expectationOf('wf-1'))?.state === 'void' && await voidForPeriod('wf-1', a4), { note: note ?? (await notesAfter(mark)), expectation: await expectationOf('wf-1'), attempt: a4, routineEnabled: (await routineDoc('wf-1'))?.enabled ?? 'no routine' });
    await shot('W2-feed-all-undone.png');

    // Twice, from the page: nothing is left to take back.
    ctl = await feedUndo();
    const leftover = [...entryCtl(), ...runCtl()];
    mark = await lastId();
    for (const c of leftover) await clickFeedUndo(c.n);
    await wait(600);
    check('9. with everything taken back the page offers no Undo that does anything: no control is left, or pressing what is left changes nothing and records no undo', !!keyedRun && !!note && same(await state4(), { row: false, file: false, page: false, his: true, rows: 4 }) && !ownerNote(await notesAfter(mark)), { leftover: leftover.map((c) => c.id), state: await state4() });
  }
  await close();

  // ════ W3: a conflict, from the run's card ══════════════════════════════════
  await scenario('W3-conflict', { 'notes/untouched.md': KEEP });
  await launch();
  const db5 = await seedDatabase('Quotes');
  await close();
  await saveRoutines([routine('wf-1', 'Probe Undo Refused', quotePrompt('PROBE-U5', db5), db5)]);
  const u5 = script('PROBE-U5', [
    ['canvas_query_database', { databaseId: db5 }],
    ['canvas_add_database_row', { databaseId: db5, title: Q5, values: { Author: 'Marcus Aurelius' } }],
    ['fs_write_file', { path: 'notes/conflict-new.md', content: 'PROBE-CONFLICT-FILE made by the run\n' }],
    ['canvas_create_page', { title: CONF_PAGE, markdown: 'PROBE-CONFLICT-PAGE made by the run.' }],
  ], 'PROBE-U5-FINAL done.');
  await launch();
  await until(() => u5.finals > 0, 90_000);
  await settle();
  await until(async () => (await expectationOf('wf-1'))?.state === 'met', 8000);
  const retitled = await ownerRetitles(db5, Q5, HIS_TITLE);
  const state5 = async () => ({ rows: await rowsOf(db5), file: (await fileText('notes/conflict-new.md')) !== null, page: (await pageTitles()).includes(CONF_PAGE) });
  const kept5 = { rows: [...SEEDED, HIS_TITLE], file: true, page: true };
  console.log('  -- set-up (passes before and after) --');
  check('W3 set-up: the run added a row, wrote a file and created a page; then he retyped the row\'s title in the database himself', retitled && same(await state5(), kept5), { retitled, state: await state5() });
  console.log('  -- new behaviour --');
  {
    const a5 = await attemptOf('wf-1');
    // By the command first: what it answers.
    let mark = await lastId();
    const refused = await run('companion.undoRun', { attemptId: a5 });
    await wait(600);
    const conf = answer(refused);
    check('6. he retitled the row after the run: "companion.undoRun" without force answers { undone: 0 } and one conflict that names the row (its title, the run\'s or his) and says why', refused.ok && !!conf && conf.undone === 0 && conf.conflicts.length === 1 && typeof conf.conflicts[0].what === 'string' && typeof conf.conflicts[0].why === 'string' && conf.conflicts[0].why.length > 0 && (JSON.stringify(conf.conflicts).includes(HIS_TITLE) || JSON.stringify(conf.conflicts).includes(Q5)), refused);
    check('6. nothing at all was changed: his title is on the row, the run\'s file and page are still there; the Record has the refusal (actor "app", data.undoRefused true)', refused.ok && same(await state5(), kept5) && !!refusedNote(await notesAfter(mark)) && !ownerNote(await notesAfter(mark)), { state: await state5(), notes: await notesAfter(mark) });

    // From the run's card, its full record open, by mouse.
    await openRecord();
    await wait(600);
    let ctl = await feedUndo();
    mark = await lastId();
    // What the page says before Undo is asked for here (the command's refusal above is already in it).
    const feedWas = (await feedText()) ?? '';
    const rowsWere = await feedRows();
    const runBtn = liveOf(ctl, UNDO_RUN)[0];
    const clicked = runBtn ? await clickFeedUndo(runBtn.n) : 'no "agents.run.undo.<n>" to click';
    await wait(1000);
    const no = refusedNote(await notesAfter(mark));
    ctl = await feedUndo();
    const anyway = liveOf(ctl, UNDO_ANYWAY);
    check('10. Undo This Run, clicked on the run\'s card, is refused the same way: nothing changed, and the Record has a new refusal note', clicked === true && same(await state5(), kept5) && !!no && !ownerNote(await notesAfter(mark)), { clicked, state: await state5(), notes: await notesAfter(mark) });
    const feed = (await feedText()) ?? '';
    check('10. the conflict is said on the Companion page: the refusal\'s own words are on screen', clicked === true && !!no && norm(no.text).length > 0 && alnum(feed).includes(alnum(no.text).slice(0, 16)), { note: no, feedTail: feed.slice(-300) });
    {
      // The row's own title, in the page's text on screen, there because of this refusal.
      const rowsNow = await feedRows();
      const opening = no ? alnum(no.text).slice(0, 16) : null;
      const said = [HIS_TITLE, Q5].map((title) => {
        const inRefusalRow = (rows) => (opening ? rows.filter((r) => norm(r).includes(norm(title)) && alnum(r).includes(opening)).length : 0);
        return { title, onScreenBefore: timesIn(feedWas, title), onScreenNow: timesIn(feed, title), refusalRowsBefore: inRefusalRow(rowsWere), refusalRowsNow: inRefusalRow(rowsNow) };
      });
      check('10. and the page names the row there, on screen: the row\'s own title (his, or the run\'s) is in the page\'s text because of this refusal (more often than before Undo was pressed, or in one more row of the full record that holds the refusal\'s words)', clicked === true && !!no && said.some((t) => t.onScreenNow > 0 && (t.onScreenNow > t.onScreenBefore || t.refusalRowsNow > t.refusalRowsBefore)), { said, note: no?.text ?? null, feedTail: feed.slice(-300) });
    }
    const reached = await tabReach();
    const hit = anyway[0] ? await page.evaluate((id) => { const el = document.querySelector(`[data-px-id="${id}"]`); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.width > 0 && !!h && (h === el || el.contains(h)); }, `agents.run.more.${(await newestCard()).n}`) : false;
    check('10. with a way to do it anyway: "agents.run.undoAnyway.<n>" on the card, one button, named, reached by Tab and open to a click', anyway.length === 1 && anyway[0].name.length > 0 && (anyway[0].tag === 'BUTTON' || anyway[0].role === 'button') && reached.includes(anyway[0].n) && hit, { controls: ctl.map((c) => [c.n, c.id, c.name, c.live]), reachedByTab: reached, hit });
    await shot('W3-feed-conflict.png');

    // Undo Anyway, by Tab and Enter.
    mark = await lastId();
    const keyed = await keyFeedUndo(UNDO_ANYWAY);
    await wait(1200);
    check('6. Undo Anyway, by Tab and Enter: the rest of the run is taken back (its file and its page are gone) and his row stays as he left it, with his title, beside the three older rows', !!keyed && same(await state5(), { rows: [...SEEDED, HIS_TITLE], file: false, page: false }) && (await fileText('notes/untouched.md')) === KEEP, { keyed, state: await state5() });
    const note = ownerNote(await notesAfter(mark));
    const list5 = (await undoList({ attemptId: a5 })) ?? [];
    check('6. the Record has his note of it with the two capture ids taken back (the file\'s and the page\'s), and the row\'s change is still listed as not undone', !!keyed && !!note && note.data.undid.length === 2 && list5.length === 3 && same(list5.map((i) => i.undone), [false, true, true]) && same([...note.data.undid].sort(), list5.filter((i) => i.undone).map((i) => i.capture).sort()), { note: note ?? (await notesAfter(mark)), list: list5.map((i) => [i.tool, i.undone]) });
    check('10. and Undo Anyway is no longer offered', !!keyed && liveOf(await feedUndo(), UNDO_ANYWAY).length === 0, (await feedUndo()).map((c) => [c.id, c.live]));
    await shot('W3-feed-forced.png');
  }
  await close();

  // ════ W4: an extension that keeps its own database file ════════════════════
  await scenario('W4-extension', { 'notes/untouched.md': KEEP }, true);
  await launch();
  await useModel();
  await call('IToolEnablementService', 'setEnablement', 'parallx.budget', true);
  const budgetOn = await until(async () => (await hasTool('budget_setBudget')) && (await hasTool('budget_addRule')) && (await hasTool('budget_listCategories')) && Array.isArray(await extRows('budget', 'SELECT id FROM categories')), 40_000, 500);
  const BUDGETS = 'SELECT b.*, c.name AS category FROM budgets b JOIN categories c ON c.id = b.category_id ORDER BY c.name, b.month_key, b.id';
  const RULES = 'SELECT * FROM categorization_rules ORDER BY pattern, id';
  const budgetState = async () => ({ budgets: await extRows('budget', BUDGETS), rules: await extRows('budget', RULES), categories: await extRows('budget', 'SELECT id, name, archived, monthly_limit_cents FROM categories ORDER BY id') });
  const limits = (st) => (Array.isArray(st.budgets) ? st.budgets.map((b) => [b.category, b.limit_cents]) : st.budgets);
  // His own limit, set before any run (the tool's handler called by the probe is not a followed run).
  const his = await tool('budget_setBudget', { category: 'Groceries', amount: 400 });
  await wait(500);
  const budgetWas = await budgetState();
  const titlesWere = await pageTitles();
  const budgetFile = path.join(scn.workspace, '.parallx/extensions/budget/data.db');
  const inWorkspaceDb = await sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('budgets', 'categorization_rules')");
  console.log('  -- set-up (passes before and after) --');
  check('W4 set-up: Budget is on and keeps its own database file (.parallx/extensions/budget/data.db; the workspace database has no `budgets` table); in it, his Groceries limit of $400 and no rule', !!budgetOn && !his.isError && !!(await fs.stat(budgetFile).catch(() => null)) && inWorkspaceDb.length === 0 && same(limits(budgetWas), [['Groceries', 40000]]) && same(budgetWas.rules, []) && Array.isArray(budgetWas.categories) && budgetWas.categories.length > 5, { on: !!budgetOn, his: his.content.slice(0, 160), file: !!(await fs.stat(budgetFile).catch(() => null)), inWorkspaceDb, budgets: limits(budgetWas), rules: budgetWas.rules });
  {
    script('PROBE-EXT', [
      ['budget_listCategories', {}],
      ['budget_setBudget', { category: 'Groceries', amount: 555 }],
      ['budget_setBudget', { category: 'Dining', amount: 77 }],
      ['budget_addRule', { merchant: 'PROBEMART', category: 'Groceries' }],
    ], 'PROBE-EXT-FINAL the budget is set.');
    const WRITES = ['budget_setBudget', 'budget_setBudget', 'budget_addRule'];
    const markX = await lastId();
    const known = new Set(((await undoList({})) ?? []).map((i) => i.entryId));
    const bg = await run('chat.runBackgroundPrompt', { text: 'PROBE-EXT Set the budget.', origin: 'dashboard', originLabel: 'Probe Widget' });
    await until(() => sim.scripts['PROBE-EXT'].finals > 0, 60_000);
    await settle(3000);
    const ran = await budgetState();
    const recX = (await record()).filter((e) => e.id > markX);
    const callsX = callsOf(recX);
    const writesX = callsX.filter((c) => WRITES.includes(c.tool));
    check('W4 set-up: a background run ("chat.runBackgroundPrompt", origin "dashboard") called Budget\'s tools with nobody approving and Budget\'s own database changed: Groceries is $555, Dining $77, a rule for PROBEMART; the Record has the three calls and their results', bg.ok && same(limits(ran), [['Dining', 7700], ['Groceries', 55500]]) && Array.isArray(ran.rules) && ran.rules.length === 1 && ran.rules[0].pattern === 'PROBEMART' && same(writesX.map((c) => c.tool), WRITES) && writesX.every((c) => !!c.result && c.result.data?.isError !== true), { bg, budgets: limits(ran), rules: Array.isArray(ran.rules) ? ran.rules.map((r) => r.pattern) : ran.rules, calls: callsX.map((c) => [c.tool, c.result?.data?.isError, String(c.result?.text ?? '').slice(0, 60)]) });
    console.log('  -- new behaviour --');
    check('5. an extension\'s own database: each of the three Budget calls that wrote says so in its "result" entry (data.changes > 0, data.capture a string, three different ones), and the read (budget_listCategories) carries neither', writesX.length === 3 && writesX.every(saysChanged) && new Set(writesX.map((c) => c.result.data.capture)).size === 3 && callsX.filter((c) => c.tool === 'budget_listCategories').length === 1 && callsX.filter((c) => c.tool === 'budget_listCategories').every(saysNothing), brief(callsX));
    const fresh = ((await undoList({})) ?? []).filter((i) => !known.has(i.entryId));
    const runId = fresh[0]?.runId ?? recX.find((e) => typeof e.data?.runId === 'string')?.data.runId;
    check('5. undo.list lists those three changes with the run\'s runId, oldest first, with the Record\'s capture ids, none undone', listMatches(fresh, writesX, recX, undefined) && fresh.every((i) => i.undone === false && typeof i.runId === 'string' && i.runId === fresh[0].runId), fresh.length ? fresh : await undo('list', {}));
    const markU = await lastId();
    const back = await undo('run', { runId });
    await wait(800);
    const after = await budgetState();
    check('5. undo.run({ runId }) answers { undone > 0, conflicts: [] }', answer(back)?.undone > 0 && answer(back).conflicts.length === 0, back);
    check('5. and Budget\'s own tables are what they were before the run, every column of every row: his Groceries limit is $400 again (the same row, its dates too), the Dining limit is gone, the rule is gone, the categories are untouched', answer(back)?.undone > 0 && same(after, budgetWas) && same(limits(after), [['Groceries', 40000]]), { budgets: limits(after), rules: Array.isArray(after.rules) ? after.rules.map((r) => r.pattern) : after.rules, sameRows: same(after.budgets, budgetWas.budgets), sameCategories: same(after.categories, budgetWas.categories) });
    const noteX = ownerNote(await notesAfter(markU));
    check('5. the Record has his note of it with the three capture ids, and the list says all three are undone', !!noteX && writesX.every(saysChanged) && same([...noteX.data.undid].sort(), writesX.map((c) => c.result.data.capture).sort()) && noteX.data.undone === answer(back)?.undone && ((await undoList({ runId })) ?? []).length === 3 && (await undoList({ runId })).every((i) => i.undone === true), noteX ?? (await notesAfter(markU)));
    check('5. nothing outside Budget was changed by it: the workspace\'s file is as it was and no page was made', answer(back)?.undone > 0 && same(await filesOf(), { 'notes/untouched.md': KEEP }) && same(await pageTitles(), titlesWere), { files: Object.keys(await filesOf()), pages: await pageTitles() });
    // Closed and opened: what Budget's file holds is the undone state.
    await close();
    await launch();
    await call('IToolEnablementService', 'setEnablement', 'parallx.budget', true);
    await until(async () => (await hasTool('budget_setBudget')) && Array.isArray(await extRows('budget', 'SELECT id FROM categories')), 40_000, 500);
    const reopened = await budgetState();
    check('5. after the app was closed and opened Budget\'s database file still holds that: his $400 limit alone, no rule, the change still listed as undone', answer(back)?.undone > 0 && same(reopened, budgetWas) && ((await undoList({ runId })) ?? []).length === 3 && (await undoList({ runId })).every((i) => i.undone === true), { budgets: limits(reopened), rules: Array.isArray(reopened.rules) ? reopened.rules.map((r) => r.pattern) : reopened.rules, list: (await undoList({ runId }))?.map((i) => [i.tool, i.undone]) ?? 'no list' });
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
console.log(`[probe] shots: ${shots}`);
process.exit(problems.length ? 1 : 0);
