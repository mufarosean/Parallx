// @vitest-environment jsdom
// A menu the mouse opened over a web page arms no row until an arrow key, as a
// browser's menu does: Enter alone runs nothing. Focus is still in the menu,
// so the arrows work and a screen reader reads each row.
import { describe, it, expect, beforeEach } from 'vitest';
import { ContextMenu } from '../../src/ui/contextMenu';

const key = (k: string): void => { document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); };
const items = () => [{ id: 'a', label: 'Suggestion' }, { id: 'b', label: 'Back' }];
const armed = (): string | null => document.querySelector('.context-menu-item--selected')?.textContent ?? null;

describe('ContextMenu armFirst', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="stage" tabindex="-1"></div>';
    document.getElementById('stage')!.focus();
  });

  it('arms the first row by default when a control opened it', () => {
    const picked: string[] = [];
    const menu = ContextMenu.show({ items: items(), anchor: { x: 5, y: 5 } });
    menu.onDidSelect((e) => picked.push(e.item.id));
    expect(armed()).toBe('Suggestion');
    key('Enter');
    expect(picked).toEqual(['a']);
  });

  it('armFirst false: Enter runs nothing', () => {
    const picked: string[] = [];
    const menu = ContextMenu.show({ items: items(), anchor: { x: 5, y: 5 }, armFirst: false });
    menu.onDidSelect((e) => picked.push(e.item.id));
    expect(armed()).toBeNull();
    key('Enter');
    expect(picked).toEqual([]);
  });

  it('armFirst false: the first arrow key arms and focuses the first row, and Enter then runs it', () => {
    const picked: string[] = [];
    const menu = ContextMenu.show({ items: items(), anchor: { x: 5, y: 5 }, armFirst: false });
    menu.onDidSelect((e) => picked.push(e.item.id));
    key('ArrowDown');
    expect(armed()).toBe('Suggestion');
    expect(document.activeElement?.textContent).toBe('Suggestion');
    key('Enter');
    expect(picked).toEqual(['a']);
  });
});
