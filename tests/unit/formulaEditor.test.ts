// @vitest-environment jsdom
// formulaEditor.test.ts — one field for block and inline formulas: it never takes
// the keyboard by itself, and what is typed is kept whichever way it closes.
import { describe, it, expect, afterEach } from 'vitest';
import { mk, p } from './canvasMatrixHarness';
import { modelLatex, openFormula, openFormulaIn, setFormulaModel } from '../../src/built-in/canvas/math/formulaEditor';
import { insertMathBlock } from '../../src/built-in/canvas/extensions/mathBlockNode';
import { mermaidProblem } from '../../src/built-in/canvas/extensions/mermaidNode';
import { COMMIT_OPEN_EDITORS } from '../../src/built-in/canvas/extensions/liveBlock';

const editors: any[] = [];
afterEach(() => { setFormulaModel(null); while (editors.length) editors.pop().destroy(); document.body.innerHTML = ''; });

function page(...content: any[]) {
  const ed = mk({ type: 'doc', content });
  editors.push(ed);
  const holder = document.createElement('div');
  holder.append(ed.view.dom);
  document.body.append(holder);
  return ed;
}
const LINE = { type: 'paragraph' };
const block = (latex: string) => ({ type: 'mathBlock', attrs: { latex } });
const field = () => document.querySelector<HTMLTextAreaElement>('.canvas-formula textarea')!;
const note = () => document.querySelector('.canvas-formula__note')!.textContent;
const type = (text: string) => { field().value = text; field().setSelectionRange(text.length, text.length); field().dispatchEvent(new Event('input')); };
const key = (k: string, more = {}) => field().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
const rows = (ed: any): string[] => { const out: string[] = []; ed.state.doc.forEach((n: any) => out.push(n.type.name === 'mathBlock' ? `[${n.attrs.latex}]` : n.textContent)); return out; };
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('the formula field', () => {
  it('does not open by itself on an empty formula', async () => {
    page(block(''), p('a'));
    await settle(80);
    expect(field()).toBeNull();
  });

  it('Enter keeps the words as LaTeX and puts the caret in the line after', () => {
    const ed = page(LINE, p('next'));
    insertMathBlock(ed, { from: 0, to: 2 });
    expect(document.activeElement).toBe(field());
    type('a/b'); key('Enter');
    expect(rows(ed)).toEqual(['[\\frac{a}{b}]', 'next']);
    expect(field()).toBeNull();
    expect(ed.state.selection.$from.parent.textContent).toBe('next');
    ed.commands.undo();
    expect(rows(ed)).toEqual(['', 'next']);
  });

  it('a new one left empty is taken out; Escape on an older one changes nothing', () => {
    const ed = page(LINE, block('x'), p('b'));
    insertMathBlock(ed, { from: 0, to: 2 });
    key('Escape');
    expect(rows(ed)).toEqual(['', '[x]', 'b']);
    openFormula(ed, 2); type('y'); key('Escape');
    expect(rows(ed)).toEqual(['', '[x]', 'b']);
  });

  it('opening and finishing changes nothing in a formula written another way', () => {
    const ed = page(block('\\hat f_{k}  =  1'), p('b'));
    openFormula(ed, 0);
    expect(field().value).toBe('hat f_k = 1');
    key('Enter');
    expect(rows(ed)[0]).toBe('[\\hat f_{k}  =  1]');
  });

  it('keeps what is typed when the page goes away, when another opens, and on an arrow out', () => {
    const ed = page(block('x'), block('y'), p('b'));
    openFormula(ed, 0); type('alpha');
    ed.view.dom.dispatchEvent(new CustomEvent(COMMIT_OPEN_EDITORS));
    expect(rows(ed)[0]).toBe('[\\alpha]');
    openFormula(ed, 0); type('beta'); openFormula(ed, 1);
    expect(rows(ed)[0]).toBe('[\\beta]');
    expect(openFormulaIn(ed)?.pos).toBe(1);
    type('z'); key('ArrowRight');
    expect(rows(ed)).toEqual(['[\\beta]', '[z]', 'b']);
  });

  it('follows its formula when the page changes above it, and lets go when it is deleted', () => {
    const ed = page(p('a'), block('x'), p('b'));
    openFormula(ed, 3); type('y');
    ed.view.dispatch(ed.state.tr.insertText('more ', 1));
    ed.view.dom.dispatchEvent(new CustomEvent(COMMIT_OPEN_EDITORS));
    expect(rows(ed)).toEqual(['more a', '[y]', 'b']);
    openFormula(ed, 8); ed.view.dispatch(ed.state.tr.delete(8, 9));
    expect(field()).toBeNull();
    expect(rows(ed)).toEqual(['more a', 'b']);
  });

  it('is the same field for an inline formula, whose older “evaluate” gets its = back', () => {
    const ed = page(p('v ', { type: 'inlineMath', attrs: { latex: 'a', evaluate: 'yes', display: 'no' } }));
    openFormula(ed, 3);
    expect(field().value).toBe('a =');
    type('a = 1'); key('Enter');
    expect(ed.state.doc.firstChild!.lastChild!.attrs).toMatchObject({ latex: 'a = 1', evaluate: 'no' });
  });

  it('says in one sentence what it could not read, and a second Enter keeps it as a word', async () => {
    const ed = page(block('x'), p('b'));
    openFormula(ed, 0); type('a/factor'); key('Enter');
    expect(note()).toBe('Could not read “factor”. Enter keeps it as a word.');
    key('Enter');
    expect(rows(ed)[0]).toBe('[\\frac{a}{\\text{factor}}]');
    openFormula(ed, 0); type('\\foo{x}'); key('Enter');
    expect(note()).toMatch(/^\\foo is not a command/);
    type('a/'); key('Enter');
    expect(note()).toBe('One place is still empty.');
  });

  it('asks the model only on Enter, sets it no limits, and keeps its answer only on Enter', async () => {
    const asked: any[] = [];
    setFormulaModel(async function* (messages, options) { asked.push({ messages, options }); yield { content: '$$\\frac{F}{n}$$', done: true }; });
    const ed = page(block('x'), p('b'));
    openFormula(ed, 0); type('factor over n');
    expect(asked).toHaveLength(0);
    key('Enter'); await settle(5);
    expect(asked).toHaveLength(1);
    expect(asked[0].options).toEqual({});
    expect(rows(ed)[0]).toBe('[x]');
    key('Escape');
    expect(field().value).toBe('factor over n');
    key('Enter'); await settle(5); key('Enter');
    expect(rows(ed)[0]).toBe('[\\frac{F}{n}]');
  });
});

describe('answers and problems in plain form', () => {
  it('takes the LaTeX out of fences and dollar signs', () => {
    expect(modelLatex('```latex\n\\alpha\n```')).toBe('\\alpha');
    expect(modelLatex('$x$')).toBe('x');
  });
  it('says which line of a diagram is not finished', () => {
    expect(mermaidProblem('Parse error on line 4:\n...', 'flowchart LR\n A --> B\n B -->\n')).toBe('Line 3 is not finished, or has a sign that does not belong there.');
    expect(mermaidProblem('UnknownDiagramError: No diagram type detected')).toContain('Start with the kind of diagram');
  });
});
