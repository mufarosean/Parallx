// vectorStoreService.ts — IVectorStoreService implementation
//
// Manages the vec_embeddings (sqlite-vec vec0) and fts_chunks (FTS5) tables.
// Provides upsert, delete, and dual-index search (vector + keyword).
// All database operations go through DatabaseService IPC to the main process.
//
// Key design decisions:
//   - Embeddings stored as BLOB (Float32Array binary) in vec0 table
//   - FTS5 mirrors vec_embeddings for keyword/BM25 retrieval
//   - Dual writes: every upsert writes to BOTH vec_embeddings AND fts_chunks
//   - indexing_metadata table tracks content hashes for incremental re-indexing
//   - Reciprocal Rank Fusion merges vector + keyword results
//
// References:
//   - docs/archive/milestones/Parallx_Milestone_10.md DR-3 (sqlite-vec), DR-4 (FTS5), DR-5 (RRF)

import { Disposable } from '../platform/lifecycle.js';
import { VectorRow, toBoolean, float32ArrayToBuffer, normalizeVectorInPlace, sanitizeFts5Query, reciprocalRankFusion, DEFAULT_MIN_RELEVANCE } from './vectorStoreHelpers.js';
import { Emitter } from '../platform/events.js';
import type { Event } from '../platform/events.js';
import type { IDatabaseService, IVectorStoreService } from './serviceTypes.js';
import type { Chunk } from './chunkingService.js';

// ─── Constants ───────────────────────────────────────────────────────────────

/** Smoothing constant for Reciprocal Rank Fusion (Cormack et al., 2009). */
const RRF_K = 60;

/** Default number of candidates to retrieve from each index before fusion.
 * Increased from 20 to 40 to provide a larger candidate pool for RRF fusion
 * and LLM re-ranking (Anthropic recommends top-150 → rerank → top-20).
 */
const DEFAULT_CANDIDATE_K = 40;

/** Default final top-K after fusion. */
const DEFAULT_TOP_K = 10;

/** A row's cosine similarity to the query; sqlite-vec's cosine distance is 1 - similarity. A row without one counts as unrelated. */
function similarityOf(row: VectorRow): number {
  return typeof row.distance === 'number' ? 1 - row.distance : 0;
}

// ─── Types ───────────────────────────────────────────────────────────────────

/** A chunk with its embedding vector, ready for storage. */
export interface EmbeddedChunk extends Chunk {
  embedding: number[];
}

export type RetrievalExtractionPipeline = 'canvas' | 'docling' | 'docling-ocr' | 'legacy' | 'text';

export interface SourceIndexMetadata {
  documentKind?: string;
  extractionPipeline?: RetrievalExtractionPipeline;
  extractionFallback?: boolean;
  classificationConfidence?: number;
  classificationReason?: string;
}

/** A single search result from the vector store. */
export interface SearchResult {
  /** Auto-assigned rowid from vec_embeddings. */
  rowid: number;
  /** Source type: 'page_block' or 'file_chunk'. */
  sourceType: string;
  /** Source identifier (page UUID or file path). */
  sourceId: string;
  /** Chunk position within the source. */
  chunkIndex: number;
  /** Original chunk text. */
  chunkText: string;
  /** Structural context prefix. */
  contextPrefix: string;
  /** Fused rank score (higher = ranked higher); orders the results, means nothing on its own. */
  score: number;
  /** Cosine similarity of the chunk to the query, 0 to 1: how relevant it is. */
  similarity?: number;
  /** Which retrieval methods contributed to this result. */
  sources: string[];
  /** Nested heading breadcrumb for this chunk, if one exists. */
  headingPath?: string;
  /** Immediate structural parent breadcrumb for this chunk, if one exists. */
  parentHeadingPath?: string;
  /** Coarse structural role used by later retrieval/ranking passes. */
  structuralRole?: string;
  /** Source-level retrieval metadata persisted during indexing. */
  documentKind?: string;
  extractionPipeline?: RetrievalExtractionPipeline;
  extractionFallback?: boolean;
  classificationConfidence?: number;
  classificationReason?: string;
}

/** Options for search queries. */
export interface SearchOptions {
  /** Max results to return after fusion (default: 10). */
  topK?: number;
  /** Filter by source type ('page_block', 'file_chunk'). */
  sourceFilter?: string;
  /** Restrict search to an explicit set of source IDs (workspace-relative file paths or page IDs). */
  sourceIds?: string[];
  /** Restrict search to sources whose source_id starts with one of these prefixes (scope filtering). */
  pathPrefixes?: string[];
  /** Least cosine similarity a chunk needs to be returned (default: the store's relevance floor). */
  minRelevance?: number;
  /** Whether to include keyword (FTS5 BM25) search. */
  includeKeyword?: boolean;
}

export interface KeywordSearchTrace {
  query: string;
  finalResultCount: number;
}

export interface HybridSearchTrace {
  queryText: string;
  topK: number;
  candidateK: number;
  sourceFilter?: string;
  sourceIds?: string[];
  pathPrefixes?: string[];
  includeKeyword: boolean;
  /** The relevance floor applied, and the best similarity seen before it (to tune the floor by). */
  minRelevance: number;
  bestSimilarity?: number;
  /** Candidates dropped for being less similar than the floor. */
  belowFloorCount: number;
  vectorResultCount: number;
  keywordResultCount: number;
  fusedResultCount: number;
  finalResultCount: number;
  keywordTrace?: KeywordSearchTrace;
}

interface StructuralCompanionRow {
  rowid: number;
  source_type: string;
  source_id: string;
  chunk_index: number;
  chunk_text: string;
  context_prefix: string;
  heading_path?: string;
  parent_heading_path?: string;
  structural_role?: string;
  document_kind?: string;
  extraction_pipeline?: RetrievalExtractionPipeline;
  extraction_fallback?: number | boolean;
  classification_confidence?: number;
  classification_reason?: string;
}

/** Indexing metadata for a source (page or file). */
export interface IndexingMeta {
  sourceType: string;
  sourceId: string;
  contentHash: string;
  chunkCount: number;
  indexedAt: string;
  /** Brief content summary (first ~200 chars of extracted text). */
  summary?: string;
  documentKind?: string;
  extractionPipeline?: RetrievalExtractionPipeline;
  extractionFallback?: boolean;
  classificationConfidence?: number;
  classificationReason?: string;
}

export interface SourceCentroid {
  sourceType: string;
  sourceId: string;
  vector: number[];
  chunkCount: number;
}

/** Statistics about the vector store. */
export interface VectorStoreStats {
  totalChunks: number;
  totalSources: number;
  bySourceType: Record<string, number>;
  /** Number of distinct sources (pages/files) per source_type. */
  sourceCountByType: Record<string, number>;
}

// ─── VectorStoreService ──────────────────────────────────────────────────────

/**
 * Service managing the dual vector + keyword index.
 *
 * Wraps the vec_embeddings (sqlite-vec vec0) and fts_chunks (FTS5) tables,
 * providing upsert, delete, search, and hybrid retrieval with RRF fusion.
 */
export class VectorStoreService extends Disposable implements IVectorStoreService {

  private readonly _db: IDatabaseService;
  private _lastSearchTrace: HybridSearchTrace | undefined;
  private _minRelevance: () => number = () => DEFAULT_MIN_RELEVANCE;

  // ── Events ──

  private readonly _onDidUpdateIndex = this._register(new Emitter<{ sourceId: string; chunkCount: number }>());
  readonly onDidUpdateIndex: Event<{ sourceId: string; chunkCount: number }> = this._onDidUpdateIndex.event;

  constructor(databaseService: IDatabaseService) {
    super();
    this._db = databaseService;
  }

  /** Where the relevance floor comes from (AI Settings, retrieval.minRelevance); every search uses it. */
  setMinRelevance(get: () => number): void {
    this._minRelevance = get;
  }

  // ── Upsert ──

  /**
   * Upsert embedded chunks for a source (page or file).
   * Deletes all existing chunks for the source, then inserts new ones.
   * Writes to both vec_embeddings and fts_chunks atomically.
   *
   * @param sourceType — 'page_block' or 'file_chunk'
   * @param sourceId — page UUID or file path
   * @param chunks — chunks with embeddings to store
   * @param contentHash — hash of the full source content
   * @param summary — optional brief content summary for the workspace digest
   */
  async upsert(
    sourceType: string,
    sourceId: string,
    chunks: EmbeddedChunk[],
    contentHash: string,
    summary?: string,
    sourceMetadata?: SourceIndexMetadata,
  ): Promise<void> {
    const operations = await this._buildUpsertOps(
      sourceType, sourceId, chunks, contentHash, summary, sourceMetadata,
    );
    await this._db.runTransaction(operations);
    this._onDidUpdateIndex.fire({ sourceId, chunkCount: chunks.length });
  }

  /**
   * batch multiple source upserts into ONE `runTransaction` IPC.
   *
   * The `$lastRowId` sentinel is per-op (resolved against the most-recent
   * INSERT's rowid), so concatenating ops across sources stays correct as
   * long as each source's vec_embeddings INSERT immediately precedes its
   * chunk_metadata + fts_chunks INSERTs (which `_buildUpsertOps` guarantees).
   *
   * Acceptance contract from M60 §6 B4: ≥10× IPC reduction at the existing
   * BATCH_SIZE under bulk indexing.
   */
  async upsertMany(
    records: ReadonlyArray<{
      sourceType: string;
      sourceId: string;
      chunks: EmbeddedChunk[];
      contentHash: string;
      summary?: string;
      sourceMetadata?: SourceIndexMetadata;
    }>,
  ): Promise<void> {
    if (records.length === 0) { return; }
    const allOps: { type: 'run'; sql: string; params?: unknown[] }[] = [];
    for (const r of records) {
      const ops = await this._buildUpsertOps(
        r.sourceType, r.sourceId, r.chunks, r.contentHash, r.summary, r.sourceMetadata,
      );
      allOps.push(...ops);
    }
    await this._db.runTransaction(allOps);
    for (const r of records) {
      this._onDidUpdateIndex.fire({ sourceId: r.sourceId, chunkCount: r.chunks.length });
    }
  }

  /**
   * Build the operation list for a single source upsert.
   * Shared between `upsert` (one source) and `upsertMany` (N sources).
   */
  private async _buildUpsertOps(
    sourceType: string,
    sourceId: string,
    chunks: EmbeddedChunk[],
    contentHash: string,
    summary?: string,
    sourceMetadata?: SourceIndexMetadata,
  ): Promise<{ type: 'run'; sql: string; params?: unknown[] }[]> {
    // Build transaction operations: delete old, insert new
    const operations: { type: 'run'; sql: string; params?: unknown[] }[] = [];

    // 1. Delete existing chunks for this source from both tables
    operations.push({
      type: 'run',
      sql: 'DELETE FROM fts_chunks WHERE source_type = ? AND source_id = ?',
      params: [sourceType, sourceId],
    });
    operations.push({
      type: 'run',
      sql: 'DELETE FROM chunk_metadata WHERE source_type = ? AND source_id = ?',
      params: [sourceType, sourceId],
    });

    // vec0 deletes by rowid only (no WHERE on its auxiliary columns).
    for (const rowid of await this._vectorRowids(sourceType, sourceId)) {
      operations.push({
        type: 'run',
        sql: 'DELETE FROM vec_embeddings WHERE rowid = ?',
        params: [rowid],
      });
    }

    // 2. Insert new chunks
    //    - vec0 auto-generates rowid (explicit rowid rejected by sqlite-vec 0.1.7-alpha.2)
    //    - chunk_index stored as TEXT (vec0 rejects INTEGER aux columns in this build)
    //    - fts_chunks.chunk_id uses '$lastRowId' sentinel, resolved by runTransaction
    //      to the auto-assigned rowid from the preceding vec_embeddings INSERT
    for (const chunk of chunks) {
      // Convert embedding to Float32Array binary for sqlite-vec
      const embeddingBlob = float32ArrayToBuffer(chunk.embedding);

      operations.push({
        type: 'run',
        sql: `INSERT INTO vec_embeddings(embedding, source_type, source_id, chunk_index, chunk_text, context_prefix, content_hash)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [
          embeddingBlob,
          chunk.sourceType,
          chunk.sourceId,
          String(chunk.chunkIndex),
          chunk.text,
          chunk.contextPrefix,
          chunk.contentHash,
        ],
      });

      operations.push({
        type: 'run',
        sql: `INSERT INTO chunk_metadata(chunk_id, source_type, source_id, chunk_index, heading_path, parent_heading_path, structural_role)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [
          '$lastRowId',
          chunk.sourceType,
          chunk.sourceId,
          chunk.chunkIndex,
          chunk.headingPath ?? null,
          chunk.parentHeadingPath ?? null,
          chunk.structuralRole ?? null,
        ],
      });

      // BM25 metadata enrichment: prepend contextPrefix to
      // FTS5 content so keyword search can match on page titles, section
      // headings, and file paths — not just the chunk body text.
      const ftsContent = chunk.contextPrefix
        ? `${chunk.contextPrefix} ${chunk.text}`
        : chunk.text;

      operations.push({
        type: 'run',
        sql: `INSERT INTO fts_chunks(chunk_id, source_type, source_id, content)
              VALUES (?, ?, ?, ?)`,
        params: ['$lastRowId', chunk.sourceType, chunk.sourceId, ftsContent],
      });
    }

    // 3. Upsert indexing metadata (with optional content summary)
    operations.push({
      type: 'run',
      sql: `INSERT OR REPLACE INTO indexing_metadata(
              source_type,
              source_id,
              content_hash,
              chunk_count,
              indexed_at,
              summary,
              document_kind,
              extraction_pipeline,
              extraction_fallback,
              classification_confidence,
              classification_reason
            ) VALUES (?, ?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, ?)`,
      params: [
        sourceType,
        sourceId,
        contentHash,
        chunks.length,
        summary ?? null,
        sourceMetadata?.documentKind ?? null,
        sourceMetadata?.extractionPipeline ?? null,
        sourceMetadata?.extractionFallback ? 1 : 0,
        sourceMetadata?.classificationConfidence ?? null,
        sourceMetadata?.classificationReason ?? null,
      ],
    });

    return operations;
  }

  // ── Delete ──

  /**
   * The vec_embeddings rowids of a source's chunks. chunk_metadata holds
   * each chunk's rowid under an index on (source_type, source_id), so this
   * is a few index reads; a scan of vec_embeddings on its unindexed
   * auxiliary columns (the whole table, per source, per re-index) is kept
   * only for a source indexed before chunk_metadata existed: one that
   * indexing_metadata lists but chunk_metadata does not.
   */
  private async _vectorRowids(sourceType: string, sourceId: string): Promise<number[]> {
    const known = await this._db.all<{ chunk_id: number }>(
      'SELECT chunk_id FROM chunk_metadata WHERE source_type = ? AND source_id = ?',
      [sourceType, sourceId],
    );
    if (known.length > 0) return known.map((r) => r.chunk_id);
    const indexed = await this._db.get<{ source_id: string }>(
      'SELECT source_id FROM indexing_metadata WHERE source_type = ? AND source_id = ?',
      [sourceType, sourceId],
    );
    if (!indexed) return [];
    const rows = await this._db.all<{ rowid: number }>(
      'SELECT rowid FROM vec_embeddings WHERE source_type = ? AND source_id = ?',
      [sourceType, sourceId],
    );
    return rows.map((r) => r.rowid);
  }

  /**
   * Delete all chunks for a source.
   */
  async deleteSource(sourceType: string, sourceId: string): Promise<void> {
    const operations: { type: 'run'; sql: string; params?: unknown[] }[] = [];

    for (const rowid of await this._vectorRowids(sourceType, sourceId)) {
      operations.push({
        type: 'run',
        sql: 'DELETE FROM vec_embeddings WHERE rowid = ?',
        params: [rowid],
      });
    }

    operations.push({
      type: 'run',
      sql: 'DELETE FROM fts_chunks WHERE source_type = ? AND source_id = ?',
      params: [sourceType, sourceId],
    });
    operations.push({
      type: 'run',
      sql: 'DELETE FROM chunk_metadata WHERE source_type = ? AND source_id = ?',
      params: [sourceType, sourceId],
    });
    operations.push({
      type: 'run',
      sql: 'DELETE FROM indexing_metadata WHERE source_type = ? AND source_id = ?',
      params: [sourceType, sourceId],
    });

    if (operations.length > 0) {
      await this._db.runTransaction(operations);
    }
  }

  /**
   * Delete ALL data from vec_embeddings, fts_chunks, and indexing_metadata.
   * Used by the pipeline-version mechanism to force a full re-index.
   */
  async purgeAll(): Promise<void> {
    // vec0 virtual tables don't support unqualified DELETE (no WHERE clause).
    // We must delete row-by-row via rowid.
    const rows = await this._db.all<{ rowid: number }>(
      'SELECT rowid FROM vec_embeddings',
      [],
    );

    const operations: { type: 'run'; sql: string; params?: unknown[] }[] = [];

    for (const row of rows) {
      operations.push({
        type: 'run',
        sql: 'DELETE FROM vec_embeddings WHERE rowid = ?',
        params: [row.rowid],
      });
    }

    operations.push({ type: 'run', sql: 'DELETE FROM fts_chunks' });
    operations.push({ type: 'run', sql: 'DELETE FROM chunk_metadata' });
    operations.push({ type: 'run', sql: 'DELETE FROM indexing_metadata' });

    if (operations.length > 0) {
      await this._db.runTransaction(operations);
    }
  }

  // ── Search ──

  /**
   * Hybrid search: vector similarity + keyword BM25, merged via RRF.
   *
   * @param queryEmbedding — embedding of the user's query (from EmbeddingService.embedQuery)
   * @param queryText — raw query text for FTS5 keyword search
   * @param options — search options
   * @returns fused results sorted by relevance
   */
  async search(
    queryEmbedding: number[],
    queryText: string,
    options: SearchOptions = {},
  ): Promise<SearchResult[]> {
    const topK = options.topK ?? DEFAULT_TOP_K;
    const includeKeyword = options.includeKeyword ?? true;
    const minRelevance = options.minRelevance ?? this._minRelevance();
    const candidateK = DEFAULT_CANDIDATE_K;

    // 1. Vector similarity search
    const vectorRows = await this._vectorSearch(queryEmbedding, candidateK, options.sourceFilter, options.sourceIds, options.pathPrefixes);

    // 2. Keyword search (FTS5 BM25), every query word present
    let keywordRows: VectorRow[] = [];
    let keywordTrace: KeywordSearchTrace | undefined;
    if (includeKeyword && queryText.trim()) {
      const keywordSearch = await this._keywordSearch(queryText, candidateK, options.sourceFilter, options.sourceIds, options.pathPrefixes, queryEmbedding);
      keywordRows = keywordSearch.results;
      keywordTrace = keywordSearch.trace;
    }

    // 3. The relevance floor. Both lists carry each chunk's cosine distance
    //    to the query, so a chunk is kept only when it is about the question,
    //    however it was found. Without a floor every question got the nearest
    //    chunks in the workspace, on-point or not, and "nothing in your
    //    material covers this" could never happen.
    let bestSimilarity: number | undefined;
    let belowFloorCount = 0;
    const relevant = (rows: VectorRow[]): VectorRow[] => rows.filter((r) => {
      const similarity = similarityOf(r);
      if (bestSimilarity === undefined || similarity > bestSimilarity) bestSimilarity = similarity;
      if (similarity >= minRelevance) return true;
      belowFloorCount++;
      return false;
    });
    const vectorResults = relevant(vectorRows);
    const keywordResults = relevant(keywordRows);

    // 4. Reciprocal Rank Fusion orders what is left
    const rankedLists = new Map<string, VectorRow[]>();
    rankedLists.set('vector', vectorResults);
    if (keywordResults.length > 0) {
      rankedLists.set('keyword', keywordResults);
    }

    const finalResults = reciprocalRankFusion(rankedLists, RRF_K, topK);

    this._lastSearchTrace = {
      queryText,
      topK,
      candidateK,
      sourceFilter: options.sourceFilter,
      sourceIds: options.sourceIds ? [...options.sourceIds] : undefined,
      pathPrefixes: options.pathPrefixes ? [...options.pathPrefixes] : undefined,
      includeKeyword,
      minRelevance,
      bestSimilarity,
      belowFloorCount,
      vectorResultCount: vectorResults.length,
      keywordResultCount: keywordResults.length,
      fusedResultCount: finalResults.length,
      finalResultCount: finalResults.length,
      keywordTrace,
    };

    return finalResults;
  }

  getLastSearchTrace(): HybridSearchTrace | undefined {
    return this._lastSearchTrace ? structuredClone(this._lastSearchTrace) : undefined;
  }

  /**
   * Vector-only search (no keyword component).
   * Useful for "find similar" operations.
   */
  async vectorSearch(
    queryEmbedding: number[],
    topK: number = DEFAULT_TOP_K,
    sourceFilter?: string,
  ): Promise<SearchResult[]> {
    const rows = await this._vectorSearch(queryEmbedding, topK, sourceFilter, undefined);
    return rows.map((r) => ({
      rowid: r.rowid,
      sourceType: r.source_type,
      sourceId: r.source_id,
      chunkIndex: Number(r.chunk_index),
      chunkText: r.chunk_text,
      contextPrefix: r.context_prefix,
      score: 1 - ((r.distance ?? 0) / 2), // Cosine similarity 0–1 (sqlite-vec distance is 0–2)
      sources: ['vector'],
      headingPath: r.heading_path,
      parentHeadingPath: r.parent_heading_path,
      structuralRole: r.structural_role,
      documentKind: r.document_kind,
      extractionPipeline: r.extraction_pipeline,
      extractionFallback: toBoolean(r.extraction_fallback),
      classificationConfidence: r.classification_confidence,
      classificationReason: r.classification_reason,
    }));
  }

  // ── Indexing Metadata ──

  /**
   * Get the stored content hash for a source (for incremental re-indexing).
   * Returns null if the source has not been indexed.
   */
  async getContentHash(sourceType: string, sourceId: string): Promise<string | null> {
    const row = await this._db.get<{ content_hash: string }>(
      'SELECT content_hash FROM indexing_metadata WHERE source_type = ? AND source_id = ?',
      [sourceType, sourceId],
    );
    return row?.content_hash ?? null;
  }

  async markReadAgain(sourceId: string, pipeline: string, fallback: boolean): Promise<void> {
    await this._db.runTransaction([{ type: 'run', sql: "UPDATE indexing_metadata SET indexed_at = datetime('now'), extraction_pipeline = ?, extraction_fallback = ? WHERE source_type = 'file_chunk' AND source_id = ?", params: [pipeline, fallback ? 1 : 0, sourceId] }]);
  }

  /**
   * Bulk-fetch indexed_at timestamps for all sources of a given type.
   * Returns a Map of source_id → epoch ms. Used by the indexing pipeline
   * for mtime-based fast skipping (avoids reading + hashing unchanged files).
   */
  async getIndexedAtMap(sourceType: string): Promise<Map<string, number>> {
    const rows = await this._db.all<{ source_id: string; indexed_at: string }>(
      'SELECT source_id, indexed_at FROM indexing_metadata WHERE source_type = ?',
      [sourceType],
    );
    const map = new Map<string, number>();
    for (const row of rows) {
      // indexed_at is SQLite datetime (UTC, no TZ suffix) — append 'Z' for correct parse
      const ms = new Date(row.indexed_at + 'Z').getTime();
      if (!isNaN(ms)) { map.set(row.source_id, ms); }
    }
    return map;
  }

  async getStructuralCompanions(
    anchor: SearchResult,
    options?: { limit?: number },
  ): Promise<SearchResult[]> {
    const limit = Math.max(1, Math.min(4, options?.limit ?? 2));
    const sectionKeys = [
      anchor.headingPath,
      anchor.parentHeadingPath,
    ].filter((value): value is string => typeof value === 'string' && value.length > 0);

    if (sectionKeys.length === 0) {
      return [];
    }

    const placeholders = sectionKeys.map(() => '?').join(', ');
    const rows = await this._db.all<StructuralCompanionRow>(
      `SELECT ve.rowid,
              ve.source_type,
              ve.source_id,
              ve.chunk_index,
              ve.chunk_text,
              ve.context_prefix,
              cm.heading_path,
              cm.parent_heading_path,
              cm.structural_role,
              im.document_kind,
              im.extraction_pipeline,
              im.extraction_fallback,
              im.classification_confidence,
              im.classification_reason
         FROM vec_embeddings ve
         LEFT JOIN chunk_metadata cm ON cm.chunk_id = ve.rowid
         LEFT JOIN indexing_metadata im ON im.source_type = ve.source_type AND im.source_id = ve.source_id
        WHERE ve.source_type = ?
          AND ve.source_id = ?
          AND ve.rowid != ?
          AND (
            cm.heading_path IN (${placeholders})
            OR cm.parent_heading_path IN (${placeholders})
          )
        ORDER BY ABS(CAST(ve.chunk_index AS INTEGER) - ?) ASC,
                 CASE WHEN cm.heading_path = ? THEN 0 ELSE 1 END ASC,
                 CASE WHEN cm.parent_heading_path = ? THEN 0 ELSE 1 END ASC,
                 CAST(ve.chunk_index AS INTEGER) ASC
        LIMIT ?`,
      [
        anchor.sourceType,
        anchor.sourceId,
        anchor.rowid,
        ...sectionKeys,
        ...sectionKeys,
        anchor.chunkIndex,
        anchor.headingPath ?? '',
        anchor.parentHeadingPath ?? '',
        limit,
      ],
    );

    return rows.map((row) => ({
      rowid: row.rowid,
      sourceType: row.source_type,
      sourceId: row.source_id,
      chunkIndex: Number(row.chunk_index),
      chunkText: row.chunk_text,
      contextPrefix: row.context_prefix,
      score: 0,
      sources: ['structure-expand'],
      headingPath: row.heading_path,
      parentHeadingPath: row.parent_heading_path,
      structuralRole: row.structural_role,
      documentKind: row.document_kind,
      extractionPipeline: row.extraction_pipeline,
      extractionFallback: toBoolean(row.extraction_fallback),
      classificationConfidence: row.classification_confidence,
      classificationReason: row.classification_reason,
    }));
  }

  /**
   * Get all indexed sources with their metadata.
   */
  async getIndexedSources(): Promise<IndexingMeta[]> {
    const rows = await this._db.all<IndexingMeta>(
      'SELECT source_type as sourceType, source_id as sourceId, content_hash as contentHash, chunk_count as chunkCount, indexed_at as indexedAt, summary, document_kind as documentKind, extraction_pipeline as extractionPipeline, CAST(extraction_fallback AS INTEGER) as extractionFallback, classification_confidence as classificationConfidence, classification_reason as classificationReason FROM indexing_metadata ORDER BY indexed_at DESC',
    );
    return rows;
  }

  /**
   * Get document summaries for all indexed file sources.
   * Returns a Map of source_id (workspace-relative path) → summary string.
   * Used by the workspace digest to annotate files with content descriptions.
   */
  async getDocumentSummaries(): Promise<Map<string, string>> {
    const rows = await this._db.all<{ source_id: string; summary: string }>(
      `SELECT source_id, summary FROM indexing_metadata WHERE summary IS NOT NULL AND summary != ''`,
    );
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(row.source_id, row.summary);
    }
    return map;
  }

  /**
   * Get aggregate statistics about the vector store.
   */
  async getStats(): Promise<VectorStoreStats> {
    try {
      const total = await this._db.get<{ count: number }>(
        'SELECT COUNT(*) as count FROM indexing_metadata',
      );
      const sources = await this._db.all<{ source_type: string; count: number; chunks: number }>(
        'SELECT source_type, COUNT(*) as count, SUM(chunk_count) as chunks FROM indexing_metadata GROUP BY source_type',
      );

      const bySourceType: Record<string, number> = {};
      const sourceCountByType: Record<string, number> = {};
      let totalChunks = 0;
      for (const s of sources) {
        bySourceType[s.source_type] = s.chunks;
        sourceCountByType[s.source_type] = s.count;
        totalChunks += s.chunks;
      }

      return {
        totalChunks,
        totalSources: total?.count ?? 0,
        bySourceType,
        sourceCountByType,
      };
    } catch {
      return { totalChunks: 0, totalSources: 0, bySourceType: {}, sourceCountByType: {} };
    }
  }

  // ── Embedding Lookup ──

  /**
   * Fetch stored embedding vectors for the given rowids.
   * Used by cosine re-ranking to compute query-candidate similarity
   * without re-embedding. Returns a Map of rowid → Float32 embedding.
   */
  async getEmbeddings(rowids: number[]): Promise<Map<number, number[]>> {
    if (rowids.length === 0) { return new Map(); }

    const result = new Map<number, number[]>();

    // Batch fetch — sqlite-vec stores embeddings as BLOB (Float32Array bytes)
    // Process in batches of 100 to avoid SQLite variable limits
    const batchSize = 100;
    for (let i = 0; i < rowids.length; i += batchSize) {
      const batch = rowids.slice(i, i + batchSize);
      const placeholders = batch.map(() => '?').join(',');
      const sql = `SELECT rowid, embedding FROM vec_embeddings WHERE rowid IN (${placeholders})`;

      try {
        const rows = await this._db.all<{ rowid: number; embedding: Uint8Array }>(
          sql,
          batch,
        );

        for (const row of rows) {
          // Convert raw bytes back to number[] via Float32Array view
          const f32 = new Float32Array(
            row.embedding.buffer,
            row.embedding.byteOffset,
            row.embedding.byteLength / 4,
          );
          result.set(row.rowid, Array.from(f32));
        }
      } catch {
        // Non-fatal — re-ranking will skip candidates without embeddings
      }
    }

    return result;
  }

  /**
   * Compute a source-level centroid from embeddings already stored in sqlite-vec.
   * This intentionally does not call the embedding service or Ollama; it is a
   * read/average over the existing vector index.
   */
  async getSourceCentroid(sourceType: string, sourceId: string): Promise<SourceCentroid | undefined> {
    const rows = await this._db.all<{ embedding: Uint8Array }>(
      `SELECT embedding
         FROM vec_embeddings
        WHERE source_type = ? AND source_id = ?
        ORDER BY CAST(chunk_index AS INTEGER) ASC`,
      [sourceType, sourceId],
    );
    if (rows.length === 0) {
      return undefined;
    }

    let centroid: number[] | undefined;
    let chunkCount = 0;
    for (const row of rows) {
      const f32 = new Float32Array(
        row.embedding.buffer,
        row.embedding.byteOffset,
        row.embedding.byteLength / 4,
      );
      if (!centroid) {
        centroid = new Array(f32.length).fill(0);
      }
      if (f32.length !== centroid.length) {
        continue;
      }
      for (let i = 0; i < f32.length; i++) {
        centroid[i] += f32[i];
      }
      chunkCount++;
    }

    if (!centroid || chunkCount === 0) {
      return undefined;
    }

    for (let i = 0; i < centroid.length; i++) {
      centroid[i] /= chunkCount;
    }
    normalizeVectorInPlace(centroid);

    return { sourceType, sourceId, vector: centroid, chunkCount };
  }

  /**
   * evenly-sampled per-chunk embeddings for segment-level
   * similarity. A whole-document centroid smears topics (a chapter-level
   * connection between two long texts dies in the average); comparing a
   * bounded sample of chunk vectors finds partial overlap. Sampling is
   * even across the document so early chapters don't monopolise the
   * budget. Read-only, no model calls.
   */
  async getSourceChunkVectors(
    sourceType: string,
    sourceId: string,
    limit: number = 12,
  ): Promise<number[][]> {
    const rows = await this._db.all<{ embedding: Uint8Array }>(
      `SELECT embedding
         FROM vec_embeddings
        WHERE source_type = ? AND source_id = ?
        ORDER BY CAST(chunk_index AS INTEGER) ASC`,
      [sourceType, sourceId],
    );
    if (rows.length === 0) return [];
    const take = Math.max(1, Math.min(limit, rows.length));
    const step = rows.length / take;
    const out: number[][] = [];
    for (let i = 0; i < take; i++) {
      const row = rows[Math.min(rows.length - 1, Math.floor(i * step))];
      const f32 = new Float32Array(
        row.embedding.buffer,
        row.embedding.byteOffset,
        row.embedding.byteLength / 4,
      );
      out.push(Array.from(f32));
    }
    return out;
  }

  /**
   * one title per indexed source, in a SINGLE grouped query.
   * Page titles come from the chunk context prefix ("[Page: Title | …]");
   * file titles fall back to the basename (sans extension) of the
   * workspace-relative source id. Drives wiki-link resolution and
   * title-mention ("cites") edges. Read-only, no model calls.
   */
  async getSourceTitles(): Promise<Array<{ sourceType: string; sourceId: string; title: string }>> {
    const rows = await this._db.all<{
      source_type: string;
      source_id: string;
      context_prefix: string | null;
    }>(
      `SELECT source_type, source_id, context_prefix
         FROM vec_embeddings
        GROUP BY source_type, source_id`,
    );
    const out: Array<{ sourceType: string; sourceId: string; title: string }> = [];
    for (const row of rows) {
      let title = '';
      const m = /\[Page:\s*([^|\]]+)/.exec(row.context_prefix ?? '');
      if (m) {
        title = m[1].trim();
      } else if (row.source_type === 'file_chunk') {
        const base = row.source_id.split('/').pop() ?? row.source_id;
        title = base.replace(/\.[^.]+$/, '').trim();
      }
      if (title) out.push({ sourceType: row.source_type, sourceId: row.source_id, title });
    }
    return out;
  }

  async getSourceChunks(
    sourceType: string,
    sourceId: string,
    limit: number = 20,
  ): Promise<Array<{ text: string; contextPrefix: string; chunkIndex: number }>> {
    const rows = await this._db.all<{
      chunk_text: string;
      context_prefix: string;
      chunk_index: string;
    }>(
      `SELECT chunk_text, context_prefix, chunk_index
         FROM vec_embeddings
        WHERE source_type = ? AND source_id = ?
        ORDER BY CAST(chunk_index AS INTEGER) ASC
        LIMIT ?`,
      [sourceType, sourceId, limit],
    );
    return rows.map((r) => ({
      text: r.chunk_text,
      contextPrefix: r.context_prefix,
      chunkIndex: Number(r.chunk_index),
    }));
  }

  // ── Internal: Vector Search ──

  private async _vectorSearch(
    queryEmbedding: number[],
    topK: number,
    sourceFilter?: string,
    sourceIds?: string[],
    pathPrefixes?: string[],
  ): Promise<VectorRow[]> {
    const embeddingBlob = float32ArrayToBuffer(queryEmbedding);

    let sql: string;
    let params: unknown[];

    if (sourceFilter || (sourceIds?.length ?? 0) > 0 || (pathPrefixes?.length ?? 0) > 0) {
      // vec0 KNN with source_type filter via a subquery approach
      // Note: vec0 WHERE clause only supports embedding MATCH and k constraint
      // We filter after the KNN search
            sql = `SELECT vec_embeddings.rowid, distance, vec_embeddings.source_type, vec_embeddings.source_id,
              vec_embeddings.chunk_index, vec_embeddings.chunk_text, vec_embeddings.context_prefix,
              cm.heading_path, cm.parent_heading_path, cm.structural_role,
              im.document_kind, im.extraction_pipeline, im.extraction_fallback,
              im.classification_confidence, im.classification_reason
             FROM vec_embeddings
            LEFT JOIN chunk_metadata cm ON cm.chunk_id = vec_embeddings.rowid
            LEFT JOIN indexing_metadata im ON im.source_type = vec_embeddings.source_type AND im.source_id = vec_embeddings.source_id
             WHERE embedding MATCH ? AND k = ?
             ORDER BY distance`;
      const overfetchMultiplier = sourceIds && sourceIds.length > 0
        ? Math.max(4, sourceIds.length * 4)
        : pathPrefixes && pathPrefixes.length > 0 ? 3 : 2;
      params = [embeddingBlob, topK * overfetchMultiplier]; // Over-fetch to account for filtering
    } else {
            sql = `SELECT vec_embeddings.rowid, distance, vec_embeddings.source_type, vec_embeddings.source_id,
              vec_embeddings.chunk_index, vec_embeddings.chunk_text, vec_embeddings.context_prefix,
              cm.heading_path, cm.parent_heading_path, cm.structural_role,
              im.document_kind, im.extraction_pipeline, im.extraction_fallback,
              im.classification_confidence, im.classification_reason
             FROM vec_embeddings
            LEFT JOIN chunk_metadata cm ON cm.chunk_id = vec_embeddings.rowid
            LEFT JOIN indexing_metadata im ON im.source_type = vec_embeddings.source_type AND im.source_id = vec_embeddings.source_id
             WHERE embedding MATCH ? AND k = ?
             ORDER BY distance`;
      params = [embeddingBlob, topK];
    }

    const rows = await this._db.all<VectorRow>(sql, params);

    // Apply source filter if needed
    if (sourceFilter || (sourceIds?.length ?? 0) > 0 || (pathPrefixes?.length ?? 0) > 0) {
      const allowedSourceIds = sourceIds ? new Set(sourceIds) : undefined;
      return rows
        .filter((r) => {
          if (sourceFilter && r.source_type !== sourceFilter) { return false; }
          if (allowedSourceIds && !allowedSourceIds.has(r.source_id)) { return false; }
          if (pathPrefixes && pathPrefixes.length > 0 && !pathPrefixes.some((p) => r.source_id.startsWith(p))) { return false; }
          return true;
        })
        .slice(0, topK);
    }

    return rows;
  }

  // ── Internal: Keyword Search ──

  private async _keywordSearch(
    queryText: string,
    topK: number,
    sourceFilter?: string,
    sourceIds?: string[],
    pathPrefixes?: string[],
    queryEmbedding: number[] = [],
  ): Promise<{ results: VectorRow[]; trace: KeywordSearchTrace }> {
    // Sanitize query for FTS5 (escape special characters) — AND semantics
    const sanitized = sanitizeFts5Query(queryText);
    if (!sanitized) {
      return {
        results: [],
        trace: { query: '', finalResultCount: 0 },
      };
    }

    // Each hit's cosine distance to the query, measured on its stored vector,
    // so the relevance floor judges keyword hits the same way as vector hits.
    const embeddingBlob = queryEmbedding.length > 0 ? float32ArrayToBuffer(queryEmbedding) : undefined;
    const distance = embeddingBlob ? 'vec_distance_cosine(v.embedding, ?)' : 'NULL';
    const lead: unknown[] = embeddingBlob ? [embeddingBlob] : [];
    const runFts = async (ftsQuery: string): Promise<VectorRow[]> => {
      let sql: string;
      let params: unknown[];
      const sourceIdPlaceholders = sourceIds?.map(() => '?').join(', ');

      if (sourceFilter || (sourceIds?.length ?? 0) > 0 || (pathPrefixes?.length ?? 0) > 0) {
        const whereClauses = ['fts_chunks MATCH ?'];
        params = [...lead, ftsQuery];

        if (sourceFilter) {
          whereClauses.push('f.source_type = ?');
          params.push(sourceFilter);
        }

        if (sourceIds && sourceIds.length > 0 && sourceIdPlaceholders) {
          whereClauses.push(`f.source_id IN (${sourceIdPlaceholders})`);
          params.push(...sourceIds);
        }

        if (pathPrefixes && pathPrefixes.length > 0) {
          const prefixClauses = pathPrefixes.map(() => 'f.source_id LIKE ?');
          whereClauses.push(`(${prefixClauses.join(' OR ')})`);
          params.push(...pathPrefixes.map((p) => p + '%'));
        }

        sql = `SELECT f.chunk_id as rowid, f.source_type, f.source_id, f.content,
             v.chunk_index, v.chunk_text, v.context_prefix, ${distance} as distance,
             cm.heading_path, cm.parent_heading_path, cm.structural_role,
             im.document_kind, im.extraction_pipeline, im.extraction_fallback,
             im.classification_confidence, im.classification_reason
               FROM fts_chunks f
               JOIN vec_embeddings v ON v.rowid = f.chunk_id
           LEFT JOIN chunk_metadata cm ON cm.chunk_id = f.chunk_id
           LEFT JOIN indexing_metadata im ON im.source_type = f.source_type AND im.source_id = f.source_id
               WHERE ${whereClauses.join(' AND ')}
               ORDER BY f.rank
               LIMIT ?`;
        params.push(topK);
      } else {
        sql = `SELECT f.chunk_id as rowid, f.source_type, f.source_id, f.content,
             v.chunk_index, v.chunk_text, v.context_prefix, ${distance} as distance,
             cm.heading_path, cm.parent_heading_path, cm.structural_role,
             im.document_kind, im.extraction_pipeline, im.extraction_fallback,
             im.classification_confidence, im.classification_reason
               FROM fts_chunks f
               JOIN vec_embeddings v ON v.rowid = f.chunk_id
           LEFT JOIN chunk_metadata cm ON cm.chunk_id = f.chunk_id
           LEFT JOIN indexing_metadata im ON im.source_type = f.source_type AND im.source_id = f.source_id
               WHERE fts_chunks MATCH ?
               ORDER BY f.rank
               LIMIT ?`;
        params = [...lead, ftsQuery, topK];
      }

      try {
        return await this._db.all<VectorRow>(sql, params);
      } catch {
        // FTS5 query syntax errors are non-fatal
        return [];
      }
    };

    // Every query word must be present. The OR fallback this replaced matched
    // any one word, so a question's commonest word pulled in chunks about
    // something else; finding by meaning is the vector search's job.
    const results = await runFts(sanitized);
    return { results, trace: { query: sanitized, finalResultCount: results.length } };
  }
}

// ─── Internal Types ──────────────────────────────────────────────────────────

/** Raw row shape from vec_embeddings/fts_chunks queries. */
