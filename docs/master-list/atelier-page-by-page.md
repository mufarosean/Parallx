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

## Clip editor (built 2026-12-31)

His words: "Draw Clip Editor", then "sure build, where is the preset for look? Is tehre
a way to take saved presents form image editor and have the mm avialbel? Currenlty we ar
elocked into a fixed set".

- **Saved looks:** the presets saved in the image editor stand first on Look, under
  Yours, in the preview and in the exported file. Their light and colour come along;
  clarity, texture, dehaze, sharpening, noise, grain and vignette do not (a clip's look
  is a table of colours). How: `docs/CLIPS.md`.
- **Mended with it:** the crop darkened its own part too; looks that work in RGB
  exported with greens and yellows shifted; Max size showed for MP4, where it does
  nothing; the keys went dead after closing a preview or a finished export's note.
- **Checks:** `tests/probes/atelier-clip-probe.mjs` (new), `moClipLooks.test.ts` (new),
  `moClipGraph.test.ts` (three added, one longer). `ui-screenshot-probe.mjs` reads the panels by
  their name and no longer the headings and the readout, which are gone.

The drawing:

Mock-up: https://claude.ai/artifact/NkH8WysJpEPrMLq9PmxWLv

- **The timeline shows the lanes in use:** Video, Audio when there is sound,
  Motion, Blur and Text once they hold something. The video takes the room.
- **Each thing once:** Split and Dead Air on the timeline only; In and Out are
  buttons under the video and fields in Trim, without the Set buttons; adding a
  blur or a text is Add in its panel, not also over the video; the shapes of the
  crop are six equal buttons in the panel, not also a menu and a bar over the
  video. The zoom is its slider and Fit.
- **Trim:** the parts first, whole times on each, speed and remove on the one in
  use; then In, Out and Length of that part; then the clip's speed and Reverse.
- **Blur and Text:** the list, then the chosen one's settings.
- **Export** is one word. Format, size and the rest are behind its arrow, with
  the eight places as equal buttons; Encoding (max size, mode, quality, graphics
  card) is folded; the second Export button in there goes. Queue there adds the
  clip.
- **Queue** shows in the top bar once something is in it, with its count;
  otherwise it is in the menu, with Save as Preset… and Keyboard Shortcuts.
- **The crop and blur frames** show their handles on their own tab only; on the
  others the crop shows as the finished picture.
- **Shorter:** Cut Dead Air is Dead Air, Split at Playhead is Split, Preview
  Render is Preview, Add Keyframe is Keyframe, Reset to Full Frame is Reset,
  Auto-Track and Point Track are Auto and Point under Follow.
- **Goes:** every explaining sentence, the status line of the timeline, the
  headings that repeat the tab with their summary, the length and the size where
  they are said again (the name's tooltip has the size and frame rate).
- Preview Crop has no place in the drawing: on the other tabs the crop is
  shown finished, and follows a moving crop while it plays.
- Rests on his rules and on Tag Review and the image editor as he approved them;
  a search of help pages (Premiere Elements, Pinnacle) says only that Split sits
  by the playhead or on the timeline's bar.
- Found: with Crop on, the whole video is darkened, the part that is kept too.
  Mended with the build.
- Not drawn, and left as they were but for their sentences: a GIF's frames, the
  queue with clips in it, a clip project's list.

## Duplicates (built 2026-12-31: "Draw Duplicates", "Build with Tags Moved")

- **Keep** hands on what the removed ones carry before they go: tags, albums (not a
  folder's own), favourite, and a colour label or notes where the kept one has none;
  painting plans and practice of the removed photo follow it too.
- **Exact finds every copy.** The scan writes down the copies it used to pass over
  (`mo_file_copies`, migration 033); the library still shows the picture once. Keeping
  a copy moves the library's photo to that file. An unchanged copy is not read again.
- **Look-alike groups the right photos.** The fingerprint's pixels were read as text, so
  every bright one was the same, and the number was rounded. Each photo is read once
  more, the first time Look-alike opens. The same fingerprint serves Select Similar
  Photos and the similar photos beside a photo. It also failed in a library with no
  thumbnail folder.
- **Checks:** `tests/probes/atelier-duplicates-probe.mjs` (new, on files the app scans),
  `moDuplicates.test.ts` (ten added).
- **Before anything goes, the disk is asked:** the file kept is there, no other is that
  same file by another path, and in Exact each has its very bytes. One removed to Trash
  comes back with Restore, a copy too.
- Not added: marking a group as not duplicates. He was asked and has not said.

The drawing:

Mock-up: https://claude.ai/artifact/TM4aRcd5e2Ph1iiPk34479

- **Exact:** the picture once, and beside it each place it lies in: name, folder.
- **Look-alike:** the photos side by side, 200 px high; under each only what
  differs in the group (size in pixels, file size, folder). Its name on pointing.
- **Keep** only on the photo in use (chosen, pointed at, with the keys, or touch);
  it asks as Delete does today. Double-click or Enter opens; a right-click is the
  library's own menu, so one of three can go and two stay.
- Exact and Look-alike are a switch beside the title. While photos are read: how
  far, and Stop, beside it.
- **Goes:** both sentences, the count of groups, the boxes and their headings, the
  whole path (on pointing), the open button and "Keep Only This…" on every row.
- Rests on Immich's duplicates screen, read from its source on 2026-12-31
  (`DuplicateAsset.svelte`, `duplicates-utility.md`): large photos side by side, the
  photo itself is what is picked, only facts that differ. Apple's, Google's and
  digiKam's help could not be opened from here.

## Painting Plans (built 2026-12-31: "Draw Painting Plans", "Build with Add")

- **Checks:** `tests/probes/atelier-plans-probe.mjs` (new: the list, the five steps,
  Export’s files read back, Add…, the strip), `moPlanTitles.test.ts` (new).
  `getting-around-atelier` opens My Paints from the palette’s ⋯. The keyboard audit's seeds open Masks and
  My Paints where they are now, and open Presets and New Plan too.
- A plan made before today loses ".jpg" from its name (migration 034). The grid tick is
  remembered; it starts on. Print follows it (it always had the grid).

The drawing:

Mock-up: https://claude.ai/artifact/Dm3xEdgH7HkSEiW9KYypoc

The five steps and their tools stay as he approved them in October
(`docs/PAINTING_PLANS_FLOW.md`); only what is said twice or explained goes.

- **The list:** a picture, its name and canvas size. Open Board, Rename… and
  Delete… are in the ⋯ of the plan in use, and on a right-click. New Plan… opens a
  dialog of photos; it used to push the plans down the page.
- **Sliders** are one line (name, slider, value), as in Photo and the image editor.
- **Photo** has the image editor's tabs, with Presets first.
- **Values:** the Light and Shadow list shows only while Light and shadow only is on.
- **Colour:** My Paints… and Pin to Board are in the palette's ⋯.
- **Transfer:** its three export buttons go; they are Export's.
- **Export** is With Grid (a tick), Save to Library, Export…, Print…: four rows for six.
- **Variations:** the strip shows once there is one; before that, a Variation button
  in the picture's corner, with Start Over in its ⋯. The picture takes the room.
- **100% and Fit** show only while the picture is zoomed.
- **Goes:** every explaining sentence (into tooltips where it is needed), headings that
  repeat what is under them, the canvas size in the bar, ".jpg" in a plan's name; on
  the list, the date, "0 variations" and the colour dots.
- **Add…** under Process picks progress photos here; Add To Plan on a photo still works.
- Not drawn, and to be left but for their sentences: the board, My Paints, a palette
  row opened, Masks, Remove and Enhance.
- Rests on his rules and the image and clip editors as he approved them; no other
  product was read for this one.

## Clip editor, second round (asked 2027-01-02)

His words: "I want yout o demo it, find things that are incositent, or that do
not make intuitive sense to user ... I think it has a lit of potential thatw e
have not tappe dinto yet. What new features can we add to it ... if I take a
clip and want to save a aprt of it as gif and chage the rpeset to somehtign
esle, what it looks like in viewport is not what the finale xport looks like
... when it come to slowing down the clip, the options are limited and I have
to click fit to get .75% ... a lack of flow in the process." Then: "Fix Then
Draw".

- **Found, by running it and reading its files back.** The built-in looks were
  two recipes (a CSS filter on the stage, an ffmpeg chain in the file): Teal &
  Orange, Vintage and Cinematic differed by as much as the look itself changes
  the picture, in MP4 and GIF alike. One frame left out of a GIF took it from
  180 frames to 30 (the strip is always 30 parts, and the export used only
  those) and ignored the speed. 0.75× sat behind Fit…; segments had no 0.75×.
  The length beside Export ignored the speed. Closing the tab lost the edit.
  Save Frame had only the crop. Preview, which covers crop, blur and text too,
  was in Look.
- **Fixed (2027-01-02).** The looks are the image editor's presets of the same
  names, through the one table that saved presets use. Frames left out or held
  are cuts of the clip, at the full frame rate, speed, blur and all, and they
  are kept and undone like any edit. 0.75× is a quick speed; segments have the
  same speeds. The length counts the speed. A video's edit stays (migration
  035); Start Over in ⋯ clears it. Save Frame is the picture on the stage.
  Preview is beside Queue, under Export. `docs/CLIPS.md` has how each works.
  Keeping a quick clip's edit reverses a choice of 2026-10-01 in that file
  ("quick clips do not"), which was a session's, not his.
- **One review** found twelve faults in the first build of this (an unedited
  second tab wiped the kept edit; single short parts lost frames; text moved;
  a JPEG of HD video shifted its greens, which Save Frame always did); all fixed.
- **Checks:** `atelier-clip-true-probe.mjs` and `moClipEdits.test.ts` are new.
  Changed with the requirement: `moClipGraph.test.ts` and `clip-graph-probe`
  held the ffmpeg chains of the looks, which are gone (they now hold that the
  two editors' looks are the same ones, and that a table does what it says);
  `atelier-clip-probe` has Start Over in ⋯ and Preview under Export.
- **The flow, built 2027-01-02** ("Yes, lets do it", on
  https://claude.ai/artifact/JCqAWs7qZkK8aN3xymNz97): one speed control, Ease in
  and out, Look with Adjust and Save Preset…, one Export panel, size in pixels.
  Beside the drawing: Reverse says Reverse clip while there are parts, and a
  part's menu has Use This Speed for All (one speed used to multiply them all).
- **The timeline, tested as he asked** ("run a full test of the timeline ... as
  you start selecting different parts to split, changing speed, the logic starts
  to fall through ... if you clip and then try to drag to increase length of
  clip, some weird stuff happens"). Found in the app before the fix: a part made
  longer played the next one's start twice; Undo went back part of a drag; the
  next drag took the wrong part's edge; I could leave a part with nothing; a
  part's speed became every part's; an edge stuck to where it had just been; a
  press in a gap brought it back; keys went dead after a field. All fixed; the
  rules are in `docs/CLIPS.md`, The kept parts. One review found 16 more in the
  new build (play jumped to the chosen part, Delete on a row took two), fixed,
  each with a check where the app could show it.
- **Checks:** `atelier-timeline-probe.mjs` and `moClipParts.test.ts` are new.
  Changed because the page changed: `atelier-clip-probe`,
  `atelier-clip-true-probe` and `ui-screenshot-probe` use the one Export button,
  the typed speed and the gap's label; `moClipGraph.test.ts` and
  `clip-graph-probe` load the parts' module, and ask Split of it.
- **Clip tabs, fixed 2027-01-02** ("yes, fix the clip tabs"). A video has one
  tab; opened again it is that one, and In and Out marked in the player go on it
  as a step Undo takes back. The next start has the tab with its edit, not
  playing; a video that is gone says so. A recording not yet saved still goes
  with the app. `atelier-clip-tabs-probe.mjs` (new) starts the app twice;
  `atelier-clip-true-probe` no longer opens a second tab, since there is none.
- **Presets, built 2027-01-02** ("fix save as preset, so number 3 and number 1.
  number 4 too"). In the image editor Save Preset… is a named button under both
  Presets and Edit, and each of his own presets has a ⋯ (Rename, Update With
  This Edit, Delete). What the clip queue saves is called a queue: Save Queue….
  A preset's clarity, sharpening, grain, vignette and the rest now show on
  clips and go in the file, drawn by the stage's own engine (`docs/CLIPS.md`).
  One review found eight faults in the first build (a frame said twice every 24
  on a clip with sound, a folder with % in its name), all fixed.
  `atelier-clip-effects-probe.mjs` and `moClipFrames.test.ts` are new; `atelier-editor-probe` uses the
  named button, `atelier-clip-probe` the queue's new name, and two tests of
  which sliders a clip leaves out now hold that it draws them.
- Cutting by words: "no need to do cut by words" (2027-01-02). Offered, not
  agreed: finding a moment by describing it. Slow motion with drawn-in
  frames stays out ("nope, all are bad", 2026-12-25).

## Practice and Colour Study: left as they are

His words, 2026-12-31, asked which of the two to draw next: "you can leave
those two as is". So every page here is done; nothing is owed.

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

## Image editor (drawn and built 2026-12-31: "Draw Image Editor", "build it")

Mock-up: https://claude.ai/artifact/M9LCHxUEA5rtd7avDaofRW

- **Save** is one button. The arrow beside it picks Copy or Original (and
  16-Bit TIFF for a photo that has the depth) and is remembered; Ctrl+S saves
  that way. Original asks "Replace <name>?": Cancel, Replace. Several photos:
  "Save 3 photos", a Copies / Originals switch, Cancel, Save. Remove From Other
  Photos has the same switch, and the buttons Find and Remove.
- **Presets is the first tab.** Drawn closed behind an icon, where he did not
  find it ("what happened to presets"); the tab was the proposal when he said
  build it. The photo is larger; the panel is 36 px wider for seven names.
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
  phrases are in a small menu. A full graphics card gets one button, Make Room.
  Three results, as before (the drawing had four). What the model's check said
  of a result is its tooltip.
- **Moved:** the photo's dimensions, size and camera settings are the tooltip of
  its name.
- **Goes:** "Edited", "No clipping", "8 of 10", every
  explaining sentence, the words Hold and Split (icons with tooltips), what a
  Generate instruction was turned into for the model.
- Rests on his rules and on search extracts of Adobe's and Apple's help:
  Lightroom shows and hides the histogram from the Edit panel's menu; Photos
  on the Mac ends an edit with one word. The pages were not opened. Presets
  starting closed, and the Copy / Original choice, are judgement.
- Found: with two marks removed, their hide and undo buttons are declared
  under one id, which is an error in the console. Mended.
- The sections, masks and light panel are shared with a painting plan's Photo
  step, so that step has them too.
- Checked, hidden: `atelier-editor-probe`, new, 38 checks (both ways of saving
  read back from disk, presets, histogram, crop, masks, several photos, narrow);
  the keyboard audit on the editor, its masks and Generate, and the plan's Photo
  step (all 0); the unit suite; Remove, Enhance and Generate with stand-in
  results. Not seen: those three with his models and card.
- Checks changed: `generate-tab-probe` and `bulk-remove-probe` look for the new
  words (as many checks as before; neither can run in the cloud). In the first,
  the check that the rewritten instruction is shown now holds that it is not.
- One review of the change found six faults, all mended: a TIFF chosen for good
  dropped an enlargement (it is a copy then); Save did not wait for a raw's
  depth; the next photo showed the last one's preset pictures; the + of
  Presets stayed off after an edit; the keys were lost after undoing a
  removal; the clipping marks could stay on the photo with no switch.
- `mo-delete-probe` presses the new Save. Its preview check is flaky.
- `image-editor-probe` is out of date since the October redesign: it looks for
  buttons that have not existed since. Not repaired; its arithmetic (each slider
  against the saved file) is worth bringing back.

## Queue, GIF frames, film (drawn and built 2027-01-02: "Sure go ahead", "yeah build")

Mock-up: https://claude.ai/artifact/8UnhgiSUC1JCdJ5mcHtTm8

- Built as drawn (`docs/CLIPS.md` has how each works). Gone: the dialog that
  asked for milliseconds, "30 parts, 0.07 s each", the crosses; "Clip 1", the
  count beside Queue and in Export All, "None yet", the boxes; the project's
  line of counts, a video's length in the list, the film's numbers and its row
  of settings, which are in Export.
- Put right on the way: the film's rows were laid out by Colour Study's sheet;
  the timeline could not zoom past 120 px a second; the queue's list showed
  three clips and scrolled; Runs for did not follow In and Out; queueing a clip
  took the playhead away for a moment; with two clips open, pressing a
  switch's word turned the other one's.
- One review found eleven faults in the first build (undo by the keys worked
  once; frames of an old range after another format), all fixed.
- `atelier-clip-film-probe.mjs` and `moClipStrip.test.ts` are new, and the
  accessibility audit opens a GIF's frames and a film. `atelier-timeline-probe`
  reads a frame's time from its field, where a line said it; the project scene
  of `ui-screenshot-probe` presses Export twice, for its panel.
