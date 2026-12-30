// chatInputPart.ts — Chat input area (M9 Task 3.4)
//
// Multi-line text input with Enter-to-submit, Shift+Enter for newline,
// submit/stop buttons, and toolbar area for model/mode pickers.
//
// M9.0 uses a plain <textarea> — the writable Tiptap instance with
// @mention autocomplete (per M9 doc) is wired in a follow-up once
// the Mention extension and participants are fully operational.
//
// VS Code reference:
//   src/vs/workbench/contrib/chat/browser/widget/input/chatInputPart.ts

import { declareControl } from '../../../ui/kit.js';
import './chatInput.css';

import { Disposable } from '../../../platform/lifecycle.js';
import { ChatMode } from '../../../services/chatTypes.js';
import { Emitter } from '../../../platform/events.js';
import type { Event } from '../../../platform/events.js';
import { $, addDisposableListener, attachPopupDismiss } from '../../../ui/dom.js';
import { chatIcons } from '../chatIcons.js';
import { ChatContextAttachments } from './chatContextAttachments.js';
import type { IAttachmentServices, IWorkspaceFileEntry } from '../chatTypes.js';
import type { IChatAttachment, IChatSelectionAttachment, IChatCanvasBlockAttachment, IContextPill } from '../../../services/chatTypes.js';
import { mountInputActions } from './chatInputActions.js';
import { ChatContextPills } from './chatContextPills.js';
import { ChatMentionAutocomplete } from './chatMentionAutocomplete.js';
import { getChatDropHandlers, type ChatSendHow } from '../../../services/chatContributions.js';
import type { IMentionSuggestionProvider, ISlashCommandProvider } from '../chatTypes.js';

/**
 * Chat input area — textarea + context ribbon + toolbar (submit/stop, model/mode pickers).
 */
/** An icon-only button of the input's chrome, in the scene by id. */
function iconButton(className: string, svg: string, title: string, label: string, id: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = className;
  btn.type = 'button';
  btn.title = title;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = svg;
  declareControl(btn, { id, label, kind: 'iconButton', hint: title });
  return btn;
}

export class ChatInputPart extends Disposable {

  // ── DOM ──

  private readonly _root: HTMLElement;
  private readonly _textarea: HTMLTextAreaElement;
  private readonly _submitBtn: HTMLButtonElement;
  private readonly _stopBtn: HTMLButtonElement;
  private readonly _toolbar: HTMLElement;
  private readonly _pickerSlot: HTMLElement;
  private readonly _attachBtn: HTMLButtonElement;
  private readonly _attachLabel: HTMLSpanElement;
  private readonly _contextRibbon: ChatContextAttachments;
  private readonly _contextPills: ChatContextPills;
  private _filePickerDropdown: HTMLElement | undefined;
  private _filePickerDismiss: (() => void) | undefined;
  private readonly _toolsBtn: HTMLButtonElement;
  private readonly _mentionAutocomplete: ChatMentionAutocomplete;

  // ── Command pill state ──
  private readonly _commandPill: HTMLElement;
  private _activeCommand: string | undefined;
  /** Registry of dispatchable /commands — the truth test for pill promotion. */
  private _slashCommandProvider: ISlashCommandProvider | undefined;

  // ── State ──

  private _enabled = true;

  // ── Events ──

  private readonly _onDidAcceptInput = this._register(new Emitter<{ readonly text: string; readonly how?: ChatSendHow }>());
  readonly onDidAcceptInput: Event<{ readonly text: string; readonly how?: ChatSendHow }> = this._onDidAcceptInput.event;
  holdAnswer?: (message: string) => string | undefined; // set by the widget (ChatInputBox.hold)

  private readonly _onDidRequestStop = this._register(new Emitter<void>());
  readonly onDidRequestStop: Event<void> = this._onDidRequestStop.event;

  private readonly _onDidChangeAttachments = this._register(new Emitter<void>());
  readonly onDidChangeAttachments: Event<void> = this._onDidChangeAttachments.event;

  private readonly _onDidRequestOpenToolSettings = this._register(new Emitter<void>());
  /** Fired when the wrench icon is clicked — opens AI Hub → Tools section. */
  readonly onDidRequestOpenToolSettings: Event<void> = this._onDidRequestOpenToolSettings.event;

  constructor(container: HTMLElement, onRequestVisionModel?: () => void) {
    super();

    // Root
    this._root = $('div.parallx-chat-input');
    container.appendChild(this._root);

    // Context row (ABOVE the textarea): the "Add Context" (+) affordance lives
    // here at the start, with attachment chips flowing after it. Pulling + out of
    // the bottom toolbar keeps that toolbar from crowding / clipping in a narrow
    // chat. The row is always present; the ribbon hides itself when empty.
    const contextRow = $('div.parallx-chat-input-context-row');
    this._root.appendChild(contextRow);

    // Add Context button (VS Code-style attach) — first item in the context row
    this._attachBtn = iconButton('parallx-chat-input-attach', chatIcons.newChat, 'Add context…', 'Add Context', 'chat.addContext');
    this._attachLabel = document.createElement('span');
    this._attachLabel.className = 'parallx-chat-input-attach-label';
    this._attachLabel.textContent = '';
    this._attachBtn.appendChild(this._attachLabel);
    contextRow.appendChild(this._attachBtn);

    // Context attachment ribbon (chips flow after the + button)
    this._contextRibbon = this._register(new ChatContextAttachments(contextRow, onRequestVisionModel));
    this._register(this._contextRibbon.onDidChange(() => {
      this._updateAttachBtnLabel();
      this._onDidChangeAttachments.fire();
    }));

    // Editor area (textarea wrapper)
    const editorArea = $('div.parallx-chat-input-editor');
    this._root.appendChild(editorArea);

    // Command pill (shown when a /command is active, VS Code style)
    this._commandPill = $('span.parallx-chat-input-command-pill');
    this._commandPill.style.display = 'none';
    editorArea.appendChild(this._commandPill);

    // Textarea
    this._textarea = document.createElement('textarea');
    this._textarea.className = 'parallx-chat-input-textarea'; this._textarea.setAttribute('data-px-writes-itself', ''); // spoken words come through chat.currentInput
    this._textarea.placeholder = 'Ask a question\u2026';
    this._textarea.rows = 1;
    declareControl(this._textarea, { id: 'chat.input', label: 'Message', kind: 'input', state: () => ({ kind: 'value', value: this._textarea.value }) });
    editorArea.appendChild(this._textarea);

    // Toolbar
    this._toolbar = $('div.parallx-chat-input-toolbar');
    this._root.appendChild(this._toolbar);

    // Picker slot (mode/model pickers will be appended here). The + attach
    // button now lives in the context row above, so the toolbar stays lean.
    this._pickerSlot = $('div.parallx-chat-input-toolbar-pickers');
    this._toolbar.appendChild(this._pickerSlot);

    // Attach button click — open file picker
    this._register(addDisposableListener(this._attachBtn, 'click', () => {
      if (this._filePickerDropdown) {
        this._closeFilePicker();
      } else {
        this._openFilePicker();
      }
    }));

    // Configure Tools button (wrench icon — opens AI Hub → Tools section, M20 E.2)
    this._toolsBtn = iconButton('parallx-chat-input-tools', chatIcons.tools, '\u2699 Configure AI\u2026', 'Configure AI Tools', 'chat.configureTools');
    this._toolsBtn.style.display = 'none'; // hidden until services wired
    this._pickerSlot.appendChild(this._toolsBtn);

    this._register(addDisposableListener(this._toolsBtn, 'click', () => {
      this._onDidRequestOpenToolSettings.fire();
    }));

    const spacer = $('div.parallx-chat-input-toolbar-spacer');
    this._toolbar.appendChild(spacer);

    // Pre-send context visibility and exclusions live in a toolbar menu.
    this._contextPills = this._register(new ChatContextPills(this._toolbar));

    this._register(mountInputActions(this._toolbar, this._textarea, { getText: () => this._textarea.value, setText: (t) => this.stageValue(t), send: (how) => this._submit(how), hold: (m) => this.holdAnswer?.(m) })); // a running tool's buttons
    this._submitBtn = iconButton('parallx-chat-input-submit', chatIcons.send, 'Send message (Enter)', 'Send message', 'chat.send');
    this._toolbar.appendChild(this._submitBtn);

    // Stop button (icon-only: ■ square, hidden by default)
    this._stopBtn = iconButton('parallx-chat-input-stop', chatIcons.stop, 'Stop generation', 'Stop generation', 'chat.stop');
    this._stopBtn.style.display = 'none';
    this._toolbar.appendChild(this._stopBtn);

    // ── Event handlers ──

    // Enter to submit, Shift+Enter for newline
    this._register(addDisposableListener(this._textarea, 'keydown', (e) => {
      // Don't submit while autocomplete dropdown is open
      if (this._mentionAutocomplete.isOpen) { return; }
      // Backspace at position 0 clears the command pill
      if (e.key === 'Backspace' && this._activeCommand && this._textarea.selectionStart === 0 && this._textarea.selectionEnd === 0) {
        e.preventDefault();
        this._clearCommandPill(true);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        this._submit();
      }
    }));

    // Auto-resize textarea
    this._register(addDisposableListener(this._textarea, 'input', () => {
      this._autoResize();
      this._detectCommandFromTyping();
    }));

    this._register(addDisposableListener(this._textarea, 'paste', (event: ClipboardEvent) => {
      void this._handlePaste(event);
    }));

    // Drag-and-drop attachments — accept file URIs (from explorer rows, a
    // tool's cards, etc.) and native OS file drags, plus any drag type a
    // running tool registered a drop handler for (api.chat.registerDropHandler).
    // Reuses the existing attachment pipelines (addAttachment / addPastedImage).
    this._register(addDisposableListener(this._root, 'dragover', (event: DragEvent) => {
      if (!event.dataTransfer) { return; }
      const types = Array.from(event.dataTransfer.types ?? []);
      if (
        types.includes('Files') ||
        types.includes('text/uri-list') ||
        getChatDropHandlers(types).length > 0
      ) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }
    }));
    this._register(addDisposableListener(this._root, 'drop', (event: DragEvent) => {
      if (!event.dataTransfer) { return; }
      void this._handleDrop(event);
    }));

    // Submit button click
    this._register(addDisposableListener(this._submitBtn, 'click', () => {
      this._submit();
    }));

    // Stop button click
    this._register(addDisposableListener(this._stopBtn, 'click', () => {
      this._onDidRequestStop.fire();
    }));

    // ── @Mention / /Command autocomplete ──
    this._mentionAutocomplete = this._register(new ChatMentionAutocomplete(this._textarea, this._root));
    this._register(this._mentionAutocomplete.onDidAccept((ev) => {
      // If a /command was selected from autocomplete, show it as a pill
      if (ev.insertText.startsWith('/')) {
        const cmdName = ev.insertText.trim();
        // Clear trigger text from textarea, keep only text after the trigger
        const after = this._textarea.value.substring(ev.triggerEnd);
        this._textarea.value = after;
        this._textarea.setSelectionRange(0, 0);
        this._setCommandPill(cmdName);
      } else {
        // Regular @mention — insert as before
        const before = this._textarea.value.substring(0, ev.triggerStart);
        const after = this._textarea.value.substring(ev.triggerEnd);
        this._textarea.value = before + ev.insertText + after;
        const newPos = ev.triggerStart + ev.insertText.length;
        this._textarea.setSelectionRange(newPos, newPos);
      }
      this._autoResize();
      this._textarea.focus();
    }));
  }

  // ── Public API ──

  /** Get the current input text. */
  getValue(): string {
    if (this._activeCommand) {
      const rest = this._textarea.value;
      return rest ? `${this._activeCommand} ${rest}` : this._activeCommand;
    }
    return this._textarea.value;
  }

  /** Set the input text and auto-resize. */
  setValue(text: string): void {
    this._textarea.value = text;
    this._autoResize();
  }

  /**
   * Fill the input WITHOUT sending, focused with the caret at the end so the
   * user can keep typing. Distinct from setValue(), which programmatic
   * submitters use as a staging area immediately before acceptInput() clears
   * it — there the caret never matters, here it is the whole point.
   */
  stageValue(text: string): void {
    this._textarea.value = text;
    this._autoResize();
    this._textarea.focus();
    const end = this._textarea.value.length;
    this._textarea.setSelectionRange(end, end);
  }

  /** Clear the input, reset height, and clear attachments. */
  clear(): void {
    this._textarea.value = '';
    this._clearCommandPill(false);
    this._autoResize();
    this._contextRibbon.clear();
    this._contextPills.clearExclusions();
  }

  /**
   * Type a trigger character as if the user had, so the LIVE registry-fed
   * menu opens ("/" → commands, "@" → files/folders/terminal). The empty
   * state uses this instead of pasting literal command text: the menu is
   * always current, and nothing can be advertised that does not exist.
   */
  insertTrigger(char: '/' | '@'): void {
    const existing = this._textarea.value;
    let caret: number;
    if (char === '/') {
      // The command menu only opens at index 0 (cursor === 1 && value[0] ===
      // '/'), so PREPEND rather than overwrite — a half-typed question must
      // survive a click on "commands".
      this._textarea.value = `/${existing}`;
      caret = 1;
    } else {
      // "@" needs to start a word, so add a space when the draft doesn't end in one.
      const prefix = existing && !/\s$/.test(existing) ? ' ' : '';
      this._textarea.value = existing + prefix + char;
      caret = this._textarea.value.length;
    }
    this._textarea.focus();
    // Caret BEFORE dispatch: the autocomplete reads selectionStart to decide
    // whether the trigger fired.
    this._textarea.setSelectionRange(caret, caret);
    this._textarea.dispatchEvent(new Event('input', { bubbles: true }));
    this._autoResize();
  }

  /** Focus the textarea. */
  focus(): void {
    this._textarea.focus();
  }

  /** Show stop button during streaming, submit button otherwise.
   * Input stays enabled so user can type queued messages. */
  setStreaming(streaming: boolean): void {
    this._submitBtn.style.display = '';
    this._stopBtn.style.display = streaming ? '' : 'none';
    this._textarea.disabled = false;
    if (!this._commandPill.textContent) {
      this._textarea.placeholder = streaming
        ? 'Type to queue a message…'
        : 'Ask a question…';
    }
    this._submitBtn.title = streaming ? 'Queue message' : 'Send message';
  }

  /** Enable or disable the entire input (e.g. when Ollama is offline). */
  setEnabled(enabled: boolean): void {
    this._enabled = enabled;
    this._textarea.disabled = !enabled;
    this._submitBtn.disabled = !enabled;
  }

  /** Get the picker slot element for model/mode picker attachment. */
  getPickerSlot(): HTMLElement {
    return this._pickerSlot;
  }

  /** Bind attachment services for editor file tracking. */
  setAttachmentServices(services: IAttachmentServices): void {
    this._contextRibbon.setServices(services);
  }

  /** Bind @mention autocomplete suggestion provider (workspace files). */
  setMentionSuggestionProvider(provider: IMentionSuggestionProvider): void {
    this._mentionAutocomplete.setSuggestionProvider(provider);
  }

  /** Bind slash command provider for /command autocomplete. */
  setSlashCommandProvider(provider: ISlashCommandProvider): void {
    this._slashCommandProvider = provider;
    this._mentionAutocomplete.setCommandProvider(provider);
  }

  /**
   * Is `/name` a command the runtime will actually dispatch? Typing-detection
   * consults this before promoting text to a command pill: a pill is a strong
   * claim ("this is a real command"), and an unregistered word would be
   * stripped from the message downstream, so the user would silently lose it.
   * Unknown provider (not yet wired) ⇒ no promotion; plain text always sends.
   */
  private _isRegisteredCommand(name: string): boolean {
    const bare = name.startsWith('/') ? name.slice(1) : name;
    const commands = this._slashCommandProvider?.getCommands() ?? [];
    return commands.some((c) => (c.name.startsWith('/') ? c.name.slice(1) : c.name) === bare);
  }

  /** Invalidate cached workspace files (call on workspace changes). */
  invalidateMentionCache(): void {
    this._mentionAutocomplete.invalidateCache();
  }

  /**
   * Show or hide the Configure Tools button based on current mode.
   * All modes now have tools — always show the button.
   */
  updateToolsButtonForMode(_mode: ChatMode): void {
    // Only show wrench if no token meter has taken its slot.
    if (!this._tokenMeterMounted) {
      this._toolsBtn.style.display = '';
    }
  }

  private _tokenMeterMounted = false;

  /** Replace the Configure AI wrench with the token meter element. */
  mountTokenMeter(el: HTMLElement): void {
    this._tokenMeterMounted = true;
    this._toolsBtn.style.display = 'none';
    el.classList.add('parallx-token-statusbar--toolbar');
    this._pickerSlot.appendChild(el);
  }

  /** Get current explicit attachments (to include in the request). */
  getAttachments(): readonly IChatAttachment[] {
    return this._contextRibbon.getAttachments();
  }

  /** Add a text selection as context. */
  addSelectionAttachment(attachment: IChatSelectionAttachment): void {
    this._contextRibbon.addSelectionAttachment(attachment);
  }

  /** Add a LIVE canvas-block reference as context. */
  addCanvasBlockAttachment(attachment: IChatCanvasBlockAttachment): void {
    this._contextRibbon.addCanvasBlockAttachment(attachment);
  }

  /** Add a file or folder as context attachment. */
  addFileAttachment(file: { name: string; fullPath: string }): void {
    this._contextRibbon.addAttachment(file);
  }

  setVisionSupported(visionSupported: boolean): void {
    this._contextRibbon.setVisionSupported(visionSupported);
  }

  setContextPills(pills: readonly IContextPill[]): void {
    this._contextPills.setPills(pills);
  }

  setBudget(slots: readonly import('./chatContextPills.js').ITokenBudgetSlot[]): void {
    this._contextPills.setBudget(slots);
  }

  getExcludedContextIds(): ReadonlySet<string> {
    return this._contextPills.getExcluded();
  }

  // ── Internal ──

  private _submit(how?: ChatSendHow): void {
    if (!this._enabled) {
      return;
    }
    const text = this.getValue().trim();
    if (!text && !how?.joins) return;
    // During streaming, still fire the event — the widget handles queuing
    this._onDidAcceptInput.fire({ text, how });
  }

  /** Auto-expand textarea up to max-height, then scroll. */
  private _autoResize(): void {
    const ta = this._textarea;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 240)}px`;
  }

  // ── Command pill helpers ──

  /** Show a command pill and store the active command. */
  private _setCommandPill(command: string): void {
    this._activeCommand = command;
    this._commandPill.textContent = command;
    this._commandPill.style.display = '';
    this._textarea.placeholder = 'Type additional instructions\u2026';
  }

  /** Clear the command pill. If `restoreText` is true, put the command back in the textarea. */
  private _clearCommandPill(restoreText: boolean): void {
    if (!this._activeCommand) { return; }
    if (restoreText) {
      this._textarea.value = this._activeCommand + this._textarea.value;
      const pos = this._activeCommand.length;
      this._textarea.setSelectionRange(pos, pos);
    }
    this._activeCommand = undefined;
    this._commandPill.textContent = '';
    this._commandPill.style.display = 'none';
    this._textarea.placeholder = 'Ask a question\u2026';
  }

  /** Detect a REGISTERED `/command ` typed manually and convert it to a pill. */
  private _detectCommandFromTyping(): void {
    if (this._activeCommand) { return; }
    const val = this._textarea.value;
    const match = val.match(/^(\/[a-zA-Z_]\w*)\s/);
    if (!match) { return; }
    const cmd = match[1];
    // Only real commands become pills. Promoting an unregistered word would
    // dress it up as something the runtime handles when nothing does.
    if (!this._isRegisteredCommand(cmd)) { return; }
    const rest = val.substring(match[0].length);
    this._textarea.value = rest;
    // Caret goes AFTER the carried-over text, not to 0 — otherwise the first
    // character typed after the command lands behind everything that follows.
    this._textarea.setSelectionRange(rest.length, rest.length);
    this._setCommandPill(cmd);
  }

  /** Keep the add-context control icon-only. */
  private _updateAttachBtnLabel(): void {
    this._attachLabel.style.display = 'none';
  }

  private async _handlePaste(event: ClipboardEvent): Promise<void> {
    const items = Array.from(event.clipboardData?.items ?? []);
    const imageItems = items.filter((item) => item.type.startsWith('image/'));
    if (imageItems.length === 0) {
      return;
    }

    event.preventDefault();
    for (const item of imageItems) {
      const file = item.getAsFile();
      if (!file) {
        continue;
      }
      await this._contextRibbon.addPastedImage(file);
    }
    this._updateAttachBtnLabel();
  }

  /**
   * Handle a drop on the chat input. Accepts:
   *   - text/uri-list with file:// URLs (from explorer rows, a tool's cards, etc.)
   *   - text/plain absolute paths (Windows or POSIX)
   *   - DataTransfer.files (native OS file drags)
   *   - a running tool's own drag type, through its registered drop handler,
   *     when the drop carried nothing the input could attach by itself
   * Routes file paths through addAttachment (same pipeline as the Add Context
   * button + file explorer). Routes raw image blobs through addPastedImage.
   */
  private async _handleDrop(event: DragEvent): Promise<void> {
    const dt = event.dataTransfer;
    if (!dt) { return; }

    const paths: string[] = [];
    const uriList = dt.getData('text/uri-list');
    if (uriList) {
      for (const line of uriList.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) { continue; }
        let p = trimmed;
        if (p.startsWith('file:///')) {
          try { p = decodeURIComponent(p.slice(8)); } catch { p = p.slice(8); }
          if (!/^[a-zA-Z]:/.test(p) && !p.startsWith('/')) { p = '/' + p; }
        } else if (p.startsWith('file://')) {
          try { p = decodeURIComponent(p.slice(7)); } catch { p = p.slice(7); }
        } else {
          continue;
        }
        paths.push(p);
      }
    }
    if (paths.length === 0) {
      const plain = dt.getData('text/plain').trim();
      if (plain && (/^[a-zA-Z]:[\\/]/.test(plain) || plain.startsWith('/'))) {
        paths.push(plain);
      }
    }

    if (paths.length > 0) {
      event.preventDefault();
      for (const fullPath of paths) {
        const name = fullPath.split(/[\\/]/).pop() || fullPath;
        await this._contextRibbon.addAttachment({ name, fullPath });
      }
      this._updateAttachBtnLabel();
      return;
    }

    // Native OS file drag — DataTransfer.files. In Electron these expose a
    // `.path` property too; prefer the path-based pipeline when available.
    const files = Array.from(dt.files || []);
    if (files.length === 0) {
      // A tool's own drag that carried no file: its drop handler says what
      // to attach, or what to tell the user (instead of vanishing silently).
      await this._handleToolDrop(event, dt);
      return;
    }
    event.preventDefault();
    for (const file of files) {
      const fullPath = (file as File & { path?: string }).path;
      if (fullPath) {
        await this._contextRibbon.addAttachment({ name: file.name, fullPath });
      } else if (file.type.startsWith('image/')) {
        await this._contextRibbon.addPastedImage(file);
      }
    }
    this._updateAttachBtnLabel();
  }

  /**
   * Hand a drop to the running tools' drop handlers for its drag types.
   * The drag data is read before any await (it is gone once the drop event
   * returns); the first handler that answers wins.
   */
  private async _handleToolDrop(event: DragEvent, dt: DataTransfer): Promise<void> {
    const handlers = getChatDropHandlers(Array.from(dt.types ?? []));
    if (handlers.length === 0) { return; }
    event.preventDefault();
    const payloads = handlers.map((h) => ({ handler: h, data: dt.getData(h.mimeType) }));
    for (const { handler, data } of payloads) {
      let result;
      try { result = await handler.resolve(data); } catch (err) {
        console.warn(`[ChatInput] Drop handler from "${handler.ownerToolId}" failed:`, err);
        continue;
      }
      if (!result) { continue; }
      const paths = (result.paths ?? []).filter((p) => typeof p === 'string' && p.length > 0);
      if (paths.length > 0) {
        for (const fullPath of paths) {
          const name = fullPath.split(/[\\/]/).pop() || fullPath;
          await this._contextRibbon.addAttachment({ name, fullPath });
        }
        this._updateAttachBtnLabel();
        return;
      }
      if (result.warning) {
        this._contextRibbon.notifyWarning(result.warning);
        return;
      }
    }
  }

  /** Open the multi-file picker dropdown (Task 4.7). */
  private _openFilePicker(): void {
    this._closeFilePicker();

    const dropdown = $('div.parallx-chat-context-picker');
    dropdown.style.position = 'absolute';
    dropdown.style.zIndex = '100';

    // ── Header with count + Done button ──
    const headerBar = $('div.parallx-chat-context-picker-toolbar');
    const countLabel = $('span.parallx-chat-context-picker-count', '0 files selected');
    headerBar.appendChild(countLabel);
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'parallx-chat-context-picker-done';
    doneBtn.textContent = 'Done';
    declareControl(doneBtn, { id: 'chat.contextPicker.done', label: 'Done' });
    doneBtn.disabled = true;
    headerBar.appendChild(doneBtn);
    dropdown.appendChild(headerBar);

    // ── Search input ──
    const searchWrap = $('div.parallx-chat-context-picker-search');
    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.className = 'parallx-chat-context-picker-search-input';
    searchInput.placeholder = 'Search for files to add to your request\u2026';
    searchWrap.appendChild(searchInput);
    dropdown.appendChild(searchWrap);

    // ── Scrollable list ──
    const listContainer = $('div.parallx-chat-context-picker-list');
    dropdown.appendChild(listContainer);

    // ── Multi-select state ──
    const selected = new Map<string, { name: string; fullPath: string }>();

    const updateCount = (): void => {
      const n = selected.size;
      countLabel.textContent = n === 0 ? '0 files selected' : `${n} file${n > 1 ? 's' : ''} selected`;
      doneBtn.disabled = n === 0;
    };

    // Get open editor files from the attachment ribbon's services
    const services = (this._contextRibbon as any)._services as IAttachmentServices | undefined;
    const openFiles = services?.getOpenEditorFiles() ?? [];

    // State: workspace files loaded lazily
    let workspaceFiles: IWorkspaceFileEntry[] = [];
    let workspaceLoaded = false;

    /** Render items filtered by the current search query. */
    const renderItems = (query: string): void => {
      listContainer.innerHTML = '';
      const q = query.toLowerCase().trim();

      // ── Category: Open Editors ──
      const filteredOpen = q
        ? openFiles.filter((f) => f.name.toLowerCase().includes(q) || f.fullPath.toLowerCase().includes(q))
        : openFiles;

      if (filteredOpen.length > 0 || !q) {
        const header = $('div.parallx-chat-context-picker-header');
        header.textContent = 'Open Editors';
        listContainer.appendChild(header);

        if (filteredOpen.length === 0) {
          const empty = $('div.parallx-chat-context-picker-empty', 'No matching open editors');
          listContainer.appendChild(empty);
        } else {
          for (const file of filteredOpen) {
            const item = this._createPickerItem(file.name, file.fullPath, false, selected.has(file.fullPath), (checked) => {
              if (checked) {
                selected.set(file.fullPath, file);
              } else {
                selected.delete(file.fullPath);
              }
              updateCount();
            });
            listContainer.appendChild(item);
          }
        }
      }

      // ── Category: Files & Folders ──
      if (workspaceLoaded || q) {
        const filteredWs = q
          ? workspaceFiles.filter((f) => f.name.toLowerCase().includes(q) || f.relativePath.toLowerCase().includes(q))
          : workspaceFiles;

        // Don't duplicate files already shown in Open Editors
        const openPaths = new Set(openFiles.map((f) => f.fullPath));
        const deduped = filteredWs.filter((f) => !openPaths.has(f.fullPath));

        if (deduped.length > 0 || (workspaceLoaded && !q)) {
          const header = $('div.parallx-chat-context-picker-header');
          header.textContent = 'Files & Folders';
          listContainer.appendChild(header);

          if (deduped.length === 0 && workspaceLoaded) {
            const empty = $('div.parallx-chat-context-picker-empty', q ? 'No matching files' : 'No workspace files');
            listContainer.appendChild(empty);
          } else {
            // Limit to first 50 items to keep the UI responsive
            const shown = deduped.slice(0, 50);
            for (const entry of shown) {
              const item = this._createPickerItem(
                entry.name,
                entry.relativePath,
                entry.isDirectory,
                selected.has(entry.fullPath),
                (checked) => {
                  if (checked) {
                    selected.set(entry.fullPath, { name: entry.name, fullPath: entry.fullPath });
                  } else {
                    selected.delete(entry.fullPath);
                  }
                  updateCount();
                },
              );
              listContainer.appendChild(item);
            }
            if (deduped.length > 50) {
              const more = $('div.parallx-chat-context-picker-empty', `\u2026and ${deduped.length - 50} more (refine your search)`);
              listContainer.appendChild(more);
            }
          }
        } else if (!workspaceLoaded) {
          const header = $('div.parallx-chat-context-picker-header');
          header.textContent = 'Files & Folders';
          listContainer.appendChild(header);
          const loading = $('div.parallx-chat-context-picker-empty', 'Loading workspace files\u2026');
          listContainer.appendChild(loading);
        }
      }
    };

    // Initial render
    renderItems('');

    // Load workspace files asynchronously
    if (services?.listWorkspaceFiles) {
      services.listWorkspaceFiles().then((files) => {
        workspaceFiles = files;
        workspaceLoaded = true;
        renderItems(searchInput.value);
      }).catch(() => {
        workspaceLoaded = true;
        renderItems(searchInput.value);
      });
    } else {
      workspaceLoaded = true;
    }

    // ── Search filtering ──
    searchInput.addEventListener('input', () => {
      renderItems(searchInput.value);
    });

    // ── Done button — add all selected files ──
    doneBtn.addEventListener('click', () => {
      for (const file of selected.values()) {
        this._contextRibbon.addAttachment(file);
      }
      this._closeFilePicker();
    });

    // Position below button (opening upward from the attach button)
    const rect = this._attachBtn.getBoundingClientRect();
    dropdown.style.left = `${rect.left}px`;
    dropdown.style.bottom = `${window.innerHeight - rect.top + 4}px`;

    document.body.appendChild(dropdown);
    this._filePickerDropdown = dropdown;

    // Focus search input
    requestAnimationFrame(() => searchInput.focus());

    // Standard popup contract (Escape / outside press / window blur).
    // The two hand-rolled listeners this replaces removed themselves only
    // in their own branches: closing via the Done button leaked BOTH, and
    // the stale outside-click check against the detached dropdown then
    // closed the NEXT picker on its first inside click.
    this._filePickerDismiss = attachPopupDismiss(
      [dropdown, this._attachBtn],
      () => this._closeFilePicker(),
    );
  }

  /** Create a multi-select picker item row with checkbox (Task 4.7). */
  private _createPickerItem(
    name: string,
    description: string,
    isDirectory: boolean,
    checked: boolean,
    onToggle: (checked: boolean) => void,
  ): HTMLElement {
    const item = $('div.parallx-chat-context-picker-item');

    // Checkbox
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'parallx-chat-context-picker-item-checkbox';
    checkbox.checked = checked;
    if (checked) { item.classList.add('parallx-chat-context-picker-item--selected'); }
    item.appendChild(checkbox);

    const icon = document.createElement('span');
    icon.className = 'parallx-chat-context-picker-item-icon';
    icon.innerHTML = isDirectory ? chatIcons.folder : chatIcons.file;
    item.appendChild(icon);

    const textWrap = $('div.parallx-chat-context-picker-item-text');

    const nameEl = $('span.parallx-chat-context-picker-item-name', name);
    textWrap.appendChild(nameEl);

    // Show path description (relative path or full path) if different from name
    if (description && description !== name) {
      const descEl = $('span.parallx-chat-context-picker-item-desc', description);
      textWrap.appendChild(descEl);
    }

    item.appendChild(textWrap);

    // Click row → toggle checkbox
    item.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).tagName !== 'INPUT') {
        checkbox.checked = !checkbox.checked;
      }
      item.classList.toggle('parallx-chat-context-picker-item--selected', checkbox.checked);
      onToggle(checkbox.checked);
    });

    return item;
  }

  private _closeFilePicker(): void {
    this._filePickerDismiss?.();
    this._filePickerDismiss = undefined;
    if (this._filePickerDropdown) {
      this._filePickerDropdown.remove();
      this._filePickerDropdown = undefined;
    }
  }

  override dispose(): void {
    this._closeFilePicker();
    this._root.remove();
    super.dispose();
  }
}
