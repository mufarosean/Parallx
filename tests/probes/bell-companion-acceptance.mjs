// bell-companion-acceptance.mjs — @acceptance for "companion messages in the bell"
// (piece 1 of 4). Written from the request before the build; the builder does
// not edit it.
//
// His words: "I don't know until I decide to check. I should get a
// notification that says routine ran successfully, or if AI is stuck and
// needs my input, something that tells me it needs my input." and "It does
// not need to be a separate inbox from the regular notifications we get in
// app."
//
// Agreed design, piece 1:
// - The bell (command workbench.action.toggleNotificationCenter, panel
//   .parallx-notification-center) is the one place. What the companion asks
//   or tells him (companion_notices; raised by companion_ask / companion_tell)
//   shows in the bell panel, at the top, and stays until he answers.
// - A question has a reply box in the bell: typing and submitting (Enter or a
//   Reply button) answers it (the companion records the answer; it leaves the
//   bell).
// - A notice that offers something has Do It / Not Now / Stop in the bell.
//   The stop button keeps the name the app already gives that verdict,
//   "Stop Telling Me This" (agentsCompanion.ts), so it is not read as stopping
//   a run (the run cards' "Stop").
// - Waiting items count in the bell's badge while unanswered, even after the
//   panel has been opened.
// - They survive a restart.
// - The old status bar "N to read" (.agents-status) no longer appears for
//   companion notices and the Agents icon badge no longer counts them.
//
// Seam used to raise a question without a model: the core registers the
// companion's model tools in ILanguageModelToolsService at boot
// (src/services/companion/companionBootstrap.ts). The probe calls
// getTool('companion_ask' | 'companion_tell').handler(args, token) in the
// renderer, the same call the chat loop makes when the model calls the tool
// (as tests/probes/companion-noticing-acceptance.mjs does). No app code is
// changed for it. Everything after that is real mouse and keys on the bell,
// read back from the DOM and from ICompanionService (listNotices, getRecord).
//
// Ollama is refused (localhost:11434 aborted), audio muted, no window shown.
//
//   node scripts/build.mjs && node tests/probes/bell-companion-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'bell-companion-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };

// Every text the probe raises; an item in the bell is the largest element
// holding one of them and no other.
const Q1 = 'PROBE-Q1 Which list should the quote routine add to?';
const Q2 = 'PROBE-Q2 Should the weekly summary include budgets?';
const Q3 = 'PROBE-Q3 What time should the morning routine run?';
const Q4 = 'PROBE-Q4 Asked while Agents is turned off?';
const N1 = 'PROBE-N1 The quote routine has not run since Monday.';
const N2 = 'PROBE-N2 Three flashcards are overdue.';
const N3 = 'PROBE-N3 The backup finished.';
const N4 = 'PROBE-N4 The reading list has two new items.';
const PLAIN = 'PROBE-PLAIN an ordinary notification';
const MARKERS = ['PROBE-Q1', 'PROBE-Q2', 'PROBE-Q3', 'PROBE-Q4', 'PROBE-N1', 'PROBE-N2', 'PROBE-N3', 'PROBE-N4', 'PROBE-PLAIN'];
const ANSWER_1 = 'PROBE-ANSWER-1 the Quotes database';
const ANSWER_2 = 'PROBE-ANSWER-2 yes, with totals';
const ANSWER_3 = 'PROBE-ANSWER-3 at seven';
const ANSWER_4 = 'PROBE-ANSWER-4 answered with Agents off';

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
}
const close = async () => { await page?.waitForTimeout(800).catch(() => {}); await app?.close().catch(() => {}); app = undefined; page = undefined; };
const wait = (ms) => page.waitForTimeout(ms);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms, every = 250) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(every); } }
const shot = async (name) => { try { await page.screenshot({ path: path.join(shots, name) }); } catch (e) { console.log(`[probe] no screenshot ${name}: ${String(e).split('\n')[0]}`); } };
const run = (id, ...args) => page.evaluate(async ({ id, args }) => {
  try { return { ok: true, value: await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args) }; } catch (e) { return { ok: false, error: String(e?.message || e).slice(0, 200) }; }
}, { id, args }).then((r) => { try { return JSON.parse(JSON.stringify(r ?? { ok: true })); } catch { return { ok: true }; } });
const call = (service, method, ...args) => page.evaluate(async ({ service, method, args }) => {
  let s;
  try { s = window.__parallx_workbench__._services.get({ id: service }); } catch { return { missing: `${service} is not registered` }; }
  if (!s || typeof s[method] !== 'function') return { missing: `${service}.${method} is not there` };
  try { const v = await s[method](...args); return { value: v === undefined ? null : JSON.parse(JSON.stringify(v)) }; } catch (e) { return { error: String(e?.message || e).slice(0, 300) }; }
}, { service, method, args });
/** The seam: the companion's own model tool, called as the chat loop calls it. */
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  for (let i = 0; i < 200 && !tools.getTool(name); i++) await new Promise((r) => setTimeout(r, 100));
  const t = tools.getTool(name);
  if (!t) return { content: `no tool ${name}`, isError: true };
  const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return { content: String(r.content), isError: !!r.isError };
}, { name, args });
const notices = async () => { const r = await call('ICompanionService', 'listNotices'); return Array.isArray(r.value) ? r.value : []; };
const noticeOf = async (marker) => (await notices()).find((n) => n.text.includes(marker)) ?? null;
const record = async () => { const r = await call('ICompanionService', 'getRecord', {}); return Array.isArray(r.value) ? r.value : []; };
const answersTo = async (id) => (await record()).filter((e) => e.kind === 'said' && e.actor === 'owner' && e.data?.answer?.question === id);
const verdictsOn = async (id) => (await record()).filter((e) => e.actor === 'owner' && e.data?.verdict?.notice === id).map((e) => e.data.verdict.verdict);
const plain = (text) => page.evaluate((text) => { void window.__parallx_workbench__._services.get({ id: 'INotificationService' }).info(text); }, text);

// ── The bell ────────────────────────────────────────────────────────────────
const bell = () => page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('.titlebar-bell, .activity-bar-notifications')).find((e) => e.getClientRects().length);
  if (!b) return null;
  const r = b.getBoundingClientRect();
  const badge = b.querySelector('.titlebar-bell-badge');
  const shown = !!badge && !badge.classList.contains('badge-hidden') && badge.getClientRects().length > 0;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, badge: shown ? (badge.textContent || '').trim() : null, name: b.getAttribute('aria-label') || '' };
});
const panelOpen = () => page.evaluate(() => !!document.querySelector('.parallx-notification-center'));
async function clickBell() { const b = await bell(); if (!b) return false; await page.mouse.click(b.x, b.y); await wait(500); return true; }
async function openBell() { if (!(await panelOpen())) await clickBell(); return panelOpen(); }
async function closeBell() { if (await panelOpen()) await clickBell(); await wait(300); return !(await panelOpen()); }
/**
 * The item in the open panel that holds `marker`: the largest element under
 * the panel holding it and no other probe text. Its rect, its text fields,
 * its buttons by name. Marks its first field and buttons with data-probe-* so
 * a Tab walk can recognise them. With reveal, the panel is first scrolled
 * so the item is in view, for an item about to be clicked.
 */
const item = (marker, reveal = false) => page.evaluate(({ marker, markers, reveal }) => {
  const panel = document.querySelector('.parallx-notification-center');
  if (!panel) return null;
  const vis = (e) => e.getClientRects().length > 0;
  const holds = (e, m) => (e.textContent || '').includes(m);
  const deepest = Array.from(panel.querySelectorAll('*')).filter((e) => vis(e) && holds(e, marker) && !Array.from(e.children).some((c) => holds(c, marker)))[0];
  if (!deepest) return null;
  let el = deepest;
  while (el.parentElement && el.parentElement !== panel && !markers.some((m) => m !== marker && holds(el.parentElement, m))) el = el.parentElement;
  // As a person scrolls the panel to an item before pressing in it.
  if (reveal) el.scrollIntoView({ block: 'nearest' });
  const r = el.getBoundingClientRect();
  const fields = Array.from(el.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"], [contenteditable=""]')).filter(vis);
  const nameOf = (e) => (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
  const labelled = (f) => {
    const by = f.getAttribute('aria-labelledby');
    const lab = by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ') : '';
    return (f.getAttribute('aria-label') || lab || (f.id && document.querySelector(`label[for="${CSS.escape(f.id)}"]`)?.textContent) || f.closest('label')?.textContent || '').trim();
  };
  const buttons = Array.from(el.querySelectorAll('button, [role="button"]')).filter(vis);
  if (fields[0]) fields[0].setAttribute('data-probe-field', marker);
  for (const b of buttons) b.setAttribute('data-probe-button', `${marker}|${nameOf(b)}`);
  const fr = fields[0]?.getBoundingClientRect();
  return {
    top: r.top,
    text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300),
    field: fields[0] ? { x: fr.x + Math.min(20, fr.width / 2), y: fr.y + fr.height / 2, name: labelled(fields[0]), value: fields[0].value ?? fields[0].textContent ?? '' } : null,
    buttons: buttons.map((b) => { const br = b.getBoundingClientRect(); return { name: nameOf(b), x: br.x + br.width / 2, y: br.y + br.height / 2 }; }),
  };
}, { marker, markers: MARKERS, reveal });
const button = (it, name) => it?.buttons.find((b) => b.name === name) ?? null;
const clickAt = async (p) => { if (!p) return false; await page.mouse.click(p.x, p.y); await wait(250); return true; };
/** Tab through the open panel from its start; the data-probe-* marks reached. */
async function tabWalk(limit = 60) {
  await page.evaluate(() => document.querySelector('.parallx-notification-center')?.focus());
  const seen = [];
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    const m = await page.evaluate(() => {
      const a = document.activeElement;
      const inPanel = !!a?.closest('.parallx-notification-center');
      return { inPanel, mark: a?.getAttribute('data-probe-field') ? `field:${a.getAttribute('data-probe-field')}` : a?.getAttribute('data-probe-button') ? `button:${a.getAttribute('data-probe-button')}` : null };
    });
    if (!m.inPanel) break;
    if (m.mark) { if (seen.includes(m.mark)) break; seen.push(m.mark); }
  }
  return seen;
}
/** Tab until the element marked `mark` has the focus. */
async function tabTo(mark, limit = 60) {
  await page.evaluate(() => document.querySelector('.parallx-notification-center')?.focus());
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => { const a = document.activeElement; if (!a?.closest('.parallx-notification-center')) return 'out'; return a.getAttribute('data-probe-field') ? `field:${a.getAttribute('data-probe-field')}` : a.getAttribute('data-probe-button') ? `button:${a.getAttribute('data-probe-button')}` : ''; });
    if (at === mark) return true;
    if (at === 'out') return false;
  }
  return false;
}
const agentsStatus = () => page.evaluate(() => {
  const el = Array.from(document.querySelectorAll('.agents-status')).find((e) => e.getClientRects().length);
  return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : null;
});
const agentsIconCount = () => page.evaluate(() => {
  const badge = document.querySelector('[data-icon-id="agents-container"] .activity-bar-badge');
  if (!badge || badge.classList.contains('badge-hidden') || !badge.classList.contains('activity-bar-badge--count')) return null;
  return (badge.textContent || '').trim();
});
async function themeMode(mode) {
  await run('settings.openAppearance'); await wait(800);
  const p = await page.evaluate((id) => { const e = Array.from(document.querySelectorAll(`[data-px-id="${id}"]`)).find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, `appearance.mode.${mode}`);
  if (p) { await page.mouse.click(p.x, p.y); await wait(800); }
  await page.keyboard.press('Escape'); await wait(400);
  return !!p;
}

try {
  await launch();
  // Set-up: the bell is seen once, so nothing from boot counts as new.
  const bellWorks = (await openBell()) && (await closeBell());

  const raised = {};
  for (const [key, name, args] of [
    ['Q1', 'companion_ask', { question: Q1, about: 'probe:q1' }],
    ['Q2', 'companion_ask', { question: Q2, about: 'probe:q2' }],
    ['N1', 'companion_tell', { text: N1, about: 'probe:n1', offer: 'Run the quote routine now.' }],
    ['N2', 'companion_tell', { text: N2, about: 'probe:n2', offer: 'Open the overdue cards.' }],
    ['N3', 'companion_tell', { text: N3, about: 'probe:n3' }],
  ]) raised[key] = await tool(name, args);
  await wait(300);
  await plain(PLAIN); // an ordinary notification, newer than all of them
  await wait(600);
  const open5 = await notices();
  const id = {}; for (const k of ['Q1', 'Q2', 'N1', 'N2', 'N3']) id[k] = open5.find((n) => n.text.includes(`PROBE-${k}`))?.id;
  console.log('  -- set-up (passes before and after) --');
  check('set-up: the bell opens and closes .parallx-notification-center by mouse', bellWorks, bellWorks);
  check('set-up: companion_ask / companion_tell called through ILanguageModelToolsService keep five open notices (2 questions, 3 tells)', open5.length === 5 && Object.values(id).every((v) => typeof v === 'number') && open5.filter((n) => n.kind === 'question').length === 2, { raised, open5 });

  console.log('  -- new behaviour --');
  // Badge before the panel is opened after they came: the five waiting items count.
  const b0 = await bell();
  check('badge: before opening after they came, the bell counts the waiting companion items (at least 5; 5 waiting + 1 ordinary)', !!b0 && Number(b0.badge) >= 5, b0);

  // Open the bell with the mouse.
  const opened = await openBell();
  await wait(400);
  await shot('bell-open-dark.png');
  const it = {}; for (const k of ['Q1', 'Q2', 'N1', 'N2', 'N3', 'PLAIN']) it[k] = await item(`PROBE-${k}`);
  check('panel: each question and each thing it told him shows in the bell (Q1, Q2, N1, N2, N3)', ['Q1', 'Q2', 'N1', 'N2', 'N3'].every((k) => !!it[k]), Object.fromEntries(Object.entries(it).map(([k, v]) => [k, !!v])));
  check('panel: they sit at the top, above an ordinary notification that arrived after them', !!it.PLAIN && ['Q1', 'Q2', 'N1', 'N2', 'N3'].every((k) => it[k] && it[k].top < it.PLAIN.top), Object.fromEntries(Object.entries(it).map(([k, v]) => [k, v?.top ?? null])));
  check('question: Q1 has a reply box in the bell, and the box has a name', !!it.Q1?.field && it.Q1.field.name.length > 0, it.Q1);
  check('offer: N1 has Do It, Not Now and Stop Telling Me This in the bell', !!it.N1 && ['Do It', 'Not Now', 'Stop Telling Me This'].every((n) => !!button(it.N1, n)), it.N1?.buttons.map((b) => b.name) ?? 'N1 not in the bell');
  const walk = await tabWalk();
  check('keyboard: Tab from the panel reaches Q1\'s reply box and N1\'s Do It, Not Now and Stop Telling Me This', walk.includes('field:PROBE-Q1') && ['Do It', 'Not Now', 'Stop Telling Me This'].every((n) => walk.includes(`button:PROBE-N1|${n}`)), walk);

  // The walk ends when focus leaves the panel, and the panel may close then
  // (a popover, not a modal): open it again and read Q1 where it is now.
  await openBell(); await wait(400);
  it.Q1 = await item('PROBE-Q1', true);

  // Q1: typed in the box, sent with Enter (twice: one answer only).
  let typed = await clickAt(it.Q1?.field);
  if (typed) { await page.keyboard.type(ANSWER_1); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); }
  await until(async () => !(await noticeOf('PROBE-Q1')), 5000);
  await wait(500);
  const a1 = await answersTo(id.Q1);
  check('answer by Enter: Q1 typed into the bell\'s box and sent with Enter is closed, and the Record holds his words as an owner "said" with data.answer.question = Q1', typed && !(await noticeOf('PROBE-Q1')) && a1.length >= 1 && a1[0].text.includes(ANSWER_1), { typed, open: await noticeOf('PROBE-Q1'), answers: a1.map((e) => e.text) });
  check('twice in a row: Enter pressed twice records one answer', typed && a1.length === 1, { typed, answers: a1.length });
  check('answered leaves the bell: Q1 is gone from the open panel; Q2 is still there', typed && !(await item('PROBE-Q1')) && !!(await item('PROBE-Q2')), { typed, q1: !!(await item('PROBE-Q1')), q2: !!(await item('PROBE-Q2')) });

  // Q2: empty Enter does nothing; then typed and sent with the Reply button.
  let it2 = await item('PROBE-Q2', true);
  typed = await clickAt(it2?.field);
  if (typed) { await page.keyboard.press('Enter'); await wait(600); }
  check('empty reply: Enter in an empty box leaves Q2 open and in the bell', typed && !!(await noticeOf('PROBE-Q2')) && !!(await item('PROBE-Q2')) && (await answersTo(id.Q2)).length === 0, { typed, open: !!(await noticeOf('PROBE-Q2')) });
  it2 = await item('PROBE-Q2', true);
  const reply = button(it2, 'Reply');
  if (typed && reply) { await clickAt(it2.field); await page.keyboard.type(ANSWER_2); it2 = await item('PROBE-Q2', true); await clickAt(button(it2, 'Reply')); }
  await until(async () => !(await noticeOf('PROBE-Q2')), 5000);
  const a2 = await answersTo(id.Q2);
  check('answer by Reply: Q2 typed into the box and sent with the Reply button is closed with his words in the Record, and leaves the bell', !!reply && !(await noticeOf('PROBE-Q2')) && a2.length === 1 && a2[0].text.includes(ANSWER_2) && !(await item('PROBE-Q2')), { reply: !!reply, buttons: it2?.buttons.map((b) => b.name) ?? null, open: !!(await noticeOf('PROBE-Q2')), answers: a2.map((e) => e.text) });

  // N1: Not Now with the mouse.
  const n1 = await item('PROBE-N1', true);
  const clickedNotNow = await clickAt(button(n1, 'Not Now'));
  await until(async () => !(await noticeOf('PROBE-N1')), 5000);
  check('Not Now: clicking it on N1 in the bell closes N1 with the verdict "not-now", and it leaves the bell', clickedNotNow && !(await noticeOf('PROBE-N1')) && (await verdictsOn(id.N1)).join() === 'not-now' && !(await item('PROBE-N1')), { clicked: clickedNotNow, verdicts: await verdictsOn(id.N1) });

  // N2: Stop by keyboard.
  await item('PROBE-N2'); // marks its buttons
  const onStop = await tabTo('button:PROBE-N2|Stop Telling Me This');
  if (onStop) await page.keyboard.press('Enter');
  await until(async () => !(await noticeOf('PROBE-N2')), 5000);
  check('Stop by keyboard: Tab to N2\'s Stop Telling Me This and Enter closes N2 with the verdict "stop"', onStop && !(await noticeOf('PROBE-N2')) && (await verdictsOn(id.N2)).join() === 'stop', { reachedStop: onStop, verdicts: await verdictsOn(id.N2) });
  await closeBell();

  // The plain tell is closed by command (how a tell without an offer is answered in the bell is not part of this piece).
  await run('companion.react', { noticeId: id.N3, verdict: 'not-now' });
  // A new question while the panel is closed.
  await tool('companion_ask', { question: Q3, about: 'probe:q3' });
  await wait(800);
  const q3 = await noticeOf('PROBE-Q3');
  const b1 = await bell();
  check('badge: with only Q3 waiting and the panel closed, the bell shows 1', b1?.badge === '1', { badge: b1, open: (await notices()).map((n) => n.text.slice(0, 12)) });
  await openBell(); await wait(300); await closeBell();
  const b2 = await bell();
  check('badge: after the panel was opened and closed, unanswered Q3 still counts (badge 1, name says so)', b2?.badge === '1' && /1/.test(b2.name), b2);

  // Clear All does not take away what waits for his answer.
  await plain(PLAIN);
  await wait(400);
  await openBell();
  const clearAll = await page.evaluate(() => { const e = Array.from(document.querySelectorAll('.parallx-notification-center [data-px-id="notificationCenter.clearAll"], .parallx-notification-center button')).find((b) => /clear all/i.test(b.textContent || '') && b.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const clearedNow = await clickAt(clearAll);
  await wait(400);
  check('stays until answered: after Clear All, Q3 is still in the bell and still open', clearedNow && !!(await item('PROBE-Q3')) && !!(await noticeOf('PROBE-Q3')), { clearAll: !!clearAll, inBell: !!(await item('PROBE-Q3')), open: !!q3 });
  await closeBell();

  // No double counting: the old status bar entry and the Agents icon count are gone for companion notices.
  const said = await until(async () => { const s = await agentsStatus(); return s && /to read/i.test(s) ? s : null; }, 4000);
  const statusNow = await agentsStatus();
  check('no "N to read": with Q3 open, the status bar has no "to read" entry', !said && !(statusNow && /to read/i.test(statusNow)), { status: statusNow });
  const iconNow = await agentsIconCount();
  check('no double count: the Agents icon carries no count for Q3', iconNow === null, { agentsIcon: iconNow });

  // An offer for the screenshots and the restart.
  await tool('companion_tell', { text: N4, about: 'probe:n4', offer: 'Open the reading list.' });
  await wait(600);
  await openBell(); await wait(400);
  await shot('bell-waiting-dark.png');
  await closeBell();
  const lightSet = await themeMode('light');
  await openBell(); await wait(400);
  await shot('bell-waiting-light.png');
  await closeBell();
  if (lightSet) await themeMode('dark');

  // ── After a restart ─────────────────────────────────────────────────────────
  await close();
  await launch();
  const b3 = await until(async () => { const b = await bell(); return b?.badge ? b : null; }, 6000) ?? await bell();
  check('restart: after the app is closed and opened, the bell counts Q3 and N4 (badge 2) before it is opened', b3?.badge === '2', b3);
  await openBell(); await wait(400);
  const r4 = await item('PROBE-N4', true); const r3 = await item('PROBE-Q3', true);
  check('restart: Q3 is in the bell with its reply box, N4 with Do It, Not Now, Stop Telling Me This', !!r3?.field && !!r4 && ['Do It', 'Not Now', 'Stop Telling Me This'].every((n) => !!button(r4, n)), { q3: r3, n4: r4?.buttons.map((b) => b.name) ?? null });
  await shot('bell-after-restart.png');
  typed = await clickAt(r3?.field);
  if (typed) { await page.keyboard.type(ANSWER_3); await page.keyboard.press('Enter'); }
  await until(async () => !(await noticeOf('PROBE-Q3')), 5000);
  const a3 = await answersTo(q3?.id);
  check('restart: Q3 answered from the bell after the restart is closed with his words in the Record', typed && !(await noticeOf('PROBE-Q3')) && a3.length === 1 && a3[0].text.includes(ANSWER_3), { typed, answers: a3.map((e) => e.text) });
  await closeBell();

  // ── Agents turned off: the companion is core, the bell is core ─────────────
  await call('IToolEnablementService', 'setEnablement', 'parallx.agents', false);
  await wait(1500);
  await tool('companion_ask', { question: Q4, about: 'probe:q4' });
  await wait(600);
  await openBell(); await wait(400);
  const r5 = await item('PROBE-Q4', true);
  typed = await clickAt(r5?.field);
  if (typed) { await page.keyboard.type(ANSWER_4); await page.keyboard.press('Enter'); }
  const q4 = await until(async () => { const r = await record(); return r.find((e) => e.data?.notice && e.text.includes('PROBE-Q4')) ?? null; }, 3000);
  await until(async () => !(await noticeOf('PROBE-Q4')), 5000);
  const a4 = q4 ? await answersTo(q4.id) : [];
  check('Agents off: a question still shows in the bell with its box and is answered there', !!r5?.field && typed && a4.length === 1 && a4[0].text.includes(ANSWER_4), { inBell: !!r5, field: !!r5?.field, answers: a4.map((e) => e.text) });
  await closeBell();
  await call('IToolEnablementService', 'setEnablement', 'parallx.agents', true);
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
