// toolCallWords.ts — what one tool call did, in words a person reads.
//
// The tool that registers itself knows best: it can give `describeCall`,
// and its words are kept with the call. For a tool that gives none, and for
// calls kept before tools could, the words are made from what was asked for.
// Nothing here knows any tool by name.

/** What a call did, as the tool that ran it says it. Every part is optional. */
export interface IToolCallWords {
  /** An icon of the app's registry. */
  readonly icon?: string;
  /** What calls of this kind are counted as, one and many: ['search', 'searches']. */
  readonly noun?: readonly [string, string];
  /** What it was about: the words searched for, the page's title. */
  readonly what?: string;
  /** Where that is: a site, a folder, a database. */
  readonly where?: string;
  /** Why it failed, in one plain sentence. */
  readonly why?: string;
  /** What went wrong, after the noun: "could not be read" gives "1 page could not be read". */
  readonly failed?: string;
  /** What it made or changed, as a line of its own: "Updated News Brief on Home". */
  readonly made?: string;
  /** Opens what it made: a link, or a command of the tool's own. */
  readonly uri?: string;
  readonly command?: string;
  readonly commandArgs?: readonly unknown[];
}

/** The part of a tool that says what a call did. */
export type DescribeToolCall = (args: Readonly<Record<string, unknown>>, result: { readonly content: string; readonly isError?: boolean }) => IToolCallWords | undefined;

const SHORT = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;
/** Arguments that say what a call is about, the most telling first. */
const TELLING = ['query', 'title', 'name', 'topic', 'path', 'file', 'filePath', 'url', 'command', 'pattern', 'text', 'question', 'content'];

function short(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const line = value.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  if (!line) return undefined;
  return line.length > SHORT ? `${line.slice(0, SHORT - 1)}…` : line;
}

/** A tool's id as words: canvas_add_database_row → "Add database row". */
export function toolWords(tool: string): string {
  const parts = tool.replace(/[._-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().split(/\s+/);
  const words = (parts.length > 1 && /[._]/.test(tool) ? parts.slice(1) : parts).join(' ').toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : tool;
}

/** An address as a page's words and its site: ".../the-biggest-events/" → "the biggest events", "ksat.com". */
export function addressWords(url: string): { what?: string; where?: string } {
  let u: URL;
  try { u = new URL(url); } catch { return {}; }
  if (!/^https?:$/.test(u.protocol)) return {};
  const where = u.hostname.replace(/^www\./, '');
  const last = u.pathname.split('/').filter(Boolean).pop() ?? '';
  let name = last;
  try { name = decodeURIComponent(last); } catch { /* as it stands */ }
  name = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').trim();
  return { where, ...(/[a-z]{3}/i.test(name) ? { what: name.charAt(0).toUpperCase() + name.slice(1) } : {}) };
}

/** An error as a sentence: its codes and the sender's name are left off. */
export function errorWords(text: string): string {
  const line = (text.split('\n').map((l) => l.trim()).find(Boolean) ?? '')
    .replace(/^\[[\w .-]+\]\s*/, '').replace(/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+:\s*/, '').replace(/^Error:\s*/i, '');
  if (!line) return 'It did not work, and gave no reason.';
  const clipped = line.length > SHORT ? `${line.slice(0, SHORT - 1)}…` : line;
  return `${clipped.charAt(0).toUpperCase()}${clipped.slice(1)}${/[.!?…]$/.test(clipped) ? '' : '.'}`;
}

/** Words for a call from its tool's id and what it was asked, when the tool says nothing. */
export function guessWords(tool: string, args: Readonly<Record<string, unknown>> | undefined): IToolCallWords {
  for (const key of TELLING) {
    const value = short(args?.[key]);
    if (!value || UUID.test(value)) continue;
    if (/^https?:\/\//.test(value)) return { what: addressWords(value).what ?? toolWords(tool), where: addressWords(value).where };
    return { what: value, where: toolWords(tool) };
  }
  return { what: toolWords(tool) };
}

/** What the tool says of a call, cleaned: plain text, short, one line each. Undefined when it says nothing usable. */
export function readCallWords(describe: DescribeToolCall | undefined, args: Readonly<Record<string, unknown>>, result: { readonly content: string; readonly isError?: boolean }): IToolCallWords | undefined {
  if (typeof describe !== 'function') return undefined;
  let said: IToolCallWords | undefined;
  try { said = describe(args, result); } catch { return undefined; }
  if (!said || typeof said !== 'object') return undefined;
  const out: Record<string, unknown> = {};
  for (const key of ['icon', 'what', 'where', 'why', 'failed', 'made', 'uri', 'command'] as const) {
    const value = short(said[key]);
    if (value) out[key] = value;
  }
  if (Array.isArray(said.noun) && short(said.noun[0]) && short(said.noun[1])) out['noun'] = [short(said.noun[0]), short(said.noun[1])];
  if (out['command'] && Array.isArray(said.commandArgs)) {
    try { out['commandArgs'] = JSON.parse(JSON.stringify(said.commandArgs)); } catch { /* without them */ }
  }
  return Object.keys(out).length > 0 ? out as IToolCallWords : undefined;
}
