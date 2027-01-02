// fileCallWords.ts — what a file tool's call did, in words a person reads
// (IChatTool.describeCall).

import type { DescribeToolCall } from '../../../services/toolCallWords.js';

/** A path as its name and the folder it is in. */
function pathWords(raw: unknown): { what: string; where?: string } {
  const parts = String(raw ?? '').split(/[\\/]/).filter((p) => p && p !== '.');
  const what = parts.pop() ?? 'The workspace folder';
  return { what, ...(parts.length > 0 ? { where: parts.join('/') } : {}) };
}

/** A tool that reads one file or folder. */
export const describeRead = (icon: string, noun: readonly [string, string]): DescribeToolCall => (args) => ({ icon, noun, failed: 'could not be read', ...pathWords(args['path']) });

/** A tool that searches files: for a name, or for words in them. */
export const describeFileSearch: DescribeToolCall = (args) => ({ icon: 'search', noun: ['search', 'searches'], failed: 'did not work', what: String(args['pattern'] ?? args['query'] ?? 'Files'), where: 'Files' });

/** A tool that changes one file; `did` is what it did, as its line says it. */
export const describeChange = (icon: string, did: string): DescribeToolCall => (args, r) => {
  const words = pathWords(args['path']);
  return { icon, noun: ['file', 'files'], failed: 'could not be changed', ...words, ...(r.isError || / already holds exactly this/.test(r.content) ? {} : { made: `${did} ${words.what}` }) };
};
