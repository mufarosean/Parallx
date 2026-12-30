// sentence.ts — the rest of a sentence, from the person's own model, when they ask
//
// Asked for with a key, never by itself: a suggestion that comes unasked makes
// writing more like everyone else's. It is given what stands before the caret
// on this page and nothing else.

import type { SendChatRequestFn } from '../menus/inlineAIChat.js';

let model: SendChatRequestFn | null = null;
/** The one route to the model that pages use (canvasMenuRegistry hands it over). */
export function setSentenceModel(send: SendChatRequestFn | null): void { model = send; }

const ASK = [
  'You finish the sentence a person is in the middle of writing in their own notes.',
  'Reply with only the words that come next, up to the end of that sentence, in their voice, language and level of detail.',
  'Do not repeat what they wrote. Do not add a second sentence, a comment, quotation marks or formatting.',
  'Never make up a number, a name, a date or a source that is not in their text.',
].join(' ');

/** Only what follows: without the words already there, quotes round it, or a second sentence. */
export function restOfSentence(before: string, answer: string): string {
  let rest = answer.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\s+/g, ' ').trim().replace(/^["“'`]+|["”'`]+$/g, '').replace(/^(?:\.\.\.|…)\s*/, '');
  // Some models begin again from the sentence's own words.
  const said = before.replace(/\s+/g, ' ').trimEnd();
  for (let n = Math.min(said.length, rest.length); n >= 3; n--) {
    const at = said.length - n;
    if (said.slice(at).toLowerCase() === rest.slice(0, n).toLowerCase() && (at === 0 || /[^\p{L}\p{N}]/u.test(said[at - 1]!) )) { rest = rest.slice(n); break; }
  }
  rest = rest.trim();
  // Up to the first end of a sentence that is not an initial, a short form or a decimal.
  const end = /[.!?…]["”')\]]*(?=\s+\p{Lu})/gu;
  for (let m = end.exec(rest); m; m = end.exec(rest)) {
    if (/(?:^|[\s(])(?:\p{Lu}|e\.g|i\.e|etc|vs|cf|al|Dr|Mr|Mrs|Ms|St|No|Fig|Eq|p|pp)\.$/u.test(rest.slice(0, m.index + 1))) continue;
    rest = rest.slice(0, m.index + m[0].length);
    break;
  }
  if (!rest) return '';
  const needsSpace = /[\p{L}\p{N},;:)\]”"’]$/u.test(before) && /^[\p{L}\p{N}(“"[]/u.test(rest);
  return needsSpace ? ` ${rest}` : rest;
}

/** The rest of the sentence that `before` ends in; '' when there is nothing to add. Throws when no model answers. */
export async function finishSentence(before: string, title: string, signal: AbortSignal): Promise<string> {
  if (!model) throw new Error('No model is set up.');
  let answer = '';
  for await (const chunk of model([
    { role: 'system', content: ASK },
    { role: 'user', content: `${title ? `The page is called "${title}".\n\n` : ''}What they wrote so far, which ends in the middle of a sentence:\n\n${before}` },
  ], undefined, signal)) answer += chunk.content ?? '';
  return restOfSentence(before, answer);
}
