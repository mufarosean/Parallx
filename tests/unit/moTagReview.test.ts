// moTagReview.test.ts — Tag Review's own rules (tag-review.js): which row is in
// use as rows come and go, what a tag's chip says, and the line under the title.
import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { moTagChipText, moTagHeadLine, moTagRowInUse } from '../../ext/media-organizer/tag-review.js';

describe('the row in use', () => {
  it('starts on the first to review, else the first row', () => {
    expect(moTagRowInUse([], [1, 2, 3], null, 2)).toBe(2);
    expect(moTagRowInUse([], [1, 2], null, undefined)).toBe(1);
    expect(moTagRowInUse([], [], null, undefined)).toBe(null);
  });
  it('stays while its row stays, whatever comes or goes around it', () => {
    expect(moTagRowInUse([1, 2, 3], [2, 3, 4], 3, 2)).toBe(3);
  });
  it('goes to the row that took its place once approved or skipped, the last one at the end', () => {
    expect(moTagRowInUse([1, 2, 3], [1, 3], 2, 1)).toBe(3);
    expect(moTagRowInUse([1, 2, 3, 4], [1, 4], 2, 1)).toBe(4);
    expect(moTagRowInUse([1, 2, 3], [1, 2], 3, 1)).toBe(2);
    expect(moTagRowInUse([1], [], 1, undefined)).toBe(null);
  });
});

describe('a tag\'s chip', () => {
  it('says its name, and its path only when it sits in more than one place', () => {
    expect(moTagChipText('PLACES › COAST › CLIFFS', 1, ' › ')).toEqual({ leaf: 'CLIFFS', path: '' });
    expect(moTagChipText('POSE › FACE', 2, ' › ')).toEqual({ leaf: 'FACE', path: 'POSE › ' });
    expect(moTagChipText('FACE', 2, ' › ')).toEqual({ leaf: 'FACE', path: '' });
  });
});

describe('the line under the title', () => {
  it('is how far a run is, or what stopped it, and nothing otherwise', () => {
    expect(moTagHeadLine({ running: true, done: 4, error: null }, 8)).toBe('Tagging 5 of 12');
    expect(moTagHeadLine({ running: true, done: 5, error: null }, 0)).toBe('Tagging 5 of 5');
    expect(moTagHeadLine({ running: false, done: 5, error: 'No chat model.' }, 3)).toBe('No chat model.');
    expect(moTagHeadLine({ running: false, done: 5, error: null }, 3)).toBe('');
  });
});
