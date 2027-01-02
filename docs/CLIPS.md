# Clips: the recorder and the clip editor

Media Organizer's clip feature stored, tagged and trimmed well, but a take was one
continuous range, three of the soft looks did nothing, the recorder could not be
moved or paused, and there was no way to hide, label or finish a clip. This is the
program that turned a trimmer into a small editor and the recorder into a camera.

## What a user gets

**Recording**
- Recording starts the instant you press Record. An optional countdown (3, 5 or 10 s)
  inside the frame is there for anyone who wants time to switch windows first.
- Pause and resume. A pause is a marker: the take keeps running so audio and video
  stay aligned, and the paused stretches open in the editor already cut out. Deleting
  a cut brings the footage back.
- App-wide hotkeys while the frame is open: Ctrl+Alt+R starts and stops, Ctrl+Alt+P
  pauses. They work from whatever app is being recorded.
- Follow the box (setting): drag the frame around while recording and the clip
  follows it like a camera. The whole display is captured; the editor opens already
  cropped to the path you made, with keyframes you can correct.
- Hide the cursor (setting) for clean product clips. The cursor path is still
  tracked so Smart Zoom still works.
- Audio: off, system, microphone, or both mixed into one track.
- Real timestamps. The capture keeps every frame at its wall-clock instant and the
  file carries its own start time, so a take always plays at real speed, short takes
  included, audio lines up from the file rather than a guess, finalize is a plain
  copy, and files are smaller (no duplicated frames).

**Editing**
- Segments: several In/Out ranges export as one clip, in list order, with reorder
  and remove. Cut Dead Air finds where the picture froze and the sound went quiet
  inside the range and keeps the rest.
- Blur or pixelate regions, drawn on the video, limited in time. Blur | Pixelate and
  Box | Rounded | Oval are visible buttons on each region; rounded and oval regions
  have a feathered edge, in the preview and in the export. Each region has a Track
  switch: on, the box follows what is under it through the clip (the existing
  tracker); off, it stays still. The preview shows a real blur or a real mosaic.
  The active region carries a selection frame with eight handles (corners and
  edges) on its bounding box, the shape drawn inside it; any region moves by
  dragging its box.
- Text: title cards, lower thirds and captions with a style, a time window and a
  colour, previewed on the video and burned in on export.
- Audio finish: fade in, fade out, loudness normalise, denoise.
- End card: a title and a line on a plain background for a few seconds.
- Smart Zoom: from a screen recording's cursor path, a camera that zooms to where
  you dwelt and pans between dwells.
- Preview (under Export, beside Queue): three real seconds through ffmpeg, so the look, blur and text you
  see are the ones you get.
- Destination presets (Slack, GitHub, Twitter/X, Discord, Email, Custom) set format,
  size and fps in one click. After an export: Reveal and Copy Path.
- The Pastel, Fade and Vintage looks now change the picture. They were lifting the
  input floor (crushing blacks) instead of the output floor.

## The editor's layout (redesign 2026-10-01; decluttered 2026-12-31)

The editor is a page, not a dialog in a tab. It opens on the whole video. The
drawing and his words: `docs/master-list/atelier-page-by-page.md`.

- **Toolbar**: the name (its tooltip has size, frame rate and length); Undo and Redo
  (Ctrl+Z, Ctrl+Shift+Z: every settled edit is a snapshot); Queue with its count once a
  clip waits; ⋯ (Queue, Start Over, Save Queue…, Keyboard Shortcuts); Export and its arrow. While
  a clip renders, Export is Cancel with the progress.
- **Stage**: the video alone. The crop's frame, handles and size show on the Crop tab;
  on the others the crop is the finished picture, the rest dark, and it moves with its
  keys. The same for a blur's box and the Blur tab. Text and blur boxes are objects:
  click selects (and opens their tab), drag moves. While cropping with keys a chip says
  which key the playhead is on.
- **Transport**: Set In, frame back, play, frame forward, Set Out, timecode, loop (on:
  wraps; off: stops at Out), mute, Save Frame (the frame under the playhead as a photo,
  cropped when the crop is on).
- **Inspector**, six tabs with an in-use dot:
  - *Trim*: the segments, once there are any (drag the grip to reorder, Delete removes;
    speed and × on the row in use, a speed that is not 1× always); In, Out and Length
    (of the selected segment); Speed and how
    long it runs for, Ease in and out (a part beside another speed), Reverse.
  - *Crop*: its switch, six shapes, Reset; Motion (Keyframe K, Clear once there are any);
    Follow (Auto; Point, then Track); Smart Zoom (screen recordings only).
  - *Look*: Yours (the image editor's presets, below) and the editor's own looks, each a
    swatch of the current frame.
  - *Blur* and *Text*: the list, each row with its ⋯ (Duplicate, Remove), Add, then the
    chosen one's settings.
  - *Audio*: fade in and out, Even out volume, Reduce noise; Finish; End card.
- **Timeline**, only the lanes in use: ruler, Video (thumbnails; what exports is bright; segments are blocks
  that trim from their ends and slide; cuts are hatched, labelled Cut or Paused, and
  come back on a click), Audio (a peak envelope, when there is sound), Motion (keys, the glide between
  them, zoom stretches in amber), Blur and Text (bars that drag in time). Snap (on by
  default) settles drags on the playhead, In/Out, edges and keys. Zoom by slider
  or Ctrl+scroll. Split (S) and Dead Air are on its bar, with what just happened for a
  few seconds. For a GIF the video lane shows the frames over the range,
  none narrower than 44 px, and the timeline zooms to them (`clip-strip.js`). A press
  or the arrow keys choose one, Shift more; the Trim tab then says how long each shows
  and whether it is left out, and Delete leaves out or brings back.
- **Export menu**: length and estimated size; the eight places (Slack, GitHub, X,
  Discord, Email, Messages, Chat GIF, Custom); Format, Frame rate, Size, Mute, Name;
  Encoding, folded (GIF: loop, dither with Sierra, Max size, the frames and Reverse;
  MP4/WebM: quality or target size, GPU); Queue (Q).
- **Queue panel**: clips with a picture, their name (their times, when they have none), their
  times, format and look, and a ⋯ menu (Edit, Rename, Format, Duplicate, Move, Remove); Update Clip while editing one; Export
  All.
- **Narrow panes**: below 900 px the inspector is a sheet over the timeline, opened
  from the tabs as icons under the transport; below 640 px the timeline keeps Video
  and Audio, with crop keys, blur and text as marks on the video lane.
- **?** opens the keyboard sheet.

### Looks (one sum for the stage and the file, 2027-01-02)

Every look is an image editor look: the presets saved there come first, under Yours,
then the image editor's own by the same names (`MO_CLIP_FILTERS` has the names,
`MO_EDIT_PRESETS` what each does). `clip-looks.js` runs a lattice of colours (52 to a
side) through the image editor's own engine and writes the answers as a `.cube` file,
which ffmpeg's `lut3d` reads at export; the file goes when the export ends
(`moWithClipLook`). The player shows each frame through the same engine, so the two
agree (checked on exported MP4s and GIFs). Until then the built-in looks were a CSS
filter on the stage and an ffmpeg chain in the file, and differed by about as much as
the look changes the picture. The clip keeps a saved look itself: changing or deleting
the preset leaves a clip, a queued clip and a project as they were.

A table maps a colour to a colour, so clarity, texture, dehaze, sharpening, noise, grain
and a vignette have no place in one. An export with any of them (`moClipNeedsFrames`)
assembles the film first, then puts every frame through the engine that draws the stage
(`clip-frames.js`), 12 at a time: ffmpeg writes the frames as pictures, the engine draws
them, ffmpeg keeps them as a part. It is slower: about 45 ms a frame at 720p for the
files alone, and the drawing on top. The neighbourhood controls are as wide as on the
stage whatever the file's size (`reach`), a vignette is the crop's, grain is new in every
frame, and Before and After and the end card are laid on the drawn film, as they are.

The table is read in RGB, with the matrix the player reads (`moShownMatrix`), and marks
the file BT.709. ffmpeg on its own came back as BT.601, unmarked: greens and yellows
shifted. Its quick conversion also rounds a level or two dark each way, so every look and
Save Frame uses its exact one (`MO_EXACT`).

### The kept parts (2027-01-02, `clip-parts.js`)

Split and Dead Air make parts. One rule holds whatever is dragged, typed or pressed: no
moment of the video is in two parts. Until then a part could be dragged over the next
one and played twice, In and Out doubled as the chosen part's edges (rounded each time),
and a part's speed was multiplied by the clip's.

- The editor changes parts only through `setParts`, from the pure functions of
  `clip-parts.js`. A drag is worked out from where it began, and is one step for Undo.
- An edge pulled out of a part takes back what was cut, as far as the next part; where
  the two touch, the cut between them moves. Where two touch, the edge is the chosen one's.
- In and Out (I, O) act on the part under the playhead; in a gap, on the part beside it.
- A press in a gap moves the playhead. Its label, or Bring Back on its menu, brings it back.
- Speed is the chosen part's, or the clip's while it is one range (0.1× to 1000×; the
  slider goes to 64×). Runs for is the length that gives; typed, it sets the speed. A
  part's menu has Use This Speed for All. Sound follows up to 4×.
- Ease in and out: over a third of the part, or a second of video at most, its speed goes
  from the one before it and to the one after (`moPartPace`, the same sum for playing,
  lengths and ffmpeg).
- Text belongs to a moment of the video: what is cut or slowed before it moves its time.

Look has Presets and Adjust: the image editor's Light, Tone Curve, Colour, Colour Mixer
and Colour Grading (`moEditPanelKit`, `tableOnly`). Save Preset… keeps it for photos too.
Export is one button that opens one panel, where the file is made; Export All is the
Queue's. Size is in pixels.

### A GIF's frames, and the kept edit (2027-01-02, `clip-edits.js`)

The strip shows a GIF's range as 30 equal parts, or one for each frame when it has
fewer. Parts left out or held are taken from the finished picture (`moFrameVf`), by
whole frames: the rest keeps its frame rate, the text its moment, and speed, blur and
the finish hold.

A video's edit and its queued clips are kept in `mo_clip_edits`, by the video's path
and size, and it opens as it was left; the file is never changed. A rename takes the
edit along, and another file at the path starts anew. A tab where nothing was done
saves nothing. In and Out marked in the player come on top of the kept edit, as a step
Undo takes back. A video has one tab (`clip-video:` and its path):
opened again it is that tab, and the next start has it with its edit, not playing
(`moRenderVideoClip`). ⋯ has Start Over (Undo brings the edit back). A recording not
yet saved keeps nothing.

Text on the video exports where it is drawn: `moCaptionLayout` places each line (the
export draws one drawtext per line) and the preview uses the same layout; a dragged
text carries its centre (`cx`, `cy`).

Also changed: the player's Capture Frame saves the frame at once (a JPEG next to the
video, added to the library, with Reveal); the old Capture Frame dialog (its own
preview and crop box) is gone, since the editor's Save Frame does the cropped,
choose-where version. Fixed on the way: a single export ignored Fit To Length; the
Smart Zoom hint showed without a cursor path; one remaining segment exported the stale
In/Out instead of itself (a lone segment now folds back into the range).

## The video player (redesign 2026-10-02)

Watching a video, before any editing, uses one player in two places: a video's
page and the library viewer (View Full Size). It is
option B of `docs/mockups/atelier-video-player.html`, the clip editor's transport
brought to the page.

- **The stage** holds the picture alone; nothing floats over it. Click plays or
  pauses, double-click is fullscreen.
- **The filmstrip is the scrubber**: frames across the whole video, the playhead,
  the marked range in the accent colour, and a frame preview with its time on hover.
  Click or drag to seek.
- **One row of controls that never hides**: Play, back and forward 5 seconds,
  previous and next frame, the time in hundredths, In and Out (named, with their
  times, and a × to clear them), Loop (between the marks, or the whole video),
  Save Frame, Set Cover, speed (0.25× to 16×), volume and fullscreen. Under about
  940 px the labelled buttons fold to icons, and a narrower row wraps rather than
  cutting anything off.
- **Edit Clip** opens the clip editor on the video with the marks as its In and Out
  (the whole video when none are set). On the page it sits in the header where Edit
  Image is on a photo; in the viewer it is in the bottom bar, in place of Upscale.
  The page header shows the name once, with size and length beside it.
- **Keys**: Space or K play, J and L 5 seconds, comma and period one frame, [ and ]
  mark In and Out, M mutes. On the page the arrows seek, F is fullscreen and the
  digits jump to tenths; in the viewer the arrows still move between items, F still
  favourites and the digits still set colour labels.
- **Fullscreen**: the same dock floats over the foot of the picture in the viewer's
  colours and hides after a moment of stillness while playing.
- The stage stays dark in both modes; the dock follows the theme on the page and
  takes the viewer's colours in the viewer.

`buildVideoPlayer(container, path, ctx, { mode, autoplay })` returns
`{ video, getMarks(), handleKey(e), dispose() }`; the page disposes it on close and
reload, the viewer on every move and on close. The probe scene `moart` drives both.

## How it fits together

Everything beyond one plain range is ASSEMBLED first: the kept segments, each with
its own crop keys, blur regions and look, are cut together (plus the end card) into
one near-lossless temp file, and that temp goes through the unchanged single-range
exporter. So mp4/webm/gif, target size and hardware encoders keep
working without a second code path. Captions and the audio finish are applied in
that final pass because they live on the output timeline.

The pure builders (filter graphs, escaping, dead-air parsing, zoom keys, follow
keys) sit between `@mo-pure-begin` and `@mo-pure-end` in the extension and are
extracted verbatim by the unit test and by the ffmpeg probe.

## Verification

| Check | Command | Result |
| --- | --- | --- |
| Pure clip math | `npx vitest run tests/unit/moClipGraph.test.ts` | 28 pass (timecode, split, captions per line and placed, project "edited" check, sequence order, clip length, join graph, speed-aware time mapping, split keeps speed, atempo steps) |
| Timelapse in the editor | `node tests/probes/ui-screenshot-probe.mjs <out> timelapse` | three segments, the middle at 4× (row 0:00.75, block "2 · 4×", readout "Clip 0:06.75 · then 0:03.50 of finish"); hold 1.5 s and before and after 2 s; a real export is 10.27 s for 10.25 s wanted, with sound; frames from the hold and the before and after checked by eye |
| Real ffmpeg graphs | `node tests/probes/clip-graph-probe.mjs` | 28/28 (incl. segments at 1×, 2×, 8× and 32× with crop, blur, a 1.5 s hold, before and after and an end card: length exact, sound throughout, held frames identical (PSNR 70 dB); before and after on a tall picture; and a sequence of 640×360 sound, 360×640 silent and 1280×720 60 fps parts: even size, sound throughout, length = sum) |
| Editor on screen | `node tests/probes/ui-screenshot-probe.mjs <out> clip` | split, cut, bring back, undo; blur, follow, pixelate; text dragged; a real MP4 export and a cancelled one (partial file removed); narrow sheet and tiny pane; 20 shots reviewed |
| The editor as drawn, and saved looks | `npm run probes -- atelier-clip` | lanes in use, panels, crop brightness inside and outside, blur and text rows by keys, a saved look on the stage and in the exported file, a deleted preset |
| A GIF's frames, the queue, a film | `npm run probes -- atelier-clip-film` | frames chosen, held, left out, undone, and the GIF's length; clips by name; the film in order, made at 1080p with the page left and come back to, and cancelled |
| Looks drawn frame by frame | `npm run probes -- atelier-clip-effects` | stage against file, whole, cropped and at half the size; grain, a GIF, the end card, Cancel |
| The timeline, worked by hand | `npm run probes -- atelier-timeline` | edges over each other and back, gaps, I and O, speeds, ease, order, playing, text, undo, then random steps; each export read back frame by frame (`SEED`, `STEPS`) |
| One tab a video | `npm run probes -- atelier-clip-tabs` | opened twice, In and Out from the player, the app started again, a video that is gone |
| What is seen is what is saved | `npm run probes -- atelier-clip-true` | every look on the stage, and in GIFs; a GIF with a part left out; speed and length; Save Frame with look and blur; an edit kept, Start Over |
| Clip projects | `node tests/probes/ui-screenshot-probe.mjs <out> project` | a project from two videos; In moved and a clip queued on the first; the second opens untouched; the first comes back as left; the app quit and started again: the project is in the sidebar and opens with the same In, Out and queued clip; a clip queued on each video lines up in the Sequence; a real export of both (9.36 s file = the two clips); a heavier export cancelled mid-render stops in about a second with ffmpeg gone and the partial file removed; double-click opens a clip for editing; Delete Project closes the tab and empties the list |
| Media stream | `npx vitest run tests/unit/mediaStreamBridge.test.ts` | 9 pass |
| Whole suite | `npx vitest run` | green apart from the four failures CLAUDE.md lists |
| Recorder timing | hidden 2 s capture through the recorder's own argv + finalize | duration = wall clock within 40 ms |

The recorder changes (countdown, pause, hotkeys, follow, telemetry, mixed audio)
run in the Electron main process and the frame window, which the hidden probe cannot
drive. They are syntax-checked and code-reviewed, and need one real recording to
confirm on this machine.

## Ledger

| Slice | What changed | Status |
| --- | --- | --- |
| 1 Looks | Pastel/Fade/Vintage lift the output floor | shipped 98c505c5 |
| 1 Builders | captions, blur graph, audio finish, dead air, smart zoom, follow keys, assembly graph | shipped 98c505c5 |
| 2 Pipeline | assemble-then-export front door, captions and audio finish in the final pass | shipped |
| 2 Editor | segments, blur, text, audio & finish, end card, preview render, destinations, reveal/copy | shipped |
| 3 Recorder | countdown (opt-in), pause, hotkeys, hide cursor, mic+system, follow the box, cursor telemetry | shipped, needs one real take |
| 6 Shapes | oval and rounded regions through a feathered alpha mask (geq on the patch), Blur/Pixelate and shape as buttons; exported pixels checked: outside the oval untouched, inside blurred | shipped |
| 5 Fixes | real-timestamp capture (short takes played fast), app dropdowns everywhere, Track switch on blur regions, real blur and mosaic previews, look previews matched to the export | shipped |
| 4 Probe | clip scene in the screenshot probe, open-clip-editor command | shipped |
| 13 Timelapse | speed per segment (row control, timeline label, per-segment audition, lengths everywhere); Finish: hold the last frame, before and after; the assembly graph samples sped segments at fps/speed before crop and blur, stretches sound to 4× and silences beyond | shipped |
| 12 Sequence | the project's Sequence: queued clips from every video in order, reorder, leave out, edit; Export Sequence… renders, joins and encodes as one video with progress and Cancel; projects keep exported clips. Cancel now kills the running ffmpeg (editor and sequence): the bridge's promise.cancel never crossed the context bridge, so a long render used to run to its end; `terminal.cancelStream(streamId)` with a caller-named stream replaces it | shipped |
| 11 Projects | Clip Projects in the sidebar; a project page with a bin of videos (library thumbnail or a frame from the stream, drag to reorder, remove) beside the editor; each video's edits and queued clips saved to the database as they settle and on leaving, until the project is deleted; Add to Clip Project in the library's right-click menu; New Clip Project… and Open Clip Project… commands; migration 029 | shipped |
| 10 Mockup | everything the approved mockups show: undo/redo, loop, stage chips and floating bars, text as objects (multi-line, placed), split/cut/bring-back on the timeline, snap, selected-segment range, crop groups, text and blur editors, audio sliders, export presets/Source fps/loop/Sierra/max size/name, progress and Cancel on Export, queue ⋯ menu, GIF frames on the video lane, narrow sheet; Capture Frame without the old dialog; editor opens on the whole video | shipped |
| 9 Streaming | parallx-media:// with range requests; video and audio stream from disk in every Media Organizer surface | shipped |
| 8 Layout | page layout: toolbar, transport, tabbed inspector, zoomable lane timeline, Export menu, Queue panel; timecode fields; split at playhead; look swatches | shipped |
| 7 Handles | oval and rounded regions could not be resized (the soft-edge mask hid the one corner handle and the outline); shape moved to an inner fill, active region gets an eight-handle frame; move + 4 resize directions measured on all three shapes with real mouse input | shipped |

## Known limits


- Follow the box captures the whole display, so long takes are larger on disk until
  the editor crops them.
- Per-frame GIF edits are skipped when segments are joined; the frame strip belongs
  to the single-range path.
- The player does not show the finish (hold, before and after, end card); the
  readout says how long it adds, and the export renders it.
- A segment faster than 16× auditions at 16× (the browser's limit); its export
  runs at the chosen speed. Its sound is silent beyond 4×.
- Hotkeys are fixed combinations. If another program owns one, the toolbar still
  works and nothing is reported.

## Phase 2: Clip Editor as a place of its own (done 2026-10-01)

The owner records drawing and painting sessions and wants Media Organizer to be
where they become content. Today the editor opens on one video and cuts it into
clips. Phase 2 makes it a third Media Organizer surface:

1. **Streaming video (done 2026-10-01).** `electron/mediaStreamBridge.cjs` serves
   `parallx-media://file/<encoded absolute path>` with HTTP range requests, media
   file types only, under the same roots as `fs:readFile` (never spending a dialog
   grant). `localFileToUrl` returns these URLs for video and audio, so nothing reads
   a whole video into memory any more (it used to go over IPC as base64 and was
   refused past 512 MB). Video elements set `crossOrigin = 'anonymous'` and the
   protocol sends CORS headers, so frames still draw to readable canvases.
   Measured on a 2-hour, 1.2 GB file in the app: seek to 1:02:05 in 13 ms, 34 MB JS
   heap, timeline thumbnails and envelope in 35 s in the background.
2. **Clip projects in the sidebar (done 2026-10-01).** Media Organizer's sidebar
   lists clip projects (in Studio since 2026-10-01, see
   MEDIA_ORGANIZER_SIDEBAR.md): + makes a project, a click opens it, right-click
   renames or deletes it. A project opens as a page with a bin of its videos down
   the left and the editor on the one that is open. Videos come from Add Videos…
   (a file dialog) or the library's right-click menu (Add to Clip Project, one
   video or a selection). Only videos in the workspace are taken, as for Open
   Clip Editor. The bin closes to a rail on a narrow tab or on request.
3. **Many sources: the project's Film (done 2026-10-01 as the Sequence, its name in
   the code; redrawn 2027-01-02).** Above the videos in the bin sits the Film, a strip of
   its clips, each as wide as it is long: every clip queued on any of the project's videos, in
   order (bin order, then queue order, until rearranged). Rows drag to reorder, a
   switch leaves a clip out, double-click (or Edit Clip) opens its video with that
   clip loaded for Update Clip. Format, size (as the first clip, 1080p, 720p,
   square, vertical), frame rate and quality are in its Export panel and kept with the
   project. Export renders each clip through the queue's own path
   (`moExportClipPipeline`: cuts, crop and motion, look, blur, text, speed, audio
   finish) to a near-lossless part at the sequence's frame rate, joins the parts
   with `moSequenceGraph` (fitted inside the size with black bars, never
   stretched; stereo 48 kHz; silence where a part has none; audio cut or padded to
   each part's video so nothing drifts), and encodes the result through
   `moExportClip`. Progress and Cancel sit on the button; an export keeps running
   if the view changes and the view that comes back shows it. In a project,
   exported clips stay in their queue (`opts.keepQueue`): they are the sequence.
   The order and settings live in `mo_clip_projects.sequence_json`.
4. **Timelapse tools for paintings (done 2026-10-01).** Each segment in the Trim
   tab has its own speed (0.5× to 64×): race through the slow parts, linger on
   the reveal. The timeline marks a sped segment ("2 · 8×"), the player auditions
   each segment at its speed (up to the browser's 16×), and every length (row,
   readout, estimate, Fit To Length, the project sequence) counts it. Splitting a
   segment keeps its speed on both halves. The Audio tab's Finish group adds
   Hold the last frame (0 to 10 s) and Before and after (the first kept frame
   beside the last, labelled, side by side for a wide picture and one above the
   other for a tall one; 1 to 10 s), played after the last segment and before
   the end card. In `moSegmentsGraph` a sped segment samples the source at
   fps/speed before crop and blur (they run only on kept frames) and then plays
   at fps; its sound is time-stretched (`atempo`) up to 4× and silent beyond;
   the hold is `tpad` clone on the last segment; before and after is two
   one-frame stills through the same crop, blur and look, stacked and held. The
   clip's overall speed still applies on top.
5. **Projects keep their edits.** (So do quick clips since 2027-01-02, each by its
   video: until then closing the tab lost them.) A
   project (the Clip Editor opened from the sidebar, built from several videos)
   saves its edits to the database and keeps them until the project is deleted.
   **Done 2026-10-01** (`db/migrations/media-organizer_029_clip_projects.sql`):
   `mo_clip_projects` holds the name and the video last open;
   `mo_clip_project_sources` holds each video's path, length, bin position, the
   editor's snapshot (the same object the queue stores, plus the playhead) and
   its queued clips. The editor saves through `opts.onPersist` 600 ms after an
   edit settles, after any queue change, and when it closes (tab switch, video
   switch, app quit); a write-through cache covers a pane rebuilt before the
   database write lands. A project's editor keys its queue per project and
   video, so a quick clip of the same file never shares it. Delete Project
   removes these rows and closes the tab; videos and exported files stay.
