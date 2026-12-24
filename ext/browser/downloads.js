// downloads.js — what the Browser's download list offers on each download,
// and the commands and setting of downloads.
//
// A download that is running can be paused or cancelled; a paused one
// resumed or cancelled; one that was cancelled or failed tried again. Every
// one can be shown in its folder; a finished file can be deleted. The page
// process does the work (electron/browserDownloadControls.cjs), reached
// through the view call `view(method, tabId, …)`.

/** The setting: ask where to save each download. */
export const ASK_DOWNLOADS_KEY = 'askWhereToSave';

/**
 * The buttons of one row of the list. d: the stored download ({ path, state,
 * … }); deps: { show(path), remove(d), control(path, action) → Promise }.
 */
export function downloadRowActions(d, deps) {
  const act = (action) => () => { void deps.control(d.path, action); };
  const out = [];
  if (d.state === 'progressing') out.push({ icon: 'pause', title: 'Pause', handler: act('pause') });
  if (d.state === 'paused') out.push({ icon: 'play', title: 'Resume', handler: act('resume') });
  if (d.state === 'progressing' || d.state === 'paused' || d.state === 'interrupted') out.push({ icon: 'x', title: 'Cancel', handler: act('cancel') });
  if (d.state === 'cancelled' || d.state === 'failed') out.push({ icon: 'rotate-cw', title: 'Try Again', handler: act('retry') });
  out.push({ icon: 'external-link', title: 'Show In Folder', handler: () => deps.show(d.path) });
  const running = d.state === 'progressing' || d.state === 'paused';
  if (!running && d.path) out.push({ icon: 'trash', title: 'Delete File', handler: () => deps.remove(d) });
  return out;
}

const held = new WeakMap();
/**
 * The list is drawn again at every step of a running download. While a
 * press is down inside it, that would take the button from under the
 * pointer and the press would do nothing: so a redraw asked for meanwhile
 * waits (true is returned) and `redraw` is called once the press is over.
 */
export function pressHeld(body, redraw) {
  let st = held.get(body);
  if (!st) {
    st = { down: false, again: false };
    held.set(body, st);
    const state = st;
    body.addEventListener('pointerdown', () => { state.down = true; }, true);
    const up = () => { if (!state.down) return; setTimeout(() => { state.down = false; if (state.again) { state.again = false; redraw(); } }, 80); };
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  }
  if (st.down) { st.again = true; return true; }
  return false;
}

/**
 * The list is about to be drawn again: when the keyboard is on one of its
 * buttons, the returned function puts it back on the same button of the
 * same download once the new rows are in (the button at its place when its
 * name changed, as Pause becomes Resume). Without this a keyboard user
 * loses their place at every step of a download.
 */
export function keepFocus(body) {
  const at = document.activeElement;
  const row = at && body.contains(at) && at.closest ? at.closest('.br-item') : null;
  if (!row) return () => {};
  const nameOf = (r) => { const t = r.querySelector('.br-item-title'); return t ? t.textContent : ''; };
  const labelOf = (b) => b.getAttribute('aria-label') || b.getAttribute('title') || '';
  const name = nameOf(row);
  const place = [...row.parentElement.children].filter((r) => nameOf(r) === name).indexOf(row);
  const buttons = [...row.querySelectorAll('button')];
  const label = labelOf(at);
  const index = buttons.indexOf(at);
  return () => {
    const next = [...body.querySelectorAll('.br-item')].filter((r) => nameOf(r) === name)[Math.max(0, place)];
    if (!next) return;
    const now = [...next.querySelectorAll('button')];
    const to = now.find((b) => labelOf(b) === label) || now[Math.min(Math.max(0, index), now.length - 1)];
    if (to) to.focus();
  };
}

/** What a row says of where its download stands: sizes while it runs, the state in a word otherwise. */
export function downloadStateWords(d, fmtBytes) {
  const sizes = `${fmtBytes(d.received)}${d.total ? ` of ${fmtBytes(d.total)}` : ''}`;
  if (d.state === 'completed') return fmtBytes(d.received);
  if (d.state === 'progressing') return sizes;
  if (d.state === 'paused') return `Paused, ${sizes}`;
  return ({ cancelled: 'Cancelled', failed: 'Failed', interrupted: 'Interrupted' })[d.state] || String(d.state || '');
}

/**
 * Downloads' commands and setting. deps: { api, view(method, …args) → Promise
 * (the page in front is the tab it is asked through), showSidebar() }.
 * - browser.showDownloads (Ctrl+J): the Browser's sidebar with Downloads open.
 * - the setting is handed to the page process now and whenever it changes.
 */
export function registerDownloads(reg, deps) {
  const { api } = deps;
  reg('browser.showDownloads', async () => {
    await deps.showSidebar();
    // The section is drawn by then or a moment after: opened when it is shut, and its heading takes the keys.
    for (let i = 0; i < 20; i++) {
      const head = [...document.querySelectorAll('.br-section-head')].find((h) => /^\s*Downloads/.test(h.textContent || ''));
      if (head) { if (head.getAttribute('aria-expanded') === 'false') head.click(); head.focus(); return true; }
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  });
  const hand = () => { void deps.view('askDownloads', !!api.workspace.getConfiguration('browser').get(ASK_DOWNLOADS_KEY, false)).catch(() => {}); };
  hand();
  return api.workspace.onDidChangeConfiguration ? api.workspace.onDidChangeConfiguration(() => hand()) : { dispose() {} };
}
