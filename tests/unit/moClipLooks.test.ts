/**
 * The image editor's presets as looks for a clip (ext/media-organizer/
 * clip-looks.js, docs/CLIPS.md): what of a photo look a table can hold, the
 * lattice and the .cube file ffmpeg reads, and whose look a clip wears when
 * its preset changes or goes. The engine at work, and the colours of an
 * exported file, are held by tests/probes/atelier-clip-probe.mjs.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
// @ts-expect-error a plain extension module
import { CLIP_LUT_SIZE, moClipLookList, moClipNeedsFrames, moClipReach, moCubeText, moIsClipLook, moLatticePixels } from '../../ext/media-organizer/clip-looks.js';

const main = readFileSync(resolve(__dirname, '../../ext/media-organizer/main.js'), 'utf8');

describe('a photo look as a table of colours', () => {
  it('holds light and colour; what asks a pixel’s neighbours or its place is drawn frame by frame', () => {
    expect(moClipNeedsFrames({ exposure: 0.2, warmth: 0.1, bw: true, curve: { rgb: [[0, 0.1], [1, 1]] }, vignetteMid: 0.2, grainSize: 1, sharpenRadius: 2 })).toBe(false);
    for (const key of ['clarity', 'vignette', 'grain', 'sharpen', 'noise']) expect(moClipNeedsFrames({ exposure: 0.2, [key]: -0.3 })).toBe(true);
    expect([moClipNeedsFrames(undefined), moClipNeedsFrames(null)]).toEqual([false, false]);
  });

  it('knows every slider of the editor’s Effects and Detail sections: a new one there must be drawn too', () => {
    // A slider with a parent (the vignette's midpoint) does nothing by itself.
    const keys = ['MO_EDIT_EFFECTS', 'MO_EDIT_DETAIL'].flatMap((name) => {
      const at = main.indexOf(`const ${name} = [`);
      return [...main.slice(at, main.indexOf(';\n', at)).matchAll(/\['(\w+)', '[A-Z][^\]]*\]/g)].map((m) => ({ key: m[1], parent: /'(\w+)'\]$/.exec(m[0])![1] }));
    });
    expect(keys.length).toBeGreaterThanOrEqual(12);
    const own = keys.filter((k) => !keys.some((x) => x.key === k.parent));
    expect(own.length).toBe(8);
    for (const { key } of own) expect([key, moClipNeedsFrames({ [key]: 1 })]).toEqual([key, true]);
  });

  it('a neighbourhood is as wide as on the stage, whatever the size of the picture', () => {
    expect(moClipReach(1280, 1, 1280, 720)).toBe(1); // the stage itself
    expect(moClipReach(640, 1, 1280, 720)).toBe(0.5); // exported at half the size
    expect(moClipReach(608, 0.475, 1280, 720)).toBeCloseTo(1); // cropped, not made smaller
    expect(moClipReach(3840, 1, 3840, 2160)).toBe(2); // 4K: the stage takes 1920 of it
  });

  it('every point of the lattice is a whole level of an 8-bit picture', () => {
    expect(255 % (CLIP_LUT_SIZE - 1)).toBe(0);
  });

  it('a picture left as it is becomes the table that changes nothing, red fastest', () => {
    const n = 4;
    const lines = moCubeText(moLatticePixels(n), n, 255).trim().split('\n');
    expect(lines[0]).toBe('LUT_3D_SIZE 4');
    expect(lines).toHaveLength(1 + n ** 3);
    for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
      expect(lines[1 + r + g * n + b * n * n]).toBe([r, g, b].map((v) => (v / (n - 1)).toFixed(5)).join(' '));
    }
  });

  it('holds what the engine answers inside 0 to 1', () => {
    expect(moCubeText(new Float32Array(32).map((_, i) => (i % 4 ? 1.4 : -0.2)), 2, 1).split('\n')[1]).toBe('0.00000 1.00000 1.00000');
  });
});

describe('whose look a clip wears', () => {
  const night = { id: 3, name: 'Night walk', look: { warmth: -0.5 } };
  const worn = { preset: 3, name: 'Night walk', look: { warmth: -0.5 } };

  it('the preset’s, while it holds the same look', () => {
    expect(moIsClipLook(worn, night)).toBe(true);
    expect(moClipLookList([night], worn)).toEqual([worn]);
    expect(moClipLookList([night], null)).toEqual([worn]);
  });

  it('its own once the preset is changed or deleted: it stays, first in the list', () => {
    const changed = { ...night, look: { warmth: 0.5 } };
    expect(moIsClipLook(worn, changed)).toBe(false);
    expect(moClipLookList([changed], worn).map((l: { look: unknown }) => l.look)).toEqual([{ warmth: -0.5 }, { warmth: 0.5 }]);
    expect(moClipLookList([], worn)).toEqual([worn]);
    expect(moIsClipLook(null, night)).toBe(false);
  });
});
