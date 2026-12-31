// seed.mjs — builds the two canvas-only habit trackers in the real app, hidden, and photographs them.
//   xvfb-run -a node docs/mockups/habits/seed.mjs <outDir>
// A small tool installed in the throwaway app makes the databases through api.canvas.databases.
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot } from '../../../tests/probes/mockup-app.mjs';
import { setToolEnabled } from '../../../tests/probes/scene.mjs';

const root = path.resolve(process.argv[2]);
const ID = 'probe-lab.habitseed';
const dir = path.join(root, 'app/data/extensions', ID);
await fs.mkdir(dir, { recursive: true });
await fs.writeFile(path.join(dir, 'parallx-manifest.json'), JSON.stringify({ manifestVersion: 1, id: ID, name: 'Habit Seed', version: '0.0.1', publisher: 'probe-lab', description: 'Seeds the mock-up.', main: 'main.js', activationEvents: ['*'], engines: { parallx: '^0.1.0' }, contributes: { commands: [{ id: 'habitSeed.call', title: 'Habit Seed' }] } }));
await fs.writeFile(path.join(dir, 'main.js'), `export async function activate(api, context) { context.subscriptions.push(api.commands.registerCommand('habitSeed.call', (m, ...a) => api.canvas.databases[m](...a))); }\nexport async function deactivate() {}\n`);

const { app, page, wait, run, shot } = await boot(root, { args: ['--force-device-scale-factor=2'] });
if (process.env.DEBUG) { page.on('pageerror', (e) => console.log('ERR', String(e.stack).slice(0, 900))); page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('CON', m.text().slice(0, 500)); }); }
await setToolEnabled(page, ID, true); await wait(1500);
const db = (m, ...a) => run('habitSeed.call', m, ...a);
const sql = (q, p = []) => page.evaluate(({ q, p }) => window.__parallx_workbench__._services.get({ id: 'IDatabaseService' }).run(q, p), { q, p });
const all = (q, p = []) => page.evaluate(({ q, p }) => window.__parallx_workbench__._services.get({ id: 'IDatabaseService' }).all(q, p), { q, p });
const uid = () => crypto.randomUUID();
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

// 40 days, the same for both: 1 done, 0 not. Last character is today.
const HABITS = [
  ['Study', 'book-open', 6, '1101111011111101111110111111011111111111'],
  ['Read', 'book', 7, '0110110111011110111101111011110111111110'],
  ['Paint', 'brush', 3, '0100100010010100001010010001010010010100'],
  ['Walk', 'footprints', 5, '1011010110111011011101101011101101110111'],
  ['Lights Out by 11', 'moon', 5, '0010110011010011101001101110110011011010'],
];
const N = 40;
const view = async (dbId, name, type, config, extra = {}) => {
  const id = uid();
  const r = await sql('INSERT INTO database_views (id, database_id, name, type, sort_order, config, filter_config, sort_config) VALUES (?,?,?,?,?,?,?,?)', [id, dbId, name, type, extra.order ?? 9, JSON.stringify(config), JSON.stringify(extra.filter ?? { conjunction: 'and', rules: [] }), JSON.stringify(extra.sort ?? [])]);
  if (r.error) throw new Error(r.error.message);
  return id;
};
const setPage = async (id, title, icon, nodes) => {
  const r = await sql('UPDATE pages SET title=?, icon=?, content=?, full_width=1, revision=revision+1 WHERE id=?', [title, icon, JSON.stringify({ schemaVersion: 2, doc: { type: 'doc', content: nodes } }), id]);
  if (r.error) throw new Error(r.error.message);
};
const h = (t) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: t }] });
const p = (t) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] });
const linked = (databaseId, viewId) => ({ type: 'linkedDatabase', attrs: { databaseId, viewId } });
const idOf = (info, name) => info.columns.find((c) => c.name === name)?.id;
const colIds = async (dbId) => Object.fromEntries((await all('SELECT id, name FROM database_properties WHERE database_id=?', [dbId])).map((r) => [r.name, r.id]));

// ── 1A: a row is a day, a column is a habit ────────────────────────────────
const pa = await db('createPage', { title: 'Habits' });
const names = HABITS.map((x) => x[0]);
const nDone = names.map((n) => `toNumber(prop("${n}"))`).join(' + ');
const A = await db('create', { title: 'Days', parentPageId: pa.id, columns: [
  { name: 'Name', type: 'title', width: 150 },
  { name: 'Date', type: 'date' },
  ...names.map((n) => ({ name: n, type: 'checkbox', width: n.length > 8 ? 150 : 88 })),
  { name: 'Score', type: 'formula', config: { expression: `repeat("●", ${nDone}) + repeat("○", ${names.length} - (${nDone}))` }, width: 110 },
  { name: 'Is Today', type: 'formula', config: { expression: 'if(prop("Date") == today(), "Today", "")' } },
] });
const label = (d) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
await db('addRows', A.id, Array.from({ length: N }, (_, i) => { const d = at(i - N + 1); return { title: label(d), values: { Date: iso(d), ...Object.fromEntries(HABITS.map((x) => [x[0], x[3][i] === '1'])) } }; }));
const ca = await colIds(A.id);
const widths = { __title: 150, ...Object.fromEntries(names.map((n) => [ca[n], n.length > 8 ? 150 : 88])), [ca.Score]: 104 };
const order = [...names.map((n) => ca[n]), ca.Score];
const hidden = [ca.Date, ca['Is Today']];
const aToday = await view(A.id, 'Today', 'table', { widths, order, hidden }, { filter: { conjunction: 'and', rules: [{ propertyId: ca['Is Today'], op: 'equals', value: 'Today' }] } });
const calc = Object.fromEntries(names.map((n) => [ca[n], 'percent_checked']));
const aDays = await view(A.id, 'All Days', 'table', { widths, order, hidden, calc }, { sort: [{ propertyId: ca.Date, dir: 'desc' }] });
const aCal = await view(A.id, 'Month', 'calendar', { dateProperty: ca.Date, order: [ca.Score], hidden: [...hidden, ...names.map((n) => ca[n])] });
await setPage(pa.id, 'Habits', 'check-check', [h('Today'), linked(A.id, aToday), h('Every Day'), linked(A.id, aDays), p('')]);

// ── 1B: a row is a habit; each day lists the habits done ───────────────────
const pb = await db('createPage', { title: 'Habits' });
const D = await db('create', { title: 'Days', parentPageId: pb.id, columns: [{ name: 'Name', type: 'title', width: 150 }, { name: 'Date', type: 'date' }, { name: 'Is Today', type: 'formula', config: { expression: 'if(prop("Date") == today(), "Today", "")' } }] });
const H = await db('create', { title: 'Habits', parentPageId: pb.id, columns: [{ name: 'Name', type: 'title', width: 180 }, { name: 'Per Week', type: 'number' }] });
await db('ensureColumns', D.id, [{ name: 'Done', type: 'relation', config: { databaseId: H.id, synced: true, syncedWith: null } }]);
await db('ensureColumns', H.id, [{ name: 'Days', type: 'relation', config: { databaseId: D.id, synced: true, syncedWith: null } }]);
const cd = await colIds(D.id); const ch0 = await colIds(H.id);
await sql('UPDATE database_properties SET config=? WHERE id=?', [JSON.stringify({ databaseId: H.id, synced: true, syncedWith: ch0.Days }), cd.Done]);
await sql('UPDATE database_properties SET config=? WHERE id=?', [JSON.stringify({ databaseId: D.id, synced: true, syncedWith: cd.Done }), ch0.Days]);
const has = (k) => `if(includes(prop("Dates"), formatDate(dateSubtract(today(), ${k}, "days"), "YYYY-MM-DD")), "■", "□")`;
const span = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => has(from - i));
const weeks = [3, 2, 1, 0].map((w) => span(w * 7 + 6, w * 7).join(', ')).join(', " ", ');
const wd = 'mod(day(today()) + 6, 7)';
const thisWeek = Array.from({ length: 7 }, (_, k) => `toNumber(and(${wd} >= ${k}, includes(prop("Dates"), formatDate(dateSubtract(today(), ${k}, "days"), "YYYY-MM-DD"))))`).join(' + ');
await db('ensureColumns', H.id, [
  { name: 'Dates', type: 'rollup', config: { relationId: ch0.Days, propertyId: cd.Date, function: 'show_original' } },
  { name: 'Four Weeks', type: 'formula', config: { expression: `concat(${weeks})` } },
  { name: 'This Week', type: 'formula', config: { expression: `format(${thisWeek}) + " of " + format(prop("Per Week")) + " this week"` } },
  { name: 'Level', type: 'formula', config: { expression: '"Level " + format(floor(length(prop("Dates")) / 10) + 1) + "  " + repeat("▰", floor(length(prop("Dates")) % 10)) + repeat("▱", 10 - floor(length(prop("Dates")) % 10))' } },
]);
const hr = await db('addRows', H.id, HABITS.map((x) => ({ title: x[0], values: { 'Per Week': x[2] } })));
const hRows = (await db('listRows', H.id));
const hid = Object.fromEntries(hRows.map((r) => [r.title, r.pageId]));
for (const x of HABITS) await sql('UPDATE pages SET icon=? WHERE id=?', [x[1], hid[x[0]]]);
await db('addRows', D.id, Array.from({ length: N }, (_, i) => { const d = at(i - N + 1); return { title: label(d), values: { Date: iso(d), Done: HABITS.filter((x) => x[3][i] === '1').map((x) => hid[x[0]]) } }; }));
const dRows = await db('listRows', D.id);
const byDate = Object.fromEntries(dRows.map((r) => [r.values.Date, r.pageId]));
await db('updateRows', H.id, HABITS.map((x) => ({ pageId: hid[x[0]], values: { Days: [...x[3]].flatMap((c, i) => (c === '1' ? [byDate[iso(at(i - N + 1))]] : [])) } })));
const ch = await colIds(H.id);
const bToday = await view(D.id, 'Today', 'table', { widths: { __title: 150, [cd.Done]: 560 }, order: [cd.Done], hidden: [cd.Date, cd['Is Today']] }, { filter: { conjunction: 'and', rules: [{ propertyId: cd['Is Today'], op: 'equals', value: 'Today' }] } });
const bCards = await view(H.id, 'Cards', 'gallery', { cardSize: 'medium', order: [ch['Four Weeks'], ch['This Week'], ch.Level], hidden: [ch['Per Week'], ch.Days, ch.Dates] });
await setPage(pb.id, 'Habits', 'check-check', [h('Today'), linked(D.id, bToday), h('My Habits'), linked(H.id, bCards), p('')]);

// ── Pictures ───────────────────────────────────────────────────────────────
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1180, 1500));
await wait(800);
const visible = (sel) => page.evaluate((q) => { const e = Array.from(document.querySelectorAll(q)).find((n) => n.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
for (const [n, id] of [['1A', pa.id], ['1B', pb.id]]) {
  await run('canvas.openPage', id); await wait(3000);
  // A linked database draws when it comes on screen.
  await page.evaluate(() => { const all = Array.from(document.querySelectorAll('.canvas-linked-db')).filter((e) => e.getClientRects().length); all.at(-1)?.scrollIntoView({ block: 'center' }); }); await wait(2500);
  await shot(`${n}-low`);
  if (process.env.DEBUG) console.log(n, await page.evaluate(() => Array.from(document.querySelectorAll('.canvas-linked-db')).filter((e) => e.getClientRects().length).map((e) => e.outerHTML.slice(0, 1800)).at(-1)));
  await page.evaluate(() => { const all = Array.from(document.querySelectorAll('.canvas-linked-db')).filter((e) => e.getClientRects().length); all[0]?.scrollIntoView({ block: 'center' }); }); await wait(1200);
  await shot(n);
}
const cell = await page.evaluate(() => { const e = Array.from(document.querySelectorAll('.canvas-db-relation')).find((n) => n.getClientRects().length); const c = e?.closest('td, [role=gridcell], .canvas-db-cell') ?? e; if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.right - 40, y: r.y + r.height / 2 }; });
if (cell) { await page.mouse.click(cell.x, cell.y); await wait(1200); await shot('1B-pick'); }
console.log(JSON.stringify({ pa: pa.id, pb: pb.id, A: A.id, D: D.id, H: H.id, row: (await db('listRows', H.id)).map((r) => [r.title, r.values['Four Weeks'], r.values['This Week'], r.values.Level]) }, null, 1));
await app.close();
