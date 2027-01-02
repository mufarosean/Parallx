// A clip drawn frame by frame (clip-frames.js), with ffmpeg itself and an engine that copies:
// every frame comes back once, in its place, whatever the length, the sound or the folder's name.
import { describe, it, expect, afterEach } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error a plain extension module
import { moClipDrawFrames } from '../../ext/media-organizer/clip-frames.js';

const has = spawnSync('ffmpeg', ['-version']).status === 0;
const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const ff = (args: string[]) => spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 27 });
const W = 32, H = 16;

/** A film whose frame n is n in two grey halves (n % 16, n / 16), with or without sound. */
function film(dir: string, frames: number, fps: number, sound: boolean) {
  const f = path.join(dir, 'film.mp4');
  const r = ff(['-f', 'lavfi', '-i', `color=black:s=${W}x${H}:r=${fps}:d=${(frames / fps).toFixed(5)},format=gray,geq=lum='if(lt(X,${W / 2}),30+12*mod(N,16),30+12*floor(N/16))',format=yuv420p`,
    ...(sound ? ['-f', 'lavfi', '-i', `sine=d=${frames / fps}`, '-c:a', 'aac'] : []), '-frames:v', String(frames), '-c:v', 'libx264', '-crf', '3', f]);
  expect(String(r.stderr)).toBe('');
  return f;
}
const numbers = (f: string) => {
  const raw = ff(['-i', f, '-vf', 'scale=in_range=tv:out_range=pc,format=gray', '-f', 'rawvideo', '-']).stdout, one = W * H, out: number[] = [];
  const level = (i: number, x: number) => Math.round((raw[i * one + (H / 2) * W + x] - 30) / 12);
  for (let i = 0; i < raw.length / one; i++) out.push(level(i, 6) + 16 * level(i, W - 6));
  return out;
};
/** The page's picture: the file is read when it is asked for, as the browser does. */
class FilePicture { src = ''; crossOrigin = ''; px: Buffer | null = null; async decode() { this.px = ff(['-i', this.src.split('?')[0], '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']).stdout; if (!this.px.length) throw new Error('no picture'); } }

async function draw(frames: number, fps: number, o: { sound?: boolean; folder?: string; params?: (t: number, n: number) => unknown; write?: (p: string) => void } = {}) {
  const top = mkdtempSync(path.join(os.tmpdir(), 'clip-frames-')); made.push(top);
  const dir = path.join(top, o.folder || 'work'); mkdirSync(dir);
  const input = film(top, frames, fps, !!o.sound), output = path.join(dir, 'drawn.mp4');
  let held: FilePicture | null = null, running = 0;
  (globalThis as any).Image = FilePicture;
  await moClipDrawFrames({
    engine: { setSource: (p: FilePicture) => { held = p; }, sample: () => held!.px }, input, output, dir, sep: path.sep, fps, w: W, h: H, matrix: 'bt709', frames, stamp: 'x',
    params: o.params || (() => ({})), url: (p: string) => p, cancelled: () => false, onProgress: () => {},
    ffmpeg: (args: string[]) => new Promise((done) => { running += 1; const p = spawn('ffmpeg', args); let stderr = ''; p.stderr.on('data', (x) => { stderr += x; }); p.on('exit', (exitCode) => { running -= 1; done({ exitCode, stderr }); }); }),
    write: async (p: string, bytes: Uint8Array | string) => { o.write?.(p); writeFileSync(p, bytes); },
  }).catch((err: Error) => { throw Object.assign(err, { running, dir }); });
  return { output, dir };
}

describe.skipIf(!has)('a clip drawn frame by frame', () => {
  it.each([[61, 30, true], [61, 30, false], [25, 24, true], [12, 10, true], [5, 25, true]])('%i frames at %i a second (sound: %s): each once, in its place', async (frames, fps, sound) => {
    const { output } = await draw(frames, fps, { sound });
    expect(numbers(output)).toEqual(Array.from({ length: frames }, (_, i) => i));
    const streams = String(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', output]).stdout).trim().split(/\s+/);
    expect(streams).toEqual(sound ? ['video', 'audio'] : ['video']);
  }, 60_000);

  it('in a folder with a percent sign, a quote and a space', async () => {
    const { output } = await draw(14, 30, { folder: "Ana's 100% %03d work" });
    expect(numbers(output)).toHaveLength(14);
  }, 60_000);

  it('tells the engine each frame’s second and number', async () => {
    const asked: [number, number][] = [];
    await draw(26, 10, { params: (t, n) => { asked.push([t, n]); return {}; } });
    expect(asked).toEqual(Array.from({ length: 26 }, (_, i) => [i / 10, i]));
  }, 60_000);

  it('a frame that cannot be written ends it, with nothing still writing in the folder', async () => {
    let got: any = null;
    await draw(40, 30, { write: (p) => { if (/out1_003/.test(p)) throw new Error('disk full'); } }).catch((err) => { got = err; });
    expect(got?.message).toBe('disk full');
    expect(got.running).toBe(0);
    expect(existsSync(path.join(got.dir, 'drawn.mp4'))).toBe(false);
    expect(readdirSync(got.dir).length).toBeGreaterThan(0); // the folder is the caller's to erase
  }, 60_000);
});

it('grain is another one in each frame, not the last one moved along', () => {
  const src = readFileSync(path.resolve(__dirname, '../../ext/media-organizer/engine-shaders.js'), 'utf8');
  const step = /u_grainSeed \* vec2\(([\d.]+), ([\d.]+)\)/.exec(src)!.slice(1).map(Number);
  const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return v - Math.floor(v); };
  const grain = (x: number, y: number, seed: number) => hash(x + seed * step[0], y + seed * step[1]);
  for (const [dx, dy] of [[0, 0], [1, 1], [-1, -1], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
    let same = 0;
    for (let x = 0; x < 50; x++) for (let y = 0; y < 50; y++) if (Math.abs(grain(x, y, 8) - grain(x + dx, y + dy, 7)) < 0.02) same++;
    expect(same).toBeLessThan(250); // by chance: 100 of 2500
  }
});
