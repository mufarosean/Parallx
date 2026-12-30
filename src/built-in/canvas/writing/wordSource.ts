// wordSource.ts — keeps the word index (wordIndex.ts) of a workspace's pages.
//
// Read once, a page at a time while the window is idle, after the first page
// is opened to write on; then each page again when it is saved. In memory
// only: it is made from the pages and can always be made again.

import type { ICanvasDataService, IPageSummaryTreeNode } from '../canvasTypes.js';
import { PageChangeKind } from '../canvasTypes.js';
import { decodeCanvasContent } from '../contentSchema.js';
import { WordIndex } from './wordIndex.js';

/** After the first page opens, before its neighbours are read. */
const START_MS = 3000;
/** After a page was saved, before its words are counted again: saves come many to a sentence. */
const AGAIN_MS = 2500;

interface JsonNode { readonly type?: string; readonly text?: string; readonly marks?: readonly { type?: string }[]; readonly content?: readonly JsonNode[] }

const NOT_WORDS = new Set(['codeBlock', 'mathBlock', 'inlineMath', 'mermaidDiagram']);

/** The prose of a stored page, a string for each block. */
export function proseOf(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (node: JsonNode): void => {
    if (!node || NOT_WORDS.has(node.type ?? '')) return;
    const inline = node.content?.some((c) => c.type === 'text');
    if (!inline) { node.content?.forEach(walk); return; }
    out.push(node.content!.map((c) => (c.type === 'text' && !c.marks?.some((m) => m.type === 'code') ? c.text ?? '' : c.type === 'hardBreak' ? '\n' : ' \u00b7 ')).join(''));
  };
  walk(doc as JsonNode);
  return out;
}

const whenIdle = (run: () => void): void => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 5000 });
  else setTimeout(run, 0);
};

export class WordSource {
  readonly index = new WordIndex();
  private readonly _again = new Map<string, ReturnType<typeof setTimeout>>();
  private _started = false;

  constructor(private readonly _data: ICanvasDataService) {}

  /** Begins reading, once; does nothing after that. */
  start(delay = START_MS): void {
    if (this._started) return;
    this._started = true;
    this._data.onDidSavePage((e) => this._later(e.pageId));
    this._data.onDidChangePage((e) => {
      if (e.kind === PageChangeKind.Deleted) this.index.setPage(e.pageId, null);
      else if (!e.changedFields || e.changedFields.includes('content')) this._later(e.pageId);
    });
    setTimeout(() => void this._readAll().catch((err) => console.warn('[canvas] the words of the pages could not be read:', err)), delay);
  }

  private _later(pageId: string): void {
    clearTimeout(this._again.get(pageId));
    this._again.set(pageId, setTimeout(() => {
      this._again.delete(pageId);
      whenIdle(() => void this._read(pageId));
    }, AGAIN_MS));
  }

  private async _readAll(): Promise<void> {
    const ids: string[] = [];
    const walk = (nodes: readonly IPageSummaryTreeNode[]): void => { for (const n of nodes) { ids.push(n.id); walk(n.children); } };
    walk(await this._data.getPageSummaryTree());
    for (const id of ids) {
      await new Promise<void>((resolve) => whenIdle(resolve));
      await this._read(id);
    }
  }

  private async _read(pageId: string): Promise<void> {
    const page = await this._data.getPage(pageId).catch(() => null);
    if (!page) { this.index.setPage(pageId, null); return; }
    const decoded = decodeCanvasContent(page.content);
    this.index.setPage(pageId, decoded.unreadable ? null : [page.title, ...proseOf(decoded.doc)]);
  }
}

const sources = new WeakMap<ICanvasDataService, WordSource>();

/** The one index of a workspace's pages, shared by every page open on it. */
export function wordSourceFor(data: ICanvasDataService): WordSource {
  let source = sources.get(data);
  if (!source) sources.set(data, source = new WordSource(data));
  return source;
}
