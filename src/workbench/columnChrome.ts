// columnChrome.ts — what the column holds that is the app's own
//
// Around the tools (which the tools that are on contribute) and the open
// tool's list, the column has three things of its own: a Home row over the
// tools, Open (every editor that is open, whatever tool is showing), and at
// the foot, pinned, where tools are managed and Settings. This seats them in
// the sidebar part's slots. Each row runs a command; none names a tool the
// user can turn off.

import './openEditors.css';
import { DisposableStore, type IDisposable } from '../platform/lifecycle.js';
import type { ServiceCollection } from '../services/serviceCollection.js';
import { ICommandService, IEditorService } from '../services/serviceTypes.js';
import type { CommandService } from '../commands/commandRegistry.js';
import { DEFAULT_SECTION_ORDER, type ColumnSection, type SidebarPart } from '../parts/sidebarPart.js';
import { createButton, createIconButton, createMenu } from '../ui/kit.js';
import { whenClosedPanesSettle } from '../editor/editorPane.js';
import { createOpenEditorsView, type IOpenEditorsHost } from './openEditorsView.js';
import { SECTION_BOX_PREFIX, SECTION_NAMES } from './columnSections.js';
import { CONTAINER_DRAG_TYPE, type ContainerDragData } from '../platform/dragTypes.js';

/** Opens a section's menu (Move Up, Move Down, Restore Default Places); what each section's three dots run. */
export const SECTION_MENU_COMMAND = 'workbench.action.sidebarSectionMenu';
/** The same menu for the open tool's list, from its More Actions. */
export const MOVE_LIST_SECTION_COMMAND = 'workbench.action.moveToolListSection';
/** Every section of the column back in its default place. */
export const RESET_SECTIONS_COMMAND = 'workbench.action.resetSidebarSections';
/** Marks a drag as a section's, so the sidebar can tell it from a tool's while it is over it. */
export const SECTION_DRAG_TYPE = 'application/x-parallx-column-section';

/** Folds and unfolds Open; in the palette as View: Fold Open Editors. */
export const TOGGLE_OPEN_COMMAND = 'workbench.action.toggleOpenEditors';

/** The editor type of Home's tab (Home is a required built-in, the page the title bar's mark opens). */
const HOME_EDITOR_TYPE = 'home';

export function seatColumnChrome(sidebar: SidebarPart, services: ServiceCollection, requestSave: () => void): IDisposable {
  const store = new DisposableStore();
  const { toolsSlot, openSlot, openListSlot: list, footSlot } = sidebar;
  if (!toolsSlot || !openSlot || !list || !footSlot) return store;

  // Home, over the tools: the page the mark in the title bar opens.
  const home = createButton(null, { id: 'column.home', label: 'Home', icon: 'home', kind: 'ghost', command: 'home.open' });
  home.classList.add('column-row');
  toolsSlot.prepend(home);
  // Lit while Home is the tab in front. The tool whose list the column shows
  // keeps its mark (its list is still there), drawn quieter beside Home's.
  if (services.has(IEditorService)) {
    const editors = services.get(IEditorService);
    const mark = (): void => {
      const front = editors.activeEditor?.typeId === HOME_EDITOR_TYPE;
      home.classList.toggle('column-row--current', front);
      if (front) home.setAttribute('aria-current', 'page'); else home.removeAttribute('aria-current');
      sidebar.element.classList.toggle('sidebar--home-front', front);
    };
    mark();
    store.add(editors.onDidActiveEditorChange(mark));
  }

  // Open: its label folds it and carries the count; under it, a row an editor.
  const label = createButton(null, { id: 'column.open', label: 'Open', icon: 'chevron-down', kind: 'ghost', size: 'sm', title: 'Fold or unfold what is open', command: TOGGLE_OPEN_COMMAND });
  label.classList.add('column-open-label');
  openSlot.prepend(label);
  const says = (count: number): void => {
    const folded = openSlot.classList.contains('sidebar-open--folded');
    label.dataset.count = String(count);
    label.setAttribute('aria-expanded', String(!folded));
    label.setAttribute('aria-label', `Open, ${count} ${count === 1 ? 'editor' : 'editors'}`);
  };
  let count = 0;
  if (services.has(IEditorService)) {
    const editors = services.get(IEditorService);
    const host: IOpenEditorsHost = {
      get openEditors() { return editors.getOpenEditors(); },
      onDidChangeOpenEditors: (listener) => editors.onDidChangeOpenEditors(listener),
      focusEditor: (id) => editors.focusEditor(id),
      closeEditor: async (id) => {
        const open = editors.getOpenEditors().find((e) => e.id === id);
        if (!open) return false;
        const closed = await editors.closeEditor({ id } as never, open.groupId, false);
        await whenClosedPanesSettle();
        return closed;
      },
    };
    store.add(createOpenEditorsView(list, host, (n) => { count = n; says(n); }));
  }
  says(count);
  if (services.has(ICommandService)) {
    store.add((services.get(ICommandService) as unknown as CommandService).registerCommand({
      id: TOGGLE_OPEN_COMMAND,
      title: 'Fold Open Editors',
      category: 'View',
      handler: () => {
        openSlot.classList.toggle('sidebar-open--folded');
        says(count);
        requestSave();
      },
    }));
  }

  // Pinned at the foot: where tools are turned on and off, and Settings.
  for (const row of [
    { id: 'column.toolsAndExtensions', label: 'Tools and Extensions', icon: 'blocks', command: 'tools.showInstalled' },
    { id: 'column.settings', label: 'Settings', icon: 'settings', command: 'settings.open' },
  ]) {
    createButton(footSlot, { id: row.id, label: row.label, icon: row.icon, command: row.command, kind: 'ghost' }).classList.add('column-row', 'column-foot-row');
  }
  seatSectionMoves(sidebar, services, requestSave, store);
  return store;
}

/**
 * Every section of the sidebar moves the same way: the tools, Open, the open
 * tool's list, the two rows at the foot. A section is taken hold of by its
 * own top (the list by its name strip), or anywhere in it that is not itself
 * something to drag. Dropped elsewhere in the sidebar it takes that place;
 * dropped outside, it becomes a box of its own there. For the open tool's
 * list that box is the tool's own, the one its row dragged out of the tools
 * makes; the other three leave as `section:<name>`. Each section's three
 * dots carry the same moves as a menu, which is how the keys do it, and the
 * moves of the sidebar as a whole. Nothing can be closed; Restore Default
 * Places puts every section back.
 */
function seatSectionMoves(sidebar: SidebarPart, services: ServiceCollection, requestSave: () => void, store: DisposableStore): void {
  const movable = DEFAULT_SECTION_ORDER;
  /** The three that leave as a box of their own; the list leaves as its tool's. */
  const own = ['tools', 'open', 'foot'] as const;
  /** The tool whose list is showing, read from the lit row of the tools. */
  const openTool = (): string | undefined => sidebar.sectionElements('tools')[0]?.querySelector<HTMLElement>('.activity-bar-item.active')?.dataset.iconId;
  const boxId = (section: ColumnSection): string | undefined => section === 'view' ? openTool() : `${SECTION_BOX_PREFIX}${section}`;
  const run = (id: string, ...args: unknown[]): void => {
    if (services.has(ICommandService)) void services.get(ICommandService).executeCommand(id, ...args);
  };
  const dots = new Map<ColumnSection, HTMLElement>();
  for (const section of movable) {
    const host = sidebar.sectionElements(section)[0];
    if (!host) continue;
    host.draggable = true;
    host.dataset.section = section;
    // The list's name strip has its three dots already (More Actions, which opens this menu from Move This Section…).
    if (section === 'view') { const its = host.querySelector<HTMLElement>('.sidebar-header-action-btn'); if (its) dots.set(section, its); continue; }
    const more = createIconButton(null, { id: `column.section.${section}.more`, icon: 'ellipsis', title: `${SECTION_NAMES[section]}: Move…`, size: 'sm', command: SECTION_MENU_COMMAND, args: [section] });
    more.classList.add('column-section-more');
    // First in the section, so the keys reach its three dots before what it holds.
    host.prepend(more);
    dots.set(section, more);
    store.add(seatDotsOnRow(host, more, section === 'open'));
  }

  // The drag. A section carries the same payload a tool's list does, so the
  // layout offers it the same places outside the sidebar; inside the sidebar
  // the drop is a new place in the order, marked by a line.
  const column = sidebar.element;
  let dragged: ColumnSection | undefined;
  const clearMarks = (): void => { for (const el of column.querySelectorAll('.column-drop-before, .column-drop-after')) el.classList.remove('column-drop-before', 'column-drop-after'); };
  const targetAt = (e: DragEvent): { section: ColumnSection; before: boolean } | undefined => {
    const section = sidebar.sectionOf(e.target instanceof Element ? e.target : null);
    if (!section || section === dragged) return undefined;
    const els = sidebar.sectionElements(section);
    const top = els[0].getBoundingClientRect().top;
    const bottom = els[els.length - 1].getBoundingClientRect().bottom;
    return { section, before: e.clientY < (top + bottom) / 2 };
  };
  const onDragStart = (e: DragEvent): void => {
    // Only a drag that starts on the section itself: a tool's row inside it is its own drag.
    const origin = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('[draggable="true"]') : null;
    const section = origin?.dataset.section as ColumnSection | undefined;
    const id = section ? boxId(section) : undefined;
    if (!origin || !section || !movable.includes(section) || !e.dataTransfer) return;
    dragged = section;
    e.dataTransfer.setData(SECTION_DRAG_TYPE, section);
    if (id) e.dataTransfer.setData(CONTAINER_DRAG_TYPE, JSON.stringify({ containerId: id } satisfies ContainerDragData));
    e.dataTransfer.effectAllowed = 'move';
  };
  const onDragOver = (e: DragEvent): void => {
    if (!dragged || !e.dataTransfer?.types.includes(SECTION_DRAG_TYPE)) return;
    clearMarks();
    const at = targetAt(e);
    if (!at) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const els = sidebar.sectionElements(at.section);
    (at.before ? els[0] : els[els.length - 1]).classList.add(at.before ? 'column-drop-before' : 'column-drop-after');
  };
  const onDrop = (e: DragEvent): void => {
    if (!dragged) return;
    const at = targetAt(e);
    clearMarks();
    if (!at) return;
    e.preventDefault();
    e.stopPropagation();
    const order = sidebar.sectionOrder;
    sidebar.placeSection(dragged, at.before ? at.section : order[order.indexOf(at.section) + 1]);
    requestSave();
  };
  const onDragEnd = (): void => { dragged = undefined; clearMarks(); };
  // The sections' own elements hear the start wherever they are (in the sidebar or in a box).
  const hosts = movable.map((section) => sidebar.sectionElements(section)[0]).filter((el): el is HTMLElement => !!el);
  for (const host of hosts) host.addEventListener('dragstart', onDragStart);
  column.addEventListener('dragover', onDragOver);
  column.addEventListener('drop', onDrop);
  document.addEventListener('dragend', onDragEnd);
  store.add({ dispose: () => {
    for (const host of hosts) { host.removeEventListener('dragstart', onDragStart); host.draggable = false; }
    column.removeEventListener('dragover', onDragOver);
    column.removeEventListener('drop', onDrop);
    document.removeEventListener('dragend', onDragEnd);
  } });

  if (!services.has(ICommandService)) return;
  const commands = services.get(ICommandService) as unknown as CommandService;
  const restore = (): void => {
    for (const section of own) if (!sidebar.hasSection(section)) run('workbench.action.container.dock', boxId(section), 'left');
    sidebar.resetSections();
    requestSave();
  };
  store.add(commands.registerCommand({
    id: SECTION_MENU_COMMAND,
    title: 'Move a Sidebar Section…',
    category: 'View',
    handler: (_ctx, which?: unknown) => {
      const section = movable.find((id) => id === which) ?? 'tools';
      const anchor = dots.get(section) ?? sidebar.element;
      const here = sidebar.hasSection(section);
      const at = sidebar.sectionOrder.indexOf(section);
      const id = boxId(section);
      const out = (edge: 'left' | 'right' | 'bottom') => (): void => { if (!id) return; run('workbench.action.container.float', id); run('workbench.action.container.moveToEdge', id, edge); };
      const whole = (edge: 'left' | 'right' | 'bottom') => (): void => run('workbench.action.movePartToEdge', sidebar.id, edge);
      const atDefault = sidebar.sectionOrder.join() === DEFAULT_SECTION_ORDER.join() && own.every((s) => sidebar.hasSection(s));
      // While the menu is open its dots stay shown, and say so.
      const opener = dots.get(section);
      opener?.setAttribute('aria-expanded', 'true');
      createMenu(anchor, { id: 'column.section.menu', label: `${SECTION_NAMES[section]}: Move`, menu: { onClose: () => opener?.setAttribute('aria-expanded', 'false') }, items: [
        ...(here ? [
          { label: 'Move Up', icon: 'arrow-up', disabled: at <= 0, onSelect: () => { sidebar.moveSection(section, -1); requestSave(); } },
          { label: 'Move Down', icon: 'arrow-down', disabled: at >= sidebar.sectionOrder.length - 1, onSelect: () => { sidebar.moveSection(section, 1); requestSave(); } },
        ] : [
          { label: 'Return To Sidebar', icon: 'panel-left', onSelect: () => run('workbench.action.container.dock', id, 'left') },
        ]),
        { separator: true },
        { label: 'Move To Left Edge', disabled: !id, onSelect: out('left') },
        { label: 'Move To Right Edge', disabled: !id, onSelect: out('right') },
        { label: 'Move To Bottom Edge', disabled: !id, onSelect: out('bottom') },
        { separator: true },
        { label: 'Whole Sidebar', submenu: [
          { label: 'Move To Left Edge', onSelect: whole('left') },
          { label: 'Move To Right Edge', onSelect: whole('right') },
          { label: 'Move To Bottom Edge', onSelect: whole('bottom') },
        ] },
        { separator: true },
        { label: 'Restore Default Places', icon: 'rotate-ccw', disabled: atDefault, onSelect: restore },
      ] });
    },
  }));
  store.add(commands.registerCommand({
    id: MOVE_LIST_SECTION_COMMAND,
    title: 'Move the Tool List Section…',
    category: 'View',
    handler: () => run(SECTION_MENU_COMMAND, 'view'),
  }));
  store.add(commands.registerCommand({
    id: RESET_SECTIONS_COMMAND,
    title: 'Restore Sidebar Sections',
    category: 'View',
    handler: restore,
  }));
}

/** The rows of a section the three dots can sit on. */
/** From the centre of the mark at a row's end to the centre of the one beside it (the sidebar's two mark places, 20 and 46 px in). */
const MARK_STEP = 26;
const DOT_ROWS = '.column-row, .activity-bar-item, .column-open-label';

/**
 * A section's three dots sit on one of its rows, as part of it: at the row's
 * right end, centred on it, with no box of their own. In the tools and the
 * foot that is the row pointed at or holding the keys; in Open it is the
 * Open row itself, as its tab rows carry their own close. The row keeps its
 * highlight while the pointer is on its dots (`column-row--dots`); the dots'
 * ink follows the row's own state in frame.css, so a row lit or unlit under
 * them is read as it is. The place is measured inside the section, which
 * scrolls, and taken again when the section's size changes.
 */
function seatDotsOnRow(host: HTMLElement, more: HTMLElement, headerOnly: boolean): IDisposable {
  let row: HTMLElement | null = null;
  const first = (): HTMLElement | null => host.querySelector<HTMLElement>(DOT_ROWS);
  const place = (to: HTMLElement | null): void => {
    if (!to || !host.contains(to)) return;
    if (row !== to) { row?.classList.remove('column-row--dots'); row = to; to.classList.add('column-row--dots'); }
    const h = host.getBoundingClientRect();
    const r = to.getBoundingClientRect();
    if (!r.height) return;
    const size = more.getBoundingClientRect().height || r.height;
    // An absolute child of a scrolling box is placed from its padding edge, in its scrolled content.
    const top = r.top - (h.top + host.clientTop) + host.scrollTop + (r.height - size) / 2;
    // A row with a mark of its own at its end (Open's fold arrow) keeps it there: the dots stand beside it, one mark's step in.
    const mark = to.matches('.column-open-label') ? to.querySelector<SVGElement | HTMLElement>('svg')?.getBoundingClientRect() : undefined;
    const end = mark?.width ? mark.left + mark.width / 2 - MARK_STEP + size / 2 : r.right;
    const right = h.left + host.clientLeft + host.clientWidth - end;
    more.style.setProperty('--column-dots-top', `${Math.round(top)}px`);
    more.style.setProperty('--column-dots-right', `${Math.round(right)}px`);
  };
  /** The row they sit on now, or the first when that one has gone. */
  const replace = (): void => place(row && host.contains(row) ? row : first());
  const rowOf = (target: EventTarget | null): HTMLElement | null => (headerOnly ? first() : target instanceof Element ? target.closest<HTMLElement>(DOT_ROWS) : null);
  const onOver = (e: Event): void => { const to = rowOf(e.target); if (to) place(to); };
  // The dots are first in the section: reached by Tab before any row, they sit on the first.
  const onFocus = (e: Event): void => { if (e.target === more) replace(); else place(rowOf(e.target)); };
  host.addEventListener('pointerover', onOver);
  host.addEventListener('focusin', onFocus);
  const sized = new ResizeObserver(() => replace());
  sized.observe(host);
  return { dispose: () => { host.removeEventListener('pointerover', onOver); host.removeEventListener('focusin', onFocus); sized.disconnect(); row?.classList.remove('column-row--dots'); } };
}
