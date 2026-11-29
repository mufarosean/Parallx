// @vitest-environment jsdom
// Creations AI: a collapsible section's title is a button to the keys and a screen reader (section-toggle.js).
import { describe, it, expect } from 'vitest';
// @ts-expect-error — plain-JS extension module with no types
import { wireSectionToggle } from '../../ext/creations-ai/section-toggle.js';

describe('wireSectionToggle', () => {
  it('makes the title a focusable button that says whether the section is open, and Enter and Space toggle it', async () => {
    const sroot = document.createElement('div');
    sroot.className = 'cs-section cs-section--closed';
    const title = document.createElement('span');
    sroot.appendChild(title);
    wireSectionToggle(sroot, title);
    expect(title.tabIndex).toBe(0);
    expect(title.getAttribute('role')).toBe('button');
    expect(title.getAttribute('aria-expanded')).toBe('false');
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(sroot.classList.contains('cs-section--closed')).toBe(false);
    await Promise.resolve();
    expect(title.getAttribute('aria-expanded')).toBe('true');
    title.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(sroot.classList.contains('cs-section--closed')).toBe(true);
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(sroot.classList.contains('cs-section--closed')).toBe(true);
    await Promise.resolve();
    expect(title.getAttribute('aria-expanded')).toBe('false');
  });
});
