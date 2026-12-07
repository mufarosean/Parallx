// Save As starts in the folder the last Save As used (electron/browserPageActions.cjs).
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createPageActions } = require('../../electron/browserPageActions.cjs');
const policy = require('../../electron/browserPolicy.cjs');

function setup() {
  const asked: string[] = [];
  let answer: { canceled?: boolean; filePath?: string } = { canceled: true };
  const wc = { downloadURL: () => {}, getTitle: () => 'A Page', savePage: async () => {} };
  const actions = createPageActions({
    dialog: { showSaveDialog: async (_w: unknown, o: { defaultPath: string }) => { asked.push(o.defaultPath); return answer; } },
    policy, getMainWindow: () => null, downloadDir: () => path.join('/ws', 'Downloads'), liveView: () => ({ wc, kind: 'user' }), BRIDGE_WORLD_ID: 1,
  });
  return { asked, actions, pick: (p: string | null) => { answer = p ? { filePath: p } : { canceled: true }; } };
}

describe('Save As folder', () => {
  it('starts in the downloads folder, then in the folder last saved to', async () => {
    const s = setup();
    s.pick(path.join('/pics', 'trip', 'cat.png'));
    await s.actions.methods.saveAs('t', 'https://site.test/cat.png');
    expect(path.dirname(s.asked[0])).toBe(path.join('/ws', 'Downloads'));
    await s.actions.methods.saveAs('t', 'https://site.test/dog.png');
    expect(s.asked[1]).toBe(path.join('/pics', 'trip', 'dog.png'));
    await s.actions.methods.savePage('t');
    expect(path.dirname(s.asked[2])).toBe(path.join('/pics', 'trip'));
  });

  it('a cancelled dialog changes nothing, and clearing browsing data starts over', async () => {
    const s = setup();
    s.pick(path.join('/pics', 'a.png'));
    await s.actions.methods.saveAs('t', 'https://site.test/a.png');
    s.pick(null);
    await s.actions.methods.saveAs('t', 'https://site.test/b.png');
    await s.actions.methods.saveAs('t', 'https://site.test/c.png');
    expect(path.dirname(s.asked[2])).toBe(path.join('/pics'));
    s.actions.methods.forgetClosed();
    await s.actions.methods.saveAs('t', 'https://site.test/d.png');
    expect(path.dirname(s.asked[3])).toBe(path.join('/ws', 'Downloads'));
  });
});
