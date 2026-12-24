// The row of starts under an empty Canvas page (src/built-in/canvas/canvasTemplatePicker.ts):
// which templates it shows, and in what order.
import { describe, expect, it } from 'vitest';
import { PAGE_STARTS_MAX, pageStartsOf } from '../../src/built-in/canvas/canvasTemplatePicker';

const t = (id: string, source: 'builtin' | 'user') => ({ id, name: id, description: '', icon: 'file', source, defaultTitle: id, buildDoc: () => ({}) }) as never;

describe('the starts of a new page', () => {
  it('are the user\'s own templates first, then the built-in ones', () => {
    expect(pageStartsOf([t('daily', 'builtin'), t('mine', 'user'), t('quiz', 'builtin')]).map((x: { id: string }) => x.id)).toEqual(['mine', 'daily', 'quiz']);
  });
  it('stop at five: All Templates… holds the rest', () => {
    const many = [...Array(4)].map((_, i) => t(`b${i}`, 'builtin')).concat([...Array(4)].map((_, i) => t(`u${i}`, 'user')));
    expect(PAGE_STARTS_MAX).toBe(5);
    expect(pageStartsOf(many).map((x: { id: string }) => x.id)).toEqual(['u0', 'u1', 'u2', 'u3', 'b0']);
    expect(pageStartsOf(many, 0)).toEqual([]);
  });
});
