// worksheet-ribbon-acceptance.mjs — @acceptance for the Worksheets ribbon, from the owner's
// request of 2026-12-01, in his words:
//   "The toolbar at the top looks nothing like the pearson one... for things like merging,
//    wrapping, cell formatting, etc, things that were moved to three dot menu, this is very
//    problematic. the point of this worksheets was to emulate excel, even more so, to emulate
//    the pearson environment because that is what is used on the actual exam."
// and his picks 1A 2A 3A on docs/mockups/worksheets-toolbar.html (its script's HOME, OTHER and
// TABS are the list of tabs, groups and controls held to here).
//
// Written from the request before the build, by a verifier who is not the builder. The builder
// does not edit this file. On the app as it was on 2026-12-01 every check fails.
//
// WHAT THE PROBE LOOKS FOR (so the builder can meet it without guessing)
// - `.ws-ribbon`: the ribbon's root, the one class the probe needs. It sits over the grid
//   (`.ws-pane__sheet`, already in the app) of a sheet file, the Scratch Sheet and a practice problem.
// - In it, one `role="tablist"` with a name, holding `role="tab"` Home, Insert, Formulas, Data, View
//   (aria-selected on the open one). Left/Right arrows move focus between tabs; Enter opens the
//   focused tab if the arrow did not already.
// - The open tab's groups are `role="group"`, each named (aria-label or aria-labelledby) exactly as
//   the mock-up: sentence case. Only outermost groups are read, so a split button must not be a
//   nested role="group" with a name of its own that hides its controls.
// - A control is a button, [role=button], input, select, [role=combobox], [role=checkbox] or
//   [role=switch]. Its name is aria-labelledby, aria-label, its <label>, its text, or its title.
//   A name matches a wanted name when it is that name or starts with it followed by "," ":" or " ("
//   ("Number Format, General" is Number Format). Within a group the wanted names must appear in the
//   mock-up's order; other controls (a split button's arrow, say) may sit between them.
// - Names the mock-up draws only as icons, taken from Excel/Pearson and the app's present toolbar:
//   Undo, Redo | Paste, Cut, Copy, Format Painter | Font, Font Size, Increase Font Size, Decrease
//   Font Size, Bold, Italic, Underline, Double Underline, Borders, Fill Colour (or Color), Text
//   Colour (or Font Colour/Color) | Top Align, Middle Align, Bottom Align, Orientation (or Rotation),
//   Align Left, Align Center (or Center), Align Right, Decrease Indent, Increase Indent, Wrap Text,
//   Merge & Center | Number Format, Percent (or Percent Style), Comma Style, Increase Decimal,
//   Decrease Decimal. The rest are the mock-up's words. On View the second Zoom control is "100%".
// - On state: aria-pressed="true" (or aria-checked="true", or a checked checkbox).
// - A control that opens a menu says so (aria-haspopup) and the menu is the kit's: `role="menu"`
//   (or listbox) with rows `role="menuitem…"`/`option`. Entries the probe picks by label, all of
//   them labels the app has today: Percent, Georgia, 18, Sum, Sort Smallest to Largest, Sort Largest
//   to Smallest, Freeze Top Row, Unfreeze, All Borders, Strikethrough, Clear Formatting (or Clear
//   Formats); a function category's menu lists functions by NAME (AVERAGE, IF, …).
// - Ask is in the ribbon, outside every group, on the tab row to the right of View, on every tab;
//   its name starts with "Ask" and the word Ask is shown.
// - Nothing in the ribbon is named More Actions, More, or "…".
// - Strikethrough is a ribbon control or an entry (at most one submenu deep) of a menu a Home
//   control opens. Font, size, vertical alignment, rotation, format painter and clear are controls.
// WHAT IT DOES: real mouse and keys on the built app, hidden. What a control did is read from the
// engine's saved workbook (`__wsHost.getSnapshot()`), the engine's own state (`__wsHost.format
// .state()`), the system clipboard, the chat's chip, or the pixels the grid drew (Show Formulas,
// Headings, Gridlines: the drawn grid must change, and come back). For controls whose result the
// request does not spell out (Table, the charts, Shapes, Trace Precedents/Dependents, Text to
// Columns, Remove Duplicates, Group, Ungroup, Zoom, Styles, Cells, Fill, Find) the check is that a
// press does something a person could see: the workbook changes, the grid redraws differently, or
// a menu, dialog or panel opens.
// Screenshots of every tab, dark and light, go to <outDir>/shots; look at them.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/worksheet-ribbon-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmd, screenshot } from './scene.mjs';

await fs.mkdir(path.join(PROJECT_ROOT, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'worksheet-ribbon-acceptance');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace'); const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx', 'ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
try { await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }

// ── What he picked: the mock-up's TABS, HOME and OTHER, with the names of its icon-only controls ──
const TABS = ['Home', 'Insert', 'Formulas', 'Data', 'View'];
const HOME = [
  ['Reset sheet', ['Reset']],
  ['Undo', ['Undo', 'Redo']],
  ['Clipboard', ['Paste', 'Cut', 'Copy', 'Format Painter']],
  ['Fonts', ['Font', 'Font Size', 'Increase Font Size', 'Decrease Font Size', 'Bold', 'Italic', 'Underline', 'Double Underline', 'Borders', ['Fill Colour', 'Fill Color'], ['Text Colour', 'Text Color', 'Font Colour', 'Font Color']]],
  ['Alignment', [['Top Align', 'Align Top'], ['Middle Align', 'Align Middle'], ['Bottom Align', 'Align Bottom'], ['Orientation', 'Rotation'], 'Align Left', ['Align Center', 'Center'], 'Align Right', 'Decrease Indent', 'Increase Indent', 'Wrap Text', 'Merge & Center']],
  ['Numbers', ['Number Format', ['Percent', 'Percent Style'], 'Comma Style', 'Increase Decimal', 'Decrease Decimal']],
  ['Styles', ['Conditional Format', 'Format Table', 'Cell Styles']],
  ['Cells', ['Insert', 'Delete', 'Format']],
  ['Editing', ['Sum', 'Fill', 'Sort & Filter', 'Find', 'Clear']],
];
const CATEGORIES = ['Financial', 'Logical', 'Date & Time', 'Lookup & Reference', 'Math & Trig', 'Statistical', 'Engineering', 'Information', 'Database'];
const OTHER = {
  Insert: [['Tables', ['Table']], ['Charts', ['Column', 'Line', 'Pie', 'Bar', 'Scatter', 'More Charts…']], ['Illustrations', ['Shapes']]],
  Formulas: [['Function library', ['AutoSum', 'Insert Function', ...CATEGORIES]], ['Formula auditing', ['Trace Precedents', 'Trace Dependents', 'Show Formulas']]],
  Data: [['Sort and filter', ['Sort', 'Filter', 'Clear', 'Reapply']], ['Data tools', ['Text to Columns', 'Remove Duplicates']], ['Outline', ['Group', 'Ungroup']]],
  View: [['Show', ['Headings', 'Gridlines']], ['Zoom', ['Zoom', '100%']], ['Window', ['Freeze Panes']]],
};
/** A member of each category the engine is known to have; the others need only list functions by name. */
const MEMBER = { Financial: 'NPV', Logical: 'IF', 'Date & Time': 'DATE', 'Lookup & Reference': 'VLOOKUP', 'Math & Trig': 'ROUND', Statistical: 'AVERAGE', Information: 'ISNUMBER' };

let passed = 0; const failed = [];
const check = (name, ok, got) => {
  console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${(JSON.stringify(got) ?? 'undefined').slice(0, 700)}`}`);
  if (ok) passed += 1; else failed.push(name);
  return ok;
};
/** One check whose doing may throw (no such control): a throw is a failure of that check, and the run goes on. */
const step = async (name, fn) => {
  try { const r = await fn(); const [ok, got] = Array.isArray(r) ? r : [r, r]; return check(name, !!ok, got); }
  catch (e) { await page?.keyboard.press('Escape').catch(() => {}); return check(name, false, String(e?.message ?? e).slice(0, 300)); }
};

let app; let page; let errors = [];
const wait = (ms) => page.waitForTimeout(ms);

/** The page's side of the probe: reads the ribbon by role and accessible name. */
const install = () => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const CTL = 'button, [role="button"], input:not([type="hidden"]), select, [role="combobox"], [role="checkbox"], [role="switch"], [role="spinbutton"]';
  const field = (e) => e.matches('input, select, textarea');
  const nameOf = (e) => {
    const by = e.getAttribute('aria-labelledby');
    if (by) { const t = clean(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')); if (t) return t; }
    const al = clean(e.getAttribute('aria-label')); if (al) return al;
    if (e.labels?.length) { const t = clean(e.labels[0].textContent); if (t) return t; }
    if (!field(e)) { const t = clean(e.textContent); if (t) return t; }
    return clean(e.getAttribute('title') || e.getAttribute('data-parallx-title'));
  };
  /** The text a sighted person sees in a control: not what is hidden, clipped to a pixel, or sized to nothing. */
  const shownText = (e) => {
    let out = '';
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!clean(n.data)) continue;
      let hid = false;
      for (let p = n.parentElement; p && p !== e.parentElement; p = p.parentElement) {
        const c = getComputedStyle(p); const r = p.getBoundingClientRect();
        if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0 || c.fontSize === '0px' || ((r.width <= 2 || r.height <= 2) && c.overflow !== 'visible') || /inset\(50%\)/.test(c.clipPath)) { hid = true; break; }
      }
      if (!hid) out += ` ${n.data}`;
    }
    return clean(out);
  };
  const ribbon = () => [...document.querySelectorAll('.ws-ribbon')].filter(vis).pop() ?? null;
  const sheet = () => [...document.querySelectorAll('.ws-pane__sheet')].find((e) => e.getClientRects().length && e.__wsHost) ?? null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; };
  const ctls = (scope) => [...scope.querySelectorAll(CTL)].filter((e) => vis(e) && e.getAttribute('role') !== 'tab' && !e.parentElement.closest(CTL));
  const describe = (e) => {
    const r = e.getBoundingClientRect();
    const shown = e.matches('select') ? clean(e.selectedOptions[0]?.textContent) : field(e) ? clean(e.value) : shownText(e);
    return { name: nameOf(e), shown, pressed: e.getAttribute('aria-pressed'), on: e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-checked') === 'true' || e.checked === true,
      disabled: !!e.disabled || e.getAttribute('aria-disabled') === 'true', popup: e.getAttribute('aria-haspopup') || '', tag: e.tagName, role: e.getAttribute('role') || '', tab: e.tabIndex,
      group: clean(nameOf(e.closest('[role="group"]') ?? document.createElement('i'))), x: r.x + r.width / 2, y: r.y + r.height / 2, w: Math.round(r.width), h: Math.round(r.height) };
  };
  const matches = (name, bases) => bases.some((b) => name === b || name.startsWith(`${b},`) || name.startsWith(`${b}:`) || name.startsWith(`${b} (`));
  const groups = (r) => [...r.querySelectorAll('[role="group"]')].filter((g) => vis(g) && !g.parentElement.closest('[role="group"]'));
  const hash = (data, stepBy) => { let h = 2166136261; for (let i = 0; i < data.length; i += stepBy) { h ^= data[i]; h = Math.imul(h, 16777619); } return h >>> 0; };
  window.__rb = {
    read() {
      const r = ribbon(); if (!r) return null;
      const tl = [...r.querySelectorAll('[role="tablist"]')].filter(vis)[0] ?? null;
      const tabs = tl ? [...tl.querySelectorAll('[role="tab"]')].filter(vis).map((t) => ({ name: nameOf(t), selected: t.getAttribute('aria-selected') === 'true', disabled: !!t.disabled || t.getAttribute('aria-disabled') === 'true', box: box(t) })) : [];
      const gs = groups(r).map((g) => ({ name: nameOf(g) === clean(g.textContent) && !g.getAttribute('aria-label') && !g.getAttribute('aria-labelledby') ? '' : nameOf(g), box: box(g), controls: ctls(g).map(describe) }));
      const loose = ctls(r).filter((e) => !e.closest('[role="group"]')).map((e) => ({ ...describe(e), box: box(e) }));
      const sh = sheet();
      const pane = r.closest('.ws-pane');
      return { box: box(r), bg: getComputedStyle(r).backgroundColor, tablist: tl ? { name: tl.getAttribute('aria-label') || clean(document.getElementById(tl.getAttribute('aria-labelledby') ?? '')?.textContent) } : null, tabs, groups: gs, loose,
        sheetTop: sh ? Math.round(sh.getBoundingClientRect().top) : null, samePane: !!pane && !!sh && pane.contains(sh), paneBox: pane ? box(pane) : null };
    },
    find(bases, group) {
      const r = ribbon(); if (!r) return null;
      const scope = group ? groups(r).find((g) => nameOf(g) === group) : r;
      return scope ? ctls(scope).find((e) => matches(nameOf(e), bases)) ?? null : null;
    },
    at(bases, group) { const e = this.find(bases, group); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return describe(e); },
    tab(name) { const r = ribbon(); const t = r && [...r.querySelectorAll('[role="tablist"] [role="tab"]')].find((x) => vis(x) && nameOf(x) === name); if (!t) return null; t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const q = t.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; },
    menus() { return [...document.querySelectorAll('[role="menu"], [role="listbox"]')].filter((m) => vis(m) && !m.closest('.ws-pane__sheet')); },
    menu() {
      const m = this.menus().pop(); if (!m) return null;
      return [...m.querySelectorAll('[role^="menuitem"], [role="option"]')].filter((i) => vis(i) && i.closest('[role="menu"], [role="listbox"]') === m).map((i) => ({ label: clean(i.querySelector('.context-menu-item-label')?.textContent ?? i.textContent), checked: i.getAttribute('aria-checked') ?? i.getAttribute('aria-selected'), sub: !!i.getAttribute('aria-haspopup') }));
    },
    item(label, isRe) {
      const m = this.menus().pop(); if (!m) return null;
      const re = isRe ? new RegExp(label, 'i') : null;
      const i = [...m.querySelectorAll('[role^="menuitem"], [role="option"]')].filter(vis).find((x) => { const l = clean(x.querySelector('.context-menu-item-label')?.textContent ?? x.textContent); return re ? re.test(l) : l === label; });
      if (!i) return null; i.scrollIntoView({ block: 'nearest' }); const q = i.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 };
    },
    dialogs() { return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].filter(vis).map((d) => ({ name: clean(d.getAttribute('aria-label') || d.querySelector('h1,h2,h3,[role="heading"]')?.textContent), buttons: [...d.querySelectorAll('button')].filter(vis).map((b) => { const q = b.getBoundingClientRect(); return { name: nameOf(b), x: q.x + q.width / 2, y: q.y + q.height / 2 }; }) })); },
    active() {
      const a = document.activeElement; const r = ribbon();
      if (!a || !r || !r.contains(a)) return { inRibbon: false, tag: a?.tagName ?? '', cls: String(a?.className ?? '').slice(0, 60) };
      const c = getComputedStyle(a);
      return { inRibbon: true, name: nameOf(a), role: a.getAttribute('role') || '', selected: a.getAttribute('aria-selected'), text: a.matches('input, select, textarea, [role="combobox"], [contenteditable="true"]'), ring: `${c.outlineStyle} ${c.outlineWidth} ${c.boxShadow}` };
    },
    /** What the grid drew: a hash of every canvas of the sheet. */
    pixels() {
      const sh = sheet(); if (!sh) return null;
      let h = 0; let n = 0;
      const box = sh.getBoundingClientRect();
      for (const cv of sh.querySelectorAll('canvas')) {
        if (!cv.width || !cv.height || !cv.getClientRects().length) continue;
        // Only a canvas a person can see: the engine parks its cell editor's canvas off screen and redraws it there.
        const q = cv.getBoundingClientRect();
        if (Math.min(q.right, box.right) - Math.max(q.left, box.left) <= 0 || Math.min(q.bottom, box.bottom) - Math.max(q.top, box.top) <= 0) continue;
        try { const ctx = cv.getContext('2d'); const d = ctx ? ctx.getImageData(0, 0, cv.width, cv.height).data : new TextEncoder().encode(cv.toDataURL()); h = (Math.imul(h, 31) + hash(d, ctx ? 4 * 3 + 1 : 1)) >>> 0; n += 1; } catch { /* a canvas that cannot be read */ }
      }
      return n ? `${n}:${h}` : null;
    },
    /** Everything a press could change that a person would see: the workbook, the drawn grid, what is open, what is in the pane. */
    sig() {
      const sh = sheet(); const pane = sh?.closest('.ws-pane'); const r = ribbon();
      const snap = sh ? JSON.stringify(sh.__wsHost.getSnapshot()) : '';
      return { book: hash(new TextEncoder().encode(snap), 1), pixels: this.pixels(), open: this.menus().length + this.dialogs().length, pane: pane ? [...pane.querySelectorAll('*')].filter((e) => !(r && r.contains(e))).length : 0 };
    },
  };
};

async function launch() {
  ({ app, page, errors } = await launchApp(appRoot));
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await wait(1_500);
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  await page.evaluate(install);
}

// ── The sheet, by the pane's probe hook (as sheet-toolbar-probe.mjs reads it) ──
const host = (fn, ...a) => page.evaluate(({ fn, a }) => [...document.querySelectorAll('.ws-pane__sheet')].find((e) => e.getClientRects().length && e.__wsHost).__wsHost[fn](...a), { fn, a });
const sheetReady = async () => { await page.waitForFunction(() => { const el = [...document.querySelectorAll('.ws-pane__sheet')].find((e) => e.getClientRects().length && e.__wsHost); return !!el && !!el.querySelector('canvas'); }, null, { timeout: 90_000 }); await wait(2_000); };
const cell = (r, c) => page.evaluate(({ r, c }) => {
  const snap = [...document.querySelectorAll('.ws-pane__sheet')].find((e) => e.getClientRects().length && e.__wsHost).__wsHost.getSnapshot();
  const sh = snap.sheets[snap.sheetOrder[0]];
  const d = sh.cellData?.[r]?.[c] ?? {};
  const s = (typeof d.s === 'string' ? snap.styles?.[d.s] : d.s) ?? {};
  return { v: d.v ?? null, f: d.f ?? null, s, merges: sh.mergeData ?? [], freeze: sh.freeze ?? null };
}, { r, c });
const fstate = () => page.evaluate(() => [...document.querySelectorAll('.ws-pane__sheet')].find((e) => e.getClientRects().length && e.__wsHost).__wsHost.format.state());
const column = async (c, from, to) => { const out = []; for (let r = from; r <= to; r++) out.push((await cell(r, c)).v); return out; };
const select = async (r, c) => { await host('probeActivate', r, c); await wait(250); };
const cellPoint = () => page.evaluate(() => { const r = [...document.querySelectorAll('.ws-pane__sheet')].find((e) => e.getClientRects().length && e.__wsHost).__wsHost.format.selectionRect(); return r ? { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 } : null; });
const gridFocus = async () => { const p = await cellPoint(); await page.mouse.click(p.x, p.y); await wait(250); };
/** A block selected as a person does: a click on its first cell, then Shift and the arrows. */
const block = async (r, c, down = 0, right = 0) => { await select(r, c); await gridFocus(); await page.keyboard.down('Shift'); for (let i = 0; i < right; i++) await page.keyboard.press('ArrowRight'); for (let i = 0; i < down; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.up('Shift'); await wait(300); };

// ── The ribbon, by role and name ──
const rib = () => page.evaluate(() => window.__rb?.read() ?? null);
const bases = (n) => [].concat(n);
const at = (names, group) => page.evaluate(({ names, group }) => window.__rb?.at(names, group) ?? null, { names: bases(names), group: group ?? null });
const press = async (names, group) => {
  const c = await at(names, group);
  if (!c) throw new Error(`no ribbon control named ${bases(names).join(' / ')}${group ? ` in the group ${group}` : ''}`);
  if (c.disabled) throw new Error(`${c.name} is disabled`);
  await page.mouse.click(c.x, c.y); await wait(450); return c;
};
const goTab = async (name) => { const t = await page.evaluate((name) => window.__rb?.tab(name) ?? null, name); if (!t) throw new Error(`no ribbon tab named ${name}`); await page.mouse.click(t.x, t.y); await wait(500); const r = await rib(); return r?.tabs.find((x) => x.selected)?.name === name; };
const menu = () => page.evaluate(() => window.__rb?.menu() ?? null);
const dialogs = () => page.evaluate(() => window.__rb?.dialogs() ?? []);
const pick = async (label) => { const isRe = label instanceof RegExp; const i = await page.evaluate(({ l, isRe }) => window.__rb.item(l, isRe), { l: isRe ? label.source : label, isRe }); if (!i) throw new Error(`no menu entry ${label}; the menu has ${JSON.stringify((await menu())?.map((x) => x.label).slice(0, 30) ?? null)}`); await page.mouse.click(i.x, i.y); await wait(500); };
const fromMenu = async (names, entry, group) => { await press(names, group); await pick(entry); };
const shut = async () => { for (let i = 0; i < 3; i++) { if (!(await page.evaluate(() => window.__rb.menus().length + window.__rb.dialogs().length))) break; await page.keyboard.press('Escape'); await wait(250); } };
/** Sets a box (font, size): from its menu or list, or typed into it and entered. */
const choose = async (names, value, group) => {
  const c = await press(names, group);
  if ((await menu())?.some((i) => i.label === value)) { await pick(value); return; }
  if (c.tag === 'SELECT') { await page.keyboard.press('Escape'); const h = await page.evaluateHandle(({ names, group }) => window.__rb.find(names, group), { names: bases(names), group: group ?? null }); await h.asElement().selectOption({ label: value }); await wait(500); return; }
  if (await page.evaluate(() => document.activeElement?.matches('input, [contenteditable="true"]'))) { await page.keyboard.press('Control+a'); await page.keyboard.type(value); await page.keyboard.press('Enter'); await wait(500); return; }
  throw new Error(`${c.name} offered no way to choose ${value}: ${JSON.stringify((await menu())?.map((i) => i.label).slice(0, 20) ?? null)}`);
};
const sig = () => page.evaluate(() => window.__rb.sig());
/** What the grid drew, once it has stopped drawing (a selection's redraw can take a second): two equal reads 300 ms apart. */
const pixels = async () => { let a = await page.evaluate(() => window.__rb.pixels()); for (let i = 0; i < 14; i++) { await wait(300); const b = await page.evaluate(() => window.__rb.pixels()); if (a === b) return b; a = b; } return a; };
/** A press that does something a person could see. */
const responds = async (names, group) => {
  const c = await at(names, group);
  if (!c) throw new Error(`no ribbon control named ${bases(names).join(' / ')}`);
  if (c.disabled) return [false, `${c.name} is disabled`];
  await page.mouse.move(c.x, c.y); await wait(250);
  const a = await sig();
  await page.mouse.click(c.x, c.y); await wait(900);
  const b = await sig();
  await shut();
  return [JSON.stringify(a) !== JSON.stringify(b), { before: a, after: b }];
};
const orderIn = (have, want) => { let i = 0; const missing = []; for (const w of want) { const j = have.findIndex((n, k) => k >= i && bases(w).some((b) => n === b || n.startsWith(`${b},`) || n.startsWith(`${b}:`) || n.startsWith(`${b} (`))); if (j < 0) missing.push(bases(w)[0]); else i = j + 1; } return missing; };
const groupNames = (r) => (r?.groups ?? []).map((g) => g.name);
const OVERFLOW = /^(more( actions)?|…|\.\.\.|overflow)$/i;
const shot = (name) => screenshot(app, page, path.join(shots, `${name}.png`));
const lum = (rgb) => { const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(rgb ?? ''); return m ? (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255 : -1; };

/** The ribbon as built, on one sheet: the tabs, each tab's groups and controls, Ask on every tab, no overflow. */
async function structure(tag, { reset, each }) {
  await step(`${tag} a ribbon (.ws-ribbon) sits over the grid, in the sheet's own pane`, async () => { const r = await rib(); return [!!r && r.samePane && r.sheetTop != null && r.box.bottom <= r.sheetTop + 1 && r.box.bottom - r.box.top >= 60, r && { box: r.box, sheetTop: r.sheetTop, samePane: r.samePane }]; });
  await step(`${tag} it has a named tablist with the tabs Home, Insert, Formulas, Data, View in that order, Home open, none disabled`, async () => { const r = await rib(); return [!!r?.tablist?.name && JSON.stringify(r.tabs.map((t) => t.name)) === JSON.stringify(TABS) && r.tabs[0].selected && r.tabs.filter((t) => t.selected).length === 1 && r.tabs.every((t) => !t.disabled), r && { tablist: r.tablist, tabs: r.tabs.map((t) => [t.name, t.selected, t.disabled]) }]; });
  const wantHome = HOME.filter((g) => g[0] !== 'Reset sheet' || reset === true);
  await step(`${tag} Home's groups, each a named group, in order: ${wantHome.map((g) => g[0]).join(', ')}${reset === false ? ' (no Reset sheet on a sheet of one\'s own)' : ''}`, async () => {
    const have = groupNames(await rib()).filter((n) => reset !== undefined || n !== 'Reset sheet');
    return [JSON.stringify(have) === JSON.stringify(wantHome.map((g) => g[0])), have];
  });
  if (each) {
    for (const [g, want] of wantHome) await step(`${tag} Home, ${g}: ${want.map((w) => bases(w)[0]).join(', ')}, in that order`, async () => { const grp = (await rib())?.groups.find((x) => x.name === g); const have = grp?.controls.map((c) => c.name) ?? null; return [!!have && orderIn(have, want).length === 0, { missing: have && orderIn(have, want), have }]; });
  } else {
    await step(`${tag} every Home group holds the mock-up's controls, in order`, async () => { const r = await rib(); const bad = wantHome.map(([g, want]) => { const have = r?.groups.find((x) => x.name === g)?.controls.map((c) => c.name); return have ? [g, orderIn(have, want)] : [g, 'no such group']; }).filter((x) => x[1].length); return [!!r && bad.length === 0, bad]; });
  }
  await step(`${tag} Wrap Text and Merge & Center show their words, not only an icon`, async () => { const a = await at('Wrap Text', 'Alignment'); const b = await at('Merge & Center', 'Alignment'); return [!!a && !!b && /Wrap Text/.test(a.shown) && /Merge & Center/.test(b.shown), [a?.shown, b?.shown]]; });
  await step(`${tag} a font name box and a font size box are on Home, showing the cell's font and size`, async () => { const a = await at('Font', 'Fonts'); const b = await at('Font Size', 'Fonts'); return [!!a && !!b && /[A-Za-z]{3,}/.test(a.shown) && /^\d+(\.\d+)?$/.test(b.shown) && a.w >= 60 && b.w >= 30, [a && [a.shown, a.w], b && [b.shown, b.w]]]; });
  // Every tab: its groups and controls, Ask at the right end of the tab row, no overflow, every control named.
  for (const tab of TABS) {
    await step(`${tag} ${tab}: opens with a press${tab === 'Home' ? '' : `; groups ${OTHER[tab].map((g) => g[0]).join(', ')} with the mock-up's controls in order`}; Ask at the right end of the tab row; every control named; nothing named More Actions or "…"`, async () => {
      const opened = await goTab(tab);
      const r = await rib();
      const want = tab === 'Home' ? wantHome : OTHER[tab];
      const names = groupNames(r).filter((n) => tab !== 'Home' || reset !== undefined || n !== 'Reset sheet');
      const bad = want.map(([g, w]) => { const have = r.groups.find((x) => x.name === g)?.controls.map((c) => c.name); return have ? [g, orderIn(have, w)] : [g, 'no such group']; }).filter((x) => x[1].length);
      const all = [...r.groups.flatMap((g) => g.controls), ...r.loose];
      const ask = r.loose.find((c) => /^Ask\b/.test(c.name));
      const view = r.tabs.find((t) => t.name === 'View');
      const askOk = !!ask && !!view && /\bAsk\b/.test(ask.shown) && ask.box.left >= view.box.right - 1 && ask.box.top < view.box.bottom && ask.box.bottom > view.box.top && ask.box.right <= r.box.right + 1 && r.box.right - ask.box.right <= 48 && !ask.disabled;
      const unnamed = all.filter((c) => !c.name).length;
      const over = all.filter((c) => OVERFLOW.test(c.name) || /^(…|\.\.\.)$/.test(c.shown)).map((c) => c.name || c.shown);
      const small = all.filter((c) => c.w < 24 || c.h < 24).map((c) => [c.name, c.w, c.h]);
      return [opened && JSON.stringify(names) === JSON.stringify(want.map((g) => g[0])) && bad.length === 0 && askOk && unnamed === 0 && over.length === 0 && small.length === 0, { opened, groups: names, bad, ask: ask && { name: ask.name, shown: ask.shown, box: ask.box }, view: view?.box, ribbon: r.box, unnamed, over, small }];
    });
    if (each) await shot(`${tag.replace(/\W+/g, '')}-${tab.toLowerCase()}`);
  }
  await goTab('Home').catch(() => {});
}

async function closeAll() {
  for (let i = 0; i < 12; i++) {
    const n = await page.evaluate(() => [...document.querySelectorAll('.editor-group .ui-tab')].filter((t) => t.getClientRects().length && !t.classList.contains('ui-tab--leaving')).length);
    if (!n) return;
    await cmd(page, 'workbench.action.closeActiveEditor'); await wait(400);
  }
}

// ── Seed: run 1 makes and migrates the database; then a synthetic bank (as the theme probe does) ──
await launch();
await cmd(page, 'worksheet.open'); await wait(2_000);
await app.close(); app = null;
const electronBin = path.join(PROJECT_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const seed = spawnSync(electronBin, [path.join(PROJECT_ROOT, 'tests', 'probes', 'worksheet-seed.cjs'), path.join(ws, '.parallx', 'data.db')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', shell: process.platform === 'win32' });
console.log(`[seed] ${(seed.stdout || '').trim()} ${(seed.stderr || '').trim()}`);

let ribbonSeen = false;
try {
  await launch();

  // ════ F. A sheet file ════
  await cmd(page, 'worksheet.newSheet', 'Budget');
  await sheetReady();
  ribbonSeen = !!(await rib());
  // Data: a heading row and four rows in B2:D6, and a formula in B9.
  const rows = [['Item', 'Cost', 'Share'], ['Rent', '1850', '0.5'], ['Food', '612.4', '0.25'], ['Power', '95', '0.1'], ['Books', '240', '0.15']];
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < 3; c++) await host('setCellText', r + 1, c + 1, rows[r][c]);
  await host('setCellText', 8, 1, '=2+3');
  await select(1, 1); await wait(600);
  // The instrument the pixel checks rest on: not a check of the ribbon, so not counted.
  const px0 = await pixels(); await wait(1_200); const px1 = await pixels();
  await host('setCellText', 9, 3, 'seen'); await wait(700); const px2 = await pixels();
  const canSee = !!px0 && px0 === px1 && px2 !== px1;
  console.log(`[instrument] the probe reads what the grid drew (steady at rest, changed by a new cell): ${canSee} ${JSON.stringify([px0, px1, px2])}`);

  await structure('[file]', { reset: false, each: true });

  // ── Home: what a press does, read from the engine ──
  await step('[file] Bold, pressed with the mouse, makes the cell bold; the control is on, and off on a cell that is not bold', async () => {
    await select(1, 1); await press('Bold', 'Fonts');
    const s = (await cell(1, 1)).s; const on = (await at('Bold', 'Fonts')).on;
    await select(2, 1); const off = (await at('Bold', 'Fonts')).on;
    return [s.bl === 1 && on && !off, { s, on, off }];
  });
  await step('[file] after a mouse press on a control, typing lands in the grid', async () => {
    await select(16, 5); await press('Italic', 'Fonts');
    await page.keyboard.type('Zed'); await page.keyboard.press('Enter'); await wait(400);
    const z = await cell(16, 5); return [z.v === 'Zed' && z.s.it === 1, z];
  });
  await step('[file] and after a choice from a ribbon menu', async () => {
    await select(17, 5); await fromMenu('Number Format', 'Percent', 'Numbers');
    await page.keyboard.type('7'); await page.keyboard.press('Enter'); await wait(400);
    const z = await cell(17, 5); return [z.v != null && /%/.test(z.s.n?.pattern ?? ''), z];
  });
  await step('[file] Wrap Text wraps the cell and is on; pressed again, off', async () => {
    await select(1, 2); await press('Wrap Text', 'Alignment');
    const a = (await cell(1, 2)).s; const on = (await at('Wrap Text', 'Alignment')).on;
    await press('Wrap Text', 'Alignment');
    const b = (await cell(1, 2)).s; const off = (await at('Wrap Text', 'Alignment')).on;
    return [a.tb === 3 && on && b.tb !== 3 && !off, { a, on, b, off }];
  });
  await step('[file] Merge & Center merges the two selected cells, centres them and is on; pressed again, they are apart', async () => {
    await block(11, 1, 0, 1); await press('Merge & Center', 'Alignment');
    const a = await cell(11, 1); const on = (await at('Merge & Center', 'Alignment')).on;
    await press('Merge & Center', 'Alignment');
    const b = await cell(11, 1);
    return [a.merges.some((m) => m.startRow === 11 && m.endRow === 11 && m.startColumn === 1 && m.endColumn === 2) && a.s.ht === 2 && on && b.merges.length === 0, { merges: a.merges, s: a.s, on, after: b.merges }];
  });
  await step('[file] a font size chosen in the size box sets the cell\'s size, and the box shows it', async () => {
    await select(2, 1); await choose('Font Size', '18', 'Fonts');
    const s = (await cell(2, 1)).s; const b = await at('Font Size', 'Fonts');
    return [s.fs === 18 && b.shown === '18', { s, shown: b.shown }];
  });
  await step('[file] Increase Font Size makes it larger, Decrease Font Size smaller again', async () => {
    await select(2, 1); await press('Increase Font Size', 'Fonts'); const up = (await cell(2, 1)).s.fs;
    await press('Decrease Font Size', 'Fonts'); const down = (await cell(2, 1)).s.fs;
    return [up > 18 && down < up, { up, down }];
  });
  await step('[file] a font chosen in the font box sets the cell\'s font, and the box shows it', async () => {
    await select(3, 1); await choose('Font', 'Georgia', 'Fonts');
    const s = (await cell(3, 1)).s; const b = await at('Font', 'Fonts');
    return [s.ff === 'Georgia' && /Georgia/.test(b.shown), { s, shown: b.shown }];
  });
  await step('[file] a number format chosen in the format box sets the cell\'s format, and the box shows it', async () => {
    await select(2, 3); await fromMenu('Number Format', 'Percent', 'Numbers');
    const s = (await cell(2, 3)).s; const b = await at('Number Format', 'Numbers');
    return [/%/.test(s.n?.pattern ?? '') && /Percent/.test(`${b.shown} ${b.name}`), { s, shown: b.shown, name: b.name }];
  });
  await step('[file] the Percent control sets a percent format; Comma Style a thousands format', async () => {
    await select(3, 3); await press(['Percent', 'Percent Style'], 'Numbers'); const p = (await cell(3, 3)).s.n?.pattern ?? '';
    await select(2, 2); await press('Comma Style', 'Numbers'); const c = (await cell(2, 2)).s.n?.pattern ?? '';
    return [/%/.test(p) && /#,##0/.test(c), { p, c }];
  });
  await step('[file] Increase Decimal shows one more decimal place, Decrease Decimal one fewer', async () => {
    const places = (p) => (/\.(0+)/.exec(p ?? '')?.[1].length ?? 0);
    await select(2, 2); const a = places((await cell(2, 2)).s.n?.pattern);
    await press('Increase Decimal', 'Numbers'); const b = places((await cell(2, 2)).s.n?.pattern);
    await press('Decrease Decimal', 'Numbers'); const c = places((await cell(2, 2)).s.n?.pattern);
    return [b === a + 1 && c === a, { a, b, c, pattern: (await cell(2, 2)).s.n }];
  });
  await step('[file] Underline underlines; Double Underline gives a different, double line', async () => {
    await select(4, 1); await press('Underline', 'Fonts'); const one = (await cell(4, 1)).s.ul;
    await select(5, 1); await press('Double Underline', 'Fonts'); const two = (await cell(5, 1)).s.ul;
    return [one?.s === 1 && two?.s === 1 && JSON.stringify(one) !== JSON.stringify(two), { one, two }];
  });
  await step('[file] Top Align, Align Center and Orientation are on the ribbon and act on the cell (vertical alignment and rotation, not in a "…" menu)', async () => {
    await select(4, 2); await press(['Top Align', 'Align Top'], 'Alignment'); await press(['Align Center', 'Center'], 'Alignment');
    await press(['Orientation', 'Rotation'], 'Alignment'); await pick(/tilt|angle|rotate|vertical/);
    const s = (await cell(4, 2)).s;
    return [s.vt === 1 && s.ht === 2 && !!s.tr && (Number(s.tr.a) !== 0 || !!s.tr.v), s];
  });
  await step('[file] Increase Indent changes the cell\'s format; Decrease Indent puts it back', async () => {
    await select(5, 2); const a = JSON.stringify((await cell(5, 2)).s);
    await press('Increase Indent', 'Alignment'); const b = JSON.stringify((await cell(5, 2)).s);
    await press('Decrease Indent', 'Alignment'); const c = JSON.stringify((await cell(5, 2)).s);
    return [a !== b && c === a, { a, b, c }];
  });
  await step('[file] Borders, All Borders draws the cell\'s four sides; Fill Colour fills it', async () => {
    await select(13, 1); await fromMenu('Borders', 'All Borders', 'Fonts');
    const bd = (await cell(13, 1)).s.bd ?? {};
    await press(['Fill Colour', 'Fill Color'], 'Fonts');
    if (await menu()) await pick(/^(?!no |none|automatic|more)/);
    const bg = (await cell(13, 1)).s.bg;
    return [['t', 'b', 'l', 'r'].every((k) => bd[k]) && !!bg?.rgb, { bd, bg }];
  });
  await step('[file] Strikethrough is reachable from the ribbon (a control, or an entry of one of Home\'s menus) and strikes the cell', async () => {
    await select(13, 2);
    if (await at('Strikethrough')) await press('Strikethrough');
    else {
      const menus = [...(await rib()).groups.flatMap((g) => g.controls.map((c) => ({ ...c, g: g.name }))), ...(await rib()).loose].filter((c) => c.popup && !c.disabled);
      let done = false; const seen = [];
      for (const c of menus) {
        await page.mouse.click(c.x, c.y); await wait(400);
        const m = await menu(); if (!m) { await shut(); continue; }
        seen.push(c.name);
        if (m.some((i) => i.label === 'Strikethrough')) { await pick('Strikethrough'); done = true; break; }
        for (const sub of m.filter((i) => i.sub)) {
          const p = await page.evaluate((l) => window.__rb.item(l, false), sub.label);
          await page.mouse.move(p.x - 4, p.y); await page.mouse.move(p.x, p.y); await wait(450);
          if ((await page.evaluate(() => window.__rb.menus().length)) < 2) { await page.mouse.click(p.x, p.y); await wait(400); }
          if ((await menu())?.some((i) => i.label === 'Strikethrough')) { await pick('Strikethrough'); done = true; break; }
          if ((await page.evaluate(() => window.__rb.menus().length)) > 1) { await page.keyboard.press('Escape'); await wait(200); }
        }
        if (done) break;
        await shut();
      }
      if (!done) throw new Error(`no Strikethrough on the ribbon or in the menus of ${JSON.stringify(seen)}`);
    }
    const s = (await cell(13, 2)).s; return [s.st?.s === 1, s];
  });
  await step('[file] Undo takes the last act back and Redo does it again', async () => {
    await select(14, 1); await press('Bold', 'Fonts');
    await press('Undo', 'Undo'); const a = (await cell(14, 1)).s.bl;
    await press('Redo', 'Undo'); const b = (await cell(14, 1)).s.bl;
    return [a !== 1 && b === 1, { a, b }];
  });
  await step('[file] Format Painter picks up the cell\'s format and is on', async () => {
    await select(1, 1); await press('Format Painter', 'Clipboard');
    const st = await fstate(); const on = (await at('Format Painter', 'Clipboard')).on;
    await page.keyboard.press('Escape'); if ((await fstate()).painter) await press('Format Painter', 'Clipboard');
    return [st.painter === true && on, { painter: st.painter, on }];
  });
  await step('[file] Copy puts the cell on the system clipboard; Paste writes it into another; Cut empties the first', async () => {
    await app.evaluate(({ clipboard }) => clipboard.writeText('nothing yet'));
    await select(2, 1); await press('Copy', 'Clipboard'); await wait(300);
    const clip = await app.evaluate(({ clipboard }) => clipboard.readText());
    await select(20, 1); await press('Paste', 'Clipboard'); await wait(600);
    if ((await menu())) await pick(/^paste$/);
    const pasted = (await cell(20, 1)).v;
    await select(20, 1); await press('Cut', 'Clipboard'); await wait(300);
    await select(21, 1); await press('Paste', 'Clipboard'); await wait(600);
    if ((await menu())) await pick(/^paste$/);
    return [clip.trim() === 'Rent' && pasted === 'Rent' && (await cell(20, 1)).v == null && (await cell(21, 1)).v === 'Rent', { clip, pasted, cut: (await cell(20, 1)).v, moved: (await cell(21, 1)).v }];
  });
  await step('[file] Clear, Clear Formatting takes the format away and keeps the words', async () => {
    await select(1, 1); await fromMenu('Clear', /^clear format(ting|s)$/, 'Editing');
    const c = await cell(1, 1); return [c.v === 'Item' && c.s.bl !== 1, c];
  });
  await step('[file] Sum under a column of numbers writes a SUM of that column', async () => {
    await select(6, 2); await press('Sum', 'Editing');
    if ((await menu())?.some((i) => i.label === 'Sum')) await pick('Sum');
    await wait(400);
    if (!(await cell(6, 2)).f) { await page.keyboard.press('Enter'); await wait(500); }
    const s = await cell(6, 2); return [/^=SUM\(C3:C6\)$/i.test(s.f ?? '') && Math.abs(Number(s.v) - 2797.4) < 0.01, s];
  });
  await step('[file] Sort & Filter, Sort Smallest to Largest sorts the block by that column, the heading staying on top', async () => {
    await select(3, 2); await fromMenu('Sort & Filter', 'Sort Smallest to Largest', 'Editing');
    const costs = await column(2, 1, 5); const items = await column(1, 1, 5);
    return [JSON.stringify(costs) === JSON.stringify(['Cost', 95, 240, 612.4, 1850]) && JSON.stringify(items.slice(0, 2)) === JSON.stringify(['Item', 'Power']), [costs, items]];
  });
  for (const [g, names] of [['Styles', ['Conditional Format', 'Format Table', 'Cell Styles']], ['Cells', ['Insert', 'Delete', 'Format']], ['Editing', ['Fill', 'Find']]]) {
    for (const n of names) await step(`[file] Home, ${g}: a press on ${n} does something a person can see`, async () => { await block(25, 1, 2, 1); return responds(n, g); });
  }

  // ── Keys ──
  await step('[file] Tab reaches the ribbon, and its first stop is the open tab', async () => {
    await goTab('Home'); await gridFocus();
    await page.evaluate(() => { document.activeElement?.blur?.(); window.getSelection()?.removeAllRanges(); });
    let a = null; let n = 0;
    for (; n < 200; n++) { await page.keyboard.press('Tab'); await wait(25); a = await page.evaluate(() => window.__rb.active()); if (a.inRibbon) break; }
    return [!!a?.inRibbon && a.role === 'tab' && a.name === 'Home' && !/^none 0px none$/.test(a.ring), { presses: n + 1, a }];
  });
  await step('[file] Arrow Right moves from the Home tab to Insert and (with Enter if need be) opens it; Arrow Left comes back', async () => {
    const a0 = await page.evaluate(() => window.__rb.active()); if (!a0.inRibbon || a0.role !== 'tab') throw new Error(`focus is not on a ribbon tab: ${JSON.stringify(a0)}`);
    await page.keyboard.press('ArrowRight'); await wait(200);
    const a = await page.evaluate(() => window.__rb.active());
    if (a.selected !== 'true') { await page.keyboard.press('Enter'); await wait(300); }
    const r = await rib(); const open = r?.tabs.find((t) => t.selected)?.name; const g = groupNames(r);
    await page.keyboard.press('ArrowLeft'); await wait(200);
    const b = await page.evaluate(() => window.__rb.active());
    if (b.selected !== 'true') { await page.keyboard.press('Enter'); await wait(300); }
    const back = (await rib())?.tabs.find((t) => t.selected)?.name;
    return [a.inRibbon && a.name === 'Insert' && open === 'Insert' && g.includes('Charts') && b.name === 'Home' && back === 'Home', { a, open, g, b, back }];
  });
  await step('[file] every Home control that is on, and Ask, is reached with Tab and the arrow keys alone', async () => {
    const a0 = await page.evaluate(() => window.__rb.active()); if (!a0.inRibbon) throw new Error(`focus is not in the ribbon: ${JSON.stringify(a0)}`);
    const reached = new Set();
    for (let stop = 0; stop < 140; stop++) {
      const a = await page.evaluate(() => { const x = window.__rb.active(); window.__rbStop = document.activeElement; return x; });
      if (!a.inRibbon) break;
      reached.add(a.name);
      if (a.role !== 'tab' && !a.text) {
        const seen = new Set([a.name]);
        for (let k = 0; k < 90; k++) { await page.keyboard.press('ArrowRight'); await wait(20); const b = await page.evaluate(() => window.__rb.active()); if (!b.inRibbon || seen.has(b.name)) break; seen.add(b.name); reached.add(b.name); }
        await page.evaluate(() => window.__rbStop?.focus());
      }
      await page.keyboard.press('Tab'); await wait(25);
    }
    const r = await rib();
    const want = [...r.groups.flatMap((g) => g.controls), ...r.loose].filter((c) => !c.disabled).map((c) => c.name);
    const missed = want.filter((n) => !reached.has(n));
    return [want.length >= 40 && missed.length === 0 && [...reached].some((n) => /^Ask\b/.test(n)), { controls: want.length, reached: reached.size, missed }];
  });
  await step('[file] Enter on the focused Bold makes the cell bold, and the focused control shows a ring', async () => {
    await select(15, 1);
    const h = await page.evaluateHandle(() => window.__rb.find(['Bold'], 'Fonts')); if (!h.asElement()) throw new Error('no ribbon control named Bold');
    await h.asElement().focus(); await wait(150);
    const a = await page.evaluate(() => window.__rb.active());
    await page.keyboard.press('Enter'); await wait(450);
    const s = (await cell(15, 1)).s; return [s.bl === 1 && a.inRibbon && !/^none 0px none$/.test(a.ring), { s, a }];
  });

  // ── Formulas ──
  await step('[file] Formulas, AutoSum under a column of numbers writes a SUM of it', async () => {
    await goTab('Formulas'); await select(6, 3); await press('AutoSum', 'Function library');
    if ((await menu())?.some((i) => i.label === 'Sum')) await pick('Sum');
    await wait(400);
    if (!(await cell(6, 3)).f) { await page.keyboard.press('Enter'); await wait(500); }
    const s = await cell(6, 3); return [/^=SUM\(D3:D6\)$/i.test(s.f ?? ''), s];
  });
  for (const cat of CATEGORIES) await step(`[file] Formulas, ${cat} opens a menu of functions by name${MEMBER[cat] ? `, ${MEMBER[cat]} among them` : ''}`, async () => {
    await goTab('Formulas'); await select(22, 5); await press(cat, 'Function library');
    const m = await menu(); await shut();
    const fns = (m ?? []).filter((i) => /^[A-Z][A-Z0-9.]+\b/.test(i.label));
    return [!!m && fns.length >= 3 && (!MEMBER[cat] || fns.some((i) => new RegExp(`^${MEMBER[cat]}\\b`).test(i.label))), m?.map((i) => i.label).slice(0, 25) ?? null];
  });
  await step('[file] Formulas, Statistical, AVERAGE inserts the function into the cell', async () => {
    await goTab('Formulas'); await select(23, 5); await fromMenu('Statistical', /^AVERAGE\b/, 'Function library');
    await wait(400);
    if (!/^=AVERAGE\(/i.test((await cell(23, 5)).f ?? '')) { await page.keyboard.type('1,3)'); await page.keyboard.press('Enter'); await wait(600); await shut(); }
    const s = await cell(23, 5); return [/^=AVERAGE\(/i.test(s.f ?? ''), s];
  });
  await step('[file] Formulas, Insert Function opens the list of functions to choose from', async () => {
    await goTab('Formulas'); await select(24, 5); const a = await sig(); await press('Insert Function', 'Function library'); await wait(600);
    const d = await dialogs(); const m = await menu(); const b = await sig(); await shut();
    return [d.length > 0 || !!m || b.pane !== a.pane, { dialogs: d.map((x) => x.name), menu: m?.length ?? null, a, b }];
  });
  await step('[file] Formulas, Show Formulas shows the formulas in the grid and is on; pressed again, the values are back and it is off', async () => {
    await goTab('Formulas'); await select(18, 1);
    const c = await at('Show Formulas', 'Formula auditing'); if (!c) throw new Error('no ribbon control named Show Formulas');
    await page.mouse.move(c.x, c.y); await wait(500);
    const base = await pixels();
    await page.mouse.click(c.x, c.y); await wait(900);
    const shown = await pixels(); const on = (await at('Show Formulas', 'Formula auditing')).on;
    await page.mouse.click(c.x, c.y); await wait(900);
    const back = await pixels(); const off = (await at('Show Formulas', 'Formula auditing')).on;
    return [canSee && shown !== base && back === base && on && !off && !c.on, { canSee, base, shown, back, on, off }];
  });
  await step('[file] Formulas, Trace Precedents on a formula\'s cell does something a person can see', async () => { await goTab('Formulas'); await select(6, 2); return responds('Trace Precedents', 'Formula auditing'); });
  await step('[file] Formulas, Trace Dependents on a cell a formula reads does something a person can see', async () => { await goTab('Formulas'); await select(3, 2); return responds('Trace Dependents', 'Formula auditing'); });
  await shut(); await page.keyboard.press('Escape');

  // ── Data ──
  await step('[file] Data, Sort sorts the block (from its menu: Sort Largest to Smallest), or opens the sort dialog', async () => {
    // The totals the Sum checks wrote under the block (C7, D7) are taken away first, with the keys: a total row
    // touching the data is part of the block a one-cell sort takes, in Excel too, and would sort to the top.
    await goTab('Data'); await block(6, 2, 0, 1); await page.keyboard.press('Delete'); await wait(400);
    if ((await cell(6, 2)).v != null || (await cell(6, 3)).v != null) throw new Error(`the totals under the block were not cleared: ${JSON.stringify([await cell(6, 2), await cell(6, 3)])}`);
    await select(3, 2); await press('Sort', 'Sort and filter'); await wait(500);
    if ((await menu())?.some((i) => i.label === 'Sort Largest to Smallest')) { await pick('Sort Largest to Smallest'); const costs = await column(2, 1, 5); return [JSON.stringify(costs) === JSON.stringify(['Cost', 1850, 612.4, 240, 95]), costs]; }
    const d = await dialogs(); await shut(); return [d.length > 0, { dialogs: d, menu: await menu() }];
  });
  await step('[file] Data, Filter puts a filter on the block and is on; pressed again, off', async () => {
    await goTab('Data'); await select(2, 1); await press('Filter', 'Sort and filter');
    const a = (await fstate()).filter; const on = (await at('Filter', 'Sort and filter')).on;
    await press('Filter', 'Sort and filter');
    const b = (await fstate()).filter; return [a === true && on && b === false, { a, on, b }];
  });
  for (const [g, n, sel] of [['Data tools', 'Text to Columns', [2, 1, 3, 0]], ['Data tools', 'Remove Duplicates', [1, 1, 4, 2]], ['Outline', 'Group', [28, 1, 2, 0]], ['Outline', 'Ungroup', [28, 1, 2, 0]]]) {
    await step(`[file] Data, ${g}: a press on ${n} does something a person can see`, async () => { await goTab('Data'); await block(...sel); return responds(n, g); });
  }

  // ── View ──
  for (const n of ['Headings', 'Gridlines']) await step(`[file] View, ${n} is on; pressed, the grid is drawn without them and it is off; pressed again, they are back`, async () => {
    // The top of the sheet in view: by now an earlier check has left the view at the sheet's last rows, where
    // taking the headings away changes how far the sheet can scroll, and the rows come back two lower.
    await goTab('View'); await host('scrollToCell', 0, 0); await wait(400); await select(18, 1);
    const c = await at(n, 'Show'); if (!c) throw new Error(`no ribbon control named ${n}`);
    await page.mouse.move(c.x, c.y); await wait(500);
    const base = await pixels();
    await page.mouse.click(c.x, c.y); await wait(900);
    const hidden = await pixels(); const off = (await at(n, 'Show')).on;
    await page.mouse.click(c.x, c.y); await wait(900);
    const back = await pixels(); const on = (await at(n, 'Show')).on;
    return [canSee && c.on && hidden !== base && !off && back === base && on, { canSee, was: c.on, base, hidden, off, back, on }];
  });
  await step('[file] View, Freeze Panes, Freeze Top Row freezes one row; Unfreeze lets it go', async () => {
    await goTab('View'); await fromMenu('Freeze Panes', 'Freeze Top Row', 'Window');
    const a = (await cell(0, 0)).freeze; await fromMenu('Freeze Panes', 'Unfreeze', 'Window'); const b = (await cell(0, 0)).freeze;
    return [a?.ySplit === 1 && !(b?.ySplit > 0), { a, b }];
  });
  await step('[file] View, Zoom: a press does something a person can see', async () => { await goTab('View'); return responds('Zoom', 'Zoom'); });

  // ── Insert ──
  for (const [g, n] of [['Tables', 'Table'], ['Charts', 'Column'], ['Charts', 'Line'], ['Charts', 'Pie'], ['Charts', 'Bar'], ['Charts', 'Scatter'], ['Charts', 'More Charts…'], ['Illustrations', 'Shapes']]) {
    await step(`[file] Insert, ${g}: a press on ${n}, with the data selected, does something a person can see`, async () => { await goTab('Insert'); await block(1, 1, 4, 2); return responds(n, g); });
  }
  await shut();

  // ── Past the stated cases: the tab kept, another editor and back, light ──
  await step('[file] with another editor opened and closed, the ribbon is as it was: the same tabs, and Bold says what the cell is', async () => {
    await goTab('Home'); await select(15, 1);
    await cmd(page, 'canvas.newPage'); await wait(1_500); await cmd(page, 'workbench.action.closeActiveEditor'); await wait(1_500);
    const r = await rib(); const b = await at('Bold', 'Fonts');
    return [!!r && JSON.stringify(r.tabs.map((t) => t.name)) === JSON.stringify(TABS) && r.tabs.filter((t) => t.selected).length === 1 && !!b?.on, { tabs: r?.tabs.map((t) => [t.name, t.selected]), bold: b?.on }];
  });
  await step('[file] in light mode the ribbon is light with the app, and dark in dark', async () => {
    const dark = (await rib())?.bg;
    await page.evaluate(() => document.documentElement.setAttribute('data-px-mode', 'light')); await wait(1_200);
    const light = (await rib())?.bg; await shot('file-home-light');
    await page.evaluate(() => document.documentElement.removeAttribute('data-px-mode')); await wait(900);
    return [lum(light) > 0.8 && lum(dark) >= 0 && lum(dark) < 0.3, { dark, light }];
  });

  // ── Ask: from a tab other than Home, the selection goes to the chat, nothing sent ──
  await step('[file] Ask, pressed on the Data tab, attaches the selected cells to the chat and sends nothing', async () => {
    await goTab('Data'); await block(2, 2, 3, 0);
    const c = await at('Ask'); if (!c || c.group) throw new Error(`no Ask outside the groups: ${JSON.stringify(c)}`);
    await page.mouse.click(c.x, c.y); await wait(1_500);
    const chat = await page.evaluate(() => ({ chips: [...document.querySelectorAll('.parallx-chat-context-chip--selection')].filter((e) => e.getClientRects().length).map((e) => `${e.textContent.replace(/\s+/g, ' ').trim()} | ${e.title || e.getAttribute('data-parallx-title') || e.getAttribute('aria-label') || ''}`), sent: [...document.querySelectorAll('.parallx-chat-message')].filter((e) => e.getClientRects().length).length }));
    await shot('file-ask');
    return [chat.chips.length === 1 && /C3:C6/.test(chat.chips[0]) && /Budget/.test(chat.chips[0]) && chat.sent === 0, chat];
  });
  await step('[file] with the chat open and the pane narrow, the ribbon stays inside the pane and Ask is still on the tab row', async () => {
    const r = await rib(); const ask = r?.loose.find((c) => /^Ask\b/.test(c.name));
    return [!!r && !!ask && r.box.right <= r.paneBox.right + 1 && ask.box.right <= r.paneBox.right + 1 && ask.box.top < r.tabs[0].box.bottom, r && { ribbon: r.box, pane: r.paneBox, ask: ask?.box }];
  });
  // The chat goes away again if Ask opened it (the problem is opened in a pane as wide as the others were).
  if (await page.evaluate(() => { const a = document.querySelector('[data-part-id="workbench.parts.auxiliarybar"]'); return !!a && a.getClientRects().length > 0 && a.getBoundingClientRect().width > 50; })) { await cmd(page, 'workbench.action.toggleAuxiliaryBar'); await wait(800); }
  await closeAll();

  // ════ S. The Scratch Sheet ════
  await cmd(page, 'worksheet.openScratch'); await sheetReady();
  await structure('[scratch]', { reset: undefined, each: false });
  await step('[scratch] Bold on the ribbon makes the cell bold', async () => { await select(3, 3); await press('Bold', 'Fonts'); const s = (await cell(3, 3)).s; return [s.bl === 1, s]; });
  await shot('scratch-home');
  await closeAll();

  // ════ P. A practice problem (the seeded bank) ════
  await cmd(page, 'worksheet.bank'); await wait(2_000);
  const pt = (sel) => page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].filter((x) => x.getClientRects().length)[0]; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  if (!await pt('.ws-bankrow')) { const g = await pt('.ws-list__group'); if (g) { await page.mouse.click(g.x, g.y); await wait(1_000); } }
  const row = await pt('.ws-bankrow');
  if (row) { await page.mouse.click(row.x, row.y); await wait(3_500); }
  await sheetReady().catch(() => {});
  console.log(`[problem] opened from the bank: ${await page.evaluate(() => [...document.querySelectorAll('.ws-pane__sheet')].some((e) => e.getClientRects().length && e.__wsHost))}`);
  await structure('[problem]', { reset: true, each: false });
  // The seeded problem's sheet is 60 rows by 20 columns, its givens in B1:D9: the work goes in G11:G15, on screen.
  await step('[problem] Reset, in the group Reset sheet, asks first and then puts the sheet back as it was given', async () => {
    await select(10, 6); await gridFocus(); await page.keyboard.type('Zap'); await page.keyboard.press('Enter'); await wait(500);
    const typed = (await cell(10, 6)).v;
    await press('Reset', 'Reset sheet'); await wait(600);
    const d = await dialogs(); const yes = d.flatMap((x) => x.buttons).find((b) => /^Reset/.test(b.name));
    const still = (await cell(10, 6)).v;
    if (yes) { await page.mouse.click(yes.x, yes.y); await wait(2_500); await sheetReady().catch(() => {}); }
    const after = (await cell(10, 6)).v;
    return [typed === 'Zap' && d.length > 0 && still === 'Zap' && !!yes && after == null, { typed, dialogs: d.map((x) => [x.name, x.buttons.map((b) => b.name)]), still, after }];
  });
  await step('[problem] Bold and Sum on the ribbon act on a practice sheet too', async () => {
    await select(11, 6); await press('Bold', 'Fonts'); const s = (await cell(11, 6)).s;
    for (const [r, v] of [[12, '2'], [13, '3']]) await host('setCellText', r, 6, v);
    await select(14, 6); await press('Sum', 'Editing'); if ((await menu())?.some((i) => i.label === 'Sum')) await pick('Sum');
    await wait(400); if (!(await cell(14, 6)).f) { await page.keyboard.press('Enter'); await wait(500); }
    const f = (await cell(14, 6)).f; return [s.bl === 1 && /^=SUM\(G13:G14\)$/i.test(f ?? ''), { s, f }];
  });
  await shot('problem-home');

  const errs = errors.filter((e) => !/favicon|ResizeObserver|Ollama|EmbeddingService|IndexingPipeline|ERR_CONNECTION_REFUSED|Failed to fetch/.test(e));
  check('the ribbon was there and the run made no page errors', ribbonSeen && errs.length === 0, { ribbonSeen, errs: errs.slice(0, 5) });
} catch (e) {
  check('the run finished', false, String(e?.stack ?? e).slice(0, 600));
  await shot('stopped').catch(() => {});
} finally { await app?.close().catch(() => {}); }

console.log(`\n${passed} passed, ${failed.length} failed. Shots: ${shots}`);
process.exit(failed.length ? 1 : 0);
