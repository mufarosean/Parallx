// fileTextReaders.ts — how a tool's own file type reads as text.
//
// A file's bytes are not always what it says: a tool that keeps its own kind
// of file (a workbook, a drawing, a deck) knows how that file reads. While
// the tool runs it registers a reader for its extensions
// (`api.editors.registerFileTextReader`), and everything in the core that
// needs a file's words (Find in Files, the knowledge index, the chat's file
// tools, quote links) reads such a file through it. The core names no tool
// and no extension: with the tool off the reader is gone, the file reads as
// its bytes again, and the index drops what the reader gave it.
//
// Module-global hub (readers survive activation order), fed through the
// per-tool API and read by the file service and the indexing pipeline.

import { Emitter, type Event } from '../platform/events.js';
import { toDisposable, type IDisposable } from '../platform/lifecycle.js';

export interface FileTextReader {
  readonly ownerToolId: string;
  /** Lowercase, with the dot. */
  readonly extensions: readonly string[];
  /**
   * The file's text as a person would read it, as Markdown, from the file's
   * raw content. Undefined when the content is not that kind of file.
   */
  read(content: string, path: string): string | undefined | Promise<string | undefined>;
}

/** The `format` of a document read that is the file's own content after all (its tool's reader did not know it): it can be edited as text. */
export const RAW_TEXT_FORMAT = 'raw-text';

const _readers = new Map<string, FileTextReader>();
/** Every extension a tool has read since the app started. */
const _everRead = new Set<string>();
const _onDidChange = new Emitter<void>();

/** Fires when a tool's reader comes or goes. */
export const onDidChangeFileTextReaders: Event<void> = _onDidChange.event;

/** A path's or a name's extension, lowercase with the dot; '' when it has none. */
export function fileTextExtension(pathOrExt: string): string {
  const name = pathOrExt.split(/[/\\]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : '';
}

/** An extension as the registries keep it: lowercase, with the dot. */
export function normalizeFileExtension(extension: string): string {
  const ext = String(extension ?? '').trim().toLowerCase();
  return ext.startsWith('.') ? ext : `.${ext}`;
}

/** What a tool gives `api.editors.registerFileTextReader`. */
export type FileTextReaderOptions = Pick<FileTextReader, 'extensions' | 'read'>;

/** A tool's registration: the reader is the tool's, and goes with each of `owners` (the tool's disposables). */
export function registerToolFileTextReader(toolId: string, options: FileTextReaderOptions, owners: readonly IDisposable[][]): IDisposable {
  const disposable = registerFileTextReader({ ownerToolId: toolId, extensions: options?.extensions ?? [], read: options?.read });
  for (const list of owners) list.push(disposable);
  return disposable;
}

/** Register a reader. An extension another running tool already reads stays with that tool. */
export function registerFileTextReader(reader: FileTextReader): IDisposable {
  if (!reader || typeof reader.read !== 'function') throw new Error('[api.editors] registerFileTextReader needs a read function.');
  const taken: string[] = [];
  for (const raw of reader.extensions ?? []) {
    const ext = normalizeFileExtension(raw);
    if (ext === '.' || ext === '.*' || taken.includes(ext)) continue;
    const holder = _readers.get(ext);
    if (holder && holder.ownerToolId !== reader.ownerToolId) {
      console.warn(`[api.editors] "${ext}" files are already read by tool "${holder.ownerToolId}"; "${reader.ownerToolId}" does not take them.`);
      continue;
    }
    taken.push(ext);
  }
  const entry: FileTextReader = { ownerToolId: reader.ownerToolId, extensions: taken, read: reader.read };
  for (const ext of taken) { _readers.set(ext, entry); _everRead.add(ext); }
  if (taken.length) _onDidChange.fire();
  return toDisposable(() => {
    let removed = false;
    for (const ext of taken) {
      if (_readers.get(ext) === entry) { _readers.delete(ext); removed = true; }
    }
    if (removed) _onDidChange.fire();
  });
}

/** Whether a running tool reads files of this extension (or this path's). */
export function hasFileTextReader(pathOrExt: string): boolean {
  return _readers.has(fileTextExtension(pathOrExt));
}

/** Whether a tool has read this extension at any time since the app started, running now or not. */
export function wasFileTextReaderExtension(ext: string): boolean {
  return _everRead.has(ext);
}

/** The extensions running tools read (lowercase, with the dot), each with the tool that reads it. */
export function fileTextReaderOwners(): Map<string, string> {
  return new Map([..._readers].map(([ext, reader]) => [ext, reader.ownerToolId]));
}

/**
 * The text a running tool reads from this file's content. Undefined when no
 * tool reads the type, the content is not that kind of file, or the reader
 * failed: the caller then treats the file as it would without the tool.
 */
export async function readContributedFileText(path: string, content: string): Promise<string | undefined> {
  const reader = _readers.get(fileTextExtension(path));
  if (!reader) return undefined;
  try {
    const text = await reader.read(content, path);
    return typeof text === 'string' ? text : undefined;
  } catch (err) {
    console.warn(`[fileTextReaders] "${reader.ownerToolId}" could not read ${path}:`, err);
    return undefined;
  }
}
