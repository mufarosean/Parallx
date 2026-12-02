// fileActions.js — Flashcards' part in api.fileActions, and the file kinds its import reads
//
// Another tool that shows a person a file of cards (a subject's flashcards
// PDF, an Anki export) gets "Import Cards into Flashcards…" next to it, which
// opens Flashcards' own Import with that file read. Flashcards names no tool
// and is named by none: the core holds the offer. A file the showing tool
// says is something else (a practice exam, a workbook) is not offered.

/** The dot-less, lower-case extension of a name or a path. */
export function fcExtOf(nameOrPath) {
  const m = /\.([a-z0-9]+)$/i.exec(nameOrPath || '');
  return m ? m[1].toLowerCase() : '';
}

// Which importer handles a dropped/picked file, by dot-less fcExtOf extension.
// Anki's .colpkg (whole-collection export) shares the .apkg container format.
export function fcImportKindOf(ext) {
  if (['apkg', 'colpkg', 'txt', 'tsv', 'csv'].includes(ext)) return 'anki';
  if (ext === 'pdf') return 'pdf';
  return null;
}

/** What Flashcards offers for a file another tool shows: its import, for a deck export or a PDF of cards. */
export function fcFileActionFor(file) {
  const ext = fcExtOf(file && file.name);
  const kind = String((file && file.kind) || '').toLowerCase();
  if (kind && kind !== 'cards') return '';
  if (ext === 'apkg' || ext === 'colpkg' || ext === 'pdf') return 'Import Cards into Flashcards…';
  return '';
}

/** Offer Flashcards' import for files of cards while Flashcards runs. `openImport(path)` opens the Import view on the file. */
export function fcRegisterFileActions(api, context, openImport) {
  if (!api.fileActions || typeof api.fileActions.registerProvider !== 'function') return;
  context.subscriptions.push(api.fileActions.registerProvider({
    id: 'flashcards.importDeck',
    displayName: 'Flashcards',
    actionFor: (file) => fcFileActionFor(file),
    run: (file) => openImport(String(file.path)),
  }));
}
