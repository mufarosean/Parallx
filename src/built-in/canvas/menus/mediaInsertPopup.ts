import type { Editor } from '@tiptap/core';
import { $, layoutPopup, attachPopupDismiss } from '../../../ui/dom.js';
import { blockOfFile } from '../attachments.js';
import { trackInsertTarget } from './insertTarget.js';
import {
  attachInputPasteContextMenu,
  type InputPasteMenuController,
} from './inputPasteContextMenu.js';
import { isolateInputFromEditor } from './inputIsolation.js';

type MediaKind = 'video' | 'audio' | 'fileAttachment';

const MEDIA_LABEL: Record<MediaKind, string> = {
  video: 'Video',
  audio: 'Audio',
  fileAttachment: 'File',
};

const MEDIA_ACCEPT_HINT: Record<MediaKind, string> = {
  video: 'MP4, WebM, OGG, MOV',
  audio: 'MP3, WAV, OGG, M4A',
  fileAttachment: 'Any file. It is kept with this workspace.',
};

const MEDIA_FILTERS: Record<MediaKind, { name: string; extensions: string[] }[]> = {
  video: [{ name: 'Video', extensions: ['mp4', 'webm', 'ogg', 'mov'] }],
  audio: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }],
  fileAttachment: [{ name: 'All Files', extensions: ['*'] }],
};

export function showMediaInsertPopup(
  editor: Editor,
  range: { from: number; to: number },
  kind: MediaKind,
): void {
  const coords = editor.view.coordsAtPos(editor.state.selection.from);

  const popup = $('div.canvas-media-insert-popup');

  const tabBar = $('div.canvas-media-insert-tabs');
  const tabUpload = $('button.canvas-media-insert-tab');
  tabUpload.textContent = 'Upload';
  const tabLink = $('button.canvas-media-insert-tab');
  tabLink.textContent = 'Embed Link';
  tabBar.appendChild(tabUpload);
  tabBar.appendChild(tabLink);
  const cancelBtn = $('button.canvas-insert-popup-cancel');
  cancelBtn.textContent = 'Cancel';
  cancelBtn.title = 'Close without adding (Esc)';
  tabBar.appendChild(cancelBtn);
  popup.appendChild(tabBar);

  const content = $('div.canvas-media-insert-content');
  popup.appendChild(content);

  let pasteMenu: InputPasteMenuController | null = null;
  let detachDismiss: (() => void) | null = null;

  const dismissPasteMenu = () => {
    if (pasteMenu) {
      pasteMenu.dismiss();
      pasteMenu = null;
    }
  };

  // Follows the placeholder paragraph through edits while the popup is open
  // (C11).  `picking`: the OS file dialog's window blur must not cancel.
  const target = trackInsertTarget(editor, range);
  let closed = false;
  let picking = false;
  // The OS file dialog blurs the window, which ends the dismiss mode; it is
  // armed again once the dialog closes (see imageInsertPopup).
  let dismissLost = false;
  const armDismiss = () => {
    detachDismiss = attachPopupDismiss(popup, cancel, { isDismissable: () => !pasteMenu?.isOpen() });
  };
  const pickFinished = () => {
    picking = false;
    if (!closed && dismissLost) { dismissLost = false; armDismiss(); }
  };

  const dismiss = () => {
    closed = true;
    dismissPasteMenu();
    popup.remove();
    detachDismiss?.();
    detachDismiss = null;
    target.dispose();
  };

  const cancel = () => {
    if (picking) { dismissLost = true; return; }
    target.clear();
    dismiss();
  };

  const renderError = (msg: string) => {
    let errEl = content.querySelector('.canvas-media-insert-error') as HTMLElement | null;
    if (!errEl) {
      errEl = $('div.canvas-media-insert-error');
      content.appendChild(errEl);
    }
    errEl.textContent = msg;
  };

  const fileNameFromPath = (path: string): string => path.split(/[\\/]/).pop() || 'Untitled file';

  const insertFromAttrs = (attrs: Record<string, string>) => {
    if (closed) return;
    target.insert({ type: kind, attrs });
    dismiss();
  };

  const insertFromLink = (link: string) => {
    if (kind === 'fileAttachment') {
      const name = link.split('/').pop() || 'Untitled file';
      insertFromAttrs({ src: link, filename: name, size: '' });
      return;
    }
    insertFromAttrs({ src: link, title: '' });
  };

  const renderUpload = () => {
    content.innerHTML = '';
    const uploadBtn = $('button.canvas-media-insert-upload-btn');
    uploadBtn.textContent = `Choose ${MEDIA_LABEL[kind].toLowerCase()}`;
    uploadBtn.addEventListener('click', async () => {
      try {
        const electron = (window as any).parallxElectron;
        if (!electron?.dialog?.openFile) {
          renderError('File dialog is not available.');
          return;
        }
        let filePaths: string[] | undefined;
        picking = true;
        try {
          filePaths = await electron.dialog.openFile({
            filters: MEDIA_FILTERS[kind],
            properties: ['openFile'],
          });
        } finally {
          pickFinished();
        }
        if (closed || !filePaths?.[0]) return;
        const block = await blockOfFile(filePaths[0]);
        if (closed) return;
        if (!block) { renderError('The file could not be read.'); return; }
        // What was asked for, even if the file could be another kind of block.
        insertFromAttrs(kind === 'fileAttachment'
          ? { filename: fileNameFromPath(filePaths[0]), size: '', ...block.attrs } as Record<string, string>
          : { src: String(block.attrs.src), title: fileNameFromPath(filePaths[0]) });
      } catch (err) {
        console.error('[mediaInsertPopup] Upload failed:', err);
        renderError('Upload failed. See the console.');
      }
    });
    content.appendChild(uploadBtn);

    const hint = $('div.canvas-media-insert-hint');
    hint.textContent = MEDIA_ACCEPT_HINT[kind];
    content.appendChild(hint);
  };

  const renderLink = () => {
    content.innerHTML = '';
    const row = $('div.canvas-media-insert-link-row');

    const input = $('input.canvas-media-insert-link-input') as HTMLInputElement;
    input.type = 'url';
    input.placeholder = `Paste ${MEDIA_LABEL[kind].toLowerCase()} link…`;

    const applyBtn = $('button.canvas-media-insert-link-apply');
    applyBtn.textContent = kind === 'fileAttachment' ? 'Attach file' : 'Embed';

    const submit = () => {
      const url = input.value.trim();
      if (!url) return;
      insertFromLink(url);
    };

    applyBtn.addEventListener('click', submit);
    isolateInputFromEditor(input, { onSubmit: submit, onCancel: cancel });

    dismissPasteMenu();
    pasteMenu = attachInputPasteContextMenu(input, popup);

    row.appendChild(input);
    row.appendChild(applyBtn);
    content.appendChild(row);

    requestAnimationFrame(() => input.focus());
  };

  const activate = (tab: 'upload' | 'link') => {
    dismissPasteMenu();
    tabUpload.classList.toggle('canvas-media-insert-tab--active', tab === 'upload');
    tabLink.classList.toggle('canvas-media-insert-tab--active', tab === 'link');
    if (tab === 'upload') renderUpload();
    else renderLink();
  };

  tabUpload.addEventListener('click', () => activate('upload'));
  tabLink.addEventListener('click', () => activate('link'));

  armDismiss();
  cancelBtn.addEventListener('click', () => cancel());

  activate('upload');
  document.body.appendChild(popup);
  layoutPopup(popup, { x: coords.left, y: coords.bottom }, { gap: 4 });
}
