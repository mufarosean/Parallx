// calloutNode.ts — Notion-style Callout block node
//
// A colored info box with an SVG icon and rich content.
// Rendered as <div data-type="callout"> with a non-editable icon and editable content area.

import { Node, mergeAttributes } from '@tiptap/core';
import { declareControl } from '../../../ui/kit.js';
import { resolvePageIcon, svgIcon } from '../config/blockRegistry.js';

// ─── Options ────────────────────────────────────────────────────────────────

export interface CalloutOptions {
  readonly showIconPicker?: (options: {
    anchor: HTMLElement;
    showSearch?: boolean;
    showRemove?: boolean;
    iconSize?: number;
    onSelect: (iconId: string) => void;
    onRemove?: () => void;
  }) => void;
}

// ─── TipTap Command Augmentation ────────────────────────────────────────────
declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { emoji?: string }) => ReturnType;
      toggleCallout: (attrs?: { emoji?: string }) => ReturnType;
      unsetCallout: () => ReturnType;
    };
  }
}

/** What a callout says before it is read, by its icon: its color comes with it. */
const KINDS: Record<string, string> = { warning: 'careful', alert: 'careful', 'triangle-alert': 'careful', 'octagon-alert': 'wrong', 'x-circle': 'wrong', 'circle-x': 'wrong', ban: 'wrong', bug: 'wrong', check: 'good', 'circle-check': 'good', info: 'know', note: 'know', help: 'know', question: 'know' };
export const calloutKind = (icon: string): string => KINDS[icon] ?? '';

export const Callout = Node.create<CalloutOptions>({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addOptions() {
    return {
      showIconPicker: undefined,
    };
  },

  addAttributes() {
    return {
      emoji: {
        default: 'lightbulb',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-emoji') || 'lightbulb',
        renderHTML: (attributes: Record<string, any>) => ({ 'data-emoji': attributes.emoji }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ HTMLAttributes }: { HTMLAttributes: Record<string, any> }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'callout',
        class: 'canvas-callout',
      }),
      [
        'span',
        {
          class: 'canvas-callout-emoji',
          contenteditable: 'false',
          'data-icon': HTMLAttributes['data-emoji'] || 'lightbulb',
        },
        '',
      ],
      ['div', { class: 'canvas-callout-content' }, 0],
    ];
  },

  addNodeView() {
    return ({ node, getPos, editor }: any) => {
      const dom = document.createElement('div');
      dom.classList.add('canvas-callout');
      dom.setAttribute('data-type', 'callout');

      const iconSpan = document.createElement('span');

      iconSpan.classList.add('canvas-callout-emoji');
      iconSpan.contentEditable = 'false';
      iconSpan.title = 'Change Icon';

      // Redraw only when the icon changes: redrawing on every update fed a
      // loop (the new SVG is a DOM mutation, which re-rendered the node),
      // and a click on the icon then hit an SVG already swapped out, so the
      // icon picker never opened.
      let renderedEmoji: string | null = null;
      const renderIcon = (emoji: string) => {
        if (emoji === renderedEmoji) return;
        renderedEmoji = emoji;
        const iconId = resolvePageIcon(emoji);
        iconSpan.innerHTML = svgIcon(iconId);
        dom.dataset.kind = calloutKind(iconId);
        const svg = iconSpan.querySelector('svg');
        if (svg) { svg.setAttribute('width', '20'); svg.setAttribute('height', '20'); }
      };

      const setEmoji = (emoji: string) => {
        if (typeof getPos !== 'function') return;
        const pos = getPos();
        const tr = editor.state.tr;
        tr.setNodeAttribute(pos, 'emoji', emoji);
        editor.view.dispatch(tr);
      };

      const openIconPicker = () => {
        if (!editor.isEditable) return;
        this.options.showIconPicker?.({
          anchor: iconSpan,
          showSearch: true,
          showRemove: false,
          iconSize: 22,
          onSelect: (id) => setEmoji(id),
        });
      };

      renderIcon(node.attrs.emoji);
      dom.appendChild(iconSpan);
      declareControl(iconSpan, { id: 'canvas.callout.icon', label: 'Change Icon' });

      iconSpan.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });
      iconSpan.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openIconPicker();
      });

      const contentDOM = document.createElement('div');
      contentDOM.classList.add('canvas-callout-content');
      dom.appendChild(contentDOM);

      return {
        dom,
        contentDOM,
        update(updatedNode: any) {
          if (updatedNode.type.name !== 'callout') return false;
          renderIcon(updatedNode.attrs.emoji);
          return true;
        },
        // The icon is ours, not document content.
        ignoreMutation(mutation: any) {
          return mutation.type !== 'selection' && !contentDOM.contains(mutation.target);
        },
        destroy() {
          // Icon picker is now registry-managed; no local cleanup needed.
        },
      };
    };
  },

  addCommands() {
    return {
      setCallout:
        (attrs?: { emoji?: string }) =>
        ({ commands }: any) =>
          commands.wrapIn(this.name, attrs),
      toggleCallout:
        (attrs?: { emoji?: string }) =>
        ({ commands }: any) =>
          commands.toggleWrap(this.name, attrs),
      unsetCallout:
        () =>
        ({ commands }: any) =>
          commands.lift(this.name),
    };
  },
});
