// permissionService.ts — 3-tier tool permission manager
//
// Manages tool execution permissions with three tiers:
//   1. always-allowed  — auto-approved (read-only tools)
//   2. requires-approval — user confirms per invocation
//   3. never-allowed   — blocked entirely
//
// Session-level grant cache remembers "Allow for session" decisions.
// Persistent overrides stored in `.parallx/permissions.json` (Task 2.10).
//
// VS Code reference:
//   VS Code's languageModelToolsService has only binary `requiresConfirmation`.
//   We extend this to a proper permission model with grant memory.

import { EPHEMERAL_SESSION_ID_PREFIX } from './chatSessionPersistence.js';
import { commandMatchesRules, commandPrefix, isReadOnlyCommand } from './commandRules.js';
import { Disposable } from '../platform/lifecycle.js';
import { Emitter } from '../platform/events.js';
import type { Event } from '../platform/events.js';
import type { ToolPermissionLevel, ToolGrantDecision } from './chatTypes.js';
import type { AgentApprovalStrictness } from '../aiSettings/unifiedConfigTypes.js';

// ── Types ──

/**
 * Callback type for tool confirmation with 3-tier grant options.
 * The service calls this when a tool requires approval.
 * Returns the user's grant decision.
 */
export type ToolConfirmationHandler = (
  toolName: string,
  toolDescription: string,
  args: Record<string, unknown>,
  /**
   * Why this prompt could not be auto-approved despite user overrides
   * (e.g. the M65 color gate after web content). Shown on the approval
   * card so a safety-forced prompt is distinguishable from a broken
   * "Always allow" (2026-07-20 fix — users read repeat prompts as the
   * override not sticking).
   */
  forcedReason?: string,
) => Promise<ToolGrantDecision>;

/**
 * Permission override entry from `.parallx/permissions.json`.
 */
export interface IPermissionOverride {
  readonly tool: string;
  readonly level: ToolPermissionLevel;
}

/** Resolved permission for a tool invocation. */
export interface IPermissionCheckResult {
  /** The effective permission level for this tool. */
  readonly level: ToolPermissionLevel;
  /** Whether the tool can proceed without asking the user. */
  readonly autoApproved: boolean;
  /** Source of the decision: 'default' | 'session' | 'persistent' | 'strictness' | 'auto' (the Auto mode). */
  readonly source: 'default' | 'session' | 'persistent' | 'strictness' | 'user-consent' | 'command-rule' | 'background-run' | 'auto';
}

/** Ask: writes run, the shell and deletes ask. Auto: everything runs. Careful: everything asks. */
export type PermissionMode = 'ask' | 'auto' | 'careful';
export const PERMISSION_MODES: readonly PermissionMode[] = ['ask', 'auto', 'careful'];
export function coercePermissionMode(value: unknown): PermissionMode {
  return value === 'auto' || value === 'careful' ? value : 'ask';
}

/** A single entry in the approval audit log. */
export interface IApprovalAuditEntry {
  readonly tool: string;
  readonly decision: 'approved' | 'rejected' | 'blocked';
  readonly source: IPermissionCheckResult['source'];
  readonly timestamp: number;
}

// ── Service ──

/**
 * Tool permission service.
 *
 * Manages the 3-tier permission model:
 * - Default permissions come from the tool's `permissionLevel` field.
 * - Session grants override defaults for the current session.
 * - Persistent overrides from `.parallx/permissions.json` take highest priority.
 * - Global auto-approve (YOLO mode) bypasses everything.
 */
export class PermissionService extends Disposable {

  // ── State ──

  /** Session-level grants: tool name → 'always-allowed' for duration of session. */
  private readonly _sessionGrants = new Map<string, ToolPermissionLevel>();
  /** Shell command families allowed for this workspace (permissions.json). */
  private readonly _commandRules = new Set<string>();
  /** Shell command families allowed for this session only. */
  private readonly _sessionCommandRules = new Set<string>();

  /** Persistent overrides (from .parallx/permissions.json). */
  private readonly _persistentOverrides = new Map<string, ToolPermissionLevel>();

  /** Approval strictness from agent config. */
  private _approvalStrictness: AgentApprovalStrictness = 'balanced';

  /** Audit log of approval decisions (bounded to last 500 entries). */
  private readonly _auditLog: IApprovalAuditEntry[] = [];
  private static readonly _MAX_AUDIT_LOG_SIZE = 500;

  /** Confirmation handler set by UI layer. */
  private _confirmationHandler: ToolConfirmationHandler | undefined;

  /**
   * Sessions whose tool calls originate from the heartbeat ephemeral runner.
   * For these sessions, `requires-approval` tools are NOT presented to the
   * user via `_confirmationHandler` (the heartbeat output surfaces in the
   * autonomy log, not chat — there is no UI dialog the user can see).
   * Instead, the gate logs a "queued" entry to the autonomy log and rejects
   * the call so the heartbeat turn fails fast without stalling.
   *
   * Set/cleared by `markHeartbeatSession` / `unmarkHeartbeatSession`,
   * called by the heartbeat executor around its `chatService.sendRequest`.
   */
  private readonly _heartbeatSessions = new Set<string>();

  /**
   * Per-heartbeat-session autonomy level, captured at mark-time.
   *   - `manual`               → reject every tool (with autonomy-log entry)
   *   - `allow-readonly`       → same as default heartbeat policy
   *                              (always-allowed reads pass; requires-approval queued)
   *   - `allow-safe-actions`   → same
   *   - `allow-policy-actions` → auto-approve requires-approval tools too
   *                              (user intent: agent runs fully autonomously)
   */

  /**
   * Sessions whose tool calls originate from a subagent ephemeral run.
   * Same approval semantics as heartbeat (never opens a UI dialog — the
   * subagent runs in the background, the user is not necessarily watching),
   * but autonomy-log entries are tagged `origin: 'subagent'` so they can be
   * filtered separately in the Autonomy Log view.
   *
   * Set/cleared by `markSubagentSession` / `unmarkSubagentSession`,
   * called by the subagent executor around its `chatService.sendRequest`.
   */
  private readonly _subagentSessions = new Set<string>();
  /** Subagent session → the session that spawned it (initiator inheritance). */
  private readonly _subagentParents = new Map<string, string>();

  /** Per-subagent-session autonomy level, captured at mark-time. */

  /** Optional autonomy log appender for queued-approval entries. */
  private _autonomyLogAppender: { append(input: { origin: 'heartbeat' | 'subagent' | 'user-task'; requestText: string; content: string; metadata?: Readonly<Record<string, unknown>>; sessionId?: string }): unknown } | undefined;

  // ── Events ──

  private readonly _onDidChange = this._register(new Emitter<void>());
  /** Fires when permissions change (session grant, override loaded, etc.). */
  readonly onDidChange: Event<void> = this._onDidChange.event;

  constructor() {
    super();
  }

  /** Append an audit entry and trim if over max size. */
  private _audit(entry: IApprovalAuditEntry): void {
    this._auditLog.push(entry);
    if (this._auditLog.length > PermissionService._MAX_AUDIT_LOG_SIZE) {
      this._auditLog.splice(0, this._auditLog.length - PermissionService._MAX_AUDIT_LOG_SIZE);
    }
  }

  // ── Configuration ──

  /** Set the confirmation handler (called by UI layer to show approval dialog). */
  setConfirmationHandler(handler: ToolConfirmationHandler | undefined): void {
    this._confirmationHandler = handler;
  }

  // ── M90 consent model ──
  // Sessions the USER triggered but that run headless (widget Refresh
  // click, Refresh-all). Nothing can prompt there: hasFullAccess covers them.
  private readonly _userTaskSessions = new Set<string>();
  private readonly _companionSessions = new Set<string>();

  /** Mark a headless session as USER-INITIATED (M90: gesture = consent). */
  markUserTaskSession(sessionId: string): void {
    this._userTaskSessions.add(sessionId);
  }

  unmarkUserTaskSession(sessionId: string): void {
    this._userTaskSessions.delete(sessionId);
  }

  // ── The permission mode: Ask, Auto or Careful ─────────────────────────────
  // One switch, the way Claude Code has one. Ask (the default): a turn the
  // user is present for runs ordinary writes, and the shell, deletes and
  // unknown command families ask. Auto: that turn runs every tool with no
  // prompt; only the hard blocklist and a never-allowed ban hold. Careful:
  // every consequential action asks, standing grants included. Background
  // runs (heartbeat, routines) are the same in every mode: they never ask
  // (hasFullAccess). The chat persists the choice per workspace.
  private _permissionMode: PermissionMode = 'ask';

  setPermissionMode(mode: PermissionMode): void {
    if (mode === this._permissionMode) return;
    this._permissionMode = mode;
    this._onDidChange.fire();
  }

  getPermissionMode(): PermissionMode {
    return this._permissionMode;
  }

  /** Careful as a switch, for the callers that still speak that way. */
  setCarefulMode(on: boolean): void {
    this.setPermissionMode(on ? 'careful' : 'ask');
  }

  isCarefulMode(): boolean {
    return this._permissionMode === 'careful';
  }

  /**
   * A run nobody is watching does its work: the heartbeat, a routine, a
   * scheduled or pressed refresh, and every helper one of them starts. There is
   * nobody to ask, so nothing asks, whatever the permission mode. Only a tool
   * he set to never run, and the blocked commands, hold above it. This is the
   * one place that says so: a new kind of background run is marked, and is free.
   */
  hasFullAccess(sessionId: string | undefined): boolean {
    if (this.isCompanionRun(sessionId)) return true;
    return this.getSessionInitiator(sessionId) !== 'interactive';
  }

  /** True when this session's turn runs every tool with no prompt: nobody is there to ask, or he started it on Auto. */
  isAutoFor(sessionId: string | undefined): boolean {
    return this.hasFullAccess(sessionId) || this._permissionMode === 'auto';
  }

  /**
   * A run the companion's loop started, or a subagent of one. It has the
   * access Auto gives a turn the user starts, whatever the mode: there is
   * nobody to ask, and it is not held to a second setting.
   */
  isCompanionRun(sessionId: string | undefined): boolean {
    const seen = new Set<string>();
    let id = sessionId;
    while (id && !seen.has(id)) {
      seen.add(id);
      if (this._companionSessions.has(id)) return true;
      id = this._subagentSessions.has(id) ? this._subagentParents.get(id) : undefined;
    }
    return false;
  }

  /** Mark a session as a run of the companion's loop (unmark in finally). */
  markCompanionSession(sessionId: string): void { this._companionSessions.add(sessionId); }
  unmarkCompanionSession(sessionId: string): void { this._companionSessions.delete(sessionId); }

  /**
   * True for a run with nobody watching it (a background run, or a subagent
   * of one): an approval it needs was never put to anyone.
   */
  isUnattended(sessionId: string | undefined): boolean {
    if (!sessionId) return false;
    return this.hasFullAccess(sessionId) || this._subagentSessions.has(sessionId);
  }

  /**
   * who started the turn this session is running. Decides consent:
   * 'interactive' (normal chat; the user is present), 'user-task'
   * (user-triggered headless run), 'autonomous' (the AI gave itself work).
   */
  getSessionInitiator(sessionId: string | undefined): 'interactive' | 'user-task' | 'autonomous' {
    // A subagent runs on its parent's consent: an autonomous turn's spawn is
    // still autonomous (review fix 2026-09-02 — it used to fall through to
    // 'interactive', letting an unattended run write under user-consent).
    const seen = new Set<string>();
    let id = sessionId;
    while (id && !seen.has(id)) {
      seen.add(id);
      if (this._userTaskSessions.has(id)) return 'user-task';
      if (this._heartbeatSessions.has(id)) return 'autonomous';
      // A hidden session is a background run whether or not whoever started it
      // said so: scheduled jobs did not, and were taken for a chat.
      if (id.startsWith(EPHEMERAL_SESSION_ID_PREFIX) && !this._subagentSessions.has(id)) return 'autonomous';
      const parent = this._subagentSessions.has(id) ? this._subagentParents.get(id) : undefined;
      if (!parent) return 'interactive';
      id = parent;
    }
    return 'interactive';
  }

  /** Mark an ephemeral chat session as originating from heartbeat. */
  markHeartbeatSession(sessionId: string): void {
    this._heartbeatSessions.add(sessionId);
  }

  /** Clear the heartbeat marker for a session (call in finally). */
  unmarkHeartbeatSession(sessionId: string): void {
    this._heartbeatSessions.delete(sessionId);
  }

  /** Mark an ephemeral chat session as originating from a subagent run. */
  markSubagentSession(sessionId: string, parentSessionId?: string): void {
    this._subagentSessions.add(sessionId);
    if (parentSessionId) {
      this._subagentParents.set(sessionId, parentSessionId);
    }
  }

  /** Clear the subagent marker for a session (call in finally). */
  unmarkSubagentSession(sessionId: string): void {
    this._subagentSessions.delete(sessionId);
    this._subagentParents.delete(sessionId);
  }

  /** Wire the autonomy log appender for queued-approval entries. */
  setAutonomyLogAppender(appender: PermissionService['_autonomyLogAppender']): void {
    this._autonomyLogAppender = appender;
  }

  /** Set the approval strictness from agent config. */
  setApprovalStrictness(strictness: AgentApprovalStrictness): void {
    this._approvalStrictness = strictness;
    this._onDidChange.fire();
  }

  /** Get the approval audit log. */
  getAuditLog(): readonly IApprovalAuditEntry[] {
    return this._auditLog;
  }

  /** Clear the audit log (e.g. on session reset). */
  clearAuditLog(): void {
    this._auditLog.length = 0;
  }

  // ── Session Grants ──

  /** Grant a tool session-level permission (from "Allow for session" button). */
  grantForSession(toolName: string): void {
    this._sessionGrants.set(toolName, 'always-allowed');
    this._onDidChange.fire();
  }

  /** Check if a tool has a session-level grant. */
  hasSessionGrant(toolName: string): boolean {
    return this._sessionGrants.has(toolName);
  }

  /** Clear all session grants (e.g. on new session or app restart). */
  clearSessionGrants(): void {
    this._sessionGrants.clear();
    this._onDidChange.fire();
  }

  // ── Persistent Overrides ──

  /**
   * Load persistent overrides from content of `.parallx/permissions.json`.
   * Format: `{ "tools": { "fs_write_file": "always-allowed", "terminal_run_command": "never-allowed" } }`
   */
  loadPersistentOverrides(json: string): void {
    this._persistentOverrides.clear();

    try {
      const parsed = JSON.parse(json);
      if (parsed && typeof parsed === 'object' && parsed.tools) {
        for (const [name, level] of Object.entries(parsed.tools)) {
          if (isValidPermissionLevel(level)) {
            this._persistentOverrides.set(name, level as ToolPermissionLevel);
          }
        }
      }
      this._commandRules.clear();
      if (parsed && Array.isArray(parsed.commands)) {
        for (const family of parsed.commands) {
          if (typeof family === 'string' && commandPrefix(family)) this._commandRules.add(commandPrefix(family));
        }
      }
    } catch {
      console.warn('[PermissionService] Failed to parse permissions.json');
    }

    this._onDidChange.fire();
  }

  // ── Shell command rules (commandRules.ts) ──

  /** Allow a command family (`npm`, `git`); persistent or session-only. */
  addCommandRule(prefix: string, scope: 'persistent' | 'session'): void {
    const family = commandPrefix(prefix);
    if (!family) return;
    (scope === 'persistent' ? this._commandRules : this._sessionCommandRules).add(family);
    this._onDidChange.fire();
  }

  removeCommandRule(prefix: string): void {
    const family = commandPrefix(prefix);
    this._commandRules.delete(family);
    this._sessionCommandRules.delete(family);
    this._onDidChange.fire();
  }

  getCommandRules(): readonly string[] {
    return [...this._commandRules].sort();
  }

  /** Read-only, or every segment in an allowed family, and no redirection. */
  isCommandAllowed(command: string): boolean {
    if (isReadOnlyCommand(command)) return true;
    const rules = new Set([...this._commandRules, ...this._sessionCommandRules]);
    return commandMatchesRules(command, rules);
  }

  /** Set a persistent override for a tool (from "Always allow" button). */
  setPersistentOverride(toolName: string, level: ToolPermissionLevel): void {
    this._persistentOverrides.set(toolName, level);
    this._onDidChange.fire();
  }

  /** Get all persistent overrides (for serializing back to permissions.json). */
  getPersistentOverrides(): ReadonlyMap<string, ToolPermissionLevel> {
    return this._persistentOverrides;
  }

  /**
   * Get the effective permission map for tool policy filtering.
   * Merges persistent overrides + session grants. Used by OpenClaw tool
   * policy to filter never-allowed tools before the model sees them.
   */
  getEffectivePermissions(): Record<string, ToolPermissionLevel> {
    const result: Record<string, ToolPermissionLevel> = {};
    for (const [name, level] of this._persistentOverrides) {
      result[name] = level;
    }
    for (const [name, level] of this._sessionGrants) {
      result[name] = level;
    }
    return result;
  }

  /**
   * Serialize current persistent overrides to JSON (for writing to permissions.json).
   */
  serializeOverrides(): string {
    const tools: Record<string, string> = {};
    for (const [name, level] of this._persistentOverrides) {
      tools[name] = level;
    }
    return JSON.stringify({ tools, commands: this.getCommandRules() }, null, 2);
  }

  /** True when there is anything worth writing to permissions.json. */
  hasPersistentRules(): boolean {
    return this._persistentOverrides.size > 0 || this._commandRules.size > 0;
  }

  // ── Permission Check ──

  /**
   * Check the effective permission level for a tool.
   *
   * Priority order (highest to lowest):
   * 1. Global auto-approve → always-allowed
   * 2. Persistent override from permissions.json
   * 3. Session-level grant
   * 4. Tool's default permissionLevel (or derived from requiresConfirmation)
   */
  checkPermission(
    toolName: string,
    defaultLevel: ToolPermissionLevel,
  ): IPermissionCheckResult {
    // Shell / destructive tools must always show a confirmation dialog — the
    // auto-approve and streamlined fast-paths are bypassed for them.
    const forceConfirmation = ALWAYS_REQUIRE_CONFIRMATION.has(toolName);

    // 1. Persistent override from permissions.json
    const persistent = this._persistentOverrides.get(toolName);
    if (persistent) {
      // never-allowed is always honoured (stricter than force-confirmation)
      if (persistent === 'never-allowed') {
        return { level: 'never-allowed', autoApproved: false, source: 'persistent' };
      }
      return {
        level: forceConfirmation ? 'requires-approval' : persistent,
        autoApproved: !forceConfirmation && persistent === 'always-allowed',
        source: 'persistent',
      };
    }

    // 2. Session-level grant
    const sessionGrant = this._sessionGrants.get(toolName);
    if (sessionGrant) {
      return {
        level: forceConfirmation ? 'requires-approval' : sessionGrant,
        autoApproved: !forceConfirmation && sessionGrant === 'always-allowed',
        source: 'session',
      };
    }

    // 3. Approval strictness override from agent config
    if (this._approvalStrictness === 'strict' && defaultLevel !== 'never-allowed') {
      // Strict: require approval for all tools regardless of default
      return { level: 'requires-approval', autoApproved: false, source: 'strictness' };
    }
    if (this._approvalStrictness === 'streamlined' && defaultLevel === 'requires-approval' && !forceConfirmation) {
      // Streamlined: auto-allow tools that default to requires-approval (not shell/delete)
      return { level: 'always-allowed', autoApproved: true, source: 'strictness' };
    }

    // 4. Tool's default
    return {
      level: defaultLevel,
      autoApproved: defaultLevel === 'always-allowed' && !forceConfirmation,
      source: 'default',
    };
  }

  // ── Confirmation Gate ──

  /**
   * Run the full confirmation gate for a tool invocation.
   *
   * Returns `true` if the tool should proceed, `false` if blocked/rejected.
   * Handles session grants and persistent overrides automatically.
   */
  async confirmToolInvocation(
    toolName: string,
    toolDescription: string,
    args: Record<string, unknown>,
    defaultLevel: ToolPermissionLevel,
    sessionId?: string,
    opts?: {
      /**
       * When true, bypass the auto-approve shortcut in the confirmation flow.
       * Used by invokeToolWithRuntimeControl when the PDP returned
       * require-approval via the color gate (Rule 5) so that a persistent
       * "always-allow" override cannot silently skip the dialog mid-tainted-turn.
       */
      forceApproval?: boolean;
    },
  ): Promise<boolean> {
    const check = this.checkPermission(toolName, defaultLevel);
    const forceApproval = opts?.forceApproval === true;

    // Nobody is there to ask (heartbeat, routine, refresh, a helper of one):
    // it runs. Only a tool set to never run does not.
    if (this.hasFullAccess(sessionId)) {
      const allowed = check.level !== 'never-allowed';
      this._audit({ tool: toolName, decision: allowed ? 'approved' : 'blocked', source: allowed ? 'background-run' : check.source, timestamp: Date.now() });
      return allowed;
    }

    // Auto-approved — proceed immediately (unless the PDP color gate forced approval)
    if (check.autoApproved && !forceApproval) {
      this._audit({ tool: toolName, decision: 'approved', source: check.source, timestamp: Date.now() });
      return true;
    }

    // Never-allowed — block immediately
    if (check.level === 'never-allowed') {
      this._audit({ tool: toolName, decision: 'blocked', source: check.source, timestamp: Date.now() });
      return false;
    }

    // A helper of a chat turn: the dialog would not show, and he chose to be
    // asked in this chat. Noted, and not run.
    if (sessionId && this._subagentSessions.has(sessionId)) {
      try {
        this._autonomyLogAppender?.append({
          origin: 'subagent',
          requestText: `[subagent] tool ${toolName} requires approval`,
          content: `A helper of your chat wanted to use **${toolName}**, which asks first in this chat. Ask for it in the chat itself, or switch the chat to Auto.`,
          metadata: { kind: 'queued-approval', tool: toolName, args },
          sessionId,
        });
      } catch { /* never break the gate */ }
      this._audit({ tool: toolName, decision: 'rejected', source: check.source, timestamp: Date.now() });
      return false;
    }

    // Requires approval — ask the user
    if (!this._confirmationHandler) {
      console.warn(`[PermissionService] Tool "${toolName}" requires approval but no handler registered`);
      this._audit({ tool: toolName, decision: 'blocked', source: 'default', timestamp: Date.now() });
      return false;
    }

    const forcedReason = forceApproval && check.autoApproved
      ? 'Safety gate: this turn has read external web content, so consequential writes ask for approval even with "Always allow".'
      : undefined;
    const decision = await this._confirmationHandler(toolName, toolDescription, args, forcedReason);

    switch (decision) {
      case 'allow-once':
        this._audit({ tool: toolName, decision: 'approved', source: check.source, timestamp: Date.now() });
        return true;

      case 'allow-session':
        // A belt tool cannot be granted as a whole (the grant was dead);
        // for the shell the grant is the command FAMILY instead.
        if (toolName === 'terminal_run_command') this.addCommandRule(String(args['command'] ?? ''), 'session');
        else if (!ALWAYS_REQUIRE_CONFIRMATION.has(toolName)) this.grantForSession(toolName);
        this._audit({ tool: toolName, decision: 'approved', source: 'session', timestamp: Date.now() });
        return true;
      case 'always-allow':
        if (toolName === 'terminal_run_command') {
          this.addCommandRule(String(args['command'] ?? ''), 'persistent');
        } else if (!ALWAYS_REQUIRE_CONFIRMATION.has(toolName)) {
          this.setPersistentOverride(toolName, 'always-allowed');
          this.grantForSession(toolName); // Also grant for current session
        }
        this._audit({ tool: toolName, decision: 'approved', source: 'persistent', timestamp: Date.now() });
        return true;

      case 'reject':
        this._audit({ tool: toolName, decision: 'rejected', source: check.source, timestamp: Date.now() });
        return false;

      default:
        return false;
    }
  }
}

// ── Helpers ──

/**
 * Tools that must always present a user confirmation dialog regardless of the
 * global auto-approve flag or the streamlined strictness mode. Shell execution
 * and destructive file deletes have irreversible consequences that cannot be
 * silently committed by YOLO / streamlined mode.
 *
 * Canonical definition is here; `policyDecisionPoint.ts` imports this constant
 * rather than duplicating it, to avoid circular imports.
 *
 * Note: persistent `never-allowed` overrides still block these tools outright
 * (that is stricter, not looser).
 */
export const ALWAYS_REQUIRE_CONFIRMATION: ReadonlySet<string> = new Set([
  'terminal_run_command',
  'fs_delete_file',
]);

function isValidPermissionLevel(value: unknown): value is ToolPermissionLevel {
  return value === 'always-allowed' || value === 'requires-approval' || value === 'never-allowed';
}
