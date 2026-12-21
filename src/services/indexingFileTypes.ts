// indexingFileTypes.ts — which files the knowledge index reads, and how big.
//
// The index reads text files as they are, documents through the document
// reader, pictures through OCR, and a running tool's own file type as the
// tool says it reads (fileTextReaders.ts). Kept apart from the pipeline so
// the list is one short page.

import { hasFileTextReader, wasFileTextReaderExtension } from './fileTextReaders.js';

/** File extensions supported for text indexing. */
const INDEXABLE_EXTENSIONS = new Set([
  '.md', '.txt', '.ts', '.tsx', '.js', '.jsx', '.json', '.jsonl',
  '.py', '.css', '.scss', '.html', '.htm', '.xml', '.yaml', '.yml',
  '.toml', '.ini', '.cfg', '.conf', '.sh', '.bash', '.zsh',
  '.rs', '.go', '.java', '.kt', '.swift', '.c', '.cpp', '.h', '.hpp',
  '.rb', '.lua', '.sql', '.graphql', '.gql', '.env', '.gitignore',
  '.dockerfile', '.csv', '.mdx', '.svelte', '.vue',
]);

/**
 * File extensions for rich/binary document formats that require extraction.
 * These are handled via IFileService.readDocumentText() which calls the
 * Electron main process extractor (pdf-parse, xlsx, mammoth).
 */
const RICH_DOCUMENT_EXTENSIONS = new Set([
  '.pdf',
  '.xlsx', '.xls', '.xlsm', '.xlsb', '.ods', '.numbers',
  '.docx',
  '.pptx',  // PowerPoint support via Docling
  '.ppt',   // legacy PowerPoint
  '.epub',  // e-books via Docling
]);

/**
 * Image extensions that can be indexed via Docling OCR.
 */
const IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.tiff', '.tif', '.bmp', '.webp',
]);

/** Max file size to index (256 KB). Larger files are skipped. */
const MAX_FILE_SIZE = 256 * 1024;

/**
 * Max file size for rich documents (100 MB). PDFs/Office docs can be larger.
 *
 * ⚠️ DUPLICATED CONSTANT — keep in sync with `MAX_RICH_DOC_SIZE` in
 * `electron/documentExtractor.cjs`. The renderer-side cap (here) filters the
 * directory walk; the main-process cap is enforced by the extractor before
 * pdf-parse / mammoth / xlsx run. If they diverge, the lower of the two wins
 * and rich-doc indexing silently skips files in the gap.
 * TODO: consolidate to a single source — see `project_indexing_size_caps`.
 */
const MAX_RICH_DOC_SIZE = 100 * 1024 * 1024;

/** A type the index reads without any tool. */
function isCoreIndexedExtension(ext: string): boolean {
  return INDEXABLE_EXTENSIONS.has(ext) || RICH_DOCUMENT_EXTENSIONS.has(ext) || IMAGE_EXTENSIONS.has(ext);
}

/**
 * A type whose files only a tool's reader may put in the index: one a tool
 * has read at some time since the app started, and the core does not read
 * itself. With its reader gone such a file is left out, never indexed as its
 * bytes (a reindex already waiting when the tool was turned off).
 */
function isToolOnlyExtension(ext: string): boolean {
  return !isCoreIndexedExtension(ext) && wasFileTextReaderExtension(ext);
}

/** A type a running tool reads as text. A type the core reads itself stays the core's, whatever a tool registers. */
function isToolReadExtension(ext: string): boolean {
  return !isCoreIndexedExtension(ext) && hasFileTextReader(ext);
}

/** Extract file extension including the dot, e.g. '.ts'. */
function getExtension(filePath: string): string | null {
  const lastDot = filePath.lastIndexOf('.');
  const lastSlash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  if (lastDot <= lastSlash || lastDot === filePath.length - 1) { return null; }
  return filePath.slice(lastDot).toLowerCase();
}

/** Map file extension to a language name for the chunking service. */
function extToLanguage(ext: string): string | undefined {
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    py: 'python', rs: 'rust', go: 'go', java: 'java', kt: 'kotlin',
    swift: 'swift', c: 'c', cpp: 'cpp', h: 'c', hpp: 'cpp',
    rb: 'ruby', lua: 'lua', sql: 'sql', css: 'css', scss: 'scss',
    html: 'html', htm: 'html', xml: 'xml', json: 'json',
    yaml: 'yaml', yml: 'yaml', toml: 'toml', md: 'markdown',
    mdx: 'markdown', sh: 'shell', bash: 'shell', zsh: 'shell',
    graphql: 'graphql', gql: 'graphql', svelte: 'svelte', vue: 'vue',
  };
  return map[ext];
}

export { getExtension, extToLanguage, isToolReadExtension, isToolOnlyExtension, INDEXABLE_EXTENSIONS, RICH_DOCUMENT_EXTENSIONS, IMAGE_EXTENSIONS, MAX_FILE_SIZE, MAX_RICH_DOC_SIZE };
