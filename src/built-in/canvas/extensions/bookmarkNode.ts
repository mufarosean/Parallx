// bookmarkNode.ts — URL Bookmark preview card
//
// A leaf block that displays a URL as a preview card with title, description,
// favicon, and optional image — like Notion's bookmark block.

import { Node, mergeAttributes } from '@tiptap/core';
import { createBlock, declareControl } from '../../../ui/kit.js';
import type { LiveBlockServices } from './liveBlock.js';

/**
 * Allowlist for bookmark navigation. `javascript:`, `data:`, `vbscript:`, and
 * `file:` are explicit XSS vectors via `window.open` and must be rejected.
 */
function isSafeNavUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:';
  } catch {
    return false;
  }
}


export function siteOf(url: unknown): string {
  try { return new URL(String(url)).hostname.replace(/^www\./, ''); } catch { return String(url ?? ''); }
}

/** What to call a link: its page's name, else what its address says, else its site. */
export function nameOfLink(attrs: { url?: unknown; title?: unknown }): string {
  const title = String(attrs.title ?? '').trim();
  const site = siteOf(attrs.url);
  if (title && title.replace(/^www\./, '') !== site) return title; // older ones were called by their site
  try {
    const last = decodeURIComponent(new URL(String(attrs.url)).pathname.split('/').filter(Boolean).pop() ?? '').replace(/\.[a-z]{2,5}$/i, '');
    const words = last.split(/[-_+\s]+/).filter(Boolean);
    if (words.length > 1 && words.filter((w) => /^\p{L}{2,}$/u.test(w)).length >= 2) return `${words[0]![0]!.toUpperCase()}${words.join(' ').slice(1)}`;
  } catch { /* its site */ }
  return site || 'Untitled';
}

export const Bookmark = Node.create({
  name: 'bookmark',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      url: { default: '' },
      title: { default: '' },
      description: { default: '' },
      favicon: { default: '' },
      image: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="bookmark"]' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'bookmark',
        class: 'canvas-bookmark',
      }),
    ];
  },

  addOptions() { return { live: undefined as LiveBlockServices | undefined }; },

  addNodeView() {
    return ({ node, getPos, editor }: any) => {
      const dom = createBlock(null, 'div', { className: 'canvas-bookmark', attrs: { 'data-type': 'bookmark' } });
      dom.contentEditable = 'false';
      dom.draggable = false;
      let now = node;
      const title = createBlock(dom, 'span', { className: 'canvas-bookmark-title' });
      const site = createBlock(dom, 'span', { className: 'canvas-bookmark-url' });
      const about = createBlock(dom, 'span', { className: 'canvas-bookmark-description' });
      const draw = (): void => {
        const { url, description } = now.attrs;
        const name = nameOfLink(now.attrs);
        title.textContent = name;
        site.textContent = siteOf(url) === name ? '' : siteOf(url);
        about.textContent = description || '';
        dom.setAttribute('aria-label', `Open ${name}`);
        dom.title = url || '';
      };
      draw();
      dom.addEventListener('click', () => { if (isSafeNavUrl(now.attrs.url)) window.open(now.attrs.url, '_blank', 'noopener,noreferrer'); });
      declareControl(dom, { id: 'canvas.bookmark', label: 'Open Link' });

      // A new one asks for its page's own name, once, when a tool that reads the web is on.
      const asked: string = now.attrs.url;
      if (now.attrs.title === null && isSafeNavUrl(asked) && editor.isEditable) {
        void Promise.resolve(this.options.live?.executeCommand('links.readTitle', asked)).catch(() => '').then((said) => {
          const pos = editor.isDestroyed || typeof getPos !== 'function' ? undefined : getPos();
          if (typeof pos !== 'number' || now.attrs.url !== asked || now.attrs.title !== null) return;
          const name = typeof said === 'string' ? said.trim() : '';
          editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'title', name).setMeta('addToHistory', false));
        });
      }

      return {
        dom,
        update(next: any) { if (next.type.name !== 'bookmark') return false; now = next; draw(); return true; },
        ignoreMutation: () => true,
      };
    };
  },
});
