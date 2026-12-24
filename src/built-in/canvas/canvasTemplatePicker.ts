// canvasTemplatePicker.ts — what a new page starts with
//
// Two things, both made from the same templates (the built-in ones and the
// user's own, loaded from `<workspace>/.parallx/canvas-templates/`):
//
//   - The row of starts at the bottom of an empty page (`mountPageStarts`):
//     a button for each template and All Templates…. A press fills the page
//     that is open; the row goes as soon as the page holds anything.
//   - The list of every template (`showCanvasTemplatePicker`), a dialog
//     opened by All Templates… and by `canvas.showTemplatePicker`. It
//     resolves with what was chosen; the caller makes or fills the page.
//
// Icons come from the Parallx registry, through the kit's buttons.

import { createBlock, createButton, createSurface, sceneSlug } from '../../ui/kit.js';
import { keepTabInside } from '../../ui/dom.js';
import type { IDisposable } from '../../platform/lifecycle.js';
import type { CanvasPageTemplate, CanvasTemplateApi } from './canvasTemplates.js';
import { getAllCanvasTemplates } from './canvasTemplates.js';

export interface TemplatePickerResult {
  readonly template: CanvasPageTemplate | null;
  /** True iff the user picked "Manage Templates…" from the list. */
  readonly openedManager?: boolean;
  /** True iff the user asked for a blank page (null template, unlike Cancel). */
  readonly blank?: boolean;
}

/** Most templates the row of starts shows before All Templates… holds the rest. */
export const PAGE_STARTS_MAX = 5;

/** The templates the row of starts shows: the user's own first (they made them to be used), then the built-in ones, `max` at most. */
export function pageStartsOf(templates: readonly CanvasPageTemplate[], max = PAGE_STARTS_MAX): CanvasPageTemplate[] {
  return [...templates.filter((t) => t.source === 'user'), ...templates.filter((t) => t.source !== 'user')].slice(0, Math.max(0, max));
}

/**
 * The list of every template, as a dialog. Resolves when the user picks a
 * template or Blank Page, dismisses it (Esc, a click outside, Cancel), or
 * asks for Manage Templates… (the caller then opens the manager).
 */
export async function showCanvasTemplatePicker(api: CanvasTemplateApi): Promise<TemplatePickerResult> {
  const templates = await getAllCanvasTemplates(api);

  return new Promise((resolve) => {
    const backdrop = createBlock(null, 'div', { className: 'canvas-template-picker-backdrop' });
    const modal = createBlock(backdrop, 'div', { className: 'canvas-template-picker', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'New page' } });
    createSurface(modal, { id: 'canvas.templatePicker', owner: 'canvas', label: 'New page' });
    createBlock(modal, 'div', { className: 'canvas-template-picker-title', text: 'New Page' });
    const list = createBlock(modal, 'div', { className: 'canvas-template-list' });
    const came = document.activeElement as HTMLElement | null;

    let resolved = false;
    const tab = keepTabInside(modal);
    const finish = (result: TemplatePickerResult): void => {
      if (resolved) return;
      resolved = true;
      tab.dispose();
      backdrop.remove();
      document.removeEventListener('keydown', onKeyDown, true);
      came?.focus?.();
      resolve(result);
    };

    const rows: HTMLButtonElement[] = [];
    /** One row: its icon, its name, and what it holds at the right. */
    const row = (id: string, icon: string, name: string, note: string, result: TemplatePickerResult): void => {
      const b = createButton(list, { id, label: name, icon: icon || 'file-text', kind: 'ghost' });
      b.classList.add('canvas-template-row');
      if (note) createBlock(b, 'span', { className: 'canvas-template-row-note', text: note });
      b.addEventListener('click', () => finish(result));
      rows.push(b);
    };

    row('canvas.templatePicker.blank', 'file', 'Blank Page', 'Nothing on it', { template: null, blank: true });
    const builtins = templates.filter((t) => t.source === 'builtin');
    const own = templates.filter((t) => t.source === 'user');
    for (const t of builtins) row(`canvas.template.${sceneSlug(t.id)}`, t.icon, t.name, t.description, { template: t });
    if (own.length > 0) {
      createBlock(list, 'div', { className: 'canvas-template-list-label', text: 'Yours' });
      for (const t of own) row(`canvas.template.${sceneSlug(t.id)}`, t.icon, t.name, t.description, { template: t });
    }

    const footer = createBlock(modal, 'div', { className: 'canvas-template-picker-footer' });
    const manage = createButton(footer, { id: 'canvas.templatePicker.manage', label: 'Manage Templates…', icon: 'settings', kind: 'ghost', size: 'sm' });
    manage.addEventListener('click', () => finish({ template: null, openedManager: true }));
    createBlock(footer, 'span', { className: 'canvas-template-picker-gap' });
    const cancel = createButton(footer, { id: 'canvas.templatePicker.cancel', label: 'Cancel', size: 'sm' });
    cancel.addEventListener('click', () => finish({ template: null }));

    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) finish({ template: null }); });

    // Esc closes it wherever the keys are; the arrows walk the list, Home and End reach its ends.
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish({ template: null }); return; }
      const at = rows.indexOf(document.activeElement as HTMLButtonElement);
      if (at < 0) return;
      const to = e.key === 'ArrowDown' ? Math.min(rows.length - 1, at + 1) : e.key === 'ArrowUp' ? Math.max(0, at - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : -1;
      if (to < 0) return;
      e.preventDefault();
      rows[to].focus();
    };
    document.addEventListener('keydown', onKeyDown, true);

    document.body.appendChild(backdrop);
    rows[0]?.focus();
  });
}

/** What the row of starts needs of the page it is on. */
export interface PageStartsHost {
  /** True while the page holds nothing. */
  isEmpty(): boolean;
  /** Tells the row the page changed; returns how to stop. */
  onChange(listener: () => void): IDisposable;
  /** Fill the page with a template: its content, and its title where the page has none of its own. */
  fill(template: CanvasPageTemplate): void;
}

/** The API with its commands, as Canvas has it. */
type StartsApi = CanvasTemplateApi & { readonly commands?: { executeCommand(id: string): unknown } };
let _startsApi: StartsApi | null = null;
/** The app's API, handed over once when Canvas starts: the row reads the templates through it. */
export function setPageStartsApi(api: StartsApi | null): void { _startsApi = api; }

/**
 * The row of starts under an empty page. `container` is the page's scroller;
 * the row sits at its end and is shown only while the page is empty.
 */
export function mountPageStarts(container: HTMLElement, host: PageStartsHost): IDisposable {
  const api = _startsApi;
  if (!api) return { dispose() {} };
  const bar = createBlock(container, 'div', { className: 'canvas-page-starts', attrs: { role: 'group', 'aria-label': 'Start this page with' } });
  createBlock(bar, 'div', { className: 'canvas-page-starts-label', text: 'Start with' });
  const set = createBlock(bar, 'div', { className: 'canvas-page-starts-set' });
  let gone = false;
  const show = (): void => { bar.hidden = gone || !host.isEmpty(); };
  bar.hidden = true;
  void getAllCanvasTemplates(api).then((templates) => {
    if (gone) return;
    for (const t of pageStartsOf(templates)) {
      const b = createButton(set, { id: `canvas.pageStarts.${sceneSlug(t.id)}`, label: t.name, icon: t.icon || 'file-text', size: 'sm', title: t.description });
      b.addEventListener('click', () => host.fill(t));
    }
    const all = createButton(set, { id: 'canvas.pageStarts.all', label: 'All Templates…', icon: 'ellipsis', kind: 'ghost', size: 'sm' });
    all.addEventListener('click', () => {
      void showCanvasTemplatePicker(api).then((r) => { if (r.openedManager) void api.commands?.executeCommand('canvas.manageTemplates'); else if (r.template && host.isEmpty()) host.fill(r.template); });
    });
    show();
  }).catch(() => { /* no templates could be read: the page is simply blank */ });
  const sub = host.onChange(show);
  return { dispose() { gone = true; sub.dispose(); bar.remove(); } };
}
