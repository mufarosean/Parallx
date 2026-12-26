// autopilot-map-probe.mjs: can Autopilot reach everything on every screen?
//
// Walks every screen the keyboard audit walks (audit-screens.mjs), reads each
// with Autopilot's own reader (ext/autopilot/reader.js) and compares it with
// what is really there. A control fails the map when it
//   missed    looks pressable (a pointer cursor, or the app's scene lists it)
//             and the reader does not list it
//   nameless  is listed, but nothing says what it is
// The bar is none of either. Listed beside them, for the app to mend:
//   twins     share place, kind and name, so only their order tells them apart
//   stood in  hidden from a screen reader because another control does the same
//   sealed    a drawn area or inner page whose content the reader cannot see
//             (docs/master-list/autopilot.md, piece 5)
// The whole map (each screen as Autopilot
// reads it) is written beside the report.
//
// Usage: npm run probes -- autopilot-map     (words after it pick screens)

import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { launchApp, setToolEnabled, PROJECT_ROOT } from './scene.mjs';
import { seedAfterLaunch } from './audit-seed.mjs';
import { EXTS, SCREENS, auditWorkspace, openScreen, stubNativeDialogs } from './audit-screens.mjs';

const out = path.join(PROJECT_ROOT, 'test-results/autopilot-map-probe');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shard = process.env.MAP_SHARD ? process.env.MAP_SHARD.split('/').map(Number) : null;
const HANDS = Number(process.env.MAP_APPS || 3);

/** In the page: read the screen, and look for what the reading leaves out. */
async function look() {
  const run = (id) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id);
  const t = performance.now(); const seen = await run('autopilot.readScreen'); const ms = Math.round(performance.now() - t);
  const words = (x) => (x ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const shown = (e) => { const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 1 || r.right < 1 || r.top > innerHeight - 1 || r.left > innerWidth - 1) return false; const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 2), y = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 2), top = document.elementFromPoint(x, y); return !!top && (e.contains(top) || top === e); };
  const say = (e) => { const s = e.closest('[data-px-surface]'); return `${s?.getAttribute('data-px-surface') ?? '(window)'} :: ${e.tagName.toLowerCase()}${e.getAttribute('role') ? `[${e.getAttribute('role')}]` : ''}${e.getAttribute('data-px-id') ? `#${e.getAttribute('data-px-id')}` : `.${String(e.className?.baseVal ?? e.className).split(' ')[0]}`} "${words(e.getAttribute('aria-label') || e.innerText)}"`; };
  const said = globalThis[Symbol.for('parallx.drawings')]; const says = (e) => { for (let n = e; n; n = n.parentElement) if (said?.has(n)) return true; return false; }; // it says what it has drawn (api.ui.describeDrawing)
  const els = seen.items.map((i) => i.el), listed = new Set(els);
  const covered = (e) => listed.has(e) || els.some((x) => x.contains(e)) || els.some((x) => e.contains(x));
  // An open menu, then a dialog, is all there is to use.
  const menu = [...document.querySelectorAll('[role=menu]')].filter((m) => shown(m) && !m.closest('[data-part-id]') && m.querySelector('[role^=menuitem]')).pop();
  const modal = menu ?? [...document.querySelectorAll('[aria-modal=true],[role=alertdialog]')].filter(shown).pop() ?? document.body;
  const missed = new Set(), stoodIn = new Set(); // aria-hidden: the app says another control does this; listed apart, so it cannot hide a fault
  const note = (e) => (e.closest('[aria-hidden=true]') ? stoodIn : missed).add(say(e));
  for (const e of modal.querySelectorAll('*')) {
    if (e.closest('[contenteditable=true],[inert]') || !shown(e) || getComputedStyle(e).cursor !== 'pointer' || (e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer') || covered(e)) continue;
    note(e);
  }
  for (const e of modal.querySelectorAll('[data-px-id]:not([data-px-surface])')) if (/^(button|input|select|textarea|a)$/i.test(e.tagName) && !e.disabled && shown(e) && !covered(e)) note(e);
  // Twins: only their order tells them apart, and they do not run the same command (two Adds of one list may).
  const command = (e) => { const id = e.getAttribute('data-px-id'); return id?.replace(/^.*[/]/, '') ?? ''; };
  const twins = new Set(); const by = new Map();
  for (const i of seen.items) if (/^\d+ of \d+ with/.test(i.which ?? '')) { const k = `${i.place}: ${i.kind} "${i.name}"`; by.set(k, [...(by.get(k) ?? []), i]); }
  for (const [k, g] of by) if (!(command(g[0].el) && g.every((i) => command(i.el).split('.').pop().slice(0, 6) === command(g[0].el).split('.').pop().slice(0, 6)) && g[0].kind === 'button' && g.length === 2)) twins.add(`${k} ×${g.length}`);
  return { ms, items: seen.items.length, chars: seen.text.length, missed: [...missed], stoodIn: [...stoodIn], nameless: seen.nameless.map(say), twins: [...twins], sealed: [...document.querySelectorAll('canvas,iframe')].filter((e) => shown(e) && e.getBoundingClientRect().width > 120 && !e.closest('[aria-hidden=true]') && !says(e)).map(say), text: seen.text };
}

async function walk() {
  const { appRoot, seedPre } = await auditWorkspace(`map${shard?.[0] ?? ''}`);
  const { app, page } = await launchApp(appRoot);
  const report = [], popups = new Set();
  try {
    await stubNativeDialogs(app);
    for (const id of [...EXTS, 'parallx.autopilot']) await setToolEnabled(page, id, true);
    await page.waitForTimeout(3_000);
    const seedScreens = await seedAfterLaunch(page, seedPre);
    const list = SCREENS.filter((s) => !only.length || only.some((o) => s.join(' ').includes(o))).filter((_, i) => !shard || i % shard[1] === shard[0]);
    for (const [first, ...args] of list) {
      const screen = [first, ...args].join(' ');
      await openScreen(page, first, args, { seedScreens });
      await page.waitForTimeout(1_300);
      const r = await page.evaluate(look).catch((e) => ({ error: String(e).slice(0, 200) }));
      report.push({ screen, ...r });
      // What its controls open: each one that says it opens something, once in a run.
      for (let k = 0; k < 40; k++) {
        const opened = await page.evaluate(async (done) => {
          const run = (id, a) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, a);
          const s = await run('autopilot.readScreen');
          const next = s.items.find((i) => i.does.includes('click') && (/^(menu|dialog|listbox|grid|tree|true)$/.test(i.el.getAttribute('aria-haspopup') ?? '') || i.kind === 'dropdown') && i.el.getAttribute('aria-expanded') !== 'true' && i.el.tagName !== 'SELECT' && !done.includes(`${i.place}|${i.name}`));
          if (!next) return null;
          const r = await run('autopilot.act', { action: 'click', target: next.n });
          return { key: `${next.place}|${next.name}`, ok: r.ok, why: r.why };
        }, [...popups]).catch(() => null);
        if (!opened) break;
        popups.add(opened.key);
        const p = await page.evaluate(look).catch((e) => ({ error: String(e).slice(0, 200) }));
        report.push({ screen: `${screen} > ${opened.key}`, popup: true, unpressed: opened.ok ? [] : [`${opened.key}: ${opened.why}`], ...p });
        await page.keyboard.press('Escape'); await page.waitForTimeout(150);
        if (k % 6 === 5) { await openScreen(page, first, args, { seedScreens }); await page.waitForTimeout(500); }
      }
    }
  } finally { await app.close().catch(() => {}); }
  return report;
}

await fs.mkdir(out, { recursive: true });
if (shard) { await fs.writeFile(path.join(out, `part-${shard[0]}.json`), JSON.stringify(await walk())); process.exit(0); }

let report;
if (only.length) report = await walk();
else {
  for (let i = 0; i < HANDS; i++) await fs.rm(path.join(out, `part-${i}.json`), { force: true });
  await Promise.all(Array.from({ length: HANDS }, (_, i) => new Promise((done) => spawn(process.execPath, [import.meta.filename], { env: { ...process.env, MAP_SHARD: `${i}/${HANDS}` }, stdio: ['ignore', 'ignore', 'inherit'] }).on('exit', done))));
  report = [];
  for (let i = 0; i < HANDS; i++) report.push(...JSON.parse(await fs.readFile(path.join(out, `part-${i}.json`), 'utf8').catch(() => '[]')));
}
await fs.writeFile(path.join(out, 'map.json'), JSON.stringify(report, null, 1));
await fs.writeFile(path.join(out, 'map.txt'), report.map((r) => `######## ${r.screen}\n${r.text ?? r.error}`).join('\n\n\n'));

const wanted = SCREENS.filter((s) => !only.length || only.some((o) => s.join(' ').includes(o))).length;
const distinct = (k) => { const m = new Map(); for (const r of report) for (const x of r[k] ?? []) m.set(x, [...(m.get(x) ?? []), r.screen]); return [...m].sort((a, b) => b[1].length - a[1].length); };
const check = (name, ok, detail = '') => { console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`); if (!ok) process.exitCode = 1; };
const good = report.filter((r) => !r.error && !r.popup), pops = report.filter((r) => r.popup), n = good.reduce((a, r) => a + r.items, 0);
console.log(`[map] ${good.length} screens and ${pops.length} things they open, ${n} controls read; longest screen ${Math.max(0, ...good.map((r) => r.chars))} characters, slowest read ${Math.max(0, ...good.map((r) => r.ms))} ms`);
check('every screen was read', good.length === wanted, `${good.length} of ${wanted}${report.filter((r) => r.error && !r.popup).slice(0, 3).map((r) => `; ${r.screen}: ${r.error}`).join('')}`);
for (const [k, name] of [['unpressed', 'every control that opens something can be pressed'], ['missed', 'nothing pressable is missing from the reading'], ['nameless', 'every control says what it is']]) {
  const d = distinct(k); check(name, !d.length, `${d.length} distinct`);
  for (const [x, at] of d.slice(0, 40)) console.log(`   ${k}: ${x}   ×${at.length} ${at[0]}`);
}
for (const [k, why] of [['twins', 'names shared by controls that only their order tells apart (a finding about the app, not a gap in the reach)'], ['stoodIn', 'controls hidden from the reading because another does the same'], ['sealed', 'drawn areas the reader cannot see into (piece 5)']]) { const d = distinct(k); console.log(`[map] ${d.length} ${why}`); for (const [x, at] of d) console.log(`   ${x}   ×${at.length} ${at[0]}`); }
process.exit(process.exitCode ?? 0);
