# Read Anything: a better local reader for scans and photos of pages

**Status (2026-11-26):** built through the build plan above, except
formulas as LaTeX and the page's picture to the model, which wait on
his word about the card. This entry is the earlier record: its "his
yes owed" recommendations and its first step of twenty of his own
pages were overtaken by what shipped.

**His question:** how is this different from nomic? **Answer:**
nomic-embed-text embeds text that already exists so it can be searched;
it cannot read a scan. Reading a scan is extraction, which Parallx does
through Docling, with an optional OCR pipeline (`docling-ocr` in
`documentExtractionService.ts`). So the loop exists. What the new models
add is the quality and the cost of that OCR step: Indra OCR is a
1M-parameter ONNX model that runs on CPU with no PyTorch, reads
handwriting, 80+ languages and pages at any angle, and returns Markdown,
text or JSON with boxes; MiniCPM-OCR 1.0 (1.3B) and Xiaomi-OCR-0 (0.8B)
are the heavier tier for tables, formulas and charts.

**What the user gets.** Any scan or photo of a page becomes searchable
text with boxes that click back to the spot on the page. Handwriting is
not a goal: it was never his ask (it came in with Indra's own claims),
and he questioned it on 2026-11-12. Printed scans and photos of pages
are the job. For him: scanned exam papers, the closing documents. For
another person: receipts into Budget, medical letters, warranties.

**Shape.** An extraction provider the indexing pipeline can prefer over
the Docling OCR pipeline for images and scanned PDFs, plus the box data
kept so a search hit can highlight the page. Measure against Docling's
OCR on his own scans before deciding it replaces anything.

**Research (2026-11-12, each model's own card, repository or licence
page read that day; licence quotes were clipped by the reader, so the
licence files are read in full before anything ships).**

- *All three named models exist.* Indra OCR 1.1 (Datalab), MiniCPM-OCR
  1.0 (OpenBMB), Xiaomi-OCR-0 (Xiaomi).
- *Docling already wraps most of the field.* Its releases of 3 to 8
  November added presets for Surya 2.5, MiniCPM-OCR 1.0, LightOnOCR-3,
  Unlimited-OCR 2 and Nemotron 3.5 Parse, so the heavy candidates can be
  measured inside the pipeline Parallx already runs.
- *Boxes.* No model gives a box per word. A box per line comes only
  from the classic engines (Indra, PP-OCR through RapidOCR, Surya's
  detector); the small vision models give a box per block, or none of
  their own. The open products read (Paperless-ngx, Recoll) write a
  hidden text layer and let the PDF viewer highlight; none keeps its own
  boxes.
- *Handwriting is the weakest-evidenced claim.* Only two publish a
  number: Indra 25.2% ("Handwritten pages read, but not well") and
  PP-OCRv6 about 58 to 61%. The rest claim it or say nothing. The entry
  above promised handwriting from Indra; its authors do not.
- *Licences.* Indra's weights: free for "research, personal use, and
  startups under $20M funding/revenue", not for a product that competes
  with Datalab's, and the restrictions must be passed on to every
  recipient. Surya ($5M) and Chandra ($2M) weights carry the same kind
  of cap. MiniCPM-OCR, Xiaomi-OCR-0, LightOnOCR-3, PP-OCRv6 and RapidOCR
  are Apache 2.0; dots.mocr and GLM-OCR are MIT.
- *The two public rankings disagree* (PaddleOCR-VL-1.6 is fifth on
  OmniDocBench and near the bottom of Datalab's OmniParseBench), which
  is the reason to measure on his own pages.

**Checked against the app (2026-11-12): the recommendation below was
made from the research alone and does not fit; this replaces it where
they differ. Claude's, his yes owed.**

- *What the app has.* Docling is not part of the app for everyone: it
  runs in the user's own Python after `pip install docling`
  (`electron/doclingBridge.cjs`, the Install Docling command), and
  without it extraction falls back to the legacy readers, which get
  nothing from a scan. Its bridge switches OCR on or off and nothing
  more. No page position is kept anywhere in the index today.
- *So "inside Docling, for everyone" was wrong.* A person with only
  pages and PDFs would have to install Python to read a scan.
- *The fit:* run PP-OCRv6's small ONNX models in the app's own model
  runner (`electron/modelBridge.cjs`: any extension, fetched once on a
  click, kept only if the hash matches, off the graphics card when
  idle). No Python, no Docling. Read Anything is an extension that
  registers as a reader for images and scanned PDFs through a
  contribution point on the indexing pipeline, which is still to be
  built. Docling stays as it is for those who have it.
- *The heavy tier is dropped for now.* MiniCPM-OCR through Ollama would
  be called from Docling's Python, past the engine broker
  (`modelEngineBroker.ts`: one loaded shape per engine, a chat turn
  never waits), and could push his chat model off the card. It comes
  back only if the light tier measurably fails on his pages, and then
  through the core's one route.
- *New work this needs:* the detect and recognise steps around the
  models, written for the runner; a place for each line's box in the
  index; the highlight in the PDF and image views.
- *To confirm first:* that the PP-OCRv6 ONNX files run in
  `onnxruntime-node` as shipped, and what PaddleOCR's own JavaScript
  SDK offers.

**Recommendation as first written (2026-11-12, superseded above).** Do not build a
second reading pipeline. Keep Docling and choose the engine inside it,
in two tiers:

- *For everyone, no GPU:* PP-OCRv6 through RapidOCR. Apache 2.0, already
  a Docling engine, Windows listed, and a box per line. Indra is passed over: its weights licence must be
  handed on to every user and its authors have not tested Windows.
  To confirm first: that RapidOCR can load the v6 models.
- *Optional, for a user with a GPU:* MiniCPM-OCR 1.0, for tables,
  formulas and hard pages. Apache 2.0, already a Docling preset, runs
  through Ollama, which the app already talks to. dots.mocr is the
  fallback only if MiniCPM's block boxes prove too coarse.
- *Click-back:* keep each line's box beside its text in the index, so a
  search hit highlights the line on the page (the block, on the heavy
  tier).
- *First step:* measure both tiers against today's Docling OCR on about
  twenty of his own pages (a clean scan, a phone photo, a table, a formula page). The published
  numbers chose the candidates; his pages decide.

**The wider shortlist the research gave:**

1. Light, CPU: Indra OCR 1.1. 76 MB, 6.2 pages a second on 4 cores as
   stated, Markdown with line and block boxes and reading order. Its
   authors have not tested Windows. If the weights licence is not
   acceptable, PP-OCRv6 through RapidOCR (Apache, already a Docling
   engine) takes this seat.
2. Heavy, permissive: MiniCPM-OCR 1.0. Apache 2.0, about 1.5 GB as an
   official GGUF with its projector, runs through Ollama or llama.cpp,
   1.2 pages a second on an RTX 5090 as stated, fourth on OmniDocBench.
   Block boxes come from a separate Paddle layout step.
3. Heavy, own boxes: dots.mocr. MIT, 3B, emits a box, a class and the
   text for every block itself; best text score among the permissive
   models on OmniParseBench.

**Second pass (2026-11-12), for his build.** His words: the app is
personal, never sold or published, so "no Python" and licence filters
were never his constraints; and he asked "Is read anything specifically
for indexing?" It was, only because Claude wrote it that way. Research
read that day:

- *Docling already has the right container.* Its document model keeps,
  for every item, the page and the box, and for every table cell its box
  and its place in the grid. Parallx's bridge asks Docling for Markdown
  and keeps none of that.
- *Readers for his card.* MiniCPM-OCR 1.0: 1.2 pages a second on an RTX
  5090 by its own card, a Docling preset since 8 November. MinerU2.5-Pro:
  runs on Windows as it is, 8 GB, tables 93.4 and formulas 97.5 on
  OmniDocBench. OXR-1.0 tops that table and needs 24 GB to start, so it
  cannot sit beside his chat model. On a harder set (DocParsingBench)
  every reader's tables fall to 75 to 80. None gives a box per word.
- *Asking a model for coordinates fails.* Open models that write a box
  for their evidence are right at most 8.1% of the time; having the
  model quote, then finding the quote in the parser's blocks, reaches 26
  to 47% (Aalto, July 2026, one run).
- *Showing the model the page helps a little.* On hard questions,
  answers from the page image beat answers from its text by 2.4 to 2.8
  points (ViDoRe V3 paper).
- *Searching page images is real, and dear.* The best open model that
  would fit (EVIE-4.5B) needs about 9 GB loaded for every search, and in
  the same paper a text search with a reranker scored above the best
  image search.

**Recommendation, second pass (Claude's; his yes owed).** Read a scan
once, into a structured document with a region for every element; the
index is one user of it among four.

- *Keep what Docling knows.* The bridge returns the document model, not
  only Markdown: text, tables as grids, formulas, figures, each with its
  page and box. Stored once per file.
- *A better reader inside Docling for scans:* MiniCPM-OCR 1.0, run in
  Docling's own process and not through Ollama, so his chat model is
  never unloaded for it. MinerU2.5-Pro is the one to compare it with on
  his pages.
- *Four users of the one result:* the index (text, with its boxes); the
  chat's Read tool, which gets the page image as well as the text, since
  his chat model can see and is already on the card; the viewer, where a
  hit or a citation lights up its block on the scan; and Open As Page,
  where a scanned table becomes a real table or worksheet and a formula
  an equation, each still linked to its place on the scan so a misread
  cell can be checked against the original.
- *Citations by quote, never by coordinates:* the chat quotes, the quote
  is found in the stored blocks, the block's box is what lights up. It
  extends the verified citations the app already has.
- *Set aside, with the reason:* searching page images (9 GB at every
  search for a few points; revisit if his library turns figure-heavy);
  model-written boxes (8%); OXR-1.0 (24 GB); a box per word (no reader
  has one; the block is the unit).
- *First step:* about twenty of his own scanned pages through Docling
  with MiniCPM-OCR and through MinerU2.5-Pro: the tables, the formulas,
  the boxes, the seconds per page, side by side for his eyes.

**Unknown, second pass.** Whether a Docling preset fills the document
model's boxes when a vision reader does the reading; how Docling runs
MiniCPM-OCR without Ollama on Windows; whether his chat model reads a
page image well.

**Unknown.** Windows support for Indra, MiniCPM-OCR and dots.mocr (none
of their pages say); VRAM for the small vision models; handwriting
quality of anything but Indra and PP-OCRv6; whether Docling exposes
word boxes from OCR; CPU time per page on an ordinary desktop.
