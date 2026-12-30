// grammarRules.test.ts — the grammar checker as the page gets it: the real
// checker (harper.js) with the rules kept, over mistakes and over right prose.
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalLinter } from 'harper.js';
import { binaryInlined } from 'harper.js/binaryInlined';
import { keepIssues, ruleIsOff, shortReason, type RawFinding } from '../../src/services/writing/grammarRules.js';

const KINDS = ['replace', 'remove', 'insertAfter'] as const;
let linter: LocalLinter;

async function check(text: string, off: string[] = []) {
  const found: RawFinding[] = [];
  for (const [rule, lints] of Object.entries(await linter.organizedLints(text, { language: 'plaintext' }))) {
    for (const l of lints) {
      const s = l.span();
      found.push({ rule, kind: l.lint_kind(), start: s.start, end: s.end, text: l.get_problem_text(), message: l.message(), suggestions: l.suggestions().map((x) => ({ kind: KINDS[x.kind()], text: x.get_replacement_text() })) });
    }
  }
  return keepIssues(text, found, new Set(off));
}
const said = async (text: string) => (await check(text)).map((i) => `${i.text} > ${i.changes[0]}`);

describe('grammar', () => {
  beforeAll(async () => {
    linter = new LocalLinter({ binary: binaryInlined });
    const config = await linter.getDefaultLintConfig();
    for (const rule of Object.keys(config)) if (ruleIsOff(rule)) config[rule] = false;
    await linter.setLintConfig(config);
  }, 60_000);

  it.each([
    ['The estimate might of been wrong.', 'might of > might have'],
    ['This is a example of the method.', 'a > an'],
    ['We need to to refit the model.', 'to to > to'],
    ['The method lost it\'s credibility.', 'it\'s > its'],
    ['Its a good method for short tails.', 'Its > It\'s'],
    ['She have two triangles.', 'have > has'],
    ['The paid triangle is more stable then the incurred one.', 'then > than'],
  ])('%s', async (text, change) => { expect(await said(text)).toEqual([change]); });

  it.each([
    'We selected the 12-24 factor as the volume-weighted average of the latest five years.',
    'Clark (2003) fits a loglogistic or Weibull growth curve and estimates both kinds of variance.',
    'Losses are capped at $250,000 per occurrence, and the ILF at $1 million is 1.62.',
    'Let f(k) be the factor for period k, and let C(i,k) be the cumulative loss for accident year i.',
    'mostly notes from the call with Sam, nothing decided yet',
    'A step is done when its check passes. 2A and 3A are his picks, between A and B.',
    'Verrall puts a prior on each row; a tight prior reproduces Bornhuetter-Ferguson.',
    'Re-run the log file check, then re-read the roadmap.',
  ])('leaves right prose alone: %s', async (text) => { expect(await said(text)).toEqual([]); });

  it('points at the right words after emoji and accents', async () => {
    const text = 'Losses 📈 grow 👩‍🏫 in Zürich, and the the factor is known.';
    const [issue] = await check(text);
    expect(text.slice(issue.from, issue.to)).toBe('the the');
    expect(issue.from).toBe(text.indexOf('the the'));
  });

  it('leaves out a rule the person turned off, and spelling', async () => {
    const [issue] = await check('This is a example.');
    expect(await check('This is a example.', [issue.rule])).toEqual([]);
    expect(await said('I recieve the reserv.')).toEqual([]);
  });

  it('drops a finding whose words are not there', () => {
    expect(keepIssues('a b c', [{ rule: 'X', kind: 'Grammar', start: 0, end: 1, text: 'b', message: 'm', suggestions: [{ kind: 'replace', text: 'z' }] }])).toEqual([]);
  });

  it('says why in one short sentence', () => {
    expect(shortReason('Use `have` rather than `of` here. More words.')).toBe('Use “have” rather than “of” here.');
    expect(shortReason(`${'word '.repeat(12)}(${'more '.repeat(20)})`).length).toBeLessThan(112);
  });
});
