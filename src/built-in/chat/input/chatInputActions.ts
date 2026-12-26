// chatInputActions.ts — the buttons running tools put beside Send
// (api.chat.registerInputAction). Drawn from what is registered now: a tool
// turned off takes its button with it, and with none there is nothing here.

import './chatInputActions.css';
import { DisposableStore, type IDisposable } from '../../../platform/lifecycle.js';
import { getChatInputActions, offerChatInput, onDidChangeChatContributions, type ChatInputBox } from '../../../services/chatContributions.js';
import { createBlock, createIconButton } from '../../../ui/kit.js';
import { addDisposableListener } from '../../../ui/dom.js';

export function mountInputActions(toolbar: HTMLElement, textarea: HTMLTextAreaElement, box: ChatInputBox): IDisposable {
  const store = new DisposableStore();
  const host = createBlock(toolbar, 'div', { className: 'parallx-chat-input-actions' });
  // The command a button runs works on the box used last: this one, once it is typed in or its button pressed.
  const here = store.add(offerChatInput(box));
  for (const [el, type] of [[textarea, 'focus'], [host, 'pointerdown'], [host, 'focusin']] as const) store.add(addDisposableListener(el, type, () => here.used()));

  const buttons = new Map<string, HTMLButtonElement>();
  const draw = (): void => {
    const actions = getChatInputActions(), ids = new Set(actions.map((a) => a.action.id));
    for (const [id, b] of buttons) if (!ids.has(id)) { b.remove(); buttons.delete(id); }
    for (const { action, look } of actions) {
      const old = buttons.get(action.id), key = `${look.icon}|${look.title}|${!!look.active}`;
      old?.style.setProperty('--action-level', String(look.level ?? 0));
      if (old?.dataset.look === key) continue;
      const focused = !!old && old === document.activeElement;
      const b = createIconButton(null, { id: `chat.action.${action.id}`, icon: look.icon, title: look.title, size: 'sm', command: action.command });
      b.dataset.look = key;
      b.setAttribute('aria-pressed', String(!!look.active));
      if (old) old.replaceWith(b); else host.appendChild(b);
      buttons.set(action.id, b);
      if (focused) b.focus();
    }
  };
  store.add(onDidChangeChatContributions(draw));
  draw();
  store.add({ dispose: () => host.remove() });
  return store;
}
