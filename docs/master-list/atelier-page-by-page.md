# Atelier, page by page (asked 2026-12-31)

His words: "generally atelier is in good shape it is the seocdnay pages that
need work. Like the video editor, image ediotr, auto tagging, etc. Therese
pages do not get looked at as much". The library stays as it is. Each page is
drawn first and built when he says so, by the rules of
[Study's clutter](study.md) and CLAUDE.md.

Looked at in the real app, hidden, sample photos and videos. Not seen:
Enhance and Generate at work (his graphics card), Remove with its model, and
Remove From Other Photos.

- **Clip editor:** Split, Cut Dead Air, In and Out are each there twice; the
  clip's length up to six times; sentences on most panels; empty lanes.
- **Image editor:** an eye and a reset on every section with nothing changed;
  the zoom twice; the histogram in every tool; presets, filmstrip and panel
  all open at once.
- **Duplicates:** the same button and the whole path on every row; two
  sentences; boxes.
- **Practice, Painting Plans, Colour Study:** a sentence under each title,
  "Not drawn yet" under every picture, hints under most of a plan's controls.

## Tag Review (drawn and built 2026-12-31: "Draw Tag Review", "Build Tag Review")

Mock-up: https://claude.ai/artifact/Mbqd1y5D3inxjyAMQYcpQk

- A row is the photo and its tags. Skip and Approve, Add tag and the × on a
  tag show on the row in use (chosen, pointed at, or with the keys on it).
- Gone: the file's name (it shows on pointing at the photo, and a screen
  reader hears it), the line of four counts (the sidebar has the count, each
  row says its own state), the model's name during a run, the words Has,
  Replaces and Retag, the sentence on a photo with no match, the sentence on
  the empty page, the example in the rules' field.
- A tag shows its own name; its path only when it sits under more than one
  parent, where the path says which is meant. The path stays on pointing at it.
- Tags the photo has are plain words before the suggestions; on a retag they
  are struck through.
- In the page's menu: Tagging Rules… (a dialog with Save, where it saved as he
  typed) and Detail Crops. A row's right-click: Approve or Retry, Skip, View
  Full Size.
- During a run: "Tagging 5 of 12", the bar, and Stop. Resume when photos wait.
- Rests on his rules, on Study's pages as he approved them, and on search
  extracts of digiKam's manual (Confirm shows when an unconfirmed face is
  pointed at); the page itself was not opened.
- Built in `ext/media-organizer/tag-review.js`, out of `main.js`; every action
  is a command.
- Not as drawn: the × has its room in a tag at rest, so pointing at a row
  moves nothing. The buttons had icons for an hour, for a rule he never made
  (below); they are plain words again, as drawn.
- After Approve or Skip the next row is in use, with the keys on its Approve;
  after a tag is added the keys stay in the field.
- Found and fixed: the list under Add tag was not said to a screen reader.
- Checked, hidden: the page 24 checks, parents of an approved tag, Atelier's
  places 114, the keyboard audit on Tag Review (all 0, touch and light
  included), the whole unit suite. A run with a real model was not seen: the
  cloud has none.
- Checks changed: `tag-review-probe` only printed what it saw; it now checks
  the page. It and `mo-parent-tags-probe` find a row by its photo's title (the
  name is off the page) and make a picture when his own is not on the
  computer. No check was removed.

## Buttons that say a phrase (his rule, 2026-12-31)

His words, of the icons put on Tag Review's buttons: "I never made a rule
about buttons with words, the rule is that we can't just have an action we
want to perform, write it in a sentence or phrase and then slap a button on it
and call it a button. This is an issue with the buttons for save over original
in editor, the answer isn't to just slap an icon on it, the fucking answer is
to find smarter ways to condense those kinds of buttons."

- For the image editor's drawing: one button, Save. How it saves (Copy or
  Original) is a switch, not two buttons; the question over an original names
  the photo in its title, and its buttons are Cancel and Replace. The same for
  several photos at once and for Remove From Other Photos ("Remove And Save
  Over 4 Originals"). Proposed, not agreed.

## Image editor (drawn 2026-12-31, "Draw Image Editor"; his word owed)

Mock-up: https://claude.ai/artifact/M9LCHxUEA5rtd7avDaofRW

- **Save** is one button. The arrow beside it picks Copy or Original (and
  16-Bit TIFF for a photo that has the depth) and is remembered; Ctrl+S saves
  that way. Original asks "Replace <name>?": Cancel, Replace. Several photos:
  "Save 3 photos", a Copies / Originals switch, Cancel, Save. Remove From Other
  Photos gets the same switch and the button Remove (not drawn).
- **The photo is larger:** Presets starts closed and opens from its button.
- **Each fact once:** the zoom is on the photo only; a section's eye and reset
  show only once it has a change; the clipping marks only when something clips.
- **The histogram** is in Edit and Masks, and Show Histogram is in the menu.
- **Crop:** the shapes are eight equal buttons; straightening is the dial under
  the photo only; Swap Orientation joins the turns.
- **Masks:** What The Mask Covers is Covers, Edit Inside Mask 1 is Edit.
- **Remove:** a mark is its picture and place; hide and undo on the row in use;
  Other Photos… appears once a mark is removed.
- **Enhance:** size, result, time, Preview. Removing the engine goes to the
  editor's menu (while in Enhance).
- **Generate:** the three numbered steps go: Brush, Subject or Whole, what
  should change, Generate, the results, More and Keep. The four starting
  phrases are in a small menu. A full graphics card gets one button, Make Room
  (not drawn).
- **Goes:** the photo's size and dimensions beside its name (Crop shows them),
  the camera line under the histogram, "Edited", "No clipping", "8 of 10", every
  explaining sentence, the words Hold and Split (icons with tooltips), what a
  Generate instruction was turned into for the model.
- Rests on his rules and on search extracts of Adobe's and Apple's help:
  Lightroom shows and hides the histogram from the Edit panel's menu; Photos
  on the Mac ends an edit with one word. The pages were not opened. Presets
  starting closed, and the Copy / Original choice, are judgement.
- Found: with two marks removed, their hide and undo buttons are declared
  under one id, which is an error in the console. To mend with the build.
