// editorService.ts — manages editor opening and active editor tracking
//
// High-level service that coordinates editor opening/closing through the
// EditorPart. Tracks the active editor and fires change events.

import { Disposable, DisposableStore } from '../platform/lifecycle.js';
import { Emitter, Event } from '../platform/events.js';
import { EditorPart } from '../parts/editorPart.js';
import type { IEditorInput } from '../editor/editorInput.js';
import type { EditorOpenOptions } from '../editor/editorTypes.js';
import { EditorGroupChangeKind } from '../editor/editorTypes.js';
import type { IEditorService, OpenEditorDescriptor } from './serviceTypes.js';

/**
 * Service that wraps EditorPart for editor open/close operations.
 */
export class EditorService extends Disposable implements IEditorService {

  private readonly _onDidActiveEditorChange = this._register(new Emitter<IEditorInput | undefined>());
  readonly onDidActiveEditorChange: Event<IEditorInput | undefined> = this._onDidActiveEditorChange.event;

  private readonly _onDidChangeOpenEditors = this._register(new Emitter<void>());
  readonly onDidChangeOpenEditors: Event<void> = this._onDidChangeOpenEditors.event;

  /** Per-group model listener disposables (tracked for cleanup). */
  private readonly _groupListeners = this._register(new DisposableStore());

  /**
   * Per-editor label-change listeners, one for each editor that is open
   * somewhere. Kept by the editor itself, not by its id: the same editor can
   * be in two groups (a tab shown beside itself), and two editors can share
   * an id. A listener kept by id was dropped when either one closed, and the
   * one still open then changed its name or its live word unheard (its row
   * in the list of open editors stayed as it was).
   */
  private readonly _editorLabelListeners = new Map<IEditorInput, import('../platform/lifecycle.js').IDisposable>();

  private _attachLabelListener(editor: IEditorInput): void {
    if (this._editorLabelListeners.has(editor)) return;
    this._editorLabelListeners.set(editor, editor.onDidChangeLabel(() => this._onDidChangeOpenEditors.fire()));
  }

  /** Stops listening to an editor, once no group holds it any more. */
  private _detachLabelListener(editor: IEditorInput): void {
    if (this._editorPart.groups.some((group) => group.model.editors.includes(editor))) return;
    this._editorLabelListeners.get(editor)?.dispose();
    this._editorLabelListeners.delete(editor);
  }

  constructor(private readonly _editorPart: EditorPart) {
    super();

    // Track active editor through active group changes
    this._register(this._editorPart.onDidActiveGroupChange((group) => {
      this._onDidActiveEditorChange.fire(group.model.activeEditor);
      this._onDidChangeOpenEditors.fire();
    }));

    // Also listen to within-group EditorActive changes (M1 fix)
    this._wireGroupListeners();
    this._register(this._editorPart.onDidGroupCountChange(() => {
      this._wireGroupListeners();
      this._onDidChangeOpenEditors.fire();
    }));
    this._register({ dispose: () => { for (const sub of this._editorLabelListeners.values()) sub.dispose(); this._editorLabelListeners.clear(); } });
  }

  /**
   * Subscribe to model events from every group so that:
   *  - within-group tab switches fire onDidActiveEditorChange
   *  - open/close/dirty/pin events fire onDidChangeOpenEditors
   */
  private _wireGroupListeners(): void {
    this._groupListeners.clear();
    for (const group of this._editorPart.groups) {
      this._groupListeners.add(
        group.model.onDidChange((e) => {
          if (e.kind === EditorGroupChangeKind.EditorActive) {
            // Only fire for the active group — non-active groups' tab
            // switches should not change the service-level "active editor".
            if (this._editorPart.activeGroup === group) {
              this._onDidActiveEditorChange.fire(e.editor);
            }
          }

          // Attach / detach per-editor label-change listeners so renames
          // and icon updates propagate to consumers of
          // onDidChangeOpenEditors (e.g. the explorer's Open Editors
          // view). Without this, label changes only refresh tab bars
          // (which subscribe directly), not the listing surfaces.
          if (e.kind === EditorGroupChangeKind.EditorOpen && e.editor) {
            this._attachLabelListener(e.editor);
          } else if (e.kind === EditorGroupChangeKind.EditorClose && e.editor) {
            this._detachLabelListener(e.editor);
          }

          // Fire open-editors change for any structural/state change
          if (
            e.kind === EditorGroupChangeKind.EditorOpen ||
            e.kind === EditorGroupChangeKind.EditorClose ||
            e.kind === EditorGroupChangeKind.EditorMove ||
            e.kind === EditorGroupChangeKind.EditorActive ||
            e.kind === EditorGroupChangeKind.EditorDirty ||
            e.kind === EditorGroupChangeKind.EditorPin ||
            e.kind === EditorGroupChangeKind.EditorUnpin
          ) {
            this._onDidChangeOpenEditors.fire();
          }
        }),
      );

      // Attach label listeners to editors that already exist when this
      // group joined (model.onDidChange only emits future events).
      for (const editor of group.model.editors) {
        this._attachLabelListener(editor);
      }
    }
  }

  get activeEditor(): IEditorInput | undefined {
    return this._editorPart.activeGroup?.model.activeEditor;
  }

  getOpenEditors(): OpenEditorDescriptor[] {
    const result: OpenEditorDescriptor[] = [];
    const activeGroupEditor = this._editorPart.activeGroup?.model.activeEditor;
    for (const group of this._editorPart.groups) {
      for (const editor of group.model.editors) {
        result.push({
          id: editor.id,
          name: editor.name,
          description: editor.description,
          isDirty: editor.isDirty,
          isActive: editor === activeGroupEditor && group === this._editorPart.activeGroup,
          groupId: group.model.id,
          isShowing: editor === group.model.activeEditor,
          typeId: editor.typeId,
          // A file's path only: an untitled file, a memory viewer or a data image has a URI of another scheme, whose fsPath throws (and took this whole list with it).
          filePath: editor.uri?.scheme === 'file' ? editor.uri.fsPath : undefined,
          iconHtml: editor.iconHtml,
          status: editor.status,
          // Only when the editor reports one: an editor with no pages has no position.
          ...(editor.position ? { position: { page: editor.position.page, pages: editor.position.pages } } : {}),
        });
      }
    }
    return result;
  }

  async openEditor(input: IEditorInput, options?: EditorOpenOptions, groupId?: string): Promise<void> {
    // Open already on another side: it is shown there, not opened a second time. A caller that names a group means that one.
    const there = groupId ? undefined : this._editorPart.groupWith(input);
    if (there && there !== this._editorPart.activeGroup) this._editorPart.activateGroup(there.model.id);
    await this._editorPart.openEditor(input, options, groupId);
    // Note: onDidActiveEditorChange is fired by the group model listener.
  }

  setEditorStatus(editorId: string, status: string | undefined): boolean {
    let found = false;
    for (const group of this._editorPart.groups) {
      for (const editor of group.model.editors) {
        if (editor.id !== editorId) continue;
        (editor as { setStatus?: (s: string | undefined) => void }).setStatus?.(status);
        found = true;
      }
    }
    return found;
  }

  setEditorPosition(editorId: string, position: { page: number; pages: number } | undefined): boolean {
    let found = false;
    for (const group of this._editorPart.groups) {
      for (const editor of group.model.editors) {
        if (editor.id !== editorId) continue;
        (editor as { setPosition?: (p: { page: number; pages: number } | undefined) => void }).setPosition?.(position);
        found = true;
      }
    }
    return found;
  }

  async focusEditor(editorId: string): Promise<boolean> {
    for (const group of this._editorPart.groups) {
      const idx = group.model.editors.findIndex(e => e.id === editorId);
      if (idx < 0) continue;
      this._editorPart.activateGroup(group.model.id);
      group.model.setActive(idx);
      return true;
    }
    return false;
  }

  async closeEditor(input?: IEditorInput, groupId?: string, force = false): Promise<boolean> {
    const group = groupId
      ? this._editorPart.getGroup(groupId)
      : this._editorPart.activeGroup;
    if (!group) return false;

    if (input) {
      const idx = group.model.editors.findIndex(e => e.id === input.id);
      if (idx < 0) return false;
      const closed = await group.closeEditor(idx, force);
      // EditorActive is now always fired from the model (including when last
      // editor closes), so _wireGroupListeners handles the event. No need
      // for explicit fire here — it would cause a double-fire.
      return closed;
    }

    // Close active editor
    const activeIdx = group.model.activeIndex;
    if (activeIdx < 0) return false;
    const closed = await group.closeEditor(activeIdx, force);
    // The EditorActive event from _closeAt will be caught by _wireGroupListeners
    return closed;
  }
}