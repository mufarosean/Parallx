// The blocks that are not text: names, widths, links and where files are kept.
import { describe, it, expect, vi } from 'vitest';
import { nameOfLink, siteOf } from '../../src/built-in/canvas/extensions/bookmarkNode';
import { languageName } from '../../src/built-in/canvas/extensions/codeBlockNode';
import { pictureWidth } from '../../src/built-in/canvas/extensions/pictureNode';
import { blockFor, openAttachment, pathOfSrc, sizeText, type IAttachmentHost } from '../../src/built-in/canvas/attachments';
import { dataFiles, replaceImageSrcs } from '../../src/built-in/canvas/imageMigration';
import { fileInWorkspace, storeFile } from '../../src/built-in/canvas/imageStore';

describe('names', () => {
  it('a link is called by its page, then by its address, then by its site', () => {
    expect(nameOfLink({ url: 'https://a.org/x', title: 'My Page' })).toBe('My Page');
    expect(nameOfLink({ url: 'https://www.a.org/blog/how-to-pack-light.html', title: 'www.a.org' })).toBe('How to pack light');
    expect(nameOfLink({ url: 'https://www.a.org/p/83743', title: null })).toBe('a.org');
    expect([nameOfLink({}), siteOf('nonsense')]).toEqual(['Untitled', 'nonsense']);
  });
  it('languages are named as people write them', () => expect(['py', 'typescript', '', null, 'brainfork'].map(languageName)).toEqual(['Python', 'TypeScript', 'Plain Text', 'Plain Text', 'brainfork']));
  it('a width that means nothing is no width', () => expect([50, '33.4', 100, 3, null, 'x'].map(pictureWidth)).toEqual([50, 33, null, null, null, null]));
  it('files become the block that shows them', () => expect(['a.PNG', 'b.mov', 'c.mp3', 'd.pdf', 'e'].map(blockFor)).toEqual(['image', 'video', 'audio', 'fileAttachment', 'fileAttachment']));
  it('sizes', () => expect([0, 12, 1500, 24e6, 3.2e9].map(sizeText)).toEqual(['', '12 bytes', '1.5 KB', '24 MB', '3.2 GB']));
});

describe('opening a file', () => {
  const host = () => ({ workspaceRoot: () => 'C:/ws', openHere: vi.fn(async () => undefined), openOutside: vi.fn(async () => ''), reveal: vi.fn(async () => undefined), openLink: vi.fn(), say: vi.fn() }) satisfies IAttachmentHost;
  const src = (p: string) => `parallx-media://workspace/${encodeURIComponent(p)}`;
  it('in the app when it can show it, else with the system; a program is only shown in its folder', async () => {
    const h = host();
    await openAttachment({ src: src('notes 1.pdf') }, h); expect(h.openHere).toHaveBeenCalledWith('C:/ws/notes 1.pdf');
    await openAttachment({ src: src('deck.pptx') }, h); expect(h.openOutside).toHaveBeenCalledWith('C:/ws/deck.pptx');
    for (const bad of ['a.exe', 'b.LNK', 'c.ps1', 'noext']) await openAttachment({ src: src(bad) }, h);
    expect(h.reveal).toHaveBeenCalledTimes(4); expect(h.openOutside).toHaveBeenCalledTimes(1);
  });
  it('a link never leads out of the workspace, and a dead one says so', async () => {
    expect(pathOfSrc('parallx-media://workspace/..%2F..%2Fsecret.pdf', 'C:/ws')).toBeNull();
    const h = host(); await openAttachment({ src: 'javascript:alert(1)' }, h); expect(h.say).toHaveBeenCalled(); expect(h.openLink).not.toHaveBeenCalled();
  });
});

describe('files kept inside older pages', () => {
  it('are found with their names, and swapped for links', () => {
    const doc = { type: 'doc', content: [{ type: 'fileAttachment', attrs: { src: 'data:application/pdf;base64,AAAA', filename: 'a.pdf' } }, { type: 'video', attrs: { src: 'data:video/mp4;base64,BBBB' } }, { type: 'audio', attrs: { src: 'https://x.org/a.mp3' } }] };
    expect(dataFiles(doc)).toEqual([{ src: 'data:application/pdf;base64,AAAA', name: 'a.pdf' }, { src: 'data:video/mp4;base64,BBBB', name: 'video.mp4' }]);
    expect(replaceImageSrcs(doc, new Map([['data:video/mp4;base64,BBBB', 'parallx-media://workspace/v.mp4']]))).toBe(1);
    expect(doc.content[1]!.attrs.src).toBe('parallx-media://workspace/v.mp4');
  });
});

describe('storeFile', () => {
  const host = (size = 10) => ({ workspaceRoot: () => 'C:\\ws', exists: async (p: string) => !p.includes('.parallx'), writeBase64: async () => true, fingerprint: async () => 'abcdef0123456789', size: async () => size, copy: vi.fn(async () => true) });
  it('links what is in the workspace, copies what is not, and does not copy what is huge', async () => {
    const h = host();
    expect((await storeFile('c:\\WS\\docs\\a b.pdf', {}, h))!.src).toBe('parallx-media://workspace/docs/a%20b.pdf'); expect(h.copy).not.toHaveBeenCalled();
    expect((await storeFile('D:\\x\\a b.pdf', {}, h))!.src).toBe('parallx-media://workspace/.parallx/media/abcdef01-a%20b.pdf'); expect(h.copy).toHaveBeenCalledTimes(1);
    expect((await storeFile('D:\\x\\film.mp4', {}, host(9e9)))!.src).toBe('parallx-media://file/D%3A%5Cx%5Cfilm.mp4');
  });
  it('a folder that only begins alike is not the workspace', () => expect(fileInWorkspace('/ws2/a.pdf', '/ws')).toBeNull());
});
