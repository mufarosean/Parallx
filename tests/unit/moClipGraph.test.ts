/**
 * The clip editor's pure math, extracted verbatim from the extension (the
 * @mo-pure region): escaping, captions, blur graphs, audio finish, dead-air
 * parsing and segmentation, smart-zoom keys, follow-the-box keys, stage dims
 * and the assembly graph's shape. The ffmpeg probe (tests/probes/
 * clip-graph-probe.mjs) runs the same region against the real encoder.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadPure(): Record<string, any> {
  const src = readFileSync(resolve(__dirname, '../../ext/media-organizer/main.js'), 'utf8');
  const a = src.indexOf('// @mo-pure-begin');
  const b = src.indexOf('// @mo-pure-end');
  expect(a).toBeGreaterThan(0);
  expect(b).toBeGreaterThan(a);
  const names = ['MO_CLIP_FILTERS', 'moClipFilterVf', 'moClipLookName', 'moShownMatrix', 'moCropKeysAt', 'moCropVfSegment', 'moSimplifyTrackKeys', 'moFfEscapeText', 'moFfEscapePath',
    'moCaptionVf', 'moCaptionsVf', 'moBlurRegionsGraph', 'moAudioFxAf', 'moParseDetectLog', 'moDeadAirSegments', 'moSmartZoomKeys',
    'moBoxTrackToKeys', 'moStageOutputDims', 'moEndCardInputs', 'moSegmentsGraph', 'moClipOutputTime',
    'moTcStr', 'moParseTc', 'moTimelineStep', 'moClipSourceTime', 'splitOf', 'moCaptionLayout', 'moClipStateEdited',
    'moClipOutLength', 'moSequenceOrder', 'moSequenceGraph', 'moSegSpeed', 'moAtempoChain'];
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  // The region uses the parts' own module (clip-parts.js); Split is that module's, on the range when there are no parts.
  const parts = readFileSync(resolve(__dirname, '../../ext/media-organizer/clip-parts.js'), 'utf8').replace(/^export /gm, '');
  const split = 'const splitOf = (segs, a, b, t) => moPartsSplit(segs.length ? segs : [{ in: a, out: b }], t)?.parts ?? null;\n';
  return new Function('const MO_EXACT = "flags=exact";' + parts + src.slice(a, b) + split + `\nreturn { ${names.join(', ')} };`)();
}
const P = loadPure();

describe('looks', () => {
  it('the editor’s own looks are the image editor’s presets, by the same ids and names', () => {
    const src = readFileSync(resolve(__dirname, '../../ext/media-organizer/main.js'), 'utf8');
    const at = src.indexOf('const MO_EDIT_PRESETS = [');
    const presets = [...src.slice(at, src.indexOf('\n];', at)).matchAll(/^ {2}\['(\w+)', '([^']+)', \{/gm)].map((m) => ({ id: m[1], label: m[2] }));
    expect(presets.length).toBe(12);
    expect(P.MO_CLIP_FILTERS).toEqual([{ id: 'none', label: 'None' }, ...presets]);
  });

  it('a look’s table is read in RGB: it goes there and back with the matrix the player reads, marked for what plays it next', () => {
    const back = 'scale=out_color_matrix=bt709:out_range=tv:flags=exact,format=yuv420p,setparams=colorspace=bt709';
    expect(P.moClipFilterVf({ lut: '/t/l.cube' }, 'smpte170m')).toBe(`scale=in_color_matrix=smpte170m:flags=exact,format=gbrp,lut3d=file='/t/l.cube',${back}`);
    expect(P.moClipFilterVf({ preset: 1, name: 'Mine', look: {}, lut: 'C:\\a b\\l.cube' })).toBe(`scale=in_color_matrix=bt709:flags=exact,format=gbrp,lut3d=file='C\\:/a b/l.cube',${back}`);
    expect(P.moClipFilterVf({ preset: 1, name: 'Mine', look: {} })).toBe('');
    expect(P.moClipFilterVf('none')).toBe('');
  });

  it('a video that does not say how its colours are kept is read by its height, as the player does', () => {
    expect(['', 'unknown', undefined].map((v) => P.moShownMatrix(v, 1080))).toEqual(['bt709', 'bt709', 'bt709']);
    expect(P.moShownMatrix('unknown', 480)).toBe('smpte170m');
    expect(P.moShownMatrix('bt709', 480)).toBe('bt709');
    expect(P.moShownMatrix('bt470bg', 1080)).toBe('smpte170m');
    expect(P.moShownMatrix('bt2020nc', 2160)).toBe('bt2020');
  });

  it('a queued clip names its look, one of the editor’s or a saved one', () => {
    expect([P.moClipLookName('fade'), P.moClipLookName('none'), P.moClipLookName('gone'), P.moClipLookName({ name: 'Night walk' })]).toEqual(['Fade', '', '', 'Night walk']);
  });
});

describe('drawtext escaping', () => {
  it('neutralizes the characters drawtext and the filtergraph parse', () => {
    expect(P.moFfEscapeText("it's 100%: done\\")).toBe('it\u2019s 100%%\\: done\\\\');
    expect(P.moFfEscapePath('C:\\Windows\\Fonts\\arial.ttf')).toBe('C\\:/Windows/Fonts/arial.ttf');
    expect(P.moFfEscapePath("/O'Brien/a.cube")).toBe("/O'\\\\\\''Brien/a.cube");
  });
  it('a caption is a drawtext segment with a time window and a font', () => {
    const vf = P.moCaptionVf({ text: 'Hello', style: 'lower', t0: 1, t1: 2.5 }, 'C:/f.ttf');
    expect(vf.startsWith('drawtext=')).toBe(true);
    expect(vf).toContain("fontfile='C\\:/f.ttf'");
    expect(vf).toContain("enable='between(t,1.000,2.500)'");
    expect(vf).toContain('boxcolor=black@0.6');
    expect(P.moCaptionsVf([{ text: '   ' }], '')).toEqual([]);
  });
  it('stacks a line per drawtext, the second smaller, inside the frame', () => {
    const vf = P.moCaptionVf({ text: 'Weekly update\nPlanner, Today tab', style: 'lower', t0: 0, t1: 2 }, '') as string;
    const parts = vf.split(/,(?=drawtext=)/);
    expect(parts).toHaveLength(2);
    const y = parts.map((p) => parseFloat(/y=h\*([\d.]+)/.exec(p)![1]));
    const size = parts.map((p) => parseFloat(/fontsize=h\*([\d.]+)/.exec(p)![1]));
    expect(y[1]).toBeGreaterThan(y[0]);
    expect(size[1]).toBeLessThan(size[0]);
    expect(parts[1]).toContain("text='Planner, Today tab'".replace(',', ','));
    const lay = P.moCaptionLayout({ text: 'a\nb', style: 'lower' });
    expect(lay.top + lay.total).toBeLessThanOrEqual(0.86 + 1e-9);
  });
  it('a dragged caption sits where it was put', () => {
    const vf = P.moCaptionVf({ text: 'Here', style: 'title', t0: 0, t1: 1, cx: 0.25, cy: 0.2 }, '') as string;
    expect(vf).toContain('x=w*0.2500-text_w/2');
    const lay = P.moCaptionLayout({ text: 'Here', style: 'title', cx: 0.25, cy: 0.2 });
    expect(lay.top + lay.total / 2).toBeCloseTo(0.2, 6);
    const edge = P.moCaptionLayout({ text: 'Here', style: 'title', cx: 0.5, cy: 0.999 });
    expect(edge.top + edge.total).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('blur regions graph', () => {
  it('chains split/crop/blur/overlay per region and honours keys and time windows', () => {
    const g = P.moBlurRegionsGraph([
      { x: 0.1, y: 0.1, w: 0.2, h: 0.2, mode: 'blur', strength: 4 },
      { x: 0.5, y: 0.5, w: 0.2, h: 0.2, mode: 'pixelate', strength: 5, t0: 1.5, t1: 3, keys: [{ t: 1, x: 0.5, y: 0.5 }, { t: 3, x: 0.6, y: 0.6 }] },
    ], 'in', 'out', 1);
    expect(g).toContain('[in]split[ins0a][ins0b]');
    expect(g).toContain('boxblur=luma_radius=8');
    expect(g).toContain('pixelize=');
    expect(g).toContain("enable='between(t,0.500,2.000)'"); // rebased to the 1 s in-point
    expect(g).toContain('isnan(t)');                          // keyed x/y expression
    expect(g.endsWith('[out]')).toBe(true);
    expect(P.moBlurRegionsGraph([], 'a', 'b', 0)).toBe('');
  });
  it('shapes: an oval or rounded box goes back through a feathered alpha mask; a box does not', () => {
    const oval = P.moBlurRegionsGraph([{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, mode: 'blur', strength: 4, shape: 'ellipse' }], 'in', 'out', 0);
    expect(oval).toContain("format=yuva420p,geq=lum='p(X,Y)'");
    expect(oval).toContain('hypot((X-W/2)/(W/2),(Y-H/2)/(H/2))');
    const rounded = P.moBlurRegionsGraph([{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, mode: 'pixelate', strength: 4, shape: 'rounded', feather: 0.3 }], 'in', 'out', 0);
    expect(rounded).toContain('0.22*min(W,H)');
    expect(rounded).toContain('/(0.300*min(W,H)/2)');
    const box = P.moBlurRegionsGraph([{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, mode: 'blur', strength: 4, shape: 'rect' }], 'in', 'out', 0);
    expect(box).not.toContain('geq=');
  });
});

describe('audio finish', () => {
  it('builds fades within the clip, denoise, and loudness', () => {
    expect(P.moAudioFxAf({ fadeIn: 0.5, fadeOut: 1, denoise: true, normalize: true }, 4))
      .toBe('afftdn=nf=-25,afade=t=in:st=0:d=0.500,afade=t=out:st=3.000:d=1.000,loudnorm=I=-16:TP=-1.5:LRA=11');
    expect(P.moAudioFxAf({ fadeIn: 5 }, 2)).toBe('afade=t=in:st=0:d=1.000'); // capped at half the clip
    expect(P.moAudioFxAf(null, 4)).toBe('');
  });
});

describe('dead air', () => {
  const log = [
    '[silencedetect @ 0x1] silence_start: 2.9',
    '[silencedetect @ 0x1] silence_end: 5.1 | silence_duration: 2.2',
    '[Parsed_metadata_1 @ 0x2] lavfi.freezedetect.freeze_start=3.0',
    '[Parsed_metadata_1 @ 0x2] lavfi.freezedetect.freeze_end=5.0',
    '[silencedetect @ 0x1] silence_start: 7.5',
  ].join('\n');
  it('parses silence and freeze ranges, offset by the pass start, with open tails', () => {
    const d = P.moParseDetectLog(log, 10);
    expect(d.silences).toEqual([{ s: 12.9, e: 15.1 }]);
    expect(d.freezes).toEqual([{ s: 13, e: 15 }]);
    expect(d.openSilence).toBe(17.5);
  });
  it('keeps what is not both silent and frozen, padded, and drops slivers', () => {
    const d = P.moParseDetectLog(log, 0);
    const { keep, cuts } = P.moDeadAirSegments(d, 0, 8, { mode: 'both' });
    expect(cuts).toEqual([{ s: 3.15, e: 4.85 }]);
    expect(keep).toEqual([{ in: 0, out: 3.15 }, { in: 4.85, out: 8 }]);
    const sil = P.moDeadAirSegments(d, 0, 8, { mode: 'silence' });
    // silence 2.9–5.1 padded to 3.05–4.95; the open silence at 7.5 leaves a
    // 0.35 s padded tail, under minCut, so it is not a cut.
    expect(sil.cuts.length).toBe(1);
    expect(sil.cuts[0].s).toBeCloseTo(3.05, 6);
    expect(sil.cuts[0].e).toBeCloseTo(4.95, 6);
    expect(sil.keep.length).toBe(2);
  });
});

describe('smart zoom keys', () => {
  it('zooms to dwells, returns to full frame, pans between close dwells', () => {
    const track: { t: number; x: number; y: number }[] = [];
    for (let t = 0; t <= 6; t += 1 / 30) {
      // travel for the first second, then dwell A, travel, dwell B, wander
      const p = t < 1 ? { x: t * 0.2, y: t * 0.3 } : t < 2.5 ? { x: 0.2, y: 0.3 } : t < 3.1 ? { x: 0.2 + (t - 2.5), y: 0.3 } : t < 5 ? { x: 0.7, y: 0.6 } : { x: 0.7 - (t - 5) * 0.3, y: 0.6 };
      track.push({ t, ...p });
    }
    const keys = P.moSmartZoomKeys(track, { aspect: 1 });
    expect(keys.length).toBeGreaterThanOrEqual(4);
    expect(keys[0]).toMatchObject({ t: 0, w: 1 });
    expect(keys.some((k: any) => k.w < 1 && Math.abs(k.x - (0.2 - 0.275)) < 0.3)).toBe(true);
    expect(keys[keys.length - 1].w).toBe(1); // ends on the full frame
    for (let i = 1; i < keys.length; i++) expect(keys[i].t).toBeGreaterThan(keys[i - 1].t);
    expect(P.moSmartZoomKeys([{ t: 0, x: 0.5, y: 0.5 }], {})).toEqual([]);
  });
});

describe('follow-the-box keys', () => {
  it('a moving frame becomes a base plus keys; a still frame a static crop', () => {
    const box = [];
    for (let t = 0; t <= 4; t += 0.1) box.push({ t, x: 0.1 + t * 0.05, y: 0.1, w: 0.5, h: 0.5 });
    const fb = P.moBoxTrackToKeys(box);
    expect(fb.cropBase).toEqual({ w: 0.5, h: 0.5 });
    expect(fb.cropKeys.length).toBeGreaterThanOrEqual(2);
    expect(fb.cropKeys.length).toBeLessThanOrEqual(80);
    const still = P.moBoxTrackToKeys([{ t: 0, x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, { t: 1, x: 0.2, y: 0.2, w: 0.5, h: 0.5 }]);
    expect(still.cropKeys).toEqual([]);
    expect(P.moBoxTrackToKeys([])).toBeNull();
  });
});

describe('assembly', () => {
  it('stage dims follow crop and scale with even sizes', () => {
    expect(P.moStageOutputDims({ srcW: 640, srcH: 360, scalePct: 100 })).toEqual({ w: 640, h: 360 });
    expect(P.moStageOutputDims({ srcW: 640, srcH: 360, scalePct: 50, crop: { w: 0.5, h: 0.5 } })).toEqual({ w: 160, h: 90 });
  });
  it('builds trim/concat with audio, blur, crop keys and an end card', () => {
    const g = P.moSegmentsGraph({
      segments: [{ in: 1, out: 2 }, { in: 3, out: 4.5 }], fps: 30, srcW: 640, srcH: 360, scalePct: 100, filter: 'cinematic', withAudio: true,
      crop: { x: 0, y: 0, w: 0.5, h: 0.5 }, cropKeys: [{ t: 1, x: 0, y: 0 }, { t: 2, x: 0.3, y: 0.3 }],
      blurRegions: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, mode: 'blur', strength: 3 }],
      endCard: { enabled: true, title: 'Done', seconds: 2 },
    });
    expect(g.filterComplex).toContain('trim=start=1.000:end=2.000');
    expect(g.filterComplex).toContain('atrim=start=3.000:end=4.500');
    expect(g.filterComplex).toContain('concat=n=3:v=1:a=1[vout][aout]');
    expect(g.filterComplex).toContain('[1:v]drawtext=');
    expect(g.filterComplex).toContain('scale=320:180');
    expect(g.extraInputs[3]).toContain('color=c=black:s=320x180');
    expect(g.durationSec).toBeCloseTo(4.5, 5);
    expect(g.mapA).toBe('[aout]');
    expect(() => P.moSegmentsGraph({ segments: [] })).toThrow();
  });
});

describe('output timeline', () => {
  it('maps a source time onto the joined timeline, null between segments', () => {
    const segs = [{ in: 1, out: 2 }, { in: 4, out: 6 }];
    expect(P.moClipOutputTime(segs, 1.5)).toBeCloseTo(0.5, 6);
    expect(P.moClipOutputTime(segs, 5)).toBeCloseTo(2, 6);
    expect(P.moClipOutputTime(segs, 3)).toBeNull();
    expect(P.moClipOutputTime(null, 3)).toBe(3);
  });
});

describe('editor timeline helpers', () => {
  it('writes timecode with hundredths, hours from an hour up', () => {
    expect(P.moTcStr(0)).toBe('0:00.00');
    expect(P.moTcStr(83.456)).toBe('1:23.46');
    expect(P.moTcStr(5423.2)).toBe('1:30:23.20');
    expect(P.moTcStr(59.999)).toBe('1:00.00');
    expect(P.moTcStr(-3)).toBe('0:00.00');
  });
  it('reads typed times and refuses anything else', () => {
    expect(P.moParseTc('1:23.5')).toBeCloseTo(83.5, 6);
    expect(P.moParseTc('1:30:23.20')).toBeCloseTo(5423.2, 6);
    expect(P.moParseTc('83')).toBe(83);
    expect(P.moParseTc(' 2,5 ')).toBeCloseTo(2.5, 6);
    expect(P.moParseTc('abc')).toBeNull();
    expect(P.moParseTc('1::2')).toBeNull();
    expect(P.moParseTc('')).toBeNull();
    expect(P.moParseTc(P.moTcStr(4321.37))).toBeCloseTo(4321.37, 6);
  });
  it('spaces ruler labels by zoom', () => {
    expect(P.moTimelineStep(1000)).toBe(0.1);
    expect(P.moTimelineStep(100)).toBe(1);
    expect(P.moTimelineStep(0.15)).toBe(600); // two hours across ~1000 px
  });
  it('maps an output time back to the source', () => {
    const segs = [{ in: 1, out: 2 }, { in: 4, out: 6 }];
    expect(P.moClipSourceTime(segs, 0, 0.5)).toBeCloseTo(1.5, 6);
    expect(P.moClipSourceTime(segs, 0, 2)).toBeCloseTo(5, 6);
    expect(P.moClipSourceTime(segs, 0, 99)).toBe(6);
    expect(P.moClipSourceTime(null, 10, 3)).toBe(13);
    for (const t of [1.2, 4.5, 5.9]) expect(P.moClipSourceTime(segs, 0, P.moClipOutputTime(segs, t))).toBeCloseTo(t, 6);
  });
  it('splits the kept part under the playhead', () => {
    expect(P.splitOf([], 0, 10, 4)).toEqual([{ in: 0, out: 4 }, { in: 4, out: 10 }]);
    expect(P.splitOf([{ in: 5, out: 8 }, { in: 1, out: 3 }], 0, 10, 2)).toEqual([{ in: 5, out: 8 }, { in: 1, out: 2 }, { in: 2, out: 3 }]);
    expect(P.splitOf([{ in: 1, out: 3 }], 0, 10, 4)).toBeNull();
    expect(P.splitOf([], 0, 10, 0.01)).toBeNull();
  });
});

describe('clip projects', () => {
  it('tells an edited video from an untouched one', () => {
    const fresh = { inT: 0, outT: 60, segments: [], cropEnabled: false, speed: 1, filter: 'none', blurRegions: [], captions: [], audioFx: { fadeIn: 0, fadeOut: 0 }, endCard: { enabled: false } };
    expect(P.moClipStateEdited(null, 60)).toBe(false);
    expect(P.moClipStateEdited(fresh, 60)).toBe(false);
    expect(P.moClipStateEdited({ ...fresh, captions: [{ text: '  ' }] }, 60)).toBe(false);
    expect(P.moClipStateEdited({ ...fresh, inT: 2 }, 60)).toBe(true);
    expect(P.moClipStateEdited({ ...fresh, outT: 30 }, 60)).toBe(true);
    expect(P.moClipStateEdited({ ...fresh, segments: [{ in: 0, out: 5 }, { in: 9, out: 12 }] }, 60)).toBe(true);
    expect(P.moClipStateEdited({ ...fresh, speed: 8 }, 60)).toBe(true);
    expect(P.moClipStateEdited({ ...fresh, captions: [{ text: 'Day 3' }] }, 60)).toBe(true);
    expect(P.moClipStateEdited({ ...fresh, audioFx: { fadeIn: 1 } }, 60)).toBe(true);
  });
});

describe('project sequence', () => {
  it('measures a queued clip as it will export', () => {
    expect(P.moClipOutLength({ inT: 2, outT: 6 })).toBeCloseTo(4, 6);
    expect(P.moClipOutLength({ inT: 0, outT: 600, speed: 8 })).toBeCloseTo(75, 6);
    expect(P.moClipOutLength({ inT: 0, outT: 9, segments: [{ in: 0, out: 2 }, { in: 5, out: 6 }] })).toBeCloseTo(3, 6);
    expect(P.moClipOutLength({ inT: 0, outT: 4, endCard: { enabled: true, seconds: 3 } })).toBeCloseTo(7, 6);
    expect(P.moClipOutLength(null)).toBe(0);
  });
  it('keeps the saved order, drops what is gone and adds what is new', () => {
    const sources = [{ id: 1, queue: [{ id: 1 }, { id: 2 }] }, { id: 2, queue: [{ id: 1 }] }];
    expect(P.moSequenceOrder([], sources)).toEqual([{ s: 1, c: 1 }, { s: 1, c: 2 }, { s: 2, c: 1 }]);
    const saved = [{ s: 2, c: 1 }, { s: 9, c: 9 }, { s: 1, c: 2, off: true }, { s: 2, c: 1 }];
    expect(P.moSequenceOrder(saved, sources)).toEqual([{ s: 2, c: 1 }, { s: 1, c: 2, off: true }, { s: 1, c: 1 }]);
  });
  it('joins parts at one even size, one rate, with silence where a part has none', () => {
    const g = P.moSequenceGraph({ parts: [{ duration: 2, hasAudio: true }, { duration: 1.5, hasAudio: false }], w: 1081, h: 1919, fps: 29.97 });
    expect(g.w).toBe(1082);
    expect(g.h).toBe(1920);
    expect(g.fps).toBe(30);
    expect(g.durationSec).toBeCloseTo(3.5, 6);
    expect(g.filterComplex).toContain('[0:a]aresample=48000');
    expect(g.filterComplex).toContain('anullsrc=r=48000:cl=stereo,atrim=duration=1.500');
    expect(g.filterComplex).not.toContain('[1:a]');
    expect(g.filterComplex).toContain('[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]');
  });
});

describe('timelapse tools', () => {
  it('maps times through segments at their own speeds', () => {
    const segs = [{ in: 0, out: 10 }, { in: 20, out: 100, speed: 8 }];
    expect(P.moClipOutputTime(segs, 5)).toBeCloseTo(5, 6);
    expect(P.moClipOutputTime(segs, 60)).toBeCloseTo(10 + 40 / 8, 6);
    expect(P.moClipSourceTime(segs, 0, 15)).toBeCloseTo(60, 6);
    for (const t of [3, 25, 99]) expect(P.moClipSourceTime(segs, 0, P.moClipOutputTime(segs, t))).toBeCloseTo(t, 6);
  });
  it('keeps a segment\'s speed on both halves of a split', () => {
    expect(P.splitOf([{ in: 0, out: 10, speed: 4 }], 0, 10, 6)).toEqual([{ in: 0, out: 6, speed: 4 }, { in: 6, out: 10, speed: 4 }]);
  });
  it('counts sped parts, the hold and the before and after in a clip\'s length', () => {
    const c = { inT: 0, outT: 100, segments: [{ in: 0, out: 10 }, { in: 20, out: 100, speed: 8 }], holdEnd: 2, beforeAfter: { enabled: true, seconds: 3 } };
    expect(P.moClipOutLength(c)).toBeCloseTo(10 + 10 + 2 + 3, 6);
  });
  it('stretches sound with atempo steps of at most 2', () => {
    expect(P.moAtempoChain(1)).toEqual([]);
    expect(P.moAtempoChain(4)).toEqual(['atempo=2', 'atempo=2']);
    expect(P.moAtempoChain(3)).toEqual(['atempo=2', 'atempo=1.5']);
    expect(P.moAtempoChain(0.25)).toEqual(['atempo=0.5', 'atempo=0.5']);
    expect(P.moSegSpeed({ speed: 0 })).toBe(1);
  });
});
