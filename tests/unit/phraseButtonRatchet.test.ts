// phraseButtonRatchet.test.ts — buttons that say a phrase can only become fewer.
//
// His rule (2026-12-31): "we can't just have an action we want to perform,
// write it in a sentence or phrase and then slap a button on it and call it a
// button ... the answer isn't to just slap an icon on it, the ... answer is to
// find smarter ways to condense those kinds of buttons." An icon does not
// excuse a phrase, and a button of one plain word needs none.
//
// Counted per file: a button whose fixed words are three or more ("Save Over
// Original"), in createButton, a button element given its words, and a
// confirmation's confirmLabel. Three is this check's measure, not his: a
// phrase of two words can still be wrong, and is his eye's to catch. It took
// the place of wordButtonRatchet, which asked for an icon on every worded
// button: a misreading of him.
//
// UPDATE_PHRASE_BUTTON_BASELINE=1 refreshes phrase-button-baseline.json;
// refresh only in a commit whose message names the counts that fell.
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { globSync } from 'glob';
import { withoutComments } from './fixtures/sourceText.js';

const ROOT = resolve(__dirname, '..', '..');
const BASELINE = resolve(__dirname, 'phrase-button-baseline.json');

const SOURCE_GLOBS = ['src/**/*.ts', 'ext/**/*.js'];
const NOT_COUNTED = [
  '**/node_modules/**', 'ext/**/vendor/**', '**/*.generated.ts', '**/*.d.ts',
  'ext/study/main.js', 'ext/**/readability.js', 'ext/**/test/**',
  'src/ui/kit.ts', 'src/ui/scene.ts',
];
const PHRASE = 3;
const QUOTED = '([\'"`])((?:\\\\.|(?!\\1).)*)\\1';

type Counts = Record<string, number>;

/** The words of every button in a source text whose words are fixed. */
export function buttonWords(text: string): string[] {
  const words: string[] = [];
  // the options of each createButton( ... ) and each element( 'button', ... )
  const re = /\bcreateButton\(|\b(?:moEl|el|h)\('button',/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let depth = 1, i = m.index + m[0].length;
    for (; i < text.length && depth > 0; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')') depth--;
    }
    const call = text.slice(m.index + m[0].length, i - 1);
    const label = new RegExp(`\\b(?:label|textContent):\\s*${QUOTED}`).exec(call)?.[2];
    if (label) words.push(label);
  }
  for (const m of text.matchAll(new RegExp(`\\bconfirmLabel:\\s*${QUOTED}`, 'g'))) words.push(m[2]);
  return words;
}

/** Three words or more; what a template fills in counts as one. */
export function isPhrase(label: string): boolean {
  return label.replace(/\$\{[^}]*\}/g, 'x').replace(/…/g, '').trim().split(/\s+/).length >= PHRASE;
}

function measure(): Counts {
  const out: Counts = {};
  for (const f of globSync(SOURCE_GLOBS, { cwd: ROOT, ignore: NOT_COUNTED }).sort()) {
    const n = buttonWords(withoutComments(readFileSync(resolve(ROOT, f), 'utf8'))).filter(isPhrase).length;
    if (n > 0) out[f.split(String.fromCharCode(92)).join('/')] = n;
  }
  return out;
}

describe('buttons that say a phrase (ratchet)', () => {
  const now = measure();
  if (process.env.UPDATE_PHRASE_BUTTON_BASELINE) {
    writeFileSync(BASELINE, JSON.stringify(now, null, 2) + '\n');
  }

  it('has a committed baseline', () => {
    expect(existsSync(BASELINE)).toBe(true);
  });

  it('no file has more of them than it did', () => {
    const base: Counts = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
    const rises: string[] = [];
    for (const [file, n] of Object.entries(now)) {
      const was = base[file] ?? 0;
      if (n > was) rises.push(`${file}: ${was} -> ${n}`);
    }
    expect(rises, 'A file gained a button that says a phrase. Let the title or the place say what it acts on and the button the verb, or make the choice a switch or a menu. An icon does not fix it.').toEqual([]);
  });

  it('counts what it should', () => {
    const words = buttonWords("createButton(bar, { label: 'Save Over Original', icon: 'save' }); createButton(bar, { label: 'Approve All' }); moEl('button', null, { textContent: `Save ${n} Copies` }); ask({ confirmLabel: 'Replace' }); createButton(bar, { label: f(x) });");
    expect(words.filter(isPhrase)).toEqual(['Save Over Original', 'Save ${n} Copies']);
    expect(words).toHaveLength(4);
  });
});
