// attachments.ts — files on a page: where they are kept, and how they open
//
// A file already in the workspace is linked where it is, so the page shows it
// as it is now; one from elsewhere is copied in, unless it is too large to
// have twice. The page holds the link, never the bytes.

import { storeFile, storeWorkspaceFile } from './imageStore.js';

export interface IAttachment { readonly src: string; readonly filename?: string }

export interface IAttachmentHost {
  workspaceRoot(): string | undefined;
  /** Open in a tab of the app. */
  openHere(path: string): Promise<unknown>;
  /** Open with the program the system uses for it; says why not. */
  openOutside(path: string): Promise<string | undefined>;
  /** Show it in its folder. */
  reveal(path: string): Promise<unknown>;
  openLink(url: string): void;
  say(message: string): void;
}

/** What the app shows itself. */
const HERE = new Set(['pdf', 'epub', 'docx', 'xlsx', 'xls', 'xlsm', 'ods', 'ipynb', 'md', 'markdown', 'txt', 'csv', 'tsv', 'json', 'yaml', 'yml', 'xml', 'html', 'css', 'js', 'ts', 'py', 'r', 'sql', 'log', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']);

/** A program is never started from a page: a page can come from someone else. */
const RUNS = new Set(['exe', 'com', 'bat', 'cmd', 'msi', 'msix', 'appx', 'ps1', 'psm1', 'vbs', 'vbe', 'jse', 'wsf', 'wsh', 'hta', 'scr', 'pif', 'cpl', 'lnk', 'url', 'reg', 'jar', 'sh', 'app', 'command', 'desktop', 'appimage', 'dll', 'chm', 'inf', 'gadget', 'application']);

const KINDS: readonly [string, readonly string[]][] = [
  ['image', ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']],
  ['video', ['mp4', 'm4v', 'webm', 'mov', 'mkv', 'ogv']],
  ['audio', ['mp3', 'wav', 'm4a', 'ogg', 'oga', 'opus', 'flac', 'aac']],
];
export const extensionOf = (name: string): string => /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
/** The block a file becomes. */
export const blockFor = (name: string): string => KINDS.find(([, list]) => list.includes(extensionOf(name)))?.[0] ?? 'fileAttachment';

export function sizeText(bytes: number): string {
  if (!(bytes > 0)) return '';
  for (const [unit, by] of [['GB', 1e9], ['MB', 1e6], ['KB', 1e3]] as const) if (bytes >= by) return `${(bytes / by).toFixed(bytes / by < 10 ? 1 : 0)} ${unit}`;
  return `${bytes} bytes`;
}

/** A file on disk as a block for a page; null when it cannot be read. */
export async function blockOfFile(path: string): Promise<{ type: string; attrs: Record<string, unknown> } | null> {
  const name = path.split(/[\\/]/).pop() || path;
  const type = blockFor(name);
  const kept = await storeFile(path, { always: type === 'image' });
  if (!kept) return null;
  if (type === 'image') return { type, attrs: { src: kept.src } };
  return type === 'fileAttachment' ? { type, attrs: { src: kept.src, filename: name, size: sizeText(kept.size) } } : { type, attrs: { src: kept.src, title: name } };
}

/** The path a link on a page names, or null for a web link. */
export function pathOfSrc(src: string, root: string | undefined): string | null {
  const m = /^parallx-media:\/\/(workspace|file)\/(.+)$/.exec(src);
  if (!m) return null;
  let path: string;
  try { path = m[2]!.split('/').map(decodeURIComponent).join('/'); } catch { return null; }
  if (m[1] === 'file') return path;
  return !root || path.split(/[\\/]/).includes('..') ? null : `${root.replace(/[\\/]+$/, '')}/${path}`;
}

/** Open what an attachment holds: in the app when it can show it, else with the system's own program. */
export async function openAttachment(file: IAttachment, host: IAttachmentHost): Promise<void> {
  let src = String(file?.src ?? '').trim();
  if (/^https?:/i.test(src)) return host.openLink(src);
  const inside = /^data:[^,]*;base64,(.*)$/s.exec(src); // an older page holds the file itself
  if (inside) src = (await storeWorkspaceFile(file.filename || 'file', inside[1]!)) ?? '';
  const path = pathOfSrc(src, host.workspaceRoot());
  if (!path) return host.say('This file has no place to open from. Attach it again.');
  try {
    if (HERE.has(extensionOf(path))) { await host.openHere(path); return; }
    if (RUNS.has(extensionOf(path)) || !extensionOf(path)) { await host.reveal(path); return; }
    const trouble = await host.openOutside(path);
    if (trouble) host.say(`${file.filename || 'The file'} did not open: ${trouble}`);
  } catch (err) {
    host.say(`${file.filename || 'The file'} did not open: ${err instanceof Error ? err.message : String(err)}`);
  }
}
