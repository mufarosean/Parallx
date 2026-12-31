// src/services/documentExtractionService.ts — Docling-powered document extraction
//
// Manages document extraction via the Docling bridge (primary path) with
// automatic fallback to legacy extractors (pdf-parse, mammoth, SheetJS).
//
// Reference: docs/archive/milestones/Parallx_Milestone_21.md Phase A — Task A.4

import { Disposable } from '../platform/lifecycle.js';
import { Emitter, Event } from '../platform/events.js';
import type {
  IDocumentExtractionService,
  DocumentExtractionResult,
  DoclingBridgeStatus,
  ExtractionPipeline,
} from './serviceTypes.js';

// ─── Electron Bridge Typing ─────────────────────────────────────────────────

interface DoclingAPI {
  status(): Promise<{
    status: string;
    port: number | null;
    pythonPath: string | null;
    doclingInstalled: boolean;
    engineSince?: string | null;
  }>;
  start(): Promise<{ ok: boolean; status?: string; error?: string; engineSince?: string | null }>;
  convert(filePath: string, options?: { ocr?: boolean }): Promise<{
    ok: boolean;
    markdown?: string;
    page_count?: number;
    tables_found?: number;
    elapsed_ms?: number;
    diagnostics?: string[];
    error?: string;
  }>;
  convertBatch(files: { path: string; ocr?: boolean }[]): Promise<{
    ok: boolean;
    results?: any[];
    error?: string;
  }>;
}

interface DocumentAPI {
  extractText(filePath: string): Promise<{
    text?: string;
    format?: string;
    metadata?: Record<string, unknown>;
    error?: { code: string; message: string; path: string };
  }>;
}

function getDoclingAPI(): DoclingAPI | undefined {
  return (window as any).parallxElectron?.docling;
}

function getDocumentAPI(): DocumentAPI | undefined {
  return (window as any).parallxElectron?.document;
}

// ─── Service Implementation ─────────────────────────────────────────────────

export class DocumentExtractionService extends Disposable implements IDocumentExtractionService {

  private _isDoclingAvailable = false;
  private _bridgeStatus: DoclingBridgeStatus = 'unavailable';
  private _initialized = false;
  private _readerSince: string | null = null;
  private _fallbackWarningShown = false;

  private readonly _onDidChangeAvailability = this._register(new Emitter<boolean>());
  readonly onDidChangeAvailability: Event<boolean> = this._onDidChangeAvailability.event;

  private readonly _onDidChangeBridgeStatus = this._register(new Emitter<DoclingBridgeStatus>());
  readonly onDidChangeBridgeStatus: Event<DoclingBridgeStatus> = this._onDidChangeBridgeStatus.event;

  get isDoclingAvailable(): boolean {
    return this._isDoclingAvailable;
  }

  get readerSince(): string | null {
    return this._readerSince;
  }

  get bridgeStatus(): DoclingBridgeStatus {
    return this._bridgeStatus;
  }

  // ── Initialization ──────────────────────────────────────────────────────

  async initialize(): Promise<void> {
    if (this._initialized) return;
    this._initialized = true;

    const api = getDoclingAPI();
    if (!api) {
      console.log('[DocumentExtractionService] Docling API not available in preload');
      this._setBridgeStatus('unavailable');
      return;
    }

    // Check current status
    try {
      const status = await api.status();
      if (status.status === 'available') {
        this._readerSince = status.engineSince ?? null;
        this._setBridgeStatus('available');
        this._setDoclingAvailable(true);
        return;
      }
    } catch {
      // Not started yet — try to start
    }

    // Attempt to start the bridge
    try {
      this._setBridgeStatus('starting');
      const result = await api.start();
      if (result.ok) {
        this._readerSince = result.engineSince ?? null;
        this._setBridgeStatus('available');
        this._setDoclingAvailable(true);
      } else {
        this._setBridgeStatus('unavailable');
        this._setDoclingAvailable(false);
        console.log('[DocumentExtractionService] Docling bridge not available:', result.error ?? 'unknown reason');
      }
    } catch (err) {
      this._setBridgeStatus('unavailable');
      this._setDoclingAvailable(false);
      console.log('[DocumentExtractionService] Failed to start Docling bridge:', err);
    }
  }

  // ── Document Extraction ─────────────────────────────────────────────────

  async extractDocument(
    filePath: string,
    options?: { ocr?: boolean },
  ): Promise<DocumentExtractionResult> {
    // Try Docling first
    if (this._isDoclingAvailable) {
      try {
        return await this._extractViaDocling(filePath, options);
      } catch (err) {
        console.warn(
          '[DocumentExtractionService] Docling extraction failed for "%s", falling back to legacy: %s',
          filePath, err,
        );
        // Fall through to legacy
      }
    }

    // Fallback to legacy extractors
    return this._extractViaLegacy(filePath);
  }

  // ── Batch Extraction (C.3) ──────────────────────────────────────────────

  async extractBatch(
    files: { path: string; ocr?: boolean }[],
  ): Promise<Map<string, DocumentExtractionResult>> {
    const results = new Map<string, DocumentExtractionResult>();
    if (files.length === 0) return results;

    // Try Docling batch API first
    if (this._isDoclingAvailable) {
      try {
        return await this._extractBatchViaDocling(files);
      } catch (err) {
        console.warn(
          '[DocumentExtractionService] Docling batch extraction failed, falling back to sequential: %s', err,
        );
      }
    }

    // Fallback: sequential extraction
    for (const file of files) {
      try {
        const result = await this.extractDocument(file.path, { ocr: file.ocr ?? false });
        results.set(file.path, result);
      } catch (err) {
        console.warn('[DocumentExtractionService] Failed to extract "%s": %s', file.path, err);
      }
    }
    return results;
  }

  private async _extractBatchViaDocling(
    files: { path: string; ocr?: boolean }[],
  ): Promise<Map<string, DocumentExtractionResult>> {
    const api = getDoclingAPI();
    if (!api) throw new Error('Docling API not available');

    const batchResult = await api.convertBatch(files.map(f => ({ path: f.path, ocr: f.ocr ?? false })));
    if (!batchResult.ok) {
      throw new Error(batchResult.error ?? 'Docling batch conversion failed');
    }

    const results = new Map<string, DocumentExtractionResult>();
    const batchResults = batchResult.results ?? [];

    for (let i = 0; i < files.length && i < batchResults.length; i++) {
      const file = files[i];
      const r = batchResults[i];

      if (r.ok === false || r.error) {
        console.warn('[DocumentExtractionService] Batch item failed for "%s": %s', file.path, r.error);
        continue;
      }

      const pipeline: ExtractionPipeline = file.ocr ? 'docling-ocr' : 'docling';
      results.set(file.path, {
        markdown: r.markdown ?? '',
        pageCount: r.page_count ?? 0,
        tablesFound: r.tables_found ?? 0,
        elapsedMs: r.elapsed_ms ?? 0,
        diagnostics: r.diagnostics ?? [],
        pipeline,
      });
    }

    return results;
  }

  // ── Docling Path ────────────────────────────────────────────────────────

  private async _extractViaDocling(
    filePath: string,
    options?: { ocr?: boolean },
  ): Promise<DocumentExtractionResult> {
    const api = getDoclingAPI();
    if (!api) {
      throw new Error('Docling API not available');
    }

    const result = await api.convert(filePath, { ocr: options?.ocr ?? false });

    if (!result.ok) {
      throw new Error(result.error ?? 'Docling conversion failed');
    }

    const pipeline: ExtractionPipeline = options?.ocr ? 'docling-ocr' : 'docling';

    return {
      markdown: result.markdown ?? '',
      pageCount: result.page_count ?? 0,
      tablesFound: result.tables_found ?? 0,
      elapsedMs: result.elapsed_ms ?? 0,
      diagnostics: result.diagnostics ?? [],
      pipeline,
    };
  }

  // ── Legacy Path ─────────────────────────────────────────────────────────

  private async _extractViaLegacy(filePath: string): Promise<DocumentExtractionResult> {
    const api = getDocumentAPI();
    if (!api) {
      throw new Error('Legacy document extraction API not available');
    }

    if (!this._fallbackWarningShown) {
      this._fallbackWarningShown = true;
      console.warn(
        '[DocumentExtractionService] Using the basic readers. Run the command Set Up Document Reader for tables, formulas, layout and scans',
      );
    }

    const start = performance.now();
    const result = await api.extractText(filePath);

    if (result?.error) {
      throw new Error(result.error.message || 'Legacy extraction failed');
    }

    const elapsedMs = Math.round(performance.now() - start);

    return {
      markdown: result.text ?? '',
      pageCount: (result.metadata?.pageCount as number) ?? 0,
      tablesFound: 0,
      elapsedMs,
      diagnostics: ['Legacy extractor used'],
      pipeline: 'legacy',
    };
  }

  // ── Internal State Updates ──────────────────────────────────────────────

  private _setDoclingAvailable(available: boolean): void {
    if (this._isDoclingAvailable === available) return;
    this._isDoclingAvailable = available;
    this._onDidChangeAvailability.fire(available);
  }

  private _setBridgeStatus(status: DoclingBridgeStatus): void {
    if (this._bridgeStatus === status) return;
    this._bridgeStatus = status;
    this._onDidChangeBridgeStatus.fire(status);
  }
}
