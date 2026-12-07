// pdfEditorInput.ts — Lightweight EditorInput for PDF files
//
// Simple URI holder for PDFs. The PdfEditorPane reads the binary
// data and renders it with PDF.js.

import { EditorInput, type IEditorInput } from '../../../editor/editorInput.js';
import type { SerializedEditorEntry } from '../../../editor/editorTypes.js';
import { URI } from '../../../platform/uri.js';
import { createPositionReporter } from './pdfPosition.js';

export class PdfEditorInput extends EditorInput {
  static readonly TYPE_ID = 'parallx.editor.pdf';

  private readonly _uri: URI;

  /** Current page number — updated by the pane on every page change. Its live word is that page. */
  private _page = 1;
  get page(): number { return this._page; }
  set page(page: number) {
    this._page = page;
    this.setStatus(page > 1 ? `p. ${page}` : undefined);
    this._tellPosition();
  }
  /** The document's page count, set by the pane once it is loaded; 0 until then. */
  private _pages = 0;
  get pages(): number { return this._pages; }
  set pages(pages: number) {
    this._pages = Math.max(0, Math.floor(Number(pages) || 0));
    this._tellPosition();
  }
  /** The page reached, told to whoever lists open editors (the position): at once, then at most every 250 ms. */
  private readonly _reportPosition = this._register(createPositionReporter((p) => this.setPosition(p)));
  private _tellPosition(): void {
    if (this._pages > 0) this._reportPosition(Math.min(Math.max(1, Math.floor(this._page) || 1), this._pages), this._pages);
  }
  /** Current scale value — updated by the pane on every scale change. */
  scaleValue: string | undefined;

  static create(uri: URI, page = 1, scaleValue?: string): PdfEditorInput {
    const input = new PdfEditorInput(uri);
    input.page = page;
    input.scaleValue = scaleValue;
    return input;
  }

  private constructor(uri: URI) {
    super(uri.toKey());
    this._uri = uri;
  }

  get typeId(): string { return PdfEditorInput.TYPE_ID; }
  get name(): string { return this._uri.basename; }
  get description(): string { return this._uri.fsPath; }
  get uri(): URI { return this._uri; }
  get isDirty(): boolean { return false; }

  override matches(other: IEditorInput): boolean {
    return other instanceof PdfEditorInput && other._uri.equals(this._uri);
  }

  serialize(): SerializedEditorEntry {
    return {
      inputId: this.id,
      typeId: this.typeId,
      name: this.name,
      description: this.description,
      pinned: false,
      sticky: false,
      data: {
        uri: this._uri.toString(),
        page: this.page,
        scaleValue: this.scaleValue,
      },
    };
  }
}
