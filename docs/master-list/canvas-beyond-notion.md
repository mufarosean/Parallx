# Canvas, beyond Notion

**His words (2026-12-29):** "The AI accuses me of editing a page when I did
not... can we ensure that user edits documented in activity are real edits.
If a user opened a file and scrolled, we document it as that, not as an
edit." "Add word count to ribbon of canvas pages, similar location as the
favorite icon... available to AI through read page tool." Grammar "how
Grammarly used to work"; "word completion in canvas or sentence
completion"; "can a user access the dictionary of words they save... and
change them?"; the formula block "and a few of the other blocks... assess
the code, think of ways we can make it better including the UI"; dictate in
a page; "drag a photo from Atelier". "Before we do any of this work, I
require mockups and your thoughts on possibilities." "We are not tied to
Notion like we were before." "How do we go beyond the bounds of being a
Notion copy to being even greater?"

**Page of findings and choices:** https://claude.ai/artifact/Xbbif7gzwZsiJ4V9W24J5c
(`docs/mockups/canvas-beyond/`: `base.mjs` opens the page in the real app,
`scenes.mjs` holds each option, `draw.mjs` photographs them). Nothing is
built until he picks.

## Found (2026-12-29)

- **Activity blames him for the AI's edits.** `canvas/main.ts` writes "user
  edited" on every `onDidSavePage`, and an open editor saves a page the AI
  just made or changed (it adds ids, for one). Run in the app, hidden: five
  pages made by the AI, five "user edited"; one AI edit of an open page, one
  more. Opening, scrolling, clicking: none. `pageEditSignals.ts` and the
  companion hear the same event, so they are wrong too.
- **Deleting everything on a page is never saved** (`_autoSaveWouldBlankPopulated`
  in `canvasDataService.ts`): the guard against a blank editor cannot tell a
  person's deletion from a page that never loaded.
- **A formula or Mermaid text is lost** when its tab closes while typing;
  `$a=$` keeps only `a`; an empty formula takes the keyboard when a page opens.
- **Attached files**: a press on a PDF does nothing (a `data:` link that
  `main.cjs` refuses); files, video and audio are written into the page (22 MB
  froze about 0.6 s and was saved again at each edit).
- A photo dropped as Atelier sends it (`text/uri-list` with a `file:` path) is
  ignored. Dictation writes only into the chat box. A page the AI makes opens
  with an empty first line.
- Older blocks (February) each have their own popup; the October ones share
  `liveBlock.ts`. Formula: raw LaTeX only, two editors (block and inline),
  runs over the next column. Picture and code are the stock packages with no
  view of their own. Bookmark shows the site's name only. Contents is mouse
  only. Synced block and concept map are the best made.

## The choices

1 word count: A number with a card (pick), B with a goal always shown. 2
grammar: A card at the word (pick), B list in the margin. 3 completion: A his
own words from his pages (pick, always on), B the sentence by a small model
(pick: only on a key). 4 formula: A in words, by voice or from a picture (pick,
first), B with values that compute (pick, second). 7 new: A every paragraph
remembers its versions and who made them (pick), B what if, C a claim checked
against his readings. No choice: the dictionary, 5 dictation, 6 photos.

Order proposed: honest Activity and the four losses; word count; 7A;
dictionary, grammar, own words; photos and dictation; formula 4A then 4B; the
older blocks in one shared design.

## The bar, read 2026-12-29

- Harper (`harper.js` 3.2.0, Apache 2.0, 20.6 MB): 37 ms to check a page of
  1,081 words again after an edit, measured in the cloud. Misses "The list of
  items are"; marks IBNR and Bornhuetter. English only. Its positions count
  characters, not JavaScript units: convert, or an emoji shifts the lines.
- Smart Compose: "under 60ms" at the 90th percentile (arXiv 1906.00080).
  Arnold 2020 (an extract): captions shorter and more predictable.
- Electron: `listWordsInSpellCheckerDictionary`, add, remove; on Windows they
  change the system's dictionary too. Hunspell files come from a Google CDN
  unless told otherwise: to be checked, since nothing may leave the machine.
- Not read: Grammarly's help pages (extracts only), Cotypist, Ollama's site.
- No evidence, judgment: 7A to 7C, 1A over 1B, 2A over 2B.
