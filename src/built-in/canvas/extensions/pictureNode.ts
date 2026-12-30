// pictureNode.ts — the picture block: the picture, a line under it, and nothing else at rest
//
// Its right edge sizes it (a drag, or Shift+Left and Shift+Right while it is
// selected). Selected, it offers a line for a caption. A double click or Enter
// shows it whole, over the app.

import Image from '@tiptap/extension-image';
import { NodeSelection } from '@tiptap/pm/state';
import { createBlock } from '../../../ui/block.js';
import { createTextArea } from '../../../ui/inputBox.js';
import { createSizeEdge } from '../../../ui/sizeEdge.js';
import { showPictures, type IPicture } from '../../../ui/pictureView.js';

/** The least a picture can be, and one key's step, in percent of the page. */
const LEAST = 10, STEP = 5;
export const pictureWidth = (value: unknown): number | null => { const n = Math.round(Number(value)); return value != null && n >= LEAST && n < 100 ? n : null; };

function openPicture(editor: any, at: number): void {
  const pictures: IPicture[] = [];
  let first = 0;
  editor.state.doc.descendants((n: any, pos: number) => {
    if (n.type.name !== 'image' || !n.attrs.src) return;
    if (pos === at) first = pictures.length;
    pictures.push({ src: n.attrs.src, caption: n.attrs.caption || n.attrs.alt || '' });
  });
  showPictures(pictures, first);
}

const selectedPicture = (editor: any): { node: any; pos: number } | null => {
  const s = editor.state.selection;
  return s instanceof NodeSelection && s.node.type.name === 'image' ? { node: s.node, pos: s.from } : null;
};

export const Picture = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null, parseHTML: (e: HTMLElement) => pictureWidth(e.getAttribute('data-width')), renderHTML: (a: Record<string, any>) => (pictureWidth(a.width) ? { 'data-width': a.width, style: `width: ${a.width}%` } : {}) },
      caption: { default: null, parseHTML: (e: HTMLElement) => e.getAttribute('data-caption') || null, renderHTML: (a: Record<string, any>) => (a.caption ? { 'data-caption': a.caption } : {}) },
    } as any;
  },

  addKeyboardShortcuts() {
    const size = (by: number) => () => {
      const p = selectedPicture(this.editor);
      if (!p || !this.editor.isEditable) return false;
      const shownAt = (this.editor.view.nodeDOM(p.pos) as HTMLElement | null)?.getBoundingClientRect().width ?? 0;
      const now = pictureWidth(p.node.attrs.width) ?? Math.round((shownAt / (this.editor.view.dom.clientWidth || 1)) * 100);
      const next = Math.min(100, Math.max(LEAST, Math.round((now + by) / STEP) * STEP));
      const tr = this.editor.state.tr.setNodeAttribute(p.pos, 'width', next);
      this.editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, p.pos)));
      return true;
    };
    return {
      'Shift-ArrowLeft': size(-STEP),
      'Shift-ArrowRight': size(STEP),
      Enter: () => { const p = selectedPicture(this.editor); if (!p) return false; openPicture(this.editor, p.pos); return true; },
    };
  },

  addNodeView() {
    return ({ node, getPos, editor, view }: any) => {
      let now = node;
      const dom = createBlock(null, 'div', { className: 'canvas-picture', attrs: { 'data-type': 'image' } });
      dom.contentEditable = 'false';
      const frame = createBlock(dom, 'div', { className: 'canvas-picture__frame' });
      const img = createBlock(frame, 'img', { className: 'canvas-picture__image' }) as HTMLImageElement;
      img.draggable = false;
      const set = (attrs: Record<string, unknown>): void => {
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (typeof pos !== 'number' || !editor.isEditable) return;
        const tr = editor.state.tr;
        for (const [k, v] of Object.entries(attrs)) tr.setNodeAttribute(pos, k, v);
        editor.view.dispatch(tr);
      };
      const room = (): number => dom.parentElement?.clientWidth || 1;
      const edge = createSizeEdge(frame, {
        id: null, label: 'Picture width', side: true, min: 60, max: 4000, surface: frame,
        value: () => frame.getBoundingClientRect().width,
        enabled: () => editor.isEditable,
        onPreview: (w) => { dom.style.width = `${Math.min(100, (w / room()) * 100)}%`; dom.classList.add('is-sized'); },
        onChange: (w) => set({ width: Math.min(100, Math.max(LEAST, Math.round((w / room()) * 100))) }),
        onDragEnd: () => draw(),
      });
      const caption = createTextArea(dom, { className: 'canvas-picture__caption', label: 'Caption', placeholder: 'Add a caption' });
      caption.addEventListener('change', () => set({ caption: caption.value.trim() || null }));
      caption.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { caption.value = now.attrs.caption ?? ''; }
        if (e.key !== 'Escape' && (e.key !== 'Enter' || e.shiftKey)) return;
        e.preventDefault();
        const pos = getPos();
        set({ caption: caption.value.trim() || null });
        editor.commands.setNodeSelection(pos);
        editor.view.focus();
      });
      const keep = (): void => { if ((now.attrs.caption ?? '') !== caption.value.trim()) set({ caption: caption.value.trim() || null }); };
      view.dom.addEventListener('canvas:commit-open-editors', keep);

      const draw = (): void => {
        const { src, alt, title, width, caption: line } = now.attrs;
        if (img.getAttribute('src') !== (src ?? '')) img.src = src ?? '';
        img.alt = line || alt || '';
        img.title = title ?? '';
        const w = Number(width) || null;
        dom.style.width = w ? `${w}%` : '';
        dom.classList.toggle('is-sized', !!w);
        if (document.activeElement !== caption) caption.value = line ?? '';
        dom.classList.toggle('has-caption', !!line);
        edge.refresh();
      };
      draw();
      img.addEventListener('dblclick', (e) => { e.preventDefault(); openPicture(editor, getPos()); });

      return {
        dom,
        update(next: any) { if (next.type.name !== 'image') return false; now = next; draw(); return true; },
        selectNode() { dom.classList.add('ProseMirror-selectednode'); },
        deselectNode() { dom.classList.remove('ProseMirror-selectednode'); },
        stopEvent: (e: Event) => e.target === caption || edge.element.contains(e.target as Node),
        ignoreMutation: () => true,
        destroy() { view.dom.removeEventListener('canvas:commit-open-editors', keep); edge.dispose(); },
      };
    };
  },
});
