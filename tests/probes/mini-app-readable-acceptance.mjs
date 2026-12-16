// @acceptance: What a block says to search, chat and export (a tool's block's readable; a Mini-App's title and words, never what it keeps)
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   1  Search: a Mini-App's title and visible words find its page, in the model's
//      page search (canvas_find_pages) and in the workspace index (fts_chunks, filled
//      by reindexPage with a stand-in for the embedding model); the found id opens
//      the page with the app. A changed source is found by its new words only.
//      What the app keeps is found by neither.
//   2  The chat's read (canvas_read_page, canvas_read_block): names the block
//      (Mini-App, its title) and its words outside the carried comments; the kept
//      value is nowhere in it. A rewrite from that read keeps source and kept value.
//   3  Markdown export: the file's readable part (comments taken out) has the
//      title and words; pasted into a new page it brings the block back whole.
//   4  Another tool's block with a readable: read as before, and now in search,
//      the chat's read and export too.
//   5  Its tool turned off: said as today; export, import and a rewrite keep it.
//   6  The kept-value limit: 30 KB is kept; the chat's read does not carry it.
//   7  A relaunch. No page errors. (0 is the ground: a plain page is found both ways.)
// Lines marked (holds today) are the ground: true before the build as well.
// No model runs: the index's embeddings come from a stand-in (vectors of one
// value), so only its keyword side is read.
//
//   xvfb-run -a node tests/probes/mini-app-readable-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot, setToolEnabled, openBlockList } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-readable-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const APP = 'parallx.chat.app';
const EXT = 'probe-lab.readlab'; const EXT_NAME = 'Probe Read Lab'; const NOTE = `${EXT}.note`; const SAID = 'Heronsgate ledger: KESTREL';
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(appRoot, 'data/extensions', EXT), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
// The throwaway extension: one block whose readable line is words its config does not hold whole.
await fs.writeFile(path.join(appRoot, 'data/extensions', EXT, 'parallx-manifest.json'), JSON.stringify({ manifestVersion: 1, id: EXT, name: EXT_NAME, version: '0.0.1', publisher: 'probe-lab', description: 'A tiny tool the acceptance probe installs: one page block with a readable line.', main: 'main.js', activationEvents: ['*'], engines: { parallx: '^0.1.0' }, contributes: {} }, null, 2));
await fs.writeFile(path.join(appRoot, 'data/extensions', EXT, 'main.js'), `export function activate(api, context) {
  context.subscriptions.push(api.canvas.registerBlock({ typeId: '${NOTE}', label: 'Probe Note', description: 'A probe block', icon: 'square', defaultConfig: { word: 'KESTREL' },
    render(body, ctx) { const p = document.createElement('p'); p.className = 'probe-note'; p.textContent = 'NOTE-DRAWN ' + ctx.config.word; body.appendChild(p); return { dispose() { p.remove(); } }; },
    readable: (c) => 'Heronsgate ledger: ' + c.word }));
}
export function deactivate() {}
`);
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The app under test. Its words: the title and "Quillhaven" / "brass lantern" in the page.
// What it keeps carries SECRET (made at run time: not in the source, never shown); Fill keeps 30 KB ending in PADEND.
const SECRET = 'MARMOSET-4417'; const PADEND = 'PADEND-9921'; const TITLE = 'Wrenmouth Tide Table';
const tide = (place) => `title: ${TITLE}
<h2>Tides at ${place} pier</h2>
<p>Bring the brass lantern.</p>
<button id="b" type="button">Log Visit</button> <output id="o">…</output>
<button id="f" type="button">Fill</button> <output id="p">…</output>
<script>
let n = 0; const note = 'MARM' + 'OSET-' + (4000 + 417);
(async () => { try { const s = await parallx.state.get(); n = (s && s.n) || 0; o.textContent = n; p.textContent = String(((s && s.pad) || '').length); } catch (e) { o.textContent = 'no state: ' + e.message; } })();
b.onclick = async () => { n++; try { await parallx.state.set({ n, note }); o.textContent = n; } catch (e) { o.textContent = 'set failed: ' + e.message; } };
f.onclick = async () => { const pad = 'x'.repeat(30000) + 'PAD' + 'END-' + (9900 + 21); try { await parallx.state.set({ n, note, pad }); p.textContent = String(pad.length); } catch (e) { p.textContent = 'set failed: ' + e.message; } };
</script>`;

const problems = []; const errors = []; const retried = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 700)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
/** What a Markdown reader or a person sees: the text with every HTML comment taken out. */
const outside = (s) => String(s ?? '').replace(/<!--[\s\S]*?-->/g, '');
const has = (s, ...words) => words.every((w) => String(s ?? '').includes(w));

// ── data.db, read as the app left it ────────────────────────────────────────
const coreFile = path.join(workspace, '.parallx', 'data.db');
function all(sql, params = []) {
  if (!existsSync(coreFile)) return [];
  const d = new DatabaseSync(coreFile, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const pageIds = () => all('SELECT id FROM pages').map((r) => r.id);
const madeSince = (before) => until(() => { const now = pageIds().filter((id) => !before.includes(id)); return now.length === 1 ? now[0] : null; }, 8000);
/** The stored attrs of the page's first tool block of this type, or null. */
function blockOf(pageId, type) {
  const walk = (n) => (n?.type === 'toolBlock' && n.attrs?.blockType === type ? n.attrs : (n?.content ?? []).map(walk).find(Boolean) ?? null);
  try { const c = JSON.parse(all('SELECT content FROM pages WHERE id = ?', [pageId])[0]?.content ?? '{}'); return walk(c.doc ?? c); } catch { return null; }
}
/** Page ids the workspace index (its keyword table) finds for a word, and whether any indexed text holds `text`. */
const indexFinds = (word) => all("SELECT DISTINCT source_id AS id FROM fts_chunks WHERE source_type = 'page_block' AND fts_chunks MATCH ?", [`"${word}"`]).map((r) => r.id);
const indexHolds = (text) => all("SELECT content FROM fts_chunks WHERE source_type = 'page_block'").some((r) => String(r.content).includes(text));

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' })?.hasCommand?.('canvas.newPageWithBlock')), 60000);
  await sleep(2500);
}
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
/** One of the model's tools, called as chat calls it (no confirmation step: the handler itself). */
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  for (let i = 0; i < 200 && !tools.getTool(name); i++) await new Promise((r) => setTimeout(r, 100));
  const t = tools.getTool(name); if (!t) return `no tool ${name}`;
  const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return String(r.content);
}, { name, args });
/** The page re-indexed now, its embeddings from a stand-in (Ollama is not here): what the index holds is read from fts_chunks. */
const reindex = (id) => page.evaluate(async (id) => {
  const s = window.__parallx_workbench__._services;
  const pipe = s.get({ id: 'IIndexingPipelineService' });
  // The pipeline's own embedding service (the one registered under the id can be an earlier one), told its model is there.
  for (const e of [s.get({ id: 'IEmbeddingService' }), pipe._embeddingService]) if (e) { e._modelVerified = true; e.setTransport(async (inputs) => inputs.map(() => { const v = new Array(768).fill(0); v[0] = 1; return v; })); }
  await pipe.reindexPage(id); return true;
}, id).catch((e) => String(e?.message ?? e));
/** The model's page search for `q`: the ids it lists. */
const finds = async (q) => [...(await tool('canvas_find_pages', { query: q })).matchAll(/\(id: ([0-9a-f-]{36})/g)].map((m) => m[1]);
/** The page body as canvas_read_page gives it, from its first block marker: what a rewrite starts from. */
const bodyOf = (read) => (read.includes('<!-- block:') ? read.slice(read.indexOf('<!-- block:')) : read);
/** The page written out by Export as Markdown, the save dialog answered with `file`: its text, or null. */
async function exportTo(id, file) {
  await app.evaluate(({ dialog }, file) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: file }); }, file);
  await cmd('canvas.exportPageMarkdown', id);
  return (await until(() => existsSync(file), 6000)) ? fs.readFile(file, 'utf8') : null;
}
/** A new blank page, `md` pasted into its body from the clipboard: the new page's id. */
async function pasteInto(md) {
  await closeAll(); const before = pageIds();
  await cmd('canvas.newPage'); const id = await madeSince(before);
  const body = page.locator('.canvas-editor-wrapper:visible .ProseMirror').first(); await body.waitFor(); await body.click(); await sleep(300);
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), md);
  await page.keyboard.press('Control+V'); await sleep(2500);
  return id;
}
const shot = (name) => screenshot(app, page, path.join(root, `${name}.png`), { keepFocus: true });

// ── A Mini-App block on the page shown ──────────────────────────────────────
const block = () => page.locator(`.canvas-toolblock[data-block-type="${APP}"]:visible`).first();
const inApp = () => block().frameLocator('iframe');
const read = (sel, ms = 4000) => inApp().locator(sel).textContent({ timeout: ms }).then((s) => s.trim(), () => null);
/** A real mouse click on `sel` of the app, made again until the frame saw it (see mini-app-state-acceptance.mjs). */
async function tap(sel) {
  let was = null;
  const box = await until(async () => { const b = await inApp().locator(sel).boundingBox().catch(() => null); const still = was && b && was.x === b.x && was.y === b.y; was = b; return still ? b : null; }, 10000, 200);
  if (!box) throw new Error(`not found in the app: ${sel}`);
  const landed = () => inApp().locator('body').evaluate(() => { if (window.__probeDowns === undefined) { window.__probeDowns = 0; addEventListener('mousedown', () => { window.__probeDowns++; }, true); } return window.__probeDowns; });
  for (let go = 0; go < 8; go++) {
    const before = await landed();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if (await until(async () => (await landed()) > before, 800, 100)) { if (go) retried.push(`${sel}: ${go}`); return; }
  }
  throw new Error(`a click never reached the app: ${sel}`);
}
/** Edit Source, the text replaced by `src` from the clipboard, Done, all with the mouse. */
async function editSource(src) {
  await openBlockList(block()); await block().getByRole('button', { name: 'Edit Source', exact: true }).click(); await sleep(400);
  const area = block().locator('textarea').first(); await area.waitFor(); await area.click();
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), src);
  await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V'); await sleep(200);
  await block().getByRole('button', { name: 'Done', exact: true }).click(); await sleep(1200);
}
async function closeAll() { await sleep(1200); for (let k = 0; k < 8 && (await page.locator('.canvas-editor-wrapper:visible, .canvas-db-pane:visible').count()); k++) { await cmd('workbench.action.closeActiveEditor'); await sleep(500); } }
async function openPage(id) { await closeAll(); await cmd('canvas.openPage', id); await until(() => page.locator('.canvas-toolblock:visible').count(), 15000); await sleep(800); }
/** A numbered part of the probe: what throws in it is that part's failure, and the next part still runs. */
async function part(n, fn) { try { await fn(); } catch (e) { check(`${n} ran to its end`, false, String(e?.message ?? e).split('\n')[0]); } }

let coast; let ledger; let src = tide('Quillhaven'); let copy = null;

try {
  await launch();
  const on = await setToolEnabled(page, EXT, true); await sleep(2500);
  coast = await cmd('canvas.newPageWithBlock', APP, { src }, 'Coast Notes');
  await until(() => block().count(), 15000); await sleep(800);
  await tap('#b'); await until(async () => (await read('#o')) === '1', 6000); await sleep(1200);
  const kept = blockOf(coast, APP);
  check('0 ground (holds today): the Mini-App kept what it was given ({ n: 1, note }) and the probe tool is on', kept?.config?.state?.note === SECRET && kept.config.state.n === 1 && on === true, { on, state: kept?.config?.state });
  await shot('0-coast-notes');
  ledger = await cmd('canvas.newPageWithBlock', NOTE, { word: 'KESTREL' }, 'Ledger Page');
  check('0 ground (holds today): the probe tool\'s block is drawn on its page', !!(await until(() => page.locator('.probe-note:visible', { hasText: 'NOTE-DRAWN KESTREL' }).count(), 10000)), await page.locator('.canvas-toolblock:visible').first().innerText().catch(() => null));
  // The ground for the search lines: a plain paragraph is found, by the model's search and in the index with the stand-in.
  const made = await tool('canvas_create_page', { title: 'Shore Log', markdown: 'A plover nested by the dunes.' });
  const shore = made.match(/\(id: ([0-9a-f-]{36})/)?.[1]; await closeAll();
  const shoreIndexed = shore ? await reindex(shore) : null;
  check('0 ground (holds today): a page\'s plain words are found by the model\'s page search and in the index (stand-in embeddings)', !!shore && (await finds('plover')).includes(shore) && shoreIndexed === true && indexFinds('plover').includes(shore), { made, shoreIndexed, index: indexFinds('plover') });

  // ── 1: search ─────────────────────────────────────────────────────────────
  await part(1, async () => {
    const byWord = await finds('Quillhaven'); const byTitle = await finds(TITLE);
    check('1 the model\'s page search finds the page by a word the app shows (Quillhaven) and by the app\'s title', byWord.includes(coast) && byTitle.includes(coast), { byWord, byTitle, coast });
    check('1 (holds today) the model\'s page search does not find the page by what the app keeps', !(await finds(SECRET)).includes(coast), await tool('canvas_find_pages', { query: SECRET }));
    const indexed = await reindex(coast);
    check('1 the workspace index holds the app\'s words: its keyword table finds the page by Quillhaven, by "brass lantern" and by the title', indexed === true && indexFinds('Quillhaven').includes(coast) && indexFinds('brass lantern').includes(coast) && indexFinds('Wrenmouth').includes(coast), { indexed, quill: indexFinds('Quillhaven'), title: indexFinds('Wrenmouth'), rows: all("SELECT source_id, substr(content, 1, 200) AS c FROM fts_chunks WHERE source_type = 'page_block'") });
    check('1 (holds today) the index holds nothing of what the app keeps', !indexHolds(SECRET), indexFinds('MARMOSET'));
    const found = byWord[0];
    if (found) await openPage(found);
    check('1 the page the search gives opens with the app showing those words', !!found && found === coast && has(await read('h2'), 'Quillhaven'), { found, h2: found ? await read('h2') : null });
    if (found) await shot('1-found-page');
    // The source changed: the new word is found, the old one is not.
    await openPage(coast); await editSource(tide('Sandpiper')); src = tide('Sandpiper');
    const changed = has(await read('h2'), 'Sandpiper') && blockOf(coast, APP)?.config?.src === src;
    await closeAll(); await reindex(coast);
    const fNew = await finds('Sandpiper'); const fOld = await finds('Quillhaven');
    check('1 after Edit Source the search finds the page by the new word (Sandpiper) and no longer by the old (Quillhaven), in the model\'s search and in the index', changed && fNew.includes(coast) && !fOld.includes(coast) && indexFinds('Sandpiper').includes(coast) && !indexFinds('Quillhaven').includes(coast), { changed, fNew, fOld, iNew: indexFinds('Sandpiper'), iOld: indexFinds('Quillhaven') });
  });

  // ── 2: the chat's read of the page ────────────────────────────────────────
  await part(2, async () => {
    const r = await tool('canvas_read_page', { pageId: coast });
    check('2 the chat\'s read names the block and what it shows, outside the carried comments: "Mini-App", its title, "Sandpiper", "brass lantern"', has(outside(r), 'Mini-App', TITLE, 'Sandpiper', 'brass lantern'), outside(r).slice(-600));
    check('2 the chat\'s read of the page does not hold what the app keeps, anywhere (comments included)', !r.includes(SECRET), r.slice(r.indexOf('<!-- block:'), r.indexOf('<!-- block:') + 400));
    const id = blockOf(coast, APP)?.id;
    const rb = id ? await tool('canvas_read_block', { pageId: coast, blockId: id }) : 'no block id';
    check('2 the chat\'s read of the block alone (canvas_read_block) does not hold what the app keeps either', !!id && !rb.includes(SECRET) && rb.includes(id), rb.slice(0, 500));
    const was = blockOf(coast, APP)?.config;
    const w = await tool('canvas_edit_page', { pageId: coast, markdown: bodyOf(r), mode: 'replace' }); await sleep(1500);
    const now = blockOf(coast, APP)?.config;
    check('2 (holds today) a rewrite of the page from that read (canvas_edit_page, replace, the body as read) keeps the block whole: its source and what it keeps', !!now && now.src === was?.src && JSON.stringify(now.state) === JSON.stringify(was?.state), { w, now: now && { src: now.src?.slice(0, 40), state: now.state } });
  });

  // ── 3: Markdown export, and back ──────────────────────────────────────────
  await part(3, async () => {
    const md = await exportTo(coast, path.join(root, 'coast.md'));
    check('3 the exported Markdown file says the app\'s title and words where a Markdown reader shows them (comments taken out)', !!md && has(outside(md), TITLE, 'Sandpiper', 'brass lantern'), md === null ? 'no file written' : outside(md));
    check('3 (holds today) the file\'s readable part does not show what the app keeps', !!md && !outside(md).includes(SECRET), md && outside(md));
    copy = md ? await pasteInto(md) : null;
    const back = copy ? blockOf(copy, APP) : null; const was = blockOf(coast, APP);
    check('3 (holds today) the file pasted into a new page brings the block back whole: the same source and what it kept', !!back && back.config?.src === was?.config?.src && JSON.stringify(back.config?.state) === JSON.stringify(was?.config?.state), back ? { src: back.config?.src?.slice(0, 60), state: back.config?.state } : { copy, stored: copy && all('SELECT content FROM pages WHERE id = ?', [copy])[0]?.content?.slice(0, 400) });
    if (back) { await openPage(copy); check('3 (holds today) and it runs there with its kept count (1)', (await until(async () => (await read('#o', 1500)) === '1', 10000)) !== null, await read('#o')); }
  });

  // ── 4: another tool's block with a readable ───────────────────────────────
  await part(4, async () => {
    await closeAll();
    const asBefore = await cmd('canvas.getPageMarkdown', ledger);
    check('4 (holds today) another tool\'s block is read by its own readable where the app reads a page as text (canvas.getPageMarkdown)', has(asBefore?.markdown, SAID), asBefore?.markdown);
    const r = await tool('canvas_read_page', { pageId: ledger });
    check('4 the chat\'s read says its readable line outside the carried comments', has(outside(r), SAID), outside(r).slice(-400));
    await reindex(ledger);
    check('4 the search finds its page by its readable words (model\'s search and the index)', (await finds('Heronsgate')).includes(ledger) && indexFinds('Heronsgate').includes(ledger), { model: await finds('Heronsgate'), index: indexFinds('Heronsgate') });
    const md = await exportTo(ledger, path.join(root, 'ledger.md'));
    check('4 the exported Markdown says its readable line where a reader shows it', !!md && has(outside(md), SAID), md === null ? 'no file written' : outside(md));
    const back = md ? blockOf(await pasteInto(md), NOTE) : null;
    check('4 (holds today) and pasted back it is the same block with the same settings', back?.config?.word === 'KESTREL', back);
  });

  // ── 5: its tool turned off ────────────────────────────────────────────────
  await part(5, async () => {
    await closeAll();
    const off = await setToolEnabled(page, EXT, false); await sleep(2500);
    const asText = await cmd('canvas.getPageMarkdown', ledger);
    check('5 (holds today) turned off, its block is said as the note says it: "[Block from Probe Read Lab]"', off === true && has(asText?.markdown, `[Block from ${EXT_NAME}]`) && !has(asText?.markdown, 'Heronsgate'), { off, md: asText?.markdown });
    const r = await tool('canvas_read_page', { pageId: ledger });
    const w = await tool('canvas_edit_page', { pageId: ledger, markdown: bodyOf(r), mode: 'replace' }); await sleep(1500);
    check('5 (holds today) the chat\'s read names its tool, and a rewrite from that read keeps the block whole', has(r, EXT_NAME) && blockOf(ledger, NOTE)?.config?.word === 'KESTREL', { w, r: r.slice(-300), stored: blockOf(ledger, NOTE) });
    const md = await exportTo(ledger, path.join(root, 'ledger-off.md'));
    const back = md ? await pasteInto(md) : null;
    check('5 (holds today) exported and pasted back while off, the block is whole', !!back && blockOf(back, NOTE)?.config?.word === 'KESTREL', { md: md && md.slice(0, 300), back: back && blockOf(back, NOTE) });
    await closeAll(); await setToolEnabled(page, EXT, true); await sleep(2500);
    if (back) await openPage(back);
    check('5 (holds today) turned on again, that pasted block draws', !!back && !!(await until(() => page.locator('.probe-note:visible', { hasText: 'NOTE-DRAWN KESTREL' }).count(), 10000)), back);
  });

  // ── 6: the kept-value limit ───────────────────────────────────────────────
  await part(6, async () => {
    await openPage(coast); await tap('#f'); await until(async () => (await read('#p')) === '30011', 6000); await sleep(1500);
    await openPage(coast);
    const shown = await until(async () => ((await read('#p', 1500)) === '30011' ? '30011' : null), 10000);
    check('6 (holds today) a kept value of 30 KB (under 32 KB) is kept: reopened, the app reads all 30,011 characters back', shown === '30011' && JSON.stringify(blockOf(coast, APP)?.config?.state ?? null).includes(PADEND), { shown: await read('#p') });
    await closeAll();
    const r = await tool('canvas_read_page', { pageId: coast });
    check('6 the chat\'s read does not carry it: no part of the 30 KB value, and the whole read is shorter than the value', !r.includes(PADEND) && !r.includes('x'.repeat(200)) && r.length < 30011, { length: r.length });
  });

  // ── 7: after the app is quit and launched again ───────────────────────────
  await closeAll(); await sleep(1500); await app.close(); app = null;
  await launch();
  await part(7, async () => {
    const r = await tool('canvas_read_page', { pageId: coast });
    check('7 after a relaunch the chat\'s read still says the app\'s words and not what it keeps', has(outside(r), TITLE, 'Sandpiper') && !r.includes(SECRET), outside(r).slice(-300));
    await openPage(coast);
    check('7 (holds today) and the app still runs with what it kept (count 1)', (await until(async () => (await read('#o', 1500)) === '1', 10000)) !== null, await read('#o'));
  });
  check('7 no page errors (holds today)', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await app?.close().catch(() => {});
}
if (retried.length) console.log(`   note: clicks that first went to the page, not the frame (place: times made again): ${retried.join('; ')}`);
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
