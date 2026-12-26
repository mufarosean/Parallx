// mcpSection.ts — MCP Servers settings section (D1, M61 Phase 3)
//
// Displays configured MCP servers with live status indicators and
// connect/disconnect/remove actions. Reads server list from
// IUnifiedAIConfigService; queries connection state via IMcpClientService.
//
// M61 Phase 3 additions:
//   - Catalog tab in the install form (curated list from `mcpCatalog.ts`)
//   - Env-var support in the manual install form
//   - Auto-connect after add (so the user doesn't have to click Connect)

import { createSurface, declareControl, sceneSlug } from '../../../ui/kit.js';
import { $ } from '../../../ui/dom.js';
import { SettingsSection } from '../sectionBase.js';
import type { IAISettingsService, AISettingsProfile } from '../../aiSettingsTypes.js';
import type { IMcpClientService } from '../../../services/serviceTypes.js';
import type { IMcpServerConfig, McpConnectionState } from '../../../openclaw/mcp/mcpTypes.js';
import { MCP_CATALOG, type IMcpCatalogEntry } from '../../../openclaw/mcp/mcpCatalog.js';
import { createMcpAuthProgress } from './mcpAuthProgress.js';
import './mcpSection.css';

// ─── Status → display mapping ────────────────────────────────────────────────

const STATUS_META: Record<McpConnectionState | 'unhealthy', { dot: string; label: string; cls: string }> = {
  connected:    { dot: '●', label: 'Connected',      cls: 'connected' },
  unhealthy:    { dot: '●', label: 'Unhealthy',      cls: 'unhealthy' },
  connecting:   { dot: '◐', label: 'Connecting…',    cls: 'connecting' },
  reconnecting: { dot: '◐', label: 'Reconnecting…',  cls: 'reconnecting' },
  error:        { dot: '✕', label: 'Error',           cls: 'error' },
  disconnected: { dot: '○', label: 'Disconnected',    cls: 'disconnected' },
};

// ─── McpSection ──────────────────────────────────────────────────────────────

export class McpSection extends SettingsSection {

  private readonly _mcpClient: IMcpClientService | undefined;
  private _summaryEl!: HTMLElement;
  private _listContainer!: HTMLElement;

  constructor(
    service: IAISettingsService,
    mcpClient?: IMcpClientService,
  ) {
    super(service, 'mcp', 'MCP Servers');
    this._mcpClient = mcpClient;
  }

  build(): void {
    // ── Summary badge (same pattern as ToolsSection) ──
    this._summaryEl = $('span.ai-settings-mcp-summary');
    this._updateSummary();
    this.headerElement.appendChild(this._summaryEl);

    // ── Server list ──
    this._listContainer = $('div.ai-settings-mcp-list');
    this.contentElement.appendChild(this._listContainer);

    // ── Add Server button ──
    const addBtn = $('button.ai-settings-mcp-add-btn');
    addBtn.textContent = '+ Add Server';
    declareControl(addBtn, { id: 'aiSettings.mcp.add', label: 'Add Server' });
    addBtn.addEventListener('click', () => this._showAddForm());
    this.contentElement.appendChild(addBtn);

    // ── Initial render ──
    this._renderServerList();

    // Live updates
    if (this._mcpClient) {
      this._register(this._mcpClient.onDidChangeStatus(() => {
        this._renderServerList();
        this._updateSummary();
      }));
    }
  }

  update(_profile: AISettingsProfile): void {
    this._renderServerList();
    this._updateSummary();
  }

  // ─── Queries ───────────────────────────────────────────────────────

  private _getServers(): readonly IMcpServerConfig[] {
    if (!this._mcpClient) return [];
    return this._mcpClient.getConfiguredServers();
  }

  private _resolveStatus(serverId: string): McpConnectionState | 'unhealthy' {
    const base = this._mcpClient?.getServerStatus(serverId) ?? 'disconnected';
    if (base === 'connected') {
      const health = this._mcpClient?.getHealthInfo(serverId);
      if (health && !health.isHealthy) return 'unhealthy';
    }
    return base;
  }

  // ─── Rendering ─────────────────────────────────────────────────────

  private _updateSummary(): void {
    if (!this._summaryEl) return;
    const servers = this._getServers();
    const connected = servers.filter((s) => {
      const st = this._resolveStatus(s.id);
      return st === 'connected' || st === 'unhealthy';
    }).length;
    this._summaryEl.textContent = servers.length === 0
      ? ''
      : `${connected}/${servers.length} connected`;
  }

  private _renderServerList(): void {
    if (!this._listContainer) return;
    this._listContainer.innerHTML = '';

    // A sealed workspace runs no MCP server; say so instead of offering
    // Connect buttons that cannot work.
    if (this._mcpClient?.isSealed) {
      const sealed = $('div.ai-settings-mcp-empty');
      sealed.textContent = 'This workspace is sealed, so MCP servers don\u2019t run in it. Unseal it in Settings \u203a Security to use them.';
      this._listContainer.appendChild(sealed);
    }

    const servers = this._getServers();
    if (servers.length === 0) {
      const empty = $('div.ai-settings-mcp-empty');
      empty.textContent = 'No MCP servers configured. Click "+ Add Server" below to get started.';
      this._listContainer.appendChild(empty);
      return;
    }

    for (const server of servers) {
      this._listContainer.appendChild(this._renderServerRow(server));
    }
  }

  private _renderServerRow(server: IMcpServerConfig): HTMLElement {
    const status = this._resolveStatus(server.id);
    const meta = STATUS_META[status];
    const row = $('div.ai-settings-mcp-row');
    row.dataset.serverId = server.id;
    createSurface(row, { id: 'aiSettings.mcp.server', owner: 'ai-settings', label: server.name || server.id, instance: server.id });
    row.dataset.status = meta.cls;

    // Left: status dot + server info
    const left = $('div.ai-settings-mcp-row__left');

    const dot = $('span.ai-settings-mcp-dot');
    dot.textContent = meta.dot;
    dot.dataset.status = meta.cls;
    dot.title = this._buildTooltip(server.id, status);
    left.appendChild(dot);

    const info = $('div.ai-settings-mcp-info');

    const nameEl = $('span.ai-settings-mcp-name');
    nameEl.textContent = server.name || server.id;
    info.appendChild(nameEl);

    const detailEl = $('span.ai-settings-mcp-detail');
    const cmd = [server.command, ...(server.args ?? [])].join(' ');
    detailEl.textContent = `${server.transport} · ${cmd}`;
    info.appendChild(detailEl);

    left.appendChild(info);
    row.appendChild(left);

    // Right: status label + action buttons
    const right = $('div.ai-settings-mcp-row__right');

    const badge = $('span.ai-settings-mcp-badge');
    badge.textContent = meta.label;
    badge.dataset.status = meta.cls;
    right.appendChild(badge);

    // Primary action
    if (status === 'connected' || status === 'unhealthy') {
      right.appendChild(this._makeBtn('Disconnect', () => {
        this._mcpClient?.disconnectServer(server.id);
      }));
    } else if (status === 'reconnecting' || status === 'connecting') {
      right.appendChild(this._makeBtn('Cancel', () => {
        this._mcpClient?.disconnectServer(server.id);
      }));
    } else if (!this._mcpClient?.isSealed) {
      if (server.requiresOAuth) {
        right.appendChild(this._makeBtn('Authorize', () => {
          void this._authorizeServer(server);
        }));
      } else {
        right.appendChild(this._makeBtn('Connect', () => {
          this._mcpClient?.connectServer(server).catch((err) => {
            console.error(`[McpSection] Connect failed for ${server.id}:`, err);
          });
        }));
      }
    }

    // Remove
    right.appendChild(this._makeBtn('Remove', () => this._removeServer(server.id), true));

    row.appendChild(right);
    return row;
  }

  private _makeBtn(label: string, handler: () => void, danger = false): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.className = 'ai-settings-mcp-btn';
    if (danger) btn.classList.add('ai-settings-mcp-btn--danger');
    btn.textContent = label;
    declareControl(btn, { id: `aiSettings.mcp.server.${sceneSlug(label)}`, label });
    btn.addEventListener('click', handler);
    return btn;
  }

  private _buildTooltip(serverId: string, status: McpConnectionState | 'unhealthy'): string {
    if (status === 'unhealthy') {
      const health = this._mcpClient?.getHealthInfo(serverId);
      return health
        ? `Unhealthy: ${health.consecutiveFailures} consecutive ping failures`
        : 'Unhealthy';
    }
    if (status === 'connected') {
      const health = this._mcpClient?.getHealthInfo(serverId);
      return health?.lastPingLatencyMs != null
        ? `Connected: ping ${health.lastPingLatencyMs}ms`
        : 'Connected';
    }
    return STATUS_META[status].label;
  }

  // ─── Add Form (M61 Phase 3 — catalog + manual + env) ──────────────

  private _showAddForm(): void {
    const existing = this.contentElement.querySelector('.ai-settings-mcp-add-form');
    if (existing) return;

    const form = $('div.ai-settings-mcp-add-form');

    // ── Tab strip ──
    const tabs = $('div.ai-settings-mcp-tabs');
    const catalogTab = document.createElement('button');
    catalogTab.className = 'ai-settings-mcp-tab ai-settings-mcp-tab--active';
    catalogTab.textContent = 'Catalog';
    catalogTab.type = 'button';
    declareControl(catalogTab, { id: 'aiSettings.mcp.tab.catalog', label: 'Catalog', state: () => ({ kind: 'pressed', value: catalogTab.classList.contains('ai-settings-mcp-tab--active') }) });
    const customTab = document.createElement('button');
    customTab.className = 'ai-settings-mcp-tab';
    customTab.textContent = 'Custom';
    customTab.type = 'button';
    declareControl(customTab, { id: 'aiSettings.mcp.tab.custom', label: 'Custom', state: () => ({ kind: 'pressed', value: customTab.classList.contains('ai-settings-mcp-tab--active') }) });
    tabs.appendChild(catalogTab);
    tabs.appendChild(customTab);
    form.appendChild(tabs);

    const body = $('div.ai-settings-mcp-form-body');
    form.appendChild(body);

    const showCatalog = (): void => {
      catalogTab.classList.add('ai-settings-mcp-tab--active');
      customTab.classList.remove('ai-settings-mcp-tab--active');
      body.innerHTML = '';
      this._renderCatalogPicker(body, () => form.remove());
    };
    const showCustom = (): void => {
      customTab.classList.add('ai-settings-mcp-tab--active');
      catalogTab.classList.remove('ai-settings-mcp-tab--active');
      body.innerHTML = '';
      this._renderCustomForm(body, () => form.remove());
    };

    catalogTab.addEventListener('click', showCatalog);
    customTab.addEventListener('click', showCustom);

    showCatalog();
    this.contentElement.insertBefore(form, this._listContainer.nextSibling);
  }

  /** Render the catalog list. Click an entry to expand its install form. */
  private _renderCatalogPicker(host: HTMLElement, close: () => void): void {
    const intro = $('div.ai-settings-mcp-catalog-intro');
    intro.textContent =
      'Pick a server from the curated list. You only need to fill in the API key or path it asks for.';
    host.appendChild(intro);

    for (const entry of MCP_CATALOG) {
      const card = $('div.ai-settings-mcp-catalog-card');
      createSurface(card, { id: 'aiSettings.mcp.catalog', owner: 'ai-settings', label: entry.displayName, instance: entry.id });

      const head = $('div.ai-settings-mcp-catalog-card__head');
      const title = $('span.ai-settings-mcp-catalog-card__title');
      title.textContent = entry.displayName;
      const tag = $('span.ai-settings-mcp-catalog-card__tag');
      tag.textContent = entry.category;
      head.appendChild(title);
      head.appendChild(tag);
      card.appendChild(head);

      const desc = $('div.ai-settings-mcp-catalog-card__desc');
      desc.textContent = entry.description;
      card.appendChild(desc);

      const actions = $('div.ai-settings-mcp-catalog-card__actions');
      const installBtn = document.createElement('button');
      installBtn.className = 'ai-settings-mcp-btn';
      installBtn.type = 'button';
      installBtn.textContent = 'Install';
      declareControl(installBtn, { id: 'aiSettings.mcp.catalog.install', label: `Install ${entry.displayName}` });
      installBtn.addEventListener('click', () => {
        this._showCatalogInstall(host, entry, close);
      });
      const homeLink = document.createElement('a');
      homeLink.className = 'ai-settings-mcp-catalog-card__home';
      homeLink.href = entry.homepage;
      homeLink.target = '_blank';
      homeLink.rel = 'noopener noreferrer';
      homeLink.textContent = 'Docs ↗';
      actions.appendChild(installBtn);
      actions.appendChild(homeLink);
      card.appendChild(actions);

      host.appendChild(card);
    }
  }

  /** Replace the catalog list with the install dialog for one entry. */
  private _showCatalogInstall(
    host: HTMLElement,
    entry: IMcpCatalogEntry,
    close: () => void,
  ): void {
    host.innerHTML = '';

    const heading = $('div.ai-settings-mcp-install-heading');
    heading.textContent = `Install ${entry.displayName}`;
    host.appendChild(heading);

    const desc = $('div.ai-settings-mcp-install-desc');
    desc.textContent = entry.description;
    host.appendChild(desc);

    const cmdLine = $('div.ai-settings-mcp-install-cmd');
    const appRootForDisplay = (window as unknown as { parallxElectron?: { appPath?: string } })
      .parallxElectron?.appPath ?? '{appRoot}';
    const displayArgs = entry.args.map((a) => a.replace('{appRoot}', appRootForDisplay).replace('{workspaceRoot}', '<workspace folder>'));
    cmdLine.textContent = `${entry.command} ${displayArgs.join(' ')}`;
    host.appendChild(cmdLine);

    if (entry.requiresOAuth) {
      const oauthNote = $('div.ai-settings-mcp-install-help');
      oauthNote.textContent =
        'After installing, this server will run a one-time OAuth flow in your browser to grant access. The "Connect" button on the server row triggers it.';
      host.appendChild(oauthNote);
    }

    const envInputs: { key: string; el: HTMLInputElement; required: boolean }[] = [];
    for (const v of entry.env) {
      const wrap = $('div.ai-settings-mcp-install-field');
      const label = document.createElement('label');
      label.className = 'ai-settings-mcp-install-label';
      label.textContent = v.required ? `${v.label} *` : v.label;
      wrap.appendChild(label);

      const input = document.createElement('input');
      input.className = 'ai-settings-mcp-input';
      input.type = v.secret ? 'password' : 'text';
      input.placeholder = v.key;
      declareControl(input, { id: `aiSettings.mcp.env.${sceneSlug(v.key)}`, label: v.key, kind: 'input', state: () => ({ kind: 'value', value: v.secret && input.value ? '•••' : input.value }) });
      wrap.appendChild(input);

      const help = $('div.ai-settings-mcp-install-help');
      help.textContent = v.description;
      wrap.appendChild(help);

      host.appendChild(wrap);
      envInputs.push({ key: v.key, el: input, required: v.required });
    }

    const status = $('div.ai-settings-mcp-install-status');
    host.appendChild(status);

    const btnRow = $('div.ai-settings-mcp-form-actions.px-btn-row');

    const installBtn = document.createElement('button');
    installBtn.className = 'ai-settings-mcp-btn';
    installBtn.textContent = 'Install';
    installBtn.type = 'button';
    declareControl(installBtn, { id: 'aiSettings.mcp.install', label: 'Install' });
    installBtn.addEventListener('click', () => {
      const env: Record<string, string> = {};
      for (const f of envInputs) {
        const v = f.el.value.trim();
        if (!v) {
          if (f.required) {
            status.textContent = `Missing required value: ${f.key}`;
            return;
          }
          continue;
        }
        env[f.key] = v;
      }
      // {appRoot} substitution for bundled servers (e.g. Gmail MCP).
      // Resolves at install time so the saved config has an absolute
      // path and the user never types one.
      const appRoot = (window as unknown as { parallxElectron?: { appPath?: string } })
        .parallxElectron?.appPath ?? '';
      const resolvedArgs = entry.args.map((a) => a.replace('{appRoot}', appRoot));
      void this._addServer({
        id: this._uniqueServerId(entry.id),
        name: entry.displayName,
        transport: 'stdio',
        command: entry.command,
        args: resolvedArgs,
        env: Object.keys(env).length > 0 ? env : undefined,
        enabled: true,
        requiresOAuth: entry.requiresOAuth ?? undefined,
      });
      close();
    });

    const backBtn = document.createElement('button');
    backBtn.className = 'ai-settings-mcp-btn';
    backBtn.textContent = 'Back';
    backBtn.type = 'button';
    declareControl(backBtn, { id: 'aiSettings.mcp.back', label: 'Back' });
    backBtn.addEventListener('click', () => this._renderCatalogPicker(host, close));

    btnRow.appendChild(installBtn);
    btnRow.appendChild(backBtn);
    host.appendChild(btnRow);

    if (envInputs.length > 0) envInputs[0].el.focus();
  }

  /** Manual install form (was the only path before M61 Phase 3). */
  private _renderCustomForm(host: HTMLElement, close: () => void): void {
    const idInput = document.createElement('input');
    idInput.className = 'ai-settings-mcp-input';
    idInput.placeholder = 'Server ID (e.g. filesystem)';
    declareControl(idInput, { id: 'aiSettings.mcp.custom.id', label: 'Server ID', kind: 'input', state: () => ({ kind: 'value', value: idInput.value }) });
    host.appendChild(idInput);

    const nameInput = document.createElement('input');
    nameInput.className = 'ai-settings-mcp-input';
    nameInput.placeholder = 'Display Name (optional)';
    declareControl(nameInput, { id: 'aiSettings.mcp.custom.name', label: 'Display Name', kind: 'input', state: () => ({ kind: 'value', value: nameInput.value }) });
    host.appendChild(nameInput);

    const cmdInput = document.createElement('input');
    cmdInput.className = 'ai-settings-mcp-input';
    cmdInput.placeholder = 'Command (e.g. npx -y @modelcontextprotocol/server-everything)';
    declareControl(cmdInput, { id: 'aiSettings.mcp.custom.command', label: 'Command', kind: 'input', state: () => ({ kind: 'value', value: cmdInput.value }) });
    host.appendChild(cmdInput);

    const envHelp = $('div.ai-settings-mcp-install-help');
    envHelp.textContent = 'Environment variables: one KEY=VALUE per line (optional).';
    host.appendChild(envHelp);

    const envArea = document.createElement('textarea');
    envArea.className = 'ai-settings-mcp-input ai-settings-mcp-textarea';
    envArea.rows = 3;
    envArea.placeholder = 'API_KEY=...\nFOO=bar';
    host.appendChild(envArea);

    const status = $('div.ai-settings-mcp-install-status');
    host.appendChild(status);

    const btnRow = $('div.ai-settings-mcp-form-actions.px-btn-row');

    const saveBtn = document.createElement('button');
    saveBtn.className = 'ai-settings-mcp-btn';
    saveBtn.textContent = 'Save & connect';
    saveBtn.type = 'button';
    declareControl(saveBtn, { id: 'aiSettings.mcp.custom.save', label: 'Save & connect' });
    saveBtn.addEventListener('click', () => {
      const id = idInput.value.trim();
      const name = nameInput.value.trim() || id;
      const command = cmdInput.value.trim();
      if (!id || !command) {
        status.textContent = 'Server ID and command are required.';
        return;
      }
      const parts = command.split(/\s+/);
      const env = parseEnvBlock(envArea.value);
      void this._addServer({
        id,
        name,
        transport: 'stdio',
        command: parts[0],
        args: parts.slice(1),
        env: env && Object.keys(env).length > 0 ? env : undefined,
        enabled: true,
      });
      close();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'ai-settings-mcp-btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.type = 'button';
    declareControl(cancelBtn, { id: 'aiSettings.mcp.custom.cancel', label: 'Cancel' });
    cancelBtn.addEventListener('click', close);

    btnRow.appendChild(saveBtn);
    btnRow.appendChild(cancelBtn);
    host.appendChild(btnRow);

    idInput.focus();
  }

  /** Generate a non-clashing id when the catalog id is already taken. */
  private _uniqueServerId(base: string): string {
    const existing = new Set(this._getServers().map((s) => s.id));
    if (!existing.has(base)) return base;
    let n = 2;
    while (existing.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }

  // ─── Mutations ─────────────────────────────────────────────────────

  private async _addServer(server: IMcpServerConfig): Promise<void> {
    if (!this._mcpClient) return;
    try {
      await this._mcpClient.addServerConfig(server);
    } catch (err) {
      console.error('[McpSection] Failed to save server:', err);
      return;
    }
    this._renderServerList();
    this._updateSummary();
    // auto-connect when enabled, so the user doesn't have to
    // click Connect after install.
    // M62 follow-up: skip auto-connect for OAuth servers — they need
    // authorization first. The user clicks "Authorize" on the row,
    // which runs the --auth bootstrap and then connects on success.
    if (server.enabled && !server.requiresOAuth) {
      this._mcpClient.connectServer(server).catch((err) => {
        console.error(`[McpSection] Auto-connect failed for ${server.id}:`, err);
      });
    }
  }

  /**
   * M62 follow-up: drive the server's `--auth` bootstrap from the UI so
   * the user never opens a terminal. Spawns `<command> <args> --auth`
   * via the main-process IPC bridge; the bridge opens the auth URL in
   * the user's default browser, the server writes its credentials file
   * itself, and we connect on exit-0.
   */
  private async _authorizeServer(server: IMcpServerConfig): Promise<void> {
    if (!this._mcpClient) return;
    const electronApi = (window as unknown as {
      parallxElectron?: {
        mcp?: {
          oauthBootstrap?: (
            serverId: string,
            command: string,
            args: readonly string[],
            env: Record<string, string>,
          ) => Promise<{ error: string | null; exitCode: number | null; stderr?: string }>;
          onOauthUrl?: (callback: (serverId: string, url: string) => void) => () => void;
          onOauthStderr?: (callback: (serverId: string, text: string) => void) => () => void;
        };
      };
    }).parallxElectron;
    const oauthBootstrap = electronApi?.mcp?.oauthBootstrap;
    if (!oauthBootstrap) {
      console.error('[McpSection] OAuth bootstrap IPC unavailable');
      return;
    }
    if (!server.command) {
      console.error('[McpSection] Cannot authorize a non-stdio server');
      return;
    }

    // Disable the row's buttons by re-rendering with status=connecting.
    // (We can't drive the connection-state cache from here without a
    // service hook, so just inform the user via the status badge.)
    const row = this._listContainer?.querySelector(
      `.ai-settings-mcp-row[data-server-id="${server.id}"]`,
    );
    const badge = row?.querySelector('.ai-settings-mcp-badge') as HTMLElement | null;
    if (badge) {
      badge.textContent = 'Authorizing. Check your browser…';
      badge.dataset.status = 'connecting';
    }

    // The sign-in page's address and the helper's output, under the row,
    // while the helper runs: the browser is already open, but a sign-in
    // that sits silent for a minute reads as broken.
    const progress = createMcpAuthProgress();
    row?.insertAdjacentElement('afterend', progress.el);
    const unsubscribe = [
      electronApi?.mcp?.onOauthUrl?.((id, url) => { if (id === server.id) progress.setUrl(url); }),
      electronApi?.mcp?.onOauthStderr?.((id, text) => { if (id === server.id) progress.appendLog(text); }),
    ];
    const stopWatching = (): void => {
      for (const off of unsubscribe) { try { off?.(); } catch { /* already gone */ } }
      progress.dispose();
    };

    let result: { error: string | null; exitCode: number | null; stderr?: string };
    try {
      result = await oauthBootstrap(
        server.id,
        server.command,
        server.args ?? [],
        (server.env as Record<string, string> | undefined) ?? {},
      );
    } catch (err) {
      console.error('[McpSection] OAuth bootstrap threw:', err);
      stopWatching();
      this._renderServerList();
      return;
    }
    stopWatching();

    if (result.error || result.exitCode !== 0) {
      console.error(
        `[McpSection] Authorization failed for ${server.id}: exit=${result.exitCode}, error=${result.error ?? 'none'}`,
        result.stderr ?? '',
      );
      if (badge) {
        badge.textContent = 'Authorization failed';
        badge.dataset.status = 'error';
      }
      // Restore Authorize button after a short delay.
      setTimeout(() => this._renderServerList(), 2000);
      return;
    }

    // Auth succeeded — connect.
    try {
      await this._mcpClient.connectServer(server);
    } catch (err) {
      console.error(`[McpSection] Connect after auth failed for ${server.id}:`, err);
    }
    this._renderServerList();
    this._updateSummary();
  }

  private _removeServer(serverId: string): void {
    if (!this._mcpClient) return;
    this._mcpClient.disconnectServer(serverId);
    this._mcpClient.removeServerConfig(serverId).catch((err) => {
      console.error('[McpSection] Failed to remove server:', err);
    });
    this._renderServerList();
    this._updateSummary();
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Parse a `KEY=VALUE` env-var block (one per line) into a plain object.
 * Blank lines, lines without `=`, and lines with empty keys are ignored.
 * Values are trimmed; leading/trailing quotes are stripped.
 */
function parseEnvBlock(text: string): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
