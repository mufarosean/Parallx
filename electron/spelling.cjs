// spelling.cjs — the spelling checker of the app's windows, main-process side.
//
// Which languages it checks, what the right-click menu is told about a
// misspelled word, and the words a person saved: Chromium keeps them (on
// Windows and a Mac the system's own dictionary has them too), so there is
// one list and nothing here copies it. Nothing a person types leaves the
// computer: the checker runs here. A language this computer's own checker
// does not have is fetched once as a word list, by its name, from Chromium's
// download address.

'use strict';

/** A word the dictionary can hold: one word, letters and what joins them, not a sentence. */
function cleanWord(value) {
  const word = typeof value === 'string' ? value.trim() : '';
  return word && word.length <= 99 && !/\s/.test(word) ? word : '';
}

function normalizeLocaleTag(locale) {
  return typeof locale === 'string'
    ? locale.trim().replace(/_/g, '-').toLowerCase()
    : '';
}

/** The languages to check in: the ones this computer prefers that the checker has, else US English. */
function selectSpellCheckerLanguages(availableLanguages, preferredLanguages) {
  const available = Array.isArray(availableLanguages) ? availableLanguages : [];
  const preferred = Array.isArray(preferredLanguages) ? preferredLanguages : [];
  const availableByNormalized = new Map(
    available.map((language) => [normalizeLocaleTag(language), language]),
  );
  const selected = [];

  for (const locale of preferred) {
    const normalized = normalizeLocaleTag(locale);
    if (!normalized) {
      continue;
    }

    const exactMatch = availableByNormalized.get(normalized);
    if (exactMatch && !selected.includes(exactMatch)) {
      selected.push(exactMatch);
      continue;
    }

    const baseLanguage = normalized.split('-')[0];
    if (!baseLanguage) {
      continue;
    }

    const baseMatch = available.find((language) => {
      const candidate = normalizeLocaleTag(language);
      return candidate === baseLanguage || candidate.startsWith(`${baseLanguage}-`);
    });

    if (baseMatch && !selected.includes(baseMatch)) {
      selected.push(baseMatch);
    }
  }

  if (selected.length === 0) {
    const fallback = availableByNormalized.get('en-us') || available[0];
    if (fallback) {
      selected.push(fallback);
    }
  }

  return selected;
}

/** Turn the spelling checker on for a window, in the languages this computer is set to. */
function configureSpellCheckerForWindow(window) {
  const { app } = require('electron');
  const session = window?.webContents?.session;
  if (!session) {
    return;
  }

  session.setSpellCheckerEnabled(true);

  const availableLanguages = Array.isArray(session.availableSpellCheckerLanguages)
    ? session.availableSpellCheckerLanguages
    : [];
  if (availableLanguages.length === 0) {
    return;
  }

  const currentLanguages = typeof session.getSpellCheckerLanguages === 'function'
    ? session.getSpellCheckerLanguages()
    : [];
  const preferredSystemLanguages = typeof app.getPreferredSystemLanguages === 'function'
    ? app.getPreferredSystemLanguages()
    : [];
  const locale = typeof app.getLocale === 'function' ? app.getLocale() : '';
  const selectedLanguages = selectSpellCheckerLanguages(availableLanguages, [
    ...currentLanguages,
    ...preferredSystemLanguages,
    locale,
    'en-US',
  ]);

  if (selectedLanguages.length > 0) {
    session.setSpellCheckerLanguages(selectedLanguages);
  }
}

/** What the right-click menu needs from Chromium about the word and the field under it. */
function buildEditableMenuState(params) {
  const editFlags = params?.editFlags || {};
  const dictionarySuggestions = Array.isArray(params?.dictionarySuggestions)
    ? params.dictionarySuggestions.filter((value) => typeof value === 'string' && value.trim().length > 0)
    : [];
  const misspelledWord = typeof params?.misspelledWord === 'string' ? params.misspelledWord : '';

  return {
    x: typeof params?.x === 'number' ? params.x : 0,
    y: typeof params?.y === 'number' ? params.y : 0,
    editFlags: {
      canUndo: !!editFlags.canUndo,
      canRedo: !!editFlags.canRedo,
      canCut: !!editFlags.canCut,
      canCopy: !!editFlags.canCopy,
      canPaste: !!editFlags.canPaste,
      canSelectAll: !!editFlags.canSelectAll,
    },
    dictionarySuggestions,
    misspelledWord,
  };
}

/** The saved words: list, add, remove. The session that asks is the one that answers. */
function setupSpelling(ipcMain) {
  ipcMain.handle('spelling:listWords', (event) => event.sender.session.listWordsInSpellCheckerDictionary());
  ipcMain.handle('spelling:addWord', (event, value) => {
    const word = cleanWord(value);
    return !!word && event.sender.session.addWordToSpellCheckerDictionary(word);
  });
  ipcMain.handle('spelling:removeWord', (event, value) => {
    const word = typeof value === 'string' ? value : '';
    return !!word && event.sender.session.removeWordFromSpellCheckerDictionary(word);
  });
}

/** What the renderer gets as `parallxElectron.spelling` (preload.cjs). */
function spellingPreloadApi(ipcRenderer) {
  return {
    listWords: () => ipcRenderer.invoke('spelling:listWords'),
    addWord: (word) => ipcRenderer.invoke('spelling:addWord', word),
    removeWord: (word) => ipcRenderer.invoke('spelling:removeWord', word),
  };
}

module.exports = { setupSpelling, spellingPreloadApi, configureSpellCheckerForWindow, buildEditableMenuState, selectSpellCheckerLanguages, cleanWord };
