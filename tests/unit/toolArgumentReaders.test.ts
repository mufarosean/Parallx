// What the AI sent to Concept Lab and to photo tagging, read before either
// does anything: a word, id or number that cannot be read is refused with
// what is accepted, never turned into a default.
import { describe, it, expect } from 'vitest';
// @ts-expect-error plain JS module
import { readToolParams } from '../../ext/concept-lab/tool-params.js';
// @ts-expect-error plain JS module
import { readTagRequest } from '../../ext/media-organizer/tag-tool.js';

describe('Concept Lab parameters', () => {
  const small = { id: 'small', params: {} };
  const big = { id: 'big', params: { x: { min: 0, max: 500, value: 90 } } };
  const mod = { id: 'm', params: [{ key: 'x', min: 0, max: 10, step: 0.1 }, { key: 'n', min: 1, max: 30, step: 1 }], presets: [small, big] };

  it('takes numbers in range, written either way, and leaves what was not given', () => {
    expect(readToolParams(mod, null, { x: '2.5', n: 4 })).toEqual({ values: { x: 2.5, n: 4 } });
    for (const none of [undefined, null, '', {}, { x: null }]) expect(readToolParams(mod, null, none)).toEqual({ values: null });
  });

  it('refuses an unknown key, what is not a number, and what is out of range', () => {
    expect(readToolParams(mod, null, { y: 1 }).problem).toMatch(/no parameter "y". It has: x, n/);
    expect(readToolParams(mod, null, { x: 'high' }).problem).toMatch(/from 0 to 500/);
    expect(readToolParams(mod, null, { n: 2.5 }).problem).toMatch(/whole number from 1 to 30/);
    expect(readToolParams(mod, null, { x: 501 }).problem).toBeTruthy();
    expect(readToolParams(mod, small, { x: 90 }).problem).toMatch(/from 0 to 10 at the "small" preset/);
    expect(readToolParams(mod, big, { x: 90 }).values).toEqual({ x: 90 });
    expect(readToolParams(mod, null, 'x=3').problem).toMatch(/object/);
  });
});

describe('photo tagging', () => {
  it('photo ids alone are the photos asked for, never the untagged ones', () => {
    expect(readTagRequest({ photoIds: [5, '6', 5] })).toEqual({ scope: 'photos', mode: 'add', ids: [5, 6], limit: 50, countOnly: false });
    expect(readTagRequest({})).toMatchObject({ scope: 'untagged', ids: [] });
    expect(readTagRequest({ scope: 'untagged', photoIds: [], countOnly: 'true' })).toMatchObject({ scope: 'untagged', countOnly: true });
  });

  it('refuses what it cannot read', () => {
    expect(readTagRequest({ scope: 'all' }).problem).toMatch(/untagged, tagged, photos/);
    expect(readTagRequest({ mode: 'replace' }).problem).toMatch(/add, retag/);
    expect(readTagRequest({ photoIds: ['beach.jpg'] }).problem).toMatch(/photo ids/);
    expect(readTagRequest({ scope: 'photos' }).problem).toMatch(/photoIds is required/);
    expect(readTagRequest({ scope: 'tagged', photoIds: [5] }).problem).toMatch(/leave one of them out/);
    expect(readTagRequest({ limit: 5000 }).problem).toMatch(/1 to 1000/);
    expect(readTagRequest({ countOnly: 'maybe' }).problem).toMatch(/true, false/);
  });
});
