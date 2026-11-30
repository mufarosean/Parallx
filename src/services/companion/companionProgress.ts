// companionProgress.ts — what an attempt has already done, in words a model
// can continue from.
//
// Progress belongs to the attempt, not to the run that made it. Whoever
// continues (the loop's next try, a chat, the owner) is handed this, so what
// was read and found is never lost with the run that found it.

import type { IRecordEntry } from './companionTypes.js';

const PER_ENTRY = 1_500;
const TOTAL = 9_000;

function clip(text: string, max: number): string {
  const flat = text.trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function argsOf(entry: IRecordEntry): string {
  const args = entry.data?.['args'];
  if (args === undefined) return '';
  try { return clip(JSON.stringify(args), 400); } catch { return ''; }
}

/** One line for an entry, or null when it adds nothing to a continuation. */
function lineOf(entry: IRecordEntry): string | null {
  const text = clip(entry.text, PER_ENTRY);
  switch (entry.kind) {
    case 'said':
      if (!text) return null;
      return entry.actor === 'owner' ? `The owner told you: ${text}` : `You said: ${text}`;
    case 'action': {
      const tool = typeof entry.data?.['tool'] === 'string' ? entry.data['tool'] as string : entry.text;
      const args = argsOf(entry);
      return args ? `You called ${tool} with ${args}` : `You called ${tool}`;
    }
    case 'result':
      return entry.data?.['isError'] === true ? `It failed: ${text}` : `It returned: ${text}`;
    case 'check':
      return `The app checked: ${text}`;
    default:
      return null;
  }
}

/**
 * The words put ahead of the task on a later try. Empty when nothing has
 * been done yet. The newest entries are kept when it runs long.
 */
export function describeProgress(entries: readonly IRecordEntry[]): string {
  const lines: string[] = [];
  for (const entry of entries) {
    const line = lineOf(entry);
    if (line) lines.push(line);
  }
  if (lines.length === 0) return '';

  const kept: string[] = [];
  let size = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    size += lines[i].length + 1;
    if (size > TOTAL && kept.length > 0) { kept.unshift('(earlier steps left out)'); break; }
    kept.unshift(lines[i]);
  }
  return [
    'You are continuing work that is already under way and is not done yet.',
    'What happened so far, in order:',
    ...kept.map((l) => `- ${l}`),
    'Do not repeat what already worked. Use what you already read and found. Do what is left, and fix what failed.',
  ].join('\n');
}

/** The last thing that failed among these entries, in the tool's own words. */
export function lastFailure(entries: readonly IRecordEntry[]): string | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.kind === 'result' && e.data?.['isError'] === true) return clip(e.text, 600);
  }
  return undefined;
}
