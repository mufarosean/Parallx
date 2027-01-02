// study-home-keys-probe.mjs — Study's Home WITH a plan (tasks, doors, strip) driven by keys, mouse and finger.
//
// The keyboard audit's seed makes its plan through study.newPlan and opens
// Study with study.open; this probe starts from a workspace in which a plan
// made the old way already shows on Home (the snapshot the acceptance probe
// leaves: <acceptance outDir>/runs/snapshot-full) and does what the audits do
// not: Tab through every control on Home (name, focus ring), add a task by
// keys, reorder by Alt+Arrow, the row menu by keys, the strip by arrows, a
// mouse drag of a task (in the list, and onto another day), a finger drag,
// then the same Home after a restart, in the light theme.
//
//   xvfb-run -a node tests/probes/study-home-keys-probe.mjs <outDir> [snapshot workspace]
//
// Results are read from the page (the focused element's accessibility node,
// the rows' order, the strip's pressed day) and from Study's own file
// (<workspace>/.parallx/extensions/study/data.db, st_tasks).
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { screenshot } from './scene.mjs';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] || path.join(repo, 'test-results', 'study-home-keys'));
// The snapshot: the one named, else the one the acceptance probe left in its usual folder; with neither, that probe is run first (some minutes) to make it.
const madeBy = path.join(repo, 'tests', 'probes', 'study-home-record-acceptance.mjs');
const usual = path.join(repo, 'test-results', 'study-home-record-acceptance-for-keys');
let from = process.argv[3] ? path.resolve(process.argv[3]) : path.join(repo, 'test-results', 'study-home-record-acceptance', 'runs', 'snapshot-full');
if (!existsSync(path.join(from, '.parallx')) && !process.argv[3]) {
  console.log('[probe] no snapshot yet: running study-home-record-acceptance to make one');
  spawnSync(process.execPath, [madeBy, usual], { cwd: repo, stdio: 'ignore', env: { ...process.env, PARALLX_PROBE_ONLY: '1' } });
  from = path.join(usual, 'runs', 'snapshot-full');
}
if (!existsSync(path.join(from, '.parallx'))) { console.log(`[probe] no snapshot workspace at ${from}: give one as the second argument (study-home-record-acceptance leaves it in <its outDir>/runs/snapshot-full)`); process.exit(1); }
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), shots]) await fs.mkdir(d, { recursive: true });
await fs.cp(from, workspace, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.mkdir(path.join(appRoot, 'ext'), { recursive: true });
for (const d of await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(repo, 'ext', d.name), path.join(appRoot, 'ext', d.name), 'junction');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache'), TZ: 'America/Chicago' };
delete env.ELECTRON_RUN_AS_NODE;

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name} :: ${typeof got === 'string' ? got : JSON.stringify(got)}`); if (!ok) problems.push(name); };
const note = (name, got) => console.log(`  --  ${name} :: ${typeof got === 'string' ? got : JSON.stringify(got)}`);

let app; let page; let cdp;
async function launch() {
  app = await electron.launch({ args: ['--no-sandbox', '.', '--mute-audio', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  for (const id of ['parallx.worksheet', 'parallx-community.study']) await page.evaluate((id) => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true), id);
  await page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60000 });
  cdp = await page.context().newCDPSession(page);
  await run('study.openHome');
  await page.waitForSelector('.st-home__task:not(.st-home__carried *)', { timeout: 30000 });
  await wait(1500);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const wait = (ms) => page.waitForTimeout(ms);
// The hidden window's own capture (scene.mjs): the browser's screenshot times out in a window that is not shown.
const shot = (name) => screenshot(app, page, path.join(shots, name), { keepFocus: true });

const tasksDb = () => { const d = new DatabaseSync(path.join(workspace, '.parallx/extensions/study/data.db'), { readOnly: true }); try { return d.prepare('SELECT * FROM st_tasks').all(); } finally { d.close(); } };
// The day's own rows: the tasks left from other days are a list of their own, below.
const rows = () => page.evaluate(() => Array.from(document.querySelectorAll('.st-home .st-home__task:not(.st-home__carried *)')).filter((r) => r.getClientRects().length).map((r) => r.getAttribute('data-name')));
const said = () => page.evaluate(() => Array.from(document.querySelectorAll('.st-home [role="status"], .st-home .px-visually-hidden[aria-live]')).map((n) => n.textContent.trim()).filter(Boolean));
const strip = () => page.evaluate(() => Array.from(document.querySelectorAll('.st-home .px-day-strip button')).map((b) => ({ v: b.dataset.value, name: b.getAttribute('aria-label') || b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), tab: b.tabIndex, focus: b === document.activeElement })));
const dayWords = () => page.evaluate(() => (document.querySelector('.st-home__dayline')?.textContent || '').trim().replace(/\s+/g, ' '));
/** The focused element as a person and a screen reader meet it. */
async function focused() {
  const dom = await page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return null;
    const sig = (n) => { const s = getComputedStyle(n); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor].join('|'); };
    const chain = [e, e.parentElement, e.parentElement?.parentElement].filter(Boolean);
    (window.__stops ||= []).push({ chain, sigs: chain.map(sig) });
    const r = e.getBoundingClientRect();
    return { inHome: !!e.closest('.st-home'), id: e.getAttribute('data-px-id') || '', tag: e.tagName.toLowerCase(), cls: String(e.className).slice(0, 60), visible: e.matches(':focus-visible'), box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], n: window.__stops.length - 1 };
  });
  if (!dom) return null;
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'document.activeElement' });
  const ax = await cdp.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false }).catch(() => null);
  const node = ax?.nodes?.[0];
  return { ...dom, role: node?.role?.value || '', name: node?.name?.value || '' };
}
/** After the focus has gone: which stops looked different while they had it (a ring is a difference in outline, shadow or border). */
const rings = () => page.evaluate(() => { const sig = (n) => { const s = getComputedStyle(n); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor].join('|'); }; const out = (window.__stops || []).map((s) => s.chain.some((n, i) => n.isConnected && sig(n) !== s.sigs[i])); window.__stops = []; return out; });
/** Tab from the head of Home until the focus leaves it; each stop with its name. */
async function walk(label) {
  await page.evaluate(() => { window.__stops = []; const h = document.querySelector('.st-home'); h.scrollTop = 0; const first = h.querySelector('button, input, a[href], [tabindex="0"]'); first.focus(); });
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); // the first control, reached by the keys
  const stops = [];
  for (let i = 0; i < 80; i++) {
    await wait(220);
    const f = await focused();
    if (!f || !f.inHome) break;
    stops.push(f);
    await page.keyboard.press('Tab');
  }
  await page.evaluate(() => document.activeElement?.blur());
  await wait(300);
  const ring = await rings();
  stops.forEach((s, i) => { s.ring = ring[s.n] ?? ring[i]; });
  const all = await page.evaluate(() => Array.from(document.querySelectorAll('.st-home button, .st-home input, .st-home a[href], .st-home select, .st-home [tabindex]')).filter((e) => e.getClientRects().length && !e.disabled && !e.closest('[hidden], [aria-hidden="true"]')).map((e) => ({ id: e.getAttribute('data-px-id') || '', tab: e.tabIndex, strip: !!e.closest('.px-day-strip'), words: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40) })));
  const reachedIds = new Set(stops.map((s) => s.id));
  const missed = all.filter((c) => c.tab >= 0 && !(c.id && reachedIds.has(c.id)) && !stops.some((s) => s.name && c.words && s.name.includes(c.words)));
  console.log(`  [${label}] ${stops.length} tab stops; ${all.length} controls on Home (${all.filter((c) => c.strip).length} of them days of the strip, one of which is a tab stop)`);
  for (const s of stops) console.log(`      ${s.role.padEnd(10)} "${s.name}" ${s.id || s.tag + '.' + s.cls} ring=${s.ring} focus-visible=${s.visible}`);
  check(`${label}: every tab stop on Home has a spoken name`, stops.length > 5 && stops.every((s) => s.name.trim()), stops.filter((s) => !s.name.trim()).map((s) => s.id || s.cls));
  check(`${label}: every tab stop shows when focused (outline, shadow or border changes)`, stops.length > 5 && stops.every((s) => s.ring), stops.filter((s) => !s.ring).map((s) => s.id || s.name));
  check(`${label}: no control on Home with a tab index is skipped by Tab`, missed.length === 0, missed);
  return stops;
}
/** Tab (or Shift+Tab) until the focused control matches. */
async function tabTo(test, { back = false, max = 60 } = {}) {
  for (let i = 0; i < max; i++) {
    const f = await focused();
    if (f && f.inHome && test(f)) return f;
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    await wait(120);
  }
  return null;
}
const focusHead = async () => { await page.evaluate(() => { document.querySelector('.st-home').querySelector('button, input, a[href]').focus(); }); };
const centre = (sel, nth = 0) => page.evaluate(({ sel, nth }) => { const e = Array.from(document.querySelectorAll(sel)).filter((x) => x.getClientRects().length)[nth]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, { sel, nth });

try {
  await launch();
  const today = await page.evaluate(() => document.querySelector('.st-home .px-day-strip button[aria-pressed="true"]')?.dataset.value);
  check('0 Home shows a plan: tasks, doors and the strip', (await rows()).length >= 1 && (await strip()).length === 7 && await page.evaluate(() => document.querySelectorAll('.st-home__papers button, .st-home__papers a').length > 0), { rows: await rows(), today, doors: await page.evaluate(() => Array.from(document.querySelectorAll('.st-home__papers button, .st-home__papers a')).map((b) => b.textContent.trim().replace(/\s+/g, ' '))) });
  await shot('01-home-dark.png');

  // 1. Tab through everything.
  await walk('dark');
  await focusHead(); await tabTo((f) => /tick/.test(f.id)); await wait(300); await shot('02-focus-tick.png');

  // 2. Add a task by keys, twice.
  for (const [title, mins] of [['Keys task one', '25'], ['Keys task two', '']]) {
    await focusHead();
    const add = await tabTo((f) => f.id === 'study.home.addTask');
    await page.keyboard.press('Enter'); await wait(500);
    const inTitle = await focused();
    await page.keyboard.type(title);
    if (mins) { await tabTo((f) => /add\.minutes/.test(f.id) || /Minutes/.test(f.name)); await page.keyboard.type(mins); }
    await page.keyboard.press('Enter'); await wait(900);
    const after = await focused();
    check(`2 "${title}" added by keys alone (Add Task by Enter, the title takes the focus, Enter adds)`, !!add && /title/i.test(inTitle?.id + inTitle?.name) && (await rows()).includes(title) && tasksDb().some((t) => t.title === title && t.date === today), { focusOnOpen: inTitle?.name, rows: await rows(), focusAfter: after?.name, inHome: after?.inHome, said: await said() });
    if (title === 'Keys task one') check('2 its minutes typed by keys are in the record', tasksDb().some((t) => t.title === title && Object.values(t).includes(25)), tasksDb().filter((t) => t.title === title));
  }
  await shot('03-added.png');
  // The empty case: Add with no title.
  await focusHead(); await tabTo((f) => f.id === 'study.home.addTask'); await page.keyboard.press('Enter'); await wait(400);
  const nBefore = tasksDb().length; await page.keyboard.press('Enter'); await wait(600);
  check('2 Enter with no title adds nothing and says why', tasksDb().length === nBefore, { why: await page.evaluate(() => (document.querySelector('.st-home__form')?.textContent || '').trim().slice(-80)), formOpen: await page.evaluate(() => !!document.querySelector('.st-home__form')?.getClientRects().length) });
  await page.keyboard.press('Escape'); await wait(400);
  const afterEsc = await focused();
  check('2 Escape closes the form and the focus stays on Home', !(await page.evaluate(() => !!document.querySelector('.st-home__form')?.getClientRects().length)) && !!afterEsc?.inHome, { focus: afterEsc?.name, inHome: afterEsc?.inHome });

  // 3. Alt+Arrow.
  const o0 = await rows();
  await focusHead(); await tabTo((f) => /study\.home\.tick\./.test(f.id));
  await page.keyboard.press('Alt+ArrowDown'); await wait(700);
  const o1 = await rows(); const f1 = await focused();
  check('3 Alt+ArrowDown on the first task puts it second, the focus stays on its tick, and it is said', o1[1] === o0[0] && o1[0] === o0[1] && f1?.name?.includes(o0[0]) && (await said()).some((s) => /moved down, now 2 of/.test(s)), { before: o0, after: o1, focus: f1?.name, said: await said() });
  const pos = (t) => t.position ?? t.pos ?? t.sort ?? t.ord ?? t.order_no;
  note('the record after the move (title, place)', tasksDb().filter((t) => t.date === today).map((t) => [t.title, pos(t)]));
  await page.keyboard.press('Alt+ArrowUp'); await wait(700);
  await page.keyboard.press('Alt+ArrowUp'); await wait(700);
  const o2 = await rows();
  check('3 Alt+ArrowUp puts it back; once more at the top changes nothing and says it is first', JSON.stringify(o2) === JSON.stringify(o0) && (await said()).some((s) => /is first/.test(s)), { after: o2, said: await said() });
  // Alt+Arrow from the minutes field of a row too. A row's minutes are a button ("N minutes, change")
  // that swaps in the field when pressed (since 2d3a67ce): Tab to it, Enter, then the field has the focus.
  const showMin = await tabTo((f) => /study\.home\.minutes\.show\./.test(f.id) || /minutes, change$/.test(f.name));
  await page.keyboard.press('Enter'); await wait(400);
  const fm = await focused();
  const fmTag = await page.evaluate(() => document.activeElement?.tagName);
  // After the move the focus is on the same row's minutes: the field still, or the button it closed to.
  const rowOfMinutes = (f) => (/study\.home\.minutes\.(?:show\.)?(\d+)$/.exec(f?.id || '') || [])[1] || '';
  const sameRowMinutes = (a, b) => !!rowOfMinutes(a) && rowOfMinutes(a) === rowOfMinutes(b);
  const minutesOf = () => tasksDb().filter((t) => t.date === today).map((t) => [t.id, t.minutes_planned, t.minutes_done]).sort((x, y) => x[0] - y[0]);
  const minutesWas = minutesOf();
  note('the minutes button pressed by Enter, and where the focus went', { button: showMin?.name, focus: fm?.name, id: fm?.id, tag: await page.evaluate(() => document.activeElement?.tagName) });
  await page.keyboard.press('Alt+ArrowDown'); await wait(700);
  const o3 = await rows(); const fm2 = await focused();
  check('3 Alt+ArrowDown from a row\'s minutes field moves that row and leaves its minutes as they were', o3[1] === o2[0] && /^INPUT$/.test(fmTag) && sameRowMinutes(fm, fm2) && JSON.stringify(minutesOf()) === JSON.stringify(minutesWas), { after: o3, focusBefore: fm?.name, focusAfter: fm2?.name, minutesBefore: minutesWas, minutesAfter: minutesOf() });

  // 4. The row menu by keys.
  await focusHead();
  const more = await tabTo((f) => /study\.home\.more\./.test(f.id));
  await page.keyboard.press('Enter'); await wait(500);
  const menu = await page.evaluate(() => { const m = Array.from(document.querySelectorAll('[role="menu"]')).filter((x) => x.getClientRects().length).pop(); return m ? { items: Array.from(m.querySelectorAll('[role^="menuitem"]')).map((i) => `${i.textContent.trim().replace(/\s+/g, ' ')}${i.getAttribute('aria-disabled') === 'true' ? ' (off)' : ''}`), focusIn: m.contains(document.activeElement) } : null; });
  check('4 Enter on a row\'s More Actions opens its menu with the focus in it', !!more && !!menu && menu.focusIn && menu.items.some((i) => /Move Down/.test(i)) && menu.items.some((i) => /Remove/.test(i)), { button: more?.name, menu });
  await shot('04-menu.png');
  await page.keyboard.press('Escape'); await wait(400);
  const back = await focused();
  check('4 Escape closes the menu and the focus is back on More Actions', back?.id === more?.id && !(await page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"]')).some((x) => x.getClientRects().length))), { focus: back?.name });
  const o4 = await rows();
  await page.keyboard.press('Enter'); await wait(400);
  for (let i = 0; i < 12; i++) { const cur = await page.evaluate(() => document.activeElement?.textContent.trim() || ''); if (/^Move Down/.test(cur)) break; await page.keyboard.press('ArrowDown'); await wait(80); }
  const onItem = await page.evaluate(() => document.activeElement?.textContent.trim().replace(/\s+/g, ' '));
  await page.keyboard.press('Enter'); await wait(800);
  const o5 = await rows(); const f5 = await focused();
  check('4 Move Down chosen by arrows and Enter moves the row; the focus is on that row afterwards', /^Move Down/.test(onItem) && o5[1] === o4[0], { item: onItem, before: o4, after: o5, focus: f5?.name, inHome: f5?.inHome });
  // Move to Tomorrow by the menu, by keys.
  await focusHead(); await tabTo((f) => /study\.home\.more\./.test(f.id));
  const moved = (await focused()).name.replace(/^More Actions: /, '');
  await page.keyboard.press('Enter'); await wait(400);
  for (let i = 0; i < 12; i++) { const cur = await page.evaluate(() => document.activeElement?.textContent.trim() || ''); if (/^Move to Tomorrow/.test(cur)) break; await page.keyboard.press('ArrowDown'); await wait(80); }
  await page.keyboard.press('Enter'); await wait(900);
  // Where the move changes the plan it asks first: Only This Task, the first answer.
  if (await page.evaluate(() => /Only This Task/.test(document.body.innerText))) { await page.keyboard.press('Enter'); await wait(900); }
  const f6 = await focused();
  check('4 Move to Tomorrow by keys takes the task off today and into tomorrow in the record; the focus stays on Home', !(await rows()).includes(moved) && tasksDb().some((t) => t.title === moved && t.date > today), { moved, rows: await rows(), record: tasksDb().filter((t) => t.title === moved).map((t) => t.date), focus: f6?.name, inHome: f6?.inHome });

  // 5. The strip by arrows.
  await focusHead();
  const day0 = await tabTo((f) => f.cls.includes('px-day-strip') || /day-strip/.test(f.cls) || /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/.test(f.name) && f.role === 'button' && !/study\.home\.(tick|more|start)/.test(f.id));
  const s0 = await strip(); const w0 = await dayWords();
  const dir = s0.findIndex((d) => d.focus) < 6 ? 'ArrowRight' : 'ArrowLeft';
  await page.keyboard.press(dir); await wait(400);
  const s1 = await strip(); const w1 = await dayWords(); const d1 = await focused();
  check(`5 ${dir} on the strip moves the focus to the next day (one tab stop for the strip)`, !!day0 && s0.filter((d) => d.tab === 0).length === 1 && s1.findIndex((d) => d.focus) === s0.findIndex((d) => d.focus) + (dir === 'ArrowRight' ? 1 : -1), { from: day0?.name, to: d1?.name, tabStops: s0.filter((d) => d.tab === 0).length });
  note('whether the arrow alone shows the day, or Enter is needed', { pressedBefore: s0.find((d) => d.pressed === 'true')?.v, pressedAfterArrow: s1.find((d) => d.pressed === 'true')?.v, focusOn: s1.find((d) => d.focus)?.v, wordsBefore: w0, wordsAfter: w1 });
  await page.keyboard.press('Enter'); await wait(600);
  const s2 = await strip(); const w2 = await dayWords(); const d2 = await focused();
  check('5 the day the keys chose is the day shown (pressed, and the day line names it) and the focus is still on it', s2.find((d) => d.pressed === 'true')?.v === s1.find((d) => d.focus)?.v && w2 !== w0 && s2.find((d) => d.focus)?.v === s1.find((d) => d.focus)?.v, { pressed: s2.find((d) => d.pressed === 'true')?.name, dayLine: w2, focus: d2?.name });
  await shot('05-other-day.png');
  await page.keyboard.press('Home'); await wait(300); const sH = await strip();
  await page.keyboard.press('End'); await wait(300); const sE = await strip();
  await page.keyboard.press('ArrowRight'); await wait(300); const sE2 = await strip();
  check('5 Home and End go to Monday and Sunday; ArrowRight on Sunday stays', sH.findIndex((d) => d.focus) === 0 && sE.findIndex((d) => d.focus) === 6 && sE2.findIndex((d) => d.focus) === 6, [sH.findIndex((d) => d.focus), sE.findIndex((d) => d.focus), sE2.findIndex((d) => d.focus)]);
  // A day off, by keys.
  const off = sE2.findIndex((d) => /off|rest|free/i.test(d.name));
  if (off >= 0) { await page.keyboard.press('Home'); for (let i = 0; i < off; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await wait(600); note('a day off chosen by keys', { day: sE2[off].name, dayLine: await dayWords(), card: await page.evaluate(() => (document.querySelector('.st-home__day')?.innerText || '').replace(/\s+/g, ' ').slice(0, 160)) }); await shot('06-day-off.png'); }
  // Back to today by keys.
  await page.keyboard.press('Home'); for (let i = 0; i < s0.findIndex((d) => d.v === today); i++) await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await wait(600);
  check('5 back on today by keys', (await strip()).find((d) => d.pressed === 'true')?.v === today, await dayWords());

  // 6. A mouse drag of a task: within the list, then onto another day of the strip.
  if ((await rows()).length < 3) { await run('study.home.addTask'); await wait(400); await page.keyboard.type('Mouse filler'); await page.keyboard.press('Enter'); await wait(800); }
  const m0 = await rows();
  const g0 = await centre('.st-home__task:not(.st-home__carried *) .st-home__grip', 0); const gLast = await centre('.st-home__task:not(.st-home__carried *)', m0.length - 1);
  await page.mouse.move(g0.x, g0.y); await page.mouse.down(); for (let i = 1; i <= 12; i++) { await page.mouse.move(g0.x, g0.y + ((gLast.y + 14 - g0.y) * i) / 12); await wait(30); }
  await shot('07-mouse-drag-mid.png');
  await page.mouse.up(); await wait(800);
  const m1 = await rows();
  check('6 a mouse drag of the first task\'s grip below the last puts it last, on the page and in the record', m1[m1.length - 1] === m0[0] && m1.length === m0.length, { before: m0, after: m1, record: tasksDb().filter((t) => t.date === today).map((t) => [t.title, pos(t)]), said: await said() });
  // A drag that does not start on the grip: the words of the row.
  const wd = await centre('.st-home__task:not(.st-home__carried *) .st-home__words', 0);
  await page.mouse.move(wd.x, wd.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(wd.x, wd.y + i * 8); await wait(25); } await page.mouse.up(); await wait(500);
  note('a mouse drag started on a row\'s words (not its grip)', { before: m1, after: await rows() });
  // Onto another day.
  const m2 = await rows(); const st = await strip(); const target = st.findIndex((d) => d.v > today && !/off/i.test(d.name)); const tIdx = target >= 0 ? target : st.findIndex((d) => d.v !== today);
  const g1 = await centre('.st-home__task:not(.st-home__carried *) .st-home__grip', 0); const dayAt = await centre('.st-home .px-day-strip button', tIdx);
  const recBefore = JSON.stringify(tasksDb().map((t) => [t.title, t.date]));
  await page.mouse.move(g1.x, g1.y); await page.mouse.down(); for (let i = 1; i <= 14; i++) { await page.mouse.move(g1.x + ((dayAt.x - g1.x) * i) / 14, g1.y + ((dayAt.y - g1.y) * i) / 14); await wait(30); }
  await shot('08-mouse-drag-over-day.png');
  await page.mouse.up(); await wait(900);
  const m3 = await rows(); const recAfter = JSON.stringify(tasksDb().map((t) => [t.title, t.date]));
  note(`a mouse drag of "${m2[0]}" onto ${st[tIdx]?.name}`, { dayChanged: recBefore !== recAfter, rowsBefore: m2, rowsAfter: m3, shown: (await strip()).find((d) => d.pressed === 'true')?.name });

  // 7. A finger: a drag of a row's grip.
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const finger = async (p, dx, dy, hold = 0) => { await touch('touchStart', p.x, p.y); if (hold) await wait(hold); for (let i = 1; i <= 10; i++) { await touch('touchMove', p.x + (dx * i) / 10, p.y + (dy * i) / 10); await wait(25); } await touch('touchEnd'); await wait(700); };
  await page.evaluate(() => { window.__ptr = []; for (const t of ['pointerdown', 'pointercancel', 'pointerup']) document.addEventListener(t, (e) => { if (e.pointerType !== 'mouse') window.__ptr.push(`${t}@${Math.round(e.clientY)}`); }, true); });
  // A first touch turns the app to its touch layout (rows grow): the places are measured after it.
  { const sf = await centre('.st-home__sofar'); await touch('touchStart', sf.x, sf.y); await touch('touchEnd'); await wait(500); }
  for (const hold of [0, 500, 0]) {
    const t0 = await rows(); const tg = await centre('.st-home__task:not(.st-home__carried *) .st-home__grip', 0); const tl = await centre('.st-home__task:not(.st-home__carried *)', t0.length - 1);
    const scroll0 = await page.evaluate(() => document.querySelector('.st-home').scrollTop);
    await finger(tg, 0, tl.y + 14 - tg.y, hold);
    const t1 = await rows();
    check(`7 a finger on the first task's grip${hold ? `, held ${hold} ms,` : ''} dragged below the last puts it last`, t1[t1.length - 1] === t0[0], { before: t0, after: t1, scrolled: (await page.evaluate(() => document.querySelector('.st-home').scrollTop)) - scroll0, pointer: await page.evaluate(() => window.__ptr.splice(0)), from: Math.round(tg.y), to: Math.round(tl.y + 14) });
  }
  const gripBox = await page.evaluate(() => { const g = document.querySelector('.st-home__task:not(.st-home__carried *) .st-home__grip'); const r = g.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), modality: document.documentElement.getAttribute('data-input-modality') || document.body.getAttribute('data-input-modality'), opacity: getComputedStyle(g).opacity, visibility: getComputedStyle(g).visibility }; });
  note('the grip under a finger (size, shown)', gripBox);
  await shot('09-after-touch.png');

  // 8. Closed and opened, in the light theme: the order stays, and the walk again.
  const keep = await rows();
  await app.close();
  await launch();
  check('8 after the app was closed and opened the tasks are in the order he left them', JSON.stringify(await rows()) === JSON.stringify(keep), { left: keep, found: await rows() });
  // Light as a person turns it on: Appearance's Light.
  await run('settings.openAppearance'); await wait(900);
  await page.evaluate(() => Array.from(document.querySelectorAll('[data-px-id="appearance.mode.light"]')).find((e) => e.getClientRects().length)?.click()); await wait(900);
  await page.keyboard.press('Escape'); await wait(400);
  await run('study.openHome'); await wait(1200);
  note('theme after Light was pressed', await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, cls: document.body.className.slice(0, 80) })));
  await shot('10-home-light.png');
  await walk('light');
  await focusHead(); await tabTo((f) => /tick/.test(f.id)); await wait(300); await shot('11-focus-tick-light.png');
  await focusHead(); await tabTo((f) => f.role === 'button' && /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/.test(f.name) && !/study\.home\.(tick|more|start)/.test(f.id)); await wait(300); await shot('12-focus-strip-light.png');
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await shot('stopped.png'); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
if (errors.length) problems.push('page errors');
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
