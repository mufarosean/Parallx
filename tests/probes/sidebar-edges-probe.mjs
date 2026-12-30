// sidebar-edges-probe.mjs — the sidebar's two edges, measured in every tool.
//
// The rule (src/theme/px-tokens.css, --px-side-*): a label's words start at 16 px from the
// sidebar's left, the content under it at 40 px and each level deeper 20 px further in, a row's
// name 22 px after its icon, and a row of words only under its parent's name. Open follows it too.
// At the right, a mark (a fold arrow, a +, the dots) has its centre 20 px from the edge, one beside it 46.
//
// Boots the built app hidden with every tool and extension turned on, opens each tool's sidebar
// and measures where every label and row begins. A tool that drifts fails here by name.
//
//   npm run probes -- sidebar-edges
import fs from 'node:fs/promises'; import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';
const root = path.resolve(process.argv[2] || `test-results/probe-sidebar-edges-${Date.now()}`);
await fs.mkdir(path.join(root, 'app', 'ext'), { recursive: true });
for (const d of await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(repo, 'ext', d.name), path.join(root, 'app', 'ext', d.name)).catch(() => {});
for (const d of ['Readings/Mack (1994)', 'Readings/Venter (1998)', 'Exams']) await fs.mkdir(path.join(root, 'workspace', d), { recursive: true });
for (const f of ['Readings/Mack (1994)/notes.md', 'Readings/Mack (1994)/summary.md', 'Exams/2025 spring.md', 'plan.md']) await fs.writeFile(path.join(root, 'workspace', f), '# x\n');
const { app, page, wait, run, shot, shots } = await boot(root);
const problems = []; const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got).slice(0, 700)}`}`); if (!ok) problems.push(name); };
try {
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 1400); }); await wait(800);
  await page.evaluate(async () => { const S = window.__parallx_workbench__._services; const en = S.get({ id: 'IToolEnablementService' }); for (const t of S.get({ id: 'IToolRegistryService' }).getAll()) { const id = t.description?.manifest?.id || t.manifest?.id || t.id; try { if (!en.isEnabled?.(id)) await en.setEnablement(id, true); } catch { /* fixed on */ } } });
  await wait(9000);
  const make = (title, parentId) => page.evaluate(async ([title, parentId]) => { const r = await Promise.race([window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool('canvas_create_page', { title, ...(parentId ? { parentId } : {}) }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }), new Promise((r) => setTimeout(() => r(null), 5000))]); const m = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(String(r?.content || '')); return m ? m[0] : null; }, [title, parentId]);
  const ex = await make('Exam 7 notes'); await make('Mack (1994)', ex); await make('Venter (1998)', ex); await make('Weekly review'); await wait(800);
  await page.evaluate(() => {
    const L = 16, C = 40, NAME = 22, STEP = 20, END = 8;
    const side = () => document.querySelector('[data-part-id="workbench.parts.sidebar"]');
    const shown = (el, stop) => { for (let n = el; n && n !== stop.parentElement; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || cs.opacity === '0' || cs.display === 'none') return false; } return true; };
    const isChevron = (svg) => { const r = svg.getBoundingClientRect(); return r.width <= 12.5 || /m6 9 6 6 6-6|m9 18 6-6-6-6|m18 15-6-6-6 6|m15 18-6-6 6-6/.test(svg.innerHTML) || /chevron|twist|toggle|caret|arrow|expand|fold/i.test(`${svg.parentElement?.className} ${svg.parentElement?.parentElement?.className}`); };
    /** Where a line's own content begins: its icon, or its words when it has none. A fold arrow is not content. */
    const refX = (el, words = false) => { let icon = Infinity, text = Infinity, chev = Infinity; const w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) { if (!n.nodeValue.trim() || n.parentElement.closest('svg') || !shown(n.parentElement, el)) continue; /* letters drawn in an icon ("MD") are not the row's name */ const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); if (r.width > 0) text = Math.min(text, r.left); } else if (n.tagName.toLowerCase() === 'svg') { const r = n.getBoundingClientRect(); if (r.width > 0 && shown(n, el)) { if (isChevron(n)) chev = Math.min(chev, r.left); else icon = Math.min(icon, r.left); } } else if (n.tagName === 'INPUT' || n.tagName === 'IMG' || /(^|\s)(tree-node-icon|[a-z-]*file-icon|fc-[a-z_-]*icon|[a-z_-]*swatch|[a-z_-]*checkbox)(\s|$)/.test(String(n.className))) { const r = n.getBoundingClientRect(); if (r.width > 0 && r.width < 40 && shown(n, el)) icon = Math.min(icon, r.left); else if (r.width >= 40 && n.tagName === 'INPUT') text = Math.min(text, r.left + (parseFloat(getComputedStyle(n).paddingLeft) || 0)); } } return words ? text : isFinite(icon) ? Math.min(icon, text) : Math.min(chev, text); };
    const LABELS = '.canvas-sidebar-recents-header, .canvas-sidebar-section-header, .px-section-label, .br-section-head, .cl-side-level, .tg-chat-section-header, .fc-sb__section-head, .mo-sidebar-section-header, .st-sb__secl, .column-open-label, .open-editors-group-header';
    const ROWS = '.tree-node, .canvas-node, .canvas-sidebar-search, .canvas-sidebar-trash-btn, .dashboard-sidebar__newbtn, .dashboard-sidebar__row, .planner-sidebar__row, .planner-sidebar__row-label, .ws-nav__item, .px-btn, .budget-label, .budget-nav-footer, .cl-side-row, .tg-search, .tg-nav-item-label, .tg-empty, .fc-sb__nav-item, .fc-today__done, .fc-sb__decks > *, .mo-sidebar-item, .mo-sidebar-hint, .mo-sidebar-search, .st-sb__none, .st-sb__it, .open-editors-item, .br-item';
    const linesOf = (rootEl) => {
      const vis = (n) => n.getClientRects().length && !n.closest('.px-datepicker, .canvas-empty');
      let labels = Array.from(rootEl.querySelectorAll(LABELS)).filter(vis); labels = labels.filter((n) => !labels.some((m) => m !== n && m.contains(n)));
      let rows = Array.from(rootEl.querySelectorAll(ROWS)).filter(vis).filter((n) => !n.closest(LABELS)).map((n) => (n.tagName === 'SPAN' || n.tagName === 'INPUT') ? (n.closest('button, a, [role="button"], label') || n.parentElement) : n);
      rows = [...new Set(rows)].filter((n) => rootEl.contains(n) && n !== rootEl); rows = rows.filter((n) => !rows.some((m) => m !== n && m.contains(n)));
      return [...labels.map((n) => ({ n, kind: 'label' })), ...rows.map((n) => ({ n, kind: 'row' }))].sort((a, b) => a.n.getBoundingClientRect().top - b.n.getBoundingClientRect().top);
    };
    /** Every line of the sidebar's Open list and of the tool in front that is off the rule, in words. */
    window.__sidebarEdges = () => {
      const sx = side().getBoundingClientRect().left; const right = side().getBoundingClientRect().right; const off = []; let n = 0;
      const near = (a, b) => Math.abs(a - b) <= 1;
      for (const zone of [side().querySelector('.sidebar-open'), side().querySelector('.sidebar-views')]) {
        if (!zone) continue;
        for (const l of linesOf(zone)) {
          const words = (l.n.textContent || '').trim().slice(0, 22); n++;
          if (l.kind === 'label') { const x = Math.round(refX(l.n, true) - sx); if (isFinite(x) && !near(x, L)) off.push(`label "${words}" at ${x}, not ${L}`); continue; }
          if (!(l.n.textContent || '').trim() && !l.n.querySelector('input')) continue; // a button of an icon alone is a control on a row, not a row
          const ix = refX(l.n) - sx; const tx = refX(l.n, true) - sx; if (!isFinite(ix)) continue;
          const wordsOnly = !(tx - ix > 6);
          const k = Math.round((ix - (wordsOnly ? C + NAME : C)) / STEP);
          const want = (wordsOnly && ix > C + 4 ? C + NAME : C) + Math.max(0, wordsOnly && ix > C + 4 ? k : Math.round((ix - C) / STEP)) * STEP;
          if (!near(ix, want)) off.push(`row "${words}" at ${Math.round(ix)}, not ${want}`);
          else if (!wordsOnly && isFinite(tx) && !near(tx - ix, NAME)) off.push(`name of "${words}" ${Math.round(tx - ix)} after its icon, not ${NAME}`);
          const r = l.n.getBoundingClientRect(); if (r.right > right - END + 1) off.push(`row "${words}" ends ${Math.round(right - r.right)} from the right edge, not ${END}`);
        }
      }
      // The right-hand line: a mark at a row's or a label's right has its centre 20 px in, one beside it 46.
      for (const zone of side().querySelectorAll('.sidebar-open, .sidebar-header, .sidebar-views')) for (const s of zone.querySelectorAll('svg')) {
        if (!s.getClientRects().length || s.closest('.px-datepicker, .ui-segmented-control, .mo-browse-seg, .canvas-empty') || s.closest('button')?.textContent.trim() && !s.closest('button').matches(LABELS + ', .br-section-head')) continue;
        const r = s.getBoundingClientRect(); const at = right - r.left - r.width / 2;
        if (at < 60 && !near(at, 20) && !near(at, 46)) off.push(`mark ${s.closest('button')?.title || s.closest('[class]').parentElement.className} at ${Math.round(at)} from the right, not 20 or 46`);
      }
      return { lines: n, off };
    };
  });
  const ids = await page.evaluate(() => Array.from(document.querySelectorAll('.sidebar-tools [data-px-id^="activitybar."]')).map((n) => [n.getAttribute('data-px-id'), (n.querySelector('.activity-bar-item-name')?.textContent || '').trim()]));
  check('every tool with a sidebar is here (twelve)', ids.length === 12, ids.map((x) => x[1]));
  /** The pointer down the whole sidebar: what shows only under it may not lie on another mark, or on words. */
  const sweep = async (whole) => {
    await page.addStyleTag({ content: '[data-part-id="workbench.parts.sidebar"] * { transition: none !important; }' });
    const box = await page.evaluate(() => { const r = document.querySelector('[data-part-id="workbench.parts.sidebar"]').getBoundingClientRect(); const own = document.querySelector('[data-part-id="workbench.parts.sidebar"] .sidebar-header')?.getBoundingClientRect(); return { x: r.x + r.width / 2, top: r.top, own: own?.top ?? r.top, bottom: Math.min(r.bottom, (own?.top ?? r.top) + 420) }; });
    const found = new Set();
    for (let y = (whole ? box.top : box.own) + 8; y < box.bottom; y += 22) { // a row is 26 px
      await page.mouse.move(box.x, y); await wait(8);
      for (const f of await page.evaluate(() => {
        const side = document.querySelector('[data-part-id="workbench.parts.sidebar"]');
        const seen = (e) => { for (let n = e; n && n !== side.parentElement; n = n.parentElement) { const c = getComputedStyle(n); if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) < 0.3) return false; } return true; };
        const name = (e) => e.closest('[aria-label], [title]')?.getAttribute('aria-label') || e.closest('[title]')?.title || e.closest('[class]')?.parentElement?.className || '?';
        const marks = [...side.querySelectorAll('svg')].filter((e) => !e.parentElement.closest('svg') && e.getClientRects().length && seen(e)).map((e) => ({ e, r: e.getBoundingClientRect() })).filter((m) => m.r.width >= 6 && document.elementsFromPoint(m.r.x + m.r.width / 2, m.r.y + m.r.height / 2).some((x) => x === m.e || m.e.contains(x) || x.contains(m.e) && x !== side && side.contains(x)));
        const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
        const out = [];
        marks.forEach((a, i) => marks.slice(i + 1).forEach((b) => { if (!a.e.closest('.px-icon-stack') && over(a.r, b.r)) out.push(`${name(a.e)} on ${name(b.e)}`); }));
        return out;
      })) found.add(f);
    }
    return [...found];
  };
  for (const [id, name] of ids) {
    const p = await page.evaluate((id) => { const n = document.querySelector(`[data-px-id="${id}"]`); n?.scrollIntoView({ block: 'nearest' }); const r = n?.getBoundingClientRect(); return r && r.height ? { x: r.x + 60, y: r.y + r.height / 2 } : null; }, id);
    if (!p) { check(`${name}: its row is in the tool list`, false, id); continue; }
    await page.mouse.click(p.x, p.y); await wait(2000);
    if (name === 'Explorer') for (const f of ['Readings', 'Mack (1994)']) { const at = await page.evaluate((f) => { const n = Array.from(document.querySelectorAll('.tree-node-label')).find((x) => x.getClientRects().length && x.textContent.trim() === f); const r = n?.getBoundingClientRect(); return r ? { x: r.x + 10, y: r.y + r.height / 2 } : null; }, f); if (at) { await page.mouse.click(at.x, at.y); await wait(600); } }
    await page.mouse.move(900, 600); await wait(300);
    const m = await page.evaluate(() => window.__sidebarEdges());
    check(`${name}: every label at 16 px, every row at 40 px (20 a level), every name 22 px after its icon, every mark at the right on its line (${m.lines} lines)`, m.lines > 0 && m.off.length === 0, m.off);
    await shot(name.toLowerCase().replace(/[^a-z]+/g, '-'));
    const lies = await sweep(id === ids[0][0]); // the tools, Open and the foot are the same in every tool
    check(`${name}: with the pointer on any row, no mark lies on another`, lies.length === 0, lies);
  }
  const open = await page.locator('.sidebar-open .column-open-label').boundingBox(); await page.mouse.move(open.x + 60, open.y + open.height / 2); await wait(500); await shot('open-pointed-at');
  // Open again with the editor split: a label for each group, and the same two edges.
  for (const id of ['parallx.planner', 'parallx.worksheet']) { await run('canvas.openAppLink', `parallx://place/tools/tool?id=${id}`); await wait(1200); }
  await run('workbench.action.splitEditor'); await wait(1500);
  const split = await page.evaluate(() => ({ groups: document.querySelectorAll('.sidebar-open .open-editors-group-header').length, ...window.__sidebarEdges() }));
  check(`Open with the editor split: ${split.groups} group labels at 16 px, their rows at 40 px`, split.groups === 2 && split.off.length === 0, split);
  const ends = await page.evaluate(() => { const list = document.querySelector('.sidebar-open .open-editors-view'); const right = document.querySelector('[data-part-id="workbench.parts.sidebar"]').getBoundingClientRect().right; return { scrolls: list.scrollHeight > list.clientHeight, ends: [...new Set([...list.querySelectorAll('.open-editors-item')].map((r) => Math.round(right - r.getBoundingClientRect().right)))] }; });
  check('Open scrolling: its rows still end 8 px from the right edge (1 px for the border)', ends.scrolls && ends.ends.length === 1 && Math.abs(ends.ends[0] - 8) <= 1, ends);
  await shot('open-split');
  check('no error in the page', errors.length === 0, errors);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`); problems.push('the probe stopped');
} finally { await app.close().catch(() => {}); }
console.log(`\n[probe] page errors: ${errors.length}`);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
