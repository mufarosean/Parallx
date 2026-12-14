// canvasRowSections.test.ts — the sections a database shows on the page of
// every one of its rows (api.canvas.registerRowSection), on a real SQLite
// database: added from a row's page, the same on every row, kept in the
// database's settings, a note while its tool is off, nothing to change when locked.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CanvasDataService } from '../../src/built-in/canvas/canvasDataService';
import { DatabaseDataService } from '../../src/built-in/canvas/database/databaseDataService';
import { getDatabaseConfig, updateDatabaseMeta } from '../../src/built-in/canvas/database/databaseMeta';
import { mountRowPropertiesSection } from '../../src/built-in/canvas/database/rowPropertiesSection';
import { registerDatabaseCommands } from '../../src/built-in/canvas/database/databaseCommands';
import { CanvasBlocksBridge } from '../../src/api/bridges/canvasBlocksBridge';
import type { CanvasRowSectionContext } from '../../src/api/bridges/canvasRowSectionsBridge';
import { installKitCommands } from '../../src/ui/kitCommands';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { realSqlite } from './realSqlite';
// @ts-expect-error — jsdom ships no types here
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent', 'DOMRect', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  (globalThis as any)[key] = key === 'window' ? dom.window : (dom.window as any)[key];
}
// The buttons run commands, as in the app.
const commands = new Map<string, (...args: unknown[]) => unknown>();
registerDatabaseCommands((id, handler) => { commands.set(id, handler); return { dispose() {} }; });
installKitCommands({ executeCommand: async (id: string, ...args: unknown[]) => commands.get(id)?.(...args) });

let env: ReturnType<typeof realSqlite>;
let pages: CanvasDataService;
let dbs: DatabaseDataService;
let tool: CanvasBlocksBridge;
const mounted: { dispose(): void }[] = [];
let drawn: CanvasRowSectionContext[] = [];
let updates = 0;
let disposals = 0;

beforeEach(() => {
  env = realSqlite();
  (window as any).parallxElectron = { database: env.bridge };
  pages = new CanvasDataService();
  dbs = new DatabaseDataService(pages);
  tool = new CanvasBlocksBridge('acme', 'Acme', []);
  drawn = []; updates = 0; disposals = 0;
});
afterEach(() => {
  for (const m of mounted.splice(0)) m.dispose();
  tool.dispose();
  dbs.dispose();
  pages.dispose();
  document.body.innerHTML = '';
  delete (window as any).parallxElectron;
});
const until = async (check: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const strip = () => tool.rowSections.registerRowSection({
  typeId: 'acme.strip', label: 'Strip', icon: 'square',
  render(body, ctx) { drawn.push(ctx); body.textContent = `STRIP ${ctx.rowId}`; return { update() { updates++; }, dispose() { disposals++; } }; },
});
async function open(pageId: string) {
  const host = document.createElement('div');
  const content = document.createElement('div');
  host.appendChild(content);
  document.body.appendChild(host);
  const d = await mountRowPropertiesSection(host, pageId, dbs, content);
  mounted.push(d!);
  const q = <T extends HTMLElement = HTMLElement>(sel: string) => host.querySelector<T>(sel);
  const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === name && !b.hidden && !b.closest('[hidden]'));
  return { host, content, q, button, sections: () => [...host.querySelectorAll<HTMLElement>('.canvas-row-section')] };
}
const addStrip = (databaseId: string) => updateDatabaseMeta(dbs, databaseId, { config: { rowSections: [{ id: 's1', typeId: 'acme.strip', from: 'Acme', label: 'Strip', config: {} }] } });

describe('a section on every row\'s page', () => {
  it('Add a Section… is offered on a row\'s page only while a tool offers a kind, and picking one keeps it with the database', async () => {
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const plum = await dbs.addRow(d.id, 'Plum');
    const p = await open(plum.pageId);
    expect(p.button('Add a Section…')).toBeUndefined();
    const kind = strip();
    await until(() => !!p.button('Add a Section…'));
    // The button is in the panel's header and does not fold the panel.
    const add = p.button('Add a Section…')!;
    expect(add.closest('.canvas-property-bar__header')).not.toBeNull();
    add.focus();
    add.click();
    expect(p.q('.canvas-property-bar')!.classList.contains('collapsed')).toBe(false);
    await until(() => !!document.querySelector('[role="menu"]'));
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.getAttribute('aria-label')).toBe('Add a Section');
    const item = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((i) => i.textContent?.trim() === 'Strip')!;
    item.click();
    await until(() => p.sections().length === 1);
    const stored = (await getDatabaseConfig(dbs, d.id)).rowSections;
    expect(stored).toMatchObject([{ typeId: 'acme.strip', from: 'Acme', label: 'Strip', config: {} }]);
    kind.dispose();
    await until(() => !p.button('Add a Section…'));
  });

  it('draws between the properties and the content, on every row of that database and on no other page, with the row it is on', async () => {
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const other = await dbs.createDatabase({ title: 'Other' });
    const plum = await dbs.addRow(d.id, 'Plum');
    const pear = await dbs.addRow(d.id, 'Pear');
    const solo = await dbs.addRow(other.id, 'Solo');
    strip();
    await addStrip(d.id);
    const a = await open(plum.pageId);
    const b = await open(pear.pageId);
    const c = await open(solo.pageId);
    await until(() => a.sections().length === 1 && b.sections().length === 1);
    const el = a.sections()[0];
    expect([el.tagName, el.getAttribute('data-section-type'), el.getAttribute('aria-label')]).toEqual(['SECTION', 'acme.strip', 'Strip']);
    expect(el.textContent).toContain(`STRIP ${plum.pageId}`);
    expect(b.sections()[0].textContent).toContain(`STRIP ${pear.pageId}`);
    expect(c.sections()).toEqual([]);
    const order = [...a.host.children].map((x) => x.className.split(' ')[0]);
    expect(order.indexOf('canvas-property-bar')).toBeLessThan(order.indexOf('canvas-row-sections'));
    expect(a.host.lastElementChild).toBe(a.content);
    expect(drawn.map((x) => [x.databaseId, x.rowId, x.editable])).toEqual(expect.arrayContaining([[d.id, plum.pageId, true], [d.id, pear.pageId, true]]));
  });

  it('what a section keeps is one for the database: kept in its settings, given to the other row\'s page, and the drawing is told, not made again', async () => {
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const plum = await dbs.addRow(d.id, 'Plum');
    const pear = await dbs.addRow(d.id, 'Pear');
    strip();
    await addStrip(d.id);
    const a = await open(plum.pageId);
    const b = await open(pear.pageId);
    await until(() => drawn.length === 2);
    const [onPlum, onPear] = [drawn.find((x) => x.rowId === plum.pageId)!, drawn.find((x) => x.rowId === pear.pageId)!];
    const before = updates;
    await onPlum.setConfig({ mark: 'plum' });
    expect(onPlum.config).toEqual({ mark: 'plum' });
    expect((await getDatabaseConfig(dbs, d.id)).rowSections[0].config).toEqual({ mark: 'plum' });
    await until(() => onPear.config.mark === 'plum' && updates > before);
    // A row's value changing tells the section too.
    const told = updates;
    await dbs.renameRow(d.id, plum.pageId, 'Plum 2');
    await until(() => updates > told);
    expect(drawn.length).toBe(2);
    expect(disposals).toBe(0);
    // What a section keeps is nothing the property rows show: they are not made again, so a field being typed in keeps its place.
    const rowEl = a.q('.canvas-property-row');
    const toldNow = updates;
    await onPlum.setConfig({ mark: 'again' });
    await until(() => updates > toldNow);
    await new Promise((r) => setTimeout(r, 30));
    expect(a.q('.canvas-property-row')).toBe(rowEl);
    expect(a.sections()[0].isConnected && b.sections()[0].isConnected).toBe(true);
  });

  it('a tool turned off leaves a note naming it and loses nothing; turned on again it draws again', async () => {
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const plum = await dbs.addRow(d.id, 'Plum');
    const kind = strip();
    await addStrip(d.id);
    await updateDatabaseMeta(dbs, d.id, { config: { rowSections: [{ id: 's1', typeId: 'acme.strip', from: 'Acme', label: 'Strip', config: { mark: 1 } }] } });
    const a = await open(plum.pageId);
    await until(() => a.sections().length === 1 && drawn.length === 1);
    kind.dispose();
    await until(() => /Acme, which is turned off/.test(a.sections()[0]?.textContent ?? ''));
    expect(disposals).toBe(1);
    expect(a.sections()[0].getAttribute('aria-label')).toBe('Strip');
    expect((await getDatabaseConfig(dbs, d.id)).rowSections).toMatchObject([{ id: 's1', config: { mark: 1 } }]);
    strip();
    await until(() => drawn.length === 2 && /STRIP/.test(a.sections()[0]?.textContent ?? ''));
    expect(drawn[1].config).toEqual({ mark: 1 });
  });

  it('locked: the section stays, nothing can be added, removed or kept; unlocked they are back', async () => {
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const plum = await dbs.addRow(d.id, 'Plum');
    strip();
    await addStrip(d.id);
    const a = await open(plum.pageId);
    await until(() => a.sections().length === 1 && !!a.button('Remove Section') && !!a.button('Add a Section…'));
    await updateDatabaseMeta(dbs, d.id, { isLocked: true });
    await until(() => !a.button('Remove Section') && !a.button('Add a Section…'));
    expect(drawn[0].editable).toBe(false);
    await expect(drawn[0].setConfig({ mark: 2 })).rejects.toThrow(/locked/);
    expect((await getDatabaseConfig(dbs, d.id)).rowSections[0].config).toEqual({});
    expect(a.sections()[0].textContent).toContain('STRIP');
    expect(drawn.length).toBe(1);
    await updateDatabaseMeta(dbs, d.id, { isLocked: false });
    await until(() => !!a.button('Remove Section') && !!a.button('Add a Section…'));
  });

  it('Remove Section asks, then takes it from every row\'s page and from the settings', async () => {
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const plum = await dbs.addRow(d.id, 'Plum');
    const pear = await dbs.addRow(d.id, 'Pear');
    strip();
    await addStrip(d.id);
    const a = await open(plum.pageId);
    const b = await open(pear.pageId);
    await until(() => a.sections().length === 1 && b.sections().length === 1);
    a.button('Remove Section')!.focus();
    a.button('Remove Section')!.click();
    await until(() => !!document.querySelector('[role="dialog"], [role="alertdialog"]'));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]')!;
    expect(dialog.textContent).toMatch(/Remove the "Strip" section\?/);
    [...dialog.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.trim() === 'Remove')!.click();
    await until(() => a.sections().length === 0 && b.sections().length === 0);
    expect((await getDatabaseConfig(dbs, d.id)).rowSections).toEqual([]);
    expect(disposals).toBe(2);
    // The keyboard is not left nowhere: it is on Add a Section….
    await until(() => document.activeElement === a.button('Add a Section…'));
  });

  it('a page id inside what a section keeps does not make that page a member of the database', async () => {
    const d = await dbs.createDatabase({ title: 'Fruit' });
    const other = await dbs.createDatabase({ title: 'Other' });
    const plum = await dbs.addRow(d.id, 'Plum');
    await updateDatabaseMeta(dbs, d.id, { config: { rowSections: [{ id: 's1', typeId: 'acme.strip', from: 'Acme', label: 'Strip', config: { state: { [plum.pageId]: 3 } } }] } });
    await dbs.removeRow(d.id, plum.pageId);
    expect(await dbs.getHomeDatabaseForPage(plum.pageId)).toBeNull();
    // A template page is still found by its database's settings.
    await updateDatabaseMeta(dbs, other.id, { config: { templates: [plum.pageId] } });
    expect(await dbs.getHomeDatabaseForPage(plum.pageId)).toBe(other.id);
  });

  it('a kit button that is hidden is not drawn (the styles say so: the button\'s own display would win over the browser\'s)', () => {
    const css = readFileSync(resolve(__dirname, '../../src/theme/px-controls.css'), 'utf8');
    expect(css).toMatch(/\.px-btn\[hidden\]\s*\{\s*display:\s*none;?\s*\}/);
  });
});
