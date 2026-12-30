// canvas-writing-probe.mjs — help with writing on a page: grammar marks and
// their card, the endings of a person's own words, and the dictionary.
//
// Boots the built app hidden, types as a person does, and reads the page back.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/canvas-writing-probe.mjs [outDir] [--sharp] [--light]
//
// --sharp photographs at twice the size; --light in the light look. The
// browser's own spelling marks do not come up in a hidden window without a
// word list, so the menu is sent the word it would be told of.
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

const flags = process.argv.filter((a) => a.startsWith('--'));
const outArg = process.argv.slice(2).find((a) => !a.startsWith('--'));
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = outArg ? path.resolve(outArg) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-writing-'));
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const note = (text) => console.log(`       ${text}`);

const { app, page, wait, run, shot } = await boot(root, { args: flags.includes('--sharp') ? ['--force-device-scale-factor=2'] : [] });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));

const EDITOR = '.canvas-tiptap-editor[contenteditable="true"]';
const newPage = async (title, markdown) => {
  const id = await page.evaluate(async ({ title, markdown }) => {
    const t = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
    const r = await t.invokeTool('canvas_create_page', { title, markdown }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
    return /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(r.content)?.[0];
  }, { title, markdown });
  await run('canvas.openPage', id);
  await page.waitForFunction((t) => Array.from(document.querySelectorAll('.canvas-tiptap-editor')).some((e) => e.getClientRects().length && e.textContent.length > t), Math.min(20, markdown.length - 1), { timeout: 20000 });
  return id;
};
/** Something about the page on show, its block of `text` for a start. */
const see = (fn, arg) => page.evaluate(({ fn, arg }) => {
  const editor = Array.from(document.querySelectorAll('.canvas-tiptap-editor')).find((e) => e.getClientRects().length);
  return new Function('editor', 'arg', `return (${fn})(editor, arg)`)(editor, arg);
}, { fn: String(fn), arg });
const marks = () => see((e) => Array.from(e.querySelectorAll('.canvas-grammar-mark')).map((m) => m.textContent));
const card = () => page.evaluate(() => { const c = document.querySelector('.canvas-grammar-card'); return c ? { text: c.innerText.replace(/\s+/g, ' ').trim(), filled: c.querySelectorAll('.px-btn--primary').length, focus: document.activeElement?.textContent } : null; });
const until = async (what, ms = 8000) => { const end = Date.now() + ms; let got; do { got = await what(); if (got) return got; await wait(100); } while (Date.now() < end); return got; };
const boxOf = (selector, index = 0) => see((e, a) => { const n = document.querySelectorAll(a.selector)[a.index]; if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, { selector, index });
const press = async (selector, index = 0, options = {}) => { const b = await boxOf(selector, index); if (!b) throw new Error(`nothing at ${selector}`); await page.mouse.click(b.x, b.y, options); };
/** The caret at the end of the nth paragraph with words in it (tables aside); -1 is the last. */
const PARAGRAPHS = "Array.from(e.children).filter((n) => n.tagName === 'P' && n.textContent)";
const caretAtEnd = async (n) => {
  const at = await page.evaluate(({ list, n }) => {
    const e = Array.from(document.querySelectorAll('.canvas-tiptap-editor')).find((x) => x.getClientRects().length);
    const b = new Function('e', `return ${list}`)(e).at(n);
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect();
    return { x: r.left + 12, y: r.bottom - 6 };
  }, { list: PARAGRAPHS, n });
  await wait(100);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press('End');
  await wait(300); // the page learns of a moved caret on the next frame, and a hidden window's frames are slow
};
const lastLine = () => see((e) => Array.from(e.children).filter((n) => n.tagName === 'P' && n.textContent).at(-1).textContent);
const spelling = (call, ...args) => page.evaluate(({ call, args }) => window.parallxElectron.spelling[call](...args), { call, args });

try {
  if (flags.includes('--light')) { await run('settings.openAppearance'); await wait(1200); await press('[data-px-id="appearance.mode.light"]'); await wait(700); await page.keyboard.press('Escape'); await wait(400); }

  // ── Grammar ──────────────────────────────────────────────────────────────
  check('nothing of the checker is loaded before a page opens', !(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /grammar-worker|harper/.test(r.name)))));
  await newPage('Mack (1994)', [
    'The chain ladder gives a best estimate of the reserve. It says nothing about how wrong that estimate might of been.',
    '',
    '## What he assumes',
    '',
    'Losses 📈 grow 👩‍🏫 by a factor, and the the factor is known.',
    '',
    'In code `might of been` is left alone, and so is https://example.org/might-of/the-the and the formula $a of the the b$.',
    '',
    '```',
    'the the might of',
    '```',
    '',
    '| Year | What it says |',
    '|---|---|',
    '| 2022 | This is a example |',
    '',
    'Mack shows how to measure it for the Bornhuetter-Ferguson method. The Bornhuetter-Ferguson method is close. We use the Bornhuetter-Ferguson method for the tail.',
  ].join('\n'));
  const first = await until(async () => { const m = await marks(); return m.length >= 3 ? m : null; }, 15000);
  check('three mistakes are marked: a sentence, after two emoji, in a table; code, a link and a formula are not', JSON.stringify(first) === JSON.stringify(['might of', 'the the', 'a']), first ?? await marks());
  await wait(500);
  await shot('page');

  const undoText = await see((e) => e.textContent);
  await press('.canvas-grammar-mark', 0);
  const c1 = await until(card, 2000);
  check('a press opens the card, with one filled button', c1?.filled === 1 && c1.text.startsWith('might of → might have'), c1);
  check('the caret is where the press was', await see(() => getSelection().anchorNode?.parentElement?.closest('.canvas-grammar-mark')?.textContent === 'might of'), await see(() => getSelection().anchorNode?.textContent));
  check('the caret stays in the page', await see((e) => e.contains(document.activeElement) || e === document.activeElement));
  await shot('card');
  await page.mouse.move(5, 500);
  await page.keyboard.press('Enter');
  check('Enter makes the change', (await see((e) => e.textContent)).includes('estimate might have been.') && !(await card()), await marks());
  await page.keyboard.press('Control+z');
  await wait(200);
  check('one undo takes back exactly the change', (await see((e) => e.textContent)) === undoText);
  await until(async () => (await marks()).includes('might of'));
  check('the mark is back', (await marks())[0] === 'might of', await marks());

  // By keyboard alone.
  await see((e) => { e.focus(); });
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Alt+Enter');
  const c2 = await until(card, 2000);
  check('Alt+Enter goes to the next mark and puts the keyboard on Change', c2?.focus === 'Change', c2);
  await page.keyboard.press('Escape');
  check('Escape closes it and gives the page the keyboard back', !(await card()) && await see((e) => e.contains(document.activeElement) || e === document.activeElement), await card());
  await page.keyboard.press('Alt+Enter');
  await until(card, 2000);
  await page.keyboard.press('Enter');
  await wait(200);
  check('Enter on Change makes it', (await see((e) => e.textContent)).includes('might have been.'));
  await page.keyboard.press('Alt+Enter');
  await until(card, 2000);
  await page.keyboard.press('Enter');
  await wait(200);
  const emoji = await see((e) => Array.from(e.children).find((n) => n.textContent.startsWith('Losses')).textContent);
  check('the change after the emoji lands on the right words', emoji === 'Losses 📈 grow 👩‍🏫 by a factor, and the factor is known.', emoji);

  // Ignore, and the rule.
  await press('.canvas-grammar-mark', 0);
  await until(card, 2000);
  await press('.canvas-grammar-card [data-px-id="canvas.grammar.ignore"]');
  await until(async () => (await marks()).length === 0, 3000);
  check('Ignore takes the mark away', (await marks()).length === 0 && !(await card()), await marks());

  // Typed.
  await caretAtEnd(-1);
  await page.keyboard.press('Enter');
  await page.keyboard.type('We should of refit the model. This is a', { delay: 25 });
  await wait(1500);
  check('a mistake just typed is marked', JSON.stringify(await marks()) === JSON.stringify(['should of']), await marks());
  await page.keyboard.type(' old one.', { delay: 25 });
  await until(async () => (await marks()).length === 2, 4000);
  check('and the next, once its words are there', JSON.stringify(await marks()) === JSON.stringify(['should of', 'a']), await marks());
  await press('.canvas-grammar-mark', 1);
  await until(card, 2000);
  await page.mouse.move(...Object.values(await boxOf('.canvas-grammar-card')));
  await wait(250);
  await shot('card-pointed-at');
  await press('.canvas-grammar-card [data-px-id="canvas.grammar.more"]');
  await wait(300);
  await shot('card-more');
  await press('.context-menu [role="menuitem"], .context-menu .context-menu-item');
  await until(async () => (await marks()).length === 1, 3000);
  check('Turn Off This Rule takes its marks away, with a way back', JSON.stringify(await marks()) === JSON.stringify(['should of']) && await page.evaluate(() => /Rule turned off/.test(document.querySelector('.px-toast')?.textContent ?? '')), await marks());

  // ── Own words ────────────────────────────────────────────────────────────
  const ending = () => see((e) => e.querySelector('.canvas-ending')?.textContent.replace('\u200b', '') ?? '');
  await wait(3500); // the pages' words are read three seconds after the first page opens, and again after a save
  await caretAtEnd(-1);
  await page.keyboard.press('Enter');
  await page.keyboard.type('For the tail, the usual choice is the Bor', { delay: 30 });
  const e1 = await until(ending, 3000);
  check('three letters bring the rest of the name', e1 === 'nhuetter-Ferguson method', e1);
  await page.keyboard.type('nhu', { delay: 30 });
  await wait(100);
  await shot('ending');
  await page.keyboard.press('Tab');
  check('Tab takes it', (await lastLine()).endsWith('is the Bornhuetter-Ferguson method'), await lastLine());
  await page.keyboard.press('Control+z');
  await wait(100);
  check('one undo takes it back', (await lastLine()).endsWith('is the Bornhu'), await lastLine());
  check('an undo offers nothing', (await ending()) === '');
  await page.keyboard.type('m', { delay: 30 });
  check('a letter that does not fit takes the ending away', (await ending()) === '');
  await page.keyboard.press('Backspace');
  await press('.canvas-tiptap-editor pre');
  await page.keyboard.press('End');
  await wait(300);
  await page.keyboard.type(' Bornhu', { delay: 30 });
  check('never in code', (await ending()) === '');
  await see((e) => e.querySelector('td').scrollIntoView({ block: 'center' }));
  await wait(200);
  await press('.canvas-tiptap-editor td');
  await wait(300);
  await page.keyboard.press('Tab');
  await page.keyboard.type('zz', { delay: 20 });
  check('with nothing shown, Tab moves between cells', (await see((e) => e.querySelectorAll('td')[1].textContent)).includes('zz'), await see((e) => Array.from(e.querySelectorAll('td')).map((c) => c.textContent)));

  // ── Dictionary ───────────────────────────────────────────────────────────
  for (const w of ['Benktander', 'Bornhuetter', 'IBNR', 'recieve', 'Shapland', 'Venter']) await spelling('addWord', w);
  await page.reload();
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 60000 });
  await wait(2500);
  await page.evaluate(() => document.getElementById('parallx-loading-overlay')?.remove()); // its fade is minutes long at a hidden window's frames
  await run('settings.open', 'dictionary');
  await until(() => page.evaluate(() => document.querySelectorAll('.dictionary__row[data-word]').length === 6), 5000);
  const words = () => page.evaluate(() => Array.from(document.querySelectorAll('.dictionary__row[data-word]')).map((r) => r.dataset.word));
  check('Settings lists the saved words, kept over a reload', JSON.stringify(await words()) === JSON.stringify(['Benktander', 'Bornhuetter', 'IBNR', 'recieve', 'Shapland', 'Venter']), await words());
  const meant = await until(() => page.evaluate(() => Array.from(document.querySelectorAll('.dictionary__meant')).map((m) => m.textContent).join() || null), 15000);
  check('one word looks like a slip, and only one', meant === 'receive?', meant);
  await page.mouse.move(...Object.values(await boxOf('.dictionary__row[data-word="Shapland"]')));
  await wait(200);
  await shot('dictionary');
  await press('.dictionary__meant');
  await until(async () => (await words()).includes('receive'), 3000);
  check('pressing it corrects the word', (await words()).includes('receive') && !(await spelling('listWords')).includes('recieve'), await words());
  await page.mouse.move(...Object.values(await boxOf('.dictionary__row[data-word="Venter"]')));
  await press('.dictionary__row[data-word="Venter"] .dictionary__act');
  await until(async () => !(await words()).includes('Venter'), 3000);
  check('Remove takes a word out', !(await spelling('listWords')).includes('Venter'));
  await press('.px-toast__undo');
  await until(async () => (await words()).includes('Venter'), 3000);
  check('Undo puts it back', (await spelling('listWords')).includes('Venter'));
  await press('.dictionary__row[data-word="IBNR"] .dictionary__word');
  await wait(150);
  await shot('dictionary-edit');
  await page.keyboard.press('End');
  await page.keyboard.type('s');
  await page.keyboard.press('Enter');
  await until(async () => (await words()).includes('IBNRs'), 3000);
  check('a word is edited where it stands', (await words()).includes('IBNRs') && !(await words()).includes('IBNR'), await words());
  await press('.dictionary .ui-input-box-input');
  await page.keyboard.type('Weibull');
  await wait(200);
  await shot('dictionary-add');
  await page.keyboard.press('Enter');
  await until(async () => (await words()).includes('Weibull'), 3000);
  check('the field that finds also adds', (await spelling('listWords')).includes('Weibull'), await words());
  check('the rule turned off is listed, with its example', await page.evaluate(() => /a → an/.test(document.querySelector('.dictionary__rules')?.textContent ?? '')), await page.evaluate(() => document.querySelector('.dictionary__rules')?.textContent));
  await page.keyboard.press('Escape');
  await wait(400);

  // ── The right-click menu ─────────────────────────────────────────────────
  await newPage('Words', 'One more line.\n\nThe tail is');
  await wait(1200);
  await caretAtEnd(-1);
  await page.keyboard.type(' loglogistic here, and alot of it.', { delay: 30 });
  await until(async () => (await marks()).includes('alot'));
  const items = () => page.evaluate(() => Array.from(document.querySelectorAll('.context-menu .context-menu-item')).map((i) => i.textContent));
  const placeOf = (word) => see((e, w) => { const t = Array.from(e.children).find((n) => n.textContent.includes(w)); const walk = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); let n; while ((n = walk.nextNode())) { const i = n.data.indexOf(w); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; } return null; }, word);
  /** The menu on a word; `unknown` is what the spelling checker would say of it. */
  const menuOn = async (word, unknown) => {
    const at = await placeOf(word);
    if (unknown) await app.evaluate(({ BrowserWindow }, m) => BrowserWindow.getAllWindows()[0].webContents.send('editableMenu:open', m), { ...at, editFlags: { canUndo: true, canRedo: false, canCut: false, canCopy: false, canPaste: true, canSelectAll: true }, dictionarySuggestions: ['logistic'], misspelledWord: word });
    else await page.mouse.click(at.x, at.y, { button: 'right' });
    await wait(500);
    return items();
  };
  const drawn = () => wait(1200); // a menu fades in, over frames a hidden window draws slowly
  const pick = async (label) => { const at = await page.evaluate((l) => { const i = Array.from(document.querySelectorAll('.context-menu .context-menu-item')).find((n) => n.textContent.startsWith(l)); const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, label); await page.mouse.click(at.x, at.y); };
  let menu = await menuOn('loglogistic', true);
  check('the menu on an unknown word has Add to Dictionary and Dictionary…', menu.includes('Add to Dictionary') && menu.includes('Dictionary…'), menu);
  await drawn();
  await shot('menu');
  await pick('Add to Dictionary');
  await until(() => page.evaluate(() => !!document.querySelector('.px-toast')), 2000);
  await shot('added');
  check('a notice says so, and the word is saved', (await spelling('listWords')).includes('loglogistic') && await page.evaluate(() => /“loglogistic” added/.test(document.querySelector('.px-toast')?.textContent ?? '')));
  menu = await menuOn('loglogistic');
  check('a saved word can be taken out where it stands', !menu.includes('Add to Dictionary') && menu.includes('Remove from Dictionary'), menu);
  await page.keyboard.press('Escape');
  await press('.px-toast__undo'); await wait(600);
  check('Undo takes it out', !(await spelling('listWords')).includes('loglogistic'));
  await menuOn('alot', true);
  await pick('Add to Dictionary');
  await until(async () => (await marks()).length === 0, 4000);
  check('a word added loses its underline', (await marks()).length === 0, await marks());
  await press('.px-toast__undo');
  await until(async () => (await marks()).length === 1, 4000);
  check('and has it again when the adding is undone', (await marks())[0] === 'alot', await marks());
  menu = await menuOn('loglogistic');
  await pick('Dictionary…');
  check('Dictionary… opens the list', !!(await until(() => page.evaluate(() => !!document.querySelector('.dictionary')), 3000)));
  await page.keyboard.press('Escape'); await wait(400);

  // ── A long page ──────────────────────────────────────────────────────────
  const line = 'The chain ladder method assumes that future development is proportional to cumulative losses reported to date, and the factors do not depend on the accident year at all in this simple form of the model';
  await newPage('Long', Array.from({ length: 150 }, (_, i) => `${line}, part ${i + 1} of the text.`).join('\n\n'));
  const t0 = Date.now();
  await until(() => see((e) => e.children.length >= 150 && e.textContent.length > 25000)); // all of it is shown
  await wait(400);
  await caretAtEnd(-1);
  note(`${await see((e) => e.textContent.split(/\s+/).length)} words`);
  // While the whole page is still being checked for the first time.
  const speed = async (what) => {
    // The work the page does for a key, layout included. (A hidden window draws about one frame a second, so frames say nothing here.)
    await see((e) => {
      const view = e.editor.view; const was = view.props.dispatchTransaction; const w = window; w.__keys = []; w.__was = was;
      view.setProps({ dispatchTransaction: (tr) => { const t = performance.now(); was(tr); void e.offsetHeight; const took = performance.now() - t; if (tr.docChanged) w.__keys.push(took); else if (w.__keys.length) w.__keys[w.__keys.length - 1] += took; } });
    });
    await page.keyboard.type(' and then we look at the development of the reserves again', { delay: 45 });
    await wait(1500);
    const r = await see((e) => { e.editor.view.setProps({ dispatchTransaction: window.__was }); const k = window.__keys.sort((a, b) => a - b); const at = (q) => Math.round(k[Math.min(k.length - 1, Math.floor(k.length * q))] * 10) / 10; return { n: k.length, p50: at(0.5), p95: at(0.95), max: at(1) }; });
    note(`${what}: the work of a key, ${r.p50} ms half the time, ${r.p95} ms at the 95th, ${r.max} ms at most (${r.n} keys)`);
    return r;
  };
  await speed('the page being checked for the first time');
  await wait(9000);
  const on = await speed('checked');
  const set = (key, value) => page.evaluate(({ key, value }) => window.__parallx_workbench__._services.get({ id: 'ISettingsRegistryService' }).setValue(key, value), { key, value });
  await set('writing.checkGrammar', false); await set('writing.completeWords', false); await wait(500);
  const off = await speed('both turned off');
  check('the help costs a key next to nothing on a long page', on.p50 <= off.p50 + 8, { on, off });
  await page.keyboard.type(' It might of been.', { delay: 20 }); await wait(1500);
  check('turned off, nothing is marked', (await marks()).length === 0, await marks());
  await set('writing.checkGrammar', true);
  const back = await until(async () => { const m = await marks(); return m.length ? m : null; }, 6000);
  check('turned on again, it is', back?.[0] === 'might of', back);
  note(`long page opened and exercised in ${Date.now() - t0} ms`);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  await shot('stopped').catch(() => {});
} finally {
  await app.close().catch(() => {});
}
for (const e of errors.slice(0, 8)) console.log(`  page error: ${e}`);
if (errors.length) problems.push('page errors');
console.log(`\n[probe] ${problems.length} problem${problems.length === 1 ? '' : 's'}`);
process.exit(problems.length ? 1 : 0);
