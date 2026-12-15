// miniAppMedia.ts — the folder of his files a Mini-App may use.
//
// A Mini-App on a page may be given one folder of the workspace (Choose
// Folder… on its block, kept in the block's config as `folder`). The app then
// lists what is in it and loads a file as a blob: URL inside its frame
// (`parallx.media.list()`, `parallx.media.url(name)`): his photos in a game,
// his recordings in an instrument, his fonts in a poster. Choosing the folder
// is the permission; nothing outside it can be named, and nothing is written.

import type { FrameMediaSource, MediaEntry } from '../../../ui/sandboxedHtml.js';
import { NO_FOLDER_HERE } from '../../../ui/answerFormApp.js';

const FOLDER_GONE = 'The folder chosen for this app can no longer be read. Use Choose Folder… on its block.';
export const CHOOSE_FOLDER = 'Choose Folder…';

const KINDS: Record<string, { kind: MediaEntry['kind']; type: string }> = {
  png: { kind: 'image', type: 'image/png' }, jpg: { kind: 'image', type: 'image/jpeg' }, jpeg: { kind: 'image', type: 'image/jpeg' },
  gif: { kind: 'image', type: 'image/gif' }, webp: { kind: 'image', type: 'image/webp' }, svg: { kind: 'image', type: 'image/svg+xml' },
  avif: { kind: 'image', type: 'image/avif' }, bmp: { kind: 'image', type: 'image/bmp' },
  mp3: { kind: 'audio', type: 'audio/mpeg' }, wav: { kind: 'audio', type: 'audio/wav' }, ogg: { kind: 'audio', type: 'audio/ogg' },
  m4a: { kind: 'audio', type: 'audio/mp4' }, flac: { kind: 'audio', type: 'audio/flac' },
  mp4: { kind: 'video', type: 'video/mp4' }, webm: { kind: 'video', type: 'video/webm' }, mov: { kind: 'video', type: 'video/quicktime' },
  ttf: { kind: 'font', type: 'font/ttf' }, otf: { kind: 'font', type: 'font/otf' }, woff: { kind: 'font', type: 'font/woff' }, woff2: { kind: 'font', type: 'font/woff2' },
  json: { kind: 'text', type: 'application/json' }, txt: { kind: 'text', type: 'text/plain' }, md: { kind: 'text', type: 'text/markdown' }, csv: { kind: 'text', type: 'text/csv' },
};
const MAX_FILES = 2000;
const MAX_DEPTH = 4;

/** What reads the workspace (api.workspace.fs). */
export interface MiniAppFiles {
  readdir(uri: string): Promise<{ name: string; type: number }[]>;
  readFile(uri: string): Promise<{ content: string; encoding: string }>;
}

/** The folder a block was given (its config's `folder`, a file:// URI), or null. */
export function readFolder(config: Readonly<Record<string, unknown>>): string | null {
  const f = config.folder;
  return typeof f === 'string' && f.startsWith('file://') ? f.replace(/\/+$/, '') : null;
}

const kindOf = (name: string) => KINDS[name.slice(name.lastIndexOf('.') + 1).toLowerCase()];
const FILE = 1, DIR = 2;

function textToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** `parallx.media` for a block: what is in its folder (subfolders too, as paths), and one file's bytes. */
export function createMiniAppMedia(files: MiniAppFiles, folderOf: () => string | null): FrameMediaSource {
  const folder = (): string => { const f = folderOf(); if (!f) throw new Error(NO_FOLDER_HERE); return f; };
  return {
    async list() {
      const root = folder();
      const out: MediaEntry[] = [];
      const walk = async (dir: string, rel: string, depth: number): Promise<void> => {
        let entries: { name: string; type: number }[];
        try { entries = await files.readdir(dir); } catch { if (depth === 0) throw new Error(FOLDER_GONE); return; }
        for (const e of [...entries].sort((a, b) => a.name.localeCompare(b.name))) {
          if (out.length >= MAX_FILES || e.name.startsWith('.')) continue;
          const path = rel ? `${rel}/${e.name}` : e.name;
          if (e.type & DIR) { if (depth < MAX_DEPTH) await walk(`${dir}/${encodeURIComponent(e.name)}`, path, depth + 1); }
          else if (e.type & FILE) { const k = kindOf(e.name); if (k) out.push({ name: path, kind: k.kind }); }
        }
      };
      await walk(root, '', 0);
      return out;
    },
    async read(name) {
      const parts = String(name).split('/');
      if (!name || parts.some((p) => !p || p === '.' || p === '..')) throw new Error(`No file "${name}" in this app's folder.`);
      const k = kindOf(String(name));
      if (!k) throw new Error(`"${name}" is not a kind of file an app can use.`);
      let file: { content: string; encoding: string };
      try { file = await files.readFile(`${folder()}/${parts.map(encodeURIComponent).join('/')}`); } catch { throw new Error(`No file "${name}" in this app's folder.`); }
      return { type: k.type, base64: file.encoding === 'base64' ? file.content : textToBase64(file.content) };
    },
  };
}

/** The workspace's folders, for Choose Folder…: each as a label (its path in the workspace) and its URI. */
/** Choose Folder…: the workspace's folders in a quick pick; the one picked is passed to `pick`. */
export async function openChooseFolder(api: { listFiles(max?: number): Promise<{ uri: string; relativePath: string }[]>; showQuickPick(items: readonly { label: string; description?: string; picked?: boolean }[], options?: { placeholder?: string }): Promise<unknown> }, current: string | null, pick: (uri: string) => void): Promise<void> {
  const folders = await workspaceFolders(api.listFiles);
  const chosen = await api.showQuickPick(folders.map((f) => ({ label: f.label, picked: f.uri === current })), { placeholder: 'The folder this app may use (its pictures, sounds and other files)' });
  const label = (chosen as { label?: string } | undefined)?.label;
  const folder = folders.find((f) => f.label === label);
  if (folder) pick(folder.uri);
}

export async function workspaceFolders(listFiles: (max?: number) => Promise<{ uri: string; relativePath: string }[]>): Promise<{ label: string; uri: string }[]> {
  const seen = new Map<string, string>();
  for (const f of await listFiles(20000)) {
    const relParts = f.relativePath.split(/[\\/]/).slice(0, -1);
    const uriParts = f.uri.split('/');
    for (let i = relParts.length; i >= 1; i--) {
      const label = relParts.slice(0, i).join('/');
      if (seen.has(label)) break;
      seen.set(label, uriParts.slice(0, uriParts.length - 1 - (relParts.length - i)).join('/'));
    }
  }
  return [...seen].map(([label, uri]) => ({ label, uri })).sort((a, b) => a.label.localeCompare(b.label));
}
