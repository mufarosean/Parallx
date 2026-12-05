// The bridge's scroll keeper: which commits put a kept position back.
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createScrollKeeper } = require('../../electron/browserScroll.cjs');

function view() {
  const keeper = createScrollKeeper(1);
  const ran: string[] = [];
  const state = { index: 0, length: 1 };
  const rec: any = {
    ...keeper.fields(),
    wc: {
      isDestroyed: () => false,
      getURL: () => '',
      navigationHistory: { getActiveIndex: () => state.index, length: () => state.length },
      executeJavaScriptInIsolatedWorld: (_w: number, src: { code: string }[]) => { ran.push(src[0].code); return Promise.resolve(null); },
    },
  };
  const commit = (index: number, length: number, url: string) => { state.index = index; state.length = length; ran.length = 0; keeper.onCommitted(rec, url); return ran.length; };
  return { keeper, rec, state, commit };
}

describe('browser scroll keeper', () => {
  it('puts the position back on Back', () => {
    const v = view();
    v.commit(0, 1, 'http://s/list');
    v.rec.scroll.set(0, { url: 'http://s/list', x: 0, y: 900 });
    v.commit(1, 2, 'http://s/a');
    expect(v.commit(0, 2, 'http://s/list')).toBe(1);
  });

  it('opens a link followed again at the top, though Forward led to the same address', () => {
    const v = view();
    v.commit(0, 1, 'http://s/list');
    v.commit(1, 2, 'http://s/a');
    v.rec.scroll.set(1, { url: 'http://s/a', x: 0, y: 2000 });
    v.commit(0, 2, 'http://s/list');
    // A fresh click on the same link: index 1 of 2 again, same address.
    expect(v.commit(1, 2, 'http://s/a')).toBe(0);
    expect(v.rec.scroll.has(1)).toBe(false);
  });

  it('puts the position back on a Forward the bridge made', () => {
    const v = view();
    v.commit(0, 1, 'http://s/list');
    v.commit(1, 2, 'http://s/a');
    v.rec.scroll.set(1, { url: 'http://s/a', x: 0, y: 2000 });
    v.commit(0, 2, 'http://s/list');
    v.rec.traversing = true;
    expect(v.commit(1, 2, 'http://s/a')).toBe(1);
  });

  it('a Back that stays in the document does not mark the next page as a traversal', () => {
    const v = view();
    v.commit(0, 1, 'http://s/app');
    v.state.index = 1; v.state.length = 2; v.keeper.onSameDocument(v.rec);
    v.rec.scroll.set(2, { url: 'http://s/other', x: 0, y: 700 });
    v.rec.traversing = true; // Back pressed
    v.state.index = 0; v.keeper.onSameDocument(v.rec);
    expect(v.rec.traversing).toBe(false);
    expect(v.commit(1, 2, 'http://s/other')).toBe(0);
  });
});
