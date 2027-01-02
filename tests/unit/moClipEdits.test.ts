// The clip editor's GIF frames as stretches of time, and the kept edit of a video (clip-edits.js, migration 035).
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
// @ts-expect-error a plain extension module
import { moClipChoices, moClipEditLoad, moClipEditMoved, moClipEditSave, moClipEditsActivate, moClipRange, moClipRangeSeconds, moFrameEdits, moFrameEditsFit, moFrameEditsTo, moFrameParts, moFrameVf } from '../../ext/media-organizer/clip-edits.js';

const strip = (n: number, edit: Record<number, { deleted?: boolean; delayMs?: number }> = {}) => Array.from({ length: n }, (_, i) => ({ deleted: false, delayMs: null, ...edit[i] }));
const clip = (over = {}) => ({ inT: 2, outT: 8, segments: [], format: 'gif', frameEdits: null, ...over });
const every = (n: number, take: (i: number) => boolean) => Object.fromEntries(Array.from({ length: n }, (_, i) => i).filter(take).map((i) => [i, { deleted: true }]));

describe('a GIF’s frames', () => {
  it('the length: what is left out goes, and a held part lasts its own time whatever the speed', () => {
    const e = moFrameEdits(strip(30, { 3: { deleted: true }, 4: { delayMs: 1000 } }), [2, 8]);
    const t = moClipRangeSeconds(moClipRange(clip({ frameEdits: e })));
    expect(t.paced).toBeCloseTo(5.6);
    expect(t.held).toBe(1);
    const cut = [{ in: 0, out: 1, speed: 2 }, { in: 2, out: 3 }];
    expect(moClipRangeSeconds(moClipRange(clip({ segments: cut })))).toEqual({ paced: 1.5, held: 0 });
  });

  it('no edit, another range, another format or a cut clip: the plain range', () => {
    expect(moFrameEdits(strip(30), [2, 8])).toBeNull();
    const e = moFrameEdits(strip(30, { 0: { deleted: true } }), [2, 8]);
    expect(moFrameEditsFit(e, 2.01, 8)).toBe(true);
    for (const over of [{ inT: 3 }, { format: 'mp4' }, { segments: [{ in: 0, out: 1 }, { in: 2, out: 3 }] }]) expect(moClipRange(clip({ frameEdits: e, ...over })).frameEdits).toBeNull();
    expect(() => moClipRange(clip({ frameEdits: { a: 2, b: 8, n: 2, drop: [0, 1], delay: {} } }))).toThrow('Every frame');
  });

  it('the strip has a part for each frame of a short GIF, and edits follow it to another number', () => {
    expect([moFrameParts(6, 30), moFrameParts(1, 10), moFrameParts(0, 10)]).toEqual([30, 10, 1]);
    const e = { a: 0, b: 1, n: 30, drop: [0, 1, 2], delay: { 15: 300 } };
    expect(moFrameEditsTo(e, 10)).toEqual({ a: 0, b: 1, n: 10, drop: [0], delay: {} });
    expect(moFrameEditsTo({ ...e, n: 10, drop: [9], delay: { 0: 300 } }, 20)).toEqual({ a: 0, b: 1, n: 20, drop: [18, 19], delay: { 0: 150, 1: 150 } });
  });

  // ffmpeg itself: each frame's brightness is its number, so the file says which were kept and for how long.
  const has = spawnSync('ffmpeg', ['-version']).status === 0;
  const made = (e: object, fps: number, seconds: number, o = {}) => {
    const vf = [`color=black:s=16x16:r=${fps}:d=${seconds}`, 'format=gray', "geq=lum='N*4'", ...moFrameVf(e as never, { span: seconds, fps, ...o })].join(',');
    const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', vf, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 });
    expect(String(r.stderr)).toBe('');
    return Array.from({ length: r.stdout.length / 256 }, (_, i) => r.stdout[i * 256] / 4);
  };
  it.skipIf(!has)('keeps whole frames: every second one of ten a second is exactly half of them', () => {
    const e = moFrameEdits(strip(30, every(30, (i) => i % 2 === 1)), [0, 3]);
    expect(made(e!, 10, 3)).toEqual(Array.from({ length: 15 }, (_, i) => i * 2));
  });
  it.skipIf(!has)('one part left out is that part alone; reversed, it is the same part', () => {
    const e = moFrameEdits(strip(30, { 1: { deleted: true } }), [0, 2]);
    const all = Array.from({ length: 60 }, (_, i) => i);
    expect(made(e!, 30, 2)).toEqual(all.filter((i) => i !== 2 && i !== 3));
    expect(made(e!, 30, 2, { reverse: true })).toEqual(all.filter((i) => i !== 56 && i !== 57));
  });
  it.skipIf(!has)('a held part stays for its time, at the end too', () => {
    const first = made(moFrameEdits(strip(10, { 2: { delayMs: 500 } }), [0, 1])!, 10, 1);
    expect(first).toEqual([0, 1, 2, 2, 2, 2, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(made(moFrameEdits(strip(10, { 9: { delayMs: 500 } }), [0, 1])!, 10, 1).slice(8)).toEqual([8, 9, 9, 9, 9, 9]);
  });
});

describe('the kept edit of a video', () => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const store = new DatabaseSync(':memory:');
  store.exec(readFileSync(path.resolve(__dirname, '../../ext/media-organizer/db/migrations/media-organizer_035_clip_edits.sql'), 'utf8'));
  moClipEditsActivate({ run: async (q: string, p: unknown[]) => store.prepare(q).run(...p), get: async (q: string, p: unknown[]) => store.prepare(q).get(...p) });
  const sizes: Record<string, number> = { '/a.mp4': 100, '/c.mp4': 100 };
  (globalThis as any).window = { parallxElectron: { fs: { stat: async (p: string) => (p in sizes ? { size: sizes[p] } : { error: { code: 'ENOENT' } }) } } };

  it('is there at once, the last one wins, and nothing done is nothing kept', async () => {
    void moClipEditSave('/a.mp4', { speed: 1.5 }, []);
    void moClipEditSave('/a.mp4', { speed: 0.75 }, [{ id: 1 }]);
    expect(await moClipEditLoad('/a.mp4')).toEqual({ state: { speed: 0.75 }, queue: [{ id: 1 }] });
    expect(await moClipEditLoad('/b.mp4')).toBeNull();
  });
  it('goes with a renamed video, and not to another file at its path', async () => {
    await moClipEditMoved('/a.mp4', '/c.mp4');
    expect(await moClipEditLoad('/a.mp4')).toBeNull();
    expect((await moClipEditLoad('/c.mp4'))!.state).toEqual({ speed: 0.75 });
    sizes['/c.mp4'] = 7;
    expect(await moClipEditLoad('/c.mp4')).toBeNull();
    await moClipEditSave('/c.mp4', null, []);
    expect(store.prepare('SELECT COUNT(*) AS n FROM mo_clip_edits').get().n).toBe(0);
  });
  it('two states are the same when only what the editor fills in differs', () => {
    const a = { id: 1, speed: 1, srcW: 0, hwAccel: 'off', fps: 30, fpsSource: true, captions: [{ id: 4, text: 'x' }] };
    expect(moClipChoices({ ...a, id: 2, srcW: 1280, hwAccel: 'nvenc', fps: 24, captions: [{ id: 9, text: 'x' }] })).toBe(moClipChoices(a));
    expect(moClipChoices({ ...a, speed: 2 })).not.toBe(moClipChoices(a));
    expect(moClipChoices({ ...a, fpsSource: false })).not.toBe(moClipChoices({ ...a, fpsSource: false, fps: 15 }));
  });
});
