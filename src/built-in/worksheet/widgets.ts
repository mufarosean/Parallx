// Worksheets: the small controls its panes build. Icon buttons, the sheet
// theme button, the tool's own icon.

import { createIconButton } from '../../ui/kit.js';
import { resolveSheetDark, setSheetAppearance, state } from './state.js';

/** An icon button of a pane's bar: the word is its tooltip, and stands in its place when the icon is missing. `id` declares it in the scene. */
export function iconBtn(iconId: string, label: string, opts: { id: string; command: string; hint?: string }): HTMLButtonElement {
  const b = createIconButton(null, { id: opts.id, icon: iconId, title: label, hint: opts.hint, command: opts.command });
  paintIconBtn(b, iconId, label, opts.hint);
  return b;
}

export function paintIconBtn(b: HTMLButtonElement, iconId: string, label: string, hint?: string): void {
  let svg = '';
  try { svg = state.api?.icons?.createIconHtml?.(iconId, 16) ?? ''; } catch { svg = ''; }
  if (svg) b.innerHTML = svg; else b.textContent = label;
  // The app's tooltip collapses line breaks, so the word and the hint read as two sentences.
  b.title = hint ? `${label}. ${hint}` : label;
  b.setAttribute('aria-label', label);
}

/** Sun when the sheet is dark (click for light), moon when light. */
export function paintSheetThemeButton(btn: HTMLButtonElement): void {
  const dark = resolveSheetDark();
  paintIconBtn(btn, dark ? 'sun' : 'moon', dark ? 'Light Sheet' : 'Dark Sheet', 'Flips the sheet only. Settings has a follow-the-app option.');
}

/** The theme button's command: the sheet light when dark, dark when light. */
export const FLIP_THEME_COMMAND = 'worksheet.flipSheetTheme';
export function flipSheetTheme(): Promise<void> { return setSheetAppearance(resolveSheetDark() ? 'light' : 'dark'); }

export function makeSheetThemeButton(): HTMLButtonElement {
  const btn = iconBtn('moon', 'Dark Sheet', { id: 'worksheet.sheetTheme', command: FLIP_THEME_COMMAND });
  paintSheetThemeButton(btn);
  return btn;
}

export const WS_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/></svg>';
