// readerPolicy.ts — what the indexer asks of the document reader.
//
// Two rules, both about work done in the background:
//
// 1. A document read by the basic readers before the document reader was set
//    up is read again, once, now that it is: its tables, headings and layout
//    were lost the first time. A document the reader already tried and could
//    not read is left alone, or it would be tried again on every pass; it
//    gets one more try when the reader has been updated since (an older one
//    may have crashed on it).
//
// 2. Pictures are not read in the background. A workspace can hold a photo
//    library, and reading every photo for text would run the processor for
//    hours to find nothing. A picture of a page is read when it is asked for
//    (opened, quoted, handed to the chat).

import type { IDatabaseService } from './serviceTypes.js';

/** What the index remembers about one source (vectorStoreService's IndexingMeta, the part used here). */
export interface IIndexedSourceInfo {
  readonly sourceType: string;
  readonly sourceId: string;
  readonly extractionPipeline?: string | null;
  readonly extractionFallback?: number | boolean | null;
  /** When it was indexed: SQLite's UTC text, which names no zone. */
  readonly indexedAt?: string | null;
}

/**
 * Files to read again although they have not changed: read by the basic
 * readers and never yet tried with the document reader, or tried with an
 * older one than this (`readerSince`, ISO: when this one became ready).
 */
export function sourcesToRereadWithReader(sources: readonly IIndexedSourceInfo[], readerAvailable: boolean, readerSince?: string | null): Set<string> {
  const out = new Set<string>();
  if (!readerAvailable) return out;
  const since = readerSince ? Date.parse(readerSince) : NaN;
  const triedBefore = (s: IIndexedSourceInfo): boolean => !!s.indexedAt && Date.parse(`${s.indexedAt.replace(' ', 'T').replace(/Z$/, '')}Z`) < since;
  for (const s of sources) {
    if (s.sourceType === 'file_chunk' && s.extractionPipeline === 'legacy' && (!s.extractionFallback || triedBefore(s))) out.add(s.sourceId);
  }
  return out;
}

/** A document read again that gave the same text: note when and by which reader, so it is not tried on every pass. */
export async function markReadAgain(db: Pick<IDatabaseService, 'run'>, sourceId: string, pipeline: string, fallback: boolean): Promise<void> {
  await db.run(
    `UPDATE indexing_metadata SET indexed_at = datetime('now'), extraction_pipeline = ?, extraction_fallback = ?
     WHERE source_type = 'file_chunk' AND source_id = ?`,
    [pipeline, fallback ? 1 : 0, sourceId],
  );
}

const PICTURE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.tiff', '.tif', '.webp', '.heic', '.heif', '.avif']);

/** Is `path` a picture, by its name? */
export function isPicturePath(path: string): boolean {
  const dot = path.lastIndexOf('.');
  return dot >= 0 && PICTURE_EXTENSIONS.has(path.slice(dot).toLowerCase());
}

/** Does background indexing leave this file to be read on request? */
export function isReadOnRequestOnly(path: string): boolean {
  return isPicturePath(path);
}
