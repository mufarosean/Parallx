// chat-memory-archive-probe.mjs — the AI's memory never fills up: at the index's cap the least-used
// lessons move, word for word, to an archive the memory search reads, and one can be put back.
//
// Boots the built app hidden with a new profile and workspace whose index cap is small, calls the
// memory tools as the model calls them, and reads the files on disk and the knowledge index.
//
// No language model here: the tools are called directly, and a stand-in answers the embedding
// calls (embedding-stand-in.mjs). This proves the files and the search plumbing, not that his
// model chooses to open the right lesson.
//
//   npm run probes -- chat-memory-archive
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';
import { requireEmbeddingStandIn } from './embedding-stand-in.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
// A small index (his setting, memory.indexCapChars), so a handful of lessons fills it. Indexing stays on.
const CAP = 700;
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { memory: { indexCapChars: CAP }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
// Hidden is the default in test mode (electron/main.cjs). Never set PARALLX_SHOW_WINDOW without his word.

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const standIn = await requireEmbeddingStandIn();

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
}
const wait = (ms) => page.waitForTimeout(ms);
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(400); } return got; };
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const svc = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  const result = await svc.invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return { content: String(result?.content ?? ''), isError: !!result?.isError };
}, { name, args });
const memoryDir = path.join(workspace, '.parallx/memory');
const read = async (name) => { try { return await fs.readFile(path.join(memoryDir, name), 'utf8'); } catch { return ''; } };
const lessonLines = (text) => text.split('\n').filter((l) => /^- \[[^\]]+\]\(lessons\/[^)]+\.md\) — /.test(l));
const slugOf = (line) => /\(lessons\/([^)]+)\.md\)/.exec(line)[1];
const lesson = (n) => ({ slug: `lesson-${n}`, description: `When working on topic number ${n}, with its own particular wording kept: item ${n}.`, entry: `## Rule ${n}\n\nAlways do the thing numbered ${n}. The password for this lesson is zebra${n}quartz.` });
const add = (n) => tool('memory_write', { file: 'lesson', action: 'add', ...lesson(n) });
const search = (query) => page.evaluate(async (query) => {
  const svc = window.__parallx_workbench__._services.get({ id: 'IRetrievalService' });
  // The relevance floor is set for his embedding model; the stand-in's likeness means nothing, so it is lifted.
  return (await svc.retrieve(query, { minRelevance: 0, internalArtifactPolicy: 'include' })).map((r) => ({ source: r.sourceId, text: r.text }));
}, query);

try {
  await launch();

  // ── Fill the index ──
  const first = await add(1);
  check('a lesson is written: its file and its line in the index', !first.isError && lessonLines(await read('MEMORY.md')).length === 1 && (await read('lessons/lesson-1.md')).includes('zebra1quartz'), first.content);
  let n = 1;
  while ((await read('MEMORY-ARCHIVE.md')) === '' && n < 30) {
    n++;
    // Lesson 1 is opened each round, so it is the most used; lesson 2 never is.
    await tool('memory_read', { name: 'lesson-1' });
    const res = await add(n);
    if (res.isError) { check(`lesson ${n} is added though the index is full`, false, res.content.slice(0, 400)); break; }
  }
  const index = await read('MEMORY.md');
  const archive = await read('MEMORY-ARCHIVE.md');
  check('past the cap nothing was refused: the index made room', n < 30 && lessonLines(archive).length >= 1, { n, archive: archive.slice(0, 200) });
  check(`the index is within its cap of ${CAP} characters`, index.length <= CAP, index.length);
  const movedLine = lessonLines(archive)[0] ?? '';
  const moved = movedLine ? slugOf(movedLine) : '';
  const expected = lesson(Number(moved.replace('lesson-', '')));
  check('what moved is a least-used lesson, never the one opened every round', !!moved && moved !== 'lesson-1' && lessonLines(index).some((l) => slugOf(l) === 'lesson-1'), { moved, index: lessonLines(index).map(slugOf) });
  check('its line is in the archive word for word', movedLine === `- [Lesson ${moved.replace('lesson-', '')}](lessons/${moved}.md) — ${expected.description}`, movedLine);
  check('every lesson is in exactly one of the two files', (() => { const all = [...lessonLines(index), ...lessonLines(archive)].map(slugOf).sort(); return all.length === n && new Set(all).size === n; })(), { index: lessonLines(index).map(slugOf), archive: lessonLines(archive).map(slugOf), n });
  check('the archived lesson\'s body is where it was, untouched', (await read(`lessons/${moved}.md`)).includes(expected.entry.split('\n').pop()), (await read(`lessons/${moved}.md`)).slice(0, 200));
  const last = await add(n + 1); n++;
  check('the tool tells the model what moved and how to get it back', /moved, word for word, to MEMORY-ARCHIVE\.md: lesson-\d+/.test(last.content) && last.content.includes('action=restore'), last.content);

  // ── Before each answer, memory is searched by meaning (his setting, memory.autoRecall), and not when he turns that off ──
  const recall = (on) => page.evaluate(async (on) => {
    const dbg = window.__parallx_chat_debug__;
    if (on !== null) { await dbg.updateWorkspaceOverride({ memory: { autoRecall: on } }); await new Promise((r) => setTimeout(r, 300)); }
    const svc = window.__parallx_workbench__._services.get({ id: 'ICanonicalMemorySearchService' });
    const real = svc.search.bind(svc); let asked = 0; let found = 0;
    svc.search = async (...a) => { asked++; const r = await real(...a); found = r.length; return r; };
    try { const text = await dbg.recallMemories('What should I do about topic number 1?'); return { setting: dbg.getEffectiveConfig().memory.autoRecall, asked, found, text: String(text || '').slice(0, 200) }; } finally { svc.search = real; }
  }, on);
  const recalledByDefault = await recall(null);
  check('the chat\'s recall before an answer searches memory by meaning, with the setting on as it comes', recalledByDefault.setting === true && recalledByDefault.asked === 1, recalledByDefault);
  const recalledOff = await recall(false);
  check('with the setting turned off it does not search, and still hands over the memory files as before', recalledOff.setting === false && recalledOff.asked === 0 && recalledOff.text.length > 0, recalledOff);
  const recalledOn = await recall(true);
  check('turned on again, it searches again', recalledOn.setting === true && recalledOn.asked === 1, recalledOn);

  // ── The model can still reach an archived lesson ──
  const opened = await tool('memory_read', { name: moved });
  check('memory_read opens an archived lesson by its name', !opened.isError && opened.content.includes(expected.entry.split('\n').pop()), opened.content.slice(0, 300));
  const whole = await tool('memory_read', {});
  check('reading the index says how many lessons are in the archive', /older lessons? (is|are) in MEMORY-ARCHIVE\.md/.test(whole.content), whole.content.slice(-400));
  const indexed = await until(async () => { const r = await search(`topic number ${moved.replace('lesson-', '')} particular wording`); return r.some((x) => x.source === '.parallx/memory/MEMORY-ARCHIVE.md' && x.text.includes(expected.description)) ? r : null; }, 90000);
  check('the archive is in the knowledge index: a search by the lesson\'s words brings its line back', !!indexed, (await search(`topic number ${moved.replace('lesson-', '')}`)).map((r) => [r.source, r.text.slice(0, 80)]));
  const found = await tool('memory_search', { query: `topic number ${moved.replace('lesson-', '')} particular wording item` });
  check('memory_search (the model\'s tool, with the app\'s own relevance floor) answers without an error', !found.isError, found.content.slice(0, 300));
  console.log(`  note memory_search with the stand-in's vectors returned: ${found.content.split('\n')[0]}`);

  // ── Restore ──
  const back = await tool('memory_write', { file: 'lesson', action: 'restore', slug: moved });
  const index2 = await read('MEMORY.md');
  const archive2 = await read('MEMORY-ARCHIVE.md');
  check('restore puts the line back in the index as it was written', !back.isError && lessonLines(index2).includes(movedLine), { back: back.content, index: lessonLines(index2).map(slugOf) });
  check('and out of the archive, with the index still within its cap', !lessonLines(archive2).some((l) => slugOf(l) === moved) && index2.length <= CAP, { archive: lessonLines(archive2).map(slugOf), length: index2.length });
  check('still every lesson in exactly one file, none lost', (() => { const all = [...lessonLines(index2), ...lessonLines(archive2)].map(slugOf).sort(); return all.length === n && new Set(all).size === n; })(), { index: lessonLines(index2).map(slugOf), archive: lessonLines(archive2).map(slugOf), n });
  const none = await tool('memory_write', { file: 'lesson', action: 'restore', slug: 'lesson-1' });
  check('restoring a lesson that is not archived is refused in words', none.isError && none.content.includes('not in MEMORY-ARCHIVE.md'), none.content);

  // ── After a restart the two tiers are as they were ──
  await app.close(); await launch();
  check('after the app is closed and opened, the index and the archive are unchanged', (await read('MEMORY.md')) === index2 && (await read('MEMORY-ARCHIVE.md')) === archive2, null);
  const again = await tool('memory_read', { name: slugOf(lessonLines(archive2)[0]) });
  check('and an archived lesson still opens', !again.isError && /zebra\d+quartz/.test(again.content), again.content.slice(0, 200));
  await page.evaluate((p) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('file.openFile', p), path.join(memoryDir, 'MEMORY-ARCHIVE.md'));
  await wait(1500);
  await screenshot(app, page, path.join(shots, '1-the-archive.png'), { keepFocus: true });
  check('the stand-in was asked for embeddings (no model answered)', standIn.embedded() > 0, standIn.embedded());
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await screenshot(app, page, path.join(shots, 'stopped.png'), { keepFocus: true }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
  standIn.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
