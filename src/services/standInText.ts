// standInText.ts: a line a model writes in place of content it did not send.
//
// "… rest of the page unchanged", "// ... existing code ...". Written as it is,
// it erases what it stands for. The rule is narrow because people write too:
// "...and then he left" and "The rest of the team is here on Friday" are text.
// A bare line must name a part of a page or file and say that it stays; inside
// a comment, "… rest" is enough.

import { carriesCutNote } from './cutMark.js';

const PART = '(?:page|document|content|text|block|section|list|table|item|row|line|paragraph|file|code|function|method|class|script|cell)s?';
const BE = '(?:(?:is|are|stays?|remains?|kept)\\s+)?';
const STAYS = '(?:unchanged|(?:the\\s+)?same|as\\s+(?:before|is)|omitted|untouched|here)';
const DOTS = '(?:(?:\\.{3}|…)\\W*)?';
const OPEN = '[\\s([{<*_#>-]*';
const CLOSE = '[\\s.…)\\]}>*_-]*';

const PLAIN = new RegExp([
  '(?:\\.{3}|…)',
  `${DOTS}(?:the\\s+)?(?:rest|remainder)(?:\\s+of\\s+(?:the\\s+|this\\s+)?${PART})?\\s+${BE}${STAYS}`,
  `${DOTS}(?:the\\s+)?(?:remaining|other|existing|previous|all\\s+other)\\s+${PART}\\s+${BE}${STAYS}`,
  `${DOTS}(?:${PART}\\s+)?(?:unchanged|no\\s+changes?|same\\s+as\\s+before|keep\\s+as\\s+is)`,
].map((r) => `^${OPEN}${r}${CLOSE}$`).join('|'), 'i');

const IN_COMMENT = /^\s*(?:\/\/|\/\*|#|<!--|--|;|%|\{\/\*)+\s*(?:(?:\.{3}|…)\s*\(?\s*(?:the\s+)?(?:rest|remaining|remainder|existing|previous|other|same|unchanged|keep)\b[^.;{}=]{0,60}|(?:the\s+)?(?:rest|remainder)\s+of\s+(?:the\s+)?[\w\s]{0,30}\b(?:unchanged|the same|stays|as before|as is|here)\b.{0,20})(?:\*\/|-->|\.{3}|…|\)|\]|\}|\s)*$/i;

/** Marks left by older cuts, kept in saved chats. */
const OLD_CUT = /\[\+\d+ chars elided; the tool ran on the full value\]|\[(?:\.{3}|…)\s*(?:result\s+)?truncated|^\s*\.\.\. \(truncated, \d+ chars total\)/i;

export function isStandIn(line: string): boolean {
  return carriesCutNote(line) || OLD_CUT.test(line) || PLAIN.test(line) || IN_COMMENT.test(line);
}
