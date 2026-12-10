// @vitest-environment jsdom
// tabRowTrail.test.ts — a tool's + right after the last tab.
import { describe, expect, it, afterEach } from 'vitest';
import { setNewTabAction } from '../../src/editor/toolTabIcons';
import { fillTabRowTrail, resetTabRowTrail, sendTypeToEnd, watchTabRowTrail } from '../../src/editor/tabRowTrail';
import { EditorGroupModel } from '../../src/editor/editorGroupModel';
import { EditorInput } from '../../src/editor/editorInput';
import type { SerializedEditorEntry } from '../../src/editor/editorTypes';
import { TabBar } from '../../src/ui/tabBar';

describe('the + after the last tab', () => {
  afterEach(() => { setNewTabAction('site', undefined); resetTabRowTrail(); document.body.replaceChildren(); });

  it('shows nothing until a tool asks', () => {
    const slot = document.createElement('div');
    fillTabRowTrail(slot);
    expect(slot.hidden).toBe(true);
    expect(slot.querySelectorAll('button').length).toBe(0);
  });

  it('draws one named button per tool that asks, and takes it away when the tool goes', () => {
    const slot = document.createElement('div');
    setNewTabAction('site', { title: 'New Tab (Ctrl+T)', command: 'x.newTab' });
    fillTabRowTrail(slot);
    const btns = slot.querySelectorAll('button');
    expect(slot.hidden).toBe(false);
    expect(btns.length).toBe(1);
    expect(btns[0].getAttribute('aria-label')).toBe('New Tab (Ctrl+T)');
    setNewTabAction('site', undefined);
    fillTabRowTrail(slot);
    expect(slot.querySelectorAll('button').length).toBe(0);
  });

  it('sits right after the last tab, also after the tabs change', () => {
    const bar = new TabBar(document.body, { scrollable: true });
    const trail = bar.getTrailContainer();
    bar.setItems([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]);
    let kids = [...trail.parentElement!.children];
    expect(kids[kids.length - 1]).toBe(trail);
    bar.setItems([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]);
    kids = [...trail.parentElement!.children].filter((k) => !k.classList.contains('ui-tab--leaving'));
    expect(kids[kids.length - 1]).toBe(trail);
    expect(kids[kids.length - 2].getAttribute('data-tab-id')).toBe('c');
  });
});

class Input extends EditorInput {
  constructor(id: string, private readonly _type: string) { super(id); }
  get typeId(): string { return this._type; }
  get name(): string { return this.id; }
  get description(): string { return ''; }
  serialize(): SerializedEditorEntry { return { inputId: this.id, typeId: this._type, name: this.id, pinned: true, sticky: false } as SerializedEditorEntry; }
}
const ids = (m: EditorGroupModel) => m.editors.map((e) => e.id);

describe('a tab opened from the +', () => {
  afterEach(() => { setNewTabAction('site', undefined); resetTabRowTrail(); document.body.replaceChildren(); });

  it('moves the type to the end, in its order, leaving the others where they were', () => {
    const m = new EditorGroupModel('g');
    for (const [id, t] of [['page1', 'page'], ['s1', 'site'], ['page2', 'page'], ['s2', 'site'], ['page3', 'page']]) m.openEditor(new Input(id, t), { pinned: true });
    sendTypeToEnd(m, 'site');
    expect(ids(m)).toEqual(['page1', 'page2', 'page3', 's1', 's2']);
  });

  it('makes its group active and puts the tab it opens right before the +, not where the type first sat', async () => {
    const m = new EditorGroupModel('g');
    for (const [id, t] of [['page1', 'page'], ['s1', 'site'], ['page2', 'page']]) m.openEditor(new Input(id, t), { pinned: true });
    setNewTabAction('site', { title: 'New Tab', command: 'x.newTab' });
    const slot = document.createElement('div');
    document.body.appendChild(slot);
    fillTabRowTrail(slot);
    let activated = 0;
    const sub = watchTabRowTrail(slot, m, () => { activated++; });
    slot.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(activated).toBe(1);
    m.openEditor(new Input('s2', 'site'), { pinned: true }); // what the tool's command does
    await Promise.resolve();
    expect(ids(m)).toEqual(['page1', 'page2', 's1', 's2']);
    // A site opened later by other means stays where it opens.
    m.openEditor(new Input('page3', 'page'), { pinned: true });
    m.openEditor(new Input('s3', 'site'), { pinned: true, index: 0 });
    await Promise.resolve();
    expect(ids(m)[0]).toBe('s3');
    sub.dispose();
  });
});
