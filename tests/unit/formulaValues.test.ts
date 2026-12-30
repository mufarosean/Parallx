// @vitest-environment jsdom
// formulaValues.test.ts — the values of a formula on the page: written in its field, shown under it,
// changed where they stand, read from a table, and kept through Markdown and the AI's reading.
import { describe, it, expect, afterEach } from 'vitest';
import { mk, p } from './canvasMatrixHarness';
import { openFormula } from '../../src/built-in/canvas/math/formulaEditor';
import { COMMIT_OPEN_EDITORS } from '../../src/built-in/canvas/extensions/liveBlock';
import { tableFinder } from '../../src/built-in/canvas/math/valueTables';
import { tiptapJsonToMarkdown } from '../../src/built-in/canvas/markdownExport';
import { markdownToTiptapJson } from '../../src/built-in/canvas/markdownImport';
import { extractTextFromBlock } from '../../src/services/chunkingService';

const editors: any[] = [];
afterEach(() => { while (editors.length) editors.pop().destroy(); document.body.innerHTML = ''; });
function page(...content: any[]) {
  const ed = mk({ type: 'doc', content });
  editors.push(ed);
  const holder = document.createElement('div'); holder.append(ed.view.dom); document.body.append(holder);
  return ed;
}
const block = (latex: string, values: string | null = null) => ({ type: 'mathBlock', attrs: { latex, values } });
const field = () => document.querySelector<HTMLTextAreaElement>('.canvas-formula textarea')!;
const type = (text: string) => { field().value = text; field().setSelectionRange(text.length, text.length); field().dispatchEvent(new Event('input')); };
const key = (on: HTMLElement, k: string, more = {}) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
const line = () => document.querySelector<HTMLElement>('.canvas-formula-values')!;
const answer = () => line().querySelector('.canvas-formula-values__answer')!.textContent;
const numbers = () => [...line().querySelectorAll('input')];
const attrs = (ed: any, at = 0) => { const { latex, values } = ed.state.doc.child(at).attrs; return { latex, values }; };
const frame = () => new Promise((r) => setTimeout(r, 40));
const cell = (t: string, header = false) => ({ type: header ? 'tableHeader' : 'tableCell', content: [t ? p(t) : { type: 'paragraph' }] });
const table = (rows: string[][], header = true) => ({ type: 'table', content: rows.map((r, i) => ({ type: 'tableRow', content: r.map((t) => cell(t, header && i === 0)) })) });
const heading = (t: string) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: t }] });

describe('values of a formula', () => {
  it('written after “where” they stay out of the LaTeX and come back as they were', () => {
    const ed = page(block('x'), p('b'));
    openFormula(ed, 0); type('a/n where a = 12, n = 5');
    expect(answer()).toBe('= 2.4');
    key(field(), 'Enter');
    expect(attrs(ed)).toEqual({ latex: '\\frac{a}{n}', values: 'a = 12, n = 5' });
    expect(answer()).toBe('= 2.4');
    openFormula(ed, 0);
    expect(field().value).toBe('a/n where a = 12, n = 5');
    key(field(), 'Escape');
    expect(attrs(ed)).toEqual({ latex: '\\frac{a}{n}', values: 'a = 12, n = 5' });
    openFormula(ed, 0); type('a/n'); key(field(), 'Enter');
    expect(attrs(ed)).toEqual({ latex: '\\frac{a}{n}', values: null });
    expect(line().hidden).toBe(true);
  });

  it('changing only the values leaves the LaTeX as it was written', () => {
    const ed = page(block('\\frac{a}{ n }', 'a = 1, n = 2'), p('b'));
    openFormula(ed, 0); type('a/n where a = 1, n = 4'); key(field(), 'Enter');
    expect(attrs(ed)).toEqual({ latex: '\\frac{a}{ n }', values: 'a = 1, n = 4' });
  });

  it('a value that is no number is said once, and a word with a value is no longer unknown', () => {
    const ed = page(block('x'), p('b'));
    openFormula(ed, 0); type('a where a = many'); key(field(), 'Enter');
    expect(document.querySelector('.canvas-formula__note')!.textContent).toBe('a: “many” is not a number.');
    type('factor * 2 where factor = 3'); key(field(), 'Enter');
    expect(field()).toBeNull();
    expect(answer()).toBe('= 6');
  });

  it('an inline formula takes no values', () => {
    const ed = page(p('v ', { type: 'inlineMath', attrs: { latex: 'a', display: 'no' } }));
    openFormula(ed, 3); type('a where a = 1'); key(field(), 'Enter');
    expect(ed.state.doc.firstChild!.lastChild!.attrs.values).toBeUndefined();
  });

  it('a formula without values has no line; one with a missing value says which', () => {
    page(block('\\frac{a}{k}'), block('\\frac{a}{k}', 'a = 1'), p('b'));
    const [none, some] = document.querySelectorAll<HTMLElement>('.canvas-formula-values');
    expect(none.hidden).toBe(true);
    expect(some.querySelector('.canvas-formula-values__answer')!.textContent).toBe('k has no value');
  });

  it('a number is stepped by the arrow keys and kept on Enter as one thing to undo', () => {
    const ed = page(block('\\frac{a}{n}', 'a = 12, n = 5'), p('b'));
    const [a, n] = numbers();
    expect([a, n].map((i) => [i.getAttribute('role'), i.getAttribute('aria-label'), i.getAttribute('aria-valuenow')])).toEqual([['spinbutton', 'a', '12'], ['spinbutton', 'n', '5']]);
    n.focus(); key(n, 'ArrowUp'); key(a, 'ArrowUp', { shiftKey: true });
    expect(answer()).toBe('≈ 3.66667');
    expect(attrs(ed).values).toBe('a = 12, n = 5');
    key(n, 'Enter');
    expect(attrs(ed).values).toBe('a = 22, n = 6');
    ed.commands.undo();
    expect(attrs(ed).values).toBe('a = 12, n = 5');
    expect(answer()).toBe('= 2.4');
  });

  it('typed: the answer follows, what is no number is not kept, Escape goes back', async () => {
    const ed = page(block('\\frac{a}{n}', 'a = 12, n = 5'), p('b'));
    const [a] = numbers();
    const put = (t: string) => { a.focus(); a.value = t; a.dispatchEvent(new Event('input', { bubbles: true })); };
    put('100'); expect(answer()).toBe('= 20');
    put('1x'); expect(answer()).toBe('“1x” is not a number');
    key(a, 'Escape');
    expect(attrs(ed).values).toBe('a = 12, n = 5');
    expect([a.value, answer()]).toEqual(['12', '= 2.4']);
    await frame(); // the page listens once it is up
    put('30'); ed.view.dom.dispatchEvent(new CustomEvent(COMMIT_OPEN_EDITORS));
    expect(attrs(ed).values).toBe('a = 30, n = 5');
  });

  it('dragged sideways: the answer follows, one change is kept at the end', () => {
    const ed = page(block('2 a', 'a = 10'), p('b'));
    const [a] = numbers(); let writes = 0;
    ed.on('transaction', ({ transaction }: any) => { if (transaction.docChanged) writes++; });
    a.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, bubbles: true, cancelable: true }));
    for (const x of [104, 112, 120]) document.dispatchEvent(new MouseEvent('mousemove', { clientX: x }));
    expect(answer()).toBe('= 30');
    expect(writes).toBe(0);
    document.dispatchEvent(new MouseEvent('mouseup', { clientX: 120 }));
    expect([writes, attrs(ed).values]).toEqual([1, 'a = 15']);
    // A press that does not move is a click: type in it.
    a.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, bubbles: true, cancelable: true }));
    document.dispatchEvent(new MouseEvent('mouseup', { clientX: 100 }));
    expect(document.activeElement).toBe(a);
  });
});

describe('numbers from a table of the page', () => {
  const paid = [['Year', '12', '24'], ['2022', '100', '150'], ['2023', '110', ''], ['2024', 'n/a', '1,000']];
  it('finds it by its heading or its corner, without its header and labels', () => {
    const ed = page(heading('Paid'), p('x'), table(paid), heading('Other'), table([['Corner', 'B'], ['r', '5']]));
    const find = tableFinder(ed.state.doc);
    expect(find('paid')).toEqual({ name: 'paid', rows: [[100, 150], [110, null], ['n/a', 1000]] });
    expect(find('Corner')).toEqual({ name: 'Corner', rows: [[5]] });
    expect(find('Missing')).toHaveProperty('problem');
  });
  it('a table of numbers alone is taken whole; two of one name are not guessed between', () => {
    const ed = page(heading('A'), table([['1', '5'], ['9', '7']], false), heading('B'), table([['x', '1'], ['y', '2']], false), heading('B'), table([['z', '1'], ['w', '2']], false));
    expect(tableFinder(ed.state.doc)('A')).toMatchObject({ rows: [[1, 5], [9, 7]] });
    expect(tableFinder(ed.state.doc)('B')).toEqual({ problem: '2 tables on this page are called B' });
  });
  it('the answer follows the table', async () => {
    const ed = page(heading('Paid'), table(paid), block('C_{1,1} + C_{1,2}', 'C = the table Paid'), p('b'));
    expect(line().textContent).toContain('3 by 2 from Paid');
    expect(answer()).toBe('= 250');
    let at = -1; ed.state.doc.descendants((n: any, pos: number) => { if (n.isText && n.text === '150') at = pos; });
    ed.view.dispatch(ed.state.tr.insertText('200', at, at + 3));
    await frame();
    expect(answer()).toBe('= 300');
  });
});

describe('values outside the page', () => {
  const doc = { type: 'doc', content: [block('\\frac{a}{n}', 'a = 12, n = 5')] } as any;
  it('survive Markdown and are what the AI and search read', () => {
    const md = tiptapJsonToMarkdown(doc);
    expect(md).toContain('"values":"a = 12, n = 5"');
    const back = markdownToTiptapJson(md) as any;
    expect(back.content.find((n: any) => n.type === 'mathBlock').attrs).toMatchObject({ latex: '\\frac{a}{n}', values: 'a = 12, n = 5' });
    expect(tiptapJsonToMarkdown({ type: 'doc', content: [block('x')] } as any)).not.toContain('parallx:');
  });
  it('are in the search text', () => { expect(extractTextFromBlock(doc.content[0])).toBe('\\frac{a}{n} where a = 12, n = 5'); });
});
