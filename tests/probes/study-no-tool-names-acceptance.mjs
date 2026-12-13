// study-no-tool-names-acceptance.mjs — Study names no other tool: Send Missed goes to whatever progress
// provider takes cards, and the bundle holds neither tool's command id. (Quizzes as a phase's work has
// no surface a new workspace reaches; it is left to unit tests.)
// @acceptance: written from the request before the build. The builder does not edit this file.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-no-tool-names-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext'), 'junction');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;

const STUDY = 'parallx-community.study';
const FLASHCARDS = 'parallx-community.flashcards';
const studyDb = path.join(workspace, '.parallx/extensions/study/data.db');
const fcDb = path.join(workspace, '.parallx/extensions/flashcards/data.db');
const rows = (file, sql, ...params) => {
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
};

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const wait = (ms) => page.waitForTimeout(ms);
const until = async (fn, ms = 10000, step = 150) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await wait(step); } };
const shot = async (name) => { for (let i = 0; i < 3; i++) { try { await page.screenshot({ path: path.join(shots, `${name}.png`), timeout: 10000 }); return; } catch { await wait(500); } } console.log(`[probe] no screenshot: ${name}`); };

/** A tool turned on or off, as Settings does it. */
const setTool = (id, on) => page.evaluate(({ id, on }) => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on), { id, on });
/** The ids of the progress providers registered now. */
const providers = () => page.evaluate(async () => (await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('progress.getRegistry')).list().map((p) => `${p.toolId}|${(p.workKinds || []).join(',')}`));
const hasTool = async (id) => (await providers()).some((p) => p.startsWith(`${id}|`));

/** What Study's editor shows: the card's options, its buttons, the results' buttons, each with where to click. */
const seen = () => page.evaluate(() => {
  const shown = (n) => n && n.offsetParent !== null && n.getBoundingClientRect().width > 0;
  const at = (n) => { const r = n.getBoundingClientRect(); return { text: (n.textContent || '').replace(/\s+/g, ' ').trim(), x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: !!n.disabled }; };
  const st = [...document.querySelectorAll('.st-root')].find(shown);
  if (!st) return { results: false, options: [], buttons: [], acts: [] };
  return {
    results: shown(st.querySelector('.st-res')),
    options: [...st.querySelectorAll('.st-opt')].filter(shown).map(at),
    buttons: [...st.querySelectorAll('button')].filter(shown).map(at),
    acts: [...st.querySelectorAll('.st-res__acts button')].filter(shown).map(at),
  };
});
const sendButton = async () => (await seen()).acts.find((b) => /^Send Missed to /.test(b.text)) || null;
const notices = () => page.evaluate(() => [...document.querySelectorAll('.parallx-notifications-container, .parallx-notification-prompts-container')].map((n) => n.textContent || '').join(' | ').replace(/\s+/g, ' '));

/** A session opened from Study's sidebar with the mouse. */
async function openSession(id) {
  await run('workbench.view.show', 'study.materials');
  await page.locator(`.st-sb__it--session[data-session-id="${id}"]`).first().click({ timeout: 15000 });
  await until(async () => { const s = await seen(); return s.results || s.options.length; }, 15000);
  await wait(600);
}
/** The results of a finished session drawn again: its tab closed, then opened from the sidebar. */
async function redrawResults(id) {
  await page.evaluate(() => { for (const n of document.querySelectorAll('.st-root')) { if (n.offsetParent !== null) n.dataset.probeOld = '1'; else delete n.dataset.probeOld; } });
  await run('workbench.action.closeActiveEditor');
  if (!(await until(() => page.evaluate(() => ![...document.querySelectorAll('.st-root[data-probe-old]')].some((n) => n.offsetParent !== null)), 5000))) throw new Error('the results tab did not close');
  await openSession(id);
  await until(async () => (await seen()).results, 10000);
  await wait(1200);
}
/** Work the open session to its results by clicking options: the first `misses` questions wrong, the rest right. */
async function workSession(misses) {
  for (let i = 0; i < 12; i++) {
    const s = await seen();
    if (s.results) return true;
    if (s.options.length) {
      const pick = s.options.find((o) => (i < misses ? /^.{0,4}Wrong/.test(o.text) : /^.{0,4}Right/.test(o.text))) || s.options[0];
      await page.mouse.click(pick.x, pick.y);
      await wait(700);
    }
    const next = (await seen()).buttons.find((b) => /^(Next|Finish|See Results)/.test(b.text) && !b.disabled);
    if (next) await page.mouse.click(next.x, next.y); else await page.keyboard.press('Enter');
    await wait(900);
  }
  return (await seen()).results;
}

/** One material with three concepts and three choice questions, and two sessions of those three, not started. */
function seedStudy() {
  const d = new DatabaseSync(studyDb);
  const now = Date.now();
  try {
    const mid = Number(d.prepare("INSERT INTO st_materials (kind, uri, label, page_count, created_at) VALUES ('pdf', ?, 'Probe Reader', 3, ?)").run(path.join(workspace, 'probe-reader.pdf'), now).lastInsertRowid);
    const qids = [];
    for (const [k, topic] of ['tides', 'granite', 'copper'].entries()) {
      const cid = Number(d.prepare('INSERT INTO st_concepts (material_id, title, summary, page, anchor_quote, ord, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(mid, `The cause of ${topic}`, `What makes ${topic} as the reader states it.`, k + 1, `The reader states the cause of ${topic} plainly.`, k, now).lastInsertRowid);
      qids.push(Number(d.prepare("INSERT INTO st_questions (material_id, concept_id, format, stem, options_json, answer, explanation, source_page, source_quote, origin, created_at) VALUES (?, ?, 'mc', ?, ?, '0', ?, ?, ?, 'generated', ?)")
        .run(mid, cid, `What does the reader give as the cause of ${topic}?`, JSON.stringify([`Right: the cause of ${topic} the reader states`, `Wrong: a cause of ${topic} from elsewhere`, `Wrong: no cause of ${topic} at all`, `Wrong: the opposite cause of ${topic}`]),
          `The reader states the cause of ${topic} plainly.`, k + 1, `The reader states the cause of ${topic} plainly.`, now).lastInsertRowid));
    }
    const sessions = [];
    for (const name of ['Probe Reader One', 'Probe Reader Two']) {
      const sid = Number(d.prepare("INSERT INTO st_sessions (name, scope_json, mode, answer_format, size, started_at) VALUES (?, ?, 'practice', 'choose', 3, ?)")
        .run(name, JSON.stringify({ kind: 'document', materialIds: [mid], label: 'Probe Reader' }), now).lastInsertRowid);
      qids.forEach((q, i) => d.prepare("INSERT INTO st_session_items (session_id, question_id, draw, ord, format_used) VALUES (?, ?, 0, ?, 'mc')").run(sid, q, i));
      sessions.push(sid);
    }
    return sessions;
  } finally { d.close(); }
}
/** A provider registered from the page, as any tool would; what it is handed is kept on window.__standIn. */
const registerStandIn = (kinds, withAdd) => page.evaluate(async ({ kinds, withAdd }) => {
  const reg = await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('progress.getRegistry');
  const got = (window.__standIn = window.__standIn || { calls: [], handles: {} });
  const id = `probe.standin.${kinds.join('-')}`;
  const p = { id, displayName: 'Stand-ins', toolId: 'probe.standin', words: { good: 'Good', middling: 'Fair', poor: 'Poor', rest: 'New' }, groups: () => [], onDidChange: () => ({ dispose() {} }), workKinds: kinds };
  if (withAdd) { p.addLabel = 'Card Box'; p.addItems = async (into, items) => { got.calls.push(JSON.parse(JSON.stringify({ into, items }))); return items.length; }; }
  got.handles[id] = reg.register(p);
}, { kinds, withAdd });
const disposeStandIns = () => page.evaluate(() => { for (const h of Object.values(window.__standIn?.handles || {})) h.dispose(); window.__standIn.handles = {}; });
try {
  // (d) The bundle names neither tool's command.
  const bundle = readFileSync(path.join(repo, 'ext/study/main.js'), 'utf8');
  check('(d) ext/study/main.js does not contain "flashcards.addCards"', !bundle.includes('flashcards.addCards'), 'found');
  check('(d) ext/study/main.js does not contain "worksheet.newCoverageQuizzes"', !bundle.includes('worksheet.newCoverageQuizzes'), 'found');

  await launch();
  await setTool(STUDY, true);
  await setTool(FLASHCARDS, true);
  if (!(await until(() => existsSync(studyDb) && existsSync(fcDb) && hasTool(FLASHCARDS), 40000))) throw new Error('Study and Flashcards did not come on');
  await wait(1500);
  await app.close();
  const [one, two] = seedStudy();
  await launch();
  if (!(await until(() => hasTool(FLASHCARDS), 40000))) throw new Error('Flashcards did not come back on');

  // (a) Flashcards on: session one worked with two misses; the button sends two cards into Flashcards.
  await openSession(one);
  check('(a) session one reached its results by mouse', await workSession(2), await seen());
  await wait(1500);
  const missed = rows(studyDb, "SELECT COUNT(*) AS n FROM st_session_items WHERE session_id = ? AND status = 'wrong'", one)[0]?.n;
  check('(a) session one has two missed questions in Study\'s data', missed === 2, missed);
  let send = await sendButton();
  await shot('a-results-flashcards-on');
  check('(a) Flashcards on: the results offer "Send Missed to Flashcards"', !!send && /^Send Missed to Flashcards\b/.test(send.text) && !send.disabled, (await seen()).acts.map((b) => b.text));
  const cardsBefore = rows(fcDb, 'SELECT COUNT(*) AS n FROM fc_cards')[0]?.n ?? -1;
  if (send) await page.mouse.click(send.x, send.y);
  const added = await until(() => { const r = rows(fcDb, "SELECT c.front, c.back, d.name AS deck FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id"); return r.length >= cardsBefore + 2 ? r : null; }, 8000);
  check('(a) pressing it puts two cards, each with a front and a back, in a deck of Flashcards', cardsBefore === 0 && !!added && added.length === 2 && added.every((c) => c.front.trim() && c.back.trim() && c.deck.trim()), { cardsBefore, cards: added || rows(fcDb, 'SELECT front, back FROM fc_cards') });
  const saidA = await until(async () => (/\b2 cards? sent to Flashcards/.test(await notices()) ? notices() : null), 5000);
  check('(a) the app says "2 cards sent to Flashcards"', !!saidA, await notices());

  // (b) Flashcards off: the button is gone, at once and when the results are drawn again.
  await setTool(FLASHCARDS, false);
  await until(async () => !(await hasTool(FLASHCARDS)), 15000);
  const goneAtOnce = await until(async () => !(await sendButton()), 3000);
  check('(b) Flashcards turned off: the button goes from the results on screen at once', !!goneAtOnce, (await seen()).acts.map((b) => b.text));
  await redrawResults(one);
  await shot('b-results-flashcards-off');
  const actsOff = (await seen()).acts.map((b) => b.text);
  check('(b) Flashcards off, results drawn again: they show, with no "Send Missed" button', actsOff.length > 0 && !actsOff.some((t) => /Send Missed/.test(t)), actsOff);

  // (c) Flashcards off, a stand-in that takes cards: session two, three misses, sent to "Card Box".
  await openSession(two);
  check('(c) session two reached its results by mouse, three missed', (await workSession(3)) && rows(studyDb, "SELECT COUNT(*) AS n FROM st_session_items WHERE session_id = ? AND status = 'wrong'", two)[0]?.n === 3, await seen());
  await registerStandIn(['cards'], true);
  await redrawResults(two);
  send = await sendButton();
  await shot('c-results-stand-in');
  check('(c) stand-in registered: the results offer "Send Missed to Card Box"', !!send && /^Send Missed to Card Box\b/.test(send.text) && !send.disabled, (await seen()).acts.map((b) => b.text));
  if (send) await page.mouse.click(send.x, send.y);
  const calls = (await until(() => page.evaluate(() => (window.__standIn.calls.length ? window.__standIn.calls : null)), 6000)) || [];
  await wait(800);
  const items = calls.flatMap((c) => c.items || []);
  check('(c) the stand-in was handed three items, each with a prompt and an answer, into a named collection',
    calls.length > 0 && calls.every((c) => typeof c.into === 'string' && c.into.trim()) && items.length === 3 && items.every((i) => typeof i.prompt === 'string' && i.prompt.trim() && typeof i.answer === 'string' && i.answer.trim()), calls);
  check('(c) nothing more went to Flashcards', (rows(fcDb, 'SELECT COUNT(*) AS n FROM fc_cards')[0]?.n ?? -1) === 2, rows(fcDb, 'SELECT COUNT(*) AS n FROM fc_cards'));
  const saidC = await until(async () => (/\b3\b[^|]*\bsent\b/i.test(await notices()) ? notices() : null), 5000);
  await shot('c-sent');
  check('(c) the app says three were sent', !!saidC, await notices());
  await disposeStandIns();
  await redrawResults(two);
  const actsAfter = (await seen()).acts.map((b) => b.text);
  check('(c) stand-in disposed, results drawn again: no "Send Missed" button', actsAfter.length > 0 && !actsAfter.some((t) => /Send Missed/.test(t)), actsAfter);
  // A provider that takes cards as work but has no addItems is not somewhere to send.
  await registerStandIn(['cards'], false);
  await redrawResults(two);
  const actsNoAdd = (await seen()).acts.map((b) => b.text);
  check('(c) a provider of cards with no addItems: no "Send Missed" button', actsNoAdd.length > 0 && !actsNoAdd.some((t) => /Send Missed/.test(t)), actsNoAdd);
  await disposeStandIns();
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await page.screenshot({ path: path.join(shots, 'stopped.png') }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
