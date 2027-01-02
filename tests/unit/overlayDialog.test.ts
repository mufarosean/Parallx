// @vitest-environment jsdom
// overlayDialog.test.ts — an overlay (Settings is one) is a named modal
// dialog to a screen reader, and closing it gives focus back to where it
// was. docs/ACCESSIBILITY.md, section 1.

import { describe, it, expect, afterEach } from 'vitest';
import { Overlay } from '../../src/ui/overlay.js';

afterEach(() => { document.body.innerHTML = ''; });

describe('overlay as a dialog', () => {
  it('is a named modal dialog and hands focus back on close', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const overlay = new Overlay(document.body, { label: 'Settings' });
    const field = document.createElement('input');
    overlay.contentElement.appendChild(field);
    overlay.show();
    field.focus();
    expect(overlay.contentElement.getAttribute('role')).toBe('dialog');
    expect(overlay.contentElement.getAttribute('aria-modal')).toBe('true');
    expect(overlay.contentElement.getAttribute('aria-label')).toBe('Settings');
    overlay.hide();
    expect(document.activeElement).toBe(opener);
    overlay.dispose();
  });

  it('leaves focus alone when something else took it while open', () => {
    const opener = document.createElement('button');
    const other = document.createElement('button');
    document.body.append(opener, other);
    opener.focus();
    const overlay = new Overlay(document.body);
    overlay.show();
    other.focus();
    overlay.hide();
    expect(document.activeElement).toBe(other);
    overlay.dispose();
  });

  it('Escape closes it when a page behind it took the focus, and not when a menu in front of it has it', () => {
    const behind = document.body.appendChild(document.createElement('div')); behind.setAttribute('data-part-id', 'workbench.parts.editor');
    const sheet = behind.appendChild(document.createElement('div')); sheet.tabIndex = 0;
    const overlay = new Overlay(document.body, { label: 'Leave the quiz?' });
    const field = overlay.contentElement.appendChild(document.createElement('button'));
    overlay.show(); field.focus();
    const menu = document.body.appendChild(document.createElement('div')); menu.tabIndex = 0; menu.focus();
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(overlay.visible).toBe(true);
    sheet.focus();
    sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(document.activeElement).toBe(field);
    sheet.focus();
    sheet.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(overlay.visible).toBe(false);
    overlay.dispose();
  });

  it('keeps Tab inside: past the last control to the first, Shift+Tab back to the last', () => {
    const overlay = new Overlay(document.body, { label: 'Settings' });
    const [a, b] = [document.createElement('button'), document.createElement('button')];
    overlay.contentElement.append(a, b);
    // jsdom lays nothing out; the trap counts only controls on screen.
    for (const el of [a, b]) el.getClientRects = () => [{}] as unknown as DOMRectList;
    overlay.show();
    const tab = (shiftKey: boolean) => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }));
    tab(false);
    expect(document.activeElement).toBe(a);
    b.focus();
    tab(false);
    expect(document.activeElement).toBe(a);
    tab(true);
    expect(document.activeElement).toBe(b);
    overlay.dispose();
  });
});
