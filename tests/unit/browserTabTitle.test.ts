// browserTabTitle.test.ts — a Browser tab is named for the page in it
// (getting around, piece 11; the rule every tab follows): through the API's
// owned rename, places.setTitle, since the API has no editors.setEditorTitle.

import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { browserTabLabel, nameBrowserTab } from '../../ext/browser/tab-title.js';

describe('a Browser tab is named for its page', () => {
  it('the name is the page, marked for a private or an assistant tab', () => {
    expect(browserTabLabel('History', {})).toBe('History');
    expect(browserTabLabel('', {})).toBe('Web Page');
    expect(browserTabLabel('Example', { isPrivate: true })).toBe('Private: Example');
    expect(browserTabLabel('Example', { isAgent: true })).toBe('Assistant: Example');
    expect(browserTabLabel('Example', { isAgent: true, agentPrivate: true })).toBe('Private Assistant: Example');
  });

  it('the rename goes through places.setTitle, the API a tool has', () => {
    const setTitle = vi.fn(() => true);
    const api = { places: { setTitle }, editors: {} }; // editors has no setEditorTitle, as on the real API
    expect(nameBrowserTab(api, 'parallx.browser:browser.page:tab:1', 'History')).toBe(true);
    expect(setTitle).toHaveBeenCalledWith('parallx.browser:browser.page:tab:1', 'History');
    expect(nameBrowserTab(api, undefined, 'History')).toBe(false);
  });
});
