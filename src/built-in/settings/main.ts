// main.ts — M60 Phase ε §7 T4.D2 settings extension activation
//
// Registers the `settings.open` command. Opens a modal/overlay editor
// rendered by SettingsEditor over document.body. No new workbench panel
// slot — this keeps us within the §3.4 boundary.

import type { ToolContext } from '../../tools/toolModuleLoader.js';
import type { IDisposable } from '../../platform/lifecycle.js';
import { ISettingsRegistryService, IKeybindingService, ICommandService, IGlobalStorageService, IActivationEventService } from '../../services/serviceTypes.js';
import { settingsPanelRegistry } from '../../services/settingsPanelRegistry.js';
import { SettingsEditor } from './settingsEditor.js';
import { KeyboardShortcutsPanel } from './keyboardShortcutsPanel.js';
import { IPythonEnvService } from '../../services/pythonEnvService.js';
import { createPythonSettingsPanel } from './pythonSettingsPanel.js';
import { createDocumentReaderPanel, registerDocumentReaderCommands } from './documentReaderPanel.js';
import { createDictionaryPanel } from './dictionaryPanel.js';
import { registerSettingsQuickOpen, revealSettingRow } from './settingsQuickOpen.js';
// ─── Local API type ──────────────────────────────────────────────────────────

interface ParallxApi {
  commands: {
    registerCommand(id: string, handler: (...args: unknown[]) => unknown): IDisposable;
    executeCommand<T = unknown>(id: string, ...args: unknown[]): Promise<T>;
  };
  services: {
    get<T>(id: { readonly id: string }): T;
    has(id: { readonly id: string }): boolean;
  };
  window: {
    showInformationMessage(message: string): Promise<unknown>;
    showErrorMessage(message: string): Promise<unknown>;
  };
}

// ─── Module state ────────────────────────────────────────────────────────────

let _editor: SettingsEditor | null = null;

// ─── Activation ──────────────────────────────────────────────────────────────

export function activate(api: ParallxApi, context: ToolContext): void {
  // Open the Settings hub, optionally deep-linked to a panel (e.g. 'appearance').
  const openSettings = (panelId?: string): void => {
    if (!api.services.has(ISettingsRegistryService)) {
      console.warn('[settings] ISettingsRegistryService not available');
      return;
    }
    const registry = api.services.get<import('../../services/settingsRegistryService.js').ISettingsRegistryService>(
      ISettingsRegistryService,
    );

    // §3.8 rollback flag — bail out cleanly if the editor is disabled.
    try {
      const enabled = registry.getValue<boolean>('settings.editor.enabled');
      if (enabled === false) {
        console.info('[settings] editor disabled by settings.editor.enabled flag');
        return;
      }
    } catch {
      /* schema not registered — proceed (registry must have at least defaults) */
    }

    // The Appearance tool is lazy (Phase D step 9) and registers its panel
    // on activation. Wake it now, so the hub lists Appearance on first open;
    // the hub repaints its nav when the panel registry changes.
    try {
      if (api.services.has(IActivationEventService)) {
        api.services.get<import('../../services/serviceTypes.js').IActivationEventService>(IActivationEventService).fireCommand('theme-editor.open');
      }
    } catch { /* activation is best-effort; the hub still opens */ }

    // Lazy single-instance — re-open shows the same editor again.
    if (_editor) {
      _editor.dispose();
      _editor = null;
    }
    _editor = new SettingsEditor(document.body, registry, {
      executeCommand: <T>(id: string, ...args: unknown[]) =>
        api.commands.executeCommand<T>(id, ...args),
    }, panelId);
    _editor.show();
  };

  context.subscriptions.push(
    api.commands.registerCommand('settings.open', (panelId?: unknown) =>
      openSettings(typeof panelId === 'string' ? panelId : undefined)),
    // Deep-links so menus can drop users straight onto a hub panel.
    api.commands.registerCommand('settings.openAppearance', () => openSettings('appearance')),
    api.commands.registerCommand('settings.openKeyboardShortcuts', () => openSettings('keyboard')),
    // Ctrl+P finds every setting row and settings page, and opens it here.
    registerSettingsQuickOpen(
      () => api.services.has(ISettingsRegistryService) ? api.services.get<import('../../services/settingsRegistryService.js').ISettingsRegistryService>(ISettingsRegistryService) : undefined,
      { openPage: openSettings, revealRow: (key) => revealSettingRow(key) },
    ),
  );

  // ── M61 Phase 6 — workspace settings export / import / reset ──────────
  // These commands operate on the live registry. Export gathers every
  // workspace-scoped key + current value into a single JSON document.
  // Import accepts the same shape and writes back via setValue (which
  // routes through the registered binding for each key). Reset wipes
  // every workspace-scoped key to its default.
  context.subscriptions.push(
    api.commands.registerCommand('workspace.exportConfig', async () => {
      if (!api.services.has(ISettingsRegistryService)) return;
      const registry = api.services.get<import('../../services/settingsRegistryService.js').ISettingsRegistryService>(
        ISettingsRegistryService,
      );
      const schemas = registry.getAllSchemas().filter((s) => s.scope === 'workspace');
      const payload = {
        version: 1 as const,
        exportedAt: new Date().toISOString(),
        settings: schemas
          // Skip action rows — they have no value.
          .filter((s) => s.type !== 'action')
          // Skip secrets so exports never leak credentials.
          .filter((s) => !s.secret)
          .map((s) => ({ key: s.key, value: registry.getValue(s.key) })),
      };
      const json = JSON.stringify(payload, null, 2);
      const filename = `parallx-workspace-config-${new Date().toISOString().slice(0, 10)}.json`;
      // Use the browser File System Access API when available; fall back to
      // an anchor-download for older Electron builds.
      const fsApi = (window as unknown as { showSaveFilePicker?: (opts: {
        suggestedName: string;
        types: { description: string; accept: Record<string, string[]> }[];
      }) => Promise<{ createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }> }> }).showSaveFilePicker;
      if (fsApi) {
        try {
          const handle = await fsApi({
            suggestedName: filename,
            types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(json);
          await writable.close();
          return;
        } catch (err: unknown) {
          if ((err as { name?: string }).name === 'AbortError') return;
          // Fall through to anchor-download.
        }
      }
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }),
    api.commands.registerCommand('workspace.importConfig', async () => {
      if (!api.services.has(ISettingsRegistryService)) return;
      const registry = api.services.get<import('../../services/settingsRegistryService.js').ISettingsRegistryService>(
        ISettingsRegistryService,
      );
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      const file = await new Promise<File | null>((resolve) => {
        input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
        input.addEventListener('cancel', () => resolve(null));
        input.click();
      });
      if (!file) return;
      const text = await file.text();
      let parsed: { version?: number; settings?: { key: string; value: unknown }[] };
      try {
        parsed = JSON.parse(text) as typeof parsed;
      } catch {
        console.warn('[workspace.importConfig] invalid JSON');
        return;
      }
      if (parsed.version !== 1 || !Array.isArray(parsed.settings)) {
        console.warn('[workspace.importConfig] unsupported file format');
        return;
      }
      let applied = 0;
      let skipped = 0;
      for (const entry of parsed.settings) {
        if (!entry || typeof entry.key !== 'string') continue;
        const schema = registry.getSchema(entry.key);
        if (!schema || schema.scope !== 'workspace' || schema.type === 'action') {
          skipped++;
          continue;
        }
        try {
          await registry.setValue(entry.key, entry.value);
          applied++;
        } catch (err) {
          console.warn(`[workspace.importConfig] could not apply ${entry.key}:`, err);
          skipped++;
        }
      }
      console.info(`[workspace.importConfig] applied=${applied} skipped=${skipped}`);
    }),
    api.commands.registerCommand('workspace.resetConfig', async () => {
      if (!api.services.has(ISettingsRegistryService)) return;
      const registry = api.services.get<import('../../services/settingsRegistryService.js').ISettingsRegistryService>(
        ISettingsRegistryService,
      );
      const { showConfirmModal } = await import('../../api/notificationService.js');
      const ok = await showConfirmModal(document.body, {
        message: 'Reset every workspace setting to its default?',
        detail: 'This cannot be undone.',
        confirmLabel: 'Reset all',
        danger: true,
      });
      if (!ok) return;
      const workspaceSchemas = registry
        .getAllSchemas()
        .filter((s) => s.scope === 'workspace' && s.type !== 'action');
      let resetCount = 0;
      for (const schema of workspaceSchemas) {
        try {
          await registry.reset(schema.key);
          resetCount++;
        } catch (err) {
          console.warn(`[workspace.resetConfig] could not reset ${schema.key}:`, err);
        }
      }
      console.info(`[workspace.resetConfig] reset ${resetCount} keys`);
    }),
  );

  // ── Keyboard Shortcuts panel inside the Settings hub ─────────────────
  // View + rebind every command, with a reserved-key + duplicate guard.
  if (api.services.has(IKeybindingService) && api.services.has(ICommandService) && api.services.has(IGlobalStorageService)) {
    const keybindings = api.services.get<import('../../services/serviceTypes.js').IKeybindingService>(IKeybindingService);
    const commands = api.services.get<import('../../services/serviceTypes.js').ICommandService>(ICommandService);
    const globalStorage = api.services.get<import('../../platform/storage.js').IStorage>(IGlobalStorageService);
    context.subscriptions.push(
      settingsPanelRegistry.register({
        id: 'keyboard',
        label: 'Keyboard Shortcuts',
        order: 80,
        description: 'View and rebind the keyboard shortcut for any command.',
        render: (container) => new KeyboardShortcutsPanel(container, keybindings, commands, globalStorage),
      }),
    );
  }

  // ── Python panel inside the Settings hub ───────────────────────
  // The flat `python.*` schema rows cover configuration; this panel covers
  // the parts that only exist on disk — whether an environment is there,
  // what it weighs, what is installed, and what recently ran.
  if (api.services.has(IPythonEnvService)) {
    const pythonService = api.services.get<IPythonEnvService>(IPythonEnvService);
    context.subscriptions.push(
      settingsPanelRegistry.register(createPythonSettingsPanel(pythonService)),
    );
  }

  // The words a person saved, and the grammar rules they turned off. Nothing
  // is read until the page is shown.
  context.subscriptions.push(settingsPanelRegistry.register(createDictionaryPanel()));

  // ── Document Reader panel inside the Settings hub ──────────────
  // The reader as a thing on this computer: whether it is set up, what it
  // takes on disk, setting it up and removing it. Its buttons run these
  // commands; nothing is asked of the reader until the panel is shown.
  context.subscriptions.push(
    settingsPanelRegistry.register(createDocumentReaderPanel()),
    ...registerDocumentReaderCommands(api.commands, {
      confirmRemove: async (detail) => {
        const { showConfirmModal } = await import('../../api/notificationService.js');
        return showConfirmModal(document.body, { message: 'Remove the document reader?', detail, confirmLabel: 'Remove', danger: true });
      },
      notify: (kind, text) => { void (kind === 'error' ? api.window.showErrorMessage(text) : api.window.showInformationMessage(text)); },
    }),
  );
}

export function deactivate(): void {
  if (_editor) {
    _editor.dispose();
    _editor = null;
  }
}
