// browserDownloadControls.cjs: what the Browser's download list does to a
// download beyond showing it: pause, resume, cancel, try again; and, when the
// user has that setting on, asking where to save each one. Also a tab's
// sound, muted or not. The page actions spread `methods` into the view
// methods; each takes the tab id first.
//
// A download is known here by the path it is saved to (what the list holds
// of it), from the moment the bridge has set that path.

'use strict';

function createDownloadControls({ dialog, getMainWindow, liveView, startIn, picks }) {
  const running = new Set(); // the DownloadItems not yet done
  const addresses = new Map(); // save path -> the address it came from, kept after it is done so it can be tried again
  let askEach = false;

  /** A download began: kept while it runs, and its address after. */
  function track(item) {
    running.add(item);
    item.once('done', () => {
      running.delete(item);
      try { const p = item.getSavePath(); if (p) { addresses.set(p, item.getURL()); while (addresses.size > 200) addresses.delete(addresses.keys().next().value); } } catch { /* gone */ }
    });
  }
  const itemAt = (savePath) => { for (const item of running) { try { if (item.getSavePath() === savePath) return item; } catch { /* gone */ } } return null; };

  /**
   * With "ask where to save each download" on: the path the user picks for
   * this download, or false when they cancelled (the download is cancelled
   * too). null with the setting off: the bridge saves it to the downloads folder.
   */
  function askFor(item) {
    if (!askEach) return null;
    let picked = null;
    try { picked = dialog.showSaveDialogSync(getMainWindow() || undefined, { title: 'Save As', defaultPath: startIn(item.getFilename()) }); } catch { return null; }
    if (!picked) { try { item.cancel(); } catch { /* already over */ } return false; }
    picks({ canceled: false, filePath: picked });
    return picked;
  }

  const methods = {
    /** Pause, resume or cancel the download saved to `savePath`; 'retry' starts it again from its address, through the tab given. */
    downloadControl: (tabId, savePath, action) => {
      const item = itemAt(String(savePath || ''));
      if (action === 'retry') {
        const url = item ? item.getURL() : addresses.get(String(savePath || ''));
        if (!url) return false;
        liveView(tabId).wc.downloadURL(url);
        return true;
      }
      if (!item) return false;
      if (action === 'pause') { if (!item.isPaused()) item.pause(); return item.isPaused(); }
      if (action === 'resume') { if (item.canResume()) item.resume(); return !item.isPaused(); }
      if (action === 'cancel') { item.cancel(); return true; }
      return false;
    },
    /** The setting, handed over by the pane when the Browser starts and when it changes. */
    askDownloads: (_tabId, on) => { askEach = !!on; return askEach; },
    /** Mute or unmute a tab's sound; says how it now is. */
    mute: (tabId, on) => { const wc = liveView(tabId).wc; wc.setAudioMuted(!!on); return wc.isAudioMuted(); },
  };
  return { methods, track, askFor };
}

module.exports = { createDownloadControls };
