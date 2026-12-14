// Save Image As proposes the picture's real type: the name's extension and the
// dialog's file type (electron/browserPolicy.cjs, electron/browserPageActions.cjs).
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createPageActions } = require('../../electron/browserPageActions.cjs');
const policy = require('../../electron/browserPolicy.cjs');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]);
const GIF = Buffer.from('GIF89a\u0001\u0000\u0001\u0000', 'latin1');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([26, 0, 0, 0]), Buffer.from('WEBPVP8L')]);
const AVIF = Buffer.concat([Buffer.from([0, 0, 0, 28]), Buffer.from('ftypavif'), Buffer.from([0, 0, 0, 0]), Buffer.from('avifmif1miaf')]);
const HEIF_AVIF = Buffer.concat([Buffer.from([0, 0, 0, 28]), Buffer.from('ftypmif1'), Buffer.from([0, 0, 0, 0]), Buffer.from('mif1avifmiaf')]);

describe('a picture\'s type', () => {
  it('is what the Content-Type names', () => {
    expect(policy.imageTypeFromMime('image/webp').extensions[0]).toBe('webp');
    expect(policy.imageTypeFromMime('IMAGE/JPEG; charset=binary').extensions[0]).toBe('jpg');
    expect(policy.imageTypeFromMime('image/jpg').extensions[0]).toBe('jpg');
    expect(policy.imageTypeFromMime('image/svg+xml').extensions[0]).toBe('svg');
    expect(policy.imageTypeFromMime('application/octet-stream')).toBeNull();
    expect(policy.imageTypeFromMime('text/html')).toBeNull();
    expect(policy.imageTypeFromMime('')).toBeNull();
    expect(policy.imageTypeFromMime(null)).toBeNull();
  });

  it('is read from the first bytes when the header says nothing', () => {
    const ext = (b: Uint8Array) => policy.sniffImageType(b)?.extensions[0] ?? null;
    expect(ext(PNG)).toBe('png');
    expect(ext(JPEG)).toBe('jpg');
    expect(ext(GIF)).toBe('gif');
    expect(ext(WEBP)).toBe('webp');
    expect(ext(AVIF)).toBe('avif');
    expect(ext(HEIF_AVIF)).toBe('avif');
    expect(ext(new Uint8Array(PNG))).toBe('png');
    expect(ext(Buffer.from('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('svg');
    expect(ext(Buffer.from('<!DOCTYPE html><html><body>Forbidden</body></html>'))).toBeNull();
    expect(ext(Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVEfmt ', 'latin1'))).toBeNull();
    expect(ext(Buffer.alloc(0))).toBeNull();
    expect(policy.sniffImageType(null)).toBeNull();
  });

  it('reads SVG past a declaration, comments and a doctype, and gives up at once on comments that lead nowhere', () => {
    const ext = (t: string) => policy.sniffImageType(Buffer.from(t))?.extensions[0] ?? null;
    expect(ext('\ufeff<?xml version="1.0"?>\n<!-- a --><!-- b -->\n<!DOCTYPE svg PUBLIC "x" "y">\n<svg>')).toBe('svg');
    expect(ext('<svg xmlns="http://www.w3.org/2000/svg"/>')).toBe('svg');
    expect(ext('<svgx>')).toBeNull();
    expect(ext('<!-- never closed <svg>')).toBeNull();
    // Each added comment once doubled the time this took: 146 of them never returned.
    expect(ext(`${'<!---->'.repeat(146)}x`)).toBeNull();
  });

  it('a request made for a page carries the referrer the page would send', () => {
    expect(policy.refererFor('https://news.test/a/b?c=1#top', 'https://news.test/img/7')).toBe('https://news.test/a/b?c=1');
    expect(policy.refererFor('https://news.test/a/b?c=1', 'https://cdn.test/img/7')).toBe('https://news.test/');
    expect(policy.refererFor('https://news.test/a', 'http://cdn.test/img/7')).toBe('');
    expect(policy.refererFor('http://news.test/a', 'https://cdn.test/img/7')).toBe('http://news.test/');
    expect(policy.refererFor('about:blank', 'https://cdn.test/img/7')).toBe('');
    expect(policy.refererFor('', 'https://cdn.test/img/7')).toBe('');
  });

  it('the header wins over the bytes; the bytes decide when the header is generic', () => {
    expect(policy.imageTypeOf('image/webp', PNG).extensions[0]).toBe('webp');
    expect(policy.imageTypeOf('application/octet-stream', JPEG).extensions[0]).toBe('jpg');
    expect(policy.imageTypeOf(null, GIF).extensions[0]).toBe('gif');
    expect(policy.imageTypeOf('text/html', Buffer.from('<html>'))).toBeNull();
  });
});

describe('the name and file types proposed for a picture', () => {
  const webp = policy.imageTypeFromMime('image/webp');
  const jpeg = policy.imageTypeFromMime('image/jpeg');
  it('adds the extension, keeps a right one, replaces another picture\'s', () => {
    expect(policy.imageSaveName('12345', webp)).toBe('12345.webp');
    expect(policy.imageSaveName('cat.webp', webp)).toBe('cat.webp');
    expect(policy.imageSaveName('Cat.JPEG', jpeg)).toBe('Cat.JPEG');
    expect(policy.imageSaveName('pic.jpg', webp)).toBe('pic.webp');
    expect(policy.imageSaveName('v1.2-thumb', webp)).toBe('v1.2-thumb.webp');
    expect(policy.imageSaveName('image.php', jpeg)).toBe('image.php.jpg');
    expect(policy.imageSaveName('download', webp)).toBe('image.webp');
    expect(policy.imageSaveName('photo.', webp)).toBe('photo.webp');
    expect(policy.imageSaveName('photo', null)).toBe('photo');
  });
  it('keeps the extension on a very long name', () => {
    const n = policy.imageSaveName('a'.repeat(300), webp);
    expect(n.endsWith('.webp')).toBe(true);
    expect(n.length).toBeLessThanOrEqual(150);
  });
  it('lists the picture\'s type first, then all files', () => {
    expect(policy.imageSaveFilters(jpeg)).toEqual([{ name: 'JPEG Image', extensions: ['jpg', 'jpeg', 'jpe', 'jfif'] }, { name: 'All Files', extensions: ['*'] }]);
    expect(policy.imageSaveFilters(null)).toBeUndefined();
  });
});

type Reply = { status?: number; type?: string | null; body?: Buffer; hang?: boolean; fail?: boolean };
function setup(reply: Reply | null, pageUrl = 'https://news.test/story?id=1') {
  const asked: { defaultPath: string; filters?: { name: string; extensions: string[] }[] }[] = [];
  const fetched: string[] = [];
  const inits: { credentials?: string; headers?: Record<string, string> }[] = [];
  const downloaded: string[] = [];
  const downloadOpts: unknown[] = [];
  const session = reply && {
    fetch: async (url: string, init: { signal: AbortSignal; credentials?: string; headers?: Record<string, string> }) => {
      fetched.push(url); inits.push(init);
      if (reply.fail) throw new Error('net::ERR_FAILED');
      if (reply.hang) return new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
      const status = reply.status ?? 200;
      return new Response(new Uint8Array(reply.body ?? Buffer.alloc(0)), { status, headers: reply.type ? { 'content-type': reply.type } : {} });
    },
  };
  const wc = { getURL: () => pageUrl, downloadURL: (u: string, o?: unknown) => { downloaded.push(u); downloadOpts.push(o); }, session, executeJavaScriptInIsolatedWorld: async () => ({ type: '', head: Array.from(WEBP) }) };
  const actions = createPageActions({
    dialog: { showSaveDialog: async (_w: unknown, o: { defaultPath: string }) => { asked.push(o); return { filePath: o.defaultPath }; } },
    policy, getMainWindow: () => null, downloadDir: () => path.join('/ws', 'Downloads'), liveView: () => ({ wc, kind: 'user' }), BRIDGE_WORLD_ID: 1,
  });
  const save = async (url: string, kind?: string) => { await actions.methods.saveAs('t', url, kind); const o = asked[asked.length - 1]; return { name: path.basename(o.defaultPath), first: o.filters?.[0]?.extensions ?? null }; };
  return { save, fetched, inits, downloaded, downloadOpts, asked };
}

describe('Save Image As', () => {
  it('names an extensionless picture by its Content-Type', async () => {
    const s = setup({ type: 'image/webp', body: WEBP });
    expect(await s.save('https://cdn.test/img?id=7&format=auto', 'image')).toEqual({ name: 'img.webp', first: ['webp'] });
    expect(s.downloaded).toEqual(['https://cdn.test/img?id=7&format=auto']);
  });
  it('reads the first bytes when the Content-Type is generic or missing', async () => {
    expect(await setup({ type: 'application/octet-stream', body: JPEG }).save('https://cdn.test/77', 'image')).toEqual({ name: '77.jpg', first: ['jpg', 'jpeg', 'jpe', 'jfif'] });
    expect(await setup({ type: null, body: GIF }).save('https://cdn.test/anim', 'image')).toEqual({ name: 'anim.gif', first: ['gif'] });
  });
  it('corrects a wrong extension and keeps a right one', async () => {
    expect((await setup({ type: 'image/webp', body: WEBP }).save('https://cdn.test/pic.jpg', 'image')).name).toBe('pic.webp');
    expect(await setup({ type: 'image/png', body: PNG }).save('https://cdn.test/cat.png', 'image')).toEqual({ name: 'cat.png', first: ['png'] });
  });
  it('reads a data: picture from the address itself, and a blob: one in its page', async () => {
    const s = setup({ type: 'text/plain' });
    expect(await s.save(`data:image/png;base64,${PNG.toString('base64')}`, 'image')).toEqual({ name: 'image.png', first: ['png'] });
    expect(await s.save(`data:application/octet-stream;base64,${JPEG.toString('base64')}`, 'image')).toEqual({ name: 'image.jpg', first: ['jpg', 'jpeg', 'jpe', 'jfif'] });
    expect(await s.save('blob:https://site.test/0b1c', 'image')).toEqual({ name: 'image.webp', first: ['webp'] });
    expect(s.fetched).toEqual([]);
  });
  it('falls back to the plain dialog when the type cannot be found, and still saves', async () => {
    for (const reply of [{ fail: true }, { status: 403, type: 'image/png', body: PNG }, { type: 'text/html', body: Buffer.from('<html>') }, null]) {
      const s = setup(reply);
      expect(await s.save('https://cdn.test/photo/12345', 'image')).toEqual({ name: '12345', first: null });
      expect(s.downloaded).toHaveLength(1);
    }
  });
  it('does not wait on a response that never comes', async () => {
    const realSetTimeout = globalThis.setTimeout;
    // The wait is the code's own timer: run it at once, so the test does not depend on the machine's speed.
    globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout;
    try { expect(await setup({ hang: true }).save('https://cdn.test/slow', 'image')).toEqual({ name: 'slow', first: null }); }
    finally { globalThis.setTimeout = realSetTimeout; }
  });
  it('asks for the type as the page would: with its referrer, and with no cookies when it has none to give', async () => {
    const s = setup({ type: 'image/webp', body: WEBP });
    await s.save('https://cdn.test/img/7', 'image');
    expect(s.inits[0].headers).toEqual({ Referer: 'https://news.test/' });
    expect(s.inits[0].credentials).toBe('include');
    expect(s.downloadOpts[0]).toEqual({ headers: { Referer: 'https://news.test/' } });
    const down = setup({ type: 'image/webp', body: WEBP });
    await down.save('http://cdn.test/img/7', 'image');
    expect(down.inits[0].headers).toBeUndefined();
    expect(down.inits[0].credentials).toBe('omit');
    expect(down.downloadOpts[0]).toBeUndefined();
    const link = setup({ type: 'image/webp', body: WEBP });
    await link.save('https://cdn.test/img/7');
    expect(link.downloadOpts[0]).toBeUndefined();
  });
  it('asks nothing of the network for a save that is not a picture', async () => {
    const s = setup({ type: 'image/webp', body: WEBP });
    expect(await s.save('https://site.test/report')).toEqual({ name: 'report', first: null });
    expect(s.fetched).toEqual([]);
  });
});
