// @vitest-environment jsdom
// editorPositionAndBars.test.ts — two core points the Study bar stands on
// (piece 6 of the Study rebuild), naming no tool:
//
//   position  an open editor says where the reader is ({ page, pages }) in
//             its descriptor; any editor may, none must. Setting it fires
//             onDidChangeOpenEditors; the PDF viewer reports it, throttled.
//   bars      a tool places a bar over one open editor (api.editors.
//             createEditorBar). The editor's group shows it above the pane
//             while that editor is in front, hides it when another tab is,
//             and the bar goes when the editor closes (onDidClose) or the
//             tool is turned off.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorService } from '../../src/services/editorService';
import { UntitledEditorInput } from '../../src/editor/panes/untitledEditorInput';
import { Emitter } from '../../src/platform/events';
import { EditorGroupChangeKind } from '../../src/editor/editorTypes';
import { addEditorBar, editorBarsOf, onDidChangeEditorBars, _clearEditorBarsForTest } from '../../src/editor/editorBars';
import { EditorsBridge } from '../../src/api/bridges/editorsBridge';
import { createPositionReporter } from '../../src/editor/panes/pdf/pdfPosition';
import { PdfEditorInput } from '../../src/editor/panes/pdf/pdfEditorInput';
import { URI } from '../../src/platform/uri';
import { EditorGroupView } from '../../src/editor/editorGroupView';

// jsdom has no scrollIntoView; the tab bar asks for one when a tab is chosen.
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = function scrollIntoView() {};
afterEach(() => { _clearEditorBarsForTest(); vi.useRealTimers(); });

function service(editors: unknown[]) {
  const change = new Emitter<unknown>();
  const model = { id: 'g1', editors, activeEditor: editors[0], onDidChange: change.event };
  const group = { model };
  const part = { groups: [group], activeGroup: group, onDidActiveGroupChange: new Emitter<unknown>().event, onDidGroupCountChange: new Emitter<unknown>().event };
  const svc = new EditorService(part as never);
  const close = (editor: unknown) => { editors.splice(editors.indexOf(editor), 1); change.fire({ kind: EditorGroupChangeKind.EditorClose, editor }); };
  return { svc, close };
}

describe('an open editor\'s position', () => {
  it('is in its descriptor once the editor sets it, and setting it is heard as a change of the open editors', () => {
    const a = UntitledEditorInput.create();
    const b = UntitledEditorInput.create();
    const { svc } = service([a, b]);
    let heard = 0;
    svc.onDidChangeOpenEditors(() => { heard++; });
    a.setPosition({ page: 9, pages: 20 });
    expect(heard).toBe(1);
    const [da, db] = svc.getOpenEditors();
    expect(da.position).toEqual({ page: 9, pages: 20 });
    // An editor that reports none has none.
    expect(db.position).toBeUndefined();
    expect('position' in JSON.parse(JSON.stringify(db))).toBe(false);
  });

  it('the same place again is not a change; a page outside the pages is held to them; nonsense clears it', () => {
    const a = UntitledEditorInput.create();
    const { svc } = service([a]);
    let heard = 0;
    svc.onDidChangeOpenEditors(() => { heard++; });
    a.setPosition({ page: 3, pages: 20 });
    a.setPosition({ page: 3, pages: 20 });
    expect(heard).toBe(1);
    a.setPosition({ page: 40, pages: 20 });
    expect(a.position).toEqual({ page: 20, pages: 20 });
    a.setPosition({ page: Number.NaN, pages: 0 });
    expect(a.position).toBeUndefined();
    a.setPosition(undefined);
    expect(heard).toBe(3);
  });

  it('the PDF viewer reports it at once, then at most every interval, and always ends on the last page seen', () => {
    vi.useFakeTimers();
    const seen: unknown[] = [];
    const report = createPositionReporter((p) => seen.push(p), 250);
    report(3, 20);
    for (let p = 4; p <= 9; p++) report(p, 20);
    expect(seen).toEqual([{ page: 3, pages: 20 }]);
    vi.advanceTimersByTime(250);
    expect(seen).toEqual([{ page: 3, pages: 20 }, { page: 9, pages: 20 }]);
    vi.advanceTimersByTime(1000);
    expect(seen).toHaveLength(2);
    report.dispose();
    report(10, 20);
    vi.advanceTimersByTime(1000);
    expect(seen).toHaveLength(2);
  });

  it('a PDF tab has none until its pages are known, then the page it is on, held to its pages', () => {
    vi.useFakeTimers();
    const input = PdfEditorInput.create(URI.file('/w/a.pdf'), 4);
    expect(input.position).toBeUndefined();
    input.pages = 12;
    expect(input.position).toEqual({ page: 4, pages: 12 });
    input.page = 7;
    vi.advanceTimersByTime(250);
    expect(input.position).toEqual({ page: 7, pages: 12 });
    input.pages = 5;
    vi.advanceTimersByTime(250);
    expect(input.position).toEqual({ page: 5, pages: 5 });
    input.dispose();
  });
});

describe('a bar over an open editor', () => {
  it('the registry lists an editor\'s bars and tells when they change', () => {
    let heard = 0;
    const sub = onDidChangeEditorBars(() => { heard++; });
    const el = document.createElement('div');
    const bar = addEditorBar('e1', el);
    expect(editorBarsOf('e1')).toEqual([el]);
    expect(editorBarsOf('e2')).toEqual([]);
    bar.dispose();
    expect(editorBarsOf('e1')).toEqual([]);
    expect(heard).toBe(2);
    sub.dispose();
  });

  it('the group shows it above the pane while its editor is in front, and not while another tab is', async () => {
    const view = new EditorGroupView('g1');
    const a = UntitledEditorInput.create();
    const b = UntitledEditorInput.create();
    view.model.openEditor(a, { pinned: true });
    view.model.openEditor(b, { pinned: true });
    view.model.setActive(0);
    const el = document.createElement('div');
    el.textContent = 'the bar';
    const bar = addEditorBar(a.id, el);
    const host = view.element.querySelector('.editor-bars') as HTMLElement;
    expect(host).toBeTruthy();
    // Above the pane, after the tabs: Tab reaches it from the tab.
    const pane = view.element.querySelector('.editor-pane-container')!;
    expect(host.compareDocumentPosition(pane) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.contains(el)).toBe(true);
    expect(host.classList.contains('hidden')).toBe(false);
    // A tab switch moves the bars once the new pane is in front.
    view.model.setActive(1);
    await vi.waitFor(() => expect(host.contains(el)).toBe(false));
    expect(host.classList.contains('hidden')).toBe(true);
    view.model.setActive(0);
    await vi.waitFor(() => expect(host.contains(el)).toBe(true));
    bar.dispose();
    expect(host.contains(el)).toBe(false);
    view.dispose();
  });

  it('a bar that goes while the focus is in it gives the focus to the editor it sat over, not to nothing', () => {
    const view = new EditorGroupView('g1');
    document.body.appendChild(view.element);
    const a = UntitledEditorInput.create();
    view.model.openEditor(a, { pinned: true });
    view.model.setActive(0);
    const el = document.createElement('div');
    const done = document.createElement('button');
    done.textContent = 'Done';
    el.appendChild(done);
    const bar = addEditorBar(a.id, el);
    done.focus();
    expect(document.activeElement).toBe(done);
    bar.dispose();
    expect(document.activeElement).not.toBe(document.body);
    expect(view.element.contains(document.activeElement)).toBe(true);
    // A bar that goes while the focus is elsewhere takes nothing from there.
    const other = document.createElement('button');
    document.body.appendChild(other);
    const el2 = document.createElement('div');
    const bar2 = addEditorBar(a.id, el2);
    other.focus();
    bar2.dispose();
    expect(document.activeElement).toBe(other);
    other.remove();
    view.dispose();
    view.element.remove();
  });

  it('through the api: made for an open editor only, gone (onDidClose) when that editor closes, and gone when the tool is turned off', () => {
    const a = UntitledEditorInput.create();
    const b = UntitledEditorInput.create();
    const { svc, close } = service([a, b]);
    const bridge = new EditorsBridge('test.tool', svc as never, []);
    expect(bridge.createEditorBar('nobody', { label: 'Session' })).toBeUndefined();
    const bar = bridge.createEditorBar(a.id, { label: 'Study session' })!;
    expect(bar.element.getAttribute('role')).toBe('region');
    expect(bar.element.getAttribute('aria-label')).toBe('Study session');
    expect(editorBarsOf(a.id)).toEqual([bar.element]);
    let closed = 0;
    bar.onDidClose(() => { closed++; });
    close(b);
    expect(closed).toBe(0);
    close(a);
    expect(closed).toBe(1);
    expect(editorBarsOf(a.id)).toEqual([]);

    const c = UntitledEditorInput.create();
    const { svc: svc2 } = service([c]);
    const bridge2 = new EditorsBridge('test.tool', svc2 as never, []);
    bridge2.createEditorBar(c.id, { label: 'Study session' });
    expect(editorBarsOf(c.id)).toHaveLength(1);
    bridge2.dispose();
    expect(editorBarsOf(c.id)).toEqual([]);
  });
});
