// What a dragged picture carries, and how it is kept.
import { describe, it, expect, vi } from 'vitest';
import { draggedPaths } from '../../src/built-in/canvas/plugins/imageDrop';
import { storeImageFile } from '../../src/built-in/canvas/imageStore';
// @ts-expect-error — JS module with no types
import { carryItems, fileUrlOf } from '../../ext/media-organizer/drag-items.js';

describe('a dragged picture', () => {
  it('odd names survive the trip from the library to the page', () => {
    for (const p of ['C:/Photos/50% off #1 a%20b?.jpg', 'D:/é/\u5bb6 x.png', '/home/me/a b.png']) expect(draggedPaths(fileUrlOf(p), '')).toEqual([p]);
    expect(draggedPaths(fileUrlOf('C:\\Photos\\x.jpg'), '')).toEqual(['C:/Photos/x.jpg']);
  });
  it('the links win over the text; text is a path only when it is one path', () => {
    expect(draggedPaths('# note\r\nfile:///C:/a.png\r\nfile:///C:/b.png', 'C:\\a.png')).toEqual(['C:/a.png', 'C:/b.png']);
    expect(draggedPaths('https://x.org/a.png', 'https://x.org/a.png')).toEqual([]);
    expect(draggedPaths('', 'C:\\a.png')).toEqual(['C:\\a.png']);
  });
  it('carries the whole selection, the one under the pointer first; one outside it goes alone', () => {
    const card = (id: number) => ({ dataset: { key: `photo:${id}` }, _filePath: `C:/${id}.jpg` });
    const root = { querySelectorAll: () => [card(1), card(2), card(3)] } as never;
    const carried = (id: number) => { const d: Record<string, string> = {}; const dt = { setData: (k: string, v: string) => { d[k] = v; }, effectAllowed: '' }; carryItems(dt as never, { type: 'photo', id } as never, `C:/${id}.jpg`, root); return d; };
    expect(draggedPaths(carried(2)['text/uri-list'], '')).toEqual(['C:/2.jpg', 'C:/1.jpg', 'C:/3.jpg']);
    expect(JSON.parse(carried(2)['application/x-mo-items'])).toEqual(['photo:1', 'photo:2', 'photo:3']);
    expect(draggedPaths(carried(9)['text/uri-list'], '')).toEqual(['C:/9.jpg']);
  });
});

describe('storeImageFile', () => {
  const host = (over = {}) => ({ workspaceRoot: () => 'C:/ws/', exists: async () => false, writeBase64: async () => true, fingerprint: async () => 'abc', copy: vi.fn(async () => true), ...over });
  it('copies the file under its fingerprint, once', async () => {
    const h = host();
    expect(await storeImageFile('D:\\x\\Pic.JPG', h)).toContain('abc.jpg');
    expect(h.copy).toHaveBeenCalledWith('D:\\x\\Pic.JPG', 'C:/ws/.parallx/media/abc.jpg');
    const kept = host({ exists: async () => true });
    expect(await storeImageFile('D:/x/Pic.jpg', kept)).toContain('abc.jpg');
    expect(kept.copy).not.toHaveBeenCalled();
  });
  it('is null when the file cannot be read or copied', async () => {
    expect(await storeImageFile('D:/x.jpg', host({ fingerprint: async () => null }))).toBeNull();
    expect(await storeImageFile('D:/x.jpg', host({ copy: async () => false }))).toBeNull();
  });
});
