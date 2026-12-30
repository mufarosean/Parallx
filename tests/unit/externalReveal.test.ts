// @vitest-environment jsdom
// What the AI wrote is shown block by block on an open page: never torn, never left half in.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { revealBlocks } from '../../src/built-in/canvas/externalReveal';

let e: Editor;
const p = (t: string) => e.schema.nodes.paragraph.create(null, e.schema.text(t));
const text = () => e.getText({ blockSeparator: '|' });
const start = () => revealBlocks(e, { from: 0, to: 5 }, ['Two', 'Three', 'Four'].map(p), 50, () => { /* no marks */ });
beforeEach(() => { vi.useFakeTimers(); e = new Editor({ element: document.body, extensions: [StarterKit], content: '<p>One</p><p>End</p>' }); });
afterEach(() => { e.destroy(); vi.useRealTimers(); });

describe('revealBlocks', () => {
  it('shows them one at a time', async () => {
    const r = start();
    vi.advanceTimersByTime(60); expect(text()).toBe('One|Two|End');
    vi.advanceTimersByTime(200); expect(text()).toBe('One|Two|Three|Four|End');
    expect(await r.done).toBe(true); expect(r.typed).toBe(false);
  });
  it('typing above it tears nothing: the rest goes in at once, whole', async () => {
    const r = start(); vi.advanceTimersByTime(60);
    e.view.dispatch(e.state.tr.insertText(' and a bit more', 4)); vi.advanceTimersByTime(1);
    expect(text()).toBe('One and a bit more|Two|Three|Four|End');
    expect(await r.done).toBe(true); expect(r.typed).toBe(true);
  });
  it('taking out the block it follows leaves the others whole', () => {
    start(); vi.advanceTimersByTime(60);
    e.view.dispatch(e.state.tr.delete(2, 8)); vi.advanceTimersByTime(1);
    expect(text().split('|').slice(-3)).toEqual(['Three', 'Four', 'End']);
  });
  it('finish puts all of it in now, once; an editor gone away ends it', async () => {
    const r = start(); r.finish(); r.finish(); vi.advanceTimersByTime(500);
    expect(text()).toBe('One|Two|Three|Four|End'); expect(await r.done).toBe(true);
    const gone = start(); e.destroy(); vi.advanceTimersByTime(60); expect(await gone.done).toBe(false);
  });
});
