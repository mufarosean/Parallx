// @vitest-environment jsdom
// openEditorsView.test.ts — the Open Editors list from the keyboard: the
// active row is in the Tab order, the arrows move, Enter opens, Delete closes
// that row's editor (as does its ×), and a re-render keeps focus on the row.
// docs/ACCESSIBILITY.md, section 2.

import { describe, it, expect, afterEach, vi } from 'vitest';
import { createOpenEditorsView, type IOpenEditorsHost } from '../../src/workbench/openEditorsView.js';
import { scene } from '../../src/ui/scene.js';
import { setSharedTabType } from '../../src/editor/toolTabIcons.js';

const key = (k: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

afterEach(() => { document.body.innerHTML = ''; scene.reset(); });

function host(): IOpenEditorsHost & { fire(): void } {
  const listeners: (() => void)[] = [];
  return {
    openEditors: [
      { id: 'e1', name: 'alpha.md', description: '', isDirty: false, isActive: false, groupId: 'g1' },
      { id: 'e2', name: 'beta.md', description: '', isDirty: false, isActive: true, groupId: 'g1' },
      { id: 'e3', name: 'gamma.md', description: '', isDirty: false, isActive: false, groupId: 'g1' },
    ],
    onDidChangeOpenEditors: (l) => { listeners.push(l); return { dispose() {} }; },
    focusEditor: vi.fn(async () => true),
    closeEditor: vi.fn(async () => true),
    fire: () => listeners.forEach((l) => l()),
  };
}

describe('Open Editors from the keyboard', () => {
  it('walks, opens, closes, and keeps focus across a re-render', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const h = host();
    const count = vi.fn();
    const view = createOpenEditorsView(container, h, count);
    expect(count).toHaveBeenCalledWith(3);
    const row = (id: string) => container.querySelector(`[data-editor-id="${id}"]`) as HTMLElement;
    expect(row('e2').tabIndex).toBe(0);
    expect(row('e2').getAttribute('role')).toBe('tab');
    expect(container.getAttribute('role')).toBe('tablist');
    row('e2').focus();
    key('ArrowDown');
    expect(document.activeElement).toBe(row('e3'));
    key('Enter');
    expect(h.focusEditor).toHaveBeenCalledWith('e3');
    key('Delete');
    expect(h.closeEditor).toHaveBeenCalledWith('e3');
    (row('e1').querySelector('.open-editors-close') as HTMLElement).click();
    expect(h.closeEditor).toHaveBeenCalledWith('e1');
    h.fire();
    expect(document.activeElement).toBe(row('e3'));
    view.dispose();
  });

  it('shows an editor\'s live word and an unsaved dot, and nothing where there is neither', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const h = host();
    (h as { openEditors: unknown }).openEditors = [
      { id: 'e1', name: 'Mack 1994.pdf', description: '', isDirty: false, isActive: true, groupId: 'g1', status: 'p. 214' },
      { id: 'e2', name: 'Clark Notes', description: '', isDirty: true, isActive: false, groupId: 'g1' },
      { id: 'e3', name: 'Study', description: '', isDirty: false, isActive: false, groupId: 'g1' },
    ];
    const view = createOpenEditorsView(container, h, vi.fn());
    const row = (id: string) => container.querySelector(`[data-editor-id="${id}"]`) as HTMLElement;
    expect(row('e1').querySelector('.open-editors-status')?.textContent).toBe('p. 214');
    expect(row('e1').querySelector('.open-editors-dirty')).toBeNull();
    expect(row('e2').querySelector('.open-editors-dirty')?.getAttribute('aria-label')).toBe('Unsaved changes');
    expect(row('e2').querySelector('.open-editors-status')).toBeNull();
    expect(row('e3').querySelector('.open-editors-status, .open-editors-dirty')).toBeNull();
    view.dispose();
  });
});

describe('Open Editors with a type whose editors share one tab', () => {
  it('lists that type once, as the one in front, and counts the rows shown', () => {
    setSharedTabType('site', true);
    try {
      const h = host();
      (h as { openEditors: unknown }).openEditors = [
        { id: 's1', name: 'One', description: '', isDirty: false, isActive: false, groupId: 'g1', typeId: 'site', isShowing: false },
        { id: 'f1', name: 'notes.md', description: '', isDirty: false, isActive: false, groupId: 'g1', typeId: 'file', isShowing: false },
        { id: 's2', name: 'Two', description: '', isDirty: false, isActive: true, groupId: 'g1', typeId: 'site', isShowing: true },
      ];
      const container = document.createElement('div');
      document.body.appendChild(container);
      let count = -1;
      const view = createOpenEditorsView(container, h, (n) => { count = n; });
      const ids = Array.from(container.querySelectorAll<HTMLElement>('.open-editors-item')).map((r) => r.dataset.editorId);
      expect(ids).toEqual(['s2', 'f1']);
      expect(count).toBe(2);
      view.dispose();
    } finally { setSharedTabType('site', false); }
  });
});
