// writingWords.test.ts — the endings offered from a person's own pages, the
// words left out of checking, and the saved words.
import { describe, expect, it } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { WordIndex, countTerms } from '../../src/built-in/canvas/writing/wordIndex.js';
import { proseOf } from '../../src/built-in/canvas/writing/wordSource.js';
import { besideFilled, blockText } from '../../src/built-in/canvas/writing/blockText.js';
import { likelyMeant, slips } from '../../src/services/writing/likelyMeant.js';
import { SpellingWords } from '../../src/services/writing/spellingWords.js';
import { findWords } from '../../src/built-in/settings/dictionaryPanel.js';

const page = [
  'Mack measures it for the Bornhuetter-Ferguson method. The Bornhuetter-Ferguson method is close. We use the Bornhuetter-Ferguson method for the tail.',
  'The Cape Cod method uses premium. I like Cape Cod. The reserve and the reserves; the development of losses, the development factors.',
];
const indexOf = (blocks: string[]) => { const i = new WordIndex(); i.setPage('p', blocks); return i; };

describe('the ending of a word', () => {
  const index = indexOf(page);
  it.each([
    ['the usual choice is the Bor', 'nhuetter-Ferguson method'],
    ['the usual choice is the Bornhu', 'etter-Ferguson method'],
    ['we use Cap', 'e Cod'],
    ['the dev', 'elopment'],
    ['Dev', 'elopment'],
  ])('%s', (typed, rest) => { expect(index.finish(typed, 'p')).toBe(rest); });

  it.each([
    ['two letters', 'the usual choice is the Bo'],
    ['a small word that is a word already', 'the'],
    ['a capital in the middle that the pages write small', 'the Dev'],
    ['a name typed small', 'the bornhu'],
    ['less than three keys saved', 'the developme'],
    ['a path', 'src/dev'],
    ['a command', '/dev'],
    ['a word used once', 'pays pre'],
    ['nothing typed', 'the '],
  ])('offers nothing: %s', (_why, typed) => { expect(index.finish(typed, 'p')).toBe(''); });

  it('offers nothing when two endings are close', () => {
    const i = indexOf(['a parameter, a parameter, a parallel, a parallel, a parallel']);
    expect(i.finish('one para', 'p')).toBe('');
    expect(i.finish('one param', 'p')).toBe('eter');
  });

  it('counts the page being written for more, and forgets a page taken out', () => {
    const i = new WordIndex();
    i.setPage('here', ['the residual and the residual']);
    i.setPage('there', ['the resolution, the resolution, the resolution']);
    expect(i.finish('a res', 'here')).toBe('idual');
    expect(i.finish('a res', 'other')).toBe('');
    i.setPage('there', null);
    expect(i.finish('a res', 'other')).toBe('idual');
    i.setPage('here', null);
    expect(i.size).toBe(0);
  });

  it('does not count a capital at the head of a sentence, or an address', () => {
    const c = countTerms(['Factors move. Some factors do not. See www.example.org/factors and factors.txt.']);
    expect(c.get('Factors')).toBeUndefined();
    expect(c.get('factors')).toBe(2);
  });

  it('reads a stored page without its code and formulas', () => {
    expect(proseOf({ type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'one ' }, { type: 'text', text: 'two', marks: [{ type: 'code' }] }, { type: 'inlineMath' }] },
      { type: 'codeBlock', content: [{ type: 'text', text: 'three' }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'four' }] }] }] },
    ] }).join('|')).toMatch(/^one [^a-z]*\|four$/);
  });
});

describe('what is checked in a block', () => {
  const schema = new Schema({ nodes: { doc: { content: 'p+' }, p: { content: 'inline*' }, text: { group: 'inline' }, math: { group: 'inline', inline: true, atom: true } }, marks: { code: {} } });
  it('fills in code, formulas and addresses, every offset kept', () => {
    const p = schema.node('p', null, [schema.text('Run '), schema.text('the the', [schema.mark('code')]), schema.text(' or '), schema.node('math'), schema.text(' at https://a.org/the/the now 📈.')]);
    const b = blockText(p);
    expect(b.text.length).toBe(p.content.size);
    expect(b.text).toBe('Run xxxxxxx or x at xxxxxxxxxxxxxxxxxxxxx now 📈.');
    expect(besideFilled(b, 0, 3)).toBe(true);
    expect(besideFilled(b, b.text.indexOf('now') + 2, b.text.length)).toBe(false);
  });
});

describe('the dictionary', () => {
  it('knows a slip from a word of its own', () => {
    expect(slips('recieve', 'receive')).toBe(1);
    expect(likelyMeant('recieve', ['receive', 'relieve'])).toBe('receive');
    expect(likelyMeant('Recieve', ['Receive'])).toBe('Receive');
    for (const [word, offered] of [['Shapland', 'Shetland'], ['Venter', 'Center'], ['IBNR', 'IBM'], ['covariate', 'covariates'], ['tehn', 'then']]) expect(likelyMeant(word, [offered])).toBeNull();
  });

  it('finds words that begin with what is typed first', () => {
    expect(findWords(['Benktander', 'Kander', 'Venter'], 'nder')).toEqual(['Benktander', 'Kander']);
    expect(findWords(['abven', 'Venter'], 'ven')).toEqual(['Venter', 'abven']);
  });

  it('is one list, told of each change, and a changed word is never lost', async () => {
    const kept = new Set(['recieve']);
    let refuse = false;
    const words = new SpellingWords(() => ({
      listWords: async () => [...kept],
      addWord: async (w) => { if (refuse) return false; kept.add(w); return true; },
      removeWord: async (w) => kept.delete(w),
    }));
    let heard = 0;
    words.onDidChange(() => heard++);
    refuse = true;
    expect(await words.change('recieve', 'receive')).toBe(false);
    expect([...kept]).toEqual(['recieve']);
    refuse = false;
    expect(await words.change('recieve', 'receive')).toBe(true);
    expect([...kept]).toEqual(['receive']);
    expect(words.has('receive') && !words.has('recieve')).toBe(true);
    expect(await words.add('two words')).toBe(false);
    expect(heard).toBe(2);
  });
});
