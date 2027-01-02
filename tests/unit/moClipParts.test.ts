// The kept parts of a clip (clip-parts.js): whatever is done to them, no moment of the video is in two.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
// @ts-expect-error a plain extension module
import * as P from '../../ext/media-organizer/clip-parts.js';

type Part = { in: number; out: number; speed?: number; ease?: boolean };
const D = 12;
const three: Part[] = [{ in: 0, out: 4 }, { in: 4, out: 8 }, { in: 8, out: 12 }];
const spans = (l: Part[]) => l.map((p) => [+p.in.toFixed(3), +p.out.toFixed(3)]);
const sound = (l: Part[]) => {
  const s = [...l].sort((a, b) => a.in - b.in);
  return s.every((p, i) => p.in >= -1e-9 && p.out <= D + 1e-9 && p.out - p.in >= P.MO_PART_MIN - 1e-6 && (i === 0 || p.in >= s[i - 1].out - 1e-9));
};

describe('moving an edge', () => {
  it('a part made longer over the one it touches moves the cut: nothing twice, nothing lost', () => {
    expect(spans(P.moPartsEdge(three, 1, 'out', 9.5, D))).toEqual([[0, 4], [4, 9.5], [9.5, 12]]);
    expect(spans(P.moPartsEdge(three, 1, 'in', 2, D))).toEqual([[0, 2], [2, 8], [8, 12]]);
  });
  it('made shorter, it leaves a gap; longer again, it takes the gap back and stops at the next part', () => {
    const gap = P.moPartsEdge(three, 1, 'out', 6, D);
    expect(spans(gap)).toEqual([[0, 4], [4, 6], [8, 12]]);
    expect(spans(P.moPartsEdge(gap, 1, 'out', 11, D))).toEqual([[0, 4], [4, 8], [8, 12]]);
  });
  it('never past the end, never through the neighbour, never to nothing', () => {
    expect(spans(P.moPartsEdge(three, 2, 'out', 40, D))[2]).toEqual([8, 12]);
    expect(spans(P.moPartsEdge(three, 1, 'out', 40, D))).toEqual([[0, 4], [4, 11.95], [11.95, 12]]);
    expect(spans(P.moPartsEdge(three, 1, 'out', 1, D))[1]).toEqual([4, 4.05]);
  });
  it('the neighbour is the one beside it in the video, in whatever order they play', () => {
    const order = [three[2], three[0], three[1]];
    expect(spans(P.moPartsEdge(order, 2, 'out', 9, D))).toEqual([[9, 12], [0, 4], [4, 9]]);
  });
  it('a slide keeps the length and stays between the neighbours', () => {
    const l = [{ in: 0, out: 3 }, { in: 5, out: 6 }, { in: 8, out: 12 }];
    expect(spans(P.moPartsSlide(l, 1, 9, D))[1]).toEqual([7, 8]);
    expect(spans(P.moPartsSlide(l, 1, -9, D))[1]).toEqual([3, 4]);
    expect(spans(P.moPartsSlide(three, 1, 1, D))).toEqual(spans(three));
  });
});

describe('In, Out, Split and what was cut', () => {
  const l: Part[] = [{ in: 0, out: 3, speed: 2 }, { in: 5, out: 8 }];
  it('In and Out act on the part under the playhead, or on the part beside the cut it is in', () => {
    expect(P.moPartsMark(l, 'in', 6, D)).toMatchObject({ sel: 1, parts: [{ in: 0 }, { in: 6, out: 8 }] });
    expect(P.moPartsMark(l, 'in', 4, D)).toMatchObject({ sel: 1, parts: [{ in: 0 }, { in: 4, out: 8 }] });
    expect(P.moPartsMark(l, 'out', 4, D)).toMatchObject({ sel: 0, parts: [{ out: 4 }, { in: 5 }] });
    expect(P.moPartsMark(l, 'in', 10, D)).toBeNull();
  });
  it('a split keeps the speed on both sides, and is refused at an edge', () => {
    expect(P.moPartsSplit(l, 1)).toEqual({ sel: 1, parts: [{ in: 0, out: 1, speed: 2 }, { in: 1, out: 3, speed: 2 }, l[1]] });
    expect(P.moPartsSplit(l, 3)).toBeNull();
    expect(P.moPartsSplit(l, 4)).toBeNull();
  });
  it('brought back, a gap joins two parts of one speed, and goes to one of two with their own', () => {
    expect(P.moPartsRestore([{ in: 0, out: 3 }, { in: 5, out: 8 }], 3, 5)).toEqual({ sel: 0, parts: [{ in: 0, out: 8 }] });
    expect(P.moPartsRestore(l, 3, 5)).toEqual({ sel: 0, parts: [{ in: 0, out: 5, speed: 2 }, l[1]] });
    expect(P.moPartsRestore(l, 8, 12)).toEqual({ sel: 1, parts: [l[0], { in: 5, out: 12 }] });
  });
  it('dead air is cut out of every part, each at its own speed', () => {
    expect(P.moPartsOnly(l, [{ in: 1, out: 6 }, { in: 7, out: 12 }])).toEqual([{ in: 1, out: 3, speed: 2 }, { in: 5, out: 6 }, { in: 7, out: 8 }]);
  });
  it('a stored list with a part twice, past the end or upside down is made sound', () => {
    const got = P.moPartsSound([{ in: 4, out: 9.5 }, { in: 8, out: 40 }, { in: 3, out: 2 }, { in: 0, out: 4 }, null], D);
    expect(spans(got)).toEqual([[4, 9.5], [9.5, 12], [0, 4]]);
  });
  it('thousands of random steps, and it always holds', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let run = 0; run < 60; run++) {
      let l: Part[] = [{ in: 0, out: D }];
      for (let k = 0; k < 80; k++) {
        const i = Math.floor(rnd() * l.length), t = rnd() * (D + 2) - 1, before = JSON.stringify(l), was = l;
        const op = Math.floor(rnd() * 7);
        if (op < 2) l = P.moPartsSplit(l, t)?.parts ?? l;
        else if (op === 2) l = P.moPartsEdge(l, i, rnd() < 0.5 ? 'in' : 'out', t, D);
        else if (op === 3) l = P.moPartsSlide(l, i, t - 6, D);
        else if (op === 4) l = P.moPartsMark(l, rnd() < 0.5 ? 'in' : 'out', Math.max(0, Math.min(D, t)), D)?.parts ?? l;
        else if (op === 5 && l.length > 1) { l = [...l]; l.splice(Math.floor(rnd() * l.length), 0, l.splice(i, 1)[0]); }
        else if (op === 6 && l.length > 1) {
          const s = [...l].sort((a, b) => a.in - b.in), g = s.findIndex((p, n) => n && p.in - s[n - 1].out > 0.02);
          if (g > 0) l = P.moPartsRestore(l, s[g - 1].out, s[g].in).parts;
        }
        expect(JSON.stringify(was)).toBe(before);
        if (!sound(l)) throw new Error(`step ${k} of ${run}: ${JSON.stringify(l)}`);
      }
    }
  });
});

describe('the time they run for', () => {
  const l: Part[] = [{ in: 0, out: 3 }, { in: 3, out: 6, speed: 0.5, ease: true }, { in: 8, out: 10, speed: 4 }];
  it('each at its own speed', () => {
    expect(P.moPartsSeconds([{ in: 0, out: 2 }, { in: 4, out: 8, speed: 2 }])).toBe(4);
  });
  it('an easing part starts at the speed before it and ends at the speed after', () => {
    const p = P.moPartPace(l, 1);
    expect([p.speedAt(0), p.speedAt(1.5), p.speedAt(3)].map((v) => +v.toFixed(3))).toEqual([1, 0.5, 4]);
    expect([p.slow, p.fast]).toEqual([0.5, 4]);
    let sum = 0;
    for (let x = 0; x < 3; x += 0.0005) sum += 0.0005 / p.speedAt(x + 0.00025);
    expect(p.seconds).toBeCloseTo(sum, 2);
    for (const x of [0, 0.3, 1, 1.7, 2.2, 2.9, 3]) expect(p.at(p.secondsAt(x))).toBeCloseTo(x, 6);
  });
  it('two that ease meet halfway; the ends of the clip have nothing to ease from', () => {
    const two = [{ in: 0, out: 3, ease: true }, { in: 3, out: 6, speed: 4, ease: true }];
    expect(P.moPartPace(two, 0).speedAt(3)).toBeCloseTo(2);
    expect(P.moPartPace(two, 1).speedAt(0)).toBeCloseTo(2);
    expect(P.moPartPace(two, 0).speedAt(0)).toBe(1);
    expect(P.moPartPace(two, 1).speedAt(3)).toBe(4);
  });
  it('a moment of the video and a second of the clip are two names of one thing', () => {
    for (const t of [0.5, 2.9, 3.4, 5.9, 8.1, 9.9]) expect(P.moPartsMomentAt(l, P.moPartsPlayAt(l, t))).toBeCloseTo(t, 5);
    expect(P.moPartsPlayAt(l, 7)).toBeNull();
    const end = P.moPartsPlayAt(l, 6);
    expect([P.moPartsMomentAt(l, end), P.moPartsMomentAt(l, end, true)].map((v) => +v.toFixed(6))).toEqual([8, 6]); // what begins there, what ends there
    expect(P.moPartsStayAt(l, 7)).toBe(P.moPartsPlayAt(l, 8));
    expect(P.moPartsStayAt(l, 11)).toBeCloseTo(P.moPartsSeconds(l));
  });
  it('from the playhead for three seconds, as the clip plays', () => {
    const two = [{ in: 0, out: 2 }, { in: 5, out: 12, speed: 2 }];
    expect(P.moPartsFrom(two, 1, 3)).toEqual([{ in: 1, out: 2 }, { in: 5, out: 9, speed: 2 }]);
    expect(P.moPartsFrom(two, 99, 3)).toEqual([{ in: 6, out: 12, speed: 2 }]); // at the end: its last three
    expect(P.moPartsFrom([{ in: 0, out: 1 }], 0.5, 3)).toEqual([{ in: 0, out: 1 }]);
  });
  const has = spawnSync('ffmpeg', ['-version']).status === 0;
  it.skipIf(!has)('ffmpeg works the same pace out', () => {
    const p = P.moPartPace(l, 1);
    const xs = [0, 0.4, 1.2, 2.1, 2.8];
    for (const x of xs) {
      const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=black:s=16x16:r=1000:d=0.001,setpts='(${p.expr(String(x))})/TB+1/TB',showinfo`, '-f', 'null', '-', '-loglevel', 'info'], { encoding: 'utf8' });
      const got = Number(/pts_time:([\d.]+)/.exec(r.stderr)?.[1]) - 1;
      expect(got).toBeCloseTo(p.secondsAt(x), 2);
    }
  });
});

describe('a speed', () => {
  it('on the slider, typed, and said', () => {
    for (const v of [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8, 64]) expect(P.moSpeedFrom(P.moSpeedPos(v))).toBe(v);
    for (let v = 0.1, n = 0; v < 64 && n < 200; n++) { const up = P.moSpeedStep(v, 1); expect(up).toBeGreaterThan(v); expect(P.moSpeedStep(up, -1)).toBeLessThan(up); v = up; }
    expect([P.moSpeedStep(1, 1), P.moSpeedStep(1, -1), P.moSpeedStep(0.5, 1), P.moSpeedStep(2, 1)]).toEqual([1.1, 0.95, 0.55, 2.25]);
    expect(['0.75', '3x', '50%', '1,5×', 'fast', '0', '5000'].map(P.moSpeedParse)).toEqual([0.75, 3, 0.5, 1.5, null, null, 1000]);
    expect([0.75, 1, 2.5, 13.25].map(P.moSpeedText)).toEqual(['0.75×', '1×', '2.5×', '13.3×']);
  });
});
