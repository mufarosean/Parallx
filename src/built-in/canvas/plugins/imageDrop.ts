// imageDrop.ts — a picture, a video, a sound or any file dropped on a page becomes its block
//
// From a tool that shows pictures or the file tree (text/uri-list with
// file: links, or a path as text), or from the desktop (files). It lands
// between two blocks, never inside a sentence, on the line shown while it is
// dragged. The file is copied into the workspace (imageStore.ts), so the page
// keeps it when the original moves.

import type { Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { createBlock } from '../../../ui/block.js';
import { getActiveCanvasDragSession } from '../config/blockStateRegistry/blockStateRegistry.js';
import { blockFor, blockOfFile, extensionOf, sizeText } from '../attachments.js';
import { storeImageSrc, storeWorkspaceFile } from '../imageStore.js';
import { fileUrlToPath } from '../menus/imagePathResolver.js';
import { trackInsertTarget } from '../menus/insertTarget.js';

/** The files a drag names: its file: links, else the one path it carries as text. */
export function draggedPaths(uriList: string, plain: string): string[] {
  const paths = uriList.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('file://')).map(fileUrlToPath);
  const text = plain.trim();
  if (!paths.length && !text.includes('\n') && (/^[a-zA-Z]:[\\/]/.test(text) || text.startsWith('/'))) paths.push(text);
  return paths;
}

/** The boundary between two blocks nearest to a point: where a picture goes, and where its line is drawn. */
export function imageBoundary(view: EditorView, x: number, y: number): { pos: number; top: number; left: number; width: number } | null {
  const image = view.state.schema.nodes.image;
  const box = view.dom.getBoundingClientRect();
  const hit = view.posAtCoords({ left: Math.min(Math.max(x, box.left + 1), box.right - 1), top: Math.min(Math.max(y, box.top + 1), box.bottom - 1) });
  if (!image || !hit) return null;
  const $pos = view.state.doc.resolve(hit.inside >= 0 && view.state.doc.nodeAt(hit.inside)?.isAtom ? hit.inside : hit.pos);
  for (let depth = $pos.depth; depth >= 0; depth--) {
    const parent = $pos.node(depth);
    const index = $pos.index(depth);
    if (!parent.maybeChild(index)?.isBlock) continue;
    const start = $pos.posAtIndex(index, depth);
    const dom = view.nodeDOM(start);
    if (!(dom instanceof HTMLElement)) continue;
    const rect = dom.getBoundingClientRect();
    const after = y > rect.top + rect.height / 2;
    const at = index + (after ? 1 : 0);
    if (!parent.canReplaceWith(at, at, image)) continue;
    return { pos: after ? start + parent.child(index).nodeSize : start, top: after ? rect.bottom : rect.top, left: rect.left, width: rect.width };
  }
  return null;
}

/** While it is dragged a drag tells only its kinds: files, or links that did not come from a web page. */
function mayCarryPicture(dt: DataTransfer | null): boolean {
  if (!dt || getActiveCanvasDragSession()) return false;
  const types = Array.from(dt.types);
  if (types.includes('Files')) return Array.from(dt.items).some((i) => i.kind === 'file');
  return types.includes('text/uri-list') && !types.includes('text/html');
}

const read = (file: File): Promise<string> => new Promise((done) => {
  const reader = new FileReader();
  reader.onload = () => done(typeof reader.result === 'string' ? reader.result : '');
  reader.onerror = () => done('');
  reader.readAsDataURL(file);
});

/** A file from the desktop: read where it lies when the app may, else from the bytes it was dropped with. */
async function blockOfDesktopFile(file: File): Promise<{ type: string; attrs: Record<string, unknown> } | null> {
  const path = (window as { parallxElectron?: { getPathForFile?(f: File): string } }).parallxElectron?.getPathForFile?.(file);
  const block = path ? await blockOfFile(path) : null;
  if (block) return block;
  const data = await read(file);
  if (!data) return null;
  const type = file.type.startsWith('image/') ? 'image' : blockFor(file.name);
  if (type === 'image') return { type, attrs: { src: await storeImageSrc(data) } };
  const src = await storeWorkspaceFile(file.name, data.slice(data.indexOf(',') + 1));
  if (!src) return null;
  return { type, attrs: type === 'fileAttachment' ? { src, filename: file.name, size: sizeText(file.size) } : { src, title: file.name } };
}

const nameOf = (path: string): string => path.split(/[\\/]/).pop() || path;

export function imageDropPlugin(editor: Editor, say?: (message: string) => void): Plugin {
  let line: HTMLElement | null = null;
  let stale: ReturnType<typeof setTimeout> | undefined;
  const hide = (): void => { clearTimeout(stale); line?.remove(); line = null; };

  const show = (view: EditorView, event: DragEvent): void => {
    const at = imageBoundary(view, event.clientX, event.clientY);
    const host = view.dom.parentElement;
    if (!at || !host) return hide();
    if (!line) { host.style.position = 'relative'; line = createBlock(host, 'div', { className: 'canvas-drop-guide' }); }
    const box = host.getBoundingClientRect();
    Object.assign(line.style, { display: 'block', top: `${at.top - box.top + host.scrollTop - 1}px`, left: `${at.left - box.left + host.scrollLeft}px`, width: `${at.width}px` });
    clearTimeout(stale);
    stale = setTimeout(hide, 1000); // a drag that ended elsewhere says nothing here
  };

  return new Plugin({
    key: new PluginKey('canvasImageDrop'),
    view: () => ({ destroy: hide }),
    props: {
      handleDOMEvents: {
        dragover(view, event) {
          if (!view.editable || !mayCarryPicture(event.dataTransfer)) return false;
          event.preventDefault();
          show(view, event);
          return false;
        },
        dragleave(view, event) { if (!view.dom.contains(event.relatedTarget as Node | null)) hide(); return false; },
        drop() { hide(); return false; },
      },
      handleDrop(view, event, _slice, moved) {
        const dt = event.dataTransfer;
        if (moved || !dt || !view.editable) return false;
        const files = Array.from(dt.files).filter((f) => f.size > 0 || f.type);
        // Files from the desktop also come as links; the files are the ones that can always be read.
        const paths = files.length ? [] : draggedPaths(dt.getData('text/uri-list'), dt.getData('text/plain')).filter((p) => extensionOf(p));
        if (!files.length && !paths.length) return false;
        event.preventDefault();
        const pos = imageBoundary(view, event.clientX, event.clientY)?.pos ?? view.state.selection.$to.after(1);
        const target = trackInsertTarget(editor, { from: pos, to: pos });
        void (async () => {
          const stored = await Promise.all([
            ...paths.map(async (p) => ({ name: nameOf(p), block: await blockOfFile(p) })),
            ...files.map(async (f) => ({ name: f.name, block: await blockOfDesktopFile(f) })),
          ]);
          if (editor.isDestroyed) return;
          const blocks = stored.flatMap((s) => (s.block ? [s.block] : []));
          const missed = stored.filter((s) => !s.block).map((s) => s.name);
          if (blocks.length) target.insertAll(blocks);
          if (missed.length) say?.(`${missed.join(', ')} could not be read, so ${missed.length === 1 ? 'it is' : 'they are'} not on the page.`);
        })().catch((err) => { console.error('[imageDrop] insert failed:', err); say?.('The file could not be added to the page.'); })
          .finally(() => target.dispose());
        return true;
      },
    },
  });
}
