/**
 * promptLayer.test.ts: a pick list, a question or a field a dialog asks for
 * is in front of that dialog, never behind it.
 */
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = (p: string) => readFileSync(join(__dirname, '../../src', p), 'utf8');

it('what a dialog asks stands between the dialog and the menus', () => {
  const z = (name: string) => Number(new RegExp(`--px-z-${name}:\\s*(\\d+)`).exec(css('theme/px-tokens.css'))?.[1]);
  expect(z('prompt')).toBeGreaterThan(z('modal')); expect(z('prompt')).toBeLessThan(z('popup'));
  const sheet = css('api/notificationService.css');
  for (const part of ['parallx-modal-overlay', 'parallx-notification-prompts-container']) expect(new RegExp(`\\.${part} \\{[^}]*z-index: var\\(--px-z-prompt\\)`).test(sheet), part).toBe(true);
});
