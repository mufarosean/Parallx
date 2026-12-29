import type {
  IChatTool,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
} from '../../../services/chatTypes.js';
import type {
  IBuiltInToolFileSystem,
  IBuiltInToolTranscriptSearch,
} from '../chatTypes.js';
import { renderTranscriptForDisplay } from '../../../services/transcriptFormat.js';
import { answering, numberArg, wordsArg } from './toolArgs.js';

/** Transcripts a search shows, and how much of each around the words found. */
const MOST_RESULTS = 10;
const EXCERPT_CHARS = 1_500;

const TRANSCRIPT_ROOT = '.parallx/sessions';

function buildTranscriptPath(sessionId: string): string {
  return `${TRANSCRIPT_ROOT}/${sessionId.trim()}.jsonl`;
}

/** The lines of a transcript that hold the words looked for, each with the line before and after, as far as an excerpt goes. */
export function transcriptExcerpt(text: string, query: string): string {
  if (text.length <= EXCERPT_CHARS) return text;
  const words = (query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
  // A turn is one line, however long: a long one is cut to the part around the first word found in it.
  const lines = text.split('\n').map((l) => {
    if (l.length <= 400) return l;
    const found = words.map((w) => l.toLowerCase().indexOf(w)).filter((i) => i >= 0);
    const from = Math.max(0, (found.length ? Math.min(...found) : 0) - 120);
    return `${from > 0 ? '…' : ''}${l.slice(from, from + 400)}…`;
  });
  const hits = lines.map((l, i) => ({ i, n: words.filter((w) => l.toLowerCase().includes(w)).length })).filter((h) => h.n > 0).sort((a, b) => b.n - a.n || a.i - b.i);
  const keep = new Set<number>();
  let size = 0;
  for (const { i } of hits) {
    for (const k of [i, i - 1, i + 1]) {
      if (k < 0 || k >= lines.length || keep.has(k) || size + lines[k].length > EXCERPT_CHARS) continue;
      keep.add(k);
      size += lines[k].length;
    }
  }
  if (keep.size === 0) return `${text.slice(0, EXCERPT_CHARS)}\n…`;
  let last = -1;
  return [...keep].sort((a, b) => a - b).map((k) => { const gap = k > last + 1 ? '…\n' : ''; last = k; return gap + lines[k]; }).join('\n') + (last < lines.length - 1 ? '\n…' : '');
}

function formatSearchResults(results: Array<{ sourceId: string; contextPrefix: string; text: string; score: number; sessionId: string }>, query: string): string {
  return results.map((result, index) => [
    `[${index + 1}] Session ${result.sessionId}`,
    `Path: ${result.sourceId}`,
    `Source: ${result.contextPrefix || result.sourceId}`,
    `Score: ${result.score.toFixed(3)}`,
    transcriptExcerpt(result.text, query),
  ].join('\n')).join('\n\n---\n\n');
}

export function createTranscriptGetTool(fs: IBuiltInToolFileSystem | undefined): IChatTool {
  return {
    name: 'transcript_get',
    displaySummary: 'Read a session transcript.',
    description: 'Read a session transcript from `.parallx/sessions/`.',
    parameters: {
      type: 'object',
      required: ['sessionId'],
      properties: {
        sessionId: { type: 'string', description: 'Session ID.' },
        start_line: { type: 'number', description: 'Read from this line on. A long transcript says where it stopped.' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'transcript',
    handler: answering(async (args, _token: ICancellationToken, invocation): Promise<IToolResult> => {
      if (!fs) {
        return { content: 'Transcript files are not available: no workspace folder is open.', isError: true };
      }

      const sessionId = wordsArg(args, 'sessionId');
      const from = Math.max(1, Math.floor(numberArg(args, 'start_line') ?? 1));
      if (!sessionId) {
        return { content: 'sessionId is required.', isError: true };
      }

      if (/[\\/]|\.\./.test(sessionId)) return { content: `"${sessionId}" is not a session ID. transcript_search gives them.`, isError: true };

      const transcriptPath = buildTranscriptPath(sessionId);
      if (!(await fs.exists(transcriptPath))) {
        return { content: `No transcript exists for session ${sessionId} at ${transcriptPath}.` };
      }

      const result = await fs.readFileContent(transcriptPath);
      const transcriptText = renderTranscriptForDisplay(result.content);
      if (!transcriptText) return { content: `Transcript file ${transcriptPath} exists but has no readable user/assistant turns yet.` };
      const lines = transcriptText.split('\n');
      if (from > lines.length) return { content: `That transcript has only ${lines.length} lines, so there is no line ${from}.`, isError: true };
      const budget = Math.max(4_000, (invocation?.resultCharBudget ?? 90_000) - 500);
      let to = from - 1;
      for (let size = 0; to < lines.length && (to < from || size + lines[to].length < budget); to++) size += lines[to].length + 1;
      const part = from > 1 || to < lines.length ? ` (lines ${from} to ${to} of ${lines.length})` : '';
      const more = to < lines.length ? `\n\nStopped at line ${to} of ${lines.length} (length limit). To read on, start_line=${to + 1}; to find something, use transcript_search.` : '';
      return { content: `Transcript from ${transcriptPath}${part}:\n\n${lines.slice(from - 1, to).join('\n')}${more}` };
    }),
  };
}

export function createTranscriptSearchTool(transcriptSearch: IBuiltInToolTranscriptSearch | undefined): IChatTool {
  return {
    name: 'transcript_search',
    displaySummary: 'Search prior session transcripts.',
    description: 'Keyword search over the session transcripts in `.parallx/sessions/`: what was said or done in earlier chats (saved facts and lessons live in memory). Shows the parts of the best matching sessions that hold the words. Results carry the session IDs transcript_get reads.',
    parameters: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string', description: 'Search query.' },
        sessionId: { type: 'string', description: 'Filter to one session.' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'transcript',
    handler: answering(async (args): Promise<IToolResult> => {
      if (!transcriptSearch) {
        return { content: 'Transcript search is not available: no workspace folder is open.', isError: true };
      }

      const query = wordsArg(args, 'query');
      if (!query) {
        return { content: 'Search query is empty.', isError: true };
      }

      const sessionId = wordsArg(args, 'sessionId');
      // One more than is shown, to know that there are more.
      const options = { sessionId, topK: MOST_RESULTS + 1 };
      const results = await transcriptSearch.search(query, options);
      if (results.length === 0) {
        return { content: `No transcript results found for "${query}".` };
      }

      return {
        content: `${results.length > MOST_RESULTS ? `The best ${MOST_RESULTS} transcript results; there are more, so use more exact words if none fits` : `Found ${results.length} transcript result(s)`}:\n\n${formatSearchResults(results.slice(0, MOST_RESULTS), query)}`,
      };
    }),
  };
}