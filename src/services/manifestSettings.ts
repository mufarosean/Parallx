// manifestSettings.ts — the declarative path for extension settings.
//
// An extension can either call ISettingsRegistryService.register() imperatively
// (what built-ins do), OR declare `contributes.configuration` in its manifest.
// This maps the manifest form into the same unified registry, so declared
// settings show up in the Settings hub and read/write through one service —
// the standard way new extensions wire settings into the app.
//
// THE BRIDGE (standardization P1): manifest keys are ALSO what extensions
// read through `parallx.workspace.getConfiguration()` — a different store
// (`config:` keys) from the registry's `settings.overrides`. Before this
// bridge the two never met: editing an extension setting in the Settings
// hub wrote a value the extension never read (media-organizer documents
// the defect in its own comments). Every manifest key now registers WITH
// a binding onto the ConfigurationService, making the `config:` store the
// single truth: hub edits write it, extension reads see them, extension
// writes flow back into the hub via the change event.

import type { ISettingSchema, SettingType, ISettingBinding } from './settingsRegistryService.js';
import { Emitter } from '../platform/events.js';
import { toDisposable, type IDisposable } from '../platform/lifecycle.js';
import type { Event } from '../platform/events.js';

interface ManifestConfigProperty {
  type?: string;
  default?: unknown;
  description?: string;
  enum?: readonly string[];
  // Tolerated if a manifest includes them, though not in the core type.
  minimum?: number;
  maximum?: number;
  scope?: string;
  category?: string;
  /** A string kept encrypted at rest (safeStorage), never in a settings file. */
  secret?: boolean;
  /** The name shown in Settings (Title Case); derived from the key when absent. */
  label?: string;
  /** "multilineText" (VS Code's name): a string edited in a text area. */
  editPresentation?: string;
  /** Text-area rows for a multiline string. */
  rows?: number;
  /** The name shown for each `enum` value, in the same order (VS Code's name). */
  enumItemLabels?: readonly string[];
}

interface ManifestLike {
  id: string;
  name?: string;
  contributes?: {
    configuration?: readonly { title?: string; properties?: Record<string, ManifestConfigProperty> }[];
  };
}

/** Minimal slice of the settings registry this bridge needs. */
interface RegistryLike {
  register(schema: ISettingSchema): void;
  unregister?(key: string): void;
  getSchema(key: string): ISettingSchema | undefined;
  bind?<T>(key: string, binding: ISettingBinding<T>): void;
}

/** Minimal slice of the ConfigurationService the binding routes through. */
export interface ConfigBridgeLike {
  getConfiguration(section?: string): {
    get<T>(key: string, defaultValue?: T): T | undefined;
    update(key: string, value: unknown): Promise<void>;
  };
  onDidChangeConfiguration?: Event<{ affectedKeys: readonly string[] }>;
}

function mapType(t: string | undefined, hasEnum: boolean): SettingType | null {
  if (hasEnum) return 'enum';
  switch (t) {
    case 'boolean': return 'boolean';
    case 'number': case 'integer': return 'number';
    case 'string': return 'string';
    case 'object': case 'array': return 'object';
    default: return null;
  }
}

function defaultFor(type: SettingType, prop: ManifestConfigProperty): unknown {
  if (prop.default !== undefined) return prop.default;
  switch (type) {
    case 'boolean': return false;
    case 'number': return 0;
    case 'enum': return prop.enum?.[0] ?? '';
    case 'object': return {};
    default: return '';
  }
}

/**
 * Register every `contributes.configuration` property from a manifest into the
 * unified settings registry. Idempotent — keys already registered (e.g. by the
 * extension imperatively) are skipped.
 *
 * When `config` is provided, each key is BOUND to the ConfigurationService:
 * the `config:` store the extension reads becomes the single truth, and hub
 * edits finally reach the extension (and vice versa, live).
 */
export function registerManifestConfiguration(
  registry: RegistryLike,
  manifest: ManifestLike,
  config?: ConfigBridgeLike,
): IDisposable {
  const registered: string[] = [];
  const subscriptions: IDisposable[] = [];
  const done = toDisposable(() => {
    for (const d of subscriptions) d.dispose();
    for (const key of registered) registry.unregister?.(key);
  });
  const sections = manifest.contributes?.configuration;
  if (!sections || sections.length === 0) return done;

  for (const section of sections) {
    const category = section.title || manifest.name || manifest.id;
    for (const [key, prop] of Object.entries(section.properties ?? {})) {
      if (registry.getSchema(key)) continue;
      const mapped = mapType(prop.type, Array.isArray(prop.enum) && prop.enum.length > 0);
      const type: SettingType | null = mapped === "string" && prop.editPresentation === "multilineText" && !prop.secret ? "multiline" : mapped;
      if (!type) {
        console.warn(`[manifestSettings] "${manifest.id}" config "${key}": unsupported type "${prop.type}" — skipped.`);
        continue;
      }
      const schema: ISettingSchema = {
        key,
        type,
        default: defaultFor(type, prop),
        scope: prop.scope === 'user' ? 'user' : 'workspace',
        description: prop.description ?? key,
        ...(prop.label ? { label: prop.label } : {}),
        category,
        ...(type === 'enum' ? { enumValues: prop.enum } : {}),
        ...(type === 'enum' && Array.isArray(prop.enumItemLabels) && prop.enumItemLabels.length === prop.enum?.length ? { enumLabels: Object.fromEntries(prop.enum.map((v, i) => [v, String(prop.enumItemLabels![i])])) } : {}),
        ...(prop.minimum !== undefined ? { min: prop.minimum } : {}),
        ...(prop.maximum !== undefined ? { max: prop.maximum } : {}),
        ...(type === "multiline" && prop.rows ? { rows: prop.rows } : {}),
        ...(prop.secret && type === 'string' ? { secret: true, scope: 'user' as const } : {}),
      };
      try {
        registry.register(schema);
        registered.push(key);
        // Secrets live in safeStorage (the registry's own path), never in
        // the configuration file an extension's settings are bound to.
        if (config && registry.bind && !schema.secret) {
          registry.bind(key, _configBinding(key, schema.default, config, subscriptions));
        }
      } catch (err) {
        console.warn(`[manifestSettings] failed to register "${key}" from "${manifest.id}":`, err);
      }
    }
  }
  return done;
}

/** A registry binding that routes one key through the ConfigurationService. */
function _configBinding(key: string, schemaDefault: unknown, config: ConfigBridgeLike, subscriptions: IDisposable[]): ISettingBinding {
  const cfg = config.getConfiguration();

  // External mutations (the extension calling cfg.update) propagate into
  // the registry so the hub stays live. One filtered subscription per key,
  // released with the tool's settings (it was turned off).
  let onDidChange: Event<unknown> | undefined;
  if (config.onDidChangeConfiguration) {
    const emitter = new Emitter<unknown>();
    const sub = config.onDidChangeConfiguration((e) => {
      if (e.affectedKeys.includes(key)) emitter.fire(cfg.get(key) ?? schemaDefault);
    });
    if (sub && typeof (sub as IDisposable).dispose === 'function') subscriptions.push(sub as IDisposable);
    subscriptions.push(emitter);
    onDidChange = emitter.event;
  }

  return {
    getValue: () => {
      const v = cfg.get(key);
      return v === undefined ? schemaDefault : v;
    },
    setValue: (value) => cfg.update(key, value),
    ...(onDidChange ? { onDidChange } : {}),
  };
}
