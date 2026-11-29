// browserHistoryOnce.test.ts — the Browser's History opens once (getting
// around, piece 11): the row, Ctrl+H and the command bring a tab already on
// History forward; a second press while the first is opening opens nothing.

import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { historyEditorOf, showHistoryOnce } from '../../ext/browser/history-once.js';

const idOf = (open: string[]) => (instance: string) => open.find((id) => id.endsWith(`:${instance}`)) ?? null;

describe('History opens once', () => {
  it('a tab on History, or about to show it, is found; a closed one is not', () => {
    const panes = new Map([['tab:1', { url: 'https://example.org' }], ['tab:2', { url: 'about:history' }]]);
    expect(historyEditorOf(panes, new Map(), idOf(['b:t:tab:1', 'b:t:tab:2']))).toBe('b:t:tab:2');
    expect(historyEditorOf(new Map(), new Map([['tab:3', 'about:history']]), idOf(['b:t:tab:3']))).toBe('b:t:tab:3');
    expect(historyEditorOf(new Map(), new Map([['tab:3', 'about:history']]), idOf([]))).toBeNull();
    expect(historyEditorOf(new Map([['tab:4', { url: 'about:history', disposed: true }]]), new Map(), idOf(['b:t:tab:4']))).toBeNull();
  });

  it('with a History tab open, it comes forward and nothing opens', async () => {
    let opened = 0;
    const focused: string[] = [];
    await showHistoryOnce({ panes: new Map([['tab:2', { url: 'about:history' }]]), pendingUrls: new Map(), editorIdOf: idOf(['b:t:tab:2']), focusEditor: async (id: string) => { focused.push(id); }, open: () => { opened++; } });
    expect(focused).toEqual(['b:t:tab:2']);
    expect(opened).toBe(0);
  });

  it('two presses before the first History tab is open open one', async () => {
    let opened = 0;
    const h = { panes: new Map(), pendingUrls: new Map(), editorIdOf: idOf([]), focusEditor: async () => {}, open: async () => { opened++; await new Promise((r) => setTimeout(r, 5)); } };
    await Promise.all([showHistoryOnce(h), showHistoryOnce(h)]);
    expect(opened).toBe(1);
  });

  it('History opened in a tab behind another comes to the front', async () => {
    const panes = new Map([['tab:5', { url: 'https://example.org' }]]);
    const focused: string[] = [];
    await showHistoryOnce({ panes, pendingUrls: new Map(), editorIdOf: idOf(['b:t:tab:5']), focusEditor: async (id: string) => { focused.push(id); }, open: () => { panes.get('tab:5')!.url = 'about:history'; } });
    expect(focused).toEqual(['b:t:tab:5']);
  });
});
