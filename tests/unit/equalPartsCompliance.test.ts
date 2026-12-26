// equalPartsCompliance.test.ts — buttons that belong together are equal.
//
// The owner's rule (2026-12-26): the parts of a switch, and the buttons that
// answer a dialog, a menu or a card, are all as wide as the longest one, so
// they read as one thing. A switch gets it from the kit (segmentedControl.css);
// a row of answers from `px-btn-row` (px-controls.css). Read from the source
// here; measured in the running app by tests/probes/frame-equal-parts-probe.mjs.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { globSync } from 'glob';

const ROOT = resolve(__dirname, '..', '..');
const files = globSync(['src/**/*.{ts,css}', 'ext/**/*.js'], { cwd: ROOT, ignore: ['**/node_modules/**', 'ext/study/src/**', '**/*.generated.ts'], posix: true }).sort();
const read = (f: string): string => readFileSync(resolve(ROOT, f), 'utf8');

/** Rows that hold no pair of worded answers, each with why. */
const NOT_ANSWERS: Record<string, string> = {
  'dashboard-picker__foot': 'one button',
  'mo-modal-footer': 'a line of words',
  'tg-modal-footer': 'a line of words',
};

/** A row of buttons made in a dialog, menu or card without the shared row's class. */
export function unevenAnswers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?:el|moEl|h|\$|createBlock)\([^\n]*?(['"])([^'"\n]*)\1[^\n]*|className = '([^'\n]*)'/g)) {
    for (const q of m[0].matchAll(/['"]([^'"\n]*)['"]/g)) {
      const names = q[1].replace(/^\w+\./, '').split(/[\s.]+/);
      const row = names.find((n) => /(dialog|dlg|modal|popover|pop|drawer|confirm\w*|approval|notification)[\w-]*[-_](foot|footer|buttons|actions|answers)$/.test(n));
      if (row && !names.includes('px-btn-row') && !(row in NOT_ANSWERS)) out.push(row);
    }
  }
  return out;
}

/** A switch laid out as a flex row, where each part is as wide as its own words. */
export function unevenSwitches(text: string): string[] {
  const out: string[] = [];
  // Found by the class first: matching whole rules over a two-megabyte file is far slower.
  for (const m of text.matchAll(/\.[\w-]*(?:[-_]seg|[-_]segmented|-segmented-control|mode-toggle|[-_]modes)(?=\s*[,{])[^{}]{0,300}\{([^{}]*)\}/g)) {
    if (/display\s*:\s*(inline-)?flex/.test(m[1]) && !/flex-direction\s*:\s*column/.test(m[1])) out.push(/^\.[\w-]+/.exec(m[0])![0]);
  }
  return out;
}

describe('buttons that belong together are equal', () => {
  it('sees an uneven row and an uneven switch', () => {
    expect(unevenAnswers("const foot = el('div', 'my-dialog-footer');")).toEqual(['my-dialog-footer']);
    expect(unevenAnswers("const foot = el('div', 'my-dialog-footer px-btn-row');")).toEqual([]);
    expect(unevenSwitches('.my-seg { display: inline-flex; }')).toEqual(['.my-seg']);
    expect(unevenSwitches('.my-seg { display: inline-grid; }')).toEqual([]);
  });

  it('the kit sizes every part of a switch, and every answer in a row, to the longest', () => {
    const rule = (file: string, selector: string) => new RegExp(`\\n${selector.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`).exec(read(file))?.[1] ?? '';
    for (const body of [rule('src/ui/segmentedControl.css', '.ui-segmented-control'), rule('src/theme/px-controls.css', '.px-btn-row')]) {
      expect(body).toMatch(/display:\s*(inline-)?grid/);
      expect(body).toMatch(/grid-auto-columns:\s*minmax\(0, 1fr\)/);
    }
  });

  it('every row of answers in a dialog, menu or card is the shared row', () => {
    expect(files.flatMap((f) => (f.endsWith('.css') ? [] : unevenAnswers(read(f)).map((r) => `${f}: ${r}`)))).toEqual([]);
  });

  it('no switch is laid out by its words', () => {
    expect(files.flatMap((f) => (f.endsWith('.ts') ? [] : unevenSwitches(read(f)).map((r) => `${f}: ${r}`)))).toEqual([]);
  });
});
