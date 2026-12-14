// @vitest-environment jsdom
// A mini-app as a view of a database (chat's miniAppView.ts): the source and
// what the app keeps live with the view; a row changing tells the app and
// does not start it again.
import { describe, expect, it, vi } from 'vitest';
import { MINI_APP_VIEW, STARTER_ROW_APP, STARTER_VIEW_APP, VIEW_SOURCE_COMMAND, miniAppRowSection, miniAppView, toggleViewSource } from '../../src/built-in/chat/rendering/miniAppView';
import { parseMiniApp } from '../../src/ui/answerFormApp';
import type { MiniAppDatabases } from '../../src/built-in/chat/rendering/miniAppData';

import { installKitCommands } from '../../src/ui/kitCommands';

const dbs = {} as MiniAppDatabases;
// The buttons run a command, as in the app.
installKitCommands({ executeCommand: async (id: string, ...args: unknown[]) => { if (id === VIEW_SOURCE_COMMAND) toggleViewSource(args[0]); } });
const tick = () => new Promise((r) => setTimeout(r, 0));

function mount(start: Record<string, unknown> = {}, editable = true) {
  const state = { config: { ...start }, editable };
  const body = document.createElement('div');
  document.body.appendChild(body);
  const setConfig = vi.fn(async (patch: Record<string, unknown>) => { if (!state.editable) throw new Error('locked'); state.config = { ...state.config, ...patch }; });
  const ctx = { databaseId: 'd1', viewId: 'v1', get editable() { return state.editable; }, get config() { return state.config; }, setConfig, rowIds: async () => [] };
  const handle = miniAppView(dbs).render(body, ctx)!;
  const button = (name: string) => [...body.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement | undefined;
  return { state, body, setConfig, handle, button, frame: () => body.querySelector('iframe') };
}

describe('the Mini-App view', () => {
  it('is chat\'s own type, and a new one runs a starter app that reads the view\'s rows', () => {
    expect(miniAppView(dbs)).toMatchObject({ typeId: MINI_APP_VIEW, label: 'Mini-App', icon: 'app-window' });
    expect(STARTER_VIEW_APP.startsWith('title:')).toBe(true);
    expect(parseMiniApp(STARTER_VIEW_APP)?.html).toContain('parallx.data.rows()');
    const v = mount();
    expect(v.frame()).not.toBeNull();
    expect(v.setConfig).not.toHaveBeenCalled();
  });

  it('Edit Source shows the text, Done keeps a changed one with the view and the keyboard stays on the button', async () => {
    const v = mount();
    v.button('Edit Source')!.click(); await tick();
    const area = v.body.querySelector('textarea')!;
    expect(area.getAttribute('aria-label')).toBe('Mini-App source');
    expect(area.value).toBe(STARTER_VIEW_APP);
    expect(document.activeElement).toBe(area);
    // Done comes after the text in the page's order, so Tab from the text reaches it.
    expect(area.compareDocumentPosition(v.button('Done')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(v.frame()).toBeNull();
    area.value = 'title: Mine\n<p>mine</p>';
    v.button('Done')!.click(); await tick();
    expect(v.setConfig).toHaveBeenCalledWith({ src: 'title: Mine\n<p>mine</p>' });
    await Promise.resolve();
    v.handle.update!();
    expect(v.frame()?.getAttribute('title')).toBe('Mine');
    expect(document.activeElement).toBe(v.button('Edit Source'));
    // Done with nothing changed stores nothing.
    v.button('Edit Source')!.click(); await tick();
    v.button('Done')!.click(); await tick();
    expect(v.setConfig).toHaveBeenCalledTimes(1);
  });

  it('is not started again by a row changing or by what it keeps; a changed source or lock draws it again', () => {
    const v = mount({ src: 'title: A\n<p>a</p>' });
    const frame = v.frame();
    v.handle.update!();
    v.state.config = { ...v.state.config, state: { n: 1 } };
    v.handle.update!();
    expect(v.frame()).toBe(frame);
    v.state.config = { ...v.state.config, src: 'title: B\n<p>b</p>' };
    v.handle.update!();
    expect(v.frame()).not.toBe(frame);
    expect(v.frame()?.getAttribute('title')).toBe('B');
    v.state.editable = false;
    v.handle.update!();
    expect(v.button('Edit Source')).toBeUndefined();
    expect(v.frame()).not.toBeNull();
  });

  it('put away with the source open, what was typed is kept as Done would; unchanged text stores nothing', async () => {
    const v = mount();
    v.button('Edit Source')!.click(); await tick();
    v.handle.dispose!();
    expect(v.setConfig).not.toHaveBeenCalled();
    const w = mount();
    w.button('Edit Source')!.click(); await tick();
    w.body.querySelector('textarea')!.value = 'title: Typed\n<p>t</p>';
    w.handle.dispose!();
    expect(w.setConfig).toHaveBeenCalledWith({ src: 'title: Typed\n<p>t</p>' });
  });

  it('on a locked database has no Edit Source', () => {
    const v = mount({}, false);
    expect(v.body.querySelectorAll('button')).toHaveLength(0);
    expect(v.frame()).not.toBeNull();
  });

  it('as a section of a row\'s page: the same type, a starter that reads the row it is on, one source kept through the section', async () => {
    expect(miniAppRowSection(dbs)).toMatchObject({ typeId: MINI_APP_VIEW, label: 'Mini-App', icon: 'app-window' });
    const app = parseMiniApp(STARTER_ROW_APP)!;
    expect(app.title).toBe('This Row');
    expect(app.html).toContain('parallx.data.row()');
    // No element id that is already a name of the window (`name` is the window's own): the app writes to its heading.
    expect(app.html).not.toMatch(/id="(name|top|status|length|parent|self|origin|event)"/);
    const state = { config: {} as Record<string, unknown>, editable: true };
    const body = document.createElement('div');
    document.body.appendChild(body);
    const setConfig = vi.fn(async (patch: Record<string, unknown>) => { state.config = { ...state.config, ...patch }; });
    const handle = miniAppRowSection(dbs).render(body, { databaseId: 'd1', rowId: 'r1', get editable() { return state.editable; }, get config() { return state.config; }, setConfig })!;
    const button = (name: string) => [...body.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement | undefined;
    expect(body.querySelector('iframe')?.getAttribute('title')).toBe('This Row');
    button('Edit Source')!.click(); await tick();
    expect(body.querySelector('textarea')!.value).toBe(STARTER_ROW_APP);
    body.querySelector('textarea')!.value = 'title: Ours\n<p>ours</p>';
    button('Done')!.click(); await tick();
    expect(setConfig).toHaveBeenCalledWith({ src: 'title: Ours\n<p>ours</p>' });
    // Locked: shown, with no Edit Source.
    state.editable = false;
    handle.update!();
    expect(body.querySelector('iframe')?.getAttribute('title')).toBe('Ours');
    expect(button('Edit Source')).toBeUndefined();
    handle.dispose!();
  });
});
