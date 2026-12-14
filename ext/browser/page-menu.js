// page-menu.js: the rows of a web page's right-click menu.
//
// By what was under the pointer, in the order browsers use: spelling, link,
// picture, video or sound, text, then the page itself; Inspect last. `p` is
// Chromium's context-menu report as the bridge passes it on; `a` is what the
// pane can do: { private, canGoBack, canGoForward, openTab(url, private),
// saveAs(url, kind), copyText(text), view(method, ...args), search(text) -> url,
// goBack, goForward, reload, savePage, printPage, sendToChat, viewSource }.
// Returns the pane's menu items: { label, handler, disabled, checked } or
// { separator: true }.

export function pageContextItems(p, a) {
  const items = [];
  const sep = () => { if (items.length && !items[items.length - 1].separator) items.push({ separator: true }); };
  const edit = (cmd) => a.view('edit', cmd);
  const flags = p.editFlags || {};
  const media = p.mediaFlags || {};
  const isImage = p.mediaType === 'image' && !!p.srcURL;
  const isVideo = p.mediaType === 'video';
  const isAudio = p.mediaType === 'audio';
  if (p.isEditable && p.misspelledWord) {
    for (const w of p.dictionarySuggestions || []) items.push({ label: w, handler: () => a.view('replaceMisspelling', w) });
    sep();
  }
  if (p.linkURL) {
    items.push({ label: 'Open Link in New Tab', handler: () => a.openTab(p.linkURL, a.private) });
    if (!a.private) items.push({ label: 'Open Link in Private Tab', handler: () => a.openTab(p.linkURL, true) });
    items.push({ label: 'Save Link As…', handler: () => a.saveAs(p.linkURL), disabled: !/^https?:/i.test(p.linkURL) });
    items.push({ label: 'Copy Link Address', handler: () => a.copyText(p.linkURL) });
    sep();
  }
  if (isImage) {
    items.push({ label: 'Open Image in New Tab', handler: () => a.openTab(p.srcURL, a.private), disabled: !/^https?:/i.test(p.srcURL) });
    items.push({ label: 'Save Image As…', handler: () => a.saveAs(p.srcURL, 'image') });
    items.push({ label: 'Copy Image', handler: () => a.view('copyImageAt', p.x, p.y), disabled: !p.hasImageContents });
    items.push({ label: 'Copy Image Address', handler: () => a.copyText(p.srcURL) });
    sep();
  }
  if (isVideo || isAudio) {
    const kind = isVideo ? 'Video' : 'Audio';
    const act = (what) => a.view('media', p.x, p.y, what);
    if (p.srcURL) {
      items.push({ label: `Open ${kind} in New Tab`, handler: () => a.openTab(p.srcURL, a.private), disabled: !/^https?:/i.test(p.srcURL) });
      items.push({ label: `Save ${kind} As…`, handler: () => a.saveAs(p.srcURL), disabled: !/^https?:/i.test(p.srcURL) });
      items.push({ label: `Copy ${kind} Address`, handler: () => a.copyText(p.srcURL) });
    }
    if (isVideo) items.push({ label: 'Picture in Picture', handler: () => act('pip') });
    items.push({ label: 'Loop', checked: !!media.isLooping, handler: () => act('loop') });
    items.push({ label: 'Show Controls', checked: !!media.isControlsVisible, handler: () => act('controls') });
    sep();
  }
  if (p.isEditable) {
    items.push({ label: 'Undo', handler: () => edit('undo'), disabled: flags.canUndo === false });
    items.push({ label: 'Redo', handler: () => edit('redo'), disabled: flags.canRedo === false });
    sep();
    items.push({ label: 'Cut', handler: () => edit('cut'), disabled: flags.canCut === false });
    items.push({ label: 'Copy', handler: () => edit('copy'), disabled: flags.canCopy === false });
    items.push({ label: 'Paste', handler: () => edit('paste'), disabled: flags.canPaste === false });
    items.push({ label: 'Delete', handler: () => edit('delete'), disabled: flags.canDelete === false });
    items.push({ label: 'Select All', handler: () => edit('selectAll'), disabled: flags.canSelectAll === false });
    sep();
  } else if (p.selectionText) {
    items.push({ label: 'Copy', handler: () => edit('copy') });
    items.push({ label: `Search For "${p.selectionText.slice(0, 40)}${p.selectionText.length > 40 ? '…' : ''}"`, handler: () => a.openTab(a.search(p.selectionText), a.private) });
    sep();
  }
  if (!p.linkURL && !isImage && !isVideo && !isAudio && !p.isEditable && !p.selectionText) {
    items.push({ label: 'Back', handler: () => a.goBack(), disabled: !a.canGoBack });
    items.push({ label: 'Forward', handler: () => a.goForward(), disabled: !a.canGoForward });
    items.push({ label: 'Reload', handler: () => a.reload() });
    sep();
    items.push({ label: 'Save Page As…', handler: () => a.savePage() });
    items.push({ label: 'Print…', handler: () => a.printPage() });
    items.push({ label: 'Send Page to Chat', handler: () => a.sendToChat() });
    sep();
    items.push({ label: 'View Page Source', handler: () => a.viewSource() });
  }
  items.push({ label: 'Inspect', handler: () => a.view('inspect', p.x, p.y) });
  return items;
}
