// rowPropertiesSection.ts — the PROPERTY PANEL shown on EVERY canvas page
// (the same UI the pre-database PropertyBar had — same DOM classes, same
// stylesheet). Only the BACKEND changed: properties live in the page's HOME
// DATABASE, shared by all its member pages. SINGLE-HOME INVARIANT: a page
// belongs to at most one database; the panel IS that database's schema viewed
// from one row. The plumbing stays invisible:
//
//   - the Tags row is ALWAYS present — on a homeless page the first tag
//     lazily creates the workspace 'Tags' database and makes it the page's
//     home; on a page whose home lacks tags, it adds a Tags COLUMN to the
//     home (what a Notion user would do);
//   - created / modified render read-only from the page row itself;
//   - '+ Add property' adds a COLUMN to the page's home — or to the lazily
//     created 'Page properties' database (which becomes the home) when the
//     page has none.

import '../properties/propertyBar.css';
import type { IDisposable } from '../../../platform/lifecycle.js';
import { DisposableStore } from '../../../platform/lifecycle.js';
import type { DatabaseDataService } from './databaseDataService.js';
import type { IDatabaseProperty } from './databaseTypes.js';
import { applyFilter } from './databaseViewModel.js';
import { createPropertyEditor, createTypeIconElement } from '../properties/propertyEditors.js';
import { createReadOnlyEditor } from '../properties/propertyEditorsMore.js';
import { keptByLabel } from './keptColumns.js';
import { createIconElement } from '../../../ui/iconRegistry.js';
import type { IPropertyDefinition, PropertyType } from '../properties/propertyTypes.js';
import { showPropertyPicker } from '../properties/propertyPicker.js';
import { showConfirmModal } from '../../../api/notificationService.js';
import { addDisposableListener, attachPopupDismiss } from '../../../ui/dom.js';
import { dismissTooltipNow, showTooltipNow } from '../../../ui/tooltip.js';
import { createButton, sceneSlug } from '../../../ui/kit.js';
import { ADD_SECTION_COMMAND, hasRowSectionKinds, mountRowSections } from './rowSections.js';
import { parseStoredTime } from '../../../platform/storedTime.js';
import { appDateTimeString } from '../../../services/localTime.js';

const COLLAPSED_KEY = 'canvas.propertyBar.collapsed';

function readCollapsed(): boolean {
  try { return localStorage.getItem(COLLAPSED_KEY) === 'true'; } catch { return false; }
}
function writeCollapsed(value: boolean): void {
  try { localStorage.setItem(COLLAPSED_KEY, String(value)); } catch { /* non-fatal */ }
}

function asDefinition(prop: IDatabaseProperty): IPropertyDefinition {
  return { name: prop.name, type: prop.type, config: prop.config, sortOrder: prop.sortOrder, createdAt: '', updatedAt: '' };
}

function formatTimestamp(iso: string | undefined | null): string {
  if (!iso) return 'Empty';
  // The page row's times are SQLite UTC ('YYYY-MM-DD HH:MM:SS'): read as UTC, shown local.
  const ms = parseStoredTime(iso);
  if (!Number.isFinite(ms)) return String(iso);
  return appDateTimeString(ms, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

interface IHome {
  readonly databaseId: string;
  readonly title: string;
  readonly isLocked: boolean;
  readonly props: IDatabaseProperty[];
  readonly values: Record<string, unknown>;
}

/** The mounted panel: dispose it, or reveal it on a page that has none yet. */
export interface IRowPropertiesSection extends IDisposable {
  /** Show the panel on a page in no database, focused on its Tags row. */
  reveal(): void;
}

/**
 * Mount the property panel for `pageId` into `host` (before `beforeEl`:
 * title, properties, content). A page that belongs to no database has no
 * properties, so its panel stays hidden until `reveal()` (the header's Add
 * Properties) or until the page gains a database (a tag, a property).
 * The home's rows stay live as schema/values/membership change.
 */
export async function mountRowPropertiesSection(
  host: HTMLElement,
  pageId: string,
  db: DatabaseDataService,
  beforeEl?: HTMLElement | null,
  /** Open a member page from the "pages with X" popover. */
  openPage?: (pageId: string) => void,
  /** Page timestamps for the read-only created/modified rows. */
  getPageMeta?: () => Promise<{ createdAt: string; updatedAt: string } | null>,
  /** Told when the panel hides or shows, so the header can offer Add Properties. */
  onHiddenChange?: (hidden: boolean) => void,
): Promise<IRowPropertiesSection | null> {
  const disposables = new DisposableStore();
  let disposed = false;
  let revealed = false;
  let lastHidden: boolean | undefined;

  // ── Shell: the SAME structure/classes the PropertyBar used ──
  const root = document.createElement('div');
  root.className = 'canvas-property-bar';
  if (readCollapsed()) root.classList.add('collapsed');

  const header = document.createElement('div');
  header.className = 'canvas-property-bar__header';
  const headerLabel = document.createElement('span');
  headerLabel.textContent = 'Properties';
  header.appendChild(headerLabel);
  header.addEventListener('click', (e) => {
    // A button in the header does its own thing.
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    root.classList.toggle('collapsed');
    writeCollapsed(root.classList.contains('collapsed'));
  });
  root.appendChild(header);

  const body = document.createElement('div');
  body.className = 'canvas-property-bar__body';
  root.appendChild(body);

  // Hidden until the first render knows whether the page has properties, so
  // a plain page never flashes an empty panel above its first line.
  root.style.display = 'none';
  if (beforeEl && beforeEl.parentElement) beforeEl.parentElement.insertBefore(root, beforeEl);
  else host.prepend(root);

  // The sections the page's database shows on every row's page come after the panel; Add a Section… is in its header.
  let sectionsHome: { databaseId: string; title: string; isLocked: boolean } | null = null;
  let addSection: HTMLElement | null = null;
  const offerSections = (): void => { if (addSection) addSection.hidden = !sectionsHome || sectionsHome.isLocked || !hasRowSectionKinds(); };
  const sections = mountRowSections(root, pageId, db, () => offerSections());
  // No scene id: the same page can be open in two panes.
  addSection = createButton(header, { id: null, label: 'Add a Section…', icon: 'plus', kind: 'ghost', size: 'sm', command: ADD_SECTION_COMMAND, args: [sections.key] });
  addSection.classList.add('canvas-property-bar__add-section');
  addSection.hidden = true;
  disposables.add(sections);

  const applyHidden = (hasHome: boolean): void => {
    const hidden = !hasHome && !revealed;
    root.style.display = hidden ? 'none' : '';
    if (hidden !== lastHidden) {
      lastHidden = hidden;
      onHiddenChange?.(hidden);
    }
  };

  // A value a tool keeps says who keeps it to whoever has no hover: when the
  // keyboard's focus arrives on it, and on a tap or a click.
  const sayKept = (e: Event): void => {
    const shown = (e.target as HTMLElement | null)?.closest<HTMLElement>('.canvas-prop-readonly--kept');
    const words = shown?.getAttribute('aria-description');
    if (shown && words) showTooltipNow(shown, words);
  };
  disposables.add(addDisposableListener(body, 'focusin', sayKept));
  disposables.add(addDisposableListener(body, 'click', sayKept));
  disposables.add({ dispose: dismissTooltipNow });

  // ── "Pages with value X" popover ──
  let activePopover: HTMLElement | null = null;
  const closePopover = (): void => { activePopover?.remove(); activePopover = null; };
  disposables.add({ dispose: closePopover });

  const showPagesForValue = async (home: IHome, propertyName: string, value: string, anchor: HTMLElement): Promise<void> => {
    closePopover();
    const prop = home.props.find((p) => p.name === propertyName);
    if (!prop) return;
    const rows = applyFilter(await db.listRows(home.databaseId), {
      conjunction: 'and',
      // equals: pages that have this value (contains matched "art" in "party").
      rules: [{ propertyId: prop.id, op: 'equals', value }],
    }, () => prop.type).filter((r) => r.pageId !== pageId);

    const pop = document.createElement('div');
    pop.className = 'canvas-prop-value-popover';
    const popHeader = document.createElement('div');
    popHeader.className = 'canvas-prop-value-popover__header';
    popHeader.textContent = rows.length === 0 ? `No other pages with "${value}"` : `Pages with "${value}"`;
    pop.appendChild(popHeader);
    for (const r of rows.slice(0, 20)) {
      const item = document.createElement('button');
      item.className = 'canvas-prop-value-popover__item';
      item.textContent = r.title || 'Untitled';
      item.addEventListener('click', () => { closePopover(); openPage?.(r.pageId); });
      pop.appendChild(item);
    }
    document.body.appendChild(pop);
    const rect = anchor.getBoundingClientRect();
    pop.style.position = 'fixed';
    pop.style.left = `${Math.min(rect.left, window.innerWidth - 280)}px`;
    pop.style.top = `${rect.bottom + 4}px`;
    activePopover = pop;
    // Standard popup contract — the branch-local removal this replaces
    // leaked the capture listener whenever the popover closed any other
    // way (item click, re-open, section dispose).
    const detach = attachPopupDismiss(pop, closePopover);
    disposables.add({ dispose: detach });
  };

  // ── Row builders ──
  const buildRowShell = (key: string, type: string, labelText: string): { row: HTMLElement; value: HTMLElement } => {
    const row = document.createElement('div');
    row.className = 'canvas-property-row';
    row.dataset.propertyKey = key;
    const name = document.createElement('div');
    name.className = 'canvas-property-row__name';
    const typeIcon = createTypeIconElement(type, 16);
    typeIcon.classList.add('canvas-property-row__type-icon');
    name.appendChild(typeIcon);
    const label = document.createElement('span');
    label.className = 'canvas-property-row__label';
    label.textContent = labelText;
    name.appendChild(label);
    row.appendChild(name);
    const value = document.createElement('div');
    value.className = 'canvas-property-row__value';
    row.appendChild(value);
    return { row, value };
  };

  const createHomeRow = (home: IHome, prop: IDatabaseProperty): HTMLElement => {
    const { row, value } = buildRowShell(prop.name, prop.type, prop.name);
    // A column a tool keeps (keptColumns.ts) is read here, never edited or
    // cleared; the row says who keeps it. The column can still be deleted.
    const kept = keptByLabel(prop);
    if (kept) {
      const shown = createReadOnlyEditor(asDefinition(prop), home.values[prop.id] ?? null);
      shown.title = kept;
      shown.setAttribute('aria-description', kept);
      // Read-only, and still a stop for Tab: the keyboard's focus arriving, a tap or a click shows who keeps it (below), as resting the mouse does.
      shown.tabIndex = 0;
      shown.classList.add('canvas-prop-readonly--kept');
      value.appendChild(shown);
      row.appendChild(deleteDefinitionButton(home, prop));
      return row;
    }
    const editor = createPropertyEditor(asDefinition(prop), home.values[prop.id] ?? null, (newValue) => {
      db.setCellValue(home.databaseId, pageId, prop.id, newValue).catch((err) => {
        console.error(`[PropertyPanel] Failed to save property "${prop.name}":`, err);
      });
    }, {
      onValueClick: (propertyName, tagValue, anchor) => void showPagesForValue(home, propertyName, tagValue, anchor),
      sceneId: `canvas.property.${sceneSlug(prop.name)}`,
    });
    value.appendChild(editor);

    // × — clear this page's value (the column itself stays).
    const clearBtn = document.createElement('button');
    clearBtn.className = 'canvas-property-row__delete';
    clearBtn.textContent = '×';
    clearBtn.title = `Clear ${prop.name} on this page`;
    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      db.setCellValue(home.databaseId, pageId, prop.id, null).catch((err) => {
        console.error(`[PropertyPanel] Failed to clear property "${prop.name}":`, err);
      });
    });
    row.appendChild(clearBtn);

    row.appendChild(deleteDefinitionButton(home, prop));
    return row;
  };

  // 🗑 — delete the property (column) from the home database, everywhere.
  const deleteDefinitionButton = (home: IHome, prop: IDatabaseProperty): HTMLElement => {
    const deleteDefinitionBtn = document.createElement('button');
    deleteDefinitionBtn.className = 'canvas-property-row__delete-definition';
    deleteDefinitionBtn.title = `Delete property "${prop.name}" from "${home.title}" everywhere`;
    deleteDefinitionBtn.appendChild(createIconElement('trash', 14));
    deleteDefinitionBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void showConfirmModal(document.body, {
        message: `Delete the "${prop.name}" property?`,
        detail: `It is removed from the "${home.title}" database and every page that uses it.`,
        confirmLabel: 'Delete',
        danger: true,
      }).then((ok) => {
        if (ok) void db.deleteProperty(home.databaseId, prop.id);
      });
    });
    return deleteDefinitionBtn;
  };

  /** The always-present Tags row when the page's schema has no tags yet:
   *  homeless page → first tag creates/joins the 'Tags' database (it becomes
   *  the home); home without tags → adds a Tags COLUMN to the home. */
  const createSyntheticTagsRow = (home: IHome | null): HTMLElement => {
    const { row, value } = buildRowShell('tags', 'tags', 'Tags');
    const definition: IPropertyDefinition = { name: 'Tags', type: 'tags', config: { options: [] }, sortOrder: 0, createdAt: '', updatedAt: '' };
    const editor = createPropertyEditor(definition, [], (newValue) => {
      void (async () => {
        try {
          if (home) {
            const prop = await db.addProperty(home.databaseId, 'Tags', 'tags', { options: [] });
            await db.setCellValue(home.databaseId, pageId, prop.id, newValue);
          } else {
            const { databaseId, propertyId } = await db.ensureWorkspaceDatabase('tags', { name: 'Tags', type: 'tags', config: { options: [] } });
            await db.addExistingPageAsRow(databaseId, pageId);
            await db.setCellValue(databaseId, pageId, propertyId!, newValue);
          }
          // Events re-render; the row becomes a real home row.
        } catch (err) {
          console.error('[PropertyPanel] Failed to tag page:', err);
        }
      })();
    });
    value.appendChild(editor);
    return row;
  };

  /** Read-only created/modified rows (from the page row — no DB writes). */
  const createTimestampRow = (key: 'created' | 'modified', iso: string | undefined): HTMLElement => {
    const { row, value } = buildRowShell(key, 'datetime', key === 'created' ? 'Created' : 'Modified');
    const display = document.createElement('span');
    display.className = 'canvas-prop-date-trigger';
    display.style.pointerEvents = 'none';
    display.textContent = formatTimestamp(iso);
    value.appendChild(display);
    return row;
  };

  // ── Render ──
  let rendering = false;
  let renderQueued = false;
  let shownHomeId: string | null = null;
  let lastShowing: string | null = null;
  const render = async (): Promise<void> => {
    if (disposed) return;
    if (rendering) { renderQueued = true; return; }
    rendering = true;
    renderQueued = false;

    const homeId = await db.getHomeDatabaseForPage(pageId);
    shownHomeId = homeId;
    const [home, meta] = await Promise.all([
      (async (): Promise<IHome | null> => {
        if (!homeId) return null;
        const info = await db.getDatabase(homeId);
        return {
          databaseId: homeId,
          title: info?.title ?? 'Database',
          isLocked: info?.isLocked ?? false,
          props: await db.listProperties(homeId),
          values: await db.getRowValues(homeId, pageId),
        };
      })(),
      getPageMeta?.() ?? Promise.resolve(null),
    ]);
    if (disposed) { rendering = false; return; }
    applyHidden(!!home);
    sectionsHome = home ? { databaseId: home.databaseId, title: home.title, isLocked: home.isLocked } : null;
    offerSections();
    await sections.refresh(sectionsHome).catch((err) => console.warn('[canvas] the row sections failed:', err));
    if (disposed) { rendering = false; return; }

    // Nothing the rows show changed (a section kept something, a view was renamed): they stay as they are,
    // so a field being typed in keeps its focus and its text.
    const showing = JSON.stringify([home, meta]);
    if (showing === lastShowing) { rendering = false; if (renderQueued) { renderQueued = false; void render(); } return; }
    lastShowing = showing;

    // Adding a tag saves, and the save re-renders this section. Without this
    // the cursor would fall out of the tag field after every tag, so a second
    // tag (and any keystroke after Enter) would land on the page body.
    const active = document.activeElement as HTMLElement | null;
    const refocusKey = active?.classList.contains('canvas-prop-tag-input') && body.contains(active)
      ? (active.closest('.canvas-property-row') as HTMLElement | null)?.dataset.propertyKey?.toLowerCase()
      : undefined;

    body.textContent = '';

    // The home schema's rows — the page's row of its database, vertically.
    if (home) {
      for (const prop of home.props) body.appendChild(createHomeRow(home, prop));
    }

    // The Tags row is ALWAYS present — synthetic when the schema has none.
    const hasTagsRow = home?.props.some((p) => p.type === 'tags' && p.name.toLowerCase() === 'tags') ?? false;
    if (!hasTagsRow) body.appendChild(createSyntheticTagsRow(home));

    // created / modified — read-only, from the page itself.
    if (meta) {
      body.appendChild(createTimestampRow('created', meta.createdAt));
      body.appendChild(createTimestampRow('modified', meta.updatedAt));
    }

    // '+ Add property' — a COLUMN on the page's home; homeless pages get the
    // lazily-created 'Page properties' database as their home.
    const addBtn = document.createElement('button');
    addBtn.className = 'canvas-property-add';
    const addIcon = document.createElement('span');
    addIcon.className = 'canvas-property-add__icon';
    addIcon.textContent = '+';
    addBtn.appendChild(addIcon);
    const addLabel = document.createElement('span');
    addLabel.textContent = 'Add Property';
    addBtn.appendChild(addLabel);
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const existing = home ? home.props.map((p) => p.name) : [];
      showPropertyPicker(
        addBtn,
        existing,
        home ? home.props.map(asDefinition) : [],
        () => { /* every column of the home already applies to this page */ },
        (propName: string, type: PropertyType) => {
          void (async () => {
            try {
              const config = type === 'select' || type === 'tags' ? { options: [] } : {};
              if (home) {
                await db.addProperty(home.databaseId, propName, type, config);
              } else {
                const { databaseId } = await db.ensureWorkspaceDatabase('page-properties');
                await db.addExistingPageAsRow(databaseId, pageId);
                await db.addProperty(databaseId, propName, type, config);
              }
            } catch (err) {
              console.error(`[PropertyPanel] Failed to add property "${propName}":`, err);
            }
          })();
        },
      );
    });
    body.appendChild(addBtn);

    if (refocusKey) {
      const row = [...body.querySelectorAll<HTMLElement>('.canvas-property-row')]
        .find((r) => r.dataset.propertyKey?.toLowerCase() === refocusKey);
      row?.querySelector<HTMLInputElement>('.canvas-prop-tag-input')?.focus();
    }

    rendering = false;
    if (renderQueued) { renderQueued = false; void render(); }
  };

  // ── Live home + data reactivity ──
  // Only the page's own database matters (every panel used to rebuild on any
  // change to any database). A page without one re-renders only once a
  // change gives it one (tagging it, adding a property).
  const onChange = (databaseId: string): void => {
    if (shownHomeId) {
      if (databaseId === shownHomeId) void render();
      return;
    }
    void db.getHomeDatabaseForPage(pageId).then((id) => { if (id && !disposed) void render(); }).catch(() => { /* next change retries */ });
  };
  disposables.add(db.onDidChangeRows(onChange));
  disposables.add(db.onDidChangeStructure(onChange));
  await render();

  return {
    reveal: () => {
      if (disposed) return;
      revealed = true;
      applyHidden(true);
      if (root.classList.contains('collapsed')) {
        root.classList.remove('collapsed');
        writeCollapsed(false);
      }
      body.querySelector<HTMLInputElement>('.canvas-prop-tag-input')?.focus();
    },
    dispose: () => {
      disposed = true;
      disposables.dispose();
      root.remove();
    },
  };
}
