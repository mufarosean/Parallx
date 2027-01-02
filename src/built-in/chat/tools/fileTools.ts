// fileTools.ts — File system tool registrations

import type {
  IChatTool,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
  IChatToolInvocationCallContext,
} from '../../../services/chatTypes.js';
import type {
  IBuiltInToolFileSystem,
  IBuiltInToolRetrieval,
} from '../chatTypes.js';
import { markResourceSeen, fileResourceKey } from '../../../services/toolResourceRegistry.js';
import { formatBytes } from '../../../ui/format.js';
import { contributedSkillFile } from '../../../services/chatContributions.js';
import {
  blocksOf, blocksSize, blocksWithin, fileLinkUri, findPassages, isDocumentPath, loadLiveDoc, outlineOf, renderBlocks,
  relatedPassages, SOURCE_LABEL_GUIDE, START_OF_LARGE_FILE_CHARS, type LiveBlock, type LiveDoc,
} from './sourceReading.js';
import { citeSource } from '../../../services/sourceHandles.js';
import { answering, BadArgument, flagArg, numberArg, textArg, wordsArg, MAX_DOC_TEXT_CHARS, readRoom } from './toolArgs.js';
import { describeFileSearch, describeRead } from './fileCallWords.js';

// ── Constants ──

const MAX_SEARCH_RESULTS = 50;
const MAX_SEARCH_DEPTH = 5;
const MAX_GREP_MATCHES = 100;
const GREP_CONTEXT_LINES = 2;
/** Maximum file size (bytes) to search inside for fs_grep_search. */
const MAX_GREP_FILE_SIZE = 512_000; // 512 KB

const SPREADSHEET_EXTS = new Set(['.xlsx', '.xls', '.xlsm', '.xlsb', '.ods', '.numbers']);

// ── Tool helpers ──

function requireFs(fs: IBuiltInToolFileSystem | undefined): asserts fs is IBuiltInToolFileSystem {
  if (!fs) {
    throw new Error('File system is not available; no workspace folder is open');
  }
}

// ── Workspace tree ──

const MAX_TREE_DEPTH = 2;
const MAX_TREE_ENTRIES = 80;

/**
 * Build a compact directory tree of the workspace for navigation context.
 * Depth-limited, skips ignored directories, caps total entries.
 */
async function buildWorkspaceTree(fs: IBuiltInToolFileSystem): Promise<string> {
  const lines: string[] = [];
  let count = 0;

  async function walk(dirPath: string, indent: string, depth: number): Promise<void> {
    if (depth > MAX_TREE_DEPTH || count >= MAX_TREE_ENTRIES) return;

    let entries: readonly { name: string; type: 'file' | 'directory'; size: number }[];
    try {
      entries = await fs.readdir(dirPath);
    } catch {
      return;
    }

    // Directories first, then files, alphabetical within each group
    const sorted = [...entries].sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    for (const entry of sorted) {
      if (count >= MAX_TREE_ENTRIES) {
        lines.push(`${indent}…`);
        break;
      }

      if (entry.type === 'directory') {
        if (isIgnoredDir(entry.name)) continue;
        lines.push(`${indent}${entry.name}/`);
        count++;
        const childPath = dirPath === '.' ? entry.name : `${dirPath}/${entry.name}`;
        await walk(childPath, indent + '  ', depth + 1);
      } else {
        lines.push(`${indent}${entry.name}`);
        count++;
      }
    }
  }

  await walk('.', '  ', 0);
  return lines.join('\n');
}

// ── Tool definitions ──

export function createListFilesTool(fs: IBuiltInToolFileSystem | undefined): IChatTool {
  return {
    name: 'fs_list_files',
    alwaysLoad: true,
    displaySummary: 'List files / directories on disk.',
    description:
      'Lists files and directories on disk at a workspace path. ' +
      'Use when exploring filesystem structure or confirming a file exists before reading it. ' +
      'For canvas pages (the page DB) use `canvas_find_pages`. ' +
      'For finding files by name pattern use `fs_search_files`; for content search use `fs_grep_search`.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative directory path (default: workspace root ".")' },
      },
    },
    describeCall: describeRead('folder', ['folder', 'folders']),
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'file-system',
    handler: answering(async (args): Promise<IToolResult> => {
      requireFs(fs);
      const relPath = (wordsArg(args, 'path') ?? '.').replace(/\\/g, '/');

      try {
        const entries = await fs!.readdir(relPath);

        if (entries.length === 0) {
          return { content: `Directory "${relPath}" is empty.` };
        }

        const lines = entries.map((e) => {
          const typeLabel = e.type === 'directory' ? '[dir]' : '[file]';
          const sizeLabel = e.type === 'file' ? ` (${formatBytes(e.size)})` : '';
          return `${typeLabel} ${e.name}${sizeLabel}`;
        });

        return { content: `Contents of "${relPath}" in workspace "${fs!.workspaceRootName}":\n\n${lines.join('\n')}` };
      } catch (err) {
        return { content: `Failed to list "${relPath}": ${err instanceof Error ? err.message : String(err)}`, isError: true };
      }
    }),
  };
}

export function createReadFileTool(fs: IBuiltInToolFileSystem | undefined, retrieval?: IBuiltInToolRetrieval): IChatTool {
  return {
    name: 'fs_read_file',
    alwaysLoad: true,
    displaySummary: 'Read a workspace file on disk.',
    description:
      'Reads a workspace file on disk — text (.md, .txt, source code) or documents (PDF, DOCX, EPUB, XLSX), of any size. ' +
      'A file that fits comes back whole. A large one (a book, a long report) comes back as its start; to find something in it, ' +
      'pass `query` with what you are looking for and you get the passages that answer it, wherever they are in the file. ' +
      'Every block of text starts with a source label like [S3]: cite what a block says by writing its label after the sentence. ' +
      'Use `start_page`/`end_page` (PDF) or `start_line`/`end_line` (text) to read a known range. ' +
      'Never write a script to read a document: this tool reads every page. ' +
      'For canvas pages (page DB) use `canvas_read_page`.',
    parameters: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Relative file path from workspace root.' },
        query: { type: 'string', description: 'What you are looking for in the file, in plain words. For a large file, returns the passages that answer it.' },
        start_line: { type: 'number', description: 'Start line (1-indexed, inclusive).' },
        end_line: { type: 'number', description: 'End line (1-indexed, inclusive).' },
        start_page: { type: 'number', description: 'PDF only: first page to read (1 = first page of the file).' },
        end_page: { type: 'number', description: 'PDF only: last page to read (inclusive).' },
      },
    },
    describeCall: describeRead('file-text', ['file', 'files']),
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'file-system',
    handler: answering(async (args, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> => {
      requireFs(fs);
      const relPath = (wordsArg(args, 'path') ?? '').replace(/\\/g, '/');
      const query = wordsArg(args, 'query') ?? '';
      const num = (k: string) => { const n = numberArg(args, k); return !n ? undefined : Math.max(1, Math.floor(n)); }; // 0 is a filled-in blank: lines and pages count from 1
      const startLine = num('start_line');
      const endLine = num('end_line');
      const startPage = num('start_page');
      const endPage = num('end_page');
      const sessionId = invocation?.sessionId;
      const budget = readRoom(invocation);

      if (!relPath) {
        return { content: 'path is required', isError: true };
      }

      try {
        // Build workspace tree so the model always has a navigation map
        let treePrefix = '';
        try {
          const tree = await buildWorkspaceTree(fs!);
          treePrefix = `**Workspace: ${fs!.workspaceRootName}**\n${tree}\n\n---\n\n`;
        } catch {
          // Tree is best-effort — don't fail file read if tree fails
        }

        let doc: LiveDoc | undefined;
        try {
          doc = await loadLiveDoc(fs!, relPath);
        } catch (err) {
          // A skill a running tool brought has no file: read it from the tool.
          const fromTool = contributedSkillFile(relPath);
          if (fromTool === undefined) throw err;
          return { content: treePrefix + `**${relPath}**\n\n${fromTool}` };
        }
        if (!doc) return { content: `Failed to read "${relPath}"`, isError: true };

        // Every read lets the file be edited; only one that showed all of it
        // lets it be written over whole (`whole` below).
        const raw = doc.kind === 'line' ? doc.raw : undefined;
        const seen = (whole: boolean): void => {
          if (sessionId) markResourceSeen(sessionId, fileResourceKey(relPath), { partial: !whole, ...(raw === undefined ? {} : { content: raw }) });
        };
        seen(false);

        const dotIdx = relPath.lastIndexOf('.');
        const ext = dotIdx >= 0 ? relPath.slice(dotIdx).toLowerCase() : '';
        if (doc.kind === 'page' && doc.pages.every((p) => !p.trim())) {
          return { content: treePrefix + `**${relPath}** (.pdf file, ${doc.pages.length} page${doc.pages.length === 1 ? '' : 's'})\n\n[Document is empty or could not extract text — it may be a scan without a text layer]` };
        }
        if (doc.kind === 'line' && !doc.raw.trim()) {
          seen(true);
          return { content: treePrefix + `**${relPath}** is an empty file.` };
        }
        if (doc.kind === 'text' && !doc.text.trim()) {
          return { content: treePrefix + `**${relPath}** (${ext} file)\n\n[Document is empty or could not extract text]` };
        }

        // Source code and data are read to be worked on: one block, as the
        // file has it, so an edit never straddles a block header.
        const blocks = doc.kind === 'line' && !isDocumentPath(relPath) ? wholeFileBlock(doc) : blocksOf(doc);
        const kindLabel = doc.kind === 'page' ? `.pdf file, ${doc.pages.length} pages`
          : doc.kind === 'line' ? `${doc.lines.length} lines`
          : `${ext} file`;
        // Spreadsheet text is CSV with blank rows left out: its lines are
        // not the workbook's rows, so a row number read off it is wrong.
        const sheetNote = SPREADSHEET_EXTS.has(ext)
          ? '*Rows below are not numbered as in the workbook (blank rows are left out). To cite a cell, give link_create the quoted words: it returns the sheet and cell.*\n\n'
          : '';
        const guide = isDocumentPath(relPath) ? `${SOURCE_LABEL_GUIDE}\n\n${sheetNote}` : sheetNote;
        const out = (what: string, shown: readonly LiveBlock[], note = '') =>
          ({ content: `${treePrefix}**${relPath}** (${what})\n\n${guide}\`\`\`\n${renderBlocks(sessionId, relPath, shown)}\n\`\`\`${note ? `\n\n${note}` : ''}` });

        // A range the file cannot be read by is refused, not answered with something else.
        checkRange(doc, relPath, { startLine, endLine, startPage, endPage });

        // A range asked for by page.
        if (doc.kind === 'page' && (startPage !== undefined || endPage !== undefined)) {
          const total = doc.pages.length;
          const from = Math.min(startPage ?? 1, total);
          const to = Math.min(Math.max(from, endPage ?? total), total);
          const shown = blocksWithin(blocks.filter((b) => b.page! >= from && b.page! <= to), budget);
          const last = shown[shown.length - 1].page!;
          return out(`pages ${from} to ${last} of ${total}`, shown, last < to
            ? `*Stopped at page ${last} (length limit). To find something specific, pass \`query\`; to read on, start_page=${last + 1}.*`
            : '');
        }
        // A range asked for by line: exactly those lines, one block.
        if (doc.kind === 'line' && (startLine !== undefined || endLine !== undefined)) {
          const total = doc.lines.length;
          const s = Math.min(startLine ?? 1, total);
          const e = Math.min(Math.max(s, endLine ?? total), total);
          let last = s;
          for (let size = doc.lines[s - 1].length; last < e; last++) {
            size += doc.lines[last].length + 1;
            if (size > budget) break;
          }
          seen(s === 1 && last === total);
          return out(`lines ${s}-${last} of ${total}`, [lineRangeBlock(doc, s, last)], last < e
            ? `*Stopped at line ${last} of ${total} (length limit). To read on, start_line=${last + 1}.*`
            : '');
        }

        // It fits: the whole file.
        if (blocksSize(blocks) <= budget) {
          seen(true);
          return out(kindLabel, blocks);
        }

        // Too large to show whole. With a question: the passages that answer it.
        if (query) {
          const found = await findPassages(retrieval, relPath, blocks, query, budget);
          if (found.picked.length === 0) {
            return { content: `${treePrefix}**${relPath}** (${kindLabel})\n\nNo passage in this file matches "${query}". Try other words for it, or read a range with ${doc.kind === 'page' ? 'start_page/end_page' : 'start_line/end_line'}.` };
          }
          const shown = found.picked.map((i) => blocks[i]);
          return out(`${kindLabel}; ${shown.length} passage${shown.length === 1 ? '' : 's'} for "${query}"`, shown,
            `*These are the parts of the file that answer "${query}", in file order. For something else, call again with another \`query\`.*`);
        }

        // No question: its start, and how to find the rest.
        const shown = blocksWithin(blocks, START_OF_LARGE_FILE_CHARS);
        const outline = outlineOf(doc);
        const readOn = doc.kind === 'line' ? ` To read on in order, start_line=${(shown[shown.length - 1].lastLine ?? 0) + 1} (it has ${doc.lines.length} lines).`
          : doc.kind === 'page' ? ` To read on in order, start_page=${(shown[shown.length - 1].page ?? 0) + 1} (it has ${doc.pages.length} pages).` : '';
        const outlineNote = outline.length > 0 ? `\n\nHeadings in this file:\n${outline.map((h) => `- ${h}`).join('\n')}` : '';
        return out(`${kindLabel}; the start of a large file`, shown,
          `*This is only the start: the file is too large to show whole. To find something in it, call fs_read_file again with \`query\` set to what you are looking for; you get the passages that answer it, wherever they are.${readOn}*${outlineNote}`);
      } catch (err) {
        if (err instanceof BadArgument) throw err;
        const msg = err instanceof Error ? err.message : String(err);
        return { content: `Failed to read "${relPath}": ${msg}`, isError: true };
      }
    }),
  };
}

/** Refuses a page range on a file with no pages, a line range on one with no lines, and a range past the end. */
function checkRange(doc: LiveDoc, path: string, r: { startLine?: number; endLine?: number; startPage?: number; endPage?: number }): void {
  const byPage = r.startPage !== undefined || r.endPage !== undefined;
  const byLine = r.startLine !== undefined || r.endLine !== undefined;
  if (byPage && doc.kind !== 'page') throw new BadArgument(`"${path}" has no pages to read by: start_page and end_page are for PDF. Use ${doc.kind === 'line' ? `start_line/end_line (it has ${doc.lines.length} lines) or ` : ''}\`query\`.`);
  if (byLine && doc.kind !== 'line') throw new BadArgument(`"${path}" has no lines to read by. Use ${doc.kind === 'page' ? `start_page/end_page (it has ${doc.pages.length} pages) or ` : ''}\`query\`.`);
  const [unit, start, end, total] = doc.kind === 'page' ? ['page', r.startPage, r.endPage, doc.pages.length] as const
    : doc.kind === 'line' ? ['line', r.startLine, r.endLine, doc.lines.length] as const : ['', undefined, undefined, 0] as const;
  if (start !== undefined && start > total) throw new BadArgument(`"${path}" has only ${total} ${unit}s, so there is no ${unit} ${start}.`);
  if (start !== undefined && end !== undefined && end < start) throw new BadArgument(`end_${unit} (${end}) is before start_${unit} (${start}).`);
}

/** A code or data file as one block. */
function wholeFileBlock(doc: Extract<LiveDoc, { kind: 'line' }>): LiveBlock[] {
  if (doc.lines.length === 0) return [];
  const blocks = blocksOf(doc);
  // A file over the budget is read in its windows; one that fits is one block.
  if (blocksSize(blocks) > MAX_DOC_TEXT_CHARS) return blocks;
  return [lineRangeBlock(doc, 1, doc.lines.length)];
}

/** Lines s..e (1-based, inclusive) of a text file as one block. */
function lineRangeBlock(doc: Extract<LiveDoc, { kind: 'line' }>, s: number, e: number): LiveBlock {
  const name = doc.path.split('/').pop() || doc.path;
  const total = doc.lines.length;
  return {
    text: doc.lines.slice(s - 1, e).join('\n'),
    location: `${doc.path} · lines ${s} to ${e} of ${total}`,
    title: s === 1 && e === total ? name : `${name}, line ${s}`,
    uri: fileLinkUri(doc.path, { line: s }),
    firstLine: s,
    lastLine: e,
  };
}

export function createSearchFilesTool(fs: IBuiltInToolFileSystem | undefined): IChatTool {
  return {
    name: 'fs_search_files',
    alwaysLoad: true,
    displaySummary: 'Find files on disk by name pattern.',
    description:
      'Finds files on disk by NAME: case-insensitive part of the filename, or a pattern with * and ? ("*.csv"). ' +
      'Use when locating a file by its name — e.g. "find the README", "any .csv files". ' +
      'For file CONTENT search use `fs_grep_search`. ' +
      'For canvas pages use `canvas_find_pages`.',
    parameters: {
      type: 'object',
      required: ['pattern'],
      properties: {
        pattern: { type: 'string', description: 'Name pattern.' },
        path: { type: 'string', description: 'Directory to search (default: workspace root).' },
      },
    },
    describeCall: describeFileSearch,
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'file-system',
    handler: answering(async (args): Promise<IToolResult> => {
      requireFs(fs);
      const pattern = (wordsArg(args, 'pattern') ?? '').toLowerCase();
      const rootPath = (wordsArg(args, 'path') ?? '.').replace(/\\/g, '/');

      if (!pattern) {
        return { content: 'pattern is required', isError: true };
      }

      try {
        const matches = /[*?]/.test(pattern)
          ? ((re: RegExp) => (name: string) => re.test(name))(new RegExp(`^${escapeRegExp(pattern).replace(/\\\*/g, '.*').replace(/\\\?/g, '.')}$`))
          : (name: string) => name.includes(pattern);
        const results: string[] = [];
        const skipped = nothingSkipped();
        const total = await searchRecursive(fs!, rootPath, matches, results, skipped, 0);

        if (results.length === 0) {
          return { content: `No files found matching "${pattern}" in "${rootPath}".${skippedNote(skipped)}` };
        }

        const lines = results.map((r) => `- ${r}`);
        const head = total > results.length ? `Found ${total} files matching "${pattern}"; the first ${results.length} (narrow the pattern or give a folder in \`path\` for the rest)` : `Found ${total} file(s) matching "${pattern}"`;
        return {
          content: `${head}:\n\n${lines.join('\n')}${skippedNote(skipped)}`,
        };
      } catch (err) {
        return { content: `Search failed: ${err instanceof Error ? err.message : String(err)}`, isError: true };
      }
    }),
  };
}

// ── fs_grep_search tool ──

export function createGrepSearchTool(fs: IBuiltInToolFileSystem | undefined, retrieval?: IBuiltInToolRetrieval): IChatTool {
  return {
    name: 'fs_grep_search',
    alwaysLoad: true,
    displaySummary: 'Search file contents on disk by pattern.',
    description:
      'Searches the workspace for a text or regex pattern: exact matches in files, then, for plain text, ' +
      'passages related to it by meaning from documents (PDF, Word, EPUB, notes) and canvas pages, from the knowledge index. ' +
      'Use it to find where something is said or defined, or what the documents say about a topic. ' +
      'Passages and PDF matches carry a source label like [S3]: cite what they say by writing the label after the sentence. ' +
      'To read more of a document a result came from, use `fs_read_file` with `query`. ' +
      'For filename matching use `fs_search_files`. For canvas page contents use `canvas_find_pages`.',
    parameters: {
      type: 'object',
      required: ['pattern'],
      properties: {
        pattern: { type: 'string', description: 'Search pattern: plain words or a phrase (also finds related passages), or a regex with is_regex.' },
        path: { type: 'string', description: 'Directory or file to search (default: workspace root).' },
        is_regex: { type: 'boolean', description: 'Treat pattern as regex.' },
        case_sensitive: { type: 'boolean', description: 'Case-sensitive match.' },
      },
    },
    describeCall: describeFileSearch,
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'file-system',
    handler: answering(async (args, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> => {
      requireFs(fs);
      const sessionId = invocation?.sessionId;
      const patternStr = textArg(args, 'pattern') ?? '';
      const rootPath = (wordsArg(args, 'path') ?? '.').replace(/\\/g, '/');
      const isRegex = flagArg(args, 'is_regex') === true;
      const caseSensitive = flagArg(args, 'case_sensitive') === true;

      if (!patternStr) {
        return { content: 'pattern is required', isError: true };
      }

      // Build the matcher
      let regex: RegExp;
      try {
        const flags = caseSensitive ? 'g' : 'gi';
        regex = isRegex
          ? new RegExp(patternStr, flags)
          : new RegExp(escapeRegExp(patternStr), flags);
      } catch (err) {
        return { content: `Invalid regex pattern: ${err instanceof Error ? err.message : String(err)}`, isError: true };
      }

      try {
        const matches: GrepMatch[] = [];
        const skipped = nothingSkipped();
        await grepRecursive(fs!, rootPath, regex, matches, skipped, 0);
        // Folder searches skip documents (too slow to extract line by line);
        // the index brings in what they say, placed on their live text.
        const related = isRegex ? '' : await relatedPassages(fs!, retrieval, patternStr, rootPath, sessionId);
        const relatedPart = related
          ? `Related passages (by meaning, from the knowledge index):\n\n${related}`
          : '';

        if (matches.length === 0) {
          return { content: relatedPart
            ? `No exact matches for "${patternStr}" in "${rootPath}".${skippedNote(skipped)}\n\n${relatedPart}`
            : `No matches found for "${patternStr}" in "${rootPath}".${skippedNote(skipped)}` };
        }

        const formatted = matches.map(m => {
          if (m.page !== undefined) {
            // A PDF match: the page is the address; lines inside a page are
            // an artefact of text extraction, so they are not numbered. The
            // page is labelled as a read labels it, so both cite alike.
            const label = sessionId && m.pageText !== undefined
              ? `[${labelPdfPage(sessionId, m.file, m.page, m.pageCount!, m.pageText)}] `
              : '';
            const header = `${label}${m.file} (page ${m.page} of ${m.pageCount})`;
            const contextLines = m.context.map(c => `${c.lineNum === m.line ? '>' : ' '} ${c.text}`).join('\n');
            return `${header}\n${contextLines}`;
          }
          const header = `${m.file}:${m.line}`;
          const contextLines = m.context.map(c =>
            `${c.lineNum === m.line ? '>' : ' '} ${c.lineNum}: ${c.text}`
          ).join('\n');
          return `${header}\n${contextLines}`;
        }).join('\n\n');

        const truncNote = matches.length >= MAX_GREP_MATCHES
          ? `\n\n(Results capped at ${MAX_GREP_MATCHES} matches. Narrow your search for more specific results.)`
          : '';

        return {
          content: `Found ${matches.length} match(es) for "${patternStr}":\n\n${formatted}${truncNote}${skippedNote(skipped)}${relatedPart ? `\n\n${relatedPart}` : ''}`,
        };
      } catch (err) {
        return { content: `Grep search failed: ${err instanceof Error ? err.message : String(err)}`, isError: true };
      }
    }),
  };
}

/** What a search left out, so "no match" is never said of a place it did not look in. */
interface Skipped { large: string[]; documents: number; deep: string[]; unreadable: string[] }
const nothingSkipped = (): Skipped => ({ large: [], documents: 0, deep: [], unreadable: [] });

function skippedNote(s: Skipped): string {
  const names = (list: readonly string[]): string => `${list.slice(0, 5).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`;
  const parts = [
    ...(s.large.length ? [`files over ${formatBytes(MAX_GREP_FILE_SIZE)}: ${names(s.large)} (give one as \`path\`, or read it with fs_read_file and \`query\`)`] : []),
    ...(s.deep.length ? [`folders more than ${MAX_SEARCH_DEPTH} levels down: ${names(s.deep)} (give one as \`path\` to look inside)`] : []),
    ...(s.documents ? [`the exact text of ${s.documents} document${s.documents === 1 ? '' : 's'} (PDF, Word, Excel, EPUB): read one with fs_read_file and \`query\``] : []),
    ...(s.unreadable.length ? [`what could not be read: ${names(s.unreadable)}`] : []),
  ];
  return parts.length ? `\n\nNot searched: ${parts.join('; ')}.` : '';
}

/** Label a PDF page exactly as fs_read_file labels it, so both give it one handle. */
function labelPdfPage(sessionId: string, path: string, page: number, pageCount: number, text: string): string {
  const name = path.split('/').pop() || path;
  const uri = fileLinkUri(path, { page });
  const location = `${path} · page ${page} of ${pageCount}`;
  return citeSource(sessionId, { key: `${uri}#${location}`, location, title: `${name}, page ${page}`, uri, text: text.trim(), document: true });
}

interface GrepMatch {
  file: string;
  line: number;
  context: { lineNum: number; text: string }[];
  /** PDF matches: the page (1 = first page of the file) and the page count. */
  page?: number;
  pageCount?: number;
  /** PDF matches: the page's text, for its source label. */
  pageText?: string;
}

/** Escape special regex characters in a literal string. */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Binary-looking extensions to skip during grep. */
const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.svg', '.webp',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.mkv', '.webm',
  '.zip', '.tar', '.gz', '.bz2', '.7z', '.rar',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.dat',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.sqlite', '.db', '.sqlite3',
]);

/** Rich documents: extracting text is too slow for line-by-line grep. */
const DOCUMENT_EXTS = new Set(['.pdf', '.docx', '.epub', '.xlsx', '.xls', '.xlsm', '.xlsb', '.ods', '.numbers']);

async function grepRecursive(
  fs: IBuiltInToolFileSystem,
  dirPath: string,
  regex: RegExp,
  results: GrepMatch[],
  skipped: Skipped,
  depth: number,
): Promise<void> {
  if (results.length >= MAX_GREP_MATCHES) { return; }
  if (depth >= MAX_SEARCH_DEPTH) { skipped.deep.push(dirPath); return; }

  // If dirPath points to a file, search it directly
  let entries: readonly { name: string; type: 'file' | 'directory'; size: number }[];
  try {
    entries = await fs.readdir(dirPath);
  } catch {
    // dirPath might be a file — try reading it directly
    if (depth === 0 && !(await fs.exists(dirPath).catch(() => false))) throw new Error(`there is no file or folder "${dirPath}"`);
    if (!(await grepFile(fs, dirPath, regex, results))) skipped.unreadable.push(dirPath);
    return;
  }

  for (const entry of entries) {
    if (results.length >= MAX_GREP_MATCHES) { break; }

    const entryPath = dirPath === '.' ? entry.name : `${dirPath}/${entry.name}`;

    if (entry.type === 'directory') {
      if (!isIgnoredDir(entry.name)) {
        await grepRecursive(fs, entryPath, regex, results, skipped, depth + 1);
      }
    } else {
      // Skip large files and binary-looking files
      const dotIdx = entry.name.lastIndexOf('.');
      const ext = dotIdx >= 0 ? entry.name.slice(dotIdx).toLowerCase() : '';
      if (BINARY_EXTS.has(ext)) { continue; }
      if (DOCUMENT_EXTS.has(ext)) { skipped.documents++; continue; }
      if (entry.size > MAX_GREP_FILE_SIZE) { skipped.large.push(entryPath); continue; }
      if (!(await grepFile(fs, entryPath, regex, results))) skipped.unreadable.push(entryPath);
    }
  }
}

/** False when the file could not be read. */
async function grepFile(
  fs: IBuiltInToolFileSystem,
  filePath: string,
  regex: RegExp,
  results: GrepMatch[],
): Promise<boolean> {
  // A PDF is searched page by page, so each match carries its page.
  if (/\.pdf$/i.test(filePath) && fs.readPdfPages) {
    let pages: readonly string[] | undefined;
    try {
      pages = await fs.readPdfPages(filePath);
    } catch {
      return false;
    }
    if (pages) {
      for (let p = 0; p < pages.length && results.length < MAX_GREP_MATCHES; p++) {
        const before = results.length;
        grepLines(filePath, pages[p].split('\n'), regex, results);
        for (let i = before; i < results.length; i++) {
          results[i].page = p + 1;
          results[i].pageCount = pages.length;
          results[i].pageText = pages[p];
        }
      }
      return true;
    }
  }

  let content: string;
  try {
    const result = await fs.readFileContent(filePath);
    content = result.content;
  } catch {
    return false;
  }

  grepLines(filePath, content.split('\n'), regex, results);
  return true;
}

function grepLines(filePath: string, lines: readonly string[], regex: RegExp, results: GrepMatch[]): void {
  for (let i = 0; i < lines.length && results.length < MAX_GREP_MATCHES; i++) {
    // Reset regex state for each line (global flag)
    regex.lastIndex = 0;
    if (regex.test(lines[i])) {
      const start = Math.max(0, i - GREP_CONTEXT_LINES);
      const end = Math.min(lines.length - 1, i + GREP_CONTEXT_LINES);
      const context: { lineNum: number; text: string }[] = [];
      for (let j = start; j <= end; j++) {
        context.push({ lineNum: j + 1, text: lines[j] });
      }
      results.push({ file: filePath, line: i + 1, context });
    }
  }
}

/**
 * Collect the files and folders whose name matches, up to the most that are
 * shown, and count all of them. Throws when the folder asked for is not there.
 */
async function searchRecursive(
  fs: IBuiltInToolFileSystem,
  dirPath: string,
  matches: (lowerName: string) => boolean,
  results: string[],
  skipped: Skipped,
  depth: number,
): Promise<number> {
  if (depth >= MAX_SEARCH_DEPTH) { skipped.deep.push(dirPath); return 0; }

  let entries: readonly { name: string; type: 'file' | 'directory'; size: number }[];
  try {
    entries = await fs.readdir(dirPath);
  } catch {
    if (depth === 0) throw new Error(`there is no folder "${dirPath}"`);
    skipped.unreadable.push(dirPath);
    return 0;
  }

  let total = 0;
  for (const entry of entries) {
    const entryPath = dirPath === '.' ? entry.name : `${dirPath}/${entry.name}`;

    if (matches(entry.name.toLowerCase())) {
      total++;
      if (results.length < MAX_SEARCH_RESULTS) results.push(entryPath + (entry.type === 'directory' ? '/' : ''));
    }

    if (entry.type === 'directory' && !isIgnoredDir(entry.name)) {
      total += await searchRecursive(fs, entryPath, matches, results, skipped, depth + 1);
    }
  }
  return total;
}

/** Skip common large/irrelevant directories during search. */
function isIgnoredDir(name: string): boolean {
  const ignored = ['node_modules', '.git', 'dist', 'out', '.next', '__pycache__', '.cache', 'coverage'];
  return ignored.includes(name);
}
