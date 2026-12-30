// sidebar-dots-acceptance.mjs — @acceptance
//
// The sidebar's three dots show inside the highlighted row, with no box of
// their own, and only while their section is pointed at, focused in or
// touched; the open tool's name strip's three dots included.
//
// His words (2026-11-30): "There is inconsistency in the sidebar. The three
// dots that show on hover do not need their own border and background, they
// should show up as part of the selected item (highlighted item), the way
// they show up now is weird and out of place. also The three dots in the
// main section of the sidebar that shows all the time, which is not the
// behavior I asked for. Please revise."
// His earlier request (docs/MASTER_LIST.md, 2026-11-26): "have each box have
// these three dots, but only have them appear when someone hovers over that
// section".
//
// Written from the request before the build. The builder does not edit it.
//
// What is checked, with the real mouse and keys, in dark and then light:
//  1. Pointer away from the sidebar: no section's dots show, the name strip's
//     included.
//  2. Hovering a row (tools: 1st, 4th and the lit one; Open: its header row;
//     foot: both rows) shows that section's dots inside that row: vertically
//     within it, centred on it within 2px, right edge inside it; no
//     background, border or ring of their own; the row is highlighted; the
//     dots read against it (3:1). Moving onto the dots keeps both lit.
//  3. The name strip's dots show while the strip or a row of its list is
//     pointed at, and hide when the pointer leaves.
//  4. Keys: Shift+Tab from a section's first row reaches its dots, which
//     show with a ring; Tab onto a tool row shows the dots on that row; the
//     name strip's dots, focused, show with a ring; touch modality shows them.
//  5. Clicking the dots opens the section's menu (Move Up, Move Down...).
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/sidebar-dots-acceptance.mjs [outDir]
import path from 'node:path';
import fs from 'node:fs/promises';
import { PROJECT_ROOT, launchApp, cmd, menuRows } from './scene.mjs';

await fs.mkdir(path.join(PROJECT_ROOT, 'test-results'), { recursive: true });
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(PROJECT_ROOT, 'test-results', 'sidebar-dots-'));
const shots = path.join(outDir, 'shots');
const appRoot = path.join(outDir, 'app');
const ws = path.join(outDir, 'workspace');
for (const d of [shots, path.join(appRoot, 'data'), path.join(ws, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.writeFile(path.join(ws, 'notes.md'), '# Notes\n\nA line.\n');

const problems = [];
let passed = 0;
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (ok) passed++; else problems.push(name); };

const { app, page, errors } = await launchApp(appRoot);
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  const file = path.join(shots, name);
  // The hidden window can stall page.screenshot; the window's own capture is the fallback.
  if (await page.screenshot({ path: file, timeout: 8_000 }).then(() => true, () => false)) return;
  const b64 = await app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return w ? (await w.webContents.capturePage()).toPNG().toString('base64') : null; }).catch(() => null);
  if (b64) await fs.writeFile(file, Buffer.from(b64, 'base64'));
};

// The section dots by their scene ids; the name strip's by its own.
const DOTS = { tools: 'column.section.tools.more', open: 'column.section.open.more', foot: 'column.section.foot.more', strip: 'sidebar.more' };

/** Everything about the dots of one section, read from the page: each mounted copy, and the visible one. */
const readDots = (key) => page.evaluate((id) => {
  const els = [...document.querySelectorAll(`[data-px-id="${CSS.escape(id)}"]`)].filter((e) => e.closest('[data-part-id="workbench.parts.sidebar"]'));
  const effOpacity = (el) => { let o = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none') return 0; o *= Number(cs.opacity); } return o; };
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const copies = els.map((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const op = effOpacity(el);
    return {
      el, op: Math.round(op * 100) / 100,
      shown: op > 0.5 && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0,
      box: { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, cy: r.y + r.height / 2 },
      bg: cs.backgroundColor, bgAlpha: parse(cs.backgroundColor)?.a ?? 0,
      border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, borderOn: ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none' && (parse(cs[`border${s}Color`])?.a ?? 0) > 0),
      shadow: cs.boxShadow, outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? `${cs.outlineWidth} ${cs.outlineStyle}` : 'none',
      color: cs.color, focused: document.activeElement === el, tabIndex: el.tabIndex, visibility: cs.visibility,
    };
  });
  const vis = copies.filter((c) => c.shown);
  const one = vis[0] ?? copies[0];
  if (!one) return { mounted: 0, shownCount: 0 };
  const { el, ...rest } = one;
  return { mounted: copies.length, shownCount: vis.length, ...rest };
}, DOTS[key]);

/** A row's box and look. `sel` picks the row; `n` which one. */
const readRow = (sel, n = 0) => page.evaluate(({ sel, n }) => {
  const el = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length)[n];
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, cy: r.y + r.height / 2, bg: cs.backgroundColor, label: el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30), lit: el.classList.contains('active') || el.classList.contains('column-row--current') };
}, { sel, n });

/** The colour the eye sees behind a point in a row: the first ancestor with a background. */
const seenBg = (sel, n = 0) => page.evaluate(({ sel, n }) => {
  let el = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length)[n];
  for (; el; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; const m = c.match(/rgba?\(([^)]+)\)/); const p = m ? m[1].split(/[ ,/]+/).filter(Boolean).map(Number) : null; if (p && (p.length < 4 || p[3] > 0.5)) return c; }
  return getComputedStyle(document.body).backgroundColor;
}, { sel, n });

const lum = (c) => { const p = c.match(/rgba?\(([^)]+)\)/)[1].split(/[ ,/]+/).filter(Boolean).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

const away = async () => {
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  await page.mouse.move(900, 500); await wait(250);
};
const hoverRow = async (sel, n = 0) => {
  const r = await readRow(sel, n);
  if (!r) return null;
  // On the row's label side, clear of where its dots would sit.
  await page.mouse.move(r.x + 24, r.cy, { steps: 4 }); await wait(250);
  return readRow(sel, n);
};
const blank = (c) => /rgba\(0, 0, 0, 0\)|transparent/.test(c);

/** Hovers a row and checks the section's dots sit in it, with no box of their own. */
async function inRow(tag, key, sel, n, theme) {
  const rest = await readRow(sel, n);
  await away();
  const restBg = (await readRow(sel, n))?.bg;
  const row = await hoverRow(sel, n);
  if (!row) { check(`${theme} ${tag}: the row is there`, false, sel); return; }
  const d = await readDots(key);
  await shot(`${theme}-${tag.replace(/\W+/g, '-')}.png`);
  check(`${theme} ${tag}: its section's dots show (one copy)`, d.shownCount === 1, { shown: d.shownCount, mounted: d.mounted, opacity: d.op });
  const b = d.box ?? {};
  const inside = b.y >= row.y - 0.5 && b.bottom <= row.bottom + 0.5 && b.right <= row.right + 0.5 && b.x >= row.x - 0.5;
  check(`${theme} ${tag}: the dots lie inside the hovered row`, d.shownCount >= 1 && inside, { dots: rnd(b), row: rnd(row) });
  check(`${theme} ${tag}: the dots are centred on the row (within 2px)`, d.shownCount >= 1 && Math.abs(b.cy - row.cy) <= 2, { dotsCy: Math.round(b.cy), rowCy: Math.round(row.cy) });
  // Open's row ends in its fold arrow: the dots stand beside it and never on it (they covered it until 2026-12-30).
  const arrow = /^Open/.test(tag) ? await page.evaluate(() => document.querySelector('[data-part-id="workbench.parts.sidebar"] .column-open-label svg')?.getBoundingClientRect().left ?? null) : null;
  const end = arrow ?? row.right;
  check(`${theme} ${tag}: the dots sit at the row's right end (within 12px)${arrow === null ? '' : ', beside its arrow'}`, d.shownCount >= 1 && end - b.right <= 12 && b.right <= end + 0.5, { dotsRight: Math.round(b.right), end: Math.round(end) });
  check(`${theme} ${tag}: the dots have no background of their own`, d.bgAlpha === 0, d.bg);
  check(`${theme} ${tag}: the dots have no border or ring of their own`, !d.borderOn && (d.shadow === 'none' || !d.shadow) && d.outline === 'none', { border: d.border, shadow: d.shadow, outline: d.outline });
  check(`${theme} ${tag}: the hovered row is the highlighted one`, !blank(row.bg) && (row.bg !== restBg || row.lit), { hovered: row.bg, atRest: restBg, lit: row.lit });
  const behind = await seenBg(sel, n);
  const ratio = contrast(d.color, behind);
  check(`${theme} ${tag}: the dots read against the row (>= 3:1)`, ratio >= 3, { dots: d.color, behind, ratio: Math.round(ratio * 100) / 100 });
  // Onto the dots themselves: they stay, and so does the row's highlight.
  if (d.shownCount >= 1) {
    await page.mouse.move(b.x + b.w / 2, b.cy, { steps: 3 }); await wait(250);
    const d2 = await readDots(key);
    const row2 = await readRow(sel, n);
    check(`${theme} ${tag}: pointer on the dots keeps them and the row lit`, d2.shownCount >= 1 && row2.bg === row.bg, { dotsShown: d2.shownCount, rowBg: row2.bg, wasBg: row.bg });
  }
  void rest;
}
const rnd = (b) => b && Object.fromEntries(Object.entries(b).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, Math.round(v)]));

async function noneShown(tag) {
  await away();
  const got = {};
  for (const k of Object.keys(DOTS)) { const d = await readDots(k); got[k] = { mounted: d.mounted, shown: d.shownCount, opacity: d.op }; }
  check(`${tag}: pointer away, no section's dots show`, ['tools', 'open', 'foot'].every((k) => got[k].mounted >= 1 && got[k].shown === 0), got);
  check(`${tag}: pointer away, the name strip's dots do not show`, got.strip.mounted >= 1 && got.strip.shown === 0, got.strip);
}

const setMode = async (m) => {
  await cmd(page, 'settings.openAppearance'); await wait(800);
  await page.evaluate((m) => [...document.querySelectorAll(`[data-px-id="appearance.mode.${m}"]`)].find((e) => e.getClientRects().length)?.click(), m);
  await wait(800); await page.keyboard.press('Escape'); await wait(300);
  await cmd(page, 'file.openFile', path.join(ws, 'notes.md')); await wait(800);
};

const TOOL_ROWS = '.sidebar-tools .column-row, .sidebar-tools .activity-bar-item';
const FOOT_ROWS = '.sidebar-foot .column-foot-row';
const OPEN_HEAD = '.sidebar-open .column-open-label';

try {
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  await cmd(page, 'file.openFile', path.join(ws, 'notes.md')); await wait(1200);
  await page.evaluate(() => { delete document.documentElement.dataset.inputModality; });

  for (const theme of ['dark', 'light']) {
    await setMode(theme);
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    await page.evaluate(() => { delete document.documentElement.dataset.inputModality; });

    // ── 1. At rest ──
    await noneShown(theme);
    await shot(`${theme}-rest.png`);

    // ── 2. In the row ──
    const toolLabels = await page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => ({ label: e.getAttribute('aria-label') || e.textContent.trim(), lit: e.classList.contains('active') })), TOOL_ROWS);
    if (theme === 'dark') console.log(`[probe] tool rows: ${toolLabels.map((t) => t.label + (t.lit ? '*' : '')).join(', ')}`);
    await inRow('tools, 1st row', 'tools', TOOL_ROWS, 0, theme);
    await inRow('tools, 4th row', 'tools', TOOL_ROWS, Math.min(3, toolLabels.length - 1), theme);
    const litAt = toolLabels.findIndex((t) => t.lit);
    if (litAt >= 0 && litAt !== 0 && litAt !== 3) await inRow(`tools, lit row (${toolLabels[litAt].label})`, 'tools', TOOL_ROWS, litAt, theme);
    await inRow('Open, its header row', 'open', OPEN_HEAD, 0, theme);
    await inRow('foot, Tools and Extensions', 'foot', FOOT_ROWS, 0, theme);
    await inRow('foot, Settings', 'foot', FOOT_ROWS, 1, theme);
    // Twice: back to the first tool row after the others.
    await inRow('tools, 1st row again', 'tools', TOOL_ROWS, 0, theme);

    // ── 3. The name strip ──
    await noneShown(`${theme} after hovering`);
    const strip = await readRow('.sidebar-header', 0);
    await page.mouse.move(strip.x + 30, strip.cy, { steps: 4 }); await wait(250);
    let s = await readDots('strip');
    await shot(`${theme}-strip-hover.png`);
    check(`${theme} name strip: hovering the strip shows its dots`, s.shownCount === 1, { shown: s.shownCount, opacity: s.op });
    const listRow = await page.evaluate(() => { const v = [...document.querySelectorAll('.sidebar-views .view-container:not(.hidden) .view-section')].find((e) => e.getClientRects().length); if (!v) return null; const r = v.getBoundingClientRect(); return { x: r.x + 40, y: Math.min(r.y + 50, r.bottom - 10) }; });
    if (listRow) {
      await page.mouse.move(listRow.x, listRow.y, { steps: 4 }); await wait(250);
      s = await readDots('strip');
      await shot(`${theme}-strip-list-hover.png`);
      check(`${theme} name strip: hovering its list shows its dots`, s.shownCount === 1, { shown: s.shownCount, opacity: s.op });
    } else check(`${theme} name strip: its list is there`, false, null);
    await away();
    s = await readDots('strip');
    check(`${theme} name strip: pointer away hides its dots again`, s.shownCount === 0, { shown: s.shownCount, opacity: s.op });
    check(`${theme} name strip: hidden dots are still in the Tab order`, s.tabIndex >= 0 && s.visibility !== 'hidden', { tabIndex: s.tabIndex, visibility: s.visibility });
  }

  // ── 4. Keys (light theme now) ──
  await away();
  for (const [key, sel] of [['tools', TOOL_ROWS], ['open', OPEN_HEAD], ['foot', FOOT_ROWS]]) {
    await page.evaluate((sel) => { const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length); el?.focus(); }, sel);
    await page.keyboard.press('Shift+Tab'); await wait(200);
    const d = await readDots(key);
    await shot(`keys-${key}-dots-focused.png`);
    check(`keys ${key}: Shift+Tab from its first row reaches its dots`, d.focused === true, { focused: d.focused, active: await page.evaluate(() => document.activeElement?.dataset?.pxId ?? document.activeElement?.className) });
    check(`keys ${key}: its focused dots show`, d.shownCount >= 1 && d.focused, { shown: d.shownCount, opacity: d.op });
    check(`keys ${key}: its focused dots show a ring`, d.focused && ((d.shadow && d.shadow !== 'none') || d.outline !== 'none'), { shadow: d.shadow, outline: d.outline });
  }
  // Tab onto a tool row: the dots show on that row.
  await page.evaluate((id) => document.querySelector(`[data-px-id="${id}"]`)?.focus(), DOTS.tools);
  await page.keyboard.press('Tab'); await wait(150);
  await page.keyboard.press('Tab'); await wait(200);
  const focusedRow = await page.evaluate((sel) => { const a = document.activeElement; const rows = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length); return { i: rows.indexOf(a), label: a?.getAttribute?.('aria-label') || a?.textContent?.trim().slice(0, 30) }; }, TOOL_ROWS);
  if (focusedRow.i >= 0) {
    const row = await readRow(TOOL_ROWS, focusedRow.i);
    const d = await readDots('tools');
    await shot('keys-tool-row-focused.png');
    const b = d.box ?? {};
    check(`keys: a tool row focused by Tab (${focusedRow.label}) shows the tools' dots`, d.shownCount === 1, { shown: d.shownCount, opacity: d.op });
    check('keys: the dots sit on the focused tool row', d.shownCount >= 1 && b.y >= row.y - 0.5 && b.bottom <= row.bottom + 0.5 && b.right <= row.right + 0.5 && Math.abs(b.cy - row.cy) <= 2, { dots: rnd(b), row: rnd(row) });
  } else check('keys: Tab from the tools dots reaches a tool row', false, focusedRow);
  // The name strip's dots, focused by keys.
  await page.keyboard.press('Tab');
  await page.evaluate((id) => [...document.querySelectorAll(`[data-px-id="${id}"]`)].find((e) => e.closest('[data-part-id="workbench.parts.sidebar"]'))?.focus(), DOTS.strip);
  await wait(200);
  const sf = await readDots('strip');
  await shot('keys-strip-dots-focused.png');
  check('keys name strip: its focused dots show', sf.focused && sf.shownCount === 1, { focused: sf.focused, shown: sf.shownCount, opacity: sf.op });
  check('keys name strip: its focused dots show a ring', sf.focused && ((sf.shadow && sf.shadow !== 'none') || sf.outline !== 'none'), { shadow: sf.shadow, outline: sf.outline });

  // Touch: a finger never hovers, so the dots show for it.
  await away();
  const cdp = await page.context().newCDPSession(page);
  const footRow = await readRow(FOOT_ROWS, 1);
  // A finger touch on blank editor space sets the modality the way the app reads it.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 900, y: 500 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(250);
  const modality = await page.evaluate(() => document.documentElement.dataset.inputModality ?? null);
  if (modality !== 'touch') await page.evaluate(() => { document.documentElement.dataset.inputModality = 'touch'; });
  await wait(200);
  const touch = {};
  for (const k of Object.keys(DOTS)) { const d = await readDots(k); touch[k] = { shown: d.shownCount, opacity: d.op, bgAlpha: d.bgAlpha, borderOn: d.borderOn, shadow: d.shadow }; }
  await shot('touch.png');
  check(`touch (modality from a CDP tap: ${modality}): every section's dots show`, Object.values(touch).every((t) => t.shown >= 1), touch);
  check('touch: the section dots have no background, border or ring of their own', ['tools', 'open', 'foot'].every((k) => touch[k].bgAlpha === 0 && !touch[k].borderOn && (!touch[k].shadow || touch[k].shadow === 'none')), touch);
  await page.evaluate(() => { delete document.documentElement.dataset.inputModality; });
  void footRow;

  // ── 5. The dots open the section's menu ──
  for (const [key, sel, n] of [['tools', TOOL_ROWS, 1], ['open', OPEN_HEAD, 0], ['foot', FOOT_ROWS, 1]]) {
    await away();
    await hoverRow(sel, n);
    const d = await readDots(key);
    if (d.shownCount < 1) { check(`menu ${key}: dots show to click`, false, d.op); continue; }
    await page.mouse.move(d.box.x + d.box.w / 2, d.box.cy, { steps: 3 });
    await page.mouse.click(d.box.x + d.box.w / 2, d.box.cy); await wait(500);
    const rows = await menuRows(page);
    await shot(`menu-${key}.png`);
    const labels = (rows ?? []).map((r) => r.label);
    check(`menu ${key}: clicking its dots opens Move Up / Move Down`, labels.includes('Move Up') && labels.includes('Move Down'), labels);
    await page.keyboard.press('Escape'); await wait(300);
  }
  {
    await away();
    const strip = await readRow('.sidebar-header', 0);
    await page.mouse.move(strip.x + 30, strip.cy, { steps: 3 }); await wait(250);
    const d = await readDots('strip');
    await page.mouse.click(d.box.x + d.box.w / 2, d.box.cy); await wait(500);
    const rows = await menuRows(page);
    await shot('menu-strip.png');
    check('menu name strip: clicking its dots opens its menu', (rows ?? []).length > 0, (rows ?? []).map((r) => r.label));
    await page.keyboard.press('Escape'); await wait(300);
  }

  // ── At the end, at rest again ──
  await noneShown('end');
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  await shot('stopped.png').catch(() => {});
} finally {
  await app?.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${passed} passed, ${problems.length} failed${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
