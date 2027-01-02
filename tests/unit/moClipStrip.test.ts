// A GIF's frames in the clip editor (clip-strip.js): the times typed for them, and which stay.
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain extension module
import { moFrameSeconds, moFramesHold, moFramesLeaveOut, moFramesTime } from '../../ext/media-organizer/clip-strip.js';

const frames = (n: number) => Array.from({ length: n }, () => ({ deleted: false, delayMs: null as number | null }));

describe('a GIF’s frames', () => {
  it('a time is seconds, or milliseconds when it says so', () => {
    expect(['0.1', '.5', '0,25 s', '2s', '100 ms'].map(moFrameSeconds)).toEqual([0.1, 0.5, 0.25, 2, 0.1]);
    expect(moFrameSeconds('  ')).toBeNull();
    for (const t of ['soon', '-1', '1:20', '0.1.2']) expect(moFrameSeconds(t)).toBeNaN();
  });

  it('a hold is kept in milliseconds, and its own time is no hold', () => {
    const f = frames(3);
    moFramesHold([f[0], f[1]], 0.5, 0.0667);
    expect(f.map((x) => x.delayMs)).toEqual([500, 500, null]);
    moFramesHold([f[0]], 0.07, 0.0667); // what the field shows for its own time
    moFramesHold([f[1]], null, 0.0667);
    expect(f.map((x) => x.delayMs)).toEqual([null, null, null]);
    moFramesHold([f[2]], 900, 0.0667);
    expect(f[2].delayMs).toBe(60_000);
  });

  it('the field shows a time all share, and nothing when they differ', () => {
    const f = frames(2);
    expect(moFramesTime(f, 0.0667)).toBe('0.07 s');
    f[1].delayMs = 300;
    expect(moFramesTime(f, 0.0667)).toBe('');
    expect(moFramesTime([f[1]], 0.0667)).toBe('0.30 s');
  });

  it('one frame always stays', () => {
    const f = frames(3);
    expect(moFramesLeaveOut(f, [f[0], f[1]], true)).toBe(true);
    expect(moFramesLeaveOut(f, [f[2]], true)).toBe(false);
    expect(f.map((x) => x.deleted)).toEqual([true, true, false]);
    expect(moFramesLeaveOut(f, [f[0]], false)).toBe(true);
    expect(f[0].deleted).toBe(false);
  });
});
