// canvas-formula-values-probe.mjs — a formula that works itself out, as a person uses it.
//
// Real app, hidden: values typed after "where", the answer under the formula, a number dragged by
// mouse and by finger, stepped and typed by keyboard, Mack's variance read from a table that then
// changes, a missing value, the page closed and opened again, and the AI's reading of it.
//
//   npm run probes -- canvas-formula-values
import path from 'node:path';
import { boot } from './mockup-app.mjs';
const { app, page, wait, run, shot, shots } = await boot(path.resolve(process.argv[2] || `test-results/probe-canvas-formula-values-${Date.now()}`), { args: ['--force-device-scale-factor=2'] });
const problems = []; const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got).slice(0, 700)}`}`); if (!ok) problems.push(name); };
const type = async (text) => { await page.keyboard.type(text, { delay: 8 }); await wait(60); };
const press = async (...keys) => { for (const k of keys) { await page.keyboard.press(k); await wait(60); } };
const look = () => page.evaluate(() => {
  const vis = (n) => n.getClientRects().length > 0; const lines = [...document.querySelectorAll('.canvas-formula-values')].filter(vis);
  const kept = []; window.__tiptapEditor.state.doc.descendants((n) => { if (n.type.name === 'mathBlock') kept.push([n.attrs.latex, n.attrs.values]); });
  return { kept, open: !!document.querySelector('.canvas-formula'), text: document.querySelector('.canvas-formula textarea')?.value, active: document.activeElement?.getAttribute('aria-label'), selected: window.__tiptapEditor.state.selection.constructor.name.replace(/^_/, ''),
    lines: lines.map((l) => ({ answer: l.querySelector('.canvas-formula-values__answer').textContent, items: [...l.querySelectorAll('.canvas-formula-values__item')].map((i) => i.querySelector('input')?.value ?? i.lastElementChild.textContent), buttons: l.querySelectorAll('button').length })) };
});
const input = (line, i) => page.evaluate(([line, i]) => { const l = [...document.querySelectorAll('.canvas-formula-values')].filter((n) => n.getClientRects().length)[line]; const r = l.querySelectorAll('input')[i].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, [line, i]);
const TOOL = (name, args) => page.evaluate(async ([name, args]) => (await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) })).content, [name, args]);
try {
  const made = await TOOL('canvas_create_page', { title: 'Mack', markdown: '## Paid\n\n| Year | 12 | 24 | 36 |\n|---|---|---|---|\n| 2021 | 100 | 150 | 165 |\n| 2022 | 110 | 170 | |\n| 2023 | 120 | 174 | |\n\n## Variance\n\nThe first factor and its variance.' });
  const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(made)[0]; await run('canvas.openPage', id); await wait(1300);
  const last = await page.evaluate(() => { const r = [...document.querySelectorAll('.ProseMirror p')].filter((n) => /its variance/.test(n.textContent)).pop().getBoundingClientRect(); return { x: r.right - 4, y: r.y + r.height / 2 }; });
  await page.mouse.click(last.x, last.y); await press('End', 'Enter'); await type('/block eq'); await wait(250); await press('Enter');
  await type('sigma^2 = 1/(n-1) sum_(i=1)^n (x_i - m)^2 where n = 5, m = 2, x = 1, 3, 2, 4, 5'); await wait(150);
  let s = await look(); check('the answer shows while the values are typed', s.open && s.lines[0]?.answer === '= 3.75', s); await shot('typing');
  await press('Enter'); await wait(150); s = await look();
  check('Enter keeps the values beside the LaTeX', s.kept[0][1] === 'n = 5, m = 2, x = 1, 3, 2, 4, 5' && !/where/.test(s.kept[0][0]) && s.lines[0].items.join('|') === '5|2|5 numbers' && s.lines[0].buttons === 0, s); await shot('simple-dark');
  let at = await input(0, 1); await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.mouse.move(at.x + 6, at.y); await page.mouse.move(at.x + 12, at.y); s = await look(); const during = s;
  await page.mouse.up(); await wait(100); s = await look();
  check('a number dragged sideways: the answer follows, the page keeps it at the end', during.lines[0].answer === '= 7.5' && /m = 2,/.test(during.kept[0][1]) && /m = 5,/.test(s.kept[0][1]) && !s.open, { during, s });
  await page.mouse.click(at.x, at.y); await wait(100); await press('ArrowDown', 'ArrowDown', 'ArrowDown'); s = await look(); check('a click on it, then the arrow keys', s.active === 'm' && s.lines[0].answer === '= 3.75' && !s.open, s); await shot('focus');
  await type('3'); await press('Enter'); s = await look(); check('a number typed over it, and Enter', /m = 3,/.test(s.kept[0][1]) && s.lines[0].answer === '= 2.5', s);
  await press('Escape'); s = await look(); check('Escape leaves it with the formula selected', s.selected === 'NodeSelection' && !s.open, s);
  await press('Tab'); s = await look(); check('Tab from the selected formula goes to its first number', s.active === 'n', s); await press('Escape');
  await press('Control+z'); s = await look(); check('undo takes the number back alone', s.lines[0].items[1] !== '3' && /m = [25],/.test(s.kept[0][1]), s);
  const cdp = await page.context().newCDPSession(page); at = await input(0, 0); const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: at.y }] });
  await touch('touchStart', at.x); for (const d of [4, 8, 12]) { await touch('touchMove', at.x + d); await wait(30); } await touch('touchEnd'); await wait(150); s = await look();
  check('a finger changes it too; past the end of the list it says so', /^n = [678]/.test(s.kept[0][1]) && s.lines[0].answer === 'x has 5 numbers, and number 6 is asked for', s); await shot('missing');
  await page.evaluate(() => { const e = window.__tiptapEditor; e.commands.focus('end'); }); await wait(100);
  await page.evaluate(() => { const e = window.__tiptapEditor; let end = 0; e.state.doc.forEach((n, p) => { if (n.type.name === 'mathBlock') end = p + n.nodeSize; }); e.chain().insertContentAt(end, { type: 'paragraph' }).setTextSelection(end + 1).focus().run(); }); await wait(150);
  await type('/block eq'); await wait(250); await press('Enter'); await type('hat sigma_k^2 = 1/(n-k-1) sum_(i=1)^(n-k) C_i,k (C_(i,k+1)/C_i,k - hat f_k)^2 where n = 4, k = 1, hat f_k = 1.497, C = the table Paid'); await press('Enter'); await wait(200);
  const mack = (c22) => { const a = [100, 110, 120]; const b = [150, c22, 174]; return a.reduce((t, c, i) => t + c * (b[i] / c - 1.497) ** 2, 0) / 2; };
  const near = (text, n) => Math.abs(Number(text.replace(/[≈=,\s]/g, '')) - n) < 1e-4 * n;
  s = await look(); const m = s.lines[1]; check('Mack’s variance from the table Paid', near(m.answer, mack(170)) && m.items[3] === '3 by 3 from Paid', { m, want: mack(170) });
  await page.evaluate(() => { const e = window.__tiptapEditor; let p = -1; e.state.doc.descendants((n, at) => { if (n.isText && n.text === '170') p = at; }); e.view.dispatch(e.state.tr.insertText('180', p, p + 3)); }); await wait(200);
  s = await look(); check('and it follows the table', near(s.lines[1].answer, mack(180)), { got: s.lines[1], want: mack(180) }); await page.mouse.move(5, 500); await shot('mack-dark');
  await wait(900); const read = await TOOL('canvas_read_page', { pageId: id }); check('the AI reads the values', /n = 4, k = 1, hat f_k = 1.497, C = the table Paid/.test(read), read);
  await run('workbench.action.closeActiveEditor'); await wait(900); await run('canvas.openPage', id); await wait(1300); s = await look(); check('closed and opened again: the same values and answer', near(s.lines[1].answer, mack(180)) && s.kept[1][1].startsWith('n = 4'), s);
  at = await page.evaluate(() => { const r = [...document.querySelectorAll('.canvas-math-block-render')].filter((n) => n.getClientRects().length)[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(at.x, at.y); await wait(200); s = await look(); check('opened, the field has them after “where”', /\)\^2 where n = 4, k = 1, hat f_k = 1.497, C = the table Paid$/.test(s.text), s); await shot('open-dark'); await press('Escape');
  await run('settings.openAppearance'); await wait(700); await page.evaluate(() => document.querySelector('.px-mode-btn[data-mode="light"]')?.click()); await wait(500); await press('Escape'); await wait(500); await page.mouse.move(5, 500); await shot('mack-light');
  check('no error in the page', errors.length === 0, errors);
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems.push('the probe stopped'); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}\n[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
