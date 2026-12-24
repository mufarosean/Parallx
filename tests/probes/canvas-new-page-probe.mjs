// canvas-new-page-probe.mjs — what a person meets when starting a Canvas page: the Pages
// sidebar before there is a page, the row of starts under an empty page, and the list of
// every template.
//
// Boots the built app hidden with a new profile and an empty workspace and uses the real
// mouse and keys.
//
//   npm run probes -- canvas-new-page
import { boot } from './mockup-app.mjs';

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const { app, page, wait, shot, nav, shots } = await boot(process.argv[2] || `test-results/probe-canvas-new-page-${Date.now()}`);
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
async function until(fn, ms = 10000, step = 200) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await wait(step); } }
/** A visible element by its id (data-px-id) or, with `words`, by its exact words among `sel`: its centre. */
const at = (sel, words) => page.evaluate(({ sel, words }) => { const n = Array.from(document.querySelectorAll(sel)).find((x) => x.getClientRects().length && (!words || (x.textContent || '').trim() === words)); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, { sel, words });
const click = async (sel, words) => { const p = await until(() => at(sel, words)); if (!p) throw new Error(`not found: ${sel} ${words || ''}`); await page.mouse.click(p.x, p.y); };
const starts = () => page.evaluate(() => { const b = Array.from(document.querySelectorAll('.canvas-page-starts')).find((n) => n.getClientRects().length); return b ? { label: b.getAttribute('aria-label'), buttons: Array.from(b.querySelectorAll('button')).map((x) => (x.textContent || '').trim()), left: Math.round(b.getBoundingClientRect().left), right: Math.round(b.getBoundingClientRect().right) } : null; });
const pageText = () => page.evaluate(() => { const pm = Array.from(document.querySelectorAll('.ProseMirror')).filter((n) => n.getBoundingClientRect().width > 200).pop(); return pm ? { text: (pm.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200), left: Math.round(pm.getBoundingClientRect().left), right: Math.round(pm.getBoundingClientRect().right) } : null; });
const dialog = () => page.evaluate(() => { const d = Array.from(document.querySelectorAll('.canvas-template-picker')).find((n) => n.getClientRects().length); if (!d) return null; const f = document.activeElement; return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), title: (d.querySelector('.canvas-template-picker-title')?.textContent || '').trim(), titleFont: getComputedStyle(d.querySelector('.canvas-template-picker-title')).fontFamily.slice(0, 12), rows: Array.from(d.querySelectorAll('.canvas-template-row')).map((b) => (b.childNodes.length ? (b.querySelector('.px-btn__label')?.textContent || '') : '').trim()), focus: d.contains(f) ? (f.querySelector('.px-btn__label')?.textContent || f.textContent || '').trim() : null, buttons: Array.from(d.querySelectorAll('.canvas-template-picker-footer button')).map((b) => (b.textContent || '').trim()) }; });

try {
  await nav();
  // ── The Pages sidebar before there is a page ──
  const first = await page.evaluate(() => { const e = document.querySelector('.canvas-empty'); return e ? { title: (e.querySelector('.canvas-empty-title')?.textContent || '').trim(), font: getComputedStyle(e.querySelector('.canvas-empty-title')).fontFamily.slice(0, 12), words: (e.querySelector('.canvas-empty-subtitle')?.textContent || '').trim(), buttons: Array.from(e.querySelectorAll('button')).map((b) => (b.textContent || '').trim()), hints: e.querySelectorAll('kbd').length } : null; });
  await shot('1-no-pages');
  check('1. with no page, the sidebar says "No pages yet" in the app\'s title face, two short sentences, and one button', !!first && first.title === 'No pages yet' && /Newsreader/.test(first.font) && first.words === 'A page holds text, lists, tables and pictures. Create one below.' && first.buttons.join('|') === 'New Page' && first.hints === 0, first);

  // ── A new page offers its starts ──
  await click('[data-px-id="canvas.sidebar.empty.blankPage"]');
  const row = await until(starts, 15000);
  const pm = await pageText();
  await wait(600); await shot('2-new-page');
  check('2. the new page opens at once with a row "Start with": the four templates and All Templates…', !!row && row.buttons.join('|') === 'Daily note|Meeting notes|Quiz|Project brief|All Templates…' && row.label === 'Start this page with', row);
  check('3. the row is as wide as the page\'s own text, not the whole pane', !!row && !!pm && Math.abs(row.left - pm.left) <= 2 && Math.abs(row.right - pm.right) <= 2, { row, pm });

  // ── The list of every template ──
  await click('[data-px-id="canvas.pageStarts.all"]');
  const d = await until(dialog, 8000);
  await wait(400); await shot('3-all-templates');
  check('4. All Templates… opens a dialog named New Page: Blank Page first, then the templates; Manage Templates… and Cancel below', !!d && d.role === 'dialog' && d.modal === 'true' && d.title === 'New Page' && /Newsreader/.test(d.titleFont) && d.rows.join('|') === 'Blank Page|Daily note|Meeting notes|Quiz|Project brief' && d.buttons.join('|') === 'Manage Templates…|Cancel', d);
  check('5. the keys are on its first row', !!d && d.focus === 'Blank Page', d && d.focus);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await wait(200);
  check('6. the arrows walk the list', (await dialog())?.focus === 'Meeting notes', (await dialog())?.focus);
  await page.keyboard.press('End'); await wait(150);
  const atEnd = (await dialog())?.focus;
  await page.keyboard.press('Escape'); await wait(400);
  check('7. End reaches the last row; Escape closes the dialog and the page is still empty with its row', atEnd === 'Project brief' && !(await dialog()) && !!(await starts()), { atEnd, dialog: await dialog(), starts: await starts() });
  await click('[data-px-id="canvas.pageStarts.all"]'); await until(dialog, 8000);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  const filled = await until(async () => { const t = await pageText(); return t && /Attendees/i.test(t.text) ? t : null; }, 8000);
  await wait(800); await shot('4-filled');
  check('8. Enter on Meeting notes fills the page that is open (no second page), and the row is gone', !!filled && !(await starts()) && (await page.evaluate(() => document.querySelectorAll('.canvas-tree-list .canvas-node:not(.canvas-recent-node)').length)) === 1, { filled, starts: await starts() });
  const title = await until(() => page.evaluate(() => { const n = Array.from(document.querySelectorAll('.canvas-tree-list .canvas-node:not(.canvas-recent-node)')).find((x) => x.getClientRects().length); return n && /Meeting/.test(n.textContent || '') ? (n.textContent || '').trim() : null; }), 8000);
  check('9. the page, which had no title of its own, takes the template\'s', !!title, title);

  // ── A second page: a start by its button; typing sends the row away ──
  await click('[data-px-id="canvas.sidebar.newPage"]');
  await until(starts, 15000);
  const pmAt = await page.evaluate(() => { const pm = Array.from(document.querySelectorAll('.ProseMirror')).filter((n) => n.getBoundingClientRect().width > 200).pop(); const r = pm.getBoundingClientRect(); return { x: r.x + 40, y: r.y + 12 }; });
  await page.mouse.click(pmAt.x, pmAt.y); await page.keyboard.type('x'); await wait(500);
  const typed = await starts();
  await page.keyboard.press('Backspace'); await wait(500);
  check('10. a letter typed sends the row away; the page emptied again brings it back', !typed && !!(await starts()), { typed, back: await starts() });
  await click('.canvas-page-starts button', 'Quiz');
  const quiz = await until(async () => { const t = await pageText(); return t && t.text.length > 10 && !(await starts()) ? t : null; }, 8000);
  check('11. a press on Quiz fills this page', !!quiz, quiz);

  // ── The + menu ──
  await click('[data-px-id="canvas.sidebar.newPageOptions"]'); await wait(700);
  const menu = await page.evaluate(() => Array.from(document.querySelectorAll('.canvas-sidebar-add-popover-item')).filter((n) => n.getClientRects().length).map((n) => (n.textContent || '').trim()));
  await page.keyboard.press('Escape');
  check('12. the + menu keeps Blank Page, Database, Mini-App Page and From Template…, and no longer lists Manage Templates…', menu.join('|') === 'Blank Page|Database|Mini-App Page|From Template…', menu);
  check('13. no error in the page', errors.length === 0, errors);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await shot('stopped'); } catch { /* no window */ }
} finally {
  await app.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
