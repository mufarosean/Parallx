// sharedTabRow.test.ts — a tool's editors that share one place in the tab row.
import { describe, expect, it, afterEach } from 'vitest';
import { setSharedTabType, tabRowEditors } from '../../src/editor/toolTabIcons';

const ed = (id: string, typeId: string) => ({ id, typeId });

describe('tabRowEditors', () => {
  afterEach(() => setSharedTabType('site', false));

  it('shows every editor when no type shares', () => {
    const list = [ed('a', 'page'), ed('s1', 'site'), ed('s2', 'site')];
    expect(tabRowEditors({}, list, list[0]).map((e) => e.id)).toEqual(['a', 's1', 's2']);
  });

  it('shows only the active one of a shared type, in its place', () => {
    setSharedTabType('site', true);
    const list = [ed('a', 'page'), ed('s1', 'site'), ed('b', 'page'), ed('s2', 'site')];
    expect(tabRowEditors({}, list, list[1]).map((e) => e.id)).toEqual(['a', 's1', 'b']);
  });

  it('keeps the one shown last while another tab is active', () => {
    setSharedTabType('site', true);
    const group = {};
    const list = [ed('a', 'page'), ed('s1', 'site'), ed('s2', 'site'), ed('s3', 'site')];
    tabRowEditors(group, list, list[2]);
    expect(tabRowEditors(group, list, list[0]).map((e) => e.id)).toEqual(['a', 's2']);
  });

  it('falls back to the last opened when the one shown last is gone', () => {
    setSharedTabType('site', true);
    const group = {};
    const list = [ed('s1', 'site'), ed('s2', 'site'), ed('a', 'page'), ed('s3', 'site')];
    tabRowEditors(group, list, list[1]);
    const after = list.filter((e) => e.id !== 's2');
    expect(tabRowEditors(group, after, after[1]).map((e) => e.id)).toEqual(['s3', 'a']);
  });

  it('keeps the shared tab in one place as the shown one changes', () => {
    setSharedTabType('site', true);
    const group = {};
    const list = [ed('s1', 'site'), ed('a', 'page'), ed('s2', 'site')];
    expect(tabRowEditors(group, list, list[0]).map((e) => e.id)).toEqual(['s1', 'a']);
    expect(tabRowEditors(group, list, list[2]).map((e) => e.id)).toEqual(['s2', 'a']);
  });
});
