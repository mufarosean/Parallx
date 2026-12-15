import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { FORWARDED_THEME_TOKENS } from '../../src/ui/sandboxedHtml';
import { lintStyleSource } from '../../src/ui/styleLint';

const skill = fs.readFileSync('src/built-in/chat/skills/build-mini-app.md', 'utf8');

describe('one set of look rules for every mini-app', () => {
  it('a frame is given the six theme hues the rules name', () => {
    for (let i = 1; i <= 6; i++) {
      expect(FORWARDED_THEME_TOKENS).toContain(`--px-viz-${i}`);
      expect(fs.readFileSync('src/theme/px-tokens.css', 'utf8')).toContain(`--px-viz-${i}:`);
    }
    expect(skill).toContain('rgb(var(--px-viz-1))');
  });
  it('the way the rules say to use a hue passes the style check', () => {
    expect(lintStyleSource('.a { color: rgb(var(--px-viz-1)); background: rgb(var(--px-viz-2) / 0.4); }')).toEqual([]);
  });
  it('the guide has one look section, not one per kind of app', () => {
    expect(skill.match(/^## The look/gm)).toHaveLength(1);
  });
});
