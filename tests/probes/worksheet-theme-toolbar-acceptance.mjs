// worksheet-theme-toolbar-acceptance.mjs — @acceptance for the bug the owner
// reported on 2026-11-29, in his words:
//   "I noticed an issue, changing a worksheet between light and dark mode,
//    the toolbar changes."
//
// Written from the report before the fix, by a verifier who is not the
// builder. The builder does not edit this file.
//
// What it holds the app to. Flipping a worksheet's sheet between dark and
// light (and back) changes the SHEET only. Every bar outside the sheet stays
// exactly as it was:
//   - the app's toolbar over the sheet (.ws-toolbar),
//   - the header bar (.ws-pane__headerhost: the scratch bar, or a problem's
//     header): its visible controls by accessible name and in order, each
//     control's size and position, and the computed colours of the bars and
//     of their controls,
//   - the selection (touch) bar (.ws-touchbar), shown or hidden as it was.
// The one thing allowed to change is the theme control's own name and icon on
// the scratch sheet's bar (Dark Sheet/moon <-> Light Sheet/sun).
// Where:
//   S. the scratch sheet (worksheet.openScratch), flipped by the bar's Dark
//      Sheet button, both ways;
//   P. a Problem Bank problem (seeded bank), flipped from the header's More
//      Actions menu ("Dark Sheet" / "Light Sheet"), both ways: the menu entry
//      is still there after the first flip and is named the other way;
//   Q. a problem inside a quiz (worksheet.openQuiz on the seeded open quiz),
//      flipped the same way (app dark only);
//   A. the appearance setting 'app' (follow the app): the app switched light
//      and back with a problem open leaves the header's controls, sizes and
//      positions as they were (colours of app chrome follow the app, so only
//      after the round trip must they equal the start), and the sheet follows.
// S and P run with the app in dark and again in light. Each flip also checks
// that the sheet itself flipped (the engine's univer-dark class on <html> and
// the formula bar's background, dark <-> light).
// Measuring: CSS transitions are turned off (a hidden window does not advance
// them), the mouse is moved off the bars and focus is blurred before reading.
// The app's light/dark is switched as the other probes do, by the root's
// data-px-mode attribute (dark is no attribute), which is what the app's own
// appearance code writes.
// Screenshots of the header and toolbar before and after each flip go to
// <outDir>/shots; look at them.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/worksheet-theme-toolbar-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmd, setSetting, menuRows, screenshot } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'tests', '.tmp-worksheet-theme-toolbar');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace'); const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
try { await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }

let passed = 0; const failed = [];
const check = (name, ok, got) => {
  console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
  if (ok) passed += 1; else failed.push(name);
};

let app; let page; let errors = [];
const wait = (ms) => page.waitForTimeout(ms);
const THEME_NAMES = ['Dark Sheet', 'Light Sheet'];

async function launch() {
  ({ app, page, errors } = await launchApp(appRoot));
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await wait(1_500);
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
}

/** The app's light/dark, as the app's appearance code paints it. */
async function setAppMode(mode) {
  await page.evaluate((mode) => {
    const r = document.documentElement;
    if (mode === 'light') r.setAttribute('data-px-mode', 'light'); else r.removeAttribute('data-px-mode');
    r.style.colorScheme = mode;
  }, mode);
  await wait(900);
}

/** Closes every editor tab. */
async function closeAll() {
  for (let i = 0; i < 12; i++) {
    const n = await page.evaluate(() => [...document.querySelectorAll('.editor-group .ui-tab')].filter((t) => t.getClientRects().length && !t.classList.contains('ui-tab--leaving')).length);
    if (!n) return;
    await cmd(page, 'workbench.action.closeActiveEditor'); await wait(400);
  }
}

/** The visible sheet pane in the active editor: everything outside the sheet, and the sheet's own look. */
const read = () => page.evaluate(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const group = document.querySelector('.editor-group .ui-tab--active')?.closest('.editor-group') ?? document;
  const pane = [...group.querySelectorAll('.ws-pane')].filter((p) => vis(p) && p.querySelector('.ws-pane__sheet')).pop() ?? null;
  if (!pane) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
  const look = (e) => { const s = getComputedStyle(e); return { color: s.color, bg: s.backgroundColor, border: `${s.borderTopColor} ${s.borderBottomColor}`, shadow: s.boxShadow, opacity: s.opacity }; };
  // The accessible name as a screen reader computes it for these controls: aria-label, else the text, else the
  // tooltip (the app's tooltip code moves a hovered title into data-parallx-title; that is not a change).
  const nameOf = (e) => (e.getAttribute('aria-label') || (e.textContent || '').trim() || e.getAttribute('title') || e.getAttribute('data-parallx-title') || '').replace(/\s+/g, ' ').trim();
  const iconOf = (e) => { const svg = e.querySelector('svg'); if (!svg) return ''; const s = svg.innerHTML.replace(/\s+/g, ''); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };
  const controls = (container) => (container ? [...container.querySelectorAll('button, [role="button"], input, select, [role="combobox"]')].filter(vis).map((e) => ({
    name: nameOf(e), pxId: e.getAttribute('data-px-id') ?? '', box: box(e), look: look(e), icon: iconOf(e),
    pressed: e.getAttribute('aria-pressed'), disabled: !!e.disabled || e.getAttribute('aria-disabled') === 'true',
  })) : []);
  const barsIn = (container) => (container ? [container, ...container.querySelectorAll('*')].filter((e) => vis(e) && !e.closest('button, [role="button"]') && (e === container || e.children.length > 0)).slice(0, 40).map((e) => ({ cls: String(e.className ?? '').slice(0, 60), box: box(e), look: look(e) })) : []);
  const headerHost = pane.querySelector('.ws-pane__headerhost');
  const toolbar = pane.querySelector('.ws-toolbar');
  const touch = pane.querySelector('.ws-touchbar');
  const sheet = pane.querySelector('.ws-pane__sheet');
  const fbar = sheet?.querySelector('[data-u-comp="formula-bar"]');
  const fbarBg = fbar ? getComputedStyle(fbar).backgroundColor : null;
  return {
    header: headerHost ? { box: box(headerHost), kind: headerHost.firstElementChild ? String(headerHost.firstElementChild.className) : '', bars: barsIn(headerHost), controls: controls(headerHost) } : null,
    toolbar: toolbar ? { shown: vis(toolbar), box: vis(toolbar) ? box(toolbar) : null, bars: barsIn(toolbar), controls: controls(toolbar) } : null,
    touch: touch ? { shown: vis(touch) && !touch.hidden, box: vis(touch) ? box(touch) : null, controls: controls(touch) } : null,
    sheet: { univerDark: document.documentElement.classList.contains('univer-dark'), fbarBg, sheetBox: sheet ? box(sheet) : null },
  };
});
const lum = (rgb) => { const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(rgb ?? ''); return m ? (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255 : null; };
const sheetDark = (s) => !!s && s.sheet.univerDark && lum(s.sheet.fbarBg) != null && lum(s.sheet.fbarBg) < 0.5;
const sheetLight = (s) => !!s && !s.sheet.univerDark && lum(s.sheet.fbarBg) != null && lum(s.sheet.fbarBg) >= 0.5;
const names = (s) => (s?.header?.controls ?? []).map((c) => c.name);
const tnames = (s) => (s?.toolbar?.controls ?? []).map((c) => c.name);

/** Every difference outside the sheet between two reads; `themeAllowed` lets the theme control's name and icon change. */
function diff(a, b, { themeAllowed = false, colours = true } = {}) {
  const out = [];
  if (!a || !b) return ['no sheet pane read'];
  const ctl = (where, ca, cb) => {
    const na = ca.map((c) => (themeAllowed && THEME_NAMES.includes(c.name) ? '<theme>' : c.name));
    const nb = cb.map((c) => (themeAllowed && THEME_NAMES.includes(c.name) ? '<theme>' : c.name));
    if (JSON.stringify(na) !== JSON.stringify(nb)) { out.push(`${where} controls ${JSON.stringify(ca.map((c) => c.name))} -> ${JSON.stringify(cb.map((c) => c.name))}`); return; }
    ca.forEach((x, i) => {
      const y = cb[i]; const theme = themeAllowed && THEME_NAMES.includes(x.name);
      if (JSON.stringify(x.box) !== JSON.stringify(y.box)) out.push(`${where} "${x.name}" box ${x.box} -> ${y.box}`);
      if (colours && JSON.stringify(x.look) !== JSON.stringify(y.look)) out.push(`${where} "${x.name}" look ${JSON.stringify(x.look)} -> ${JSON.stringify(y.look)}`);
      if (!theme && x.icon !== y.icon) out.push(`${where} "${x.name}" icon changed`);
      if (x.pxId !== y.pxId || x.pressed !== y.pressed || x.disabled !== y.disabled) out.push(`${where} "${x.name}" id/pressed/disabled ${x.pxId}/${x.pressed}/${x.disabled} -> ${y.pxId}/${y.pressed}/${y.disabled}`);
    });
  };
  const bars = (where, ba, bb) => {
    if (ba.length !== bb.length) { out.push(`${where} bar elements ${ba.length} -> ${bb.length}`); return; }
    ba.forEach((x, i) => {
      const y = bb[i];
      if (x.cls !== y.cls) out.push(`${where} element ${i} class "${x.cls}" -> "${y.cls}"`);
      else if (JSON.stringify(x.box) !== JSON.stringify(y.box)) out.push(`${where} .${x.cls.split(' ')[0]} box ${x.box} -> ${y.box}`);
      else if (colours && JSON.stringify(x.look) !== JSON.stringify(y.look)) out.push(`${where} .${x.cls.split(' ')[0]} look ${JSON.stringify(x.look)} -> ${JSON.stringify(y.look)}`);
    });
  };
  if (!a.header || !b.header) out.push(`header ${!!a.header} -> ${!!b.header}`);
  else {
    if (a.header.kind !== b.header.kind) out.push(`header kind "${a.header.kind}" -> "${b.header.kind}"`);
    if (JSON.stringify(a.header.box) !== JSON.stringify(b.header.box)) out.push(`header box ${a.header.box} -> ${b.header.box}`);
    ctl('header', a.header.controls, b.header.controls);
    bars('header', a.header.bars, b.header.bars);
  }
  if (!a.toolbar || !b.toolbar) out.push(`toolbar ${!!a.toolbar} -> ${!!b.toolbar}`);
  else {
    if (a.toolbar.shown !== b.toolbar.shown || JSON.stringify(a.toolbar.box) !== JSON.stringify(b.toolbar.box)) out.push(`toolbar shown/box ${a.toolbar.shown}/${a.toolbar.box} -> ${b.toolbar.shown}/${b.toolbar.box}`);
    ctl('toolbar', a.toolbar.controls, b.toolbar.controls);
    bars('toolbar', a.toolbar.bars, b.toolbar.bars);
  }
  if (!!a.touch !== !!b.touch || (a.touch && (a.touch.shown !== b.touch.shown || JSON.stringify(a.touch.controls.map((c) => c.name)) !== JSON.stringify(b.touch.controls.map((c) => c.name))))) out.push(`touch bar ${JSON.stringify(a.touch && { shown: a.touch.shown, n: a.touch.controls.length })} -> ${JSON.stringify(b.touch && { shown: b.touch.shown, n: b.touch.controls.length })}`);
  if (JSON.stringify(a.sheet.sheetBox) !== JSON.stringify(b.sheet.sheetBox)) out.push(`sheet area box ${a.sheet.sheetBox} -> ${b.sheet.sheetBox}`);
  return out;
}

/** Mouse off the bars (onto the lower part of the sheet), focus cleared, then read. */
async function settle(ms = 1_200) {
  await wait(ms);
  const at = await page.evaluate(() => {
    const group = document.querySelector('.editor-group .ui-tab--active')?.closest('.editor-group') ?? document;
    const sh = [...group.querySelectorAll('.ws-pane__sheet')].filter((e) => e.getClientRects().length).pop();
    if (!sh) return { x: 700, y: 860 }; const r = sh.getBoundingClientRect(); return { x: r.x + r.width * 0.75, y: r.y + r.height * 0.7 };
  });
  await page.mouse.move(at.x, at.y);
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await wait(400);
  return read();
}

/** The window, header and toolbar in view (a clipped capture of the hidden window tiles stale frames, so the whole window). */
async function shot(name) {
  await screenshot(app, page, path.join(shots, `${name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+(?=-)/g, '')}.png`));
}

const centreOf = (sel) => page.evaluate((sel) => {
  const group = document.querySelector('.editor-group .ui-tab--active')?.closest('.editor-group') ?? document;
  const e = [...group.querySelectorAll(sel)].filter((x) => x.getClientRects().length).pop();
  if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, sel);
async function clickSel(sel, ms = 800) {
  const at = await centreOf(sel); if (!at) return false;
  await page.mouse.click(at.x, at.y); await wait(ms); return true;
}

/** Opens the header's More Actions menu and returns the theme row's label (or null), leaving the menu open. */
async function openMoreTheme() {
  if (!await clickSel('.ws-pane__headerhost [data-px-id="worksheet.sheet.more"]', 600)) return { opened: false, label: null, rows: null };
  const rows = await menuRows(page);
  const row = rows?.find((r) => THEME_NAMES.includes(r.label)) ?? null;
  return { opened: !!rows, label: row?.label ?? null, rows: rows?.map((r) => r.label) ?? null, id: row?.id ?? null };
}
/** Presses a menu row by its id with the mouse. */
async function pressRow(id) {
  const at = await page.evaluate((id) => { const els = [...document.querySelectorAll(`[data-px-id="${CSS.escape(id)}"]`)].filter((e) => e.getClientRects().length); const e = els[els.length - 1]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, id);
  if (!at) return false;
  await page.mouse.click(at.x, at.y); return true;
}

async function openProblem() {
  await cmd(page, 'worksheet.bank'); await wait(2_000);
  // The first paper's group, expanded by a click unless a row already shows (the bank remembers it open).
  if (!await centreOf('.ws-bankrow')) await clickSel('.ws-list__group', 1_000);
  const ok = await clickSel('.ws-bankrow', 300);
  if (ok) await wait(3_500);
  return ok;
}
async function waitSheet() {
  await page.waitForFunction(() => [...document.querySelectorAll('.ws-pane__sheet [data-u-comp="formula-bar"]')].some((e) => e.getClientRects().length), null, { timeout: 30_000 }).catch(() => {});
}

/** S: the scratch sheet, flipped by its bar's theme button, both ways. */
async function scratchFlips(tag) {
  await closeAll(); await setSetting(page, 'worksheet.sheetAppearance', 'light');
  await cmd(page, 'worksheet.openScratch'); await waitSheet();
  const a = await settle(1_500); await shot(`${tag}-scratch-1-light`);
  check(`${tag} S0 the scratch sheet opens light, with its bar and the toolbar`, sheetLight(a) && !!a.header && a.toolbar?.shown && names(a).includes('Dark Sheet'), a && { header: names(a), toolbar: tnames(a).length, sheet: a.sheet });
  const press1 = await clickSel('.ws-pane__headerhost [data-px-id="worksheet.sheetTheme"]', 300);
  const b = await settle(); await shot(`${tag}-scratch-2-dark`);
  check(`${tag} S1 Dark Sheet on the scratch bar turns the sheet dark`, press1 && sheetDark(b), { press1, sheet: b?.sheet });
  const d1 = diff(a, b, { themeAllowed: true });
  check(`${tag} S2 light -> dark: every bar outside the sheet unchanged (scratch)`, d1.length === 0, d1.slice(0, 8));
  check(`${tag} S3 the theme control now reads Light Sheet, with another icon`, names(b).includes('Light Sheet') && !names(b).includes('Dark Sheet'), names(b));
  const press2 = await clickSel('.ws-pane__headerhost [data-px-id="worksheet.sheetTheme"]', 300);
  const c = await settle(); await shot(`${tag}-scratch-3-light`);
  check(`${tag} S4 Light Sheet turns the scratch sheet light again`, press2 && sheetLight(c), { press2, sheet: c?.sheet });
  const d2 = diff(b, c, { themeAllowed: true });
  check(`${tag} S5 dark -> light: every bar outside the sheet unchanged (scratch)`, d2.length === 0, d2.slice(0, 8));
  const d3 = diff(a, c);
  check(`${tag} S6 after the round trip the scratch bars equal the start exactly, theme control included`, d3.length === 0, d3.slice(0, 8));
}

/** P / Q: a problem (in its own tab, or in a quiz), flipped from More Actions, both ways. */
async function problemFlips(tag, open, label) {
  await closeAll(); await setSetting(page, 'worksheet.sheetAppearance', 'light');
  const opened = await open(); await waitSheet();
  const a = await settle(1_500); await shot(`${tag}-${label}-1-light`);
  check(`${tag} ${label}0 the ${label === 'P' ? 'problem' : 'quiz problem'} opens light, with its header (More Actions) and the toolbar`, opened && sheetLight(a) && names(a).includes('More Actions') && a.toolbar?.shown, a && { opened, header: names(a), kind: a.header?.kind, sheet: a.sheet });
  let m = await openMoreTheme();
  check(`${tag} ${label}1 More Actions has the entry Dark Sheet`, m.label === 'Dark Sheet', m);
  if (m.id) await pressRow(m.id); else await page.keyboard.press('Escape');
  const b = await settle(); await shot(`${tag}-${label}-2-dark`);
  check(`${tag} ${label}2 choosing it turns the sheet dark`, !!m.id && sheetDark(b), { sheet: b?.sheet });
  const d1 = diff(a, b);
  check(`${tag} ${label}3 light -> dark: the header's controls stay ${JSON.stringify(names(a))}`, JSON.stringify(names(a)) === JSON.stringify(names(b)), { before: names(a), after: names(b) });
  check(`${tag} ${label}4 light -> dark: every bar outside the sheet unchanged (names, order, sizes, positions, colours, toolbar, touch bar)`, d1.length === 0, d1.slice(0, 8));
  m = await openMoreTheme();
  check(`${tag} ${label}5 after the flip, More Actions is still there and its entry now reads Light Sheet`, m.label === 'Light Sheet', m);
  if (m.id) await pressRow(m.id); else await page.keyboard.press('Escape');
  const c = await settle(); await shot(`${tag}-${label}-3-light`);
  check(`${tag} ${label}6 choosing it turns the sheet light again`, !!m.id && sheetLight(c), { sheet: c?.sheet });
  const d2 = diff(b, c);
  // Only a flip that happened counts: with no menu entry to press, nothing changed and nothing is proved.
  check(`${tag} ${label}7 dark -> light (pressed from the same More Actions entry): every bar outside the sheet unchanged`, !!m.id && d2.length === 0, { pressed: !!m.id, diff: d2.slice(0, 8) });
  const d3 = diff(a, c);
  check(`${tag} ${label}8 after the round trip the header and toolbar equal the start exactly`, d3.length === 0, d3.slice(0, 8));
}

// ── Seed: run 1 makes and migrates the database; then a synthetic bank ──
await launch();
await cmd(page, 'worksheet.open'); await wait(2_000);
await app.close(); app = null;
const electronBin = path.join(PROJECT_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const seed = spawnSync(electronBin, [path.join(PROJECT_ROOT, 'tests', 'probes', 'worksheet-seed.cjs'), path.join(ws, '.parallx', 'data.db')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', shell: process.platform === 'win32' });
console.log(`[seed] ${(seed.stdout || '').trim()} ${(seed.stderr || '').trim()}`);

try {
  await launch();
  for (const mode of ['dark', 'light']) {
    await setAppMode(mode);
    const tag = `[app ${mode}]`;
    await scratchFlips(tag);
    await problemFlips(tag, openProblem, 'P');
    if (mode === 'dark') await problemFlips(tag, async () => { const r = await cmd(page, 'worksheet.openQuiz', 'q-open'); await wait(4_000); return r === true; }, 'Q');
  }

  // ── A. Sheet appearance 'app': the app flips with a problem open ──
  await setAppMode('dark'); await closeAll();
  await setSetting(page, 'worksheet.sheetAppearance', 'app');
  const opened = await openProblem(); await waitSheet();
  const a = await settle(1_500); await shot('app-follow-1-dark');
  check('[follow app] A0 with the setting "app" and the app dark, the problem\'s sheet is dark', opened && sheetDark(a), a && { opened, sheet: a.sheet, header: names(a) });
  await setAppMode('light');
  const b = await settle(); await shot('app-follow-2-light');
  check('[follow app] A1 the app switched light: the sheet follows to light', sheetLight(b), b?.sheet);
  const d1 = diff(a, b, { colours: false });
  check(`[follow app] A2 the app switched light: the header's controls stay ${JSON.stringify(names(a))}, same sizes and places, toolbar the same`, d1.length === 0, d1.slice(0, 8));
  await setAppMode('dark');
  const c = await settle(); await shot('app-follow-3-dark');
  check('[follow app] A3 the app switched dark again: the sheet follows to dark', sheetDark(c), c?.sheet);
  const d2 = diff(a, c);
  check('[follow app] A4 back in dark: the header and toolbar equal the start exactly, colours included', d2.length === 0, d2.slice(0, 8));
  const m = await openMoreTheme();
  check('[follow app] A5 More Actions is still on the header, with its sheet theme entry', !!m.label, m);
  await page.keyboard.press('Escape');

  const errs = errors.filter((e) => !/favicon|ResizeObserver|Cannot connect to Ollama/.test(e));
  check('E1 no page errors during the run', errs.length === 0, errs.slice(0, 5));
} catch (e) {
  check('the run finished', false, String(e?.stack ?? e).slice(0, 600));
} finally { await app?.close().catch(() => {}); }

console.log(`\n${passed} passed, ${failed.length} failed. Shots: ${shots}`);
process.exit(failed.length ? 1 : 0);
