// rowSections.ts — the sections a database shows on the page of every one of
// its rows, between the page's properties and its own content.
//
// A kind of section comes from a tool (api.canvas.registerRowSection); the
// canvas names none. Which sections a database has, and what each keeps, is
// in the database's own settings (databaseMeta.ts), so one section is the
// same on every row's page. A kind whose tool is off leaves a note in its
// place and loses nothing.

import type { DatabaseDataService } from './databaseDataService.js';
import { getDatabaseConfig, updateDatabaseMeta, type IRowSection } from './databaseMeta.js';
import { setRowSectionActions } from './databaseCommands.js';
import { getContributedRowSection, getContributedRowSections, onDidChangeContributedRowSections, type CanvasRowSectionContext, type CanvasRowSectionHandle, type ContributedRowSection } from '../../../api/bridges/canvasRowSectionsBridge.js';
import { showConfirmModal } from '../../../api/notificationService.js';
import { createBlock } from '../../../ui/block.js';
import './rowSections.css';
import { createButton, createMenu } from '../../../ui/kit.js';

export const ADD_SECTION_COMMAND = 'canvas.rowSection.add';
const REMOVE_SECTION_COMMAND = 'canvas.rowSection.remove';

/** The database a row's page belongs to, as the sections need it. */
export interface IRowSectionsHome { readonly databaseId: string; readonly title: string; readonly isLocked: boolean }

export interface IRowSectionsHost {
  /** The key the Add a Section… button passes to its command. */
  readonly key: string;
  /** Show the sections of `home` (none for a page in no database); kept drawings are told of the change. */
  refresh(home: IRowSectionsHome | null): Promise<void>;
  dispose(): void;
}

interface IShown {
  section: IRowSection;
  readonly entry: ContributedRowSection | null;
  readonly el: HTMLElement;
  readonly remove: HTMLElement;
  handle: CanvasRowSectionHandle | null;
  /** The section's own writes on their way: what it kept is not undone by an older copy read back. */
  writing: number;
}

// The hosts and sections on screen now, by key: a button's command runs the one it names.
const _hosts = new Map<string, (anchor: HTMLElement) => void>();
const _removers = new Map<string, () => void>();
let _next = 0;
function listen(): void {
  setRowSectionActions(_hosts.size ? { add: (key, anchor) => _hosts.get(key)?.(anchor), remove: (key) => _removers.get(key)?.() } : null);
}

/** True when any running tool offers a kind of section. */
export function hasRowSectionKinds(): boolean { return getContributedRowSections().length > 0; }

/** Mount the sections' place after `after` (the page's properties). */
export function mountRowSections(after: HTMLElement, pageId: string, db: DatabaseDataService, onKindsChange: () => void): IRowSectionsHost {
  const key = `rows-${++_next}`;
  const host = createBlock(null, 'div', { className: 'canvas-row-sections' });
  after.after(host);
  const shown = new Map<string, IShown>();
  let home: IRowSectionsHome | null = null;
  let disposed = false;

  const write = async (change: (list: readonly IRowSection[]) => IRowSection[]): Promise<void> => {
    if (!home) return;
    const id = home.databaseId;
    await updateDatabaseMeta(db, id, { config: { rowSections: change((await getDatabaseConfig(db, id)).rowSections) } });
  };

  const drop = (id: string, keepKeyboard = false): void => {
    const s = shown.get(id);
    if (!s) return;
    // The button the keyboard was on goes with the section: it moves to the next section's, or to Add a Section….
    const had = keepKeyboard && s.el.contains(document.activeElement);
    shown.delete(id);
    _removers.delete(`${key}:${id}`);
    try { s.handle?.dispose?.(); } catch (err) { console.warn('[canvas] a row section failed to dispose:', err); }
    s.el.remove();
    if (had) (host.querySelector<HTMLElement>('.canvas-row-section__bar button:not([hidden])') ?? after.querySelector<HTMLElement>('.canvas-property-bar__add-section'))?.focus();
  };

  const build = (section: IRowSection): IShown => {
    const entry = getContributedRowSection(section.typeId) ?? null;
    const label = entry?.registration.label ?? (section.label || 'Section');
    const el = createBlock(null, 'section', { className: 'canvas-row-section', attrs: { 'data-section-type': section.typeId, 'aria-label': label } });
    const bar = createBlock(el, 'div', { className: 'canvas-row-section__bar' });
    createBlock(bar, 'span', { className: 'canvas-row-section__label', text: label });
    const remove = createButton(bar, { id: null, label: 'Remove Section', icon: 'trash', kind: 'ghost', size: 'sm', command: REMOVE_SECTION_COMMAND, args: [`${key}:${section.id}`] });
    const body = createBlock(el, 'div', { className: 'canvas-row-section__body' });
    const s: IShown = { section, entry, el, remove, handle: null, writing: 0 };
    _removers.set(`${key}:${section.id}`, () => {
      if (!home || home.isLocked) return;
      void showConfirmModal(document.body, {
        message: `Remove the "${label}" section?`,
        detail: `It is removed from the page of every row of "${home.title}", with what it keeps.`,
        confirmLabel: 'Remove',
        danger: true,
      }).then((ok) => { if (ok) void write((list) => list.filter((x) => x.id !== section.id)); });
    });
    if (!entry) {
      createBlock(body, 'p', { className: 'canvas-row-section__note', text: section.from
        ? `This section comes from ${section.from}, which is turned off. Turn it on in Tools to see it. What it keeps is kept.`
        : 'The tool this section comes from is turned off. What it keeps is kept.' });
      return s;
    }
    const ctx: CanvasRowSectionContext = {
      get databaseId() { return home?.databaseId ?? ''; },
      rowId: pageId,
      get editable() { return !!home && !home.isLocked; },
      get config() { return s.section.config; },
      async setConfig(patch) {
        if (!home || home.isLocked) throw new Error('This database is locked, so nothing can be kept.');
        s.section = { ...s.section, config: { ...s.section.config, ...patch } };
        s.writing++;
        try {
          await write((list) => list.map((x) => (x.id === section.id ? { ...x, config: { ...x.config, ...patch } } : x)));
        } finally { s.writing--; }
      },
    };
    try { s.handle = entry.registration.render(body, ctx) ?? null; }
    catch (err) { console.warn(`[canvas] row section "${section.typeId}" failed to draw:`, err); }
    return s;
  };

  const refresh = async (next: IRowSectionsHome | null): Promise<void> => {
    home = next;
    const list = next ? (await getDatabaseConfig(db, next.databaseId)).rowSections : [];
    if (disposed) return;
    for (const id of [...shown.keys()]) {
      const s = shown.get(id)!;
      const now = list.find((x) => x.id === id);
      if (!now || now.typeId !== s.section.typeId || (getContributedRowSection(s.section.typeId) ?? null) !== s.entry) drop(id, true);
    }
    let at: Element | null = null;
    for (const section of list) {
      let s = shown.get(section.id);
      if (s) {
        if (!s.writing) s.section = section;
        try { s.handle?.update?.(); } catch (err) { console.warn(`[canvas] row section "${section.typeId}" failed to update:`, err); }
      } else {
        s = build(section);
        shown.set(section.id, s);
      }
      s.remove.hidden = !next || next.isLocked;
      // Put in order without moving what is already in its place (a moved frame starts again).
      const want: Element | null = at ? at.nextElementSibling : host.firstElementChild;
      if (want !== s.el) host.insertBefore(s.el, want);
      at = s.el;
    }
  };

  _hosts.set(key, (anchor) => {
    if (!home || home.isLocked) return;
    const database = home;
    createMenu(anchor, { id: null, label: 'Add a Section', items: getContributedRowSections().map((c) => ({
      label: c.registration.label,
      icon: c.registration.icon,
      onSelect: () => { if (home === database) void write((list) => [...list, { id: crypto.randomUUID(), typeId: c.registration.typeId, from: c.ownerName, label: c.registration.label, config: {} }]); },
    })) });
  });
  listen();
  const kinds = onDidChangeContributedRowSections(() => { onKindsChange(); void refresh(home); });

  return {
    key,
    refresh,
    dispose() {
      disposed = true;
      kinds.dispose();
      for (const id of [...shown.keys()]) drop(id);
      _hosts.delete(key);
      listen();
      host.remove();
    },
  };
}
