// canvas-formula-probe.mjs — writing formulas on a page, as a person does.
//
// Real app, hidden, real keys and clicks: a block and an inline formula written in words, the
// offers under the caret, Escape, arrows and Tab out of the field, undo, a sentence for the model
// (a stand-in: it proves the way there and back, not a model's answer), a formula wider than its
// column, one still open when its page closes, an empty one on a page being opened, and a
// Mermaid diagram half typed.
//
//   npm run probes -- canvas-formula
import path from 'node:path';
import { boot } from './mockup-app.mjs';
const { app, page, wait, run, shot, shots } = await boot(path.resolve(process.argv[2] || `test-results/probe-canvas-formula-${Date.now()}`), { args: ['--force-device-scale-factor=2'] });
const problems = []; const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got).slice(0, 600)}`}`); if (!ok) problems.push(name); };
const type = async (text) => { await page.keyboard.type(text, { delay: 12 }); await wait(60); };
const press = async (...keys) => { for (const k of keys) { await page.keyboard.press(k); await wait(60); } };
const only = process.env.ONLY; // one part, while writing the probe
/** The page as its blocks, and where the keyboard is. */
const look = () => page.evaluate(() => {
  const ed = window.__tiptapEditor; const rows = [];
  ed.state.doc.forEach((n) => { let s = ''; n.descendants((c) => { s += c.isText ? c.text : c.type.name === 'inlineMath' ? `$${c.attrs.latex}$` : ''; return true; }); rows.push(n.type.name === 'mathBlock' ? `[${n.attrs.latex}]` : `${n.type.name}(${s})`); });
  const f = document.querySelector('.canvas-formula'); const r = f?.getBoundingClientRect(); const col = ed.view.dom.getBoundingClientRect();
  return { rows, open: !!f, text: f?.querySelector('textarea').value, note: f?.querySelector('.canvas-formula__note').textContent, offers: [...document.querySelectorAll('.canvas-formula__offer')].map((o) => (o.getAttribute('aria-selected') === 'true' ? '*' : '') + o.lastChild.textContent),
    inField: document.activeElement === f?.querySelector('textarea'), inPage: ed.view.hasFocus(), caret: ed.state.selection.constructor.name.replace(/^_/, ''), at: ed.state.selection.$from.parent.textContent, inside: !r || (r.left >= col.left && r.right <= col.right), red: document.querySelectorAll('.katex-error').length };
});
const newPage = async () => { await run('canvas.newPage'); await wait(1500); await type('Formulas'); await press('Enter'); await wait(250); };
const slash = async (q) => { await type(`/${q}`); await wait(250); await press('Enter'); await wait(150); };
const make = async (title, markdown) => {
  const id = await page.evaluate(async ({ title, markdown }) => { const r = await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool('canvas_create_page', { title, markdown }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }); return /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(r.content)?.[0]; }, { title, markdown });
  await run('canvas.openPage', id); await wait(1500); return id;
};
const at = (sel) => page.evaluate((sel) => { const n = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); const r = n?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
const parts = {
  async block() {
    await newPage(); await slash('block eq');
    let s = await look(); check('/ makes a block formula and the field has the keyboard', s.open && s.inField && s.inside, s); await shot('block-empty');
    await type('hat sig'); s = await look(); check('half a word offers its symbol, taken by Enter', s.offers[0] === '*sigma', s); await shot('block-offers');
    await press('Enter'); await type('_k^2 = 1/(n-k-1) sum'); s = await look(); check('a whole word offers its places and waits for Tab', s.offers[0] === 'sum', s);
    await press('Tab'); await type('i=1'); await press('Tab'); await type('n-k'); await press('Tab'); await type('C_i,k (C_(i,k+1)/C_i,k - hat f_k)^2');
    s = await look(); check('brackets close themselves and the empty places are filled', s.text === 'hat sigma_k^2 = 1/(n-k-1) sum_(i=1)^(n-k) C_i,k (C_(i,k+1)/C_i,k - hat f_k)^2', s);
    await shot('block-dark');
    await press('Enter'); await wait(200); s = await look();
    check('Enter finishes: LaTeX on the page, the caret in the line after', !s.open && s.inPage && /^\[\\hat\{\\sigma\}_k\^2 = \\frac\{1\}\{n - k - 1\}\\sum_\{i = 1\}\^\{n - k\} ?C_\{i,k\}/.test(s.rows[0]) && s.caret === 'TextSelection', s);
    await type('after it'); s = await look(); check('what is typed next goes in the page', s.rows[1] === 'paragraph(after it)', s);
    await press('ArrowUp'); s = await look(); check('an arrow selects the formula, with no text toolbar over it', s.caret === 'NodeSelection' && !s.open && !(await at('.canvas-bubble-menu')), s); await shot('block-selected');
    await press('Enter'); await wait(150); s = await look(); check('Enter opens it, in words again', s.open && s.inField && /^hat sigma_k\^2 = 1\/\(n/.test(s.text), s);
    const before = s.rows[0]; await press('Escape'); s = await look(); check('Escape leaves it as it was, the caret in the text', !s.open && s.rows[0] === before && s.inPage && s.caret === 'TextSelection', s);
  },
  async undo() {
    await newPage(); await type('before'); await press('Enter'); await slash('block eq'); await type('a/b'); await press('Enter'); let s = await look(); check('written', s.rows.includes('[\\frac{a}{b}]'), s);
    await press('Control+z'); s = await look(); check('one undo takes the new formula back whole', !s.rows.some((r) => r.startsWith('[')), s);
    await press('Control+Shift+z'); s = await look(); check('and redo brings it back whole', s.rows.includes('[\\frac{a}{b}]'), s);
    await newPage(); await slash('block eq'); await press('Escape'); s = await look(); check('a new one left empty is gone', !s.open && !s.rows.some((r) => r.startsWith('[')) && s.inPage, s);
    await slash('block eq'); await type('x^2'); await press('ArrowDown'); s = await look(); check('an arrow out keeps it', !s.open && s.rows.includes('[x^2]') && s.inPage, s);
  },
  async inline() {
    await newPage(); await type('The factor '); await slash('inline'); let s = await look(); check('/ makes an inline formula with the same field', s.open && s.inField && s.inside, s);
    await type('hat f_k = sum C_ik/n'); await wait(150); await shot('inline-dark'); await press('Enter'); await type(' is his.'); s = await look();
    check('the line goes on after it', s.rows[0] === 'paragraph(The factor $\\hat{f}_k = \\sum \\frac{C_{ik}}{n}$ is his.)', s);
    await press('Enter'); await type('Kept: $a=$ and $sigma^2$ ok'); s = await look(); check('$a=$ keeps its sign, and words between $ are read', s.rows[1] === 'paragraph(Kept: $a=$ and $\\sigma^2$ ok)', s);
    await press('Enter'); await type('$$E = mc^2$$'); s = await look(); check('$$…$$ alone on its line is a block', s.rows[2] === '[E = mc^2]' && s.inPage, s);
    const c = await at('.tiptap-math.latex'); await page.mouse.click(c.x, c.y); await wait(250); s = await look(); check('a click opens the one clicked', s.open && s.inField && /^hat f_k/.test(s.text), s);
    await type('x_1'); const p = await at('.ProseMirror p:last-of-type'); await page.mouse.click(p.x, p.y); await wait(250); s = await look(); check('a click elsewhere keeps what was typed', !s.open && /\$x_1\$/.test(s.rows[0]), s);
  },
  async words() {
    await newPage(); await slash('block eq'); await type('C_ik/factor'); await press('Enter'); await wait(400); let s = await look();
    check('a word it cannot read, no model: one plain sentence', s.open && s.note === 'Could not read “factor”. Enter keeps it as a word.' && s.red === 0, s); await shot('unread');
    await press('Enter'); s = await look(); check('and Enter keeps it as a word', !s.open && s.rows[0] === '[\\frac{C_{ik}}{\\text{factor}}]', s);
    await page.evaluate(() => { const c = window.__parallx_workbench__._services.get({ id: 'ICommandService' }); window.__asked = []; const map = c.getCommands(); map.set('chat.getInlineAIProvider', { id: 'chat.getInlineAIProvider', title: 'stand-in', handler: () => ({ async *sendChatRequest(messages, options) { window.__asked.push({ messages, options }); await new Promise((r) => setTimeout(r, 300)); yield { content: '```latex\n\\frac{\\sum C_{ik} (F_{ik} - ', done: false }; yield { content: '\\hat f_k)^2}{n-k-1}\n```', done: true }; } }) }); });
    await slash('block eq'); await type('sum of C i k times (factor minus f hat k) squared, over n - k - 1'); await wait(100); await press('Enter'); await wait(120); s = await look(); check('a sentence is read by the model, only on Enter', s.note === 'Reading…', s);
    await wait(700); s = await look(); const asked = await page.evaluate(() => window.__asked); check('its answer is drawn and not yet kept', s.open && /Enter to keep it/.test(s.note) && s.rows[1] === '[]' && asked.length === 1 && Object.keys(asked[0].options ?? {}).length === 0, { s, asked }); await shot('model');
    await press('Enter'); s = await look(); check('Enter keeps it', s.rows[1] === '[\\frac{\\sum C_{ik} (F_{ik} - \\hat f_k)^2}{n-k-1}]', s);
  },
  async wide() {
    await newPage(); await page.evaluate(() => { const wide = '\\widehat{\\operatorname{mse}}(\\hat R_i) = \\hat C_{iI}^2 \\sum_{k=I+1-i}^{I-1} \\frac{\\hat\\sigma_k^2}{\\hat f_k^2}\\left( \\frac{1}{\\hat C_{ik}} + \\frac{1}{\\sum_{j=1}^{I-k} C_{jk}} \\right)'; const p = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
      window.__tiptapEditor.commands.setContent({ type: 'doc', content: [{ type: 'mathBlock', attrs: { latex: `${wide} + ${wide} + ${wide}` } }, { type: 'columnList', content: [{ type: 'column', content: [{ type: 'mathBlock', attrs: { latex: wide } }] }, { type: 'column', content: [p('The right column has text beside the formula.')] }] }, { type: 'mathBlock', attrs: { latex: 'x \\foo' } }, p('end')] }); }); await wait(900);
    const f = await page.evaluate(() => [...document.querySelectorAll('.canvas-math-block-render')].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return { startsInside: (b.querySelector('.katex-html')?.getBoundingClientRect().left ?? r.left) >= r.left - 1, box: Math.round(r.width), scrolls: b.scrollWidth > b.clientWidth + 1, says: b.classList.contains('canvas-math-scrolls'), fit: b.style.getPropertyValue('--canvas-math-fit'), px: parseFloat(getComputedStyle(b.querySelector('.katex') ?? b).fontSize), clipped: getComputedStyle(b).overflowX }; }));
    check('a wide formula shrinks, never below a readable size, then scrolls in its box', f[0].px >= 14 && f[1].px >= 14 && f[0].says && f.every((x) => x.scrolls === x.says && x.startsInside) && f[1].fit !== '', f); await shot('column-rest');
    check('one that cannot be drawn shows its text, not red code', await page.evaluate(() => /x \\foo/.test(document.querySelector('.canvas-math-block.canvas-math-source')?.textContent ?? '')), 'no source');
    const c = await at('.canvas-column .canvas-math-block'); await page.mouse.click(c.x, c.y); await wait(300); const s = await look(); check('the field of one in a column stays inside the page', s.open && s.inField && s.inside, s); await shot('column-dark'); await press('Escape');
  },
  async pages() {
    const a = await make('Leaves', 'text'); const t = await at('.ProseMirror p:last-of-type'); await page.mouse.click(t.x, t.y); await press('End'); await press('Enter'); await slash('block eq'); await type('alpha + beta');
    await run('workbench.action.closeActiveEditor'); await wait(1500); await run('canvas.openPage', a); await wait(1500);
    let s = await look(); check('a formula being written when its tab closes is kept', s.rows.includes('[\\alpha + \\beta]'), s);
    await page.evaluate(() => window.__tiptapEditor.commands.insertContentAt(window.__tiptapEditor.state.doc.content.size, { type: 'mermaidDiagram', attrs: { code: 'flowchart LR\n  A --> B' } })); await wait(1800);
    const m = await at('.canvas-mermaid__preview'); await page.mouse.dblclick(m.x, m.y); await wait(300); await press('Control+End'); await type('\n  B --> '); await wait(1200);
    const half = await page.evaluate(() => ({ hint: document.querySelector('.canvas-mermaid__hint')?.textContent, drawn: !!document.querySelector('.canvas-mermaid__preview svg') })); check('a half-typed diagram keeps its drawing and says so in plain words', /^Line \d+ is not finished/.test(half.hint) && half.drawn, half); await shot('mermaid');
    await type('C'); await run('workbench.action.closeActiveEditor'); await wait(1500); await run('canvas.openPage', a); await wait(1800);
    const code = await page.evaluate(() => { let c = ''; window.__tiptapEditor.state.doc.descendants((n) => { if (n.type.name === 'mermaidDiagram') c = n.attrs.code; }); return c; }); check('diagram code being written when its tab closes is kept', code.endsWith('B --> C'), code);
    await page.evaluate(() => window.__tiptapEditor.commands.insertContentAt(0, { type: 'mathBlock', attrs: { latex: '' } })); await wait(900); await run('workbench.action.closeActiveEditor'); await wait(1200); await run('canvas.openPage', a); await wait(1500);
    s = await look(); check('an empty formula on a page being opened leaves the keyboard alone', s.rows[0] === '[]' && !s.open, s);
  },
  async light() {
    await run('settings.openAppearance'); await wait(900); await page.evaluate(() => document.querySelector('.px-mode-btn[data-mode="light"]')?.click()); await wait(600); await press('Escape'); await wait(500);
    await newPage(); await slash('block eq'); await type('hat sigma_k^2 = 1/(n-k-1) sum_(i=1)^(n-k) C_i,k (C_(i,k+1)/C_i,k - hat f_k)^2'); await wait(200); await shot('block-light'); await type(' + al'); await wait(150); await shot('offers-light'); await press('Escape', 'Escape');
  },
};
try {
  for (const [name, part] of Object.entries(parts)) if (!only || only.split(',').includes(name)) await part();
  check('no error in the page', errors.length === 0, errors);
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems.push('the probe stopped'); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}\n[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
