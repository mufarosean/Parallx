// @vitest-environment jsdom
// clearRibbons.test.ts: a bar under the tabs is emptied of page ribbons before one goes in.
import { describe, expect, it } from 'vitest';
import { clearRibbons } from '../../src/built-in/canvas/ribbonPlace';

const el = (cls: string): HTMLElement => { const r = document.createElement('div'); r.className = cls; return r; };

describe('clearRibbons', () => {
  it('takes every page ribbon out of a bar and leaves what else is in it', () => {
    const bar = document.createElement('div');
    const a = el('canvas-top-ribbon'); const b = el('canvas-top-ribbon'); const other = el('breadcrumbs');
    bar.append(a, other, b);
    clearRibbons(bar);
    expect(bar.querySelectorAll('.canvas-top-ribbon').length).toBe(0);
    expect(other.parentElement).toBe(bar);
  });
});
