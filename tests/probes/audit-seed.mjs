// audit-seed.mjs: content for the accessibility audit (keyboard-audit-probe.mjs),
// so every control and every drag the app has is on screen when it is
// checked. An empty workspace shows no table to resize, no photo to crop,
// no event to move; the audit would pass them by never meeting them.
//
// Before launch: a Media Organizer library (four photos and a short video,
// made with ffmpeg, in the database the app itself would build).
// After launch: a canvas page with every common block (a table, columns, a
// callout, lists, a math block) and a cover; a concept map; a database;
// planner events (timed and all-day, today); dashboard widgets; a mini-app's
// answered permissions (Settings › App Permissions); a chat with one finished
// exchange, so a sent message's time and an answer's line of time and speed
// are on screen. Each seeded place becomes an audit screen (`seed:<name>`).
//
// Nothing here calls a model, and the audit's launch refuses the chat
// model's port.

import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import fsSync, { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { cmd } from './scene.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const ELECTRON = path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const SEED = path.join(__dirname, 'tag-review-seed.cjs');

/** The Media Organizer library, written before the app opens the workspace. */
export async function seedBeforeLaunch(workspace) {
  const photos = path.join(workspace, 'photos');
  await fs.mkdir(photos, { recursive: true });
  const gen = [['boxing.jpg', 'testsrc2=size=1200x800', 1200, 800], ['card.jpg', 'testsrc2=size=1600x1200', 1600, 1200], ['fractal.jpg', 'mandelbrot=size=1200x900', 1200, 900], ['bars.jpg', 'smptehdbars=size=1280x720', 1280, 720]];
  for (const [name, src] of gen) {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', src, '-frames:v', '1', '-q:v', '3', path.join(photos, name)], { windowsHide: true });
    if (r.status !== 0) throw new Error(`ffmpeg ${name}: ${String(r.stderr).slice(0, 200)}`);
  }
  const video = path.join(photos, 'clip.mp4');
  const v = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24', '-t', '4', '-pix_fmt', 'yuv420p', video], { windowsHide: true });
  if (v.status !== 0) throw new Error(`ffmpeg clip: ${String(v.stderr).slice(0, 200)}`);
  const specPath = path.join(workspace, '.parallx', 'audit-seed-spec.json');
  await fs.mkdir(path.dirname(specPath), { recursive: true });
  await fs.writeFile(specPath, JSON.stringify(gen.map(([basename, , width, height]) => ({ basename, width, height }))));
  let seeded = null;
  for (const id of ['media-organizer', 'parallx-community.media-organizer']) {
    const db = path.join(workspace, '.parallx', 'extensions', id, 'data.db');
    const r = spawnSync(ELECTRON, [SEED, 'seed', db, photos, specPath], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', windowsHide: true });
    if (r.status !== 0) throw new Error(`media seed: ${r.stderr || r.stdout}`);
    seeded = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
  }
  seedBudget(workspace);
  return { photoId: seeded.photo['fractal.jpg'], video, workspace };
}

/**
 * A small Budget ledger, so the audit reaches the Overview's balance cards
 * and category rows and the Subscriptions rows (an empty Budget shows only
 * its empty states). Dates are relative to today.
 */
function seedBudget(workspace) {
  const migrations = path.join(PROJECT_ROOT, 'ext', 'budget', 'db', 'migrations');
  const files = fsSync.readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort();
  const day = (monthsBack, d) => { const t = new Date(); const x = new Date(t.getFullYear(), t.getMonth() - monthsBack, d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  for (const id of ['budget', 'parallx.budget']) {
    const dir = path.join(workspace, '.parallx', 'extensions', id);
    fsSync.mkdirSync(dir, { recursive: true });
    const d = new DatabaseSync(path.join(dir, 'data.db'));
    d.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
    for (const f of files) { d.exec(fsSync.readFileSync(path.join(migrations, f), 'utf8')); d.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f); }
    const acc = d.prepare('INSERT INTO accounts (id, last_four, kind, display_name) VALUES (?,?,?,?)');
    acc.run('a-chk', '1111', 'checking', 'Seed Checking'); acc.run('a-sav', '2222', 'savings', 'Seed Savings');
    const snap = d.prepare('INSERT INTO balance_snapshots (id, account_id, account_last_four, balance_cents, snapshot_date) VALUES (?,?,?,?,?)');
    let n = 0;
    for (const [acct, four, base] of [['a-chk', '1111', 250000], ['a-sav', '2222', 900000]]) for (let m = 3; m >= 0; m--) snap.run('s' + n++, acct, four, base + m * 1000, m ? day(m - 1, 0) : day(0, 1));
    const cat = d.prepare('INSERT INTO categories (id, name, kind, monthly_limit_cents) VALUES (?,?,?,?)');
    cat.run('c-groc', 'Seed Groceries', 'expense', 50000); cat.run('c-subs', 'Seed Subscriptions', 'expense', null);
    const tx = d.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, category_id) VALUES (?,?,?,?, 'confirmed', 'purchase', ?)`);
    for (let m = 4; m >= 0; m--) { tx.run('t' + n++, 'SEED STREAMING', 1299, day(m, 1), 'c-subs'); tx.run('t' + n++, 'SEED MUSIC', 999, day(m, 1), 'c-subs'); tx.run('t' + n++, 'SEED GROCER', 4000 + m * 731, day(m, 1), 'c-groc'); }
    d.prepare('INSERT INTO subscription_dismissals (payee_key, name) VALUES (?,?)').run('seedhidden', 'SEED HIDDEN');
    d.close();
  }
}

/** Runs a command and returns what it returned (cmd() only says whether it ran). */
const run = (page, id, ...args) => page.evaluate(async ({ id, args }) => {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' });
  try { return await svc.executeCommand(id, ...args); } catch (e) { return `failed: ${String(e?.message || e).slice(0, 160)}`; }
}, { id, args });

/** The editor of the canvas page on screen. */
const insertBlocks = (page, blocks) => page.evaluate((blocks) => {
  const ed = Array.from(document.querySelectorAll('[data-px-surface="canvas"] [contenteditable="true"]')).filter((x) => x.offsetParent).map((x) => x.editor).find(Boolean);
  if (!ed) return 'no editor';
  const refused = [];
  for (const b of blocks) {
    try { if (!ed.commands.insertContentAt(ed.state.doc.content.size, b)) refused.push(b.type); } catch { refused.push(b.type); }
  }
  return refused.length ? `refused: ${refused.join(', ')}` : 'ok';
}, blocks);

const text = (t) => ({ type: 'text', text: t });
const para = (t) => ({ type: 'paragraph', content: [text(t)] });
const row = (cells, cell = 'tableCell') => ({ type: 'tableRow', content: cells.map((c) => ({ type: cell, content: [para(c)] })) });

/** A mini-app (```app) that uses the person's tools: `tools` on load, or `onPress` when its button is pressed. */
export function miniAppSource(title, { tools = [], onPress } = {}) {
  const calls = (list) => `for (const t of ${JSON.stringify(list)}) { try { await parallx.call(t, { path: '.' }); } catch {} }`;
  return [`title: ${title}`,
    onPress ? `<button id="go">Load Files</button><script>const go = document.getElementById('go'); go.focus(); go.onclick = async () => { ${calls(onPress)} };</script>` : '<p>Seeded app.</p>',
    tools.length ? `<script>(async () => { ${calls(tools)} })();</script>` : ''].join('\n');
}

/** Answer the permission dialog on screen with `label`; false when none came. */
export async function answerAppPermission(page, label) {
  const button = page.locator('.px-app-permission button', { hasText: label }).first();
  try { await button.waitFor({ state: 'visible', timeout: 10_000 }); } catch { return false; }
  await button.click();
  await page.waitForTimeout(400);
  return true;
}

async function seedAppPermissions(page) {
  await run(page, 'chat.openMiniApp', 'Seeded App', miniAppSource('Seeded App', { tools: ['fs_list_files', 'fs_search_files'] }));
  const allowed = await answerAppPermission(page, 'Always Allow');
  const refused = await answerAppPermission(page, 'Don\'t Allow');
  await run(page, 'workbench.action.closeActiveEditor');
  return allowed && refused ? 'ok' : `allowed=${allowed} refused=${refused}`;
}

/** The seeded places, made in the running app. Returns the audit screens that open them. */
export async function seedAfterLaunch(page, pre) {
  const log = (what, r) => console.log(`[seed] ${what}: ${typeof r === 'string' ? r : JSON.stringify(r)}`);

  // A canvas page with the common blocks and a cover.
  await cmd(page, 'canvas.newPage');
  await page.waitForTimeout(1_500);
  const pageId = await page.evaluate(() => {
    const s = Array.from(document.querySelectorAll('[data-px-surface="canvas"]')).find((e) => e.getClientRects().length);
    return s ? (s.getAttribute('data-px-instance') || '').split(':').pop() || null : null; // the surface's instance ends with the page id
  });
  log('canvas page', pageId);
  log('canvas blocks', await insertBlocks(page, [
    { type: 'heading', attrs: { level: 2 }, content: [text('Seeded page')] },
    { type: 'paragraph', content: [text('A paragraph with '), { type: 'text', marks: [{ type: 'bold' }], text: 'bold' }, text(' text.')] },
    { type: 'table', content: [row(['Name', 'Value'], 'tableHeader'), row(['Alpha', '1']), row(['Beta', '2'])] },
    { type: 'columnList', content: [{ type: 'column', content: [para('Left column')] }, { type: 'column', content: [para('Right column')] }] },
    { type: 'callout', content: [para('A callout')] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [para('One')] }, { type: 'listItem', content: [para('Two')] }] },
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [para('A task')] }] },
    { type: 'mathBlock', attrs: { latex: 'x^2 + y^2' } },
    para('The end.'),
  ]));
  log('cover', await page.evaluate(() => { const b = Array.from(document.querySelectorAll('[data-px-id="canvas.page.addCover"]')).find((x) => x.isConnected); if (!b) return 'no Add Cover'; b.click(); return 'ok'; }));
  await page.waitForTimeout(1_000);

  // Companion with something on it: a question, a run with trouble, a heartbeat's day, and a run opened to a call's raw text.
  log('companion', await page.evaluate(async () => {
    const companion = window.__parallx_workbench__._services.get({ id: 'ICompanionService' }); const tap = companion.tap;
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const words = { icon: 'globe', noun: ['page', 'pages'], failed: 'could not be read', what: 'When to sow', where: 'example.com', why: 'The page had no text to read.' };
    for (const [session, origin, label, said] of [['kb-1', 'dashboard', 'Garden Brief', 'Let me look it up.'], ['kb-2', 'heartbeat', 'The heartbeat', 'NOOP'], ['kb-3', 'heartbeat', 'The heartbeat', 'NOTE: Two pages disagree.']]) {
      const run = companion.beginRun(session, { origin, label });
      tap.onModelDelta(session, { content: said }); await pause(50); tap.onModelCallEnd(session);
      if (origin === 'dashboard') { await tap.toolWillRun(session, 'webFetch', { url: 'https://example.com/when-to-sow' }); await tap.toolDidRun(session, 'webFetch', { content: 'nothing', isError: true }, undefined, words); }
      run.dispose();
    }
    await companion.noticing.raise('question', { text: 'Which page should it go in?' });
    return (await companion.getRecord()).length;
  }));
  await run(page, 'agents.show'); await page.waitForTimeout(1_200);
  for (const name of ['Garden Brief', 'When to sow', 'Heartbeat']) { await page.evaluate((n) => Array.from(document.querySelectorAll('[data-px-id="agents.companion"] [role="button"][aria-expanded="false"]')).find((e) => (e.getAttribute('aria-label') || '').startsWith(n))?.click(), name); await page.waitForTimeout(250); }

  // A concept map, the way chat sends one (its own page).
  const mapId = await run(page, 'canvas.saveConceptMap', 'Reserving\n  Chain Ladder\n    Mack\n  Bornhuetter\n  Cape Cod', 'right');
  log('concept map', mapId);

  // A database.
  await run(page, 'canvas.newDatabase');
  await page.waitForTimeout(1_500);
  const dbId = await page.evaluate(() => { const s = Array.from(document.querySelectorAll('[data-px-surface]')).find((e) => e.getClientRects().length && /database|canvas/.test(e.getAttribute('data-px-surface') || '') && e.getAttribute('data-px-instance')); return s ? (s.getAttribute('data-px-instance') || '').split(':').pop() || null : null; });
  log('database', dbId);

  // A Study subject over a small bank with questions in every state (right, partly, wrong, not answered), for its Progress tab.
  log('study subject', await page.evaluate(async () => {
    const services = window.__parallx_workbench__._services;
    const tools = services.get({ id: 'ILanguageModelToolsService' });
    const cmds = services.get({ id: 'ICommandService' });
    const make = tools.getTool('canvas_create_database'); const add = tools.getTool('canvas_add_database_row');
    if (!make || !add || !cmds.hasCommand('study.newSubject')) return 'no canvas tools, or Study is off';
    const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
    const made = String((await make.handler({ title: 'Seeded Questions', properties: [
      { name: 'Model Answer', type: 'text' }, { name: 'Paper', type: 'select', options: ['Mack', 'Clark', 'Venter'] },
      { name: 'Times Attempted', type: 'number' }, { name: 'Times Correct', type: 'number' }, { name: 'Last Result', type: 'select', options: ['Right', 'Partly', 'Wrong'] },
    ] }, token))?.content || '');
    const id = (/id: ([0-9a-f-]{20,})/i.exec(made) || [])[1];
    if (!id) return `no database: ${made.slice(0, 120)}`;
    const states = { Mack: ['Right', 'Right', 'Partly', 'Wrong', ''], Clark: ['Wrong', '', ''], Venter: ['Right', 'Right'] };
    let n = 0;
    for (const [paper, list] of Object.entries(states)) for (const result of list) {
      n += 1;
      await add.handler({ databaseId: id, title: `Seeded question ${n} on ${paper}?`, values: { 'Model Answer': `The answer to question ${n}.`, Paper: paper, ...(result ? { 'Times Attempted': 1, 'Times Correct': result === 'Right' ? 1 : 0, 'Last Result': result } : {}) } }, token);
    }
    const subjectId = await cmds.executeCommand('study.newSubject', { name: 'Seeded Subject', questions: id });
    // Pages named like a unit, for its unit tab's notes and for Find Matches.
    const pageTool = tools.getTool('canvas_create_page');
    if (pageTool) for (const title of ['Mack', 'Clark Notes', 'Venter']) await pageTool.handler({ title, markdown: `Notes on ${title}.` }, token);
    // A plan around today on Study's record (Plan's weeks and days, Home's week line), as New Plan makes it:
    // the hours of each weekday, a stretch of time off, then one day he set himself.
    if (cmds.hasCommand('study.newPlan')) {
      const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); const p = (v) => String(v).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
      // The subject's papers on Study's record, each guide given pages, so the plan has Study's reading tasks to show and to move.
      if (cmds.hasCommand('study.papers.add')) for (const name of ['Mack', 'Clark', 'Venter']) {
        const paperId = await cmds.executeCommand('study.papers.add', Number(subjectId) || 1, name).catch(() => 0);
        if (paperId) await cmds.executeCommand('study.papers.action', paperId, 'pages', 30).catch(() => false);
      }
      const planId = await cmds.executeCommand('study.newPlan', { subject: 'Seeded Subject', name: 'Seeded Plan', start: iso(-10), exam: iso(32), studyDays: { Mon: 3, Tue: 3, Wed: 3, Thu: 3, Fri: 2, Sat: 4, Sun: 0 }, timeOff: [{ name: 'Seeded Holiday', start: iso(8), end: iso(9) }], catchUp: [iso(11)],
        phases: [{ name: 'First Pass', start: iso(-10), end: iso(12), rule: { do: [{ what: 'read' }, { what: 'questions' }], how: 'paper' } }, { name: 'Everything', start: iso(13), end: iso(31), rule: { do: [{ what: 'notes' }, { what: 'questions' }, { what: 'due' }], how: 'mixed' } }] });
      await new Promise((r) => setTimeout(r, 2500));
      const day = planId ? await cmds.executeCommand('study.plan.setDay', { planId, date: iso(2), hours: 6 }) : false;
      return `ok; the plan ${planId ? `made (${planId})` : 'not made'}, a day he set ${day ? 'set' : 'not set'}`;
    }
    return 'ok';
  }));
  await page.waitForTimeout(1_500);

  // Study's Papers with a paper open that holds things (a guide, a source and a notes page) and the whole exam's
  // files under it (a practice exam, a flashcards PDF, a cookbook workbook), each with its menu.
  // Guide and source are attached as Papers' Attach Guide… and Attach Source… do; the whole exam's files have no
  // command of their own (New Subject… writes them from the syllabus, through a model), so they are written into
  // Study's record as New Subject writes them (st_paper_files, paper 0).
  const studyPapers = { subjectId: 0, mackId: 0, fileId: 0 };
  log('study papers', await (async () => {
    const ws = pre && pre.workspace;
    if (!ws) return 'no workspace';
    const dir = path.join(ws, 'Seeded Exam');
    await fs.mkdir(dir, { recursive: true });
    const pdf = (title) => `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R/Title(${title})>>\n%%EOF\n`;
    for (const f of ['Mack Guide.pdf', 'Mack (1994).pdf', 'Practice Exam 1.pdf', 'Seeded Flashcards.pdf']) await fs.writeFile(path.join(dir, f), pdf(f));
    await fs.writeFile(path.join(dir, 'Seeded Cookbook.xlsx'), 'not a real workbook; its name and menu are what the audit meets');
    const dbPath = ['study', 'parallx-community.study'].map((id) => path.join(ws, '.parallx', 'extensions', id, 'data.db')).find((p) => existsSync(p));
    if (!dbPath) return 'no Study record';
    const d = new DatabaseSync(dbPath);
    try {
      d.exec('PRAGMA busy_timeout = 5000');
      const s = d.prepare("SELECT id FROM st_subjects WHERE name = 'Seeded Subject'").get();
      const m = s ? d.prepare("SELECT id FROM st_papers WHERE subject_id = ? AND name = 'Mack'").get(s.id) : null;
      if (!s || !m) return 'no seeded subject or no Mack on the record';
      studyPapers.subjectId = Number(s.id); studyPapers.mackId = Number(m.id);
      const ins = d.prepare("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (?, 0, ?, ?, '', ?, 0, ?)");
      [['exam', 'Practice Exam 1.pdf'], ['cards', 'Seeded Flashcards.pdf'], ['recipes', 'Seeded Cookbook.xlsx']].forEach(([kind, f], i) => { const r = ins.run(studyPapers.subjectId, kind, `Seeded Exam/${f}`, f, i + 1); if (!i) studyPapers.fileId = Number(r.lastInsertRowid); });
    } finally { d.close(); }
    const got = await page.evaluate(async (id) => {
      const cmds = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
      const a = [];
      a.push(await cmds.executeCommand('study.papers.action', id, 'attachGuide', 'Seeded Exam/Mack Guide.pdf').catch((e) => String(e)));
      a.push(await cmds.executeCommand('study.papers.action', id, 'attachSource', 'Seeded Exam/Mack (1994).pdf').catch((e) => String(e)));
      a.push(await cmds.executeCommand('study.papers.action', id, 'makeNotes').catch((e) => String(e)));
      return a;
    }, studyPapers.mackId);
    return `ok; Mack ${studyPapers.mackId}: attach guide, source, notes ${JSON.stringify(got)}; whole-exam file ${studyPapers.fileId}`;
  })());
  await page.waitForTimeout(1_500);

  // Mack's problems on sheets, in Study's own tables (no command adds one without a workbook file), and Flashcards
  // cards tagged Mack and two under a tag that names no paper (for Tie to This Paper…).
  log('study doors', await (async () => {
    const ws = pre && pre.workspace;
    if (!ws || !studyPapers.mackId) return 'no seeded Mack';
    // Study keeps its tables in its own file.
    const d = new DatabaseSync(['study', 'parallx-community.study'].map((id) => path.join(ws, '.parallx', 'extensions', id, 'data.db')).find((p) => existsSync(p)) || path.join(ws, '.parallx', 'data.db'));
    try {
      d.exec('PRAGMA busy_timeout = 5000');
      const sheet = (title) => JSON.stringify({ id: 'wb', sheetOrder: ['s1'], appVersion: '0.1', sheets: { s1: { id: 's1', name: 'Sheet1', rowCount: 20, columnCount: 6, cellData: { 0: { 0: { v: title } }, 2: { 1: { v: 'Accident Year' }, 2: { v: 'Reported' } }, 3: { 1: { v: 2021 }, 2: { v: 1200 } } } } } });
      const q = d.prepare("INSERT INTO st_questions (format, stem, answer, origin, paper_id, created_at) VALUES ('sheet', ?, '', 'sheet', ?, ?)");
      const sh = d.prepare("INSERT INTO st_sheets (question_id, workbook, kind, source, source_label, sheet_name) VALUES (?, ?, 'quant', 'rf', 'Seeded workbook', ?)");
      for (let i = 1; i <= 4; i++) { const t = `Seeded Mack problem ${i}`; sh.run(q.run(t, Number(studyPapers.mackId), Date.now() - i * 86_400_000).lastInsertRowid, sheet(t), t); }
    } catch (e) { return `no problems on sheets: ${String(e).slice(0, 160)}`; } finally { d.close(); }
    await run(page, 'flashcards.addCards', { deckName: 'Seeded Deck', cards: [
      { front: 'What does Mack assume about development factors?', back: 'They are independent and stable.', tags: ['Mack'] },
      { front: 'Mack gives the variance of what?', back: 'Of the reserve.', tags: ['Mack'] },
      { front: 'What is a valuation basis?', back: 'The basis on which a liability is measured.', tags: ['Valuation Basics'] },
      { front: 'Name one valuation basis.', back: 'Undiscounted.', tags: ['Valuation Basics'] },
    ] });
    await run(page, 'study.openPapers', { subjectId: studyPapers.subjectId, paperId: studyPapers.mackId });
    await page.waitForTimeout(2_500);
    const doors = await page.evaluate(() => Array.from(document.querySelectorAll('.st-paper__door, .st-paper__saved')).filter((b) => b.getClientRects().length).map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ')));
    return `ok; Mack's doors: ${JSON.stringify(doors)}`;
  })());
  await page.waitForTimeout(1_000);

  // Planner events: one timed and one all-day, today.
  log('planner events', await page.evaluate(async () => {
    const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
    const reg = await svc.executeCommand('planner.getRegistry');
    if (!reg?.data) return 'no planner data';
    const d = new Date(); d.setHours(10, 0, 0, 0);
    await reg.data.createEvent({ title: 'Seeded meeting', startAt: d.getTime(), endAt: d.getTime() + 3_600_000 });
    const day = new Date(); day.setHours(0, 0, 0, 0);
    await reg.data.createEvent({ title: 'Seeded day', startAt: day.getTime(), endAt: day.getTime() + 86_400_000 - 1, allDay: true });
    return 'ok';
  }));

  // Dashboard widgets: the picker's first template.
  await cmd(page, 'dashboard.open');
  await page.waitForTimeout(1_500);
  await cmd(page, 'dashboard.addWidget');
  await page.waitForTimeout(800);
  log('dashboard widgets', await page.evaluate(() => { const t = Array.from(document.querySelectorAll('.dashboard-picker__template')).find((x) => x.getClientRects().length); if (!t) return 'no template'; t.click(); return 'ok'; }));
  await page.waitForTimeout(1_500);
  await page.keyboard.press('Escape');

  // App permissions: a mini-app asks for two of the person's tools; one is
  // allowed for good and one refused, so Settings › App Permissions has rows
  // to revoke.
  log('app permissions', await seedAppPermissions(page));

  // A chat with one finished exchange, as the app holds one after an answer:
  // the times and the engine's figures the line under the answer is made of.
  log('chat', await page.evaluate(() => {
    const svc = window.__parallx_workbench__._services.get({ id: 'IChatService' });
    const s = svc.createSession();
    const now = Date.now();
    s.title = 'Seeded chat';
    s.messages.push({
      request: { text: 'How fast do you write?', requestId: 'seed-chat-r1', attempt: 0, timestamp: now - 20_300 },
      response: {
        // The answer cites the workspace's PDF, so a citation and its card are on screen too.
        parts: [{ kind: 'thinking', content: 'A short answer will do.', isCollapsed: true, startTime: now - 18_900, endTime: now - 6_600 }, { kind: 'markdown', content: 'About sixty-two tokens a second ([reading.pdf, page 1](parallx://explorer/file?path=reading.pdf&page=1&quote=Hello+from+Parallx)).' }],
        isComplete: true, modelId: 'standin:latest', timestamp: now - 20_300,
        timing: { firstWordAt: now - 18_900, completedAt: now, calls: 2, writtenTokens: 282, timedTokens: 282, writingMs: 4536, readTokens: 21_400, readingMs: 6100, loadingMs: 38_200 },
      },
    });
    svc._onDidChangeSession?.fire?.(s.id);
    return s.id;
  }));
  // The chat list is a popout behind the Chat History button.
  const seededChat = (then) => async () => {
    await run(page, 'chat.show');
    await page.waitForTimeout(600);
    if (!(await page.evaluate(() => !!document.querySelector('.parallx-chat-session-sidebar--visible')))) await page.locator('.parallx-chat-title-action--history').first().click().catch(() => {});
    await page.waitForTimeout(600);
    await page.locator('.parallx-chat-session-sidebar-item-info', { hasText: 'Seeded chat' }).first().click().catch(() => {});
    await page.waitForTimeout(800);
    if (then) await then();
  };

  // Painting Plans: the art tools on and one plan on the seeded photo.
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }).getConfiguration('mediaOrganizer').update('enableArtTools', true); });
  await page.waitForTimeout(1_000);
  log('plan', await run(page, 'media-organizer.planPainting', pre.photoId));
  await page.waitForTimeout(2_000);
  log('variation', await run(page, 'media-organizer.plan.saveVariation'));
  await page.waitForTimeout(800);
  // Its board, with a variation, its palette and a note on it.
  await run(page, 'media-organizer.openBoard', 1);
  await page.waitForTimeout(2_000);
  for (const [c, ...a] of [['media-organizer.board.addVariation', 1], ['media-organizer.board.addPalette', 1], ['media-organizer.board.addNote']]) { await run(page, c, ...a); await page.waitForTimeout(600); }
  const planTool = (label, then) => async () => {
    await run(page, 'media-organizer.paintingPlans');
    await page.waitForTimeout(1_200);
    await page.locator('.mo-plans-card').first().click().catch(() => {});
    await page.waitForTimeout(2_000);
    if (label) await page.locator(`.mo-plan-step[aria-label="${label}"]`).first().click().catch(() => {});
    await page.waitForTimeout(800);
    if (then) await then();
  };
  const PLAN_TOOLS = ['Compose', 'Photo', 'Values', 'Colour', 'Transfer'];
  // Colour Study: a sheet from the wheel, and one from the plan (its picture and colours).
  const plainSheet = await run(page, 'media-organizer.colour.newSheet');
  await page.waitForTimeout(1_500);
  const planSheet = await run(page, 'media-organizer.plan.openInColourStudy', 1);
  await page.waitForTimeout(2_000);
  log('colour sheets', plainSheet, planSheet);
  const colourSheet = (id, press) => async () => {
    await run(page, 'media-organizer.colour.open', id);
    await page.waitForTimeout(2_000);
    if (press) { await page.locator(`.mo-cs [data-px-id="media-organizer.colour.${press}"]`).first().click().catch(() => {}); await page.waitForTimeout(900); }
  };

  // Flashcards: a deck with a card to recognise and one to answer in writing, so its Browse and a study session are on screen.
  log('flashcards', await run(page, 'flashcards.addCards', { deckName: 'Seeded Deck', cards: [
    { front: 'What does the chain ladder assume?', back: 'Development factors are stable across accident years.', tags: ['seeded'] },
    { front: 'Explain the Bornhuetter-Ferguson method.', back: 'It blends expected losses with reported losses by the expected unreported share.', recallMode: 'conceptual', rubric: ['blends expected and reported'], tags: ['seeded'] },
  ] }));

  /** A problem of Study's on its sheet, in a quiz of one. */
  const openProblem = async () => {
    const dbPath = ['study', 'parallx-community.study'].map((id) => path.join(pre.workspace, '.parallx', 'extensions', id, 'data.db')).find((p) => existsSync(p));
    const d = new DatabaseSync(dbPath, { readOnly: true });
    const q = d.prepare("SELECT id FROM st_questions WHERE format = 'sheet' ORDER BY id LIMIT 1").get(); d.close();
    if (q) await run(page, 'study.openProblem', Number(q.id));
    await page.waitForTimeout(4_000);
  };
  return {
    // A deck's place (its Browse, with the Add Card form the command opens) and a study session in the Study place.
    'seed:flashcards.deck': async () => { await run(page, 'flashcards.newCard'); await page.waitForTimeout(1_500); },
    'seed:flashcards.study': async () => { await run(page, 'flashcards.study'); await page.waitForTimeout(1_500); },
    'seed:chat': seededChat(),
    // the answer's line opened: where the time went
    'seed:chat.timing': seededChat(async () => { await page.locator('button.parallx-chat-meta').last().click().catch(() => {}); await page.waitForTimeout(400); }),
    // the citation with the keyboard's focus on it: its card showing
    'seed:chat.citation': seededChat(async () => { await page.keyboard.press('Tab'); await page.evaluate(() => document.querySelector('.parallx-chat-message--assistant a[href*="quote="]')?.focus()); await page.waitForSelector('.parallx-cite-peek img', { timeout: 20_000 }).catch(() => {}); }),
    'seed:plans': async () => { await run(page, 'media-organizer.paintingPlans'); },
    'seed:colour': async () => { await run(page, 'media-organizer.colourStudy'); },
    'seed:colour.sheet': colourSheet(plainSheet),
    'seed:colour.bench': colourSheet(plainSheet, 'editMix'),
    'seed:colour.paints': colourSheet(plainSheet, 'myPaints'),
    'seed:colour.picture': colourSheet(planSheet),
    'seed:plan.board': async () => { await run(page, 'media-organizer.openBoard', 1); },
    ...Object.fromEntries(PLAN_TOOLS.map((t) => [`seed:plan.${t}`, planTool(t)])),
    'seed:plan.beforeAfter': planTool('Values', async () => { await page.locator('[data-px-id="media-organizer.plan.toggleBeforeAfter"]').first().click().catch(() => {}); await page.waitForTimeout(800); }),
    'seed:plan.notes': planTool('Compose', async () => { await page.locator('[data-px-id="media-organizer.plan.toggleNotes"]').first().click().catch(() => {}); await page.waitForTimeout(800); }),
    'seed:plan.myPaints': planTool('Colour', async () => { await run(page, 'media-organizer.plan.studyPaints'); await page.waitForTimeout(800); }),
    'seed:plan.presets': planTool('Photo', async () => { await run(page, 'media-organizer.plan.photoTool', 'presets'); await page.waitForTimeout(1_500); }),
    'seed:plans.new': async () => { await run(page, 'media-organizer.paintingPlans'); await page.waitForTimeout(1_200); await run(page, 'media-organizer.plans.newPlan'); await page.waitForTimeout(1_200); },
    // Habits with three in it, added through its own form the first time, one of them ticked.
    ...Object.fromEntries(['day', 'week', 'month', 'year', 'form'].map((view) => [`seed:habits.${view}`, async () => {
      await run(page, 'habits.open'); await page.waitForTimeout(800);
      if (!(await page.locator('.hb-tile, .hb-name').count())) {
        for (const name of ['Drink Water', 'Paint', 'Walk']) {
          await run(page, 'habits.addHabit'); await page.waitForTimeout(400);
          await page.locator('[data-px-id="habits.editor.name"] input').fill(name);
          await run(page, 'habits.addHabit', 'save'); await page.waitForTimeout(500);
        }
        await page.locator('.hb-tile').first().click();
      }
      await page.locator(`.hb-page .ui-segmented-control__segment[data-value="${view === 'form' ? 'day' : view}"]:visible`).click(); await page.waitForTimeout(500);
      if (view === 'form') { await page.locator('[data-px-id="habits.addHabit"]:visible').first().click(); await page.waitForTimeout(600); }
    }])),
    // Goals: one with a number, added through its own form the first time and logged once.
    ...Object.fromEntries(['goals', 'goal', 'goal-form', 'goal-new'].map((view) => [`seed:habits.${view}`, async () => {
      await run(page, 'habits.goals'); await page.waitForTimeout(800);
      const field = (id) => page.locator(`[data-px-id="${id}"] input:visible, input[data-px-id="${id}"]:visible`).first();
      if (view !== 'goal-new' && !(await page.locator('.hb-goal:visible').count())) {
        await page.locator('[data-px-id="habits.addGoal"]:visible').click(); await page.locator('[data-px-id="habits.new.form"]:visible').click(); await page.waitForTimeout(400);
        for (const [id, value] of [['name', 'Lose 50 Pounds'], ['start', '230'], ['target', '180'], ['unit', 'pounds']]) await field(`habits.goal.${id}`).fill(value);
        await run(page, 'habits.goalForm', 'save'); await page.waitForTimeout(700);
      }
      if (view === 'goal-new') { await page.locator('[data-px-id="habits.addGoal"]:visible').click(); await page.waitForTimeout(500); return; }
      if (view === 'goals') return;
      await page.locator('.hb-goal:visible').first().click(); await page.waitForTimeout(500);
      if (!(await page.locator('.hb-entries li').count())) { await page.locator('[data-px-id="habits.goal.log"]:visible').click(); await field('habits.ask.number').fill('221'); await page.keyboard.press('Enter'); await page.waitForTimeout(1_500); }
      if (view === 'goal-form') { await page.locator('[data-px-id="habits.goal.edit"]:visible').click(); await page.waitForTimeout(600); }
    }])),
    // Study's Questions on the seeded subject, as they stand, with rows ticked, and New Quiz over them.
    'seed:study.questions': async () => { await run(page, 'study.openQuestions', {}); await page.waitForTimeout(1_200); },
    'seed:study.questions.ticked': async () => {
      await run(page, 'study.openQuestions', {}); await page.waitForTimeout(1_200);
      await page.locator('.st-qs__open:visible').first().focus(); await page.keyboard.press('Space'); await page.waitForTimeout(400);
    },
    'seed:study.newQuiz': async () => { await run(page, 'study.newQuiz', { subjectId: 'Seeded Subject' }); await page.waitForTimeout(800); },
    // Study's Progress tab on the seeded subject: bars with parts to press.
    'seed:study.progress': async () => { await run(page, 'study.openProgress', 'Seeded Subject'); },
    // Study's places with no tab of their own before (getting around piece 5): the seeded subject's page.
    'seed:study.subject': async () => { await run(page, 'study.openSubject', 'Seeded Subject'); await page.waitForTimeout(1_200); },
    // A unit's tab with notes attached (the picker's first two rows), its picker open, and Find Matches' list.
    'seed:study.unit': async () => {
      await run(page, 'study.openUnit', 'Seeded Subject', 'Mack');
      await page.waitForTimeout(1_200);
      if (!(await page.locator('.st-unit__item:visible').count())) {
        await page.locator('[data-px-id="study.unit.add"]:visible').first().click().catch(() => {});
        await page.waitForTimeout(1_200);
        for (const i of [0, 1]) await page.locator('.parallx-quickpick-box--many [role=option]').nth(i).click().catch(() => {});
        await page.locator('[data-px-id="quickPick.confirm"]').first().click().catch(() => {});
        await page.waitForTimeout(1_200);
      }
    },
    'seed:study.unit.picker': async () => {
      await run(page, 'study.openUnit', 'Seeded Subject', 'Clark');
      await page.waitForTimeout(1_200);
      await page.locator('[data-px-id="study.unit.add"]:visible').first().click().catch(() => {});
      await page.waitForTimeout(1_500);
    },
    // Papers (piece 3 of the Study rebuild): Mack open with what it holds and the whole exam's files, and a whole-exam
    // file's menu opened from the keyboard (Open, then what the tools that are on offer for it).
    // A problem on its sheet in a quiz of one, then that quiz's results.
    'seed:study.quiz': openProblem,
    'seed:study.quiz.results': async () => {
      await openProblem();
      await page.locator('.st-problem__rate [data-value="easy"]').last().click(); await page.waitForTimeout(800);
      await page.locator('.st-root [data-px-id="study.session.next"]').last().click(); await page.waitForTimeout(1_500);
    },
    'seed:study.papers': async () => { await run(page, 'study.openPapers', { subjectId: studyPapers.subjectId, paperId: studyPapers.mackId }); await page.waitForTimeout(1_500); },
    'seed:study.papers.fileMenu': async () => {
      await run(page, 'study.openPapers', { subjectId: studyPapers.subjectId, paperId: studyPapers.mackId });
      await page.waitForTimeout(1_500);
      const at = await page.evaluate((id) => { const b = Array.from(document.querySelectorAll(`[data-px-id="study.papers.file.${id}"]`)).find((x) => x.getClientRects().length); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.focus(); return document.activeElement === b; }, studyPapers.fileId);
      if (at) { await page.keyboard.press('Shift+F10'); await page.waitForTimeout(800); }
    },
    // Tie to This Paper… on Mack: its pick of the tools' groups that name no paper (Flashcards' "Valuation Basics").
    'seed:study.papers.tie': async () => {
      await run(page, 'study.openPapers', { subjectId: studyPapers.subjectId, paperId: studyPapers.mackId });
      await page.waitForTimeout(1_500);
      await page.evaluate((id) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.papers.action', id, 'tie').catch(() => {}); }, studyPapers.mackId);
      await page.waitForTimeout(1_200);
    },
    // Plan on the seeded plan, and the New Plan dialog over the seeded subject.
    'seed:study.newSubject': async () => { await page.evaluate(() => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.newSubject').catch(() => {}); }); await page.waitForTimeout(2_500); },
    'seed:study.plan': async () => { await run(page, 'study.openPlan', 'Seeded Subject'); await page.waitForTimeout(1_200); },
    'seed:study.plan.sheet': async () => { await page.evaluate(() => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.newPlan', 'Seeded Subject').catch(() => {}); }); await page.waitForTimeout(1_500); },
    // Plan's own dialogs over the seeded plan: Plan Settings…, Add Break… and Replan…'s preview (opened, not run).
    ...Object.fromEntries(['settings', 'addBreak', 'replan'].map((k) => [`seed:study.plan.${k}`, async () => {
      await run(page, 'study.openPlan', 'Seeded Subject'); await page.waitForTimeout(1_200);
      // Replan…'s preview with something in it: tomorrow and the day after taken off, their tasks left on them (a day off moves nothing).
      if (k === 'replan') await page.evaluate(async () => {
        const cmds = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
        const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); const p = (v) => String(v).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
        for (const n of [1, 2]) await cmds.executeCommand('study.plan.setDay', { date: iso(n), off: true }).catch(() => {});
      });
      await page.evaluate((k) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(`study.plan.${k}`).catch(() => {}); }, k);
      await page.waitForTimeout(1_500);
    }])),
    // Plan Settings… with a calendar to choose for time off (Planner on, a second calendar of his besides the default).
    'seed:study.plan.settings.calendar': async () => {
      await page.evaluate(async () => {
        const svc = window.__parallx_workbench__._services;
        await svc.get({ id: 'IToolEnablementService' }).setEnablement('parallx.planner', true).catch(() => {});
        const cmds = svc.get({ id: 'ICommandService' });
        for (let i = 0; i < 50 && !cmds.hasCommand('planner.getRegistry'); i++) await new Promise((r) => setTimeout(r, 200));
        const reg = await cmds.executeCommand('planner.getRegistry').catch(() => null);
        if (reg?.data && !(await reg.data.listCalendars()).some((c) => c.name === 'Seeded Leave')) await reg.data.createCalendar({ name: 'Seeded Leave', color: '#8e6bbf' });
      });
      await page.waitForTimeout(2_500);
      await run(page, 'study.openPlan', 'Seeded Subject'); await page.waitForTimeout(1_200);
      await page.evaluate(() => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.plan.settings').catch(() => {}); });
      await page.waitForTimeout(1_500);
    },
    // The Study bar over a PDF: a reading of Mack's guide put on today in Study's record (as Plan places one), then
    // Start pressed on it on Home; the guide opens with the bar over it.
    'seed:study.bar': async () => {
      let taskId = 0;
      const ws = pre && pre.workspace;
      const dbPath = ws && ['study', 'parallx-community.study'].map((id) => path.join(ws, '.parallx', 'extensions', id, 'data.db')).find((p) => existsSync(p));
      if (dbPath && studyPapers.mackId) {
        const today = await page.evaluate(() => { const d = new Date(); const p = (v) => String(v).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; });
        const d = new DatabaseSync(dbPath);
        try {
          d.exec('PRAGMA busy_timeout = 5000');
          const plan = d.prepare("SELECT id FROM st_plans WHERE name = 'Seeded Plan'").get();
          if (plan) taskId = Number(d.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, 'read', 'Read Mack (1994), page 1', 1, 1, 0, 30, NULL, 0, '', 0, 'study', 0, 0, ?)").run(plan.id, today, studyPapers.mackId, Date.now()).lastInsertRowid);
        } finally { d.close(); }
      }
      await run(page, 'study.openHome'); await page.waitForTimeout(1_500);
      const start = page.locator(taskId ? `[data-px-id="study.home.start.${taskId}"]:visible` : '[data-px-id^="study.home.start."]:visible').first();
      if (await start.count()) await start.click().catch(() => {});
      await page.locator('[data-px-id="study.start.done"]:visible').first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(800);
    },
    'seed:study.unit.matches': async () => {
      await page.evaluate(() => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.findMatches', 'Seeded Subject').catch(() => {}); });
      await page.waitForTimeout(2_000);
    },
    'seed:page': async () => { if (pageId) await run(page, 'canvas.openPage', pageId); },
    'seed:database': async () => { if (dbId) await run(page, 'canvas.openPage', dbId); },
    'seed:conceptMap': async () => { if (typeof mapId === 'string' && !mapId.startsWith('failed')) await run(page, 'canvas.openPage', mapId); },
    'seed:imageEditor': async () => { await run(page, 'media-organizer.editImage', pre.photoId); },
    // A mask made from the keyboard (its menu: Brush, Linear Gradient, Radial Gradient).
    'seed:imageEditor.generate': async () => { await run(page, 'media-organizer.editImage', pre.photoId); await page.waitForTimeout(2_500); await page.locator('[data-px-id="media-organizer.imageEditor.tool.generate"]:visible').first().click().catch(() => {}); await page.waitForTimeout(1_200); },
    'seed:imageEditor.masks': async () => { await run(page, 'media-organizer.editImage', pre.photoId); await page.waitForTimeout(2_500); await page.locator('[data-px-id="media-organizer.imageEditor.tool.masks"]:visible').first().click().catch(() => {}); await page.waitForTimeout(600); await page.locator('[data-px-id="media-organizer.imageEditor.masks.new"]:visible').first().click().catch(() => {}); for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(1_200); }, // Linear Gradient
    // a model's part with no model fetched yet: its set-up card
    'seed:imageEditor.masks.subject': async () => { await run(page, 'media-organizer.editImage', pre.photoId); await page.waitForTimeout(2_500); await page.locator('[data-px-id="media-organizer.imageEditor.tool.masks"]:visible').first().click().catch(() => {}); await page.waitForTimeout(600); await page.locator('[data-px-id="media-organizer.imageEditor.masks.new"]:visible').first().click().catch(() => {}); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(2_500); },
    'seed:plan.masks': planTool('Photo', async () => { await page.locator('[data-px-id="media-organizer.plan.photoTool.masks"]').locator('visible=true').first().click().catch(() => {}); await page.waitForTimeout(800); await page.locator('[data-px-id="media-organizer.plan.masks.new"]:visible').first().click().catch(() => {}); for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(1_500); }), // Radial Gradient
    'seed:plan.masks.words': planTool('Photo', async () => { await page.locator('[data-px-id="media-organizer.plan.photoTool.masks"]').locator('visible=true').first().click().catch(() => {}); await page.waitForTimeout(800); await page.locator('[data-px-id="media-organizer.plan.masks.new"]:visible').first().click().catch(() => {}); for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(2_500); }),
    'seed:clipEditor': async () => { await run(page, 'media-organizer.openClipEditor', pre.video); },
    // A GIF's frames on the timeline, one chosen.
    'seed:clipFrames': async () => {
      await run(page, 'media-organizer.openClipEditor', pre.video); await page.waitForTimeout(2_500);
      const at = (id) => page.locator(`[data-px-id="media-organizer.clipEditor.${id}"]`).locator('visible=true').first();
      await at('export').click(); await at('format.gif').click(); await page.keyboard.press('Escape');
      if (await page.locator('[data-px-id="media-organizer.clipEditor.sheet.close"]').locator('visible=true').count()) await at('sheet.close').click();
      await page.evaluate(() => { for (const v of document.querySelectorAll('.mo-ce video')) v.pause(); }); // a timeline that follows a playing video does not hold still
      await page.locator('.mo-clip-frame').nth(2).waitFor({ timeout: 20_000 }); await page.waitForTimeout(800);
      await page.locator('.mo-clip-frame').nth(2).click(); await at('tab.trim').click();
    },
    // A clip project's film, with one clip in it.
    'seed:clipFilm': async () => {
      await page.evaluate((v) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('media-organizer.newClipProject', [v]).catch(() => {}); }, pre.video);
      await page.locator('[data-px-id="inputBox.input"]').waitFor({ timeout: 8_000 }); await page.keyboard.type('Seeded film'); await page.keyboard.press('Enter');
      await page.locator('.mo-cp .mo-clip-page').locator('visible=true').waitFor({ timeout: 20_000 }); await page.waitForTimeout(2_500);
      await page.locator('.mo-cp .mo-clip-page').locator('visible=true').focus(); await page.keyboard.press('q'); await page.waitForTimeout(1_500);
      const shut = page.locator('[data-px-id="media-organizer.clipProject.showVideos"]').locator('visible=true'); if (await shut.count()) await shut.click();
      await page.locator('.mo-cp-film').locator('visible=true').click(); await page.waitForTimeout(600);
    },
  };
}
