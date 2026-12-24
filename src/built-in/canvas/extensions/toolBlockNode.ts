// toolBlockNode.ts — a block another tool brings to the page
//
// The canvas knows no tool's blocks. A tool registers its blocks through
// `api.canvas.registerBlock` while it runs (api/bridges/canvasBlocksBridge.ts)
// and they appear in the / menu ("From your tools"). In the page every such
// block is this one node, holding which block it is, its settings and the
// tool's name. The canvas draws the frame (title, the tool's buttons,
// Edit… from the block's settings); the tool draws the body.
//
// A tool turned off (or removed) takes its blocks out of the / menu; blocks
// already in pages keep their settings and say which tool they need, and
// come back as they were when it is turned on again.

import { Node, mergeAttributes } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import {
  getContributedBlock, onDidChangeContributedBlocks,
  type CanvasBlockAction, type CanvasBlockHandle, type ContributedCanvasBlock, type SlashContribution,
} from '../../../api/bridges/canvasBlocksBridge.js';
import { toolBlockReadable } from '../../../api/bridges/toolBlockReading.js';
import { getContributedInline } from '../../../api/bridges/canvasInlinesBridge.js';
import './toolBlock.css';
import { createSizeEdge } from '../../../ui/sizeEdge.js';
import { registerKeyboardResize } from '../../../ui/keyboardResize.js';
import { createIconElement } from '../../../ui/iconRegistry.js';
import { openBlockPopover, popoverRow, selectControl, textControl, blockEditButton, setBlockAttrs, focusBlock } from './liveBlock.js';

export const TOOL_BLOCK = 'toolBlock';

function parseConfig(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

/** The least and most a sizable block's body can be set to, and one arrow key's step (px). */
export const BLOCK_HEIGHT_MIN = 120;
export const BLOCK_HEIGHT_MAX = 10000;
const BLOCK_HEIGHT_STEP = 16;
/** A block that fills the pane: never shorter than this, and this much is left under it for the line the page keeps after a block (px). */
const FILL_HEIGHT_MIN = 240;
const FILL_FOOT_MIN = 56;

/** A kept height within the limits, or null (as tall as its content). */
function keptHeight(raw: unknown): number | null {
  const n = Math.round(Number(raw));
  return raw !== null && raw !== undefined && raw !== '' && Number.isFinite(n) && n > 0 ? Math.min(BLOCK_HEIGHT_MAX, Math.max(BLOCK_HEIGHT_MIN, n)) : null;
}

/** The note a block shows while its tool is not running. */
export function missingToolNote(from: string): string {
  return from
    ? `This block comes from ${from}, which is turned off. Turn it on in Tools to see it.`
    : 'The tool this block comes from is turned off.';
}

/** What a reader (export, the AI) sees of a tool block. */
export function readableToolBlock(attrs: { blockType?: unknown; config?: unknown; from?: unknown }): string {
  const said = toolBlockReadable(attrs.blockType, attrs.config);
  if (said) return said;
  const c = getContributedBlock(String(attrs.blockType ?? ''));
  if (c) return `[${c.registration.label}]`;
  return `[Block from ${String(attrs.from || 'a tool that is turned off')}]`;
}

/** The node a contributed block is inserted as. A piece that goes inside a line (`inline`) is its own node (toolInlineNode.ts), put in by insertInlineContribution once he has said what it shows. */
export function toolBlockContent(c: SlashContribution, config: Record<string, unknown> = {}): { type: string; attrs: Record<string, unknown> } {
  if (c.inline) return { type: 'toolInline', attrs: { inlineType: c.registration.typeId, config, from: c.ownerName } };
  return { type: TOOL_BLOCK, attrs: { blockType: c.registration.typeId, config: { ...c.registration.defaultConfig }, from: c.ownerName } };
}

/**
 * Put a tool's inline piece in at `range` (the "/query" he typed): the
 * query goes, he is asked what the piece shows (the tool's `pick`), and the
 * piece is put in where the caret is, whole, as one step he can undo.
 * Nothing chosen puts nothing in. False when `c` is not an inline piece.
 */
export async function insertInlineContribution(editor: any, range: { from: number; to: number }, c: SlashContribution): Promise<boolean> {
  if (!c.inline) return false;
  editor.chain().deleteRange(range).run();
  const picked = await getContributedInline(c.registration.typeId)?.registration.pick().catch((err: unknown) => { console.error('[Canvas] an inline piece could not ask:', err); return undefined; });
  if (picked && Object.keys(picked).length && !editor.isDestroyed) editor.chain().focus().insertContent(toolBlockContent(c, picked)).run();
  else if (!editor.isDestroyed) editor.commands.focus();
  return true;
}

// A page locked or unlocked while open changes the editor's editable prop with no 'update' event (pageChrome),
// so the blocks of each editor hear it from the view itself.
const editableWatchers = new WeakMap<object, Set<() => void>>();

let panelIds = 0;

export const ToolBlock = Node.create({
  name: TOOL_BLOCK,
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      blockType: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-block-type') ?? '',
        renderHTML: (a: Record<string, unknown>) => ({ 'data-block-type': String(a.blockType ?? '') }),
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
      // A sizable block's own size on this page: a height he set (none: as tall as its content), and the page's full width.
      height: {
        default: null,
        parseHTML: (el: HTMLElement) => keptHeight(el.getAttribute('data-height')),
        renderHTML: (a: Record<string, unknown>) => (keptHeight(a.height) === null ? {} : { 'data-height': String(keptHeight(a.height)) }),
      },
      wide: {
        default: false,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-wide') === 'true',
        renderHTML: (a: Record<string, unknown>) => (a.wide === true ? { 'data-wide': 'true' } : {}),
      },
      // The block fills the pane (a page that is one block): the page's width, and down to the pane's bottom.
      fill: {
        default: false,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-fill') === 'true',
        renderHTML: (a: Record<string, unknown>) => (a.fill === true ? { 'data-fill': 'true' } : {}),
      },
    };
  },

  parseHTML() { return [{ tag: `div[data-type="${TOOL_BLOCK}"]` }]; },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': TOOL_BLOCK, class: 'canvas-toolblock' })];
  },

  addProseMirrorPlugins() {
    return [new Plugin({
      view: (view) => {
        let was = view.editable;
        return { update: (v) => { if (v.editable === was) return; was = v.editable; for (const fn of [...(editableWatchers.get(v) ?? [])]) fn(); } };
      },
    })];
  },

  addNodeView() {
    return ({ node, editor, getPos }: any) => {
      let current = node;
      const dom = document.createElement('div');
      dom.className = 'canvas-toolblock';
      dom.setAttribute('data-type', TOOL_BLOCK);
      dom.contentEditable = 'false';
      // No bar over the block (as Notion shows a custom block): a ••• at its top right, seen on hover or focus,
      // opens the list of everything the block can do. The title is the list's first line.
      const bar = document.createElement('div');
      bar.className = 'canvas-toolblock__bar';
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'canvas-toolblock__more';
      more.title = 'Block Actions';
      more.setAttribute('aria-label', 'Block Actions');
      more.setAttribute('aria-expanded', 'false');
      more.append(createIconElement('ellipsis', 16));
      const panel = document.createElement('div');
      panel.className = 'canvas-toolblock__panel';
      panel.hidden = true;
      panel.id = `canvas-toolblock-panel-${++panelIds}`;
      more.setAttribute('aria-controls', panel.id);
      const title = document.createElement('span');
      title.className = 'canvas-toolblock__title';
      const actions = document.createElement('span');
      actions.className = 'canvas-toolblock__actions';
      const edit = blockEditButton('Edit…');
      panel.append(title, actions, edit);
      bar.append(more, panel);
      more.addEventListener('click', () => openPanel(panel.hidden));
      const openPanel = (open: boolean): void => {
        panel.hidden = !open;
        more.setAttribute('aria-expanded', String(open));
        dom.classList.toggle('canvas-toolblock--menu', open);
        if (open) (panel.querySelector<HTMLElement>('button:not([hidden])'))?.focus();
      };
      panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); openPanel(false); more.focus(); } });
      // A press anywhere else, or the focus leaving the block, closes it.
      const outside = (e: Event): void => { if (!panel.hidden && !bar.contains(e.target as globalThis.Node)) openPanel(false); };
      document.addEventListener('pointerdown', outside, true);
      // The pointer over a tool's frame is not :hover on the block, so the block keeps "pointed at" itself:
      // set on entering, kept while the pointer is still inside it (in a frame), dropped once the page sees it elsewhere.
      const pointed = (on: boolean): void => { dom.classList.toggle('canvas-toolblock--pointed', on); };
      dom.addEventListener('pointerenter', () => pointed(true));
      dom.addEventListener('pointerleave', (e) => { const r = dom.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) pointed(false); });
      const elsewhere = (e: Event): void => { if (!dom.contains(e.target as globalThis.Node)) pointed(false); };
      document.addEventListener('pointerover', elsewhere);
      bar.addEventListener('focusout', (e) => { if (!panel.hidden && !bar.contains(e.relatedTarget as globalThis.Node | null) && e.relatedTarget) openPanel(false); });
      const body = document.createElement('div');
      body.className = 'canvas-toolblock__body';
      dom.append(bar, body);

      let mounted: { entry: ContributedCanvasBlock; handle: CanvasBlockHandle | void } | null = null;

      const config = (): Record<string, unknown> => ({ ...(current.attrs.config ?? {}) });
      // Copies of the rendered block (not only ProseMirror's own) carry it whole.
      const stamp = (): void => {
        dom.setAttribute('data-block-type', String(current.attrs.blockType ?? ''));
        dom.setAttribute('data-config', JSON.stringify(current.attrs.config ?? {}));
        dom.setAttribute('data-from', String(current.attrs.from ?? ''));
        const h = keptHeight(current.attrs.height);
        if (h === null) dom.removeAttribute('data-height'); else dom.setAttribute('data-height', String(h));
        if (current.attrs.wide === true) dom.setAttribute('data-wide', 'true'); else dom.removeAttribute('data-wide');
        if (current.attrs.fill === true) dom.setAttribute('data-fill', 'true'); else dom.removeAttribute('data-fill');
      };

      const note = (text: string): void => {
        body.replaceChildren();
        const n = document.createElement('div');
        n.className = 'canvas-toolblock__note';
        n.textContent = text;
        body.appendChild(n);
      };

      // A button named as before stays the same element: the focus on it, or a
      // dialog waiting to give the focus back to it, is not lost when a block redraws its bar.
      const shown = new Map<string, { button: HTMLElement; run: (button: HTMLElement) => void }>();
      // The tool's buttons, then the canvas's own for a sizable block (Fit Content while a height is kept, Full Width).
      let toolActions: readonly CanvasBlockAction[] = [];
      let sizeActions: readonly CanvasBlockAction[] = [];
      const setActions = (mine: readonly CanvasBlockAction[]): void => { toolActions = mine; drawActions(); };
      const syncEmpty = (): void => { bar.toggleAttribute('data-empty', toolActions.length + sizeActions.length === 0 && edit.hidden); };
      const drawActions = (): void => {
        const list = [...toolActions, ...sizeActions];
        const same = list.length === shown.size && list.every((a, i) => [...shown.keys()][i] === a.label);
        if (!same) {
          const had = [...shown.entries()].find(([, v]) => v.button === document.activeElement)?.[0];
          const hadAt = had === undefined ? -1 : [...shown.keys()].indexOf(had);
          const kept = new Map(shown);
          shown.clear();
          actions.replaceChildren();
          // A prominent action (Done while a source is open) sits in the bar itself, before the •••.
          for (const b of bar.querySelectorAll(':scope > .canvas-live-edit')) b.remove();
          for (const a of list) {
            if (shown.has(a.label)) continue;
            const entry = kept.get(a.label) ?? { button: blockEditButton(a.label), run: a.run };
            if (!kept.has(a.label)) entry.button.addEventListener('click', () => {
              // A dialog or menu it opens is placed by, and gives the focus back to, what stays on screen: the •••.
              const inPanel = panel.contains(entry.button);
              if (inPanel) { openPanel(false); more.focus(); }
              try { entry.run(inPanel ? more : entry.button); } catch (err) { console.error('[Canvas] Block action failed:', err); }
            });
            shown.set(a.label, entry);
            if (a.prominent) bar.insertBefore(entry.button, more); else actions.appendChild(entry.button);
          }
          // The focused button kept, or, when pressing it replaced it (Save becomes Use Own Copy), the one now in its place.
          if (had !== undefined) (shown.get(had)?.button ?? [...shown.values()][Math.min(hadAt, shown.size - 1)]?.button)?.focus();
        }
        syncEmpty();
        for (const a of list) {
          const entry = shown.get(a.label);
          if (!entry) continue;
          entry.run = a.run;
          // The canvas's own size buttons: the styles hide them on a page that cannot be changed.
          entry.button.toggleAttribute('data-size-action', sizeActions.includes(a));
          // A toggle says which way it is.
          if (a.pressed === undefined) entry.button.removeAttribute('aria-pressed'); else entry.button.setAttribute('aria-pressed', String(a.pressed));
        }
      };

      const unmount = (): void => {
        if (!mounted) return;
        try { mounted.handle?.dispose?.(); } catch (err) { console.error('[Canvas] Block dispose failed:', err); }
        mounted = null;
        setActions([]);
        body.replaceChildren();
      };

      const mount = (): void => {
        const entry = getContributedBlock(String(current.attrs.blockType ?? '')) ?? null;
        if (mounted && mounted.entry === entry) return;
        unmount();
        edit.hidden = true;
        if (!entry) {
          title.textContent = String(current.attrs.from || 'Block');
          note(missingToolNote(String(current.attrs.from ?? '')));
          return;
        }
        const reg = entry.registration;
        title.textContent = reg.label;
        edit.hidden = !reg.settings;
        syncEmpty();
        // The tool's name may have changed (a rename): keep the note right.
        if (current.attrs.from !== entry.ownerName && editor.isEditable) {
          queueMicrotask(() => setBlockAttrs(editor, getPos, { from: entry.ownerName }));
        }
        try {
          const handle = reg.render(body, {
            get config() { return config(); },
            get editable() { return editor.isEditable; },
            setConfig: (patch, opts) => { if (editor.isEditable) setBlockAttrs(editor, getPos, { config: { ...config(), ...patch } }, opts); },
            setTitle: (text) => { title.textContent = text; },
            setActions,
            showNote: note,
          });
          mounted = { entry, handle };
        } catch (err) {
          console.error(`[Canvas] Block "${reg.typeId}" failed to draw:`, err);
          mounted = { entry, handle: undefined };
          note(`${entry.ownerName} could not show this block.`);
        }
      };

      // Its height on screen; before it is laid out, the height kept for it.
      const bodyHeight = (): number => Math.round(body.getBoundingClientRect().height) || keptHeight(current.attrs.height) || 0;
      const setHeight = (h: number | null): void => { if (editor.isEditable) setBlockAttrs(editor, getPos, { height: h }, { ownStep: true }); };
      const sizable = (): boolean => !!mounted?.entry?.registration.sizable;
      // The bottom edge of a sizable block (its tool says so): dragged or stepped to a height that is kept.
      const edge = createSizeEdge(dom, {
        label: 'Block height', min: BLOCK_HEIGHT_MIN, max: BLOCK_HEIGHT_MAX, step: BLOCK_HEIGHT_STEP,
        value: bodyHeight,
        enabled: () => sizable() && editor.isEditable && current.attrs.fill !== true,
        // A frame inside the body would take the pointer's moves: the body is out of its way while the edge is dragged (toolBlock.css).
        onPreview: (h) => { dom.classList.add('canvas-toolblock--sized'); body.style.height = `${h}px`; },
        onChange: (h) => setHeight(h),
        onDragEnd: () => applySize(),
      });
      const size = edge.element;
      size.classList.add('canvas-toolblock__size');
      // As wide as the page's content area, not the text column: only for a block that sits in the page itself (not in a column).
      let widthWatch: ResizeObserver | null = null;
      const layoutWide = (): void => {
        // The block's parent is the page itself once it is on screen (in a column it is the column).
        const root = dom.parentElement?.classList.contains('ProseMirror') ? dom.parentElement : null;
        const filled = current.attrs.fill === true && sizable();
        const wrapper = (current.attrs.wide === true || filled) && sizable() && root ? root.closest<HTMLElement>('.canvas-editor-wrapper') : null;
        if (!wrapper || !root) { dom.style.width = ''; dom.style.marginLeft = ''; if (filled) body.style.height = `${FILL_HEIGHT_MIN}px`; return; }
        if (filled) {
          // Down to the pane's bottom: the pane's height less what is above the body and what is under it
          // (the block's own border, whatever follows it, the page's foot; at least a line, which the page adds after a block).
          const last = root.lastElementChild as HTMLElement | null;
          const bodyBox = body.getBoundingClientRect();
          const above = bodyBox.top - wrapper.getBoundingClientRect().top + wrapper.scrollTop;
          const foot = Number.parseFloat(getComputedStyle(root).paddingBottom) || 0;
          const under = Math.max(FILL_FOOT_MIN, (last ? last.getBoundingClientRect().bottom + (Number.parseFloat(getComputedStyle(last).marginBottom) || 0) : bodyBox.bottom) - bodyBox.bottom + foot);
          body.style.height = `${Math.max(FILL_HEIGHT_MIN, Math.floor(wrapper.clientHeight - above - under - 1))}px`;
        }
        const cs = getComputedStyle(root);
        const pad = (Number.parseFloat(cs.paddingLeft) || 0) + (Number.parseFloat(cs.paddingRight) || 0);
        const column = root.clientWidth - pad;
        const room = wrapper.clientWidth - pad;
        if (room > column + 1) { dom.style.width = `${room}px`; dom.style.marginLeft = `${-(room - column) / 2}px`; }
        else { dom.style.width = ''; dom.style.marginLeft = ''; }
      };
      // A filled block's height depends on what is above and under it: worked out again, once for a burst, when the page changes.
      let fillTimer: ReturnType<typeof setTimeout> | null = null;
      const onPageChange = (): void => {
        fillTimer ??= setTimeout(() => { fillTimer = null; if (dom.isConnected) layoutWide(); }, 0);
      };
      let fillWatch = false;
      function applySize(): void {
        const can = sizable();
        const kept = can ? keptHeight(current.attrs.height) : null;
        const isFill = can && current.attrs.fill === true;
        const isWide = can && (current.attrs.wide === true || isFill);
        // A block that fills the pane has no height of its own: no edge, no Fit Content, and its width is the page's.
        size.hidden = !can || isFill;
        // Drawn whether or not the page can be changed just now: a lock put on or taken off while the page is open
        // redraws no block, so the buttons check when pressed and the styles hide them on a page that cannot be changed.
        const fillAction = { label: 'Fill Page', pressed: isFill, run: () => { if (editor.isEditable) setBlockAttrs(editor, getPos, { fill: current.attrs.fill !== true }, { ownStep: true }); } };
        sizeActions = !can ? [] : isFill ? [fillAction] : [
          // Fit Content goes with the height: the focus it had moves to the edge the height was set by.
          ...(kept !== null ? [{ label: 'Fit Content', run: () => { if (!editor.isEditable) return; const had = shown.get('Fit Content')?.button === document.activeElement; setHeight(null); if (had) size.focus(); } }] : []),
          { label: 'Full Width', pressed: isWide, run: () => { if (editor.isEditable) setBlockAttrs(editor, getPos, { wide: current.attrs.wide !== true }); } },
          fillAction,
        ];
        drawActions();
        dom.classList.toggle('canvas-toolblock--sized', kept !== null || isFill);
        dom.classList.toggle('canvas-toolblock--wide', isWide);
        dom.classList.toggle('canvas-toolblock--fill', isFill);
        if (!isFill) body.style.height = kept === null ? '' : `${kept}px`;
        edge.refresh();
        const wrapper = isWide ? dom.closest<HTMLElement>('.canvas-editor-wrapper') : null;
        // The pane's width, and the page's own column (its Full Width setting changes the column, not the pane).
        if (wrapper && !widthWatch && typeof ResizeObserver !== 'undefined') { widthWatch = new ResizeObserver(layoutWide); widthWatch.observe(wrapper); if (dom.parentElement) widthWatch.observe(dom.parentElement); }
        if (!wrapper && widthWatch) { widthWatch.disconnect(); widthWatch = null; }
        if (isFill !== fillWatch) { fillWatch = isFill; if (isFill) editor.on('update', onPageChange); else editor.off('update', onPageChange); }
        layoutWide();
      }

      stamp();
      mount();
      applySize();
      // In a page still being put on screen the block has no parent yet: its width is set once it has.
      // By a timer, not a frame: a window that draws nothing new makes no frame to wait for.
      let waits = 0;
      let placing: ReturnType<typeof setTimeout> | null = null;
      const whenPlaced = (): void => {
        placing = null;
        if (dom.isConnected) { applySize(); return; }
        if (++waits < 60) placing = setTimeout(whenPlaced, Math.min(16 * waits, 250));
      };
      if (current.attrs.wide === true || current.attrs.fill === true) placing = setTimeout(whenPlaced, 0);
      const sub = onDidChangeContributedBlocks(() => { mount(); applySize(); });

      const keyResize = registerKeyboardResize(dom, { axis: 'height', resize: (d) => {
        if (!sizable() || !editor.isEditable || current.attrs.fill === true) return undefined;
        const now = bodyHeight(), next = Math.min(BLOCK_HEIGHT_MAX, Math.max(BLOCK_HEIGHT_MIN, now + d));
        if (next === now) return false;
        setHeight(next);
        return true;
      } });

      edit.addEventListener('click', () => {
        const reg = mounted?.entry.registration;
        if (!reg?.settings || !editor.isEditable) return;
        const fields = Object.entries(reg.settings.fields);
        void Promise.all(fields.map(async ([, f]) => (typeof f.options === 'function' ? f.options().catch(() => []) : f.options ?? []))).then((opts) => {
          openBlockPopover(edit, reg.settings!.title, (pop, close) => {
            const now = config();
            const controls = fields.map(([key, f], i) => {
              let control: HTMLSelectElement | HTMLInputElement;
              if (f.type === 'enum') {
                control = selectControl(opts[i], String(now[key] ?? ''));
              } else {
                control = textControl(String(now[key] ?? ''), f.placeholder ?? '');
                if (f.type === 'number') control.type = 'number';
              }
              control.setAttribute('aria-label', f.label);
              popoverRow(pop, f.label, control);
              return [key, f, control] as const;
            });
            const done = document.createElement('button');
            done.type = 'button';
            done.className = 'canvas-live-popover__primary';
            done.textContent = 'Done';
            done.addEventListener('click', () => {
              const patch: Record<string, unknown> = {};
              for (const [key, f, control] of controls) patch[key] = f.type === 'number' ? Number(control.value) : control.value;
              setBlockAttrs(editor, getPos, { config: { ...config(), ...patch } });
              close();
            });
            pop.appendChild(done);
          }, () => focusBlock(editor, getPos));
        });
      });

      // A lock put on or taken off while the page is open: the block is told, as for new settings, so it can redraw its buttons.
      let wasEditable = editor.isEditable;
      const onEditable = (): void => {
        if (editor.isEditable === wasEditable) return;
        wasEditable = editor.isEditable;
        if (!mounted) return;
        if (mounted.handle?.update) {
          try { mounted.handle.update(config()); } catch (err) { console.error('[Canvas] Block update failed:', err); }
        } else { unmount(); mount(); }
      };
      const watchers = editableWatchers.get(editor.view) ?? new Set<() => void>();
      editableWatchers.set(editor.view, watchers);
      watchers.add(onEditable);

      return {
        dom,
        update(updated: any) {
          if (updated.type.name !== TOOL_BLOCK) return false;
          const before = current;
          current = updated;
          stamp();
          applySize();
          if (updated.attrs.blockType !== before.attrs.blockType) { mount(); applySize(); return true; }
          if (JSON.stringify(updated.attrs.config) !== JSON.stringify(before.attrs.config) && mounted) {
            if (mounted.handle?.update) {
              try { mounted.handle.update(config()); } catch (err) { console.error('[Canvas] Block update failed:', err); }
            } else { unmount(); mount(); }
          }
          return true;
        },
        // The tool's content is its own: keys, clicks and fields inside stay there.
        stopEvent: (e: Event) => {
          const t = e.target as HTMLElement | null;
          return !!t && (body.contains(t) || size.contains(t) || !!t.closest?.('button'));
        },
        ignoreMutation: () => true,
        destroy() { sub.dispose(); keyResize.dispose(); edge.dispose(); widthWatch?.disconnect(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('pointerover', elsewhere); editor.off('update', onPageChange); watchers.delete(onEditable); if (fillTimer) clearTimeout(fillTimer); if (placing) clearTimeout(placing); unmount(); },
      };
    };
  },
});
