// drag-items.js — what a card or a row carries when it is dragged inside the app
//
// The library's own keys for its albums, and the files themselves (as file:
// links) for every other tool: a canvas page, the chat.

/** The file: link of a path, with every character a name may hold kept safe. */
export function fileUrlOf(path) {
  const parts = String(path).replace(/\\/g, '/').replace(/^\/+/, '').split('/');
  return `file:///${parts.map((p, i) => (i === 0 && /^[a-zA-Z]:$/.test(p) ? p : encodeURIComponent(p))).join('/')}`;
}

/** The dragged item, or the whole selection when it is part of one; the one under the pointer comes first. */
export function carryItems(dataTransfer, item, filePath, root = document) {
  const key = `${item.type}:${item.id}`;
  const selected = Array.from(root.querySelectorAll('.mo-card.mo-selected[data-key], .mo-list-row.mo-selected[data-key]')).filter((el) => el.dataset.key);
  const group = selected.length > 1 && selected.some((el) => el.dataset.key === key) ? selected : [];
  dataTransfer.setData('application/x-mo-items', JSON.stringify(group.length ? group.map((el) => el.dataset.key) : [key]));
  if (filePath) {
    const paths = [...new Set([filePath, ...group.map((el) => el._filePath).filter(Boolean)])];
    dataTransfer.setData('text/uri-list', paths.map(fileUrlOf).join('\r\n'));
    dataTransfer.setData('text/plain', filePath);
  }
  dataTransfer.effectAllowed = 'copy';
}
