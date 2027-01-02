// study-faults-acceptance.mjs: five shipped faults of the Study tool (Replan… with nothing to move, paused time, reading counted twice, Stop on notes, Start's tooltip).
// @acceptance: written from the request before the build. The builder does not edit this file.
//
// Boots the built app hidden on a new workspace with a seeded subject, does what a person
// would do, and reads the result back (the screen, the focus, Study's work log).
// Time passes on the page's clock, moved by the probe; "a key" is Shift.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-faults-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
await fs.rm(path.join(root, 'app'), { recursive: true, force: true });
await fs.rm(path.join(root, 'workspace'), { recursive: true, force: true });
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(appRoot, 'ext'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
for (const d of await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(repo, 'ext', d.name), path.join(appRoot, 'ext', d.name), 'junction');
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const ZONE = 'America/Chicago';
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache'), TZ: ZONE };
delete env.ELECTRON_RUN_AS_NODE;
// Hidden is the default in test mode (electron/main.cjs). Never set PARALLX_SHOW_WINDOW without his word.

const problems = [];
const errors = [];
const GUARDS = [];
const check = (name, ok, got, guard = false) => { if (guard) GUARDS.push(name); console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${guard ? ' (guard)' : ''} :: ${JSON.stringify(got)}`); if (!ok) problems.push(name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { let v = null; try { v = await fn(); } catch { v = null; } if (v) return v; if (Date.now() >= end) return null; await sleep(step); } }
const must = (v, what) => { if (!v) throw new Error(`could not find ${what}`); return v; };

// ── What is seeded ──────────────────────────────────────────────────────────
const DAY = 86400000;
const T = (() => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; })();
const addDays = (s, n) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) + n * DAY).toISOString().slice(0, 10);
const STUDY = 'parallx-community.study';
const GUIDES = { mack: 'Guides/Mack Guide.pdf', venter: 'Guides/Venter Guide.pdf', shared: 'Guides/Brosius and Clark Guide.pdf' };
const PAPERS = ['Mack (1994)', 'Venter (1998)', 'Brosius (1993)', 'Clark (2003)'];
// paper: index into PAPERS, or -1 for a task with no paper.
const TASK = {
  mack: { title: 'Read Mack (1994), pages 1 to 6', kind: 'read', paper: 0, from: 1, to: 6, minutes: 30 },
  venter: { title: 'Read Venter (1998), pages 1 to 6', kind: 'read', paper: -1, from: 1, to: 6, minutes: 10 },
  clark: { title: 'Read Clark (2003), pages 1 to 6', kind: 'read', paper: 3, from: 1, to: 6, minutes: 30 },
  notes: { title: 'Notes on Mack (1994)', kind: 'notes', paper: 0, from: 0, to: 0, minutes: 20 },
};
const TITLES = Object.values(TASK).map((t) => t.title);

function makePdf(n, title) {
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  for (let i = 0; i < n; i++) {
    const s = `BT /F1 16 Tf 72 720 Td (${title}, page ${i + 1} of ${n}) Tj ET`;
    objs[4 + 2 * i] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`;
    objs[5 + 2 * i] = `<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}\nendstream`;
  }
  let out = '%PDF-1.4\n';
  const offs = [];
  for (let k = 1; k < objs.length; k++) { offs[k] = Buffer.byteLength(out); out += `${k} 0 obj\n${objs[k]}\nendobj\n`; }
  const xref = Buffer.byteLength(out);
  return `${out}xref\n0 ${objs.length}\n0000000000 65535 f \n${offs.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}
for (const rel of Object.values(GUIDES)) { await fs.mkdir(path.dirname(path.join(workspace, rel)), { recursive: true }); await fs.writeFile(path.join(workspace, rel), makePdf(12, path.basename(rel, '.pdf'))); }

const coreFile = path.join(workspace, '.parallx/data.db');
const studyFile = path.join(workspace, '.parallx/extensions/study/data.db');
function rows(file, sql, params = []) { if (!existsSync(file)) return null; const d = new DatabaseSync(file, { readOnly: true }); try { return d.prepare(sql).all(...params); } catch { return null; } finally { d.close(); } }
let seed = null;
function seedRecord() {
  const c = new DatabaseSync(coreFile);
  const d = new DatabaseSync(studyFile);
  try {
    const now = Date.now();
    const notesPage = globalThis.crypto.randomUUID();
    c.prepare('INSERT INTO pages (id, parent_id, title, content, content_schema_version, sort_order, font_family) VALUES (?, NULL, ?, ?, 2, 1, ?)').run(notesPage, 'Mack (1994) notes', JSON.stringify({ schemaVersion: 2, doc: { type: 'doc', content: [{ type: 'paragraph' }] } }), 'default');
    const sid = Number(d.prepare('INSERT INTO st_subjects (name, created_at, imported_at, questions_at) VALUES (?, ?, ?, ?)').run('CAS Exam 7 (2027)', now - 9 * DAY, now, now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`subject:${sid}`, now);
    const pid = PAPERS.map((name, i) => Number(d.prepare('INSERT INTO st_papers (subject_id, name, section, ord, guide_pages, notes_page_id, created_at) VALUES (?, ?, ?, ?, 12, ?, ?)').run(sid, name, 'Reserving', i + 1, i === 0 ? notesPage : '', now).lastInsertRowid));
    const file = d.prepare("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, page_reached, ord) VALUES (?, ?, 'guide', ?, '', ?, 12, 0, 1)");
    // One guide shared by Brosius and Clark.
    [GUIDES.mack, GUIDES.venter, GUIDES.shared, GUIDES.shared].forEach((rel, i) => file.run(sid, pid[i], rel, path.basename(rel, '.pdf')));
    const start = addDays(T, -7);
    const exam = addDays(T, 45);
    const planId = Number(d.prepare('INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at) VALUES (?, ?, ?, ?, ?, 14, ?, ?, ?)').run(sid, 'Spring Block', now - 8 * DAY, start, exam, JSON.stringify({ Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 }), JSON.stringify(pid), now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`plan:${planId}`, now);
    const phase = Number(d.prepare("INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, 'First Pass', 'read', ?, ?, 0, 1)").run(planId, start, addDays(exam, -1)).lastInsertRowid);
    const ins = d.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, 0, '', ?, 'study', 0, ?, ?)");
    const tid = {};
    let ord = 0;
    for (const [k, t] of Object.entries(TASK)) tid[k] = Number(ins.run(planId, T, t.paper < 0 ? 0 : pid[t.paper], t.kind, t.title, t.from, t.to, t.minutes, ++ord, phase, now).lastInsertRowid);
    seed = { sid, pid, planId, tid };
  } finally { c.close(); d.close(); }
}
/** The minutes Study's work log holds today: the whole day's, or one paper's. */
const logged = (paperId = null) => (rows(studyFile, `SELECT minutes FROM st_work_log WHERE subject_id = ? AND day = ?${paperId === null ? '' : ' AND paper_id = ?'}`, paperId === null ? [seed.sid, T] : [seed.sid, T, paperId]) || []).reduce((a, r) => a + (Number(r.minutes) || 0), 0);
/** The log once it has stopped changing for 2 s. */
async function settled(paperId = null) { let last = logged(paperId); let same = 0; for (let i = 0; i < 40 && same < 4; i++) { await sleep(500); const v = logged(paperId); same = v === last ? same + 1 : 0; last = v; } return last; }
const taskRow = (id) => (rows(studyFile, 'SELECT done_at, minutes_done FROM st_tasks WHERE id = ?', [id]) || [])[0] || null;

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  const on = await page.evaluate(async (id) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true); return true; } catch (e) { return String(e); } }, STUDY);
  if (on !== true) throw new Error(`Study could not be turned on: ${on}`);
  await page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
    const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
    const name = (n) => norm(n.getAttribute('aria-label')) || norm(n.textContent) || norm(n.getAttribute('title'));
    const centre = (n) => { n.scrollIntoView({ block: 'nearest' }); const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const buttons = () => Array.from(document.querySelectorAll('button, [role="button"]')).filter(shown);
    const dialog = () => Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).filter(shown).pop() || null;
    window.__sf = {
      text: () => norm((Array.from(document.querySelectorAll('.editor-pane-container')).find(shown) || document.body).innerText),
      /** A visible button whose name starts with `word`, outside any dialog: { x, y, title }. */
      button(word) { const b = buttons().find((n) => !n.closest('[role="dialog"]') && name(n).toLowerCase().startsWith(word.toLowerCase())); return b ? { ...centre(b), title: b.getAttribute('title') || '', name: name(b) } : null; },
      /** The More Actions… of the page in front (its header's). */
      headerMore() { const b = Array.from(document.querySelectorAll('.px-page-header__actions button, .st-home__side button')).filter(shown).find((n) => /^More Actions/.test(name(n))); return b ? centre(b) : null; },
      /** A visible menu item whose words start with `word`: { x, y }. */
      menuItem(word) { const m = Array.from(document.querySelectorAll('[role="menuitem"]')).filter(shown).find((n) => name(n).toLowerCase().startsWith(word.toLowerCase())); return m ? centre(m) : null; },
      /** Start in the row of Home that holds `title` and none of the other `titles`. */
      startOf(title, titles) {
        for (const n of buttons()) {
          if (!/^start\b/i.test(name(n))) continue;
          for (let a = n.parentElement; a && a !== document.body; a = a.parentElement) {
            const has = titles.filter((x) => norm(a.textContent).includes(x));
            if (has.length === 1 && has[0] === title) return { ...centre(n), title: n.getAttribute('title') || '', described: norm(document.getElementById(n.getAttribute('aria-describedby') || '')?.textContent) };
            if (has.length) break;
          }
        }
        return null;
      },
      /** The tick of the task named `title` on Home: { x, y, pressed }. */
      tick(title) { const b = buttons().find((n) => n.hasAttribute('aria-pressed') && name(n).startsWith(title)); return b ? { ...centre(b), pressed: b.getAttribute('aria-pressed') === 'true' } : null; },
      /** The session's bar: the timer in seconds and the names of the buttons beside it; null when none shows. */
      bar() {
        const t = Array.from(document.querySelectorAll('[role="timer"]')).find(shown);
        if (!t) return null;
        const m = norm(t.textContent).match(/(\d+):(\d{2})(?::(\d{2}))?/);
        const around = Array.from(t.parentElement.querySelectorAll('button')).filter(shown).map(name);
        return { seconds: m ? (m[3] !== undefined ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2]) : null, words: norm(t.parentElement.textContent), buttons: around };
      },
      barButton(word) { const t = Array.from(document.querySelectorAll('[role="timer"]')).find(shown); const b = t && Array.from(t.parentElement.querySelectorAll('button')).filter(shown).find((n) => name(n).toLowerCase().startsWith(word.toLowerCase())); return b ? centre(b) : null; },
      tabs: () => Array.from(document.querySelectorAll('.editor-group .ui-tab')).filter(shown).map((t) => { const c = t.querySelector('.ui-tab-close'); return { label: norm(t.querySelector('.ui-tab-label')?.textContent), ...centre(t), close: c ? centre(c) : null }; }),
      /** The dialog on screen and where the focus is. */
      dialog() { const d = dialog(); const a = document.activeElement; return { open: !!d, text: d ? norm(d.innerText) : '', controls: d ? Array.from(d.querySelectorAll('button, [role="button"], input, [tabindex="0"]')).filter(shown).map(name) : [], focus: a && a !== document.body ? name(a) : '', focusInside: !!d && d.contains(a) }; },
    };
  });
}
const run = (id, ...args) => page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args });
const sf = (fn, ...args) => page.evaluate(({ fn, args }) => window.__sf[fn](...args), { fn, args });
const click = (pt) => page.mouse.click(pt.x, pt.y);
/** A screenshot with the page's clock installed: a few frames are let through. */
async function shot(name) { const p = page.screenshot({ path: path.join(shots, `${name}.png`), timeout: 10000 }).catch(() => null); for (let i = 0; i < 5; i++) { await page.clock.runFor(20).catch(() => {}); await sleep(100); } return p; }
/** `n` minutes on the page's clock, a key after each. */
async function minutes(n) { for (let i = 0; i < n; i++) { await page.clock.runFor(60000); await page.keyboard.press('Shift'); await sleep(60); } await sleep(300); }
async function home() { await run('study.openHome'); return must(await until(async () => { const t = await sf('text'); return TITLES.every((x) => t.includes(x)) ? t : null; }, 15000), 'Home listing today\'s tasks'); }
async function start(key) {
  await home();
  await click(must(await sf('startOf', TASK[key].title, TITLES), `Start on "${TASK[key].title}"`));
  return until(() => sf('bar'), 10000);
}
async function pressBar(word) { await click(must(await sf('barButton', word), `${word} on the bar`)); await sleep(400); }
async function closeTab(re) { const t = (await sf('tabs')).find((x) => re.test(x.label)); if (t?.close) { await click(t.close); await sleep(600); } return !!t; }
/** A step that stops fails its own checks, not the whole run. */
async function step(names, fn) { try { await fn(); } catch (err) { const why = String(err?.message ?? err).split('\n')[0].slice(0, 200); for (const n of names) if (!problems.includes(n) && !done.has(n)) check(n, false, `stopped: ${why}`); } }
const done = new Set();
const ck = (name, ok, got, guard) => { done.add(name); check(name, ok, got, guard); };

try {
  await launch(); // each tool makes its tables
  must(await until(() => (rows(studyFile, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'st_tasks'") || [])[0]?.n === 1, 30000, 250), 'Study\'s record');
  await sleep(1500);
  await app.close();
  seedRecord();
  await launch();
  const time = await page.evaluate(() => { const n = new Date(); return Math.min(n.getTime(), new Date(n.getFullYear(), n.getMonth(), n.getDate(), 20, 0, 0).getTime()); });
  await page.clock.install({ time });

  // 5. The Start button's tooltip.
  await step(['T1 Start\'s tooltip says it starts a session, not "Open what … works on"'], async () => {
    await home();
    const b = must(await sf('startOf', TASK.mack.title, TITLES), 'Start on Mack\'s reading');
    const tip = `${b.title} ${b.described}`.trim();
    ck('T1 Start\'s tooltip says it starts a session, not "Open what … works on"', !!tip && !/open what/i.test(tip) && /session|timer/i.test(tip), tip);
  });

  // 2. Paused time: nothing is added, whatever is pressed (twice, and after another tab).
  await step(['P1 the bar\'s timer stands still over seven paused minutes of keys', 'P2 Mack\'s logged time is the two minutes counted, not the paused seven'], async () => {
    must(await start('mack'), 'the bar over Mack\'s guide');
    await minutes(2);
    const before = (await sf('bar')).seconds;
    await pressBar('Pause');
    await minutes(3);
    await shot('bar-paused');
    const pdfTab = must((await sf('tabs')).find((t) => /Mack Guide/.test(t.label)), 'the guide\'s tab');
    await click(must((await sf('tabs')).find((t) => !/Mack Guide/.test(t.label)), 'another tab'));
    await sleep(500);
    await click(pdfTab);
    await sleep(500);
    await minutes(2);
    await pressBar('Resume');
    await pressBar('Pause');
    await minutes(2);
    const after = (await sf('bar')).seconds;
    ck('P1 the bar\'s timer stands still over seven paused minutes of keys', before >= 90 && before <= 150 && after - before <= 10, { before, after }, true);
    await pressBar('Stop');
    await closeTab(/Mack Guide/);
    const m = await settled(seed.pid[0]);
    ck('P2 Mack\'s logged time is the two minutes counted, not the paused seven', m >= 1 && m <= before / 60 + 1.2, { loggedMinutes: m, timerMinutes: before / 60 });
  });

  // 3. A reading is counted once in the day's time: a task with no paper, and a guide two papers share.
  const D1 = 'D1 a Read task with no paper: four minutes in its guide, then its tick (10 min), make the day 10 minutes more, not 14';
  await step([D1], async () => {
    const day0 = await settled();
    await run('file.openFile', path.join(workspace, GUIDES.venter));
    must(await until(async () => (await sf('tabs')).some((t) => /Venter Guide/.test(t.label)), 10000), 'Venter\'s guide open');
    await sleep(1500);
    await minutes(4);
    await closeTab(/Venter Guide/);
    const read = (await settled()) - day0;
    await home();
    await click(must(await sf('tick', TASK.venter.title), 'the tick of the task with no paper'));
    const t = must(await until(() => { const r = taskRow(seed.tid.venter); return r && Number(r.done_at) > 0 ? r : null; }, 6000), 'the task ticked in the record');
    const added = (await settled()) - day0;
    ck(D1, read >= 3 && read <= 5 && Number(t.minutes_done) === 10 && added >= 9.4 && added <= 11, { readingLogged: read, minutesDone: Number(t.minutes_done), addedToTheDay: added });
  });
  const D2 = 'D2 a guide shared by two papers: Done after three minutes adds them to the day once';
  await step([D2], async () => {
    const day0 = await settled();
    must(await start('clark'), 'the bar over the shared guide');
    await minutes(3);
    const timer = (await sf('bar')).seconds;
    await pressBar('Done');
    // Short of its last page, Done asks; all of it was read.
    await sleep(600); await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => /^All Read$/.test(b.textContent.trim()))?.click());
    const t = must(await until(() => { const r = taskRow(seed.tid.clark); return r && Number(r.done_at) > 0 ? r : null; }, 6000), 'the task ticked in the record');
    await closeTab(/Brosius and Clark/);
    const added = (await settled()) - day0;
    const took = Number(t.minutes_done);
    ck(D2, took >= 2 && took <= 4 && added >= took - 0.6 && added <= took + 1, { minutesDone: took, timerSeconds: timer, addedToTheDay: added });
  });

  // 4. Stop on a notes task logs the time spent.
  await step(['N1 Start on a notes task puts the bar over the notes page', 'N2 Stop after three minutes on notes logs them on Mack today'], async () => {
    const day0 = await settled();
    const mack0 = logged(seed.pid[0]);
    const bar = await start('notes');
    ck('N1 Start on a notes task puts the bar over the notes page', !!bar && /Notes on Mack/.test(bar.words), bar, true);
    must(bar, 'the bar over the notes page');
    await minutes(3);
    await pressBar('Stop');
    await sleep(500);
    const added = (await settled()) - day0;
    const onMack = logged(seed.pid[0]) - mack0;
    ck('N2 Stop after three minutes on notes logs them on Mack today', added >= 2 && added <= 4.2 && onMack >= 2 && onMack <= 4.2 && !(await sf('bar')), { addedToTheDay: added, addedOnMack: onMack });
  });

  // 1. Replan… with nothing to move: a modal he can always leave, focus back where it came from. It is in Plan's More Actions since 31 December 2026.
  const R = ['R1 Replan… with nothing to move opens a dialog whose one control is Close', 'R2 Tab and Shift+Tab stay inside the dialog', 'R3 Escape closes it and focus is back on Plan\'s More Actions…, where Replan… is', 'R4 opened again by the keys, Enter on Close closes it and focus is back on More Actions…', 'R5 opened a third time, Space on Close closes it and focus is back on More Actions…'];
  await step(R, async () => {
    await run('study.openPlan', { planId: seed.planId });
    await click(must(await until(() => sf('headerMore'), 15000), 'More Actions… on Plan'));
    await click(must(await until(() => sf('menuItem', 'Replan…'), 5000), 'Replan… in Plan\'s More Actions…'));
    const open = () => until(async () => { const d = await sf('dialog'); return d.open && d.focusInside ? d : null; }, 5000);
    const closed = async () => { const gone = await until(async () => !(await sf('dialog')).open, 3000); await sleep(300); const d = await sf('dialog'); return { closed: !!gone, focus: d.focus }; };
    const back = (r) => r.closed && /^More Actions/.test(r.focus);
    const toClose = async () => { for (let i = 0; i < 4 && !/^Close/.test((await sf('dialog')).focus); i++) await page.keyboard.press('Tab'); return (await sf('dialog')).focus; };
    let d = must(await open(), 'the Replan dialog with the focus in it');
    await shot('replan-nothing');
    ck(R[0], /nothing to move/i.test(d.text) && d.controls.length === 1 && /^Close/.test(d.controls[0]), d, true);
    const walk = [];
    for (const key of ['Tab', 'Tab', 'Shift+Tab']) { await page.keyboard.press(key); const f = await sf('dialog'); walk.push({ key, focus: f.focus, inside: f.focusInside, open: f.open }); }
    ck(R[1], walk.every((w) => w.open && w.inside), walk, true);
    await page.keyboard.press('Escape');
    let r = await closed();
    ck(R[2], back(r), r);
    for (const [i, key] of [[3, 'Enter'], [4, 'Space']]) {
      if ((await sf('dialog')).open || !/^More Actions/.test((await sf('dialog')).focus)) throw new Error('the dialog is still open, or focus is not on More Actions…');
      await page.keyboard.press('Enter');
      must(await until(() => sf('menuItem', 'Replan…'), 5000), `the menu by the keys (${key})`);
      for (let k = 0; k < 12 && !/^Replan…/.test((await sf('dialog')).focus); k++) { if (k) await page.keyboard.press('ArrowDown'); await sleep(80); }
      if (!/^Replan…/.test((await sf('dialog')).focus)) throw new Error('Replan… is not reached by the arrow keys');
      await page.keyboard.press('Enter');
      d = must(await open(), `the dialog again (${key})`);
      const on = await toClose();
      await page.keyboard.press(key);
      r = await closed();
      ck(R[i], /^Close/.test(on) && back(r), { focusBefore: on, ...r });
    }
  });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await page.screenshot({ path: path.join(shots, 'stopped.png') }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] guards (hold before the build): ${GUARDS.join('; ')}`);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length || errors.length ? 1 : 0;
