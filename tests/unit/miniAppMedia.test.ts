import { describe, expect, it } from 'vitest';
import { createMiniAppMedia, readFolder, workspaceFolders } from '../../src/built-in/chat/rendering/miniAppMedia';
import { NO_FOLDER_HERE } from '../../src/ui/answerFormApp';
import { buildSandboxDocument } from '../../src/ui/sandboxedHtml';

const tree: Record<string, { name: string; type: number }[]> = {
  'file:///ws/pics': [{ name: 'b.png', type: 1 }, { name: 'a song.mp3', type: 1 }, { name: 'notes.exe', type: 1 }, { name: '.hidden.png', type: 1 }, { name: 'trips', type: 2 }],
  'file:///ws/pics/trips': [{ name: 'beach.jpg', type: 1 }],
};
const bodies: Record<string, { content: string; encoding: string }> = {
  'file:///ws/pics/a%20song.mp3': { content: 'AAEC', encoding: 'base64' },
  'file:///ws/pics/trips/beach.jpg': { content: 'AwQ=', encoding: 'base64' },
  'file:///ws/pics/words.txt': { content: 'héllo', encoding: 'utf8' },
};
const files = {
  readdir: async (u: string) => { const t = tree[u]; if (!t) throw new Error('gone'); return t; },
  readFile: async (u: string) => { const b = bodies[u]; if (!b) throw new Error('missing'); return b; },
};

describe('a mini-app\'s folder', () => {
  it('lists what an app can use, subfolders as paths, nothing hidden or foreign', async () => {
    const media = createMiniAppMedia(files, () => 'file:///ws/pics');
    expect(await media.list()).toEqual([
      { name: 'a song.mp3', kind: 'audio' }, { name: 'b.png', kind: 'image' }, { name: 'trips/beach.jpg', kind: 'image' },
    ]);
  });
  it('reads one file as its type and bytes; text is encoded', async () => {
    const media = createMiniAppMedia(files, () => 'file:///ws/pics');
    expect(await media.read('a song.mp3')).toEqual({ type: 'audio/mpeg', base64: 'AAEC' });
    expect(await media.read('trips/beach.jpg')).toEqual({ type: 'image/jpeg', base64: 'AwQ=' });
    expect(atob((await media.read('words.txt')).base64)).toBe(String.fromCharCode(...new TextEncoder().encode('héllo')));
  });
  it('names nothing outside the folder', async () => {
    const media = createMiniAppMedia(files, () => 'file:///ws/pics');
    for (const bad of ['../secret.png', 'trips/../../x.png', '/etc/x.png', '', 'notes.exe']) await expect(media.read(bad)).rejects.toThrow();
  });
  it('says why when no folder is chosen or it is gone', async () => {
    await expect(createMiniAppMedia(files, () => null).list()).rejects.toThrow(NO_FOLDER_HERE);
    await expect(createMiniAppMedia(files, () => 'file:///ws/none').list()).rejects.toThrow(/can no longer be read/);
    expect(readFolder({ folder: 'file:///ws/pics/' })).toBe('file:///ws/pics');
    expect(readFolder({ folder: 'http://x' })).toBeNull();
  });
  it('offers every folder of the workspace once', async () => {
    const list = async () => [
      { uri: 'file:///ws/pics/trips/beach.jpg', relativePath: 'pics/trips/beach.jpg' },
      { uri: 'file:///ws/pics/b.png', relativePath: 'pics/b.png' },
      { uri: 'file:///ws/top.md', relativePath: 'top.md' },
    ];
    expect(await workspaceFolders(list)).toEqual([
      { label: 'pics', uri: 'file:///ws/pics' }, { label: 'pics/trips', uri: 'file:///ws/pics/trips' },
    ]);
  });
  it('gives the frame parallx.media and lets it use blob: fonts', () => {
    const doc = buildSandboxDocument('<p>x</p>', '', { connect: true });
    expect(doc).toContain('media:Object.freeze');
    expect(doc).toContain("font-src data: blob:");
  });
});
