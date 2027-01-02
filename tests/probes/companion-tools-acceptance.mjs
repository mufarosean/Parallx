// companion-tools-acceptance.mjs — decides whether piece 2 of the companion
// (the tool registration: records, events, expectations and a tool's own run,
// through `api.companion`; docs/AUTONOMY.md) does what the owner asked for on
// 2026-11-30: the AI and search can read what every tool holds, a tool's own
// AI work reports as it goes (Budget's email reading first), and all of it
// goes when the tool is turned off.
//
// @acceptance: written from the request before the build. The builder does not edit this file.
//
// Boots the built app hidden over two new app roots.
//
//   T  a tiny extension the probe writes into <appRoot>/data/extensions
//      ("probe-lab.gizmos", three records, three expectations, a link of its
//      own) and nothing from ext/: registered once it is turned on; its
//      records from the service, from `companion_search_records` in a typed
//      chat turn, and from Quick Open (typed, then opened by Enter: the
//      extension's own link handler is what says it ran); an event; held
//      expectations (due, pending, met, changed) and `companion_expectations`
//      in a typed chat turn; a run reported entry by entry with the Companion
//      page open and untouched, with another tab shown, a second run that ends
//      badly; turned off and on; the app closed and opened; light.
//   R  the real tools, ext/ linked in: Planner (two tasks through its own
//      chat tool), Flashcards (cards through its `flashcards.addCards`
//      command, read once while none is due; two made due in its database
//      while the app is closed),
//      Study (a subject through `study.newSubject`), Budget (a sync that
//      fails at once with no Gmail server, then a full sync over six emails,
//      then a second one). Each turned off and on; then every optional tool
//      off.
//
// Stand-ins (they prove the plumbing, not a real model's or a real bank's
// output):
// - The model: a fake Ollama on localhost:11434. In a chat turn it calls the
//   tool the typed words ask for; for Budget it answers each stage with JSON
//   read from the email it was given. It sees every request, which is how the
//   probe reads what the model was given back.
// - Gmail: a stdio MCP server the probe writes (newline JSON-RPC, one tool
//   `list_emails`, honours `since`), added and connected as server "gmail"
//   through IMcpClientService, the way Settings does. The app spawns it and
//   talks to it through electron/mcpBridge.cjs as it does the real one.
//   Budget's sync is started by its own command `budget.sync` and its
//   "Sync 6 Emails" button is clicked. No network is used.
//
// The contract the probe holds the build to (names the builder meets):
// - `api.companion`: registerRecords({ kind, label, search(query, limit),
//   recent?(limit) }), note({ verb, object, detail?, uri? }),
//   registerExpectations({ list(), onDidChange?(listener) }),
//   beginRun({ label }) -> { report(text, { kind?, isError? }?), end(summary, { ok }) }.
// - ICompanionService: listRecordSources() -> [{ toolId, kind, label }];
//   searchRecords(query, { limit?, toolId?, kind? }?) -> [{ toolId, kind,
//   label, id, title, text?, uri?, updatedAt? }]; listExpectations() also
//   gives tool-held ones as { id: 'tool:<toolId>:<id>', objective, state,
//   toolId, dueAt?, detail?, uri? }; routine ones keep sourceRoutineId and
//   have no toolId.
// - Record: an event is kind 'note', actor = the tool's id, data.event ===
//   true, data.verb, data.object. A tool's run: every entry has data.origin =
//   the tool's id and one data.runId, the first is a 'wake' whose text
//   contains the label given to beginRun and whose data.label is that label,
//   the last a 'check' whose data.ok says how it ended.
// - The two chat tools answer without an error when nothing matches or
//   nothing is registered; `companion_expectations` gives routine-held
//   expectations too (by the routine's name, its objective).
// - Chat tools (core): `companion_search_records` ({ query, limit? }) and
//   `companion_expectations` ({}).
// - Quick Open lists a registered record once it is typed for, not before.
//
// Readings the probe took where the request leaves room (also in the report):
// - toolId is the manifest id: "probe-lab.gizmos", "parallx.planner",
//   "parallx-community.flashcards", "parallx-community.study",
//   "parallx.budget". "Which tool holds it" in a chat tool's answer is that id
//   or the tool's name ("Probe Gizmos", "Planner", ...).
// - A tool-held expectation with no state of its own is "due" once dueAt has
//   passed and "pending" before; a state the tool gives ("met") is kept.
// - When the tool fires onDidChange the list is read again within 5 s.
// - A report's kind is the entry's kind (none given: 'note'); a report with
//   isError has data.isError === true; the summary given to end() is in the
//   closing 'check' entry's text.
// - The Companion page (his picks of 2026-12-01 replaced the Feed tab with
//   it) shows a run as a card with each report's own words: a report's text,
//   an email's subject (compared on letters and digits only). An event a tool
//   notes belongs to no run and is on no card: it is read from the Record.
// - Quick Open's row carries the record's title; Enter on it opens the
//   record's uri through the app's link resolver.
// - Planner: every open task with a due time is one expectation whose
//   objective or detail carries the task's title and whose dueAt is the
//   task's. Flashcards: an expectation in state "due" only while cards are
//   due for review by its own "Due now" number (new cards never studied are
//   not in it), and its objective says that number in digits. Budget: an expectation that
//   names the bill's payee, dueAt on its next due date (within 36 hours of
//   that date's local noon), "pending" while that is ahead.
// - Budget's run: each email has an entry that carries its subject line (in
//   text or data); from there to the next email's entry the words say what it
//   was taken to be ("purchase" for a charge; for one that is no transaction
//   any of: other, not, no, nothing, skipped, non). The closing entry carries
//   the count of transactions recorded (5) or, for a failed sync, the error
//   the sync itself gave.
// - With every optional tool off the two chat tools answer through their
//   handlers with words and no error.
// - A tool result is an error when the model was given "TOOL ERROR" or
//   "FAILED" (the app's own wording for a failed call), or its handler set
//   isError. The wording of an empty answer is not checked; it may repeat the
//   query, so the record is looked for by its title, text and link.
//
// What this cannot show here: the owner's model (what a real model makes of a
// real bank email, and whether it calls the two tools unprompted), real Gmail
// (rate limits, paging over hundreds of emails, OAuth), a sync of hours with
// the app in the background, and Windows. On his machine: Budget, Sync Now,
// with the Companion page of Agents open beside it.
// Not checked, by decision: a run cut off by the app closing mid-way, and the
// loop noticing a due expectation by itself (that is piece 4; here only that a
// wake starts no model turn for one).
// Needs port 11434 free (stop Ollama first on the owner's machine), `node` on
// PATH for the Gmail stand-in, and must not be started in the last half hour
// before local midnight. About 8 minutes.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/companion-tools-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { openAll } from './companion-page.mjs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-tools-'));
const shots = path.join(root, 'shots');
await fs.mkdir(shots, { recursive: true });

const MODEL = 'probe-model:30b';
const GIZMOS = 'probe-lab.gizmos';
const PLANNER = 'parallx.planner';
const FLASHCARDS = 'parallx-community.flashcards';
const STUDY = 'parallx-community.study';
const BUDGET = 'parallx.budget';
const NAMES = { [GIZMOS]: 'Probe Gizmos', [PLANNER]: 'Planner', [FLASHCARDS]: 'Flashcards', [STUDY]: 'Study', [BUDGET]: 'Budget' };
const HOUR = 3_600_000; const DAY = 86_400_000;

// What the tiny extension holds.
const G1 = 'Quibblefrost Gasket'; const G2 = 'Marrowind Sprocket'; const G3 = 'Quibblefrost Washer';
const GIZMO_DATA = {
  records: [
    { id: 'g1', title: G1, text: 'Kept in drawer nine, torque 44.', uri: 'parallx://gizmos/item/g1' },
    { id: 'g2', title: G2, text: 'Spare, brass.', uri: 'parallx://gizmos/item/g2' },
    { id: 'g3', title: G3, text: 'Kept in drawer two.', uri: 'parallx://gizmos/item/g3' },
  ],
  expectations: [
    { id: 'x-past', objective: 'PROBE-EXP-PAST oil the Quibblefrost Gasket', dueIn: -2 * HOUR, detail: 'drawer nine', uri: 'parallx://gizmos/item/g1' },
    { id: 'x-future', objective: 'PROBE-EXP-FUTURE order more sprockets', dueIn: 3 * DAY },
    { id: 'x-met', objective: 'PROBE-EXP-MET count the washers', dueIn: -1 * HOUR, state: 'met' },
  ],
};
const EVENT_1 = 'PROBE-EVENT-ONE the Quibblefrost Gasket';
const EVENT_2 = 'PROBE-EVENT-TWO the Marrowind Sprocket';
const RUN1 = { label: 'PROBE-RUN-ONE sorting the gizmo drawers', a: 'PROBE-R1-ACT opening drawer one', b: 'PROBE-R1-RES drawer one holds three gizmos', c: 'PROBE-R1-THO this one looks bent', d: 'PROBE-R1-PLAIN a remark with no kind', e: 'PROBE-R1-ERR drawer two is jammed', end: 'PROBE-R1-END sorted three, one drawer jammed' };
const RUN2 = { label: 'PROBE-RUN-TWO counting washers', a: 'PROBE-R2-AWAY reported while another tab was shown', end: 'PROBE-R2-END gave up, the scale is broken' };
const LANDMARK = 'Probe Landmark Page';
const ROUTINE_WORDS = 'PROBE-ROUTINE-SAID nothing to do today.';
const ROUTINE_NAME = 'Probe Guard Routine';

// What the real tools are given.
const TASK_DUE = 'PROBE-PLN renew the zeppelin licence';
const TASK_LATER = 'PROBE-PLN varnish the gondola';
const CARD_DUE = 'What does a quokkafront measure?';
const CARD_DUE2 = 'How heavy is a narwhalometer?';
const CARD_NEW = 'Who drew the first axolotlgram?';
const SUBJECT = 'Probe Xylography Exam';
const MERCHANT = 'PROBEFLIX';
const MERCHANT_ONCE = 'ZORBMART GROCER';
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
const MAILS = [
  { id: 'probe-mail-a1', days: -85, subject: 'PROBE-MAIL-A1 Your Probeflix charge of $15.99', merchant: MERCHANT, amount: 15.99 },
  { id: 'probe-mail-a2', days: -57, subject: 'PROBE-MAIL-A2 Your Probeflix charge of $15.99', merchant: MERCHANT, amount: 15.99 },
  { id: 'probe-mail-a3', days: -29, subject: 'PROBE-MAIL-A3 Your Probeflix charge of $15.99', merchant: MERCHANT, amount: 15.99 },
  { id: 'probe-mail-o1', days: -12, subject: 'PROBE-MAIL-O1 Security alert: a new sign-in to your account', merchant: null, amount: 0 },
  { id: 'probe-mail-z1', days: -6, subject: 'PROBE-MAIL-Z1 You made a $42.10 purchase at Zorbmart', merchant: MERCHANT_ONCE, amount: 42.10 },
  { id: 'probe-mail-a4', days: -1, subject: 'PROBE-MAIL-A4 Your Probeflix charge of $15.99', merchant: MERCHANT, amount: 15.99 },
].map((m) => {
  const receivedAt = new Date(Date.now() + m.days * DAY).toISOString();
  return { ...m, mark: m.subject.split(' ')[0], receivedAt, date: ymd(Date.parse(receivedAt)), snippet: m.merchant ? `A charge at ${m.merchant}` : 'We noticed a new sign-in', body: m.merchant ? `PROBE-KIND purchase\nPROBE-MERCHANT ${m.merchant}\nPROBE-AMOUNT ${m.amount}\nPROBE-DATE ${ymd(Date.parse(receivedAt))}\nYour Visa card ending 4242 was charged $${m.amount} at ${m.merchant}.` : 'PROBE-KIND other\nWe noticed a new sign-in to your account. No money moved.' };
});
const RECORDED = MAILS.filter((m) => m.merchant).length; // 5
const NEXT_BILL_DAY = ymd(Date.parse(MAILS.at(-1).receivedAt) + 28 * DAY); // the last charge plus the 28 days between charges
const NEXT_BILL = Date.parse(`${NEXT_BILL_DAY}T12:00:00`); // that day's local noon

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${short(got)}`}`); if (!ok) problems.push(name); };
const short = (v) => { const s = JSON.stringify(v === undefined ? 'undefined' : v); return s.length > 460 ? `${s.slice(0, 460)}…` : s; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 250) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } };
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const alnum = (s) => norm(s).replace(/[^a-z0-9]/g, '');
const J = (v) => JSON.stringify(v ?? null);

const nowLocal = new Date();
if (nowLocal.getHours() === 23 && nowLocal.getMinutes() >= 30) {
  console.log('[probe] too close to midnight: the day would change during the run. Start it again after 00:00.');
  process.exit(1);
}
const midnight = new Date(nowLocal.getFullYear(), nowLocal.getMonth(), nowLocal.getDate()).getTime();

// ── The stand-in model ──────────────────────────────────────────────────────
// `sim.plan(msgs)` answers a request that carries tools (a chat turn, a
// routine); `sim.plain(msgs)` one that carries none (Budget's stages, a chat
// title). A reply is { content?, call?: [toolName, args], hold?: true }.
const sim = { plan: () => ({ content: 'ok' }), plain: () => ({ content: 'Probe' }), requests: [], held: null, lastAt: 0 };
const sinceUser = (msgs) => { let u = -1; msgs.forEach((m, i) => { if (m.role === 'user') u = i; }); return msgs.slice(u + 1); };
const toolResults = (msgs) => sinceUser(msgs).filter((m) => m.role === 'tool').map((m) => String(m.content ?? ''));
const lastUser = (msgs) => { let t = ''; for (const m of msgs) if (m.role === 'user') t = String(m.content ?? ''); return t; };
const turns = (from = 0) => sim.requests.slice(from).filter((r) => r.tools);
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
      const reply = (entry.tools ? sim.plan(msgs, entry) : sim.plain(msgs, entry)) ?? { content: 'ok' };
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
      // Held open: the answer waits for the probe.
      sim.held = { entry, release: () => { sim.held = null; send(); } };
      setTimeout(() => sim.held?.entry === entry && sim.held.release(), 90_000); // never hangs the app for good
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(11434, '127.0.0.1', () => resolve(server)); });
}
/** No request for `quiet` ms and nothing held: the app has stopped asking the model. */
async function settle(quiet = 3000, max = 90_000) {
  const end = Date.now() + max;
  while (Date.now() < end) {
    const open = sim.requests.some((r) => !r.answeredAt && !(sim.held?.entry === r));
    if (!sim.held && !open && Date.now() - sim.lastAt > quiet) return true;
    await sleep(300);
  }
  return false;
}
/** A chat turn or a routine: the words say which tool to call. */
sim.plan = (msgs) => {
  const said = lastUser(msgs); const done = toolResults(msgs);
  const ask = (/PROBE-ASK-(SEARCH|EXPECT)-\w+/.exec(said) || [])[0];
  if (ask) {
    if (done.length) return { content: `PROBE-ANSWER ${ask} read.` };
    return ask.includes('SEARCH') ? { call: ['companion_search_records', { query: 'Quibblefrost' }] } : { call: ['companion_expectations', {}] };
  }
  if (said.includes('PROBE-CHAT-HELLO')) return { content: 'PROBE-ANSWER hello from the stand-in.' };
  if (said.includes('PROBE-R-GUARD')) return { content: ROUTINE_WORDS };
  return { content: 'ok' };
};
/** Budget's stages: each answered from the email in the request, as JSON. */
let holdMail = null;
sim.plain = (msgs) => {
  const sys = String(msgs[0]?.content ?? ''); const usr = lastUser(msgs);
  const field = (k) => (new RegExp(`PROBE-${k} (.+)`).exec(usr) || [])[1]?.trim();
  if (/classify bank and credit-card emails/.test(sys)) {
    const hold = !!holdMail && usr.includes(holdMail);
    return { hold, content: JSON.stringify(field('KIND') === 'purchase' ? { event_type: 'purchase', account_kind_hint: 'credit_card' } : { event_type: 'other', account_kind_hint: 'other' }) };
  }
  if (/extract financial transaction data/.test(sys)) return { content: JSON.stringify({ items: [{ merchant: field('MERCHANT'), amount: Number(field('AMOUNT')), card_last_four: '4242', account_kind_hint: 'credit_card', transaction_date: field('DATE'), confidence: 'high' }] }) };
  if (/best-fitting budget category/.test(sys)) return { content: JSON.stringify({ category: 'Other' }) };
  return { content: 'Probe' };
};

// ── The stand-in Gmail server (stdio MCP) ───────────────────────────────────
const gmailScript = path.join(root, 'gmail-standin.mjs');
const gmailCalls = path.join(root, 'gmail-standin-calls.jsonl');
await fs.writeFile(path.join(root, 'gmail-standin-mail.json'), JSON.stringify(MAILS.map(({ id, subject, snippet, body, receivedAt }) => ({ id, subject, snippet, body, receivedAt, from: 'alerts@chase.com' }))));
await fs.writeFile(gmailScript, [
  "import fs from 'node:fs';",
  "import readline from 'node:readline';",
  'const [mailPath, logPath] = process.argv.slice(2);',
  "const mail = JSON.parse(fs.readFileSync(mailPath, 'utf8'));",
  "const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n');",
  "readline.createInterface({ input: process.stdin }).on('line', (line) => {",
  '  let m; try { m = JSON.parse(line); } catch { return; }',
  '  if (m.id === undefined) return;',
  "  const ok = (result) => send({ jsonrpc: '2.0', id: m.id, result });",
  "  if (m.method === 'initialize') return ok({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'gmail-standin', version: '0.0.1' } });",
  "  if (m.method === 'tools/list') return ok({ tools: [{ name: 'list_emails', description: 'List emails (probe stand-in).', inputSchema: { type: 'object', properties: { since: { type: 'string' }, max: { type: 'number' }, query: { type: 'string' }, read_state: { type: 'string' }, include_body: { type: 'boolean' }, page_token: { type: 'string' } } } }] });",
  "  if (m.method === 'tools/call') {",
  '    const args = m.params?.arguments ?? {};',
  "    fs.appendFileSync(logPath, JSON.stringify({ at: Date.now(), name: m.params?.name, args }) + '\\n');",
  '    const since = Date.parse(args.since ?? 0) || 0;',
  '    const messages = mail.filter((x) => Date.parse(x.receivedAt) >= since);',
  "    return ok({ content: [{ type: 'text', text: JSON.stringify({ messages }) }] });",
  '  }',
  '  ok({});',
  '});',
].join('\n'));
const gmailAsked = async () => (await fs.readFile(gmailCalls, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l));

// ── The tiny extension ──────────────────────────────────────────────────────
// Everything it gives the companion goes through `api.companion`, once, in
// activate. Its commands only let the probe say "now note this", "now report
// that", as its own work would; `probeGizmos.state` says what it saw.
function gizmoActivate(api, context, DATA) {
  const st = { companion: typeof api.companion, registered: [], errors: [], opened: [], searches: [], activatedAt: Date.now() };
  const own = (d) => { if (d && typeof d.dispose === 'function') context.subscriptions.push(d); return d; };
  const attempt = (name, fn) => { try { const v = fn(); st.registered.push(name); return v; } catch (e) { st.errors.push(`${name}: ${String((e && e.message) || e)}`); return undefined; } };
  const c = api.companion;
  let expectations = DATA.expectations.slice();
  const listeners = new Set();
  const find = (query, limit) => {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const hit = DATA.records.filter((r) => words.length && words.every((w) => `${r.title} ${r.text || ''}`.toLowerCase().includes(w)));
    return hit.slice(0, limit > 0 ? limit : hit.length).map((r) => ({ ...r, updatedAt: st.activatedAt - 3_600_000 }));
  };
  own(api.commands.registerCommand('probeGizmos.state', () => JSON.parse(JSON.stringify(st))));
  attempt('link', () => own(api.links.register({ segment: 'gizmos', displayName: 'Gizmos', kinds: { item: { uriTemplate: 'parallx://gizmos/item/<id>', description: 'Open a gizmo.', open: async (parsed) => { st.opened.push((parsed.pathSegments || []).join('/')); return true; } } } })));
  if (c) {
    attempt('records', () => own(c.registerRecords({ kind: 'gizmo', label: 'Gizmos', search: async (query, limit) => { st.searches.push(String(query)); return find(query, limit); }, recent: async (limit) => DATA.records.slice(0, limit > 0 ? limit : 5) })));
    attempt('expectations', () => own(c.registerExpectations({
      list: async () => expectations.map((e) => { const { dueIn, ...rest } = e; return dueIn === undefined ? rest : { ...rest, dueAt: st.activatedAt + dueIn }; }),
      onDidChange: (listener) => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
    })));
  }
  const need = (fn) => async (...args) => { if (!c) return { error: 'api.companion is not there' }; try { await fn(...args); return { ok: true }; } catch (e) { return { error: String((e && e.message) || e) }; } };
  let run = null;
  own(api.commands.registerCommand('probeGizmos.note', need((event) => c.note(event))));
  own(api.commands.registerCommand('probeGizmos.runBegin', need((label) => { run = c.beginRun({ label }); })));
  own(api.commands.registerCommand('probeGizmos.runReport', need((text, options) => (options ? run.report(text, options) : run.report(text)))));
  own(api.commands.registerCommand('probeGizmos.runEnd', need(async (summary, ok) => { await run.end(summary, { ok }); run = null; })));
  own(api.commands.registerCommand('probeGizmos.setExpectations', need((list) => { expectations = list; for (const l of listeners) l(); })));
}
async function installGizmos(appRoot) {
  const dir = path.join(appRoot, 'data/extensions', GIZMOS);
  await fs.mkdir(dir, { recursive: true });
  const commands = ['state', 'note', 'runBegin', 'runReport', 'runEnd', 'setExpectations'].map((c) => ({ id: `probeGizmos.${c}`, title: `Probe Gizmos ${c}`, category: 'Probe Gizmos' }));
  await fs.writeFile(path.join(dir, 'parallx-manifest.json'), JSON.stringify({ manifestVersion: 1, id: GIZMOS, name: NAMES[GIZMOS], version: '0.0.1', publisher: 'probe-lab', description: 'A tiny tool the acceptance probe installs: it holds three gizmos.', main: 'main.js', activationEvents: ['*'], engines: { parallx: '^0.1.0' }, contributes: { commands } }, null, 2));
  await fs.writeFile(path.join(dir, 'main.js'), `const DATA = ${JSON.stringify(GIZMO_DATA)};\n${gizmoActivate.toString()}\nexport async function activate(api, context) { gizmoActivate(api, context, DATA); }\nexport async function deactivate() {}\n`);
}

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page; let scn;
async function scenario(name, { ext = false } = {}) {
  const dir = path.join(root, name);
  scn = { name, appRoot: path.join(dir, 'app'), workspace: path.join(dir, 'workspace') };
  for (const d of [path.join(scn.appRoot, 'data/chromium-cache'), path.join(scn.workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(scn.appRoot, 'data/last-workspace.json'), JSON.stringify({ path: scn.workspace }));
  // No background indexing, suggestions or heartbeat: the probe and the tools are the only things acting.
  await fs.writeFile(path.join(scn.workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  if (ext) { try { await fs.symlink(path.join(repo, 'ext'), path.join(scn.appRoot, 'ext'), 'junction'); } catch { /* there already */ } }
  sim.requests.length = 0; sim.held = null; sim.lastAt = Date.now(); holdMail = null;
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
const heldBy = async (toolId) => (await expectations()).filter((e) => e.toolId === toolId);
const record = async (q = {}) => { const r = await call('ICompanionService', 'getRecord', q); return Array.isArray(r.value) ? r.value : []; };
/** The record sources: an array, or null when the service cannot say. */
const sources = async () => { const r = await call('ICompanionService', 'listRecordSources'); return Array.isArray(r.value) ? r.value : null; };
/** Records for a query: an array, or null when the service cannot search. */
const search = async (query, options) => { const r = options ? await call('ICompanionService', 'searchRecords', query, options) : await call('ICompanionService', 'searchRecords', query); return Array.isArray(r.value) ? r.value : null; };
const wake = async (why) => Promise.race([run('companion.wake', why), sleep(90_000).then(() => ({ ok: false, error: 'companion.wake did not finish in 90 s' }))]);
const enable = (toolId, on) => call('IToolEnablementService', 'setEnablement', toolId, on);
/** A chat tool's own handler, as the model reaches it: { content, isError } or { missing }. */
const tool = (name, args, waitMs = 2000) => page.evaluate(async ({ name, args, waitMs }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  for (let i = 0; i < waitMs / 100 && !tools.getTool(name); i++) await new Promise((r) => setTimeout(r, 100));
  const t = tools.getTool(name);
  if (!t) return { missing: `no tool ${name}`, content: '', isError: true };
  try { const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }); return { content: String(r.content), isError: !!r.isError }; } catch (e) { return { content: `threw: ${String(e?.message || e)}`, isError: true, threw: true }; }
}, { name, args, waitMs });
const useModel = () => page.evaluate(async (model) => {
  const lm = window.__parallx_workbench__._services.get({ id: 'ILanguageModelsService' });
  for (let i = 0; i < 50 && !(await lm.getModels().catch(() => [])).length; i++) await new Promise((r) => setTimeout(r, 200));
  try { lm.setActiveModel(model); await lm.getModelInfo(model); } catch { /* the checks show it */ }
  return lm.getActiveModel();
}, MODEL);
/** Every tool the app knows: [{ id, name, required, on }]. */
const allTools = () => page.evaluate(() => {
  const s = window.__parallx_workbench__._services; const en = s.get({ id: 'IToolEnablementService' }); const reg = s.get({ id: 'IToolRegistryService' });
  return reg.getAll().map((e) => ({ id: e.description.manifest.id, name: e.description.manifest.name, required: !!e.description.manifest.required, on: en.isEnabled(e.description.manifest.id) }));
});
const gizmoState = async () => { const r = await run('probeGizmos.state'); return r.ok ? r.value : null; };
const gizmo = async (command, ...args) => { const r = await run(`probeGizmos.${command}`, ...args); return r.ok ? (r.value ?? { error: 'the command gave nothing back' }) : { error: r.error }; };

// ── The screen ──────────────────────────────────────────────────────────────
/** A control by its kit id, as it is on screen: { text, x, y } or null. */
const control = (id) => page.evaluate((id) => {
  const el = Array.from(document.querySelectorAll(`[data-px-id="${CSS.escape(id)}"]`)).find((e) => e.getClientRects().length);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { text: el.innerText ?? el.value ?? '', x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, id);
const clickControl = async (id) => { const c = await control(id); if (!c) return false; await page.mouse.click(c.x, c.y); return true; };
/** What the Companion page shows (its run cards, each report a step), or null when the page is not on screen. */
// (2027-01-02: a run is a line; it and its steps are opened to be read.)
const feedText = async () => { await openAll(page); return page.evaluate(() => { const box = Array.from(document.querySelectorAll('[data-px-id="agents.companion"]')).find((e) => e.getClientRects().length); return box ? (box.innerText ?? '') : null; }); };
/** The run cards on the Companion page: their words, and whether a full record (Every Step) is open in one. */
const runCards = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-px-id="agents.companion"] [data-px-id^="agents.run.card."]')).filter((e) => e.getClientRects().length).map((el) => ({ text: `${(/, (Running|Done|Not done|Taken back)(?:,|$)/.exec(el.querySelector('.agents-line__open')?.getAttribute('aria-label') ?? '') ?? [])[1] ?? ''}\n${el.innerText ?? ''}`, open: !!el.querySelector('[data-px-id="agents.feed.list"]') })));
const openFeed = async () => { const r = await run('companion.openFeed'); await wait(900); return r; };
const agentsTabs = () => page.evaluate(() => {
  const seg = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length);
  return Array.from(seg?.querySelectorAll('button,[role="radio"],[role="tab"]') ?? []).map((b) => { const r = b.getBoundingClientRect(); return { label: (b.textContent || '').trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
});
/** Click the Agents tabs one by one, by mouse, until the Companion page is (or is not) on screen. */
async function clickTabUntilFeed(shown) {
  for (const t of await agentsTabs()) {
    await page.mouse.click(t.x, t.y); await wait(700);
    if (((await feedText()) !== null) === shown) return t.label;
  }
  return null;
}
/** Which of these words the page does not show (letters and digits compared). */
const notOnFeed = (text, words) => words.filter((w) => !alnum(text).includes(alnum(w)));
const chatText = () => page.evaluate(() => { const w = Array.from(document.querySelectorAll('.parallx-chat-widget')).filter((e) => e.getClientRects().length); return w.length ? w.map((e) => e.innerText).join('\n') : null; });
/** Words typed into the chat and sent with Enter. What the model was offered and what its tool calls gave back. */
async function ask(words) {
  const marker = words.split(' ')[0];
  await run('chat.show'); await wait(1000);
  const input = page.locator('.parallx-chat-input textarea').first();
  const from = sim.requests.length;
  if (!(await input.count())) return { marker, reached: 0, offered: [], results: [], answered: false, note: 'no chat input on screen' };
  await input.click();
  await page.keyboard.type(words);
  await page.keyboard.press('Enter');
  await until(() => turns(from).some((r) => lastUser(r.msgs).includes(marker)), 30_000);
  await settle(2500, 60_000);
  const mine = turns(from).filter((r) => lastUser(r.msgs).includes(marker));
  const answered = !!(await until(async () => ((await chatText()) ?? '').includes('PROBE-ANSWER'), 6000));
  return { marker, reached: mine.length, offered: mine[0]?.toolNames ?? [], results: [...new Set(mine.flatMap((r) => toolResults(r.msgs)))], answered };
}
const quickRows = () => page.evaluate(() => { const l = Array.from(document.querySelectorAll('[data-px-id="quickAccess.list"]')).find((e) => e.getClientRects().length); return l ? [...l.children].map((x) => ({ text: (x.textContent ?? '').replace(/\s+/g, ' ').trim(), selected: x.classList.contains('selected') || x.getAttribute('aria-selected') === 'true' })) : null; });
/** Ctrl+P from Home, then the words typed: the rows before typing and after. Quick Open is left open. */
async function quickOpen(words) {
  await run('home.open'); await wait(900);
  await page.keyboard.press('Control+p'); await wait(900);
  const before = (await quickRows()) ?? [];
  await page.keyboard.type(words, { delay: 30 }); await wait(1600);
  return { before: before.map((r) => r.text), rows: (await quickRows()) ?? [] };
}
/** Arrow to the first row that carries `title`, then Enter. */
async function chooseRow(rows, title) {
  const index = rows.findIndex((r) => r.text.includes(title));
  if (index < 0) { await page.keyboard.press('Escape'); await wait(400); return false; }
  const sel = Math.max(0, rows.findIndex((r) => r.selected));
  for (let i = sel; i < index; i++) await page.keyboard.press('ArrowDown');
  for (let i = sel; i > index; i--) await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter'); await wait(1500);
  return true;
}
/** A visible button whose label matches, clicked by mouse. */
const clickButton = (re, ms) => until(async () => {
  const at = await page.evaluate((src) => { const re = new RegExp(src, 'i'); const b = Array.from(document.querySelectorAll('button')).find((x) => x.getClientRects().length && re.test((x.textContent || '').trim())); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, re.source);
  if (!at) return null;
  await page.mouse.click(at.x, at.y);
  return true;
}, ms, 400);

// ── Seeding ─────────────────────────────────────────────────────────────────
/** A routine as the app saves it, daily at 00:00, saved as if the app was closed when today's slot came. */
async function saveGuardRoutine() {
  const created = Date.now() - 2 * DAY;
  const doc = { id: 'wf-guard', name: ROUTINE_NAME, class: 'quiet', enabled: true, source: 'user', createdAt: created, updatedAt: created, model: MODEL,
    nodes: [{ id: 't1', kind: 'trigger.schedule', label: 'Every day at 00:00', spec: { kind: 'daily', time: '00:00' } }, { id: 'a1', label: ROUTINE_NAME, kind: 'action.agentTurn', prompt: 'PROBE-R-GUARD Say that there is nothing to do today.' }],
    edges: [{ from: 't1', to: 'a1' }] };
  await fs.writeFile(path.join(scn.workspace, '.parallx/workflows.json'), JSON.stringify({ version: 1, docs: [doc], runs: [], ledger: {}, schedules: { 'wf-guard:t1': { anchorMs: created, nextRunAt: midnight } } }, null, 2));
}
/** One statement on an extension's database file, with the app closed (better-sqlite3 is built for Electron). */
function sqlite(dbPath, statement, params = []) {
  const electronBin = path.join(repo, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
  const code = 'const [lib, file, sql, params] = process.argv.slice(-4); const db = new (require(lib))(file); const s = db.prepare(sql); const p = JSON.parse(params); console.log(JSON.stringify(/^\\s*select/i.test(sql) ? s.all(...p) : { changes: s.run(...p).changes })); db.close();';
  const r = spawnSync(electronBin, ['-e', code, path.join(repo, 'node_modules', 'better-sqlite3'), dbPath, statement, JSON.stringify(params)], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', windowsHide: true });
  try { return JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop()); } catch { return { error: (r.stderr || r.stdout || 'no output').slice(0, 300) }; }
}
const localIso = (ms) => { const d = new Date(ms); const p = (v) => String(v).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
/** The entries of one tool's runs since a mark: by data.origin. */
const runEntries = async (toolId, sinceId) => (await record(sinceId === undefined ? {} : { sinceId })).filter((e) => e.data?.origin === toolId && (sinceId === undefined || e.id > sinceId));
const lastId = async () => (await record()).at(-1)?.id ?? 0;
const says = (list, word) => list.some((e) => alnum(J(e)).includes(alnum(word)));
/** What the model is given when a tool call failed: the app's own wording. */
const errored = (text) => /TOOL ERROR/i.test(text) || /\bFAILED\b/.test(text);
/** A run's first entry carries the label: in its text, and as data.label. */
const labelled = (entry, label) => typeof entry?.text === 'string' && entry.text.includes(label) && entry?.data?.label === label;

const ollama = await startOllama().catch((e) => { console.log(`[probe] port 11434 is taken (${e.code}); stop Ollama and run again.`); process.exit(1); });

try {
  // ════ T: the tiny extension ════════════════════════════════════════════════
  await scenario('T-tiny');
  await installGizmos(scn.appRoot);
  await saveGuardRoutine();
  await launch();
  await useModel();
  await until(() => turns().some((r) => r.json.includes('PROBE-R-GUARD')), 60_000);
  await settle();
  const landmark = await tool('canvas_create_page', { title: LANDMARK, markdown: 'A page for Quick Open to find.' }, 15_000);

  console.log('  -- set-up (passes before and after) --');
  {
    const listed = (await allTools()).find((t) => t.id === GIZMOS);
    check('T set-up: the tiny extension is installed (the app lists "Probe Gizmos") and, being new, is off', !!listed && listed.on === false, listed ?? (await allTools()).map((t) => t.id));
    check('T set-up: the page for Quick Open was made', !landmark.isError, landmark);
  }

  console.log('  -- new behaviour: off before it was ever on (the empty case) --');
  {
    const src = await sources();
    const found = await search('Quibblefrost');
    check('6. empty: with the extension off the service lists no source of it and finds none of its records (listRecordSources and searchRecords answer with lists)', Array.isArray(src) && !src.some((s) => s.toolId === GIZMOS) && Array.isArray(found) && !found.some((r) => r.toolId === GIZMOS), { sources: await call('ICompanionService', 'listRecordSources'), search: await call('ICompanionService', 'searchRecords', 'Quibblefrost') });
  }

  // Turned on, as the Tools page does it.
  const turnedOn = await enable(GIZMOS, true);
  const st0 = await until(gizmoState, 20_000, 500);
  console.log('  -- set-up --');
  check('T set-up: turned on, the extension runs (its command answers) and its own link opens through the app ("parallx://gizmos/item/g9")', !!st0 && !turnedOn.error && await (async () => { await run('canvas.openAppLink', 'parallx://gizmos/item/g9'); await wait(600); return ((await gizmoState())?.opened ?? []).includes('item/g9'); })(), { turnedOn, state: await gizmoState() });

  console.log('  -- new behaviour --');
  // 1. One registration.
  {
    const st = await gizmoState();
    check('1. `api.companion` is given to a tool that is on, and it registered its records and its expectations through it without an error', st?.companion === 'object' && st.registered.includes('records') && st.registered.includes('expectations') && st.errors.length === 0, st);
    const src = await until(async () => { const s = await sources(); return s?.some((x) => x.toolId === GIZMOS) ? s : null; }, 5000);
    const mine = (src ?? []).filter((s) => s.toolId === GIZMOS);
    check('1. the core lists it as a record source: { toolId: "probe-lab.gizmos", kind: "gizmo", label: "Gizmos" }, once', mine.length === 1 && mine[0].kind === 'gizmo' && mine[0].label === 'Gizmos', src ?? await call('ICompanionService', 'listRecordSources'));
  }

  // 2. Records: the service.
  {
    const found = (await search('Quibblefrost')) ?? [];
    const mine = found.filter((r) => r.toolId === GIZMOS);
    const g1 = mine.find((r) => r.id === 'g1');
    check('2. searchRecords("Quibblefrost") returns its two matching records and not the third, each saying which tool, kind and label', mine.length === 2 && mine.every((r) => r.kind === 'gizmo' && r.label === 'Gizmos' && [G1, G3].includes(r.title)) && !found.some((r) => r.title === G2), found.length ? found : await call('ICompanionService', 'searchRecords', 'Quibblefrost'));
    check('2. a record comes back whole: id, title, text, uri and updatedAt as the tool gave them', g1?.title === G1 && g1?.text === GIZMO_DATA.records[0].text && g1?.uri === GIZMO_DATA.records[0].uri && typeof g1?.updatedAt === 'number', g1 ?? mine);
    const again = ((await search('Quibblefrost')) ?? []).filter((r) => r.toolId === GIZMOS);
    check('2. twice in a row: the same two records', mine.length === 2 && J(again.map((r) => r.id).sort()) === J(mine.map((r) => r.id).sort()), again);
    const none = await search('zzzyqx-no-such-thing');
    check('2. empty: a query nothing matches gives an empty list', Array.isArray(none) && none.length === 0, await call('ICompanionService', 'searchRecords', 'zzzyqx-no-such-thing'));
    const byTool = await search('Quibblefrost', { toolId: GIZMOS });
    const byOther = await search('Quibblefrost', { toolId: 'no-such.tool' });
    const byKind = await search('Quibblefrost', { kind: 'gizmo' });
    const byOtherKind = await search('Quibblefrost', { kind: 'no-such-kind' });
    const one = await search('Quibblefrost', { limit: 1 });
    check('2. it can be narrowed: by toolId and by kind (two each, none for another tool or kind), and limit 1 gives one', byTool?.length === 2 && byKind?.filter((r) => r.toolId === GIZMOS).length === 2 && byOther?.length === 0 && byOtherKind?.length === 0 && one?.filter((r) => r.toolId === GIZMOS).length === 1, { byTool, byOther, byKind, byOtherKind, one });
    const st = await gizmoState();
    check('2. the records were read from the tool then, not from a copy: its search was asked for "Quibblefrost"', (st?.searches ?? []).some((q) => /quibblefrost/i.test(q)), st?.searches);
  }

  // 2. Records: the model, in a typed chat turn.
  const chat1 = await ask('PROBE-ASK-SEARCH-ONE find my Quibblefrost things');
  check('2. a typed chat turn: the model is offered `companion_search_records`, calls it, and the result it gets back has both records\' titles and which tool holds them', chat1.offered.includes('companion_search_records') && chat1.results.some((t) => t.includes(G1) && t.includes(G3) && (t.includes(NAMES[GIZMOS]) || t.includes(GIZMOS))), { reached: chat1.reached, offered: chat1.offered.filter((n) => /companion/.test(n)), results: chat1.results });
  await shot('T-chat-search.png');

  // 2. Records: Quick Open.
  {
    const q = await quickOpen(G1);
    const row = q.rows.find((r) => r.text.includes(G1));
    await shot('T-quick-open-record.png');
    const openedBefore = ((await gizmoState())?.opened ?? []).length;
    const chosen = await chooseRow(q.rows, G1);
    const st = await until(async () => { const s = await gizmoState(); return (s?.opened ?? []).includes('item/g1') ? s : null; }, 4000);
    check('2. Quick Open (Ctrl+P): the record is not listed before typing, and is listed once its title is typed', !!row && !q.before.some((t) => t.includes('Quibblefrost') || t.includes('Marrowind')), { before: q.before.slice(0, 5), rows: q.rows.slice(0, 5) });
    check('2. Enter on its row runs the record\'s link: the extension\'s own link handler was given "item/g1"', chosen && !!st && st.opened.length === openedBefore + 1, { chosen, opened: (await gizmoState())?.opened });
    const q2 = await quickOpen('Marrowind');
    const chosen2 = await chooseRow(q2.rows, G2);
    const st2 = await until(async () => { const s = await gizmoState(); return (s?.opened ?? []).includes('item/g2') ? s : null; }, 4000);
    check('2. Quick Open again, another record ("Marrowind"): listed and opened ("item/g2")', chosen2 && !!st2, { rows: q2.rows.slice(0, 5), opened: (await gizmoState())?.opened });
  }

  // 3. Events. The Companion page is opened first and then left alone. An event belongs to no run, so no card shows it: it is read from the Record.
  const feedOpened = await openFeed();
  {
    const mark = await lastId();
    const said = await gizmo('note', { verb: 'recalibrated', object: EVENT_1, detail: 'torque now 44', uri: 'parallx://gizmos/item/g1' });
    const ev = await until(async () => (await record({ sinceId: mark })).find((e) => e.id > mark && J(e).includes('PROBE-EVENT-ONE')), 2500, 150);
    check('3. an event the tool notes is in the Record at once: kind "note", actor the tool\'s id, data.event true, data.verb and data.object as given', said.ok === true && ev?.kind === 'note' && ev?.actor === GIZMOS && ev?.data?.event === true && ev?.data?.verb === 'recalibrated' && ev?.data?.object === EVENT_1, { said, entry: ev ?? (await record({ sinceId: mark })).slice(-3) });
    const read = await until(async () => (await record()).find((e) => e.id > mark && e.text.length > 0 && notOnFeed(`${e.text} ${J(e.data)}`, [EVENT_1, 'torque now 44', 'parallx://gizmos/item/g1']).length === 0), 4000);
    check('3. it can be read back: the whole Record (getRecord, no filter) holds it with its object, detail and link, on no run (no attemptId, no data.runId); the Companion page was open and not touched', feedOpened.ok && (await feedText()) !== null && !!read && read.id === ev?.id && !read.attemptId && !read.data?.runId, { page: (await feedText())?.slice(-200) ?? 'no agents.companion on screen', entry: read ?? (await record()).slice(-2) });
    await gizmo('note', { verb: 'polished', object: EVENT_2 });
    const both = await until(async () => { const r = (await record({ sinceId: mark })).filter((e) => e.id > mark && e.data?.event === true && e.actor === GIZMOS); return r.length === 2 ? r : null; }, 2500, 150);
    check('3. twice: a second event is a second entry, after the first, and neither belongs to an expectation', !!both && both[1].data.object === EVENT_2 && both[1].id > both[0].id && both.every((e) => e.expectationId === undefined || e.expectationId === null), both ?? (await record({ sinceId: mark })).slice(-4));
    await shot('T-feed-events.png');
  }

  // 4. Expectations the tool holds.
  {
    const st = await gizmoState();
    const at = (id) => (st?.activatedAt ?? 0) + GIZMO_DATA.expectations.find((e) => e.id === id).dueIn;
    const mine = await until(async () => { const l = await heldBy(GIZMOS); return l.length ? l : null; }, 5000) ?? [];
    const past = mine.find((e) => e.id === `tool:${GIZMOS}:x-past`);
    const future = mine.find((e) => e.id === `tool:${GIZMOS}:x-future`);
    const met = mine.find((e) => e.id === `tool:${GIZMOS}:x-met`);
    check('4. an expectation the tool holds with a due time in the past is in listExpectations() as "due", naming the tool, with its objective, dueAt, detail and uri', past?.state === 'due' && past?.toolId === GIZMOS && past?.objective === GIZMO_DATA.expectations[0].objective && past?.dueAt === at('x-past') && past?.detail === 'drawer nine' && past?.uri === 'parallx://gizmos/item/g1', past ?? await call('ICompanionService', 'listExpectations'));
    check('4. one with a future time is "pending", naming the tool', future?.state === 'pending' && future?.toolId === GIZMOS && future?.dueAt === at('x-future'), future ?? mine);
    check('4. a state the tool gives itself is kept: "met", though its time has passed; and there are exactly its three', met?.state === 'met' && mine.length === 3, mine);
    const all = await expectations();
    const routine = all.find((e) => e.sourceRoutineId === 'wf-guard');
    check('4. beside them the routine\'s expectation keeps sourceRoutineId and has no toolId, and no tool-held one has a sourceRoutineId', mine.length === 3 && !!routine && (routine.toolId === undefined || routine.toolId === null) && mine.every((e) => e.sourceRoutineId === undefined || e.sourceRoutineId === null), all);
    // Rewritten by the verifier after piece 4 (Noticing, which the owner asked for: "A missed or surprising
    // expectation is a reason to act or speak"): a past-due tool-held expectation now gets exactly one noticing
    // turn, where piece 2 had none. What the check protected is kept: the loop starts no attempt at the tool's
    // work and does not settle the tool's expectation.
    const pastId = `tool:${GIZMOS}:x-past`;
    const pastObjective = GIZMO_DATA.expectations[0].objective;
    const askedFor = () => turns().filter((r) => r.json.includes(pastObjective));
    const noticed = async () => (await record()).filter((e) => e.kind === 'wake' && e.data?.noticing === true && Array.isArray(e.data?.reasons) && J(e.data.reasons).includes(pastId));
    const attempted = async () => (await record()).filter((e) => (e.kind === 'wake' && typeof e.data?.tries === 'number' && (e.expectationId === pastId || String(e.attemptId ?? '').startsWith(`${pastId}@`))) || String(e.attemptId ?? '').startsWith(`${pastId}@`));
    const woke = await wake('probe: is anything due?');
    await settle(3000);
    const after = (await heldBy(GIZMOS)).find((e) => e.id === pastId);
    const asked1 = askedFor().length; const noticed1 = await noticed(); const attempted1 = await attempted();
    const from2 = sim.requests.length;
    const woke2 = await wake('probe: is anything due, again?');
    await settle(3000);
    const after2 = (await heldBy(GIZMOS)).find((e) => e.id === pastId);
    check('4. the loop woken ("companion.wake") gives a past-due tool-held expectation exactly one noticing turn and does none of the tool\'s work: the model is asked once for it, the Record has one "wake" with data.noticing true naming it in data.reasons and no "wake" with data.tries (no attempt) for it, it is still "due" and still the tool\'s; a second wake asks the model nothing more',
      woke.ok && asked1 === 1 && noticed1.length === 1 && attempted1.length === 0 && after?.state === 'due' && after?.toolId === GIZMOS
      && woke2.ok && turns(from2).length === 0 && askedFor().length === 1 && (await noticed()).length === 1 && (await attempted()).length === 0 && after2?.state === 'due' && after2?.toolId === GIZMOS,
      { woke, woke2, askedOnce: asked1, noticingWakes: noticed1.map((e) => [e.id, e.data?.reasons]), attemptEntries: attempted1.map((e) => [e.id, e.kind, e.attemptId]), state: after?.state ?? 'not listed', heldBy: after?.toolId, afterSecondWake: { newRequests: turns(from2).length, asked: askedFor().length, noticingWakes: (await noticed()).length, state: after2?.state ?? 'not listed' }, wakes: (await record()).filter((e) => e.kind === 'wake').slice(-4).map((e) => [e.id, e.text.slice(0, 60), e.data]) });
  }
  const chat2 = await ask('PROBE-ASK-EXPECT-ONE what is due?');
  check('4. a typed chat turn: the model is offered `companion_expectations`, calls it, and gets back the due one and the pending one with which tool holds them', chat2.offered.includes('companion_expectations') && chat2.results.some((t) => t.includes('PROBE-EXP-PAST') && t.includes('PROBE-EXP-FUTURE') && /\bdue\b/i.test(t) && /pending/i.test(t) && (t.includes(NAMES[GIZMOS]) || t.includes(GIZMOS))), { reached: chat2.reached, offered: chat2.offered.filter((n) => /companion/.test(n)), results: chat2.results });
  {
    const changed = await gizmo('setExpectations', [{ id: 'x-new', objective: 'PROBE-EXP-NEW grease the hinge', dueIn: -5 * 60_000 }]);
    const now = await until(async () => { const l = await heldBy(GIZMOS); return l.length === 1 && l[0].id === `tool:${GIZMOS}:x-new` ? l : null; }, 5000);
    check('4. when the tool says its expectations changed, the list follows: the new one is there as "due", the three old ones are gone', changed.ok === true && now?.[0]?.state === 'due', { changed, held: await heldBy(GIZMOS) });
  }

  // 5. A tool's own run, live. The Companion page is opened once and then only read: the run's card comes and fills by itself.
  const runIds = [];
  {
    await openFeed();
    const mark = await lastId();
    const mine = () => runEntries(GIZMOS, mark);
    const seen = {};
    const began = await gizmo('runBegin', RUN1.label);
    seen.begin = await until(async () => { const r = await mine(); return r.length ? r : null; }, 2500, 150) ?? [];
    check('5. a run the tool begins is in the Record before it reports anything: one "wake" entry with the tool as data.origin, a data.runId, and the label given to beginRun in its text and as data.label', began.ok === true && seen.begin.length === 1 && seen.begin[0]?.kind === 'wake' && seen.begin[0]?.data?.origin === GIZMOS && !!seen.begin[0]?.data?.runId && labelled(seen.begin[0], RUN1.label) && !seen.begin.some((e) => e.kind === 'check'), { began, entries: seen.begin });
    const feedBegin = await until(async () => { const t = await feedText(); return t !== null && notOnFeed(t, [RUN1.label]).length === 0 ? t : null; }, 4000);
    check('5. the Companion page, open and not touched, shows the run\'s label (its card, Running) once it has begun, before any report', feedBegin !== null && (await mine()).length === 1 && (await runCards()).some((c) => notOnFeed(c.text, [RUN1.label]).length === 0 && /running/i.test(c.text)), (await feedText())?.slice(-300) ?? 'no agents.companion on screen');
    const steps = [[RUN1.a, { kind: 'action' }, 'action'], [RUN1.b, { kind: 'result' }, 'result'], [RUN1.c, { kind: 'thought' }, 'thought'], [RUN1.d, undefined, 'note'], [RUN1.e, { kind: 'result', isError: true }, 'result']];
    const live = [];
    for (const [text, options, kind] of steps) {
      const told = options ? await gizmo('runReport', text, options) : await gizmo('runReport', text);
      const entry = await until(async () => (await mine()).find((e) => e.text.includes(text)), 2500, 150);
      const all = await mine();
      live.push({ text: text.slice(0, 14), told: told.ok === true, there: !!entry, kind: entry?.kind, wanted: kind, ended: all.some((e) => e.kind === 'check'), last: all.at(-1)?.text?.includes(text) });
    }
    check('5. each report is in the Record as it is made, read between the reports and before the end: five entries in order, each of the kind given (none given: "note"), no closing entry yet', live.length === 5 && live.every((s) => s.told && s.there && s.kind === s.wanted && !s.ended && s.last), live);
    const mid = await mine();
    check('5. a report marked isError carries data.isError true, the others do not', mid.find((e) => e.text.includes(RUN1.e))?.data?.isError === true && mid.filter((e) => !e.text.includes(RUN1.e)).every((e) => e.data?.isError !== true), mid.map((e) => [e.kind, e.text.slice(0, 16), e.data?.isError]));
    const feedMid = await until(async () => { const t = await feedText(); return t !== null && notOnFeed(t, [RUN1.a, RUN1.b, RUN1.c, RUN1.d, RUN1.e]).length === 0 ? t : null; }, 4000);
    check('5. the run\'s card shows the run while it is going, its line opened once and its steps coming by themselves: every report\'s words are on screen before the run has ended', feedMid !== null && !(await mine()).some((e) => e.kind === 'check') && (await runCards()).some((c) => c.open && notOnFeed(c.text, [RUN1.label, RUN1.a, RUN1.b, RUN1.c, RUN1.d, RUN1.e]).length === 0), { feed: (await feedText())?.slice(-300) ?? 'no agents.companion on screen', missing: notOnFeed((await feedText()) ?? '', [RUN1.a, RUN1.b, RUN1.c, RUN1.d, RUN1.e]) });
    await shot('T-feed-run-live.png');
    const ended = await gizmo('runEnd', RUN1.end, true);
    const done = await until(async () => { const r = await mine(); return r.at(-1)?.kind === 'check' ? r : null; }, 2500, 150) ?? await mine();
    const ids = new Set(done.map((e) => e.data?.runId));
    check('5. ended: the last entry is a "check" with data.ok true and the summary; the whole run (begin, five reports, end) has one data.runId and the tool as origin on every entry', ended.ok === true && done.length === 7 && done.at(-1)?.kind === 'check' && done.at(-1)?.data?.ok === true && done.at(-1)?.text.includes(RUN1.end) && ids.size === 1 && !ids.has(undefined) && done.every((e) => e.data?.origin === GIZMOS), { ended, entries: done.map((e) => [e.kind, e.text.slice(0, 18), e.data?.runId, e.data?.ok]) });
    runIds.push([...ids][0]);
    const feedEnd = await until(async () => { const t = await feedText(); return t !== null && notOnFeed(t, [RUN1.end]).length === 0 ? t : null; }, 4000);
    check('5. and its card shows how it ended', feedEnd !== null && (await runCards()).some((c) => notOnFeed(c.text, [RUN1.label, RUN1.end]).length === 0), (await feedText())?.slice(-200) ?? 'no agents.companion on screen');

    // Twice, with another tab shown while it reports, and it ends badly.
    const mark2 = await lastId();
    const began2 = await gizmo('runBegin', RUN2.label);
    const away = await clickTabUntilFeed(false);
    const gone = await feedText();
    const told2 = await gizmo('runReport', RUN2.a, { kind: 'said' });
    const ended2 = await gizmo('runEnd', RUN2.end, false);
    const back = away !== null ? await clickTabUntilFeed(true) : null;
    const second = await until(async () => { const r = await runEntries(GIZMOS, mark2); return r.at(-1)?.kind === 'check' ? r : null; }, 2500, 150) ?? await runEntries(GIZMOS, mark2);
    const id2 = second[0]?.data?.runId;
    check('5. twice: a second run has its own data.runId, its own label on its "wake" entry (text and data.label) and not the first run\'s, its "said" report, and ends with data.ok false and its summary', began2.ok === true && told2.ok === true && ended2.ok === true && second.length === 3 && !!id2 && id2 !== runIds[0] && second.every((e) => e.data?.runId === id2) && second[0]?.kind === 'wake' && labelled(second[0], RUN2.label) && !J(second).includes(RUN1.label) && second[1]?.kind === 'said' && second.at(-1)?.kind === 'check' && second.at(-1)?.data?.ok === false && second.at(-1)?.text.includes(RUN2.end), second.map((e) => [e.kind, e.text.slice(0, 40), e.data?.runId, e.data?.label, e.data?.ok]));
    const feedBack = await feedText();
    check('5. another tab shown while it reported, then back, by mouse: the Companion page was gone, and shows the run\'s label, what was reported meanwhile and how it ended', away !== null && gone === null && back !== null && feedBack !== null && notOnFeed(feedBack, [RUN2.label, RUN2.a, RUN2.end]).length === 0, { away, back, feed: feedBack?.slice(-240) ?? 'no agents.companion on screen' });
    await shot('T-feed-run-twice.png');
  }

  // 6. Turned off, it goes at once; what it wrote stays; on again, it is back.
  {
    const wrote = (await record()).filter((e) => e.actor === GIZMOS || e.data?.origin === GIZMOS).map((e) => e.id);
    const had = { sources: ((await sources()) ?? []).filter((s) => s.toolId === GIZMOS).length, found: ((await search('Quibblefrost')) ?? []).filter((r) => r.toolId === GIZMOS).length, held: (await heldBy(GIZMOS)).length };
    const off = await enable(GIZMOS, false);
    const offAt = Date.now();
    const went = await until(async () => { const s = await sources(); const f = await search('Quibblefrost'); return Array.isArray(s) && Array.isArray(f) && !s.some((x) => x.toolId === GIZMOS) && !f.some((r) => r.toolId === GIZMOS) && (await heldBy(GIZMOS)).length === 0; }, 3000, 150);
    check('6. turned off (no restart): within 3 s its source, its records and its expectations are gone from the service, all of which were there', !off.error && had.sources === 1 && had.found === 2 && had.held === 1 && !!went, { had, ms: Date.now() - offAt, sources: await call('ICompanionService', 'listRecordSources'), held: await heldBy(GIZMOS) });
    const chatOff = await ask('PROBE-ASK-SEARCH-OFF find my Quibblefrost things');
    // The record by its title, its text or its link: never by the query word, which an empty answer may repeat.
    const ofGizmos = (t) => [G1, G2, G3, ...GIZMO_DATA.records.map((r) => r.text), 'parallx://gizmos'].some((w) => t.includes(w));
    const searchOff = await tool('companion_search_records', { query: 'Quibblefrost' });
    check('6. off: the chat tool still answers the model, with no error, and no longer gives it the records (the same typed turn that returned them when it was on; and its handler asked directly)', chat1.results.some((t) => t.includes(G1)) && chatOff.offered.includes('companion_search_records') && chatOff.results.length > 0 && chatOff.results.every((t) => norm(t).length > 0 && !errored(t) && !ofGizmos(t)) && !searchOff.missing && !searchOff.isError && norm(searchOff.content).length > 0 && !errored(searchOff.content) && !ofGizmos(searchOff.content), { whenOn: chat1.results, whenOff: chatOff.results, handler: searchOff });
    const chatExpOff = await ask('PROBE-ASK-EXPECT-OFF what is due?');
    const expOff = await tool('companion_expectations', {});
    check(`6. off: \`companion_expectations\` still answers the model, with no error, with the routine still held ("${ROUTINE_NAME}") and nothing of what the tool held`, chat2.results.some((t) => t.includes('PROBE-EXP-PAST')) && chatExpOff.offered.includes('companion_expectations') && chatExpOff.results.length > 0 && chatExpOff.results.every((t) => !errored(t) && !/PROBE-EXP/.test(t)) && chatExpOff.results.some((t) => t.includes(ROUTINE_NAME)) && !expOff.missing && !expOff.isError && !errored(expOff.content) && expOff.content.includes(ROUTINE_NAME) && !/PROBE-EXP/.test(expOff.content), { whenOn: chat2.results, whenOff: chatExpOff.results, handler: expOff });
    const qOff = await quickOpen(G1);
    await shot('T-quick-open-off.png');
    await page.keyboard.press('Escape'); await wait(400);
    const stillThere = (await record()).filter((e) => wrote.includes(e.id)).length;
    check('6. off: what it wrote to the Record stays (its two events and its two runs)', wrote.length >= 12 && stillThere === wrote.length, { wrote: wrote.length, stillThere });
    const on = await enable(GIZMOS, true);
    const backState = await until(gizmoState, 20_000, 500);
    const backFound = await until(async () => { const f = await search('Quibblefrost'); return f?.filter((r) => r.toolId === GIZMOS).length === 2 ? f : null; }, 8000);
    const backHeld = await until(async () => { const l = await heldBy(GIZMOS); return l.length === 3 ? l : null; }, 8000);
    const qOn = await quickOpen(G1);
    await page.keyboard.press('Escape'); await wait(400);
    check('6. off: Quick Open, typed into, no longer lists the record; turned on again it lists it', !qOff.rows.some((r) => r.text.includes(G1)) && qOn.rows.some((r) => r.text.includes(G1)), { off: qOff.rows.slice(0, 4), on: qOn.rows.slice(0, 4) });
    check('6. turned on again (no restart): one source, its two records and its three expectations are back', !on.error && !!backState && !!backFound && !!backHeld && ((await sources()) ?? []).filter((s) => s.toolId === GIZMOS).length === 1, { on, found: await search('Quibblefrost'), held: await heldBy(GIZMOS), sources: await call('ICompanionService', 'listRecordSources') });
    const chatOn = await ask('PROBE-ASK-SEARCH-BACK find my Quibblefrost things');
    check('6. on again: the chat tool gives the model its records again', chatOn.results.some((t) => t.includes(G1) && t.includes(G3)), chatOn.results);
  }

  // The app closed and opened.
  {
    const kept = (await record()).filter((e) => e.actor === GIZMOS || e.data?.origin === GIZMOS).map((e) => [e.id, e.kind, e.text]);
    await close();
    await launch();
    await useModel();
    const st = await until(gizmoState, 30_000, 500);
    const found = await until(async () => { const f = await search('Quibblefrost'); return f?.filter((r) => r.toolId === GIZMOS).length === 2 ? f : null; }, 10_000);
    const held = await until(async () => { const l = await heldBy(GIZMOS); return l.length === 3 ? l : null; }, 10_000);
    const again = (await record()).filter((e) => e.actor === GIZMOS || e.data?.origin === GIZMOS).map((e) => [e.id, e.kind, e.text]);
    check('closed and opened: the extension is still on and registered again by itself: its records are found and its three expectations listed (the past one "due")', !!st && st.companion === 'object' && !!found && held?.find((e) => e.id === `tool:${GIZMOS}:x-past`)?.state === 'due', { state: st, found: await call('ICompanionService', 'searchRecords', 'Quibblefrost'), held: await heldBy(GIZMOS) });
    check('closed and opened: its events and both runs are still in the Record, the same entries in the same order', kept.length >= 12 && J(again) === J(kept), { before: kept.length, after: again.length });
    await openFeed();
    await run('settings.openAppearance'); await wait(800); await clickControl('appearance.mode.light'); await wait(800); await page.keyboard.press('Escape'); await wait(400);
    await openFeed();
    const light = await feedText();
    await shot('T-feed-light.png');
    const eventKept = (await record()).filter((e) => e.actor === GIZMOS && e.data?.event === true && e.data?.object === EVENT_1);
    check('closed and opened, in light: the Companion page shows the tool\'s runs, and its event (on no run, so on no card) is read from the Record', light !== null && kept.length > 0 && notOnFeed(light, [RUN1.a, RUN1.end, RUN2.end]).length === 0 && eventKept.length === 1, light?.slice(-240) ?? 'no agents.companion on screen');
    await run('settings.openAppearance'); await wait(800); await clickControl('appearance.mode.dark'); await wait(800); await page.keyboard.press('Escape'); await wait(400);
  }

  // 10. Guards.
  console.log('  -- guards (pass before and after) --');
  {
    const routine = (await expectations()).find((e) => e.sourceRoutineId === 'wf-guard');
    const ran = turns().length; // this launch only counts new requests below
    check('10. guard: a scheduled routine is still held as an expectation (sourceRoutineId), with an objective and a state, and it ran once at the first open and not again at this one', !!routine && norm(routine.objective).length > 0 && typeof routine.state === 'string' && (await record()).some((e) => e.text.includes(ROUTINE_WORDS)) && sim.requests.filter((r) => r.tools && lastUser(r.msgs).includes('PROBE-R-GUARD') && toolResults(r.msgs).length === 0).length === 1, { routine, requests: ran });
    const hello = await ask('PROBE-CHAT-HELLO say hello');
    const answered = await until(async () => ((await chatText()) ?? '').includes('PROBE-ANSWER hello from the stand-in.'), 8000);
    check('10. guard: an ordinary chat turn the owner types reaches the model and its answer is on screen', hello.reached > 0 && !!answered, { reached: hello.reached, answered: !!answered });
    const q = await quickOpen('Probe Landmark');
    const chosen = await chooseRow(q.rows, LANDMARK);
    const shown = await until(() => page.evaluate((title) => Array.from(document.querySelectorAll('[data-px-surface="canvas"]')).some((e) => e.getClientRects().length && (e.innerText || '').includes(title)) || document.title.includes(title) || Array.from(document.querySelectorAll('.tab.active, [role="tab"][aria-selected="true"]')).some((t) => (t.textContent || '').includes(title)), LANDMARK), 5000);
    check('10. guard: Quick Open still finds a page by its title and Enter opens it', q.rows.some((r) => r.text.includes(LANDMARK)) && chosen && !!shown, { rows: q.rows.slice(0, 4), chosen, shown: !!shown });
  }
  await close();

  // ════ R: the real tools ════════════════════════════════════════════════════
  await scenario('R-real', { ext: true });
  await launch();
  await useModel();
  for (const id of [FLASHCARDS, STUDY, BUDGET]) await enable(id, true);
  await until(() => page.evaluate(() => { const t = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }); return !!t.getTool('flashcards_query') && !!t.getTool('study_session') && !!t.getTool('budget_runSync') && !!t.getTool('planner_captureTask'); }), 40_000, 500);
  const taskDue = await tool('planner_captureTask', { title: TASK_DUE, status: 'planned', dueAt: localIso(Date.now() - 2 * HOUR) }, 10_000);
  const taskLater = await tool('planner_captureTask', { title: TASK_LATER, status: 'planned', dueAt: localIso(Date.now() + 3 * DAY) });
  const taskOf = (r) => { try { return JSON.parse(r.content).task; } catch { return null; } };
  const tDue = taskOf(taskDue); const tLater = taskOf(taskLater);
  const cards = await run('flashcards.addCards', { deckName: 'Probe Deck', cards: [{ front: CARD_DUE, back: 'The width of a quokka\'s smile.' }, { front: CARD_DUE2, back: 'Eleven stone.' }, { front: CARD_NEW, back: 'Nobody knows.' }] });
  const subject = await run('study.newSubject', { name: SUBJECT });
  await wait(1500);
  // No card is due yet (all three are new): what Flashcards says and what it holds, read once its card can be found through the service.
  const cardFoundNew = !!(await until(async () => ((await search('quokkafront')) ?? []).some((r) => r.toolId === FLASHCARDS), 8000, 400));
  const dueSaysNew = await tool('flashcards_query', { action: 'due' });
  const cardsHeldNew = await heldBy(FLASHCARDS);
  await close();
  // Two cards made due yesterday, in Flashcards' own database, the app closed.
  const cardDb = path.join(scn.workspace, '.parallx/extensions/flashcards/data.db');
  const madeDue = [CARD_DUE, CARD_DUE2].map((front) => sqlite(cardDb, "UPDATE fc_cards SET state = 'review', due_at = ?, interval_days = 1, reps = 1 WHERE front = ?", [Date.now() - DAY, front]));
  let dueNow = NaN; // Flashcards' own "Due now" number, read after the restart
  await launch(); // the app closed and opened: everything below is read after a restart
  await useModel();
  await until(() => page.evaluate(() => { const t = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }); return !!t.getTool('flashcards_query') && !!t.getTool('study_session') && !!t.getTool('budget_runSync') && !!t.getTool('planner_read'); }), 40_000, 500);

  console.log('  -- set-up (passes before and after): each tool holds what it was given, by its own account --');
  {
    const tasks = await tool('planner_read', { what: 'tasks' });
    check('R set-up: Planner has both tasks (its own planner_read), one due two hours ago, one in three days', !!tDue?.id && !!tLater?.id && tDue.dueAt < Date.now() && tLater.dueAt > Date.now() && tasks.content.includes(TASK_DUE) && tasks.content.includes(TASK_LATER), { taskDue, taskLater });
    const due = await tool('flashcards_query', { action: 'due' });
    dueNow = Number((/Due now: (\d+)/.exec(due.content) || [])[1]);
    check('R set-up: Flashcards has three cards; while all were new it said "Due now: 0 · New waiting: 3", and now says two are due and one new (its own flashcards_query)', cards.value?.count === 3 && /Due now: 0 · New waiting: 3\b/.test(dueSaysNew.content) && madeDue.every((m) => m.changes === 1) && dueNow === 2 && /Due now: 2 · New waiting: 1\b/.test(due.content), { cards, madeDue, before: dueSaysNew.content.slice(0, 120), due: due.content.slice(0, 200) });
    check('R set-up: Study made the subject (study.newSubject gave it back by name)', subject.value?.name === SUBJECT, subject);
  }

  console.log('  -- new behaviour --');
  // 7. Planner, Flashcards, Study: after the app was closed and opened.
  const has = (list, toolId, word) => (list ?? []).filter((r) => r.toolId === toolId && r.title?.includes(word));
  {
    const src = (await sources()) ?? [];
    check('7. Planner, Flashcards and Study are each listed as a record source with a kind and a label (after the app was closed and opened)', [PLANNER, FLASHCARDS, STUDY].every((id) => src.some((s) => s.toolId === id && norm(s.kind).length > 0 && norm(s.label).length > 0)), src.length ? src : await call('ICompanionService', 'listRecordSources'));
    const task = has(await search('zeppelin'), PLANNER, TASK_DUE);
    check('7. Planner: a task is found by its title (searchRecords "zeppelin"), as Planner\'s, with a link', task.length === 1 && typeof task[0].uri === 'string' && task[0].uri.length > 0, await call('ICompanionService', 'searchRecords', 'zeppelin'));
    const viaTool = await tool('companion_search_records', { query: 'zeppelin' });
    check('7. Planner: `companion_search_records` gives the model the task\'s title and that Planner holds it', !viaTool.isError && viaTool.content.includes(TASK_DUE) && (viaTool.content.includes(NAMES[PLANNER]) || viaTool.content.includes(PLANNER)), viaTool);
    const held = await heldBy(PLANNER);
    const about = (list, title) => list.filter((e) => `${e.objective} ${e.detail ?? ''}`.includes(title));
    const due = about(held, TASK_DUE); const later = about(held, TASK_LATER);
    check('7. Planner: the task whose time has passed is an expectation in state "due", Planner\'s, with the task\'s due time', due.length === 1 && due[0].state === 'due' && due[0].id.startsWith(`tool:${PLANNER}:`) && due[0].dueAt === tDue?.dueAt, due.length ? due : held);
    check('7. Planner: the task due in three days is "pending" with its due time', later.length === 1 && later[0].state === 'pending' && later[0].dueAt === tLater?.dueAt, later.length ? later : held);
    const viaExp = await tool('companion_expectations', {});
    check('7. Planner: `companion_expectations` gives the model the due task and that Planner holds it', !viaExp.isError && viaExp.content.includes(TASK_DUE) && (viaExp.content.includes(NAMES[PLANNER]) || viaExp.content.includes(PLANNER)), viaExp);
    const q = await quickOpen('zeppelin licence');
    await shot('R-quick-open-task.png');
    await page.keyboard.press('Escape'); await wait(400);
    check('7. Planner: Quick Open, typed into, lists the task', q.rows.some((r) => r.text.includes(TASK_DUE)), q.rows.slice(0, 5));

    const card = has(await search('quokkafront'), FLASHCARDS, 'quokkafront');
    check('7. Flashcards: a card is found by its front text (searchRecords "quokkafront"), as Flashcards\'', card.length === 1, await call('ICompanionService', 'searchRecords', 'quokkafront'));
    const cardsHeld = await heldBy(FLASHCARDS);
    const cardsDue = cardsHeld.filter((e) => e.state === 'due' && e.id.startsWith(`tool:${FLASHCARDS}:`));
    check('7. Flashcards: while no card was due (three new ones, its card already found through the service) it held no expectation in state "due"; with two due it holds one, whose objective says how many are due: the number Flashcards itself shows (2)', cardFoundNew && /Due now: 0\b/.test(dueSaysNew.content) && !cardsHeldNew.some((e) => e.state === 'due') && dueNow === 2 && cardsDue.length >= 1 && cardsDue.some((e) => new RegExp(`\\b${dueNow}\\b`).test(String(e.objective ?? ''))), { whileNoneDue: { cardFound: cardFoundNew, flashcardsSaid: dueSaysNew.content.slice(0, 60), held: cardsHeldNew }, dueNow, held: cardsHeld.length ? cardsHeld : await call('ICompanionService', 'listExpectations') });

    const subj = has(await search('Xylography'), STUDY, SUBJECT);
    check('7. Study: the subject is found by its name (searchRecords "Xylography"), as Study\'s', subj.length >= 1, await call('ICompanionService', 'searchRecords', 'Xylography'));

    // Done: gone.
    const doneCall = await tool('planner_captureTask', { taskId: tDue?.id ?? 'none', status: 'done' });
    const goneDue = await until(async () => about(await heldBy(PLANNER), TASK_DUE).length === 0, 6000);
    check('7. Planner: once the task is done (its own tool) its expectation is gone, and the other task\'s is still there', due.length === 1 && !doneCall.isError && !!goneDue && about(await heldBy(PLANNER), TASK_LATER).length === 1, { doneCall: doneCall.content.slice(0, 120), held: await heldBy(PLANNER) });
  }

  // 8. Budget's email reading. First with no Gmail server: it fails at once.
  await openFeed();
  {
    const mark = await lastId();
    const failed = await tool('budget_runSync', {});
    const reason = failed.content.replace(/^Budget sync failed:\s*/, '');
    const entries = await until(async () => { const r = await runEntries(BUDGET, mark); return r.at(-1)?.kind === 'check' ? r : null; }, 4000) ?? await runEntries(BUDGET, mark);
    check('8. a sync that fails at once (no Gmail server): it is in the Record as Budget\'s run, that it began ("wake") and how it ended ("check", data.ok false) with the sync\'s own reason', failed.isError && /is not connected/.test(reason) && entries[0]?.kind === 'wake' && entries.at(-1)?.kind === 'check' && entries.at(-1)?.data?.ok === false && J(entries).includes("Gmail MCP tool 'mcp__gmail__list_emails' is not connected") && new Set(entries.map((e) => e.data?.runId)).size === 1 && !!entries[0]?.data?.runId, { reason, entries: entries.map((e) => [e.kind, e.text.slice(0, 80), e.data?.ok]) });
    // The page draws a moment after the Record has the entry: waited for as the other reads of the page here are (4 s).
    const shownAt = Date.now();
    const text = (await until(async () => { const t = await feedText(); return t !== null && alnum(t).includes(alnum('is not connected')) ? t : null; }, 4000)) ?? await feedText();
    console.log(`  [probe] the failure was on the page ${Date.now() - shownAt} ms after it was in the Record`);
    check('8. and the Companion page shows that failure with its reason (its card, Not done)', text !== null && alnum(text).includes(alnum('is not connected')) && (await runCards()).some((c) => alnum(c.text).includes(alnum('is not connected')) && /not done/i.test(c.text)), text?.slice(-240) ?? 'no agents.companion on screen');
  }
  // The Gmail stand-in, added and connected as Settings does.
  const gmail = await page.evaluate(async ({ script, mail, log }) => {
    const m = window.__parallx_workbench__._services.get({ id: 'IMcpClientService' });
    const cfg = { id: 'gmail', name: 'Gmail (probe stand-in)', transport: 'stdio', command: 'node', args: [script, mail, log], enabled: true, autoReconnect: false };
    try { await m.addServerConfig(cfg); await m.connectServer(cfg); } catch (e) { return { error: String(e?.message || e) }; }
    const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
    for (let i = 0; i < 50 && !tools.getTool('mcp__gmail__list_emails'); i++) await new Promise((r) => setTimeout(r, 200));
    return { status: m.getServerStatus('gmail'), tool: !!tools.getTool('mcp__gmail__list_emails') };
  }, { script: gmailScript, mail: path.join(root, 'gmail-standin-mail.json'), log: gmailCalls });
  let syncMark = 0; let firstRunId; let billRow = null;
  {
    await openFeed(); // open before the sync starts; not touched until it has ended
    syncMark = await lastId();
    holdMail = 'PROBE-MAIL-A3'; // the third email's classification is held open
    await page.evaluate(() => { window.__probeSync = { done: false }; window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('budget.sync').then((v) => { window.__probeSync = { done: true, value: v ?? null }; }, (e) => { window.__probeSync = { done: true, error: String(e?.message || e) }; }); });
    const confirmed = await clickButton(/^Sync 6 Emails$/, 30_000);
    const held = await until(() => !!sim.held, 60_000);
    await wait(1200);
    console.log('  -- set-up --');
    check('R set-up: the Gmail stand-in is connected, Budget\'s own sync asked it for emails, its "Sync 6 Emails" button was clicked, and the model is now held on the third email', gmail.status === 'connected' && gmail.tool && (await gmailAsked()).some((c) => c.name === 'list_emails' && c.args?.include_body === true) && !!confirmed && !!held, { gmail, asked: (await gmailAsked()).length, confirmed: !!confirmed, held: !!held });
    console.log('  -- new behaviour --');
    const live = await runEntries(BUDGET, syncMark);
    firstRunId = live[0]?.data?.runId;
    const at = (mark) => live.findIndex((e) => alnum(J(e)).includes(alnum(mark)));
    const between = (a, b) => J(live.slice(at(a), at(b) < 0 ? undefined : at(b)));
    check('8. the sync is in the Record while it is going (read with the model held on the third email): it began ("wake", Budget as origin, a runId, a label of its own in the text and as data.label) and has not ended', live[0]?.kind === 'wake' && !!firstRunId && live[0]?.data?.origin === BUDGET && norm(live[0]?.data?.label).length > 0 && labelled(live[0], live[0]?.data?.label) && live.every((e) => e.data?.runId === firstRunId) && !live.some((e) => e.kind === 'check'), live.map((e) => [e.kind, e.text.slice(0, 70), e.data?.label]));
    check('8. each email already read is there with its subject, in the order read, and what it was taken to be: the first two as purchases', at('PROBE-MAIL-A1') > 0 && at('PROBE-MAIL-A2') > at('PROBE-MAIL-A1') && /purchase/i.test(between('PROBE-MAIL-A1', 'PROBE-MAIL-A2')) && /purchase/i.test(between('PROBE-MAIL-A2', 'PROBE-MAIL-A3')) && at('PROBE-MAIL-O1') < 0 && at('PROBE-MAIL-A4') < 0, live.map((e) => [e.kind, e.text.slice(0, 90)]));
    const feedLive = await feedText();
    check('8. the Companion page shows it while it is going, untouched: the emails read so far are on screen', feedLive !== null && notOnFeed(feedLive, ['PROBE-MAIL-A1', 'PROBE-MAIL-A2']).length === 0 && live.length > 0 && !live.some((e) => e.kind === 'check'), feedLive?.slice(-300) ?? 'no agents.companion on screen');
    await shot('R-feed-budget-live.png');
    holdMail = null;
    sim.held?.release();
    await until(() => page.evaluate(() => window.__probeSync?.done === true), 90_000, 500);
    await settle(2500);
    const done = await until(async () => { const r = await runEntries(BUDGET, syncMark); return r.at(-1)?.kind === 'check' ? r : null; }, 5000) ?? await runEntries(BUDGET, syncMark);
    const pos = (mark) => done.findIndex((e) => alnum(J(e)).includes(alnum(mark)));
    const order = MAILS.map((m) => pos(m.mark));
    check('8. ended: every one of the six emails has its entry, in the order they were read, all in the one run with Budget as origin', order.every((p, i) => p > 0 && (i === 0 || p > order[i - 1])) && done.every((e) => e.data?.origin === BUDGET && e.data?.runId === firstRunId), { order, entries: done.map((e) => [e.kind, e.text.slice(0, 60)]) });
    const otherPart = J(done.slice(pos('PROBE-MAIL-O1'), pos('PROBE-MAIL-Z1') < 0 ? undefined : pos('PROBE-MAIL-Z1')));
    check('8. the email that was no transaction says so (not a purchase), and the one-off charge names its payee', pos('PROBE-MAIL-O1') > 0 && /\bother\b|\bnot\b|\bno\b|nothing|skipp|\bnon/i.test(otherPart) && J(done.slice(pos('PROBE-MAIL-Z1'), pos('PROBE-MAIL-A4') < 0 ? undefined : pos('PROBE-MAIL-A4'))).includes(MERCHANT_ONCE), { otherPart: otherPart.slice(0, 300) });
    const end = done.at(-1);
    check('8. how it ended: the last entry is a "check" with data.ok true and the count of transactions recorded (5)', end?.kind === 'check' && end?.data?.ok === true && new RegExp(`\\b${RECORDED}\\b`).test(J([end.text, end.data])), end ?? done.slice(-2));
    const feedEnd = await feedText();
    check('8. the Companion page, still untouched, shows the last emails and the end', feedEnd !== null && !!end && notOnFeed(feedEnd, ['PROBE-MAIL-Z1', 'PROBE-MAIL-A4']).length === 0 && alnum(feedEnd).includes(alnum(end.text).slice(0, 16)), feedEnd?.slice(-300) ?? 'no agents.companion on screen');
    await shot('R-feed-budget-ended.png');
    await clickButton(/^(Dismiss|Close|OK)$/, 1500); // the sync's own message, if it is still up

    console.log('  -- set-up --');
    const count = (r) => { try { const j = JSON.parse(r.content); return j.count ?? j.total; } catch { return r.content.slice(0, 160); } };
    // What the model read waits for a look (Budget's Review) and counts once it is accepted; a bill is found in what counts, at the next sync.
    const waiting = sqlite(path.join(scn.workspace, '.parallx/extensions/budget/data.db'), "SELECT id FROM transactions WHERE status = 'review'") ?? [];
    for (const r of waiting) await tool('budget_resolveReview', { id: r.id });
    await until(async () => (sqlite(path.join(scn.workspace, '.parallx/extensions/budget/data.db'), "SELECT id FROM transactions WHERE status = 'review'") ?? [1]).length === 0, 10_000);
    await tool('budget_runSync', {});
    // Its search is over what counts, so it is asked after.
    const found = count(await tool('budget_search', { query: MERCHANT }));
    const foundOnce = count(await tool('budget_search', { query: 'ZORBMART' }));
    billRow = sqlite(path.join(scn.workspace, '.parallx/extensions/budget/data.db'), 'SELECT display_name AS name, cadence, next_due_date AS nextDue FROM recurring_series WHERE cancelled = 0');
    check('R set-up: Budget\'s own sync recorded five transactions from the six emails (its own search: four at PROBEFLIX, one at ZORBMART), each waiting in Review, and once they were accepted it detected the bill (its database: one monthly series, next due 28 days after the last charge)', found === 4 && foundOnce === 1 && waiting.length === RECORDED && Array.isArray(billRow) && billRow.length === 1 && billRow[0].name === MERCHANT && billRow[0].cadence === 'monthly' && billRow[0].nextDue === NEXT_BILL_DAY, { found, foundOnce, waiting: waiting.length, billRow, expected: NEXT_BILL_DAY });
    console.log('  -- new behaviour --');

    // Twice.
    const mark2 = await lastId();
    const again = await tool('budget_runSync', {});
    const second = await until(async () => { const r = await runEntries(BUDGET, mark2); return r.at(-1)?.kind === 'check' ? r : null; }, 5000) ?? await runEntries(BUDGET, mark2);
    const id2 = second[0]?.data?.runId;
    check('8. twice: a second sync (nothing new to read) is its own run in the Record, begun and ended with data.ok true', !again.isError && second[0]?.kind === 'wake' && second.at(-1)?.kind === 'check' && second.at(-1)?.data?.ok === true && !!id2 && id2 !== firstRunId && second.every((e) => e.data?.runId === id2), { again: again.content.slice(0, 160), entries: second.map((e) => [e.kind, e.text.slice(0, 60), e.data?.runId]) });
  }

  // 7. Budget: what the sync left is readable.
  {
    const tx = has(await search(MERCHANT), BUDGET, MERCHANT);
    check('7. Budget: a transaction is found by its merchant (searchRecords "PROBEFLIX"), as Budget\'s', tx.length >= 1, await call('ICompanionService', 'searchRecords', MERCHANT));
    const once = has(await search('ZORBMART'), BUDGET, 'ZORBMART');
    check('7. Budget: and the one-off charge by its merchant ("ZORBMART")', once.length >= 1, await call('ICompanionService', 'searchRecords', 'ZORBMART'));
    const held = await until(async () => { const l = await heldBy(BUDGET); return l.length ? l : null; }, 5000) ?? [];
    const bill = held.find((e) => `${e.objective} ${e.detail ?? ''}`.toUpperCase().includes(MERCHANT));
    check('7. Budget: the recurring bill it detected (four charges 28 days apart) is an expectation naming the payee, "pending", with dueAt on the next due date Budget itself keeps', !!bill && bill.state === 'pending' && bill.id.startsWith(`tool:${BUDGET}:`) && typeof bill.dueAt === 'number' && Math.abs(bill.dueAt - NEXT_BILL) <= 36 * HOUR, { bill, held, budgetSays: billRow, nextDue: new Date(NEXT_BILL).toISOString() });
  }

  // 7. Each turned off, then on.
  for (const [id, query, word] of [[PLANNER, 'gondola', TASK_LATER], [FLASHCARDS, 'quokkafront', 'quokkafront'], [STUDY, 'Xylography', SUBJECT], [BUDGET, MERCHANT, MERCHANT]]) {
    const before = { found: has(await search(query), id, word).length, held: (await heldBy(id)).length, source: ((await sources()) ?? []).some((s) => s.toolId === id) };
    const off = await enable(id, false);
    const went = await until(async () => { const f = await search(query); const s = await sources(); return Array.isArray(f) && Array.isArray(s) && has(f, id, word).length === 0 && !s.some((x) => x.toolId === id) && (await heldBy(id)).length === 0; }, 4000, 200);
    const whenOff = { found: has(await search(query), id, word).length, held: (await heldBy(id)).length, source: ((await sources()) ?? []).some((s) => s.toolId === id) };
    const on = await enable(id, true);
    const back = await until(async () => has(await search(query), id, word).length >= 1 && (id === STUDY || (await heldBy(id)).length >= 1), 30_000, 500);
    check(`7. ${NAMES[id]} turned off: its records and its expectations are not there (they were); turned on again they are back, with no restart`, !off.error && !on.error && before.found >= 1 && before.source && (id === STUDY || before.held >= 1) && !!went && !!back, { before, whenOff, back: !!back });
  }

  // 9. The core names no tool.
  {
    const errorsBefore = errors.length;
    const optional = (await allTools()).filter((t) => !t.required && t.on).map((t) => t.id);
    const refused = [];
    for (const id of optional) { const r = await enable(id, false); if (r.error) refused.push([id, r.error]); }
    await wait(2500);
    const stillOn = (await allTools()).filter((t) => !t.required && t.on).map((t) => t.id);
    console.log('  -- set-up --');
    check('R set-up: every optional tool is turned off (Planner, Agents, Budget, Flashcards, Study and the rest); only the required ones run', optional.length >= 5 && stillOn.length === 0 && refused.length === 0, { turnedOff: optional, stillOn, refused });
    console.log('  -- new behaviour --');
    const src = await sources();
    const held = (await expectations()).filter((e) => e.toolId !== undefined && e.toolId !== null);
    check('9. with every optional tool off the service lists no record source and no tool-held expectation, and finds nothing', Array.isArray(src) && src.length === 0 && held.length === 0 && J(await search('zeppelin')) === '[]' && J(await search(MERCHANT)) === '[]', { sources: await call('ICompanionService', 'listRecordSources'), held, search: await call('ICompanionService', 'searchRecords', 'zeppelin') });
    const a = await tool('companion_search_records', { query: 'zeppelin' });
    const b = await tool('companion_expectations', {});
    check('9. the two chat tools still answer, in words and with no error, and give none of the tools\' things', !a.missing && !b.missing && !a.isError && !b.isError && norm(a.content).length > 0 && norm(b.content).length > 0 && ![a, b].some((r) => [TASK_DUE, TASK_LATER, MERCHANT, 'quokkafront', SUBJECT].some((w) => r.content.includes(w))), { search: a, expectations: b });
    const woke = await wake('probe: everything optional is off');
    check('9. nothing throws: the loop wakes and finishes, the Record can still be read, no page error since the tools were turned off', !!src && woke.ok && (await record()).length > 0 && errors.length === errorsBefore, { woke, pageErrors: errors.slice(errorsBefore) });
    await shot('R-all-off.png');
  }
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await page.screenshot({ path: path.join(shots, 'stopped.png') }); } catch { /* no window */ }
} finally {
  sim.held?.release();
  await app?.close().catch(() => {});
  ollama.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exit(problems.length ? 1 : 0);
