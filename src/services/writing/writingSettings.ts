// writingSettings.ts — what a person set about help with writing. Kept for the
// person, not for one workspace: how someone writes does not change with the folder.

import { getGlobalSettingsRegistry, type ISettingsRegistryService } from '../settingsRegistryService.js';

export const COMPLETION_SETTING = 'writing.completeWords';

/** Declares the setting (once): a row in Settings › Canvas. */
export function registerWritingSettings(registry: ISettingsRegistryService | undefined): void {
  if (!registry || registry.getSchema(COMPLETION_SETTING)) return;
  registry.register({ scope: 'user', category: 'Canvas', key: COMPLETION_SETTING, type: 'boolean', default: true, label: 'Complete Words', description: 'Shows the rest of a long word or name you have used on your pages. Tab takes it; keep typing to pass it by.' });
}

export function completionOn(): boolean {
  try { return getGlobalSettingsRegistry()?.getValue<boolean>(COMPLETION_SETTING) ?? true; } catch { return true; }
}
