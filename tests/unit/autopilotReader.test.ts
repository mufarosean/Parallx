// @vitest-environment jsdom
// autopilotReader.test.ts — what Autopilot reads off a screen (ext/autopilot/reader.js)
// and the record of gestures it asks for (src/ui/gestureRecord.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { readScreen } from '../../ext/autopilot/reader.js';
import { gesturesOf, installGestureRecord, noteDrag } from '../../src/ui/gestureRecord';

// jsdom lays nothing out: every element gets a box, and the pointer finds the element asked about.
let under: Element | null = null;
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { under = this; return { left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30, x: 10, y: 10, toJSON() {} } as DOMRect; });
  document.elementFromPoint = () => under;
});
afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });
const read = (html: string, opts = {}) => { document.body.innerHTML = html; return readScreen(document, opts); };

describe('readScreen', () => {
  it('lists a control with its number, kind, name and state', () => {
    const s = read('<button aria-pressed="true">Light</button><input aria-label="Title"><div role="treeitem" tabindex="-1" aria-selected="true">Groceries</div>');
    expect(s.text).toContain('[1] button "Light" (on)');
    expect(s.text).toContain('[2] text field "Title" (empty)');
    expect(s.text).toContain('[3] row "Groceries" (selected)');
  });
  it('numbers down the page as it is printed, not as it was found', () => {
    const s = read('<div data-part-id="workbench.parts.statusbar"><button>Status</button></div><div data-part-id="workbench.parts.editor"><button>New Page</button></div>');
    expect(s.text.match(/\[\d+\]/g)).toEqual(['[1]', '[2]']);
    expect(s.items[0]).toMatchObject({ n: 1, name: 'New Page' });
  });
  it('keeps the words between controls, so a result that is only text is seen', () => {
    expect(read('<button>New Task</button><p>Call the dentist</p>').text).toContain('- Call the dentist');
  });
  it('says what a thing can do beyond a press', () => {
    const s = read('<div role="treeitem">Page</div>', { gestures: () => ({ menu: true, doubleClick: true, drag: true }) });
    expect(s.items[0].does).toEqual(['click', 'double-click', 'right-click', 'drag']);
  });
  it('offers nothing on a control that is not available, and says so', () => {
    const s = read('<button disabled>Save</button>');
    expect(s.items[0].does).toEqual([]);
    expect(s.text).toContain('not available now');
  });
  it('reads only the dialog while one is open', () => {
    const s = read('<button>Behind</button><div role="dialog" aria-modal="true" aria-label="New Task"><button>Create Task</button></div>');
    expect(s.text).toContain('DIALOG: NEW TASK');
    expect(s.text).not.toContain('Behind');
  });
  it('reads only the menu while one is open', () => {
    const s = read('<button>Behind</button><div role="menu"><div role="menuitem" tabindex="-1">Rename…</div></div>');
    expect(s.text).toBe('MENU\n[1] menu item "Rename…"');
  });
  it('says where the cursor is, as a person sees it blink', () => {
    document.body.innerHTML = '<input aria-label="Title">'; (document.querySelector('input') as HTMLInputElement).focus();
    expect(readScreen(document).text).toMatch(/^The cursor is in \[1\] text field "Title", which is empty/);
  });
  it('offers to close a tab that can be closed', () => { expect(read('<div role="tab">Home<span class="ui-tab-close" aria-hidden="true">×</span></div>').items[0]).toMatchObject({ name: 'Home', does: ['click', 'close'] }); });
  it('reads a page of writing as its lines, each with what it is, and the controls among them', () => {
    const s = read('<div contenteditable="true" role="textbox" aria-multiline="true" aria-label="Page content"><h2>Plan</h2><p>Buy <b>milk</b></p><ul><li><p>one</p></li></ul><h3></h3><div><button aria-label="Unfold">x</button></div></div>');
    expect(s.text).toContain('text field "Page content", a page of writing'); expect(s.text).toContain('- heading 2: Plan\n- Buy milk\n- list item: one\n- heading 3, empty\n[2] button "Unfold"');
  });
  it('never shows a password', () => {
    expect(read('<input type="password" aria-label="Key" value="sk-secret">').text).not.toContain('sk-secret');
  });
  it('takes a control\'s own words, not its icon\'s letters nor the button inside it', () => {
    const s = read('<div role="tab"><svg><text>MD</text></svg><span>alpha</span><span>.md</span><button aria-label="Close">×</button></div>');
    expect(s.items[0].name).toBe('alpha.md');
    expect(s.items[1].name).toBe('Close');
  });
  it('reports a control nothing names', () => {
    expect(read('<button><svg></svg></button>').nameless).toHaveLength(1);
  });
  it('leaves out what is hidden from a screen reader', () => {
    expect(read('<div aria-hidden="true"><button>Ghost</button></div>').items).toHaveLength(0);
  });
});

describe('gesturesOf', () => {
  it('knows a right-click menu on the row or on its list, and a drag', () => {
    const undo = installGestureRecord();
    document.body.innerHTML = '<div role="list"><div id="row"><button>A</button></div></div><button id="other">B</button><i id="grip"></i>';
    const row = document.getElementById('row')!, b = row.querySelector('button')!;
    expect(gesturesOf(b).menu).toBe(false);
    row.parentElement!.addEventListener('contextmenu', () => {});
    expect(gesturesOf(b)).toEqual({ menu: true, doubleClick: false, drag: false });
    expect(gesturesOf(document.getElementById('other')!).menu).toBe(false);
    noteDrag(document.getElementById('grip')!);
    expect(gesturesOf(document.getElementById('grip')!).drag).toBe(true);
    undo.dispose();
  });
  it('still calls the listener, and stops noting once disposed', () => {
    const undo = installGestureRecord(); const heard = vi.fn(); const el = document.createElement('div'); document.body.append(el);
    el.addEventListener('dblclick', heard); el.dispatchEvent(new MouseEvent('dblclick')); expect(heard).toHaveBeenCalledOnce();
    undo.dispose(); const late = document.createElement('div'); document.body.append(late); late.addEventListener('dblclick', () => {}); expect(gesturesOf(late).doubleClick).toBe(false);
  });
});
