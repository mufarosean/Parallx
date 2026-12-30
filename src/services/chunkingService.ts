// chunkingService.ts — IChunkingService implementation
//
// Splits content into chunks suitable for embedding and retrieval.
// Supports canvas pages (TipTap JSON block-level chunking) and workspace
// files (heading/paragraph-aware splitting).
//
// Key design decisions:
//   - Canvas pages chunk at block boundaries (headings start new chunks)
//   - Structural context prefix prepended to each chunk (Anthropic CR pattern)
//   - No external dependencies — zero-cost chunking
//   - Target ~256 tokens (~1024 chars) per chunk with flexible boundaries
//   - Content hash (SHA-256 via SubtleCrypto) for change detection
//
// References:
//   - Anthropic Contextual Retrieval blog
//   - docs/archive/milestones/Parallx_Milestone_10.md DR-6, DR-8

import { Disposable } from '../platform/lifecycle.js';
import type { IChunkingService } from './serviceTypes.js';
import { toolBlockReadable } from '../api/bridges/toolBlockReading.js';
import { toolInlineReadable } from '../api/bridges/canvasInlinesBridge.js';

// ─── Constants ───────────────────────────────────────────────────────────────

/** Target max characters per chunk (~256 tokens at 4 chars/token).
 *  Reduced from 2048 to 1024 — industry consensus is 800-1200 chars.
 *  Smaller chunks produce more precise embeddings.
 */
const MAX_CHUNK_CHARS = 1024;

/** Minimum chunk size — don't create tiny standalone chunks. */
const MIN_CHUNK_CHARS = 100;

/** Max table/code block size before forced split (2× normal max).
 * Tables and code blocks can exceed MAX_CHUNK_CHARS up to this limit
 * to preserve structural integrity.
 */
const MAX_STRUCTURAL_BLOCK_CHARS = MAX_CHUNK_CHARS * 2;

/** Overlap between consecutive chunks (~50 tokens at 4 chars/token).
 * Carries the tail of one chunk into the head of the next to preserve
 * context that spans chunk boundaries.
 * Applied to both file chunks and canvas page size-limit flushes.
 * Heading boundaries remain clean breaks (no overlap).
 */
const OVERLAP_CHARS = 200;

// ─── Types ───────────────────────────────────────────────────────────────────

/** A single chunk ready for embedding. */
export interface Chunk {
  /** Source type: 'page_block' for canvas pages, 'file_chunk' for workspace files. */
  sourceType: 'page_block' | 'file_chunk';
  /** Source identifier: page UUID or workspace-relative file path. */
  sourceId: string;
  /** Zero-based position within the source. */
  chunkIndex: number;
  /** The raw text content of this chunk. */
  text: string;
  /** Structural context: "[Page: Title | Section: Heading]" */
  contextPrefix: string;
  /** SHA-256 hash of the text content for change detection. */
  contentHash: string;
  /** Nested heading breadcrumb for this chunk, if one exists. */
  headingPath?: string;
  /** Immediate structural parent breadcrumb for this chunk, if one exists. */
  parentHeadingPath?: string;
  /** Coarse structural role used by later retrieval/ranking passes. */
  structuralRole?: string;
}

// ─── TipTap AST Types (minimal) ──────────────────────────────────────────────

interface TipTapNode {
  type: string;
  content?: TipTapNode[];
  text?: string;
  attrs?: Record<string, unknown>;
}

interface TipTapDoc {
  type: 'doc';
  content: TipTapNode[];
}

// ─── ChunkingService ─────────────────────────────────────────────────────────

/**
 * Content chunking service for RAG indexing.
 *
 * Splits canvas pages (TipTap JSON) and text files into chunks
 * suitable for embedding with nomic-embed-text.
 */
export class ChunkingService extends Disposable implements IChunkingService {

  // ── Canvas Page Chunking ──

  /**
   * Chunk a canvas page by its TipTap JSON content.
   * Blocks are the natural chunk boundaries.
   *
   * @param pageId — page UUID
   * @param pageTitle — page title for context prefix
   * @param contentJson — raw content JSON string from pages.content column
   * @returns array of chunks
   */
  async chunkPage(pageId: string, pageTitle: string, contentJson: string): Promise<Chunk[]> {
    const doc = this._parseTipTapContent(contentJson);
    if (!doc || !doc.content || doc.content.length === 0) {
      return [];
    }

    const chunks: Chunk[] = [];
    let currentHeading = '';
    let buffer = '';
    let bufferBlockTypes: string[] = [];

    const flush = async (overlap: boolean = false): Promise<void> => {
      const trimmed = buffer.trim();
      if (trimmed.length < MIN_CHUNK_CHARS && chunks.length > 0) {
        // Merge tiny trailing buffer into previous chunk
        const prev = chunks[chunks.length - 1];
        prev.text += '\n' + trimmed;
        prev.contentHash = await hashText(prev.text);
        buffer = '';
        bufferBlockTypes = [];
        return;
      }
      if (!trimmed) {
        buffer = '';
        bufferBlockTypes = [];
        return;
      }

      const prefix = buildContextPrefix(pageTitle, currentHeading, bufferBlockTypes[0]);
      chunks.push({
        sourceType: 'page_block',
        sourceId: pageId,
        chunkIndex: chunks.length,
        text: trimmed,
        contextPrefix: prefix,
        contentHash: await hashText(trimmed),
        headingPath: currentHeading || undefined,
        structuralRole: normalizeStructuralRole(bufferBlockTypes[0]),
      });

      // Carry overlap on size-limit flushes (same as file chunks).
      // Heading boundaries remain clean breaks — overlap=false there.
      if (overlap && trimmed.length > OVERLAP_CHARS) {
        buffer = trimmed.slice(-OVERLAP_CHARS);
      } else {
        buffer = '';
      }
      bufferBlockTypes = [];
    };

    for (const block of doc.content) {
      const text = extractTextFromBlock(block);
      if (!text.trim()) { continue; }

      // Headings start new chunks — clean break, no overlap
      if (block.type === 'heading') {
        await flush(false);
        currentHeading = text.trim();
      }

      buffer += (buffer ? '\n' : '') + text;
      bufferBlockTypes.push(block.type);

      // Flush if buffer exceeds target size — carry overlap
      if (buffer.length > MAX_CHUNK_CHARS) {
        await flush(true);
      }
    }

    // Flush remaining buffer — no overlap needed for last chunk
    await flush(false);

    return chunks;
  }

  // ── File Chunking ──

  /**
   * Chunk a text file by headings and paragraphs.
   *
   * @param filePath — workspace-relative file path
   * @param content — file text content
   * @param language — optional language hint (e.g., 'markdown', 'typescript')
   * @returns array of chunks
   */
  async chunkFile(filePath: string, content: string, language?: string): Promise<Chunk[]> {
    if (!content.trim()) { return []; }

    const isMarkdown = language === 'markdown' ||
      filePath.endsWith('.md') ||
      filePath.endsWith('.mdx');

    if (isMarkdown) {
      return this._chunkMarkdown(filePath, content);
    }

    return this._chunkPlainText(filePath, content, language);
  }

  // ── Markdown Splitting ──

  private async _chunkMarkdown(filePath: string, content: string): Promise<Chunk[]> {
    const lines = content.split('\n');
    const chunks: Chunk[] = [];
    let buffer = '';
    let activeStructuralRole: string | undefined;

    // D.3: Heading stack for structural breadcrumbs.
    // Each entry: { level: 1-6, text: "heading text" }
    const headingStack: { level: number; text: string }[] = [];

    /** Build a breadcrumb string from the heading stack. */
    const headingBreadcrumb = (): string => {
      if (headingStack.length === 0) return '';
      return headingStack.map(h => h.text).join(' > ');
    };

    const flush = async (overlap: boolean = false): Promise<void> => {
      const trimmed = buffer.trim();
      if (!trimmed) {
        buffer = '';
        return;
      }

      // Merge tiny chunks into previous
      if (trimmed.length < MIN_CHUNK_CHARS && chunks.length > 0) {
        const prev = chunks[chunks.length - 1];
        prev.text += '\n\n' + trimmed;
        prev.contentHash = await hashText(prev.text);
        buffer = '';
        return;
      }

      const prefix = buildContextPrefix(filePath, headingBreadcrumb());
      const currentHeadingPath = headingBreadcrumb() || undefined;
      const parentHeadingPath = headingStack.length > 1
        ? headingStack.slice(0, -1).map(h => h.text).join(' > ')
        : undefined;
      chunks.push({
        sourceType: 'file_chunk',
        sourceId: filePath,
        chunkIndex: chunks.length,
        text: trimmed,
        contextPrefix: prefix,
        contentHash: await hashText(trimmed),
        headingPath: currentHeadingPath,
        parentHeadingPath,
        structuralRole: activeStructuralRole ?? 'section',
      });

      // Carry tail of flushed text into next chunk for overlap
      // Only when flushing due to size limit, not at heading boundaries
      if (overlap && trimmed.length > OVERLAP_CHARS) {
        buffer = trimmed.slice(-OVERLAP_CHARS);
      } else {
        buffer = '';
      }
      activeStructuralRole = undefined;
    };

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      // ── D.1: Detect Markdown table blocks (lines starting with |) ──
      if (line.trimStart().startsWith('|')) {
        // Flush any accumulated text before the table
        await flush(false);

        // Collect the entire table block
        const tableLines: string[] = [];
        while (i < lines.length && lines[i].trimStart().startsWith('|')) {
          tableLines.push(lines[i]);
          i++;
        }

        const tableText = tableLines.join('\n');
        const tableHeader = tableLines.length >= 2
          ? tableLines[0] + '\n' + tableLines[1] // header row + separator
          : tableLines[0] ?? '';

        if (tableText.length <= MAX_STRUCTURAL_BLOCK_CHARS) {
          // Table fits within 2× max — keep it as a single chunk
          buffer = tableText;
          activeStructuralRole = 'table';
          await flush(false);
        } else {
          // Table exceeds 2× max — split at row boundaries, prefix with header
          let rowBuffer = tableHeader;
          for (let r = 2; r < tableLines.length; r++) {
            const nextRow = tableLines[r];
            if ((rowBuffer + '\n' + nextRow).length > MAX_CHUNK_CHARS && rowBuffer.trim()) {
              buffer = rowBuffer;
              activeStructuralRole = 'table';
              await flush(false);
              // Start new chunk with header prefix for context
              rowBuffer = tableHeader + '\n' + nextRow;
            } else {
              rowBuffer += '\n' + nextRow;
            }
          }
          if (rowBuffer.trim()) {
            buffer = rowBuffer;
            activeStructuralRole = 'table';
            await flush(false);
          }
        }
        continue;
      }

      // ── D.2: Detect fenced code blocks (```...```) ──
      const fenceMatch = line.match(/^(`{3,})(.*)/);
      if (fenceMatch) {
        // Flush any accumulated text before the code block
        await flush(false);

        const fenceMarker = fenceMatch[1]; // e.g. ``` or ````
        // langTag is preserved in openFence line, no need to extract separately
        const openFence = line;
        const codeLines: string[] = [openFence];
        i++;

        // Collect until closing fence
        while (i < lines.length) {
          codeLines.push(lines[i]);
          if (lines[i].startsWith(fenceMarker) && lines[i].trim() === fenceMarker) {
            i++;
            break;
          }
          i++;
        }

        const codeText = codeLines.join('\n');

        if (codeText.length <= MAX_STRUCTURAL_BLOCK_CHARS) {
          // Code block fits within 2× max — keep as single chunk
          buffer = codeText;
          activeStructuralRole = 'code';
          await flush(false);
        } else {
          // Code block exceeds 2× max — split at blank lines within the block
          const closeFence = codeLines[codeLines.length - 1]?.startsWith(fenceMarker)
            ? codeLines.pop()! : fenceMarker;
          const bodyLines = codeLines.slice(1); // skip opening fence

          let codeBuffer = openFence; // start each chunk with the opening fence
          for (const codeLine of bodyLines) {
            const candidate = codeBuffer + '\n' + codeLine;
            if (candidate.length > MAX_CHUNK_CHARS && codeBuffer.length > openFence.length) {
              // Close this chunk with fence marker
              buffer = codeBuffer + '\n' + closeFence;
              activeStructuralRole = 'code';
              await flush(false);
              // Start new chunk with opening fence (preserve language tag)
              codeBuffer = openFence + '\n' + codeLine;
            } else {
              codeBuffer = candidate;
            }
          }
          // Flush remaining code with close fence
          if (codeBuffer.length > openFence.length) {
            buffer = codeBuffer + '\n' + closeFence;
            activeStructuralRole = 'code';
            await flush(false);
          }
        }
        continue;
      }

      // Detect markdown headings (# through ######) — D.3: maintain heading stack
      const headingMatch = line.match(/^(#{1,6})\s+(.+)/);
      if (headingMatch) {
        await flush(false); // heading = clean break, no overlap
        const level = headingMatch[1].length;
        const text = headingMatch[2].trim();

        // Pop any headings at same or deeper level
        while (headingStack.length > 0 && headingStack[headingStack.length - 1].level >= level) {
          headingStack.pop();
        }
        headingStack.push({ level, text });
      }

      buffer += (buffer ? '\n' : '') + line;
  activeStructuralRole ??= 'section';
      i++;

      if (buffer.length > MAX_CHUNK_CHARS) {
        await flush(true); // size limit = carry overlap
      }
    }

    await flush(false); // final flush — no overlap needed
    return chunks;
  }

  // ── Plain Text / Code Splitting ──

  private async _chunkPlainText(
    filePath: string,
    content: string,
    language?: string,
  ): Promise<Chunk[]> {
    const lines = content.split('\n');
    const chunks: Chunk[] = [];
    let buffer = '';

    const flush = async (overlap: boolean = false): Promise<void> => {
      const trimmed = buffer.trim();
      if (!trimmed) {
        buffer = '';
        return;
      }

      const prefix = buildContextPrefix(filePath, undefined, language);
      chunks.push({
        sourceType: 'file_chunk',
        sourceId: filePath,
        chunkIndex: chunks.length,
        text: trimmed,
        contextPrefix: prefix,
        contentHash: await hashText(trimmed),
        structuralRole: 'body',
      });

      // Carry tail of flushed text into next chunk for overlap
      if (overlap && trimmed.length > OVERLAP_CHARS) {
        buffer = trimmed.slice(-OVERLAP_CHARS);
      } else {
        buffer = '';
      }
    };

    for (const line of lines) {
      buffer += (buffer ? '\n' : '') + line;

      if (buffer.length > MAX_CHUNK_CHARS) {
        // Try to break at a blank line for cleaner chunks
        const lastBlank = buffer.lastIndexOf('\n\n');
        if (lastBlank > MIN_CHUNK_CHARS) {
          const toFlush = buffer.slice(0, lastBlank);
          const remainder = buffer.slice(lastBlank + 2);
          const prefix = buildContextPrefix(filePath, undefined, language);
          const flushedText = toFlush.trim();
          chunks.push({
            sourceType: 'file_chunk',
            sourceId: filePath,
            chunkIndex: chunks.length,
            text: flushedText,
            contextPrefix: prefix,
            contentHash: await hashText(flushedText),
          });
          // Carry overlap from flushed text into the remainder
          if (flushedText.length > OVERLAP_CHARS) {
            buffer = flushedText.slice(-OVERLAP_CHARS) + '\n' + remainder;
          } else {
            buffer = remainder;
          }
        } else {
          await flush(true); // size limit = carry overlap
        }
      }
    }

    await flush(false); // final flush — no overlap needed
    return chunks;
  }

  // ── TipTap Parsing ──

  /**
   * Parse content JSON, handling both envelope format and raw doc format.
   */
  private _parseTipTapContent(contentJson: string): TipTapDoc | null {
    if (!contentJson) { return null; }

    try {
      const parsed = JSON.parse(contentJson);
      if (!parsed || typeof parsed !== 'object') { return null; }

      // Handle schema-envelope format: { schemaVersion, doc: { type: "doc", content: [...] } }
      if (parsed.doc && typeof parsed.doc === 'object' && parsed.doc.type === 'doc') {
        return parsed.doc as TipTapDoc;
      }

      // Handle raw doc format: { type: "doc", content: [...] }
      if (parsed.type === 'doc' && Array.isArray(parsed.content)) {
        return parsed as TipTapDoc;
      }

      return null;
    } catch {
      return null;
    }
  }
}

// ─── Helpers (module-level) ──────────────────────────────────────────────────

/**
 * Build a structural context prefix for a chunk.
 * Follows the Anthropic Contextual Retrieval pattern using free
 * structural metadata instead of LLM-generated context.
 *
 * @param source — page title or file path
 * @param section — nearest heading (if any)
 * @param typeOrLang — block type or file language
 * @returns prefix string like '[Page: "Title" | Section: "Heading"]'
 */
function buildContextPrefix(
  source: string,
  section?: string,
  typeOrLang?: string,
): string {
  const parts = [`Source: "${source}"`];
  if (section) { parts.push(`Section: "${section}"`); }
  if (typeOrLang && typeOrLang !== 'paragraph' && typeOrLang !== 'text') {
    parts.push(`Type: ${typeOrLang}`);
  }
  return `[${parts.join(' | ')}]`;
}

function normalizeStructuralRole(type?: string): string | undefined {
  if (!type) { return undefined; }
  switch (type) {
    case 'table':
    case 'tableRow':
    case 'tableCell':
      return 'table';
    case 'codeBlock':
      return 'code';
    case 'heading':
      return 'section';
    case 'bulletList':
    case 'orderedList':
    case 'listItem':
      return 'list';
    default:
      return 'body';
  }
}

/**
 * Recursively extract plain text from a TipTap block node.
 * Handles nested structures: lists, blockquotes, tables, etc.
 */
function extractTextFromBlock(node: TipTapNode): string {
  // Leaf text node
  if (node.type === 'text' && typeof node.text === 'string') {
    return node.text;
  }
  if (node.type === 'hardBreak') {
    return '\n';
  }

  // Atom blocks with no text content
  if (node.type === 'image' || node.type === 'horizontalRule' ||
      node.type === 'pageBlock' || node.type === 'databaseInline' ||
      node.type === 'bookmark') {
    return '';
  }

  // A tool's block: the line its running tool says it reads as (none while it is off)
  if (node.type === 'toolBlock') {
    return toolBlockReadable(node.attrs?.['blockType'], node.attrs?.['config']);
  }
  // A tool's piece inside a line: what its running tool says it reads as.
  if (node.type === 'toolInline') return toolInlineReadable(node.attrs?.['inlineType'], node.attrs?.['config']);

  // Math blocks — extract LaTeX
  if ((node.type === 'mathBlock' || node.type === 'inlineMath') && node.attrs?.['latex']) {
    return `${String(node.attrs['latex'])}${node.attrs['values'] ? ` where ${String(node.attrs['values'])}` : ''}`;
  }

  // Code blocks — prepend language tag
  if (node.type === 'codeBlock') {
    const lang = node.attrs?.['language'] || '';
    const code = (node.content || []).map(extractTextFromBlock).join('');
    return lang ? `\`\`\`${lang}\n${code}\n\`\`\`` : code;
  }

  // Recursive: collect text from children
  if (!node.content || !Array.isArray(node.content)) {
    return '';
  }

  // A line's pieces run together (a word split by formatting, "Para" +
  // bold "llx", stays "Parallx"); blocks go on their own lines.  This used
  // to look at the node's own type, so a paragraph's pieces were split by
  // newlines and the index held "Para" and "llx".
  const inlineChildren = node.content.some((c) => isInlineType(c.type));
  return node.content.map(extractTextFromBlock).join(inlineChildren ? '' : '\n');
}

/** Whether a TipTap node type is inline (text-level). */
function isInlineType(type: string): boolean {
  return type === 'text' || type === 'inlineMath' || type === 'toolInline';
}

/**
 * Compute SHA-256 hash of text content using SubtleCrypto.
 * Returns hex string.
 */
async function hashText(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export { buildContextPrefix, extractTextFromBlock, hashText };
