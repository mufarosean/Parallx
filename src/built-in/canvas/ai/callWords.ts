// callWords.ts — what a canvas tool's call did, in words a person reads
// (IChatTool.describeCall), read from what the tool was given and answered.

import type { DescribeToolCall, IToolCallWords } from '../../../services/toolCallWords.js';

const link = (id: string | undefined): { uri?: string } => (id ? { uri: `parallx://canvas/page/${id}` } : {});
const ID = '([0-9a-f]{8}-[0-9a-f-]{27,})';

const PAGE: IToolCallWords = { icon: 'file-text', noun: ['page', 'pages'] };
const DATABASE: IToolCallWords = { icon: 'database', noun: ['database', 'databases'] };

export const describeReadPage: DescribeToolCall = (args, r) => ({
  ...PAGE, failed: 'could not be read',
  what: new RegExp(`\\*\\*(.+?)\\*\\* \\(id: ${ID}\\)`).exec(r.isError ? '' : r.content)?.[1] ?? String(args['pageId'] ?? args['title'] ?? args['page'] ?? 'A page'),
});

export const describeCreatePage: DescribeToolCall = (args, r) => {
  const m = new RegExp(`^Created (?:sub-)?page "(.+?)" \\(id: ${ID}\\)`).exec(r.content);
  const what = m?.[1] ?? String(args['title'] ?? 'A page');
  return { ...PAGE, failed: 'could not be made', what, ...(m ? { made: `Made the page ${what}`, ...link(m[2]) } : {}) };
};

export const describeEditPage: DescribeToolCall = (args, r) => {
  const what = /"(.+?)"/.exec(r.content)?.[1] ?? 'A page';
  return { ...PAGE, failed: 'could not be changed', what, ...(r.isError ? {} : { made: `Changed the page ${what}`, ...link(String(args['pageId'] ?? '').trim() || undefined) }) };
};

export const describeCreateDatabase: DescribeToolCall = (args, r) => {
  const m = new RegExp(`^Created database "(.+?)" \\(id: ${ID}\\)`).exec(r.content);
  const what = m?.[1] ?? String(args['title'] ?? 'A database');
  return { ...DATABASE, failed: 'could not be made', what, ...(m ? { made: `Made the database ${what}`, ...link(m[2]) } : {}) };
};

export const describeAddRow: DescribeToolCall = (args, r) => {
  const m = new RegExp(`^Added row "(.+?)" \\(page id: ${ID}\\) to "(.+?)"`).exec(r.content);
  const what = m?.[1] ?? String(args['title'] ?? 'A row');
  return { icon: 'database', noun: ['row', 'rows'], failed: 'could not be added', what, ...(m ? { where: m[3], made: `Added ${what} to ${m[3]}`, ...link(m[2]) } : {}) };
};

export const describeQueryDatabase: DescribeToolCall = (_args, r) => {
  const m = /^Database "(.+?)" \(id: .+?\) — (\d+) row/.exec(r.content);
  return { ...DATABASE, failed: 'could not be read', what: m?.[1] ?? 'A database', ...(m ? { where: `${m[2]} ${m[2] === '1' ? 'row' : 'rows'}` } : {}) };
};

export const describeFindPages: DescribeToolCall = (args, r) => ({
  icon: 'search', noun: ['search', 'searches'], failed: 'did not work',
  what: String(args['query'] ?? args['title'] ?? '') || 'Pages', where: /^Found (\d+) page/.exec(r.content)?.[1].replace(/$/, ' found') ?? 'Pages',
});
