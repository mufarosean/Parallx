// mixedUpWords.ts — a few words people mix up that both checkers let through
//
// Only cases where the words around them leave no doubt. A rule that could mark
// right prose does not belong here.

import type { GrammarIssue } from './grammarRules.js';

interface Rule { readonly rule: string; readonly find: RegExp; readonly fix: (m: RegExpExecArray) => string; readonly why: string }

/** `find` marks its first group; the rest is only what has to stand around it. */
const RULES: readonly Rule[] = [
  { rule: 'OWN_YOUR_YOURE', find: /\b(your) (?:right|wrong|correct|welcome|late|sure)(?= (?:about|that|to|and|because|if|when|again|here)\b|[.,!?;]|$)/gi, fix: () => 'you’re', why: '“You’re” is short for “you are”.' },
  { rule: 'OWN_THERE_THEYRE', find: /(?:^|[.!?] |\b(?:think|know|say|said|that|because|if|when) )(there) (?:going to|trying to|coming (?:to|over|back|with)|getting (?:ready|better|worse|married))\b/gi, fix: () => 'they’re', why: '“They’re” is short for “they are”.' },
  { rule: 'OWN_THEIR_THERE', find: /\b(?:over|up|down|in|out|from|back|go|went|get|got|is|are|was|were|been) (their)(?=[.!?;]|$)/gi, fix: () => 'there', why: '“Their” needs something that belongs to them after it.' },
  { rule: 'OWN_ONE_OF_ARE', find: /\bone of (?:my|the|our|his|her|their|your|these|those) (?:\w+ )?\w+s (are|were|have)(?= (?:\w+ing|\w+ed|not|been|a|an|the|very|too)\b)/gi, fix: (m) => ({ are: 'is', were: 'was', have: 'has' })[m[1]!.toLowerCase()]!, why: 'The word it goes with is “one”.' },
  { rule: 'OWN_EACH_OF_HAVE', find: /(?<!\b(?:do|does|did|will|would|can|could|should|must|may|might|let|make|makes|to|and) )\beach of (?:my|the|our|his|her|their|your|these|those) (?:\w+ )?\w+s (have|are|were|do)\b/gi, fix: (m) => ({ have: 'has', are: 'is', were: 'was', do: 'does' })[m[1]!.toLowerCase()]!, why: 'The word it goes with is “each”.' },
  { rule: 'OWN_QUIET', find: /\b(?:very|room|house|street|office|town|be|was|is|stay|keep|kept) (quite)(?= (?:and|but) \w+[.,!?]|[.!?])/gi, fix: () => 'quiet', why: '“Quite” means “rather”; without noise is “quiet”.' },
  { rule: 'OWN_BRAKE', find: /\b(?:take|takes|took|taking|need|needs|have|had) a (brake)(?= (?:at|from|for|and|now|today|after|before)\b|[.,!?;]|$)/gi, fix: () => 'break', why: 'A rest is a “break”.' },
  { rule: 'OWN_WHAT_YOU', find: /(?:^|[.!?] )(What|Where|When|Why|How) (?:you|they|we) (?:think|want|mean|need|like|know|do|go|feel|see|say)\b(?=[^.!?,;:]*\?)/g, fix: (m) => `${m[1]} do`, why: 'A question needs “do” here.' },
];

export function mixedUp(text: string, turnedOff: ReadonlySet<string> = new Set()): GrammarIssue[] {
  const out: GrammarIssue[] = [];
  for (const r of RULES) {
    if (turnedOff.has(r.rule)) continue;
    r.find.lastIndex = 0;
    for (let m = r.find.exec(text); m; m = r.find.exec(text)) {
      // Where the word itself stands: the last time it comes in what matched is after "one of …", the first elsewhere.
      const word = m[1]!;
      const at = m.index + (/^OWN_(?:ONE|EACH)/.test(r.rule) ? m[0].lastIndexOf(word) : m[0].indexOf(word));
      const fix = r.fix(m);
      out.push({ from: at, to: at + word.length, rule: r.rule, text: word, changes: [/^\p{Lu}/u.test(word) ? fix[0]!.toUpperCase() + fix.slice(1) : fix], why: r.why });
    }
  }
  return out;
}
