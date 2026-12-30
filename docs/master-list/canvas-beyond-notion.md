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

## His picks (2026-12-29)

"I am aligned with your picks, but do not like ideas 7A and B, C is
promising. I want you to be careful when building UI with buttons, go for a
minimalistic look, clean, not busy."

- Go: the fixes, 1A, 2A, 3A always on, 3B on a key, the dictionary, 4A then
  4B, 5 dictation, 6 photos, the older blocks. 7C (a claim checked against
  his readings): tested with his model before it is built.
- Dropped: 7A (every paragraph remembers) and 7B (what if). Not to be
  proposed again.
- **The look, for every piece here:** text before boxes; one filled button
  at most in a card, the rest plain words or keys; an action shows when it is
  needed (on the thing pointed at or focused), not always; nothing added to
  the ribbon but the count.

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

## Shipped

**Honest Activity and the page's length (2026-12-29).**
- Cause of "you edited this page": every save was written down as his edit, also the save an editor makes when it opens a page the AI wrote (ids filled in, a blank first line). Now a save counts as his only when words or blocks really changed, and says how much ("12 words added"). The AI's edits are recorded as the AI's. A page opened and scrolled is recorded as read, with how far and how long. Version history follows the same rule.
- A page he empties is saved empty. Before, the guard against blanking a page also refused his own emptying, and the text came back.
- An open formula or diagram is asked to finish before its page closes.
- The ribbon says how many words the page has; a selection is counted alone. A press opens five plain lines. The goal from the drawing was left out (his look rule). The AI gets the same numbers in `canvas_read_page`.
- The kit gained `createReading`: a quiet text that opens something.
- Checked: `canvas-honest-activity-probe` in the real app (12 checks), every unit test.

**The formula editor, 4A (2026-12-30).** One field under the formula, no buttons; the formula on the page is the preview. Plain math ("hat f_k = sum C_ik/n") and LaTeX both work, symbols already used on the page are offered first, and a sentence it cannot read goes to his model on Enter. Closing a tab keeps an open formula's or diagram's text; `$a=$` keeps its equals sign. Not in: a formula from a picture (needs his vision model to test), and the model step ran against a stand-in. Checked: `canvas-formula-probe` (33 checks).

**Pictures dropped on a page (2026-12-30).** From Atelier (the whole selection), the file tree or Windows. It lands between two blocks on the line shown, no longer inside a word; the 5 MB limit is gone (the file is copied, so the page keeps it if the original moves); one that cannot be read says so. Resting a drag on a tab opens it, so a photo can go from Atelier to a page behind it. Checked: `canvas-picture-drop-probe` (9 checks).


**Speaking into a page (2026-12-30).** Ctrl+Shift+Space writes what is said at the cursor: in a page, or in any text field; from the chat box it works as before. No new button: a small dot after the words says the page is listening. Escape takes back only what was just said. In the code: a tool asks the core for the place someone is writing in (`api.window.currentTextPlace`), so the page does not know the Voice tool. Also gone: the frame drawn round the whole page after an arrow key. Checked: `voice-page-probe` with a recording and the real listener (6 checks).

**Text torn or lost while the AI writes (2026-12-30).** Found while checking the rest; older than this work. A page shows what the AI wrote block by block. Typing meanwhile cut later blocks into the middle of words; a second write within two seconds, or closing the page, saved it half shown (36 of 60 and 36 of 40 lines gone). Now the first change he makes puts the rest in at once, a second write or closing finishes it first, and what he typed is saved. `externalReveal.ts`; `canvas-type-while-ai-writes-probe` fails five of five on the build before.

**Dictionary, grammar, his own words (2026-12-30).** Settings, Dictionary: his saved words, found, added with Enter, removed with Undo; right-click a word opens it. Grammar: a thin line under the mistake, a small card at the word; Alt+Enter by keys. Word endings from his own pages in grey, Tab takes them. Runs on his machine (Harper 3.2.0). What it is not: it catches clear slips ("might of", "the the", a for an) and misses "Your going to", "I seen", "The list of items are". A check of a whole page by his model is the way to more; not built. Spelling's word list still comes from Google's address on first use (a file name, no typed text); on Windows the system's own checker is used, not checked here. Checked: `canvas-writing-probe` (41 checks).

**The older blocks (2026-12-30).** One rule: at rest a block is only its content; what acts on it shows while it is pointed at, written in or selected. Picture: its own size, sized at its edge or with Shift and an arrow, a caption, shown whole on Enter or a double click. Code: language and Copy in the corner, Tab indents. Callout: tinted by what its icon says. Contents: works with keys. Link: one line, called by its page's name (asked of Web Research when it is on, else read from the address). File, video, sound: one line, kept as files, opened in the app or by the system, never a program; any file can be dropped on a page. Checked: `canvas-plain-blocks-probe`.

**The rest of a sentence, 3B (2026-12-30).** Ctrl+Space at the end of a line asks his model for the rest of the sentence, in grey; Tab takes it, typing on or Escape lets it go. Never by itself. Tested against a stand-in, not his model.

**7C, the test first (2026-12-30).** `npm run probes -- claim-check-model` on his machine: 24 claims against passages written for the test (made-up author, some against the textbook). To build: 9 of 10 verdicts right, never "agrees" where the page disagrees, 19 of 20 lines copied exactly. Not run: no model here.

**A formula that computes, 4B (2026-12-30).** End a block formula with its values: "where n = 4, k = 1, C = the table Paid". One line under it shows them and the answer; a number there changes by a drag, the arrow keys or typing. The app does the arithmetic, never the model. A table on the page is followed as it changes. What it cannot do is said in words ("k has no value", "x has 5 numbers, and number 6 is asked for"), never a wrong number. Not in: integrals, limits, matrices, numbers from Worksheets. Checked: `canvas-formula-values-probe`, Mack's variance against a separate calculation.

**A fuller grammar checker (2026-12-30).** His words: "why would we build something subpar?" and, on using his model, "No, how do other apps do this, without model". Measured before switching: 91 common mistakes with their corrections, 1,501 learner sentences corrected by four people (JFLEG), 36,557 words of the project's documents.

| | Caught of 91 | Marks on the corrected | Marks in the documents |
|---|---|---|---|
| Harper, as shipped before | 32 | 1 | 4 |
| LanguageTool | 58 | 1 | 76 |
| LanguageTool and its 15 GB of word counts | 62 | 1 | 104, all 28 added ones wrong |
| Both, as shipped now | 62 | 1 | 23 |

- LanguageTool 6.6 with a Java of its own, fetched once from Settings, Dictionary (301 MB on Windows), kept by SHA-256, run on this computer only, stopped after ten idle minutes. About 7 ms a paragraph, 3.5 s to start, about 500 MB while it runs. Harper works beside it and alone until then.
- Eight rules of our own for words both let through (`mixedUpWords.ts`): written after seeing what was missed, so they are not in the numbers above; no wrong mark in any of the sets. The rules turned off were chosen on the same documents, so expect a little more noise elsewhere.
- Set aside: his model (his word); the word counts (space, wrong marks).
- Still missed: agreement across a phrase ("The results of the test shows"), a missing word ("He is going the store"), wrong tense for the day. Not compared with Grammarly itself.
- Not checked: Windows (fetching Java, unpacking with its tar). Checked: `canvas-full-grammar-probe`, `fullGrammarChecker.test`.

**Grammar checking taken out (2026-12-30).** His words: "this was a stupid feature. if it is so faulty, then I do not want it." Harper, LanguageTool, the marks, the card, the setting and its line in Settings are gone; `harper.js` is no longer a package of the app. Not to be proposed again: any checker that misses a third of plain mistakes. What was measured is above, for whoever asks. Staying: the dictionary (its "receive?" hint now reads a short list of often misspelled words), word endings, the rest of a sentence on Ctrl+Space, and the browser's own red spelling marks.

