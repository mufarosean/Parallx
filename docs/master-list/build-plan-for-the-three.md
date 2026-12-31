# Build plan for the three (proposed 2026-11-12)

**Status (2026-11-26):** his go was owed on each when this was
proposed. Since then Read Anything was built on his go except two
items, Generative edits is partly built, and Voice is gated; each
part below says where it stands.

Each extension starts with a test on his own files outside the app, and
nothing is built before he has seen the result. Each surface is drawn
as mock-ups in the app's own tokens, kit and icons, light and dark, and
he picks before it is built. A step is done when the keyboard and touch
audits report 0 and he has seen it running.

*Order, by his call (2026-11-12):* "I would prioritize the extension
work first then do the chat times and speed at the end."

*His corrections the same day:* the test on twenty of his scanned pages
was Claude's invention and is dropped ("We do not need to test that...
we are adding it for the potential situation, but do not expect that we
will have this issue"); Read Anything is checked on pages Claude makes,
and the reader is Claude's pick (MiniCPM-OCR 1.0 inside Docling).

*Read Anything.* The record of what is built is `docs/READ_ANYTHING.md`.

Shipped 2026-11-12 (in the code and its tests; checked in a hidden copy of
the app):

- The reader as an engine Parallx sets up itself (it was never installed
  on his machine, so every PDF had been read as plain text). It is set
  up on his machine now: about 8 GB under `data/runtimes/docling`.
- Every rich document read with its structure; a scan read from its
  pixels; where everything on the page is kept per document.
- A scan's text reaches search, the chat's reading and the quote
  locator; in the PDF view Find, selection and a citation's highlight
  work on a scan.
- The reader stays on the processor (no graphics memory), one document
  at a time, at low priority. Pictures are never read in the background.

Decided by Claude while building, for him to overrule:

- Formulas are not turned into LaTeX in the background: about 4 seconds
  a formula even on the card. It becomes a request on one document.
- The reader in use is Docling's own, with PP-OCRv6 for scans. The
  heavier vision reader (MiniCPM-OCR) is not wired: the standard one
  read the test scans cleanly and gives a box for every line, which the
  vision readers do not.
- On his next launch the indexer reads every PDF in the open workspace
  again, once, in the background on the processor.

Left, in order (as it stood on 2026-11-12; what has shipped since is
below, and what is left now is at the end of this part):

3. The highlight for a block (a table, a figure) and for a picture of a
   page in the image view. Mock-ups first.
4. The chat sees the page: the Read tool hands over the page image; a
   citation shows a small crop of where it came from.
5. Open As Page: the scan beside the page it became. The largest
   surface; mock-ups first. Formulas as LaTeX belong here, on request.
6. A surface for the reader's state (set up, size, Remove, Read Again
   for one file) in place of the command's notifications. Mock-ups
   first.

Mock-ups drawn 2026-11-13 for the four parts that have a surface, in the
app's own colours, dark and light:
https://claude.ai/artifact/V3TycU5FwkyxBXoLaTjPyM. The options, with
Claude's pick marked on the page. His words on them the same day (2026-11-13):
"I trust your picks." So the picks are his: 3B, 4A, 5A, 6C.

- Item 3, how a cited table or figure lights up: 3A a wash over the
  block, 3B a frame with its name (Claude's pick; a line of text keeps
  today's wash), 3C a spotlight.
- Item 4, where a citation shows the piece of the page it came from: 4A
  on the citation itself, on hover, focus or press (Claude's pick), 4B a
  row of sources under every cited answer.
- Item 5, Open As Page: 5A the scan and the page side by side, linked
  (Claude's pick), 5B the page alone with the scan on demand, 5C a walk
  through the unsure parts first. The products that do this (ABBYY
  FineReader's verification, Mathpix, Acrobat's text correction) were
  not read before drawing; that reading is owed before 5 is built.
- Item 6, where the reader's state lives: 6A in Settings, 6B in the PDF
  view's panel, 6C the reader in Settings and the document's own reading
  in the PDF view's panel (Claude's pick).

Item 4's other half, the Read tool handing the page's picture to a model
that can see, is not built yet, by Claude's call: its whole worth is
what his chat model makes of a page picture, and it changes what every
read of a PDF sends to that model. It starts with one run on his model
(a scanned page with a table and a formula, read as text and read with
its picture), which needs his word that the card is free.

Shipped 2026-11-13, on his go ("read anything"), from that list:

- Item 7, reading a scan when it is opened. A scanned PDF the reader had
  not read yet opened as pictures: nothing to find or select. Now the PDF
  view looks at up to six of its pages, and when most have no text of
  their own it asks the reader for the document, shows one quiet line at
  the bottom of the view while it waits, and gives the pages already on
  screen their text when the reading arrives. The document is not loaded
  again and the place in it is kept. Checked with the real reader on his
  machine, hidden (`tests/probes/read-anything-probe.mjs`, 0 problems):
  a four-page scan nobody had read had its text about 4 seconds after it
  was opened, with the reader already running; the first document after
  the reader starts takes 16 to 20 seconds, most of it the reader loading.

Decided by Claude for item 7, for him to overrule: a document the reader
has read before is never read again on opening, whatever it found; with
no reader set up, nothing is started and nothing is said; a picture of a
page is still not read when it is opened (a photo library would be read
photo by photo), only when it is quoted or handed to the chat.

Shipped 2026-11-13 and 2026-11-14, his picks 3B and 4A:

- A citation carries the words it rests on. A PDF citation could only
  open its page. Now the link holds the line (or two) of that page that
  best supports the sentence, numbers first, and the PDF view opens at
  those words, washed.
- 3B, the frame. When those words sit in a table, or are a figure's
  caption, the table or figure is framed with its name ("Table 3"), its
  caption inside the frame. A line of ordinary text keeps the wash alone.
  A photo of a page lights up the same way in the image view.
- 4A, the card. Pointing at a citation, reaching it with the keyboard, or
  pressing it with a finger shows a card on the citation: the file, the
  page, and the piece of the page with the words washed, at a size to
  read. A table too tall for the card is shown as its heading rows and
  the rows the quote is in, cut between rows. A finger's card carries
  Open At This Place. A screen reader is told the quoted words.
- Where things are comes from the reader's reading (tables, cells,
  captions, lines) or from the page's own text. No model is asked for a
  place.

Checked hidden, with the real reader on his machine and a stand-in in the
chat model's place (`tests/probes/chat-citation-probe.mjs` and
`tests/probes/read-anything-probe.mjs`, 0 problems each): from a question
typed in the chat, through the app's own Read tool and citation check, to
the card and the framed table. Not checked: what his real chat model
writes. A citation exists only when the model cites a source label, and
the words on the link are picked from the page it was shown, so they are
only as good as the sentence they support.

Decided by Claude for 3B and 4A, for him to overrule: a table's caption
is framed with it; the frame goes at the next press in the PDF view; with
a mouse or the keyboard the card only describes (the link itself opens
the place), and only a finger's card has a button; the card is 540 by 420
pixels at most; an answer written before this has no words on its links,
so no card.

Shipped 2026-11-14, his pick 6C, the reader's state in two places:

- In Settings, a Document Reader panel: whether the reader is set up,
  what it takes on disk (7.5 GB on his machine), that it runs on the
  processor, and the buttons for the state it is in (Set Up, Carry On
  Setting Up, Stop, Start, Remove…). A set-up shows its step, a bar and
  the bytes there, and carries on with Settings closed.
- In the PDF view, a third side of the panel, Reading: when this
  document was read, how (from its own text or from its pixels), its
  pages and tables, and Read Again. A document not read yet offers Read
  Now.

Checked hidden (`tests/probes/read-anything-probe.mjs` with the real
reader, `tests/probes/document-reader-probe.mjs` with a stand-in for the
engine so nothing is downloaded: 0 problems each). Remove was run only
against the stand-in; on his real reader it was opened and cancelled.

Decided by Claude for 6C, for him to overrule:

- Set Up Document Reader… now opens Settings on that panel and starts
  nothing itself. The notifications it used to speak through are gone,
  but for one: how a set-up ended, when Settings was closed.
- Beyond the mock-up: the Reading side lists the tables and captioned
  figures the reader found, each a link that goes to its page and frames
  it. A picture with no caption is left out.
- Read Again reads the document the way it was read before. There is no
  choice to read a PDF from its pixels when its own text is bad: every
  other part of the app prefers a PDF's own text, so that choice would
  have to be honoured by the chat's reading, the view and the index
  together. Not built; his call whether it is wanted.
- Read Again replaces the kept reading. The search index keeps its own
  copy of the text and follows its own rules.
- The panel button in the PDF toolbar is named Outline, Pages And
  Reading. Document Reader sits with General in Settings' list.
- Fixed on the way: a Settings panel was torn down only the next time
  Settings opened, not when it closed.

Shipped 2026-11-14, his pick 5A, Open As Page:

- The PDF view's Reading side has Open As Page. It makes a page of the
  app from what the reader read and opens it beside the scan: headings,
  paragraphs and lists, a scanned table as a real table, figures and
  formulas as pictures cut from the scan. The page is an ordinary page.
- The two are linked. The caret in a block (or a press on it) frames
  where it came from on the scan; in a table, the very cell. A press on
  the scan marks the block made from that spot on the page. Either side
  scrolls and the other follows.
- A scan is made into a page once: asking again opens that page.

Checked hidden with the real reader on his machine
(`tests/probes/open-as-page-probe.mjs`, 0 problems), on a four-page scan
Claude drew. On that scan the reader read the bold heading "Paid" as
"pad": the kind of slip the side-by-side view is for. Not seen on one of
his own scans.

The products, read 2026-11-14 from their own pages before building
(the reading that was owed): ABBYY FineReader 16 has Text, Image and
Zoom panes, a click on a word in the text highlights its area on the
image, low-confidence characters are highlighted with next and previous,
and a Verification dialog offers Replace, Skip and Add to Dictionary.
Mathpix Snip keeps the reading position of its converted view in step
with the original PDF. Adobe's help page refused to be fetched: Acrobat
is not verified and was not relied on. Against that, Parallx links both
ways, block by block and cell by cell, and scrolls together. It does not
mark unsure characters and has no walk through them: the reading the
app keeps carries no confidence for a character or a line.

Decided by Claude for 5A, for him to overrule:

- The scan and the page are two tabs in two groups side by side, each
  the real view with all its tools, not one tab holding both as drawn.
  On a narrow window they stay side by side; they do not stack by
  themselves.
- Where each block came from is kept in a small file beside the
  workspace's other files (`.parallx/page-sources`), not in the page.
- A formula is a picture cut from the scan. Turning formulas into LaTeX
  on request (part of item 5 as first written) is not built: on the
  processor it is slow, and on the card it needs his word.
- Running heads and feet are left out of the page. The page opens with
  one line naming the file.
- The two always scroll together while both are open. There is no switch
  to stop it.
- Open As Page is offered for PDFs, from the Reading side. A photo of a
  page has no such button yet (the image view has no Reading side).

Left of Read Anything now: formulas as LaTeX on request, and item 4's
other half; each waits on his word about the card.

*Generative edits.*

Done 2026-11-12:

- The engine is Qwen-Image-2.1, packaged as a tool runtime in the Media
  Organizer (`generate-engine.js`, `engine/generate.py`): packages and
  its 24 model files (33 GB) pinned by hash, a self-test. Nothing in the
  editor calls it yet.
- One test edit, on a 32 megapixel public photo: a hay bale removed with
  no visible seam, 77 seconds at 40 steps, 19 GB at peak. Six more test
  edits are owed; they need the card.
- The layout of the tab: three mock-ups shown; his pick, in his words:
  "I pick B". B is three numbered steps: mark the area (Brush Over It,
  Select Subject, Beyond The Edges, Whole Picture), say what to do there
  (with ready-made starts), pick a result. The states board (working,
  card in use, not set up) goes with it.

Built since his pick (2026-11-12), checked in a hidden copy of the app
with a stand-in engine (`tests/probes/generate-tab-probe.mjs`, 0
problems; no graphics card used):

- The Generate tab, to layout B: mark the area (Brush Over It, Select
  Subject, Whole Picture), say what to do there (an instruction box and
  four ready-made starts), pick a result (three tries as pictures, the
  chosen one laid on the photo, More Tries, Keep). A kept result is
  stored as a patch the way Remove stores one, so undo, the history,
  hiding and saving work on it already.
- The card shared: before a run the tab reads the card's free memory;
  with too little it shows the numbers and one button, Set The Chat
  Model Aside And Generate. Behind it the core has a new call for any
  tool, `parallx.lm.releaseLocalModels()`, only ever run on the user's
  own action.
- The set-up card for the engine, in the tab.

Run on his card on his word (2026-11-12, about 10 minutes of card time):

- The engine is set up on his machine, from the tab, in 3.5 minutes. The
  model and the packages the test had already downloaded were put where
  a stopped download would be, so the app checked each file's SHA-256
  and kept it instead of fetching 39 GB again. The set-up's test edit
  passed on the card.
- All seven test edits are done. The last two (a sunset sky on the hay
  bales, a blue sky at the airport) went through the tab itself: brushed,
  instructed, three tries each, one kept. Three tries took about 250 s:
  about 55 s before the first step (loading the model and reading the
  instruction), then 45 to 55 s generating and 13 to 26 s laying back
  for each try. Peak 19.1 GB.
- Setting the chat model aside works against his Ollama: the app's call
  unloaded gemma4:31b and the card went from 9.7 GB in use to 2.1 GB.
  The button that makes the call is checked with the stand-in engine.
- Pictures for his eyes: `data/generate-test/out/` (before above, after
  below, for every try) and `data/generate-test/out/in-the-app/`. (Deleted on his word, 31 Dec 2026.)

Built on the way: a set-up whose last step, the test edit, finds the
card in use no longer ends in an error. The tab says "One step left",
shows how much of the card is free, and offers Set The Chat Model Aside
And Finish. (His chat model is usually loaded when he would set this up.)

What the real edits showed, each a proposal, none built:

- A sky marked as a band is the wrong mark. In the blue-sky edit the top
  of the rock, which lay inside the band, came back lit orange while the
  rest of the rock stayed grey, and a line of haze shows where the band
  ended and old sky went on below it. The Masks tab already finds a sky
  (its Sky choice). Proposed: Change The Sky marks the sky by itself
  with that selector, so only sky is replaced and every other pixel stays
  the photo's own. Needs one run on the card to prove.
- Four minutes for three tries is slow where it need not be. The engine
  starts from nothing on every run (about 55 s) and laying a try back
  takes 13 to 26 s on the processor. Proposed: keep the engine loaded
  for a few minutes after a run, the way the document reader stays up,
  released at once when the chat needs the card; and a faster lay-back.
- The sky patch is made 2,048 pixels wide and stretched 4.2 times over
  the 32 MP photo. That is item 5 below; a sky hides it, a detailed area
  would not.
- Ollama can list a model as loaded while Windows has moved most of it
  off the card (seen: 9.7 GB in use with a 23 GB model listed). The tab
  reads free memory on the card, not Ollama's list, and that is the
  right measure.

His verdict on the results (2026-11-13), in his words: "I have seen very
poor results in my tests." Then, on the causes found: "build and fix all".

Rebuilt 2026-11-13 (the engine's script and the tab; no model or package
changed, so nothing is set up again). What was wrong, and what replaced
it:

- *The model never saw the mark.* The mask was used only to cut the patch
  out afterwards, so "Remove what is marked" meant nothing to it. Now the
  engine's own reader (the 8B vision model that is loaded anyway, and
  that can write: its weights include the part that does) is shown the
  area with the mark's edge drawn on it and writes the instruction out:
  what is there, where, what to do with it. No second model on the card.
  The tab shows what it wrote, under the tries. If it cannot, the words
  go as they were written and the tab says so.
- *The photo was read at one size and the answer painted at another.*
  The pipeline read the photo at about 1 megapixel whatever size the
  answer was asked for, and the model places things on a grid counted
  from the middle, so the answer was out of step with the photo (the
  21.5 dB "drift" of the first test). Now both are one size.
- *Nothing held the rest of the picture.* Now, after every step,
  everything outside the marked tiles is put back to the photo, as noisy
  as that step expects (what diffusers' own inpainting does for the Qwen
  edit models, done here for 2.1). The answer lines up by construction.
- *The patch's edge kept half of what was there.* Now the patch is all
  answer everywhere inside the mark and fades over the 16 pixels beside
  it, where the model was free to join its work to the photo.
- *A patch was the model's size, stretched.* Now a patch is made at the
  photo's own pixels, and wherever the answer still shows the photo (a
  change of light or colour, a part of the mark left alone, a flat sky
  that stayed flat) the photo's own fine detail and grain are put back
  over it. The Whole Picture no longer comes back soft. Something new is
  still only as sharp as the model draws it: that part of item 5 stays.
- Smaller: the area is cut out once, not twice; it is the mark and half
  as much again each side (was as much again), so the marked thing is
  most of what the model looks at; laying a try back no longer takes 13
  to 26 s; a run that does not fit the card tries a smaller size by
  itself; More Tries reuses the written instruction.
- The model now works at up to 2 megapixels (was 4): it reads the photo
  at the answer's size, so the two together are its load, and the
  photo's detail no longer depends on the answer's size.

Checked without the card (`tests/probes/generate-engine-check.py`, 0
problems): the patch arithmetic on pictures made for it (an unchanged
answer gives back the photo at 41.6 dB where the answer enlarged gives
33.6; a darkened one keeps its detail; something new gets none of the
old detail; a recoloured sky keeps its grain; strips join); and the
script's own edit run through the real pipeline code on the tiny random
model diffusers tests it with: the photo is read at the answer's size,
every tile outside the mark ends as the photo's own exactly, the reader
writes, the patch lands where the mark is.

His words on that (2026-11-13): "I need evidence on real images." What
could be had without his card, and what could not:

- *The whole model cannot run in the cloud* (33 GB, a graphics card), and
  the cloud session could not reach his computer (no folder shared with
  it). So no edit by the model has been made with the rebuilt engine yet.
- *The model's real picture coder can* (its VAE, 1.3 GB, the same file by
  SHA-256). Real photographs were run through it on the processor, in
  tiles, which his card does not need.
  - A 24 megapixel photo of a cat, the Whole Picture, a change of light
    (the coder's own second pass standing in for the model's answer, the
    colour grade done by arithmetic). Against the photo graded at full
    size: the old lay-back (the answer stretched) 29.7 dB; the patch
    giving back only what the model's size loses 31.0; the patch as it is
    now 36.2. At 100% the eye and the fur are close to the photo's own.
  - That run is why the patch changed the same day: the coder alone
    loses detail (a round trip is 28 to 32 dB on a detailed photo), so
    the patch is now made against the photo as the coder returns it
    (`seen_by` in the script), and gives back all the photo has that
    that picture has not.
  - How far a change inside the mark reaches outside it through the real
    decoder (a 2,201 x 1,541 area of a lake, a boat marked, other water's
    numbers put in its place): against the coder's picture, 22.8 dB in
    the first tile out, 35.9 in the second, 47 and more beyond. The one
    tile the model is given to join in is the tile that reach falls in.
  - How alike "the same thing" and "something else" look to the patch's
    measure, on those pictures: the same content scores above 0.8 on 99%
    of a picture, an unrelated photo below 0.42 on 99%. The measure's two
    thresholds (0.5, 0.8) are set from that.
- *What only his card can show:* what the model paints inside the mark,
  whether its join shows, and what the reader writes. For that there is
  `tests/probes/generate-real-edits.py WORKSPACE`: it finds the jobs
  Generate left in his workspace (each of his own tries: the piece, the
  mark, his words, the patch that came back), runs the engine as it is
  now on the same piece, mark, words and seed, and writes a sheet a
  case, then beside now, whole and at 100% at the mark's edge
  (`data/generate-test/evidence/index.html`). About a minute a try, the
  model loaded once; the chat model set aside first.

Owed, on his card: that run and his verdict; what the reader writes for
his instructions; the time and peak memory at the new sizes.

Left to build, in order:

5. Something new in a large fill at the photo's own sharpness (Enhance
   on the patch) and the check with another try. Needs the card to
   prove. (Done 2026-11-13: the patch at the photo's own pixels, and the
   photo's detail and grain wherever the answer still shows the photo.)
6. Recipes: the photo's generated edits as a list; Render Again, Apply
   To Other Photos.
7. Beyond The Edges (extending the canvas). It is in layout B and is
   not in the tab yet: the editor has no notion of a picture larger
   than the photo, so it is its own piece of work.

Found on the way: `tests/probes/image-editor-probe.mjs` fails 34 checks
because it was written for the editor before the Masks tab (it expects
four tools and older control names). The editor itself was not the
cause in any check read. Bringing that probe up to date is owed.

*Voice (gated).*
1. The listening test on his card.
2. The chat's two new openings (something that fills the input,
   something that reads a reply).
3. In the chat's input: a mic to hold, a sign that it is listening, a
   sign that it is speaking with a way to stop. Mock-ups first.
4. Conversation: it knows when he has finished and when he cuts in.
