// canvasInlines.test.ts — a tool's piece inside a line of a page: the hub tools register into
// (api/bridges/canvasInlinesBridge.ts), what the / menu is told, the node it is put in as,
// and what readers see of it.
// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { CanvasInlinesBridge, getContributedInline, getContributedInlines, onDidChangeContributedInlines, toolInlineReadable, type CanvasInlineRegistration } from '../../src/api/bridges/canvasInlinesBridge';
import { getSlashContribution, getSlashContributions } from '../../src/api/bridges/canvasBlocksBridge';
import { toolBlockContent, insertInlineContribution } from '../../src/built-in/canvas/extensions/toolBlockNode';
import { commentJson } from '../../src/built-in/canvas/markdownExport';
import { createCanvasApi, CanvasBlocksBridge } from '../../src/api/bridges/canvasBlocksBridge';
import { readableToolInline, missingInlineNote } from '../../src/built-in/canvas/extensions/toolInlineNode';

const reg = (more: Partial<CanvasInlineRegistration> = {}): CanvasInlineRegistration => ({
  typeId: 'acme.sheets.value', label: 'Sheet Value', description: 'One cell, in the line', icon: 'table', aliases: ['cell'],
  pick: async () => ({ cell: 'E7' }), render: () => {}, readable: (c) => `  8,867.30\n(${String(c.cell)}) <!-- x -->`, ...more,
});

describe('a tool\'s inline pieces', () => {
  it('are there while the tool runs and gone, all of them, when it stops', () => {
    const fired: number[] = [];
    const off = onDidChangeContributedInlines(() => fired.push(getContributedInlines().length));
    const bridge = new CanvasInlinesBridge('acme.sheets', 'Acme Sheets');
    const one = bridge.registerInline(reg());
    bridge.registerInline(reg({ typeId: 'acme.sheets.total' }));
    expect(getContributedInline('acme.sheets.value')).toMatchObject({ ownerToolId: 'acme.sheets', ownerName: 'Acme Sheets' });
    one.dispose();
    expect(getContributedInline('acme.sheets.value')).toBeUndefined();
    bridge.dispose();
    expect(getContributedInlines()).toEqual([]);
    expect(fired).toEqual([1, 2, 1, 0]);
    expect(() => bridge.registerInline(reg())).toThrow(/stopped/);
    off.dispose();
  });

  it('must be named under their tool, with a label, an icon, and the two functions', () => {
    const bridge = new CanvasInlinesBridge('acme.sheets', 'Acme Sheets');
    expect(() => bridge.registerInline(reg({ typeId: 'other.value' }))).toThrow(/must start with "acme.sheets."/);
    expect(() => bridge.registerInline(reg({ label: '' }))).toThrow(/needs a label/);
    expect(() => bridge.registerInline(reg({ pick: undefined as never }))).toThrow(/render and pick/);
    bridge.registerInline(reg());
    expect(() => bridge.registerInline(reg())).toThrow(/already registered/);
    bridge.dispose();
  });

  it('are in what the / menu lists, marked as going inside a line, and are put in as their own node with no settings yet', () => {
    const bridge = new CanvasInlinesBridge('acme.sheets', 'Acme Sheets');
    bridge.registerInline(reg());
    const listed = getSlashContributions().find((c) => c.registration.typeId === 'acme.sheets.value');
    expect(listed).toMatchObject({ inline: true, ownerName: 'Acme Sheets', registration: { label: 'Sheet Value', description: 'One cell, in the line', icon: 'table', aliases: ['cell'] } });
    expect(toolBlockContent(getSlashContribution('acme.sheets.value')!)).toEqual({ type: 'toolInline', attrs: { inlineType: 'acme.sheets.value', config: {}, from: 'Acme Sheets' } });
    bridge.dispose();
    expect(getSlashContribution('acme.sheets.value')).toBeUndefined();
  });

  it('read as one line from the running tool, and as a note naming the tool when it is off', () => {
    const bridge = new CanvasInlinesBridge('acme.sheets', 'Acme Sheets');
    bridge.registerInline(reg());
    const attrs = { inlineType: 'acme.sheets.value', config: { cell: 'E7' }, from: 'Acme Sheets' };
    expect(toolInlineReadable(attrs.inlineType, attrs.config)).toBe('8,867.30 (E7) <! -- x -- >');
    expect(readableToolInline(attrs)).toBe('8,867.30 (E7) <! -- x -- >');
    bridge.dispose();
    expect(toolInlineReadable(attrs.inlineType, attrs.config)).toBe('');
    expect(readableToolInline(attrs)).toBe('[From Acme Sheets]');
    expect(missingInlineNote('Acme Sheets')).toBe('This comes from Acme Sheets, which is turned off. Turn it on in Tools to see it.');
    // A tool whose readable throws says nothing rather than breaking the read of the page.
    const other = new CanvasInlinesBridge('acme.sheets', 'Acme Sheets');
    other.registerInline(reg({ readable: () => { throw new Error('no'); } }));
    expect(readableToolInline(attrs)).toBe('[Sheet Value]');
    other.dispose();
  });

  /** An editor that records what is done to it, as the / menu's insert uses one. */
  const fakeEditor = () => {
    const done: unknown[][] = [];
    const chain = () => { const c: any = { deleteRange: (r: unknown) => { done.push(['deleteRange', r]); return c; }, focus: () => { done.push(['focus']); return c; }, insertContent: (n: unknown) => { done.push(['insertContent', n]); return c; }, run: () => true }; return c; };
    return { done, editor: { chain, isDestroyed: false, commands: { focus: () => { done.push(['focus']); } } } };
  };

  it('put in from the / menu: the query goes, he is asked first, and the piece goes in whole, once; nothing chosen puts nothing in', async () => {
    const bridge = new CanvasInlinesBridge('acme.sheets', 'Acme Sheets');
    let answer: Record<string, unknown> | undefined = { cell: 'E7' };
    bridge.registerInline(reg({ pick: async () => answer }));
    const c = getSlashContribution('acme.sheets.value')!;
    const a = fakeEditor();
    expect(await insertInlineContribution(a.editor, { from: 5, to: 17 }, c)).toBe(true);
    expect(a.done).toEqual([['deleteRange', { from: 5, to: 17 }], ['focus'], ['insertContent', { type: 'toolInline', attrs: { inlineType: 'acme.sheets.value', config: { cell: 'E7' }, from: 'Acme Sheets' } }]]);
    answer = undefined;
    const b = fakeEditor();
    expect(await insertInlineContribution(b.editor, { from: 5, to: 17 }, c)).toBe(true);
    expect(b.done).toEqual([['deleteRange', { from: 5, to: 17 }], ['focus']]);
    // A block is not this function's: the menu puts it in as before.
    expect(await insertInlineContribution(fakeEditor().editor, { from: 1, to: 2 }, { ownerName: 'Acme', registration: { typeId: 'acme.block', label: 'B', description: 'd', icon: 'grid' } })).toBe(false);
    bridge.dispose();
  });

  it('may not share a typeId with a block of the tool', () => {
    const subs: { dispose(): void }[] = [];
    const blocks = new CanvasBlocksBridge('acme.sheets', 'Acme Sheets', subs as never);
    const api = createCanvasApi(blocks, {} as never);
    api.registerBlock({ typeId: 'acme.sheets.value', label: 'Value', description: 'd', icon: 'grid', defaultConfig: {}, render: () => {} });
    expect(() => api.registerInline(reg())).toThrow(/already a block/);
    blocks.dispose();
  });

  it('is carried through a table cell of exported markdown: a bar in its settings is written as its escape and reads back the same', () => {
    const node = { type: 'toolInline', attrs: { inlineType: 'acme.sheets.value', config: { sheet: 'A|B', cell: 'E7' }, from: 'Acme Sheets' } };
    const written = commentJson(node);
    expect(written).not.toContain('|');
    expect(JSON.parse(written)).toEqual(node);
  });
});
