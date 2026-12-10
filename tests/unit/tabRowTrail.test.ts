// @vitest-environment jsdom
// tabRowTrail.test.ts — a tool's + right after the last tab.
import { describe, expect, it, afterEach } from 'vitest';
import { setNewTabAction } from '../../src/editor/toolTabIcons';
import { fillTabRowTrail, resetTabRowTrail } from '../../src/editor/tabRowTrail';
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
