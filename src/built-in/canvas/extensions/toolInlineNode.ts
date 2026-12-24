// toolInlineNode.ts — a piece another tool puts inside a line of a page
//
// The canvas knows no tool's inline pieces. A tool registers them through
// `api.canvas.registerInline` while it runs (api/bridges/canvasInlinesBridge.ts)
// and they appear in the / menu beside its blocks. In the page every such
// piece is this one node, inside the text, holding which piece it is, its
// settings and the tool's name. The tool draws it.
//
// Put in from the / menu, he is asked what the piece shows (the tool's
// `pick`) first, and it is put in whole, as one step (toolBlockNode.ts,
// insertInlineContribution); nothing chosen puts nothing in. A tool turned off takes its pieces out of the / menu;
// pieces already in pages keep their settings, say which tool they need, and
// come back as they were when it is turned on again.

import { Node, mergeAttributes } from '@tiptap/core';
import {
  getContributedInline, onDidChangeContributedInlines, toolInlineReadable,
  type CanvasInlineHandle, type ContributedCanvasInline,
} from '../../../api/bridges/canvasInlinesBridge.js';
import { createBlock } from '../../../ui/kit.js';
import './toolInline.css';

export const TOOL_INLINE = 'toolInline';

function parseConfig(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

/** What a piece says while its tool is not running. */
export function missingInlineNote(from: string): string {
  return from ? `This comes from ${from}, which is turned off. Turn it on in Tools to see it.` : 'The tool this comes from is turned off.';
}

/** What a reader (export, the index, the AI) sees of a tool's inline piece. */
export function readableToolInline(attrs: { inlineType?: unknown; config?: unknown; from?: unknown }): string {
  const said = toolInlineReadable(attrs.inlineType, attrs.config);
  if (said) return said;
  const c = getContributedInline(String(attrs.inlineType ?? ''));
  return c ? `[${c.registration.label}]` : `[From ${String(attrs.from || 'a tool that is turned off')}]`;
}

export const ToolInline = Node.create({
  name: TOOL_INLINE,
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      inlineType: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-inline-type') ?? '',
        renderHTML: (a: Record<string, unknown>) => ({ 'data-inline-type': String(a.inlineType ?? '') }),
      },
      config: {
        default: {},
        parseHTML: (el: HTMLElement) => parseConfig(el.getAttribute('data-config')),
        renderHTML: (a: Record<string, unknown>) => ({ 'data-config': JSON.stringify(a.config ?? {}) }),
      },
      from: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-from') ?? '',
        renderHTML: (a: Record<string, unknown>) => ({ 'data-from': String(a.from ?? '') }),
      },
    };
  },

  parseHTML() { return [{ tag: `span[data-type="${TOOL_INLINE}"]` }]; },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': TOOL_INLINE, class: 'canvas-toolinline' })];
  },

  // The node's text for anything that reads the page as text (copy, the editor's own getText).
  renderText({ node }) { return readableToolInline(node.attrs); },

  addNodeView() {
    return ({ node, editor, getPos }: any) => {
      let current = node;
      const dom = createBlock(null, 'span', { className: 'canvas-toolinline', attrs: { 'data-type': TOOL_INLINE, contenteditable: 'false' } });
      let mounted: { entry: ContributedCanvasInline; handle: CanvasInlineHandle | void; host: HTMLElement } | null = null;
      let asking = false;
      let gone = false;

      const position = (): number | null => { const p = typeof getPos === 'function' ? getPos() : undefined; return typeof p === 'number' ? p : null; };
      const setConfig = (patch: Record<string, unknown>): void => {
        const pos = position();
        if (pos === null || gone) return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, config: { ...(current.attrs.config ?? {}), ...patch } }));
      };
      const unmount = (): void => {
        if (!mounted) return;
        try { mounted.handle?.dispose?.(); } catch (err) { console.error('[Canvas] an inline piece failed to close:', err); }
        mounted = null;
      };

      /** A piece with no settings (one left unfinished): a double-click asks what it shows. Never asked unbidden: redoing or undoing a step must not open a question. */
      const ask = async (): Promise<void> => {
        const entry = getContributedInline(String(current.attrs.inlineType ?? ''));
        if (asking || !entry || !editor.isEditable || Object.keys((current.attrs.config ?? {}) as object).length) return;
        asking = true;
        let picked: Record<string, unknown> | undefined;
        try { picked = await entry.registration.pick(); } catch (err) { console.error('[Canvas] an inline piece could not ask:', err); }
        asking = false;
        if (!gone && picked && Object.keys(picked).length) setConfig(picked);
      };
      dom.addEventListener('dblclick', () => void ask());
      let drawnConfig = '';

      const draw = (): void => {
        const entry = getContributedInline(String(current.attrs.inlineType ?? ''));
        dom.setAttribute('data-inline-type', String(current.attrs.inlineType ?? ''));
        if (!entry) {
          unmount();
          dom.replaceChildren();
          dom.classList.add('canvas-toolinline--off');
          dom.title = missingInlineNote(String(current.attrs.from ?? ''));
          dom.textContent = String(current.attrs.from || 'Tool off');
          return;
        }
        dom.classList.remove('canvas-toolinline--off');
        dom.removeAttribute('title');
        const config = (current.attrs.config ?? {}) as Record<string, unknown>;
        if (!Object.keys(config).length) {
          unmount();
          dom.replaceChildren();
          dom.classList.add('canvas-toolinline--off');
          dom.title = `Double-click to choose what this ${entry.registration.label} shows.`;
          dom.textContent = entry.registration.label;
          return;
        }
        const key = JSON.stringify(config);
        if (mounted && mounted.entry === entry) {
          // Drawn again for something else (the line around it changed): the tool is told only of new settings.
          if (key !== drawnConfig) { drawnConfig = key; try { mounted.handle?.update?.(config); } catch (err) { console.error('[Canvas] an inline piece failed to update:', err); } }
          return;
        }
        drawnConfig = key;
        unmount();
        dom.replaceChildren();
        const host = createBlock(dom, 'span', { className: 'canvas-toolinline__body' });
        let handle: CanvasInlineHandle | void = undefined;
        try { handle = entry.registration.render(host, { config, editable: editor.isEditable, setConfig }); } catch (err) { console.error('[Canvas] an inline piece failed to draw:', err); host.textContent = `[${entry.registration.label}]`; }
        mounted = { entry, handle, host };
      };

      const off = onDidChangeContributedInlines(() => { if (!gone) draw(); });
      draw();
      return {
        dom,
        update(next: any) {
          if (next.type.name !== TOOL_INLINE) return false;
          current = next;
          draw();
          return true;
        },
        // What the tool drew is its own: the editor does not read it as the page's text, and its keys and presses stay its.
        ignoreMutation: () => true,
        stopEvent: (e: Event) => e.type !== 'mousedown' && dom.contains(e.target as globalThis.Node | null) && (e.target as HTMLElement | null)?.closest?.('button, [role="button"], input') != null,
        destroy() { gone = true; off.dispose(); unmount(); },
      };
    };
  },
});
