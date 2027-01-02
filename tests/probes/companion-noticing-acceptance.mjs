// companion-noticing-acceptance.mjs — decides whether piece 4 of the companion
// (Noticing: a missed or surprising expectation is a reason to act or speak,
// his reaction is a verdict, it asks ahead, scheduled jobs of the app move
// onto the loop, and the Companion page with its presence; docs/AUTONOMY.md,
// docs/MASTER_LIST.md "The companion", his picks 1B, 2B, 3B with 3C, 4A, 5A)
// does what the owner asked for: "it helps you, suggests things to you",
// "the AI needs to be aware of what's happening, what's changed, what could
// change", "a dedicated feed and record of what it did, what it thought ...
// I need to be able to steer if needed", "Autonomy means autonomy".
//
// @acceptance: written from the request before the build. The builder does not edit this file.
//
// Boots the built app hidden over three new app roots. A tiny extension the
// probe writes into <appRoot>/data/extensions ("probe-lab.orchard", shown as
// "Probe Orchard") stands for any tool: it holds expectations through
// `api.companion.registerExpectations`, notes what happened in its work,
// reports a run of its own, and contributes one dashboard widget type whose
// refresh is plain code. A stand-in Ollama on localhost:11434 plays the
// model: in a noticing turn it does what the probe queued for that turn
// (companion_tell, companion_ask, or nothing). It proves the plumbing, not a
// real model's judgement. No network is used.
//
//   N  noticing, speaking and his verdicts. Nothing late: the empty case.
//      The tool's own run as a card (running, done, not done, Every Step).
//      A tool-held expectation goes past due: one noticing turn, by itself;
//      its brief; companion_tell with an offer as a Noticed card, the count
//      on the bell (not the Agents icon nor the status bar), no toast and no dialog;
//      another tab shown and back; light; Tab reach. Do It (mouse): the offer
//      is run with full access and taken back from its card (Tab and Enter).
//      A second late one: not by itself inside 30 minutes, on a wake; told
//      with no offer; Not Now (Tab and Enter); two wakes raise nothing. A
//      third: Agents turned off (the service still lists it, the loop still
//      runs a turn), on again; Stop (mouse). A silent turn. The app closed
//      and opened: Stop holds, nothing is looked at twice, a new late one is
//      still raised.
//   Q  asking ahead and speaking to a run. A routine that never meets its
//      check and a late tool-held expectation, at one open. The noticing
//      turn asks two questions and goes on working. He types half an answer
//      while the page changes under him, then answers (Enter); the second by
//      the command. The routine's next try is briefed with his words, is
//      held open, and he speaks to it on its card (Enter, then Send). Out of
//      tries, that is a reason of the companion's own.
//   D  duties and the dashboard. Four widgets seeded as left two days ago:
//      daily, hourly, manual, and one on a page with a daily schedule. The
//      app closed and opened with nobody clicking. Then duties the probe
//      hands the loop through ICompanionService.registerDuty: three days
//      late, never done, done already, failing.
//
// The contract the probe holds the build to (names the builder meets):
// - Record: a noticing turn is a "wake" with data.noticing === true, then a
//   "brief". What the companion says is a "said", actor "companion", with
//   data.notice = { kind: 'notice' | 'question', about?, offer?, open: true }.
//   A verdict is a "note", actor "owner", data.verdict = { notice, verdict,
//   about? }. An answer is a "said", actor "owner", data.answer = { question,
//   about? }.
// - ICompanionService: listNotices() -> [{ id, kind, text, about?, offer?,
//   ts }] oldest first; react(noticeId, 'do-it' | 'not-now' | 'stop');
//   answer(noticeId, text); registerWatches(() => string[]);
//   registerDuty({ id, objective, schedule, lastDoneAt?, run }) -> IDisposable,
//   listed by listExpectations() as "duty:<id>".
// - Commands: "companion.react" ({ noticeId, verdict }), "companion.answer"
//   ({ noticeId, text }), "companion.wake", "companion.openFeed" and
//   "agents.show" (both open Companion).
// - Model tools in a background run: companion_tell { text, about?, offer? },
//   companion_ask { question, about? }.
// - Agents view: segmented "agents.tab" with Companion, Routines, History,
//   Mind. The page is "agents.companion". Notice controls
//   "agents.notice.doIt|notNow|stop|answer|send.<noticeId>". Run cards
//   "agents.run.card.<n>" with "agents.run.everyStep|say|send|continue|undo|
//   undoAnyway.<n>"; Every Step shows "agents.feed.list" inside the card with
//   role=listitem rows and "agents.feed.undoEntry.<entryId>".
// - Presence: the status bar entry of Agents (.agents-status) and the count
//   on the Agents icon ([data-icon-id="agents-container"]).
//
// Readings the probe took where the request leaves room (also in the report):
// - The four section titles (Noticed, Now, Coming Up, Earlier) are headings
//   (h1-h5 or role="heading") inside "agents.companion", with exactly those
//   words; a card belongs to the last such heading before it.
// - <n> of a run card is whatever follows "agents.run.card."; the probe finds
//   a card by words it must show and uses its own <n> for its controls.
// - A run's state is read as words on its card: Running, Done, Not done,
//   Taken back (any case).
// - "By itself" is within 60 s of the reason appearing (the loop looks every
//   30 s). "Not by itself inside 30 minutes" is watched for 45 s.
// - A reason is "named" when the brief holds the expectation's objective and
//   the tool's name ("Probe Orchard"); a note when it holds the note's
//   object; a watch when it holds the bullet's words. Bullets under another
//   heading of HEARTBEAT.md are not watches.
// - After Not Now the same thing is not raised in this period: two wakes
//   start no noticing turn. That it comes back in a later period needs a
//   clock and is not shown here.
// - After Stop, the tool saying that expectation is due again (a new dueAt,
//   written while the app is closed) still raises nothing.
// - With Agents turned off its status entry and its page are gone; the
//   service lists the notices and a wake still runs a noticing turn.
// - "Did not stop or wait": the model's next request of the same turn came
//   within 20 s of the question, while the question was open, and the turn
//   then wrote a file.
// - A duty's run is "in the Record" when an entry made after it names the
//   duty (its id as "duty:<id>" or its objective) with the detail it gave. A
//   widget's refresh is in the Record when an entry made after the open
//   names the widget (its title or its id) or carries a "duty:" expectation.
// - A failing duty is 'missed' or, while tries remain, 'due'; its reason
//   holds the detail. After three wakes it is 'missed' and was run two or
//   three times.
// - A scheduled widget or page is one "duty:" expectation each.
// - "Due in words" on a Coming Up row: the row holds words beside the
//   objective and the tool's name that say a time (in, due, on, at, today,
//   tomorrow, a weekday, a month, day, hour).
// - A tool call's line holds no raw JSON: the card's own text (Every Step
//   closed) has no `{"` and no `"path"`.
// - A page update "while he types": a tool's run beginning puts a new card
//   on the page; the field keeps its text, the focus and the caret.
//
// What this cannot show here: the owner's own model's judgement of what is
// worth saying or asking (the stand-in does what it is told); a real day
// passing (that Not Now lets a thing be raised in a later period, that a
// duty is owed again tomorrow); 30 minutes passing (only that no second turn
// comes by itself in 45 s); Windows.
// Needs port 11434 free (stop Ollama first on the owner's machine) and must
// not be started in the last 40 minutes before local midnight. About 11 minutes on
// the app before the build (every wait runs out); less once it is built.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/companion-noticing-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { openAll, pickByKeys, pickByMouse, runMenu } from './companion-page.mjs';
import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-noticing-'));
const shots = path.join(root, 'shots');
await fs.mkdir(shots, { recursive: true });

const MODEL = 'probe-model:30b';
const ORCHARD = 'probe-lab.orchard';
const ORCHARD_NAME = 'Probe Orchard';
const AGENTS = 'parallx.agents';
const WIDGET_TYPE = `${ORCHARD}.sap`;
const HOUR = 3_600_000; const DAY = 86_400_000;
const T0 = Date.now();
const exId = (id) => `tool:${ORCHARD}:${id}`;

// What the tool holds, and what the stand-in says about it.
const X_FUTURE = { id: 'x-future', objective: 'PROBE-EXP-FUTURE order more sprockets', dueAt: T0 + 3 * DAY };
const X_MET = { id: 'x-met', objective: 'PROBE-EXP-MET count the washers', dueAt: T0 - HOUR, state: 'met' };
const late = (id, objective, ago = 2 * HOUR) => ({ id, objective, dueAt: Date.now() - ago });
const O_LATE = 'PROBE-EXP-LATE prune the quillberry hedge';
const O_SECOND = 'PROBE-EXP-SECOND mend the east fence';
const O_THIRD = 'PROBE-EXP-THIRD clear the mill race';
const O_OFF = 'PROBE-EXP-OFF feed the bees';
const O_FOURTH = 'PROBE-EXP-FOURTH stack the cordwood';
const O_FIFTH = 'PROBE-EXP-FIFTH turn the compost';
const O_QUIET = 'PROBE-EXP-QUIET oil the press';
const NOTE_1 = 'PROBE-NOTE-ONE three saplings to the frost';
const NOTE_2 = 'PROBE-NOTE-TWO a branch across the lane';
const WATCH_1 = 'PROBE-WATCH-ONE tell me when the frost comes';
const WATCH_2 = 'PROBE-WATCH-TWO tell me if the well runs low';
const WATCH_CODE = 'PROBE-WATCH-CODE the gate is left open';
const NOT_A_WATCH = 'PROBE-NOT-A-WATCH this bullet is under another heading';
const HEARTBEAT = `# Heartbeat\n\nWhat I want kept an eye on.\n\n## Watch\n\n- ${WATCH_1}\n- ${WATCH_2}\n\n## Notes\n\n- ${NOT_A_WATCH}\n`;
const TELL_1 = 'PROBE-TELL-ONE the quillberry hedge was due two hours ago.';
const OFFER_1 = 'PROBE-OFFER-ONE write a pruning note into notes/pruned.md';
const DOIT_FILE = 'notes/pruned.md';
const DOIT_FINAL = 'PROBE-DOIT-FINAL the pruning note is written.';
const TELL_2 = 'PROBE-TELL-TWO the east fence is still down.';
const TELL_3 = 'PROBE-TELL-THREE the mill race is choked.';
const OFFER_3 = 'PROBE-OFFER-THREE rake it out';
const TELL_OFF = 'PROBE-TELL-OFF the bees were not fed.';
const TELL_5 = 'PROBE-TELL-FIVE the compost wants turning.';
const SILENT = 'PROBE-SILENT nothing here is worth saying.';
const ASK_1 = 'PROBE-ASK-ONE which book should the quotes come from?';
const ASK_2 = 'PROBE-ASK-TWO do you want the press oiled weekly?';
const ASK_FILE = 'notes/after-ask.md';
const ASK_FINAL = 'PROBE-ASK-FINAL I have asked and gone on.';
const ANSWER_1 = 'PROBE-ANSWER-ONE take them from the Enchiridion';
const ANSWER_2 = 'PROBE-ANSWER-TWO yes weekly';
const STEER_1 = 'PROBE-STEER-ONE skip the long ones';
const STEER_2 = 'PROBE-STEER-TWO and none by Seneca';
const R1_SAID = 'PROBE-R1-SAID I found nothing new today.';
const ROUTINE_NAME = 'Probe Stuck Routine';
const RUN_A = { label: 'PROBE-RUN-A picking the quillberries', a: 'PROBE-STEP-A1 picked twelve', b: 'PROBE-STEP-A2 the basket is full', end: 'PROBE-RUN-A-END twelve picked' };
const RUN_B = { label: 'PROBE-RUN-B weighing the baskets', a: 'PROBE-STEP-B1 the scale is broken', end: 'PROBE-RUN-B-END gave up' };
const RUN_C = { label: 'PROBE-RUN-C sweeping the yard' };
const SEEDED = ['The obstacle is the way.', 'Well begun is half done.', 'Fortune favours the bold.'];
const W_DAILY = 'Probe Daily Widget'; const W_HOURLY = 'Probe Hourly Widget'; const W_MANUAL = 'Probe Manual Widget'; const W_PAGED = 'Probe Paged Widget';
const OLD_OUT = 'PROBE-OLD-OUT as it was left two days ago';
const DUTY_DETAIL = 'PROBE-DUTY-DETAIL watered four trays';
const DUTY_FAIL = 'PROBE-DUTY-FAIL the pump is dry';

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${short(got)}`}`); if (!ok) problems.push(name); };
const short = (v) => { const s = JSON.stringify(v === undefined ? 'undefined' : v); return s.length > 460 ? `${s.slice(0, 460)}…` : s; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, step = 250) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } };
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const has = (text, words) => norm(text).includes(norm(words));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const J = (v) => JSON.stringify(v ?? null);

const nowLocal = new Date();
if (nowLocal.getHours() === 23 && nowLocal.getMinutes() >= 20) {
  console.log('[probe] too close to midnight: the period would change during the run. Start it again after 00:00.');
  process.exit(1);
}
const midnight = new Date(nowLocal.getFullYear(), nowLocal.getMonth(), nowLocal.getDate()).getTime();

// ── The stand-in model ──────────────────────────────────────────────────────
// A run is known by a marker in what it was told. `sim.scripts[marker]` is a
// function (msgs, entry) -> reply, or { steps, final }. A request that names
// a probe expectation and belongs to no script is a noticing turn: its first
// request takes the next plan the probe queued (none queued: it says SILENT
// and calls nothing). A reply is { content?, call?: [tool, args], hold? }.
const sim = { scripts: {}, requests: [], held: null, lastAt: 0, noticeQueue: [], noticeNow: null, noticeTurns: [] };
const sinceUser = (msgs) => { let u = -1; msgs.forEach((m, i) => { if (m.role === 'user') u = i; }); return msgs.slice(u + 1); };
const toolResults = (msgs) => sinceUser(msgs).filter((m) => m.role === 'tool').map((m) => String(m.content ?? ''));
const lastUser = (msgs) => { let t = ''; for (const m of msgs) if (m.role === 'user') t = String(m.content ?? ''); return t; };
const fresh = (msgs) => toolResults(msgs).length === 0 && !sinceUser(msgs).some((m) => m.role === 'assistant');
const turns = (from = 0) => sim.requests.slice(from).filter((r) => r.tools);
// A noticing turn is known by what only its brief carries: what he asked it
// to watch. Without that, by a probe expectation named in a run of no script.
const WATCHED = /PROBE-WATCH-/;
const NOTICING = /PROBE-EXP-|Probe Stuck Routine/;
const isNoticing = (r) => r.tools && (WATCHED.test(r.json) || NOTICING.test(r.json));
function stepOf(s, msgs) {
  const n = toolResults(msgs).length;
  if (fresh(msgs)) s.started = (s.started ?? 0) + 1;
  if (n < s.steps.length) { const [tool, args, opts] = s.steps[n]; return { content: `step ${n + 1}`, call: [tool, args], hold: !!opts?.hold }; }
  s.finals = (s.finals ?? 0) + 1;
  return { content: s.final };
}
function plan(msgs, entry) {
  const said = lastUser(msgs);
  const users = JSON.stringify(msgs.filter((m) => m.role === 'user'));
  const keys = Object.keys(sim.scripts);
  const key = keys.find((k) => said.includes(k)) ?? keys.find((k) => users.includes(k));
  const script = key ? sim.scripts[key] : null;
  const spent = script && typeof script !== 'function' && (script.finals ?? 0) > 0 && fresh(msgs);
  if (script && !spent && !WATCHED.test(entry.json)) return typeof script === 'function' ? script(msgs, entry) : stepOf(script, msgs);
  if (WATCHED.test(entry.json) || NOTICING.test(entry.json)) {
    if (fresh(msgs)) { sim.noticeNow = sim.noticeQueue.shift() ?? { name: 'silent', steps: [], final: SILENT }; sim.noticeTurns.push({ i: entry.i, name: sim.noticeNow.name, toolNames: entry.toolNames, json: entry.json }); }
    return stepOf(sim.noticeNow ?? { steps: [], final: SILENT }, msgs);
  }
  return { content: 'ok' };
}
const script = (marker, steps, final) => { sim.scripts[marker] = { steps, final, started: 0, finals: 0 }; return sim.scripts[marker]; };
const queueNotice = (name, steps, final = `PROBE-NOTICED ${name} done.`) => { sim.noticeQueue.push({ name, steps, final, started: 0, finals: 0 }); };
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
      const entry = { i: sim.requests.length, at: Date.now(), msgs, toolNames, tools: toolNames.length > 0, json: JSON.stringify(msgs), reply: null };
      sim.requests.push(entry);
      sim.lastAt = Date.now();
      const reply = (entry.tools ? plan(msgs, entry) : { content: 'Probe' }) ?? { content: 'ok' };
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
      setTimeout(() => sim.held?.entry === entry && sim.held.release(), 120_000); // never hangs the app for good
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(11434, '127.0.0.1', () => resolve(server)); });
}
/** No request for `quiet` ms and nothing held: the app has stopped asking the model. */
async function settle(quiet = 3500, max = 90_000) {
  const end = Date.now() + max;
  while (Date.now() < end) {
    const open = sim.requests.some((r) => !r.answeredAt && !(sim.held?.entry === r));
    if (!sim.held && !open && Date.now() - sim.lastAt > quiet) return true;
    await sleep(300);
  }
  return false;
}

// ── The tiny extension ──────────────────────────────────────────────────────
// Everything it gives the companion goes through `api.companion`, once, in
// activate; its widget type through `api.dashboard`. Its commands only let
// the probe say "now note this", "now report that", as its own work would.
function orchardActivate(api, context, DATA) {
  const st = { companion: typeof api.companion, registered: [], errors: [], refreshes: [], activatedAt: Date.now() };
  const own = (d) => { if (d && typeof d.dispose === 'function') context.subscriptions.push(d); return d; };
  const attempt = (name, fn) => { try { const v = fn(); st.registered.push(name); return v; } catch (e) { st.errors.push(`${name}: ${String((e && e.message) || e)}`); return undefined; } };
  const c = api.companion;
  let expectations = DATA.expectations.slice();
  const listeners = new Set();
  own(api.commands.registerCommand('probeOrchard.state', () => JSON.parse(JSON.stringify(st))));
  if (c) attempt('expectations', () => own(c.registerExpectations({ list: async () => expectations.slice(), onDidChange: (listener) => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; } })));
  attempt('widget', () => own(api.dashboard.registerWidgetType({
    typeId: DATA.widgetType, displayName: 'Probe Sap', description: 'A widget the acceptance probe contributes: its refresh is plain code.', category: 'query',
    defaultSize: { colSpan: 3, rowSpan: 2 }, defaultConfig: {}, renderMode: 'markdown', defaultRefreshPolicy: { kind: 'manual' },
    refresh: async (ctx) => { st.refreshes.push({ id: ctx.instanceId, at: Date.now() }); return `PROBE-WIDGET-OUT ${ctx.instanceId} refreshed ${st.refreshes.filter((r) => r.id === ctx.instanceId).length}`; },
  })));
  const need = (fn) => async (...args) => { if (!c) return { error: 'api.companion is not there' }; try { await fn(...args); return { ok: true }; } catch (e) { return { error: String((e && e.message) || e) }; } };
  const runs = {};
  own(api.commands.registerCommand('probeOrchard.note', need((event) => c.note(event))));
  own(api.commands.registerCommand('probeOrchard.runBegin', need((label) => { runs[label] = c.beginRun({ label }); })));
  own(api.commands.registerCommand('probeOrchard.runReport', need((label, text, options) => (options ? runs[label].report(text, options) : runs[label].report(text)))));
  own(api.commands.registerCommand('probeOrchard.runEnd', need(async (label, summary, ok) => { await runs[label].end(summary, { ok }); delete runs[label]; })));
  own(api.commands.registerCommand('probeOrchard.setExpectations', need((list) => { expectations = list; for (const l of listeners) l(); })));
}
/** Written while the app is closed: what the tool holds when it next starts. */
async function installOrchard(expectations) {
  const dir = path.join(scn.appRoot, 'data/extensions', ORCHARD);
  await fs.mkdir(dir, { recursive: true });
  const commands = ['state', 'note', 'runBegin', 'runReport', 'runEnd', 'setExpectations'].map((c) => ({ id: `probeOrchard.${c}`, title: `Probe Orchard ${c}`, category: 'Probe Orchard' }));
  await fs.writeFile(path.join(dir, 'parallx-manifest.json'), JSON.stringify({ manifestVersion: 1, id: ORCHARD, name: ORCHARD_NAME, version: '0.0.1', publisher: 'probe-lab', description: 'A tiny tool the acceptance probe installs: it expects things of an orchard.', main: 'main.js', activationEvents: ['*'], engines: { parallx: '^0.1.0' }, contributes: { commands } }, null, 2));
  await fs.writeFile(path.join(dir, 'main.js'), `const DATA = ${JSON.stringify({ expectations, widgetType: WIDGET_TYPE })};\n${orchardActivate.toString()}\nexport async function activate(api, context) { orchardActivate(api, context, DATA); }\nexport async function deactivate() {}\n`);
}

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page; let scn;
async function scenario(name) {
  const dir = path.join(root, name);
  scn = { name, appRoot: path.join(dir, 'app'), workspace: path.join(dir, 'workspace') };
  for (const d of [path.join(scn.appRoot, 'data/chromium-cache'), path.join(scn.workspace, '.parallx'), path.join(scn.workspace, 'notes')]) await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(scn.appRoot, 'data/last-workspace.json'), JSON.stringify({ path: scn.workspace }));
  // No background indexing, suggestions or heartbeat: the loop, the tool and the probe are the only things acting.
  await fs.writeFile(path.join(scn.workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  await fs.writeFile(path.join(scn.workspace, 'notes/untouched.md'), 'PROBE-UNTOUCHED nothing writes this file.\n');
  sim.requests.length = 0; sim.held = null; sim.lastAt = Date.now(); sim.scripts = {}; sim.noticeQueue = []; sim.noticeNow = null; sim.noticeTurns = [];
  await fs.writeFile(path.join(scn.workspace, '.parallx/HEARTBEAT.md'), HEARTBEAT); // what he asked it to watch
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
const after = async (mark) => (await record()).filter((e) => e.id > mark);
const lastId = async () => (await record()).reduce((m, e) => Math.max(m, e.id), 0);
/** The open notices as the service lists them: an array, or null when it cannot say. */
const notices = async () => { const r = await call('ICompanionService', 'listNotices'); return Array.isArray(r.value) ? r.value : null; };
const noticesRaw = () => call('ICompanionService', 'listNotices');
const wake = async (why) => Promise.race([run('companion.wake', why), sleep(120_000).then(() => ({ ok: false, error: 'companion.wake did not finish in 120 s' }))]);
const enable = (toolId, on) => call('IToolEnablementService', 'setEnablement', toolId, on);
const sql = async (query, params = []) => { const r = await call('IDatabaseService', 'all', query, params); return Array.isArray(r.value) ? r.value : []; };
const sqlRun = (query, params = []) => call('IDatabaseService', 'run', query, params);
const fileText = (rel) => fs.readFile(path.join(scn.workspace, rel), 'utf8').catch(() => null);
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
const orchard = async () => { const r = await run('probeOrchard.state'); return r.ok && r.value && typeof r.value === 'object' ? r.value : null; };
const orchardOn = async () => { await enable(ORCHARD, true); return until(orchard, 40_000, 500); };
/** The tool now holds this list; waited for until the companion reads it so. */
async function hold(list) {
  const r = await run('probeOrchard.setExpectations', list);
  await until(async () => { const ids = (await expectations()).filter((e) => e.toolId === ORCHARD).map((e) => e.id).sort(); return same(ids, list.map((e) => exId(e.id)).sort()); }, 8000, 400);
  return r;
}
/** The noticing turns that began after `mark`: their "wake" entries. */
const noticingWakes = async (mark) => (await after(mark)).filter((e) => e.kind === 'wake' && e.data?.noticing === true);
const awaitNoticing = (mark, ms, count = 1) => until(async () => { const w = await noticingWakes(mark); return w.length >= count ? w : null; }, ms, 1000);
/** The brief that follows a noticing wake (before any later wake). */
async function briefOf(wakeEntry) {
  if (!wakeEntry) return null;
  const rest = (await record()).filter((e) => e.id > wakeEntry.id);
  const next = rest.findIndex((e) => e.kind === 'wake');
  return (next < 0 ? rest : rest.slice(0, next)).find((e) => e.kind === 'brief') ?? null;
}
const saidNotices = async (mark) => (await after(mark)).filter((e) => e.kind === 'said' && e.actor === 'companion' && e.data?.notice && typeof e.data.notice === 'object');
const verdicts = async (mark) => (await after(mark)).filter((e) => e.kind === 'note' && e.actor === 'owner' && e.data?.verdict && typeof e.data.verdict === 'object');
const answers = async (mark) => (await after(mark)).filter((e) => e.kind === 'said' && e.actor === 'owner' && e.data?.answer && typeof e.data.answer === 'object');

// ── The screen ──────────────────────────────────────────────────────────────
/** A control by its kit id, as it is on screen, or null. */
const control = (id) => page.evaluate((id) => {
  const el = Array.from(document.querySelectorAll(`[data-px-id="${CSS.escape(id)}"]`)).find((e) => e.getClientRects().length);
  if (!el) return null;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const labelled = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => document.getElementById(i)?.textContent || '').join(' ').trim();
  const inner = el.matches('input,textarea') ? el : el.querySelector('input,textarea');
  const name = (el.getAttribute('aria-label') || inner?.getAttribute('aria-label') || labelled || inner?.getAttribute('placeholder') || el.textContent || el.getAttribute('title') || '').trim();
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return { text: el.innerText ?? '', name, tag: el.tagName, role: el.getAttribute('role'), x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true', open: !!hit && (hit === el || el.contains(hit)) };
}, id);
const clickControl = async (id) => { const c = await control(id); if (!c || !c.open) return false; await page.mouse.click(c.x, c.y); return true; };
/** A text field by its kit id: what is in it, whether it has the focus, where the caret is. */
const field = (id) => page.evaluate((id) => {
  const el = Array.from(document.querySelectorAll(`[data-px-id="${CSS.escape(id)}"]`)).find((e) => e.getClientRects().length);
  const input = el ? (el.matches('input,textarea') ? el : el.querySelector('input,textarea')) : null;
  if (!input) return null;
  return { value: input.value, focused: document.activeElement === input, caret: input.selectionStart };
}, id);
/**
 * The Companion page as it is on screen, or null: its words, its section
 * headings in order, each section's words, its run cards (with the section
 * each is under) and every control in it.
 */
// (2027-01-02: Needs you, Now, then the days; a run is a line, opened here to be read.)
const companion = async () => { await openAll(page); return page.evaluate(() => {
  const vis = (e) => e.getClientRects().length > 0;
  const box = Array.from(document.querySelectorAll('[data-px-id="agents.companion"]')).find(vis);
  if (!box) return null;
  const title = (h) => { const t = (h.textContent || '').replace(/\s+/g, ' ').trim(); return /^(Needs you|Now)$/.test(t) ? t : 'Earlier'; }; // every day is what ran earlier
  const heads = Array.from(box.querySelectorAll('h1,h2,h3,h4,h5,[role="heading"]')).filter(vis);
  const sectionOf = (el) => { let s = null; for (const h of heads) if (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) s = title(h); return s; };
  const sections = {};
  heads.forEach((h, i) => { const r = document.createRange(); r.setStartAfter(h); if (heads[i + 1]) r.setEndBefore(heads[i + 1]); else r.setEndAfter(box.lastChild ?? box); sections[title(h)] = `${sections[title(h)] ?? ''} ${r.toString().replace(/\s+/g, ' ').trim()}`.trim(); });
  const nameOf = (el) => { const inner = el.matches('input,textarea') ? el : el.querySelector('input,textarea'); const labelled = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => document.getElementById(i)?.textContent || '').join(' ').trim(); return (el.getAttribute('aria-label') || inner?.getAttribute('aria-label') || labelled || inner?.getAttribute('placeholder') || el.textContent || el.getAttribute('title') || '').trim(); };
  const b = box.getBoundingClientRect();
  const controls = Array.from(box.querySelectorAll('[data-px-id]')).filter(vis).map((el) => { const r = el.getBoundingClientRect(); return { id: el.getAttribute('data-px-id'), name: nameOf(el), tag: el.tagName, role: el.getAttribute('role'), section: sectionOf(el), inside: r.left >= b.left - 1 && r.right <= b.right + 1 }; });
  const cards = Array.from(box.querySelectorAll('[data-px-id^="agents.run.card."]')).filter(vis).map((el) => ({
    id: el.getAttribute('data-px-id'), n: el.getAttribute('data-px-id').slice('agents.run.card.'.length), state: (/, (Running|Done|Not done|Taken back)(?:,|$)/.exec(el.querySelector('.agents-line__open')?.getAttribute('aria-label') ?? '') ?? [])[1] ?? '', text: el.innerText ?? '', section: sectionOf(el), top: el.getBoundingClientRect().top + box.scrollTop,
    controls: Array.from(el.querySelectorAll('[data-px-id]')).filter(vis).map((c) => c.getAttribute('data-px-id')),
    rows: Array.from(el.querySelectorAll('[data-px-id="agents.feed.list"] [role="listitem"]')).map((r) => r.innerText ?? ''),
  }));
  return { text: box.innerText ?? '', heads: heads.map(title).filter((t, i, all) => t !== all[i - 1]), sections, controls, cards, width: Math.round(b.width), overflowX: box.scrollWidth - box.clientWidth };
}); };
const sectionText = (p, name) => (p ? Object.entries(p.sections).find(([k]) => norm(k) === norm(name))?.[1] ?? null : null);
const cardWith = (p, words) => p?.cards.find((c) => has(c.text, words)) ?? null;
const inSection = (c, name) => !!c && norm(c.section) === norm(name);
const stateIs = (c, word) => !!c && norm(c.state) === norm(word);
const ORDER = ['needs you', 'now', 'earlier'];
const inOrder = (heads) => { const at = heads.map((h) => ORDER.indexOf(norm(h))); return at.every((v, i) => v >= 0 && (i === 0 || v > at[i - 1])); };
/** The Agents view's tab buttons, and which is chosen. */
const agentsTabs = () => page.evaluate(() => {
  const seg = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length);
  if (!seg) return null;
  return Array.from(seg.querySelectorAll('button,[role="radio"],[role="tab"]')).map((b) => { const r = b.getBoundingClientRect(); return { label: (b.textContent || '').trim(), chosen: b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true', x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
});
const clickTab = async (label) => { const t = (await agentsTabs())?.find((x) => norm(x.label) === norm(label)); if (!t) return false; await page.mouse.click(t.x, t.y); await wait(700); return true; };
/** The Agents entry of the status bar, or null when it is not shown. */
const statusLine = () => page.evaluate(() => {
  const el = Array.from(document.querySelectorAll('.agents-status')).find((e) => e.getClientRects().length);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { text: (el.innerText || '').trim(), name: el.getAttribute('aria-label') || '', x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
const statusSays = (s, words) => !!s && (has(s.text, words) || has(s.name, words));
/** The count on the bell, where what waits on him is counted (his order of 2026-12-09), or null when none shows. */
const bellCount = () => page.evaluate(() => {
  const badge = document.querySelector('.titlebar-bell-badge');
  return !badge || badge.classList.contains('badge-hidden') || !badge.getClientRects().length ? null : (badge.textContent || '').trim();
});
/** The count on the Agents icon, or null: approvals only, never what the bell counts. */
const iconCount = () => page.evaluate(() => {
  const badge = document.querySelector('[data-icon-id="agents-container"] .activity-bar-badge');
  return !badge || badge.classList.contains('badge-hidden') || !badge.classList.contains('activity-bar-badge--count') ? null : (badge.textContent || '').trim();
});
/** What is over his work: toasts and dialogs on screen. */
const popups = () => page.evaluate(() => {
  const vis = (e) => e.getClientRects().length > 0;
  return [...Array.from(document.querySelectorAll('.parallx-notification')).filter(vis), ...Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"],dialog[open]')).filter(vis)].map((e) => (e.innerText || '').slice(0, 120));
});
const focusAgentsTabs = () => page.evaluate(() => { const t = Array.from(document.querySelectorAll('[data-px-id="agents.tab"]')).find((e) => e.getClientRects().length); (t?.querySelector('button,[tabindex]') ?? t)?.focus?.(); });
/** Tab through the window from the Agents tabs: the kit ids focus landed on, in order. */
async function tabWalk(max = 140) {
  await focusAgentsTabs();
  const seen = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => document.activeElement?.closest?.('[data-px-id]')?.getAttribute('data-px-id') ?? null);
    if (id) seen.push(id);
  }
  return [...new Set(seen)];
}
/** With Tab only, go to this control. True when focus is on it. */
async function tabTo(id, max = 140) {
  await focusAgentsTabs();
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((id) => !!document.activeElement?.closest?.(`[data-px-id="${CSS.escape(id)}"]`), id)) return true;
  }
  return false;
}
const openCompanion = async (command = 'companion.openFeed') => { const r = await run(command); await wait(900); return r; };
const chosenTab = async () => (await agentsTabs())?.find((t) => t.chosen)?.label ?? null;
const lightDark = async (mode) => { await run('settings.openAppearance'); await wait(800); await clickControl(`appearance.mode.${mode}`); await wait(800); await page.keyboard.press('Escape'); await wait(400); };

// ── Seeding ─────────────────────────────────────────────────────────────────
/** A canvas database with three rows he added two days before today's slot. */
async function seedDatabase(title) {
  const made = await tool('canvas_create_database', { title, properties: [{ name: 'Author', type: 'text' }] });
  const databaseId = (made.content.match(/\(id: ([^)]+)\)/) || [])[1];
  if (!databaseId) throw new Error(`the database ${title} was not made: ${made.content}`);
  for (const q of SEEDED) await tool('canvas_add_database_row', { databaseId, title: q, values: { Author: 'Unknown' } });
  const old = new Date(midnight - 2 * DAY + 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
  await sqlRun('UPDATE pages SET created_at = ?, updated_at = ? WHERE id IN (SELECT page_id FROM database_pages WHERE database_id = ?)', [old, old, databaseId]);
  await sqlRun('UPDATE database_pages SET created_at = ? WHERE database_id = ?', [old, databaseId]);
  return databaseId;
}
/** A routine as the app saves it, with a daily 00:00 slot, written as left before today's slot came. */
async function saveRoutine(id, name, prompt, databaseId) {
  const created = Date.now() - 2 * DAY;
  const doc = {
    id, name, class: 'quiet', enabled: true, source: 'user', createdAt: created, updatedAt: created, model: MODEL,
    nodes: [
      { id: 't1', kind: 'trigger.schedule', label: 'Every day at 00:00', spec: { kind: 'daily', time: '00:00' } },
      { id: 'a1', label: name, kind: 'action.agentTurn', prompt, expect: { kind: 'canvas.databaseRowAdded', databaseId } },
    ],
    edges: [{ from: 't1', to: 'a1' }],
  };
  await fs.writeFile(path.join(scn.workspace, '.parallx/workflows.json'), JSON.stringify({ version: 1, docs: [doc], runs: [], ledger: {}, schedules: { [`${id}:t1`]: { anchorMs: created, nextRunAt: midnight } } }, null, 2));
}
const rowCount = async (databaseId) => (await sql('SELECT COUNT(*) AS n FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0', [databaseId]))[0]?.n ?? null;

const ollama = await startOllama().catch((e) => { console.log(`[probe] port 11434 is taken (${e.code}); stop Ollama and run again.`); process.exit(1); });

try {
  // ════ N: noticing, speaking, his verdicts ══════════════════════════════════
  await scenario('N-noticing');
  let held = [X_FUTURE, X_MET];
  await installOrchard(held);
  await launch();
  const on = await orchardOn();
  await useModel();
  await settle(2500);
  console.log('  -- set-up (passes before and after) --');
  check('N set-up: the tool is on and the companion reads its two expectations (one three days ahead, one met); HEARTBEAT.md has two bullets under "## Watch"', !!on && on.companion === 'object' && on.errors.length === 0 && same((await expectations()).filter((e) => e.toolId === ORCHARD).map((e) => [e.id, e.state]).sort(), [[exId('x-future'), 'pending'], [exId('x-met'), 'met']]) && ((await fileText('.parallx/HEARTBEAT.md')) ?? '').includes(WATCH_2), { tool: on, held: (await expectations()).filter((e) => e.toolId === ORCHARD) });

  console.log('  -- new behaviour --');
  {
    // F. The Agents view's tabs, and the two commands that open Companion.
    const byFeed = await openCompanion('companion.openFeed');
    const tabs = await agentsTabs();
    const p0 = await companion();
    check('F. the Agents view\'s tabs are Companion, Routines, Learned, in that order', same((tabs ?? []).map((t) => t.label), ['Companion', 'Routines', 'Learned']), tabs?.map((t) => t.label) ?? 'no agents.tab on screen');
    check('F. "companion.openFeed" opens the Companion page: the tab chosen is Companion and "agents.companion" is on screen', byFeed.ok && (await chosenTab()) === 'Companion' && p0 !== null, { command: byFeed, chosen: await chosenTab(), page: p0 === null ? 'no agents.companion on screen' : 'shown' });
    const awayOk = await clickTab('Routines');
    const gone = await companion();
    const byShow = await openCompanion('agents.show');
    check('F. with Routines shown (clicked), "agents.show" opens Companion again', awayOk && gone === null && byShow.ok && (await chosenTab()) === 'Companion' && (await companion()) !== null, { clickedRoutines: awayOk, whileAway: gone === null ? 'gone' : 'still shown', command: byShow, chosen: await chosenTab(), page: (await companion()) === null ? 'no agents.companion on screen' : 'shown' });

    // Empty: nothing is late, so nothing is noticed and nothing is said.
    const mark = await lastId();
    const m = sim.requests.length;
    const w1 = await wake('probe: nothing is late'); const w2 = await wake('probe: and once more');
    await settle(2500);
    const list = await noticesRaw();
    const p = await companion();
    check('empty: with nothing late, ICompanionService.listNotices() answers an empty list, two wakes start no noticing turn and ask the model nothing', Array.isArray(list.value) && list.value.length === 0 && w1.ok && w2.ok && (await noticingWakes(mark)).length === 0 && turns(m).length === 0, { list, wakes: [w1, w2], noticing: (await noticingWakes(mark)).length, requests: turns(m).length });
    check('empty: the Companion page has no Needs you section and no notice control, the Agents icon carries no count, and the status bar does not say anything waits', p !== null && !p.heads.some((h) => norm(h) === 'needs you') && !p.controls.some((c) => c.id.startsWith('agents.notice.')) && (await iconCount()) === null && !statusSays(await statusLine(), 'to read'), p === null ? 'no agents.companion on screen' : { heads: p.heads, controls: p.controls.map((c) => c.id), count: await iconCount(), status: await statusLine() });

    // 5A. What a tool expects is its own to show (his pick of 2027-01-02: Coming Up went); the companion still holds it.
    const heldNow = await expectations();
    check('F. what the tool expects is not listed on the page, and the service still holds it, pending', p !== null && !has(p.text, X_FUTURE.objective) && !has(p.text, X_MET.objective) && heldNow.some((e) => has(e.objective, X_FUTURE.objective) && e.state === 'pending'), { page: p?.text.slice(0, 200) ?? 'no agents.companion on screen', held: heldNow.map((e) => [e.objective, e.state]) });
    await shot('N-companion-empty.png');
  }

  {
    // 1B. A tool's own run is one card: running under Now, finished under Earlier.
    await openCompanion();
    const mark = await lastId();
    await run('probeOrchard.runBegin', RUN_A.label);
    await run('probeOrchard.runReport', RUN_A.label, RUN_A.a, { kind: 'action' });
    await run('probeOrchard.runReport', RUN_A.label, RUN_A.b, { kind: 'result' });
    const live = await until(async () => { const c = cardWith(await companion(), RUN_A.label); return c && has(c.text, RUN_A.b) ? c : null; }, 6000, 500);
    const sLive = await statusLine();
    check('F. a tool\'s own run (api.companion.beginRun) is one card under Now while it runs: its label as the name, "Running", and a line for each report, the page not touched', !!live && inSection(live, 'Now') && stateIs(live, 'Running') && has(live.text, RUN_A.a) && has(live.text, RUN_A.b), live ?? { cards: (await companion())?.cards.map((c) => [c.id, c.section, c.text.slice(0, 80)]) ?? 'no agents.companion on screen' });
    check('G. while it runs the Agents status bar entry says that run\'s label', statusSays(sLive, RUN_A.label), sLive ?? 'no Agents entry in the status bar');
    await shot('N-run-card-running.png');
    await run('probeOrchard.runEnd', RUN_A.label, RUN_A.end, true);
    const done = await until(async () => { const c = cardWith(await companion(), RUN_A.label); return c && inSection(c, 'Earlier') ? c : null; }, 6000, 500);
    const sDone = await until(async () => { const s = await statusLine(); return !statusSays(s, RUN_A.label) ? (s ?? { text: '', name: '' }) : null; }, 3000, 200) ?? await statusLine(); // the line follows within a moment
    check('F. ended well, the same card is under Earlier and says Done, with how it ended; it has no field to speak to it and no Undo (it is finished and changed nothing)', !!done && stateIs(done, 'Done') && has(done.text, RUN_A.end) && !done.controls.some((c) => /^agents\.run\.(say|send|undo|continue)\./.test(c)), done ?? { cards: (await companion())?.cards.map((c) => [c.id, c.section, c.text.slice(0, 80)]) ?? 'no agents.companion on screen' });
    check('G. and once it has ended the status bar no longer says its label', !!live && !statusSays(sDone, RUN_A.label), { whileRunning: sLive, after: sDone });
    // A second run that ends badly: the newest first under Earlier.
    await run('probeOrchard.runBegin', RUN_B.label);
    await run('probeOrchard.runReport', RUN_B.label, RUN_B.a, { isError: true });
    await run('probeOrchard.runEnd', RUN_B.label, RUN_B.end, false);
    const p = await until(async () => { const q = await companion(); return inSection(cardWith(q, RUN_B.label), 'Earlier') ? q : null; }, 6000, 500);
    const a = cardWith(p, RUN_A.label); const b = cardWith(p, RUN_B.label);
    check('F. a run that ended badly says Not done, and sits above the older one under Earlier (the newest first)', !!a && !!b && stateIs(b, 'Not done') && inSection(a, 'Earlier') && b.top < a.top, { a: a && [a.section, a.top], b: b && [b.section, b.top, b.text.slice(0, 120)] });
    // Every Step: the run's full record, in place.
    const sinceRun = await after(mark);
    const runIdA = sinceRun.find((x) => x.kind === 'wake' && x.data?.label === RUN_A.label)?.data.runId;
    const entries = sinceRun.filter((e) => typeof runIdA === 'string' && e.data?.runId === runIdA);
    const a2 = a;
    check('F. the run, opened, shows its steps in order ("agents.feed.list" in its line): each thing it reported, then how it ended', entries.length === 4 && !!a2 && a2.rows.length >= 3 && has(a2.rows[0], RUN_A.a) && has(a2.rows[1], RUN_A.b) && has(a2.rows[2], RUN_A.end), { entries: entries.map((e) => e.kind), rows: a2?.rows.map((r) => r.slice(0, 60)) ?? 'no card' });
    await shot('N-run-card-every-step.png');
  }

  // ── A. A tool-held expectation goes past due ───────────────────────────────
  let n1 = null; let byItself = false;
  {
    await clickTab('Routines'); // he is looking at something else when it speaks
    const watchReg = await page.evaluate((w) => { const s = window.__parallx_workbench__._services.get({ id: 'ICompanionService' }); if (typeof s.registerWatches !== 'function') return 'ICompanionService.registerWatches is not there'; window.__probeWatch = s.registerWatches(() => [w]); return typeof window.__probeWatch?.dispose === 'function' ? 'ok' : 'no disposable came back'; }, WATCH_CODE);
    await run('probeOrchard.note', { verb: 'lost', object: NOTE_1 });
    queueNotice('tell-1', [['companion_tell', { text: TELL_1, about: exId('x-late'), offer: OFFER_1 }]]);
    const mark = await lastId();
    const m = sim.requests.length;
    held = [...held, late('x-late', O_LATE)];
    await hold(held);
    let wakes = await awaitNoticing(mark, 60_000);
    byItself = !!wakes;
    const popped = []; // sampled while it speaks
    for (let i = 0; i < 4; i++) { popped.push(...await popups()); await wait(700); }
    check('A. a tool-held expectation went past its dueAt: within 60 s the loop runs a noticing turn by itself, nobody waking it (a "wake" entry with data.noticing true)', byItself, { noticingWakes: (await noticingWakes(mark)).length, kindsSince: (await after(mark)).map((e) => e.kind) });
    if (!byItself) { await wake('probe: look at what is late'); wakes = await awaitNoticing(mark, 20_000); }
    await settle();
    const all = await noticingWakes(mark);
    const brief = await briefOf(all[0]);
    check('A. it is ONE turn: one noticing "wake", followed by a "brief"', all.length === 1 && !!brief, { wakes: all.length, brief: brief?.text.slice(0, 200) ?? 'no brief entry after it' });
    check('A. the brief names the reason: the expectation\'s objective and the tool that holds it', !!brief && has(brief.text, O_LATE) && has(brief.text, ORCHARD_NAME), brief?.text ?? 'no brief');
    check('A. the brief says what changed since it last looked: the note the tool made', !!brief && has(brief.text, NOTE_1), brief?.text ?? 'no brief');
    check('E. the brief lists what he asked it to watch: both bullets under "## Watch" of HEARTBEAT.md, and not the bullet under another heading', !!brief && has(brief.text, WATCH_1) && has(brief.text, WATCH_2) && !has(brief.text, NOT_A_WATCH), brief?.text ?? 'no brief');
    check('A. a watch another part registered (ICompanionService.registerWatches) is in the brief too', watchReg === 'ok' && !!brief && has(brief.text, WATCH_CODE), { registered: watchReg, brief: brief?.text ?? 'no brief' });
    const turn = sim.noticeTurns.find((t) => t.i >= m);
    check('A. the model was given that brief in a run with tools: its request names the late expectation and the watches', !!turn && turn.json.includes('PROBE-EXP-LATE') && turn.json.includes('PROBE-WATCH-ONE') && turn.json.includes('PROBE-NOTE-ONE'), turn ? { late: turn.json.includes('PROBE-EXP-LATE'), watch: turn.json.includes('PROBE-WATCH-ONE'), note: turn.json.includes('PROBE-NOTE-ONE') } : 'no request of a noticing turn reached the model');
    check('B. in that turn the model has the two tools to speak with: companion_tell and companion_ask', !!turn && turn.toolNames.includes('companion_tell') && turn.toolNames.includes('companion_ask'), turn ? turn.toolNames.filter((t) => t.startsWith('companion')) : 'no request of a noticing turn reached the model');

    // B. What it said.
    const said = await saidNotices(mark);
    const list = await notices();
    n1 = list?.[0] ?? null;
    check('B. companion_tell wrote a Record "said", actor "companion", with its text and data.notice = { kind: "notice", about, offer, open: true }', said.length === 1 && has(said[0].text, TELL_1) && said[0].data.notice.kind === 'notice' && said[0].data.notice.about === exId('x-late') && has(said[0].data.notice.offer, OFFER_1) && said[0].data.notice.open === true, said.length ? said.map((e) => [e.text, e.data]) : (await after(mark)).filter((e) => e.kind === 'said').map((e) => [e.actor, e.text.slice(0, 60), e.data]));
    check('B. ICompanionService.listNotices() gives that one, open: { id (the Record entry\'s), kind "notice", text, about, offer, ts }', Array.isArray(list) && list.length === 1 && said.length === 1 && n1.id === said[0].id && n1.kind === 'notice' && has(n1.text, TELL_1) && n1.about === exId('x-late') && has(n1.offer, OFFER_1) && typeof n1.ts === 'number', list ?? await noticesRaw());

    // G. Presence: quietly.
    const count = await iconCount();
    const s = await statusLine();
    check('G. it speaks quietly: the bell counts 1, the Agents icon and the status bar say nothing of it, while he has another tab in front; no toast and no dialog came up over his work', !!n1 && (await bellCount()) === '1' && count === null && !statusSays(s, 'to read') && popped.length === 0 && (await popups()).length === 0, { notice: !!n1, count, status: s, popups: [...popped, ...await popups()] });
    await shot('N-noticed-quietly.png');
    // With nothing running the status bar has no entry to press (the bell has it): the page opens by its command.
    await openCompanion('agents.show');
    let p = await companion();
    check('G. "agents.show" opens Companion, where it waits too', p !== null && (await chosenTab()) === 'Companion', { page: p === null ? 'no agents.companion on screen' : 'shown', chosen: await chosenTab() });

    // 4A. The card.
    const ids = n1 ? [`agents.notice.doIt.${n1.id}`, `agents.notice.notNow.${n1.id}`, `agents.notice.doIt.${n1.id}.more`] : [];
    const moreOf = async (id) => { await clickControl(id); await wait(300); const rows = await page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]')).filter((r) => r.getClientRects().length).map((r) => r.textContent.trim())); await page.keyboard.press('Escape'); await wait(150); return rows; };
    const inMore = ids.length ? await moreOf(ids[2]) : [];
    const ctl = (id) => p?.controls.find((c) => c.id === id) ?? null;
    check('F. Needs you is the first section and holds the card: the notice\'s words', p !== null && norm(p.heads[0]) === 'needs you' && inOrder(p.heads) && has(sectionText(p, 'Needs you'), TELL_1), p === null ? 'no agents.companion on screen' : { heads: p.heads, noticed: sectionText(p, 'Needs you') });
    check('F. a notice with an offer has two buttons, Do It and Not Now, and a \u22ef with Stop Telling Me This ("agents.notice.doIt|notNow.<id>")', ids.length === 3 && ids.every((id) => ctl(id) && (ctl(id).tag === 'BUTTON' || ctl(id).role === 'button') && norm(ctl(id).section) === 'needs you') && has(ctl(ids[0]).name, 'Do It') && has(ctl(ids[1]).name, 'Not Now') && same(inMore, ['Stop Telling Me This']), { wanted: ids, there: p?.controls.filter((c) => c.id.startsWith('agents.notice.')).map((c) => [c.id, c.name, c.tag]) ?? 'no agents.companion on screen' });
    const walk = await tabWalk();
    check('F. each of the three is reached by Tab', ids.length === 3 && ids.every((id) => walk.includes(id)), { wanted: ids, tabStops: walk.filter((i) => i.startsWith('agents.')) });
    check('F. at the panel\'s width nothing of the page runs off its side: no sideways scroll, every control inside the page', p !== null && !!n1 && p.overflowX <= 1 && p.controls.every((c) => c.inside) && p.controls.some((c) => c.id.startsWith('agents.notice.')), p === null ? 'no agents.companion on screen' : { width: p.width, overflowX: p.overflowX, outside: p.controls.filter((c) => !c.inside).map((c) => c.id) });
    await shot('N-noticed-card-dark.png');

    // Twice, another tab, light.
    const m2 = sim.requests.length;
    const w1 = await wake('probe: again'); const w2 = await wake('probe: and again');
    await settle(2500);
    check('A. twice: the reason was looked at, so two more wakes start no second noticing turn and raise nothing more', w1.ok && w2.ok && !!n1 && (await noticingWakes(mark)).length === 1 && turns(m2).length === 0 && (await notices())?.length === 1, { wakes: [w1, w2], noticing: (await noticingWakes(mark)).length, requests: turns(m2).length, notices: (await notices())?.length ?? 'no list' });
    await lightDark('light');
    await openCompanion();
    const awayOk = await clickTab('Learned');
    const gone = await companion();
    const backOk = await clickTab('Companion');
    const pl = await companion();
    await shot('N-noticed-card-light.png');
    check('F. in light, and after another tab was shown and Companion shown again (by mouse), the card and its three buttons are there', awayOk && gone === null && backOk && pl !== null && has(sectionText(pl, 'Needs you'), TELL_1) && ids.length === 3 && ids.every((id) => pl.controls.some((c) => c.id === id)), { awayOk, backOk, page: pl === null ? 'no agents.companion on screen' : { heads: pl.heads, controls: pl.controls.map((c) => c.id) } });
    await lightDark('dark');
    await openCompanion();
  }

  // ── B. Any background run has the two tools ────────────────────────────────
  {
    script('PROBE-BG-PLAIN', [], 'PROBE-BG-PLAIN-FINAL nothing to do.');
    const m = sim.requests.length;
    await run('chat.runBackgroundPrompt', { text: 'PROBE-BG-PLAIN Say nothing.', origin: 'dashboard', originLabel: 'Probe Widget' });
    await settle(2500);
    const req = turns(m).find((r) => r.json.includes('PROBE-BG-PLAIN'));
    check('B. any background run has them: a run started by "chat.runBackgroundPrompt" (origin "dashboard") is offered companion_tell and companion_ask', !!req && req.toolNames.includes('companion_tell') && req.toolNames.includes('companion_ask'), req ? { offered: req.toolNames.filter((t) => t.startsWith('companion')), watchesInAnOrdinaryRun: WATCHED.test(req.json) } : 'that run did not reach the model');
  }

  // ── C. Do It ───────────────────────────────────────────────────────────────
  {
    const doit = script('PROBE-OFFER-ONE', [['fs_write_file', { path: DOIT_FILE, content: 'PROBE-DOIT-FILE made by the run he allowed\n' }]], DOIT_FINAL);
    const mark = await lastId();
    const m = sim.requests.length;
    await openCompanion();
    const clicked = n1 ? await clickControl(`agents.notice.doIt.${n1.id}`) : false;
    await until(() => doit.finals > 0, 30_000);
    await settle();
    const v = await verdicts(mark);
    const req = turns(m).find((r) => r.json.includes('PROBE-OFFER-ONE'));
    check('C. Do It, clicked: the notice is closed (listNotices no longer has it) and the Record has his verdict: a "note", actor "owner", data.verdict = { notice: id, verdict: "do-it", about }', clicked && same(await notices(), []) && v.length === 1 && v[0].data.verdict.notice === n1.id && v[0].data.verdict.verdict === 'do-it' && v[0].data.verdict.about === exId('x-late'), { clicked, notices: await notices(), verdicts: v.map((e) => e.data) });
    check('C. it starts one background run that is told the notice and the offer', doit.started === 1 && !!req && req.json.includes('PROBE-TELL-ONE') && req.json.includes('PROBE-OFFER-ONE'), { started: doit.started, told: req ? { notice: req.json.includes('PROBE-TELL-ONE'), offer: req.json.includes('PROBE-OFFER-ONE') } : 'no such run reached the model' });
    const mine = (await after(mark)).filter((e) => e.kind === 'action' && e.data?.tool === 'fs_write_file');
    const runId = mine[0]?.data?.runId;
    check('C. it acts with full access, nobody approving: the file it was offered to write is on disk, and its call is in the Record under a runId', clicked && (await fileText(DOIT_FILE)) !== null && mine.length === 1 && typeof runId === 'string' && runId.length > 0, { file: await fileText(DOIT_FILE), actions: mine.map((e) => e.data) });
    const s = await statusLine();
    check('G. with the notice answered the count is off the bell and the status bar says nothing waits', clicked && (await bellCount()) === null && !statusSays(s, 'to read'), { count: await iconCount(), status: s });
    // Its card, and taking it back from the card.
    let p = await companion();
    let card = cardWith(p, DOIT_FINAL);
    check('F. that run is a card under Earlier: Done, with the model\'s words to him and Undo in its \u22ef ("agents.run.more.<n>"); the Needs you section is gone with its last card', !!card && inSection(card, 'Earlier') && stateIs(card, 'Done') && (await runMenu(page, card.n)).includes('Undo') && !p.heads.some((h) => norm(h) === 'needs you'), card ?? { cards: p?.cards.map((c) => [c.id, c.section, c.text.slice(0, 80)]) ?? 'no agents.companion on screen', heads: p?.heads });
    const plainLines = await page.evaluate((n) => Array.from(document.querySelectorAll(`[data-px-id="agents.run.card.${n}"] .agents-item__what, [data-px-id="agents.run.card.${n}"] .agents-made__text`)).map((e) => e.textContent), card?.n ?? '');
    check('F. its steps are in plain words: a line for the file write that names the file, and no raw JSON in any line', plainLines.length >= 2 && plainLines.some((t) => has(t, DOIT_FILE.split('/').pop())) && plainLines.every((t) => !t.includes('{"')), plainLines);
    const undoable = (await page.evaluate(async (runId) => { const u = window.__parallx_workbench__._services.get({ id: 'ICompanionService' }).undo; try { return JSON.parse(JSON.stringify(await u.list({ runId }))); } catch { return []; } }, runId ?? '')) ?? [];
    const undoIds = card?.controls.filter((c) => c.startsWith('agents.feed.undoEntry.')) ?? [];
    check('F. the write, opened, shows what it was asked and what came back, and has its Undo ("agents.feed.undoEntry.<entryId>", the entry the companion lists as undoable)', !!card && has(card.text, 'Asked for') && has(card.text, 'Got back') && undoable.length === 1 && same(undoIds, [`agents.feed.undoEntry.${undoable[0].entryId}`]), { undoable: undoable.map((u) => u.entryId), undoControls: undoIds });
    await shot('N-doit-card.png');
    const markU = await lastId();
    const undoId = card ? `agents.run.more.${card.n}` : 'agents.run.more.none';
    const keyed = await tabTo(undoId);
    const named = (await control(undoId))?.name ?? '';
    if (keyed) { await pickByKeys(page, 'Undo'); await wait(1500); }
    const note = (await after(markU)).find((e) => e.kind === 'note' && e.actor === 'owner' && Array.isArray(e.data?.undid));
    check('H. Undo, in the run\'s \u22ef, by keys only: what the run wrote is gone from disk, the Record has his note of it, and nothing else was touched', keyed && named.length > 0 && (await fileText(DOIT_FILE)) === null && !!note && (await fileText('notes/untouched.md')) !== null, { keyed, name: named, file: await fileText(DOIT_FILE), note: note?.data ?? null });
    card = cardWith(await companion(), DOIT_FINAL);
    check('F. and the card now says Taken back, with no Undo left in its \u22ef', keyed && !!card && stateIs(card, 'Taken back') && !(await runMenu(page, card.n)).includes('Undo'), card ? { text: card.text.slice(0, 200), controls: card.controls } : 'no card');
    // Twice: the notice is closed, so asking again does nothing.
    const m3 = sim.requests.length;
    const again = await run('companion.react', { noticeId: n1?.id ?? -1, verdict: 'do-it' });
    await settle(2500);
    check('C. twice: "companion.react" do-it on the notice already answered starts no second run and writes no second verdict', v.length === 1 && doit.started === 1 && turns(m3).length === 0 && (await fileText(DOIT_FILE)) === null && (await verdicts(mark)).length === 1, { again, started: doit.started, requests: turns(m3).length, verdicts: (await verdicts(mark)).length });
  }

  // ── C. Not Now, and not by itself inside 30 minutes ────────────────────────
  {
    await run('probeOrchard.note', { verb: 'found', object: NOTE_2 });
    queueNotice('tell-2', [['companion_tell', { text: TELL_2, about: exId('x-second') }]]);
    const mark = await lastId();
    held = [...held, late('x-second', O_SECOND)];
    await hold(held);
    const early = await awaitNoticing(mark, 45_000);
    await wake('probe: look now');
    const wakes = await awaitNoticing(mark, 20_000);
    await settle();
    check('A. not more than once in 30 minutes by itself: a second late expectation, minutes after the first turn, starts no noticing turn by itself in 45 s; "companion.wake" asks for one now and it runs', byItself && early === null && (wakes?.length ?? 0) === 1, { firstRanByItself: byItself, ranByItselfAgain: early !== null, afterWake: wakes?.length ?? 0 });
    const brief = await briefOf(wakes?.[0]);
    check('A. its brief names the new reason and the note made since, and not what was already looked at: the first expectation and the first note are not in it (the mark moved)', !!brief && has(brief.text, O_SECOND) && has(brief.text, NOTE_2) && !has(brief.text, O_LATE) && !has(brief.text, NOTE_1), brief?.text ?? 'no brief');
    const list = await notices();
    const n2 = list?.[0] ?? null;
    await openCompanion();
    const p = await companion();
    const mine = p?.controls.filter((c) => c.id.startsWith('agents.notice.')).map((c) => c.id) ?? [];
    check('F. a notice without an offer has only Not Now and its \u22ef, no Do It', !!n2 && n2.offer === undefined && has(sectionText(p, 'Needs you'), TELL_2) && same([...mine].sort(), [`agents.notice.notNow.${n2.id}`, `agents.notice.notNow.${n2.id}.more`].sort()), { notice: n2, controls: mine });
    const markV = await lastId();
    const keyed = n2 ? await tabTo(`agents.notice.notNow.${n2.id}`) : false;
    if (keyed) { await page.keyboard.press('Enter'); await wait(1200); }
    const v = await verdicts(markV);
    check('C. Not Now, by Tab and Enter: the notice is closed and the Record has his verdict "not-now" with what it was about', keyed && same(await notices(), []) && v.length === 1 && v[0].data.verdict.notice === n2.id && v[0].data.verdict.verdict === 'not-now' && v[0].data.verdict.about === exId('x-second'), { keyed, notices: await notices(), verdicts: v.map((e) => e.data) });
    const m = sim.requests.length;
    const markW = await lastId();
    await wake('probe: after not now'); await wake('probe: and again');
    await settle(2500);
    check('C. after Not Now the same thing is not raised again in this period: two wakes start no noticing turn and nothing is listed', keyed && (await noticingWakes(markW)).length === 0 && turns(m).length === 0 && same(await notices(), []), { noticing: (await noticingWakes(markW)).length, requests: turns(m).length, notices: await notices() });
  }

  // ── Agents turned off; Stop ────────────────────────────────────────────────
  let n3 = null;
  {
    queueNotice('tell-3', [['companion_tell', { text: TELL_3, about: exId('x-third'), offer: OFFER_3 }]]);
    let mark = await lastId();
    held = [...held, late('x-third', O_THIRD)];
    await hold(held);
    await wake('probe: a third');
    await awaitNoticing(mark, 20_000);
    await settle();
    n3 = (await notices())?.[0] ?? null;
    await openCompanion();
    console.log('  -- set-up for the next checks (new behaviour: fails before the build) --');
    check('N: a third late expectation was told with an offer and is the one open notice', !!n3 && has(n3.text, TELL_3) && has(sectionText(await companion(), 'Needs you'), TELL_3), n3 ?? await noticesRaw());
    console.log('  -- new behaviour --');

    // The tool turned off: the companion is core.
    await enable(AGENTS, false); await wait(1500);
    const offPage = await companion();
    const offStatus = await statusLine();
    const offList = await notices();
    queueNotice('tell-off', [['companion_tell', { text: TELL_OFF, about: exId('x-off') }]]);
    mark = await lastId();
    held = [...held, late('x-off', O_OFF)];
    await hold(held);
    await wake('probe: with Agents off');
    const offWakes = await awaitNoticing(mark, 20_000);
    await settle();
    const both = await notices();
    check('with Agents turned off the Companion page and the Agents status entry are gone, and the core still works: the service lists the open notice, a wake still runs a noticing turn, and what it tells is listed too, oldest first', offPage === null && offStatus === null && Array.isArray(offList) && offList.length === 1 && offList[0].id === n3?.id && (offWakes?.length ?? 0) === 1 && Array.isArray(both) && both.length === 2 && both[0].id === n3.id && has(both[1].text, TELL_OFF) && both[0].id < both[1].id && both[0].ts <= both[1].ts, { page: offPage === null ? 'gone' : 'still shown', status: offStatus, listedWhileOff: offList, noticingWhileOff: offWakes?.length ?? 0, after: both });
    await enable(AGENTS, true);
    await until(async () => { await openCompanion(); return (await companion()) !== null; }, 12_000, 1000);
    await wait(800);
    const p = await companion();
    const noticed = sectionText(p, 'Needs you') ?? '';
    const s = await statusLine();
    check('turned on again: both cards are under Needs you, the older first, and the bell counts 2', p !== null && has(noticed, TELL_3) && has(noticed, TELL_OFF) && norm(noticed).indexOf(norm(TELL_3)) < norm(noticed).indexOf(norm(TELL_OFF)) && (await bellCount()) === '2', { noticed, count: await iconCount(), status: s });
    await shot('N-two-notices.png');

    // Stop, by mouse.
    const markV = await lastId();
    await clickControl(`agents.notice.doIt.${n3?.id}.more`); await wait(300);
    const clicked = n3 ? await page.evaluate(() => { const e = Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]')).find((r) => r.textContent.trim() === 'Stop Telling Me This'); e?.click(); return !!e; }) : false;
    await wait(1200);
    const v = await verdicts(markV);
    const left = await notices();
    check('C. Stop Telling Me This, clicked: that notice is closed, the other stays, the Record has his verdict "stop", and the bell counts 1', clicked && Array.isArray(left) && left.length === 1 && has(left[0].text, TELL_OFF) && v.length === 1 && v[0].data.verdict.notice === n3.id && v[0].data.verdict.verdict === 'stop' && v[0].data.verdict.about === exId('x-third') && (await bellCount()) === '1', { clicked, left, verdicts: v.map((e) => e.data), count: await iconCount() });
    // The other one by the command.
    const markC = await lastId();
    const byCommand = await run('companion.react', { noticeId: left?.[0]?.id ?? -1, verdict: 'not-now' });
    await wait(800);
    const vc = await verdicts(markC);
    check('C. the command "companion.react" ({ noticeId, verdict: "not-now" }) does the same for the other: closed, his verdict in the Record, and it no longer stands under Needs you', byCommand.ok && same(await notices(), []) && vc.length === 1 && vc[0].data.verdict.verdict === 'not-now' && vc[0].data.verdict.notice === left[0].id && !has(sectionText(await companion(), 'Needs you') ?? '', TELL_OFF), { command: byCommand, notices: await notices(), verdicts: vc.map((e) => e.data) });
  }

  // ── B. A silent turn ───────────────────────────────────────────────────────
  {
    const mark = await lastId();
    const m = sim.requests.length;
    held = [...held, late('x-fourth', O_FOURTH)];
    await hold(held);
    await wake('probe: a fourth, and the model has nothing to say');
    const wakes = await awaitNoticing(mark, 20_000);
    await settle();
    const brief = await briefOf(wakes?.[0]);
    const turn = sim.noticeTurns.find((t) => t.i >= m);
    check('B. a turn in which the model calls neither tool raises nothing: the noticing turn ran (its brief names the fourth expectation, the model answered without a call), no "said" carries a notice, nothing is listed, no count shows', (wakes?.length ?? 0) === 1 && !!brief && has(brief.text, O_FOURTH) && turn?.name === 'silent' && (await saidNotices(mark)).length === 0 && same(await notices(), []) && (await iconCount()) === null, { wakes: wakes?.length ?? 0, brief: brief?.text.slice(0, 160) ?? 'no brief', turn: turn?.name ?? 'no noticing request', said: (await saidNotices(mark)).length, notices: await notices() });
    const m2 = sim.requests.length;
    await wake('probe: silent, again'); await wake('probe: silent, once more');
    await settle(2500);
    check('A. and it is not repeated in the period, whatever the model did: two more wakes start no noticing turn', (wakes?.length ?? 0) === 1 && (await noticingWakes(mark)).length === 1 && turns(m2).length === 0, { noticing: (await noticingWakes(mark)).length, requests: turns(m2).length });
  }

  // ── The app closed and opened ──────────────────────────────────────────────
  {
    const closedBefore = await notices();
    const preClose = await lastId();
    await close();
    // While it is closed the tool comes to say the stopped one is due again.
    held = held.map((e) => (e.id === 'x-third' ? { ...e, dueAt: Date.now() - 60_000 } : e));
    await installOrchard(held);
    const m = sim.requests.length;
    await launch();
    await until(orchard, 40_000, 500);
    await useModel();
    await settle(6000);
    await wake('probe: after the restart'); await wake('probe: and once more');
    await settle(3000);
    const since = await after(preClose);
    const briefs = since.filter((e) => e.kind === 'brief');
    const list = await notices();
    check('C. Stop survives the app closed and opened, though the tool now says that expectation is due again: no brief names it, no notice is about it, two wakes raise nothing', same(closedBefore, []) && !!n3 && Array.isArray(list) && !list.some((n) => n.about === exId('x-third')) && !briefs.some((b) => has(b.text, O_THIRD)) && !sim.noticeTurns.some((t) => t.i >= m && t.json.includes('PROBE-EXP-THIRD')), { notices: list ?? await noticesRaw(), briefsNamingIt: briefs.filter((b) => has(b.text, O_THIRD)).length, asked: sim.noticeTurns.filter((t) => t.i >= m).map((t) => t.name) });
    check('A. closed and opened: what was answered stays closed and nothing already looked at in this period is looked at again (no noticing turn at the open or on two wakes, the model asked nothing)', same(closedBefore, []) && same(list, []) && since.filter((e) => e.kind === 'wake' && e.data?.noticing === true).length === 0 && turns(m).length === 0 && preClose > 0, { notices: list ?? 'no list', noticing: since.filter((e) => e.kind === 'wake' && e.data?.noticing === true).length, requests: turns(m).length });
    // It still notices what is new.
    queueNotice('tell-5', [['companion_tell', { text: TELL_5, about: exId('x-fifth') }]]);
    const mark5 = await lastId();
    held = [...held, late('x-fifth', O_FIFTH)];
    await hold(held);
    await wake('probe: a fifth, after the restart');
    const wakes = await awaitNoticing(mark5, 20_000);
    await settle();
    const brief = await briefOf(wakes?.[0]);
    const now = await notices();
    await openCompanion();
    check('A. and a new late expectation after the restart is still raised: one noticing turn whose brief names it and none of the earlier ones, its notice listed and on the page', (wakes?.length ?? 0) === 1 && !!brief && has(brief.text, O_FIFTH) && ![O_LATE, O_SECOND, O_THIRD, O_OFF, O_FOURTH].some((o) => has(brief.text, o)) && Array.isArray(now) && now.length === 1 && has(now[0].text, TELL_5) && has(sectionText(await companion(), 'Needs you'), TELL_5), { wakes: wakes?.length ?? 0, brief: brief?.text.slice(0, 240) ?? 'no brief', notices: now });
    // The service, called as another part would.
    const markS = await lastId();
    const byService = await call('ICompanionService', 'react', now?.[0]?.id ?? -1, 'stop');
    await wait(600);
    const vs = await verdicts(markS);
    check('C. ICompanionService.react(noticeId, "stop") called directly closes it and writes his verdict', !byService.missing && !byService.error && same(await notices(), []) && vs.length === 1 && vs[0].data.verdict.verdict === 'stop' && vs[0].data.verdict.notice === now[0].id, { answer: byService, verdicts: vs.map((e) => e.data) });
  }
  await close();

  // ════ Q: asking ahead; speaking to a run on its card ═══════════════════════
  await scenario('Q-asking');
  await installOrchard([X_FUTURE]);
  await launch();
  await orchardOn();
  const dbQ = await seedDatabase('Quotes');
  await close();
  await installOrchard([X_FUTURE, late('x-quiet', O_QUIET)]);
  await saveRoutine('wf-1', ROUTINE_NAME, `PROBE-R1 Read the canvas database "Quotes" (id ${dbQ}), find one new quote that is not in it, and add it as a new row with canvas_add_database_row.`, dbQ);
  const r1 = { starts: [], mode: 'talk' };
  sim.scripts['PROBE-R1'] = (msgs, entry) => {
    if (fresh(msgs)) r1.starts.push(entry.i);
    if (r1.mode === 'hold' && toolResults(msgs).length === 0) return { content: 'PROBE-R1 reading the quotes', call: ['canvas_query_database', { databaseId: dbQ }], hold: fresh(msgs) };
    return { content: R1_SAID }; // it says so and adds nothing: the check is not met
  };
  queueNotice('ask', [
    ['companion_ask', { question: ASK_1, about: 'routine:wf-1' }],
    ['companion_ask', { question: ASK_2 }],
    ['fs_write_file', { path: ASK_FILE, content: 'PROBE-AFTER-ASK the turn went on after asking\n' }],
  ], ASK_FINAL);
  await launch(); // the app was closed at 00:00; this is the next open. Nobody clicks anything.
  await until(() => r1.starts.length > 0, 90_000);
  let asked = await awaitNoticing(0, 75_000);
  const askedByItself = !!asked;
  if (!asked) { await wake('probe: look at what is late'); asked = await awaitNoticing(0, 20_000); }
  await until(() => sim.noticeTurns.length > 0 && (sim.noticeNow?.finals ?? 0) > 0, 30_000);
  await settle();
  const expQ = (await expectations()).find((e) => e.sourceRoutineId === 'wf-1') ?? null;
  console.log('  -- set-up and guards (pass before and after) --');
  check('Q set-up: the scheduled routine ran at the open with nobody clicking, added no row, and its expectation is not met; the tool holds a late expectation', r1.starts.length >= 1 && (await rowCount(dbQ)) === 3 && !!expQ && expQ.state !== 'met' && (await expectations()).some((e) => e.id === exId('x-quiet') && e.state === 'due'), { starts: r1.starts.length, rows: await rowCount(dbQ), expectation: expQ, held: (await expectations()).filter((e) => e.toolId === ORCHARD).map((e) => [e.id, e.state]) });
  console.log('  -- new behaviour --');
  let q1 = null; let q2 = null;
  {
    const all = await record();
    const nw = all.find((e) => e.kind === 'wake' && e.data?.noticing === true) ?? null;
    // The noticing turn's own entries: its wake, what it said, the file it wrote. The routine's try: every entry of its attempt.
    const tries = all.filter((e) => e.expectationId === 'routine:wf-1' && e.attemptId).map((e) => e.id);
    const turnIds = nw ? all.filter((e) => e.id >= nw.id && (e.data?.noticing === true || (e.kind === 'said' && e.data?.notice) || (e.kind === 'action' && e.data?.tool === 'fs_write_file'))).map((e) => e.id) : [];
    const between = turnIds.length ? tries.filter((id) => id > Math.min(...turnIds) && id < Math.max(...turnIds)) : [];
    check('A. with a routine due and a tool-held expectation late at one open, the noticing turn runs by itself and never while the routine\'s run is going: no entry of the routine\'s try lies between the noticing turn\'s first and last entries', askedByItself && !!nw && turnIds.length >= 4 && tries.length > 0 && between.length === 0, { byItself: askedByItself, noticingWake: nw?.id ?? null, turnEntries: turnIds, routineEntries: tries.length, routineEntriesBetween: between });
    const said = await saidNotices(0);
    const list = await notices();
    q1 = list?.find((n) => has(n.text, ASK_1)) ?? null; q2 = list?.find((n) => has(n.text, ASK_2)) ?? null;
    check('B. companion_ask wrote two "said" entries of the companion with data.notice = { kind: "question", open: true }, the first about the routine\'s expectation; listNotices() gives both, oldest first', said.length === 2 && said.every((e) => e.data.notice.kind === 'question' && e.data.notice.open === true) && said[0].data.notice.about === 'routine:wf-1' && has(said[0].text, ASK_1) && has(said[1].text, ASK_2) && Array.isArray(list) && list.length === 2 && list[0].id === said[0].id && list[1].id === said[1].id && list.every((n) => n.kind === 'question') && list[0].about === 'routine:wf-1', { said: said.map((e) => [e.text, e.data]), list: list ?? await noticesRaw() });
    const t = sim.noticeTurns[0];
    const reqs = t ? sim.requests.filter((r) => r.i >= t.i && isNoticing(r) && !r.json.includes('PROBE-R1 Read')).slice(0, 4) : [];
    const gaps = reqs.slice(1).map((r, i) => r.at - reqs[i].at);
    check('B. companion_ask does not stop or wait: with both questions still open the same turn went on (each next request came within 20 s), wrote its file with nobody approving, and said its last words', !!q1 && !!q2 && reqs.length === 4 && gaps.every((g) => g < 20_000) && (await fileText(ASK_FILE)) !== null && (sim.noticeNow?.finals ?? 0) === 1, { open: [!!q1, !!q2], requests: reqs.length, gapsMs: gaps, file: await fileText(ASK_FILE), finals: sim.noticeNow?.finals ?? 0 });

    // The question's card: a field and Send.
    await openCompanion();
    let p = await companion();
    const fieldId = `agents.notice.answer.${q1?.id}`; const sendId = `agents.notice.send.${q1?.id}`;
    const fc = p?.controls.find((c) => c.id === fieldId); const sc = p?.controls.find((c) => c.id === sendId);
    const walk = await tabWalk();
    check('F. a question shows under Needs you with its words, a field ("agents.notice.answer.<id>") and Send ("agents.notice.send.<id>"), both named and reached by Tab; the bell counts 2', !!q1 && has(sectionText(p, 'Needs you'), ASK_1) && has(sectionText(p, 'Needs you'), ASK_2) && !!fc && !!sc && fc.name.length > 0 && has(sc.name, 'Send') && walk.includes(fieldId) && walk.includes(sendId) && (await bellCount()) === '2', { noticed: sectionText(p, 'Needs you'), field: fc ?? null, send: sc ?? null, tabStops: walk.filter((i) => i.startsWith('agents.notice.')), count: await iconCount() });
    await shot('Q-question-card.png');

    // He types half an answer; the page changes under him; nothing he typed is lost.
    const HALF = 'PROBE-HALF typed so far';
    const typed = await clickControl(fieldId);
    if (typed) { await page.keyboard.type(HALF); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft'); }
    const f0 = await field(fieldId);
    await run('probeOrchard.runBegin', RUN_C.label);
    const cardCame = await until(async () => cardWith(await companion(), RUN_C.label), 6000, 400);
    const f1 = await field(fieldId);
    if (typed) await page.keyboard.type('X');
    const f2 = await field(fieldId);
    check('F. the page updates in place while he types: a run began and its card came onto the page, and the field kept what he typed, the focus and the caret (the next key went in where the caret was)', typed && f0?.value === HALF && !!cardCame && f1?.value === HALF && f1.focused === true && f1.caret === HALF.length - 4 && f2?.value === `${HALF.slice(0, -4)}X${HALF.slice(-4)}`, { typed, before: f0, cardCame: !!cardCame, afterUpdate: f1, afterKey: f2 });
    await run('probeOrchard.runEnd', RUN_C.label, 'PROBE-RUN-C-END swept', true);

    // His answer, by Enter.
    const markA = await lastId();
    if (typed) { await page.keyboard.press('Control+a'); await page.keyboard.type(ANSWER_1); await page.keyboard.press('Enter'); await wait(1200); }
    const a = await answers(markA);
    const left = await notices();
    check('C. his answer, typed in the field and sent with Enter: the question is closed (the other stays) and the Record has a "said", actor "owner", with his words and data.answer = { question: id, about }', typed && Array.isArray(left) && left.length === 1 && left[0].id === q2?.id && a.length === 1 && has(a[0].text, ANSWER_1) && a[0].data.answer.question === q1.id && a[0].data.answer.about === 'routine:wf-1', { typed, left, answers: a.map((e) => [e.text, e.data]) });
    const markB = await lastId();
    const byCommand = await run('companion.answer', { noticeId: q2?.id ?? -1, text: ANSWER_2 });
    await wait(800);
    const b = await answers(markB);
    check('C. the command "companion.answer" ({ noticeId, text }) answers the other: closed, his words in the Record with data.answer.question, the Needs you section gone and no count on the bell', byCommand.ok && same(await notices(), []) && b.length === 1 && has(b[0].text, ANSWER_2) && b[0].data.answer.question === q2.id && !(await companion())?.heads.some((h) => norm(h) === 'needs you') && (await bellCount()) === null, { command: byCommand, notices: await notices(), answers: b.map((e) => [e.text, e.data]), heads: (await companion())?.heads ?? 'no agents.companion on screen' });

    // The next try of that expectation is briefed with his answer, and he speaks to it on its card.
    const answerId = a[0]?.id ?? (await lastId());
    r1.mode = 'hold';
    const m = sim.requests.length;
    const startsBefore = r1.starts.length;
    void wake('probe: try the routine again');
    await until(() => sim.held && r1.starts.length > startsBefore, 60_000);
    const first = sim.requests.find((r) => r.i >= m && r.json.includes('PROBE-R1'));
    const briefs = (await record({ expectationId: 'routine:wf-1' })).filter((e) => e.kind === 'brief' && e.id > answerId);
    check('C. the next brief of an attempt for that expectation contains his answer\'s words: the Record\'s "brief" of the new try, and what the model was given', a.length === 1 && briefs.length >= 1 && has(briefs[0].text, ANSWER_1) && !!first && first.json.includes('PROBE-ANSWER-ONE'), { answered: a.length, brief: briefs[0]?.text.slice(0, 300) ?? 'no brief after his answer', modelGiven: first ? first.json.includes('PROBE-ANSWER-ONE') : 'no request of a new try' });
    console.log('  -- set-up (passes before and after) --');
    check('Q set-up: the routine\'s next try is going: the model\'s first reply is held open', !!sim.held && r1.starts.length === startsBefore + 1, { held: !!sim.held, starts: r1.starts.length });
    console.log('  -- new behaviour --');
    await openCompanion();
    p = await companion();
    let card = p?.cards.find((c) => has(c.text, ROUTINE_NAME) && inSection(c, 'Now')) ?? null;
    const s = await statusLine();
    check('F. the run that is going is a card under Now: the routine\'s name, "Running", and on it the field to speak to it ("agents.run.say.<n>") and Send ("agents.run.send.<n>")', !!sim.held && !!card && stateIs(card, 'Running') && card.controls.includes(`agents.run.say.${card.n}`) && card.controls.includes(`agents.run.send.${card.n}`), card ?? { cards: p?.cards.map((c) => [c.id, c.section, c.text.slice(0, 80)]) ?? 'no agents.companion on screen' });
    check('G. while it runs the status bar entry says the routine\'s name, and a click on it opens Companion (from the Routines tab)', !!sim.held && statusSays(s, ROUTINE_NAME) && (await clickTab('Routines')) && (await page.mouse.click(s.x, s.y), await wait(900), true) && (await companion()) !== null, { status: s, page: (await companion()) === null ? 'no agents.companion on screen' : 'shown' });
    await shot('Q-run-card-running.png');
    const fromRoutines = await clickTab('Routines');
    const onEntry = await page.evaluate(() => { const el = Array.from(document.querySelectorAll('.agents-status')).find((e) => e.getClientRects().length); el?.focus(); return !!el && document.activeElement === el; });
    await page.keyboard.press('Enter'); await wait(900);
    check('G. and so does Enter on it, from the Routines tab', !!sim.held && fromRoutines && onEntry && (await companion()) !== null && (await chosenTab()) === 'Companion', { fromRoutines, onEntry, chosen: await chosenTab() });
    await openCompanion();
    card = (await companion())?.cards.find((c) => has(c.text, ROUTINE_NAME) && inSection(c, 'Now')) ?? null;
    const sayId = `agents.run.say.${card?.n}`; const sendRunId = `agents.run.send.${card?.n}`;
    const attemptId = (await expectations()).find((e) => e.sourceRoutineId === 'wf-1')?.attemptId;
    const markS = await lastId();
    const keyed = await tabTo(sayId);
    if (keyed) { await page.keyboard.type(STEER_1); await page.keyboard.press('Enter'); await wait(800); }
    const heldStill1 = !!sim.held;
    const clickedSay = await clickControl(sayId);
    if (clickedSay) { await page.keyboard.type(STEER_2); await clickControl(sendRunId); await wait(800); }
    const heldStill2 = !!sim.held;
    const his = (await after(markS)).filter((e) => e.kind === 'said' && e.actor === 'owner');
    check('H. he speaks to the run on its card, reached by Tab and sent with Enter while the run is going: his words are in the Record as his, on that run\'s attempt', keyed && heldStill1 && his.some((e) => has(e.text, STEER_1) && !!attemptId && e.attemptId === attemptId), { keyed, held: heldStill1, his: his.map((e) => [e.text, e.attemptId]), attemptId });
    check('H. a second message, typed and sent with the card\'s Send by mouse, is in the Record as his too, after the first; both show on the card', clickedSay && heldStill2 && his.findIndex((e) => has(e.text, STEER_2)) > his.findIndex((e) => has(e.text, STEER_1)) && his.some((e) => has(e.text, STEER_1)) && has((await companion())?.cards.find((c) => c.n === card?.n)?.text, STEER_1) && has((await companion())?.cards.find((c) => c.n === card?.n)?.text, STEER_2), { clicked: clickedSay, held: heldStill2, his: his.map((e) => e.text), card: (await companion())?.cards.find((c) => c.n === card?.n)?.text.slice(-240) ?? 'no card' });
    await shot('Q-run-card-spoken-to.png');
    const heldAt = sim.held?.entry.i ?? -1;
    sim.held?.release();
    await until(() => sim.requests.some((r) => r.i > heldAt && r.tools && r.json.includes('PROBE-R1')), 30_000);
    await settle();
    const next = sim.requests.find((r) => r.i > heldAt && r.tools && r.json.includes('PROBE-R1'));
    check('H. the model\'s next request in that same run contains both messages', keyed && clickedSay && !!next && next.json.includes('PROBE-STEER-ONE') && next.json.includes('PROBE-STEER-TWO'), next ? { one: next.json.includes('PROBE-STEER-ONE'), two: next.json.includes('PROBE-STEER-TWO') } : 'no later request');
    r1.mode = 'talk';

    // Not done: its card under Earlier.
    await until(async () => !(await expectations()).find((e) => e.sourceRoutineId === 'wf-1')?.running, 10_000);
    await openCompanion();
    p = await companion();
    card = p?.cards.find((c) => has(c.text, ROUTINE_NAME) && inSection(c, 'Earlier')) ?? null;
    const walk2 = await tabWalk();
    const contId = `agents.run.more.${card?.n}`;
    const offered = card ? await runMenu(page, card.n) : [];
    check('F. ended not met, the run is a card under Earlier that says Not done, with the model\'s words to him, the app\'s check, the field to speak to it, and Continue in Chat in its \u22ef ("agents.run.more.<n>"), reached by Tab', !!card && stateIs(card, 'Not done') && has(card.text, R1_SAID) && card.controls.includes(`agents.run.say.${card.n}`) && offered.includes('Continue in Chat') && walk2.includes(contId), card ? { text: card.text.slice(0, 300), controls: card.controls, tabStops: walk2.filter((i) => i.startsWith('agents.run.')) } : { cards: p?.cards.map((c) => [c.id, c.section, c.text.slice(0, 80)]) ?? 'no agents.companion on screen' });
    const runCards = p?.cards.filter((c) => has(c.text, ROUTINE_NAME)) ?? [];
    check('F. every control on the page\'s run cards has a name, and each try of the routine is its own card', !!card && runCards.length >= 2 && p.controls.filter((c) => c.id.startsWith('agents.run.') && !c.id.startsWith('agents.run.card.')).every((c) => c.name.length > 0), { cards: runCards.length, unnamed: p?.controls.filter((c) => c.id.startsWith('agents.run.') && !c.id.startsWith('agents.run.card.') && !c.name).map((c) => c.id) ?? 'no agents.companion on screen' });
    await shot('Q-run-card-not-done.png');

    // Out of tries: a reason of the companion's own.
    const markX = await lastId();
    let found = null;
    for (let i = 0; i < 5 && !found; i++) {
      await wake(`probe: until its tries end (${i + 1})`);
      await settle(3000);
      for (const w of await noticingWakes(markX)) { const br = await briefOf(w); if (br && (has(br.text, ROUTINE_NAME) || has(br.text, expQ?.objective ?? ROUTINE_NAME))) found = br; }
    }
    const endExp = (await expectations()).find((e) => e.sourceRoutineId === 'wf-1') ?? null;
    console.log('  -- set-up (passes before and after) --');
    check('Q set-up: after more wakes the routine is out of tries and still not met', r1.starts.length >= 3 && !!endExp && endExp.state !== 'met' && (await rowCount(dbQ)) === 3, { starts: r1.starts.length, expectation: endExp });
    console.log('  -- new behaviour --');
// Since 2026-12-09 that waits for him (in the bell, and under Needs you) and is no reason to look again.
    await openCompanion();
    const waits = await until(async () => { const c = (await companion())?.cards.find((x) => has(x.text, ROUTINE_NAME) && inSection(x, 'Needs you')); return c?.controls.includes(`agents.run.retry.${c.n}`) ? c : null; }, 6000);
    check('A. the routine out of its tries stands under Needs you with Try Again and Chat, the bell counts it, and no noticing turn is spent on it', !!waits && waits.controls.includes(`agents.run.continue.${waits.n}`) && (await bellCount()) !== null && !found && r1.starts.length >= 3, { card: waits?.controls ?? null, bell: await bellCount(), noticed: found?.text.slice(0, 200) ?? null, starts: r1.starts.length });
  }
  await close();

  // ════ D: duties on the loop; the dashboard's refresh ═══════════════════════
  await scenario('D-duties');
  await installOrchard([X_FUTURE]);
  await launch();
  await orchardOn();
  const wid = {};
  for (const [key, title] of [['daily', W_DAILY], ['hourly', W_HOURLY], ['manual', W_MANUAL], ['paged', W_PAGED]]) wid[key] = (await until(async () => (await run('dashboard.addWidgetWith', WIDGET_TYPE, {}, title)).value ?? null, 20_000, 1000));
  await wait(1500);
  const dutiesBefore = (await expectations()).filter((e) => String(e.id).startsWith('duty:'));
  const old = Date.now() - 2 * DAY;
  await sqlRun('INSERT INTO dashboard_pages (id, name, position, created_at, updated_at, refresh_policy_json) VALUES (?, ?, ?, ?, ?, ?)', ['page-probe-second', 'Probe Second Page', 7, old, old, JSON.stringify({ kind: 'cron', cron: '0 0 * * *' })]);
  for (const [key, policy] of [['daily', { kind: 'cron', cron: '0 0 * * *' }], ['hourly', { kind: 'interval', ms: HOUR }], ['manual', { kind: 'manual' }], ['paged', { kind: 'manual' }]]) {
    await sqlRun('UPDATE dashboard_widgets SET refresh_policy_json = ?, cached_output = ?, cached_at = ?, status = ?, created_at = ?, updated_at = ? WHERE id = ?', [JSON.stringify(policy), OLD_OUT, old, 'ok', old, old, wid[key]]);
  }
  await sqlRun('UPDATE dashboard_widgets SET page_id = ? WHERE id = ?', ['page-probe-second', wid.paged]);
  for (let i = 0; i < 4; i++) await run('workbench.action.closeActiveEditor'); // the dashboard is not left open
  const widgetRows = async () => Object.fromEntries((await sql('SELECT id, cached_output, cached_at, refresh_policy_json, page_id FROM dashboard_widgets')).map((r) => [Object.keys(wid).find((k) => wid[k] === r.id) ?? r.id, r]));
  const seeded = await widgetRows();
  console.log('  -- set-up (passes before and after) --');
  check('D set-up: four widgets of the tool\'s type are saved as left two days ago: one daily at 00:00, one hourly, one manual, and one manual on a second page whose own schedule is daily at 00:00; no duty is held yet', Object.values(wid).every((v) => typeof v === 'string') && ['daily', 'hourly', 'manual', 'paged'].every((k) => seeded[k]?.cached_output === OLD_OUT && seeded[k].cached_at === old) && seeded.paged.page_id === 'page-probe-second' && dutiesBefore.length === 0, { wid, seeded, dutiesBefore });
  await close();
  const openedAt = Date.now();
  await launch(); // two days later, as far as the widgets know. Nobody clicks anything and the dashboard is not opened.
  const refreshed = async () => { const st = await orchard(); const n = {}; for (const k of Object.keys(wid)) n[k] = (st?.refreshes ?? []).filter((r) => r.id === wid[k]).length; return n; };
  await until(async () => { const n = await refreshed(); return n.daily > 0 && n.hourly > 0 && n.paged > 0; }, 75_000, 1000);
  await wait(3000);
  console.log('  -- new behaviour --');
  {
    const n = await refreshed();
    const rows = await widgetRows();
    const dashOpen = await page.evaluate(() => Array.from(document.querySelectorAll('.dashboard-pane-host, .dashboard-header')).filter((e) => e.getClientRects().length).length);
    check('D. a widget set to refresh daily at a time that passed while the app was closed is refreshed when the app opens, once, with nobody clicking and the dashboard not open: its type\'s refresh ran once and its saved output is new', n.daily === 1 && String(rows.daily?.cached_output).startsWith('PROBE-WIDGET-OUT') && rows.daily.cached_at >= openedAt && dashOpen === 0, { refreshes: n, daily: rows.daily, dashboardOnScreen: dashOpen });
    check('D. one set to refresh hourly, left two days: refreshed once at the open, not once for each hour missed', n.hourly === 1 && String(rows.hourly?.cached_output).startsWith('PROBE-WIDGET-OUT'), { refreshes: n, hourly: rows.hourly });
    check('D. a page with a daily schedule: its widget is refreshed once at the open too; the manual widget on the first page is left exactly as it was', n.paged === 1 && String(rows.paged?.cached_output).startsWith('PROBE-WIDGET-OUT') && n.manual === 0 && rows.manual?.cached_output === OLD_OUT && rows.manual.cached_at === old, { refreshes: n, paged: rows.paged, manual: rows.manual });
    const duties = (await expectations()).filter((e) => String(e.id).startsWith('duty:'));
    check('D. the loop holds them, not a timer of the dashboard\'s own: listExpectations() has three "duty:" expectations (two widgets and the page), each with an objective, each met for this period', duties.length === 3 && duties.every((d) => typeof d.objective === 'string' && d.objective.length > 0 && d.state === 'met'), duties.length ? duties.map((d) => [d.id, d.objective, d.state]) : (await expectations()).map((e) => e.id));
    const rec = (await record()).filter((e) => e.ts >= openedAt);
    const names = (e) => { const t = J(e); return t.includes(W_DAILY) || t.includes(wid.daily) || String(e.expectationId ?? '').startsWith('duty:'); };
    check('D. the refresh is in the Record: entries made at this open name the daily widget or carry its duty', rec.some(names) && n.daily === 1, rec.filter(names).length ? rec.filter(names).map((e) => [e.kind, e.text.slice(0, 80)]) : rec.map((e) => [e.kind, e.actor, e.text.slice(0, 60)]));
    const m = sim.requests.length;
    await wake('probe: twice'); await wake('probe: and again');
    await wait(2500);
    const n2 = await refreshed();
    check('D. twice: two wakes refresh nothing again (each still once)', same(n2, n) && n.daily === 1 && turns(m).length === 0, { before: n, after: n2 });
    await close();
    await launch();
    await until(orchard, 40_000, 500);
    await wait(12_000);
    const n3 = await refreshed();
    check('D. closed and opened again the same day: the daily widget, already refreshed in this period, is not refreshed again, and neither is the manual one', n.daily === 1 && n3.daily === 0 && n3.manual === 0 && String((await widgetRows()).daily?.cached_output).startsWith('PROBE-WIDGET-OUT'), { atFirstOpen: n, atSecondOpen: n3 });
  }
  {
    // Duties another part hands the loop: code, not a model turn.
    const markD = await lastId();
    const m = sim.requests.length;
    const reg = await page.evaluate(({ DAY, DETAIL, FAIL }) => {
      const c = window.__parallx_workbench__._services.get({ id: 'ICompanionService' });
      if (typeof c.registerDuty !== 'function') return { missing: 'ICompanionService.registerDuty is not there' };
      const log = window.__probeDuty = { runs: [], d: {} };
      const at = Date.now();
      const job = (id, result) => async () => { const start = Date.now(); await new Promise((r) => setTimeout(r, 1200)); log.runs.push({ id, start, end: Date.now() }); return result; };
      const schedule = { kind: 'daily', time: '00:00' };
      try {
        log.d.late = c.registerDuty({ id: 'probe-late', objective: 'PROBE-DUTY-LATE water the seedlings', schedule, lastDoneAt: async () => at - 3 * DAY, run: job('probe-late', { ok: true, detail: DETAIL }) });
        log.d.never = c.registerDuty({ id: 'probe-never', objective: 'PROBE-DUTY-NEVER label the jars', schedule, run: job('probe-never', { ok: true, detail: 'PROBE-DUTY-NEVER-DETAIL nine jars' }) });
        log.d.done = c.registerDuty({ id: 'probe-done', objective: 'PROBE-DUTY-DONE lock the shed', schedule, lastDoneAt: () => at, run: job('probe-done', { ok: true, detail: 'PROBE-DUTY-DONE-DETAIL it should not have run' }) });
        log.d.fail = c.registerDuty({ id: 'probe-fail', objective: 'PROBE-DUTY-FAILING prime the pump', schedule, lastDoneAt: () => at - 3 * DAY, run: job('probe-fail', { ok: false, detail: FAIL }) });
      } catch (e) { return { error: String(e?.message || e) }; }
      return { disposables: Object.values(log.d).every((d) => typeof d?.dispose === 'function') };
    }, { DAY, DETAIL: DUTY_DETAIL, FAIL: DUTY_FAIL });
    const dutyRuns = () => page.evaluate(() => window.__probeDuty?.runs ?? []);
    const count = async (id) => (await dutyRuns()).filter((r) => r.id === id).length;
    const ranByItself = await until(async () => (await count('probe-late')) > 0 && (await count('probe-never')) > 0 && (await count('probe-fail')) > 0, 45_000, 1000);
    if (!ranByItself) { await wake('probe: do what is due'); await wait(4000); }
    const exp = async (id) => (await expectations()).find((e) => e.id === `duty:${id}`) ?? null;
    check('D. ICompanionService.registerDuty gives a disposable, and each duty shows in listExpectations() as "duty:<id>" with its objective', reg.disposables === true && (await exp('probe-late'))?.objective === 'PROBE-DUTY-LATE water the seedlings' && !!(await exp('probe-never')) && !!(await exp('probe-done')) && !!(await exp('probe-fail')), { registered: reg, listed: (await expectations()).filter((e) => String(e.id).startsWith('duty:probe-')).map((e) => [e.id, e.state]) });
    check('D. the loop runs a duty whose period is due and that was not done in it, by itself (within 45 s), once, though three daily slots were missed; one with no lastDoneAt runs once too; one already done in this period is not run and is met', !!ranByItself && (await count('probe-late')) === 1 && (await count('probe-never')) === 1 && (await count('probe-done')) === 0 && (await exp('probe-late'))?.state === 'met' && (await exp('probe-never'))?.state === 'met' && (await exp('probe-done'))?.state === 'met', { byItself: !!ranByItself, runs: (await dutyRuns()).map((r) => r.id), states: (await expectations()).filter((e) => String(e.id).startsWith('duty:probe-')).map((e) => [e.id, e.state]) });
    const rec = await after(markD);
    const named = rec.filter((e) => J(e).includes('duty:probe-late') || J(e).includes('PROBE-DUTY-LATE'));
    check('D. its run is in the Record: entries that name the duty, one with the detail it gave; and it was code, not a model turn (the model was asked nothing)', named.length > 0 && rec.some((e) => J(e).includes(DUTY_DETAIL)) && turns(m).filter((r) => r.json.includes('PROBE-DUTY')).length === 0 && (await count('probe-late')) === 1, { named: named.map((e) => [e.kind, e.text.slice(0, 80)]), detail: rec.some((e) => J(e).includes(DUTY_DETAIL)), modelAsked: turns(m).length });
    const f0 = await exp('probe-fail');
    check('D. a duty that answers ok false is missed with its detail as the reason (or due again while tries remain)', (await count('probe-fail')) >= 1 && !!f0 && ['missed', 'due'].includes(f0.state) && has(f0.reason, DUTY_FAIL), f0 ?? 'no duty:probe-fail');
    for (let i = 0; i < 3; i++) { await wake(`probe: retry the failing duty (${i + 1})`); await wait(2500); }
    const f1 = await exp('probe-fail');
    const fails = await count('probe-fail');
    check('D. it is retried like a routine: after three wakes it was run two or three times, and is missed with that reason', !!f1 && f1.state === 'missed' && has(f1.reason, DUTY_FAIL) && fails >= 2 && fails <= 3, { state: f1?.state, reason: f1?.reason, runs: fails });
    const runsAll = (await dutyRuns()).slice().sort((x, y) => x.start - y.start);
    const overlaps = runsAll.filter((r, i) => i > 0 && r.start < runsAll[i - 1].end);
    check('D. one thing at a time: no duty began while another was still running', runsAll.length >= 4 && overlaps.length === 0, { runs: runsAll.map((r) => [r.id, r.start - runsAll[0].start, r.end - runsAll[0].start]), overlaps: overlaps.length });
    check('D. twice: after those wakes the duty that was late has still run once, and the done one not at all', runsAll.length >= 4 && (await count('probe-late')) === 1 && (await count('probe-never')) === 1 && (await count('probe-done')) === 0, (await dutyRuns()).map((r) => r.id));
    const disposed = await page.evaluate(() => { try { window.__probeDuty.d.late.dispose(); return true; } catch (e) { return String(e?.message || e); } });
    await wait(800);
    check('D. disposed, a duty is gone from listExpectations() while the others stay', disposed === true && !(await exp('probe-late')) && !!(await exp('probe-never')), { disposed, listed: (await expectations()).filter((e) => String(e.id).startsWith('duty:probe-')).map((e) => e.id) });
    await openCompanion();
    await shot('D-companion.png');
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
