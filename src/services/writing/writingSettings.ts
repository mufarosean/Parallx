// writingSettings.ts — what a person set about help with writing: whether
// grammar is checked, whether words are completed, the grammar rules they
// turned off and the marks they chose to ignore. Kept for the person, not
// for one workspace: how someone writes does not change with the folder.

import { getGlobalSettingsRegistry, type ISettingsRegistryService } from '../settingsRegistryService.js';
import type { IDisposable } from '../../platform/lifecycle.js';

export const GRAMMAR_SETTING = 'writing.checkGrammar';
export const COMPLETION_SETTING = 'writing.completeWords';
const RULES_OFF_SETTING = 'writing.grammarRulesOff';
const IGNORED_SETTING = 'writing.grammarIgnored';

/** A rule a person turned off, with the change it was offering then: that is how they know it again. */
export interface TurnedOffRule {
  readonly rule: string;
  readonly example: string;
}

/** Marks ignored one at a time that are remembered; the oldest go first. */
const IGNORED_KEPT = 1000;

/** Declares the settings (once): two rows in Settings › Canvas, and two lists the app keeps itself. */
export function registerWritingSettings(registry: ISettingsRegistryService | undefined): void {
  if (!registry || registry.getSchema(GRAMMAR_SETTING)) return;
  const common = { scope: 'user', category: 'Canvas' } as const;
  registry.register({ ...common, key: GRAMMAR_SETTING, type: 'boolean', default: true, label: 'Check Grammar', description: 'Underlines likely mistakes as you write a page. It runs on this computer.' });
  registry.register({ ...common, key: COMPLETION_SETTING, type: 'boolean', default: true, label: 'Complete Words', description: 'Shows the rest of a long word or name you have used on your pages. Tab takes it; keep typing to pass it by.' });
  registry.register({ ...common, key: RULES_OFF_SETTING, type: 'object', default: { rules: [] }, description: 'Grammar rules turned off.', hidden: true });
  registry.register({ ...common, key: IGNORED_SETTING, type: 'object', default: { marks: [] }, description: 'Grammar marks ignored.', hidden: true });
}

function read<T>(key: string, fallback: T): T {
  try { return getGlobalSettingsRegistry()?.getValue<T>(key) ?? fallback; } catch { return fallback; }
}

async function write(key: string, value: unknown): Promise<void> {
  await getGlobalSettingsRegistry()?.setValue(key, value);
}

export const grammarOn = (): boolean => read<boolean>(GRAMMAR_SETTING, true);
export const completionOn = (): boolean => read<boolean>(COMPLETION_SETTING, true);

export function rulesTurnedOff(): readonly TurnedOffRule[] {
  const list = read<{ rules?: unknown }>(RULES_OFF_SETTING, {}).rules;
  return Array.isArray(list) ? list.filter((r): r is TurnedOffRule => typeof r?.rule === 'string' && typeof r?.example === 'string') : [];
}

export async function turnRuleOff(rule: string, example: string): Promise<void> {
  await write(RULES_OFF_SETTING, { rules: [...rulesTurnedOff().filter((r) => r.rule !== rule), { rule, example }] });
}

export async function turnRuleOn(rule: string): Promise<void> {
  await write(RULES_OFF_SETTING, { rules: rulesTurnedOff().filter((r) => r.rule !== rule) });
}

export function ignoredMarks(): readonly string[] {
  const list = read<{ marks?: unknown }>(IGNORED_SETTING, {}).marks;
  return Array.isArray(list) ? list.filter((m): m is string => typeof m === 'string') : [];
}

export async function ignoreMark(mark: string): Promise<void> {
  await write(IGNORED_SETTING, { marks: [...ignoredMarks().filter((m) => m !== mark), mark].slice(-IGNORED_KEPT) });
}

/** Hears any of the four change. */
export function onDidChangeWritingSettings(listener: () => void): IDisposable {
  const keys = new Set([GRAMMAR_SETTING, COMPLETION_SETTING, RULES_OFF_SETTING, IGNORED_SETTING]);
  return getGlobalSettingsRegistry()?.onDidChange((e) => { if (keys.has(e.key)) listener(); }) ?? { dispose: () => { /* nothing heard */ } };
}
