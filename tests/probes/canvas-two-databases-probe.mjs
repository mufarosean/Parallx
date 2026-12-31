// canvas-two-databases-probe.mjs — a page that shows two databases draws both,
// and each one's controls act on its own. Before, the second threw as it was
// drawn (its controls had the first's ids under one surface) and stayed blank.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/canvas-two-databases-probe.mjs [outDir]
import path from 'node:path';
import fs from 'node:fs/promises';
import { PROJECT_ROOT, launchApp, cmd } from './scene.mjs';

await fs.mkdir(path.join(PROJECT_ROOT, 'test-results'), { recursive: true });
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(PROJECT_ROOT, 'test-results', 'two-databases-'));
const appRoot = path.join(outDir, 'app'), ws = path.join(outDir, 'workspace');
for (const d of [path.join(appRoot, 'data'), ws]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));

const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const { app, page, errors } = await launchApp(appRoot);
page.setDefaultTimeout(8_000);
try {
  const ids = await page.evaluate(async () => {
    const s = window.__parallx_workbench__._services, tools = s.get({ id: 'ILanguageModelToolsService' }), db = s.get({ id: 'IDatabaseService' });
    const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
    const call = async (name, args) => /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(String((await tools.getTool(name).handler(args, token))?.content))?.[0];
    const books = await call('canvas_create_database', { title: 'Books', properties: [{ name: 'Author', type: 'text' }] });
    const films = await call('canvas_create_database', { title: 'Films', properties: [{ name: 'Director', type: 'text' }] });
    await call('canvas_add_database_row', { databaseId: books, title: 'Meditations', values: { Author: 'Marcus Aurelius' } });
    await call('canvas_add_database_row', { databaseId: films, title: 'Ikiru', values: { Director: 'Akira Kurosawa' } });
    const home = crypto.randomUUID();
    // Books twice: one database shown in two places is no different.
    const content = [books, films, books].map((databaseId) => ({ type: 'linkedDatabase', attrs: { databaseId, viewId: '' } }));
    const made = await db.run('INSERT INTO pages (id, title, content, content_schema_version) VALUES (?, ?, ?, 2)', [home, 'Shelf', JSON.stringify({ schemaVersion: 2, doc: { type: 'doc', content: [...content, { type: 'paragraph' }] } })]);
    if (made?.error) throw new Error(made.error.message);
    return { home, films, books };
  });
  check('the page and its databases are made', !!(ids.home && ids.films && ids.books), ids);
  await cmd(page, 'canvas.openPage', ids.home);
  const read = () => page.evaluate(() => Array.from(document.querySelectorAll('.canvas-linked-db')).filter((e) => e.getClientRects().length).map((e) => (e.querySelector('.canvas-db-scroll, table')?.textContent.match(/Meditations|Ikiru/) ?? [''])[0]));
  let shown = [];
  for (let i = 0; i < 40; i++) { shown = await read(); if (shown.length === 3 && shown.every(Boolean)) break; await page.waitForTimeout(200); }
  check('every database on the page shows its rows', JSON.stringify(shown) === '["Meditations","Ikiru","Meditations"]', shown);
  await page.locator('.canvas-linked-db:visible').nth(1).locator('[data-px-id="database.newRow"]').click({ force: true });
  const rows = async () => page.evaluate(async (id) => { const r = await window.__parallx_workbench__._services.get({ id: 'IDatabaseService' }).all('SELECT database_id AS d, COUNT(*) AS n FROM database_pages GROUP BY database_id'); return (r.rows ?? r).map((x) => [x.d === id ? 'Films' : 'Books', x.n]).sort(); }, ids.films);
  let now = []; for (let i = 0; i < 20; i++) { now = await rows(); if (now.some(([, n]) => n > 1)) break; await page.waitForTimeout(200); }
  check('New on the second adds its row to the second', JSON.stringify(now) === '[["Books",1],["Films",2]]', now);
  check('nothing is registered twice', !errors.some((e) => /registered twice/.test(e)), errors.filter((e) => /registered twice/.test(e)));
} catch (e) { check('the probe ran to its end', false, String(e).slice(0, 400)); } finally {
  console.log(`[probe] ${problems.length} problems${problems.length ? `: ${problems.join('; ')}` : ''}`);
  await app.close().catch(() => {});
  process.exitCode = problems.length ? 1 : 0;
}
