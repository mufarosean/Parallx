// cutMark.ts: the one mark the app leaves where it cut text the model reads.
//
// Long tool results and long arguments are shortened before they go back to
// the model. A model that then writes "the whole thing" copies the shortened
// text, note and all, into the user's page or file. One mark for every such
// cut lets the argument check recognize that and refuse the call.

const CUT_MARK = '[cut by the app: ';

/** The note left where text was cut. `words` says how much, and how to get the rest. */
export function cutNote(words: string): string {
  return `${CUT_MARK}${words}]`;
}

/** Whether a value, or any text inside it, carries the app's own cut note. */
export function carriesCutNote(value: unknown): boolean {
  if (typeof value === 'string') return value.includes(CUT_MARK);
  if (Array.isArray(value)) return value.some(carriesCutNote);
  if (value && typeof value === 'object') return Object.values(value).some(carriesCutNote);
  return false;
}
