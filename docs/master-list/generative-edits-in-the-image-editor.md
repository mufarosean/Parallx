# Generative edits in the Image Editor

**Status (2026-11-26):** partly built, on Qwen-Image-2.1, through the
build plan above (the Generate tab; Recipes, Beyond The Edges, the sky
selector and keeping the engine loaded are not). This entry is the
earlier record: its "No go to build yet" was overtaken.

**His words:** "I like the idea of generative edits."

**What it is.** Qwen-Image-2.1 unifies text-to-image and instruction
image editing in one open model; Iris-3B is pixel-space restoration and
super-resolution. The extension: a Generate step beside Enhance: inpaint
a masked region, edit by instruction, extend a canvas, all local on his
5090. Iris is a comparison against SeedVR2 (the current Enhance winner),
not a replacement until measured.

**Shape.** Reuses the editor's masks (step 2 of the mask work) as the
inpaint region; one model route; results as a new layer or a new copy,
never over the original.

**Research (2026-11-12, each model's own card, repository or licence
page read that day).**

- *Both named models exist, and neither is the pick.* Qwen-Image-2.1
  (7B, 2026-09-20) is licensed "for research or evaluation purposes
  only". Iris-3B is Apache 2.0, and nothing read claims it beats
  SeedVR2.
- *The best open editors are new and carry strings.* On the Artificial
  Analysis editing table (read 2026-11-12, no date shown; cloud models
  hold the top): MiniMax H3-Image 1138 (33B, and its licence excludes
  the US, EU, UK and Korea), Bria Fibo 2.0 1085 (non-commercial, and its
  prompts are written by a Gemini call, so not offline), Qwen-Image-2.1
  1084 (research only), FLUX 3 Image Klein 1069 (free under $5M revenue,
  gated, a clause on filtering or reviewing output; 26 GB stated at
  FP8). The Apache ones: Qwen-Image-Edit-2511 996 (20B), FLUX.2 klein 4B
  942 (about 13 GB).
- *None of the new leaders has a released hard mask.* FLUX 3 Klein's
  boxes "do not hard-constrain pixels". FLUX.1 Fill dev is the one
  dedicated mask model (non-commercial, gated; its authors state "slight
  colour shifts" outside the fill and lines at its edge).
- *No model works at 24 to 60 megapixels.* Every local editor read
  (Krita AI Diffusion, OpenFill for GIMP) crops a padded area around the
  mask, generates near 1 to 2 megapixels, and lays only the masked part
  back; OpenFill says large fills "come back softer".
- *Removal without a prompt:* LaMa (Apache 2.0, holds to about 2K) is
  what OpenFill and IOPaint ship; MI-GAN (MIT) has a ready ONNX file.
- *Runtime without ComfyUI:* diffusers has a pipeline for each;
  stable-diffusion.cpp (MIT, CUDA, Windows) lists nearly all of them and
  SeedVR2, but says nothing on masks.
- *Controls the open editors offer:* the operation (fill, remove,
  expand, edit), an optional prompt, strength, feather and blend of the
  mask edge, how much surrounding area the model sees, expand by
  dragging an edge or picking a ratio, variations, the result on a new
  layer. Adobe's pages refused the fetch and are unread.

**Recommendation (Claude's, 2026-11-12; his words on it the same day: "I think I am aligned." No go to build
yet).** Three tools in
one Generate step, each on Apache weights so the app can fetch them for
anyone:

- *Remove:* already in the editor (docs/IMAGE_EDITOR.md: LaMa, his
  choice of 2026-09-28, run by the app's model runner, each removal kept
  as a patch). The first write-up of this recommendation proposed
  building it; that was a miss, nothing is to be built. The Generate
  tools reuse its patches: a fill is a patch laid over the original.
- *Fill, Expand and Edit:* Qwen-Image-Edit-2511, one model for all
  three. It is the best-ranked Apache editor and diffusers has a mask
  pipeline for the Qwen edit line. A mask is honoured by construction:
  only the masked, feathered part of the crop is laid back, so nothing
  outside it can change whatever the model does. A large fill that comes
  back soft is passed through Enhance, which is already there.
- *How it enters the app:* as a tool runtime, the way Enhance does
  (`electron/runtimeBridge.cjs`): declared by the extension, set up once
  on a click, every file fetched by its hash, the machine checked
  first. It should share Enhance's PyTorch rather than install a second
  copy (3.6 GB); whether one runtime can hold both is to be checked.
- *The graphics card:* Enhance reads the free memory before a run and
  says so when there is too little. A 20B editor needs most of a 32 GB
  card, so with his chat model loaded it will not start. Generate needs
  the same check, and one button that frees the chat model, or it will
  feel broken.
- *FLUX 3 Image Klein is dropped.* Its files are gated behind a
  Hugging Face login, and the runtime fetches by hash with no login.
- *Passed over:* Qwen-Image-2.1 (research only), H3-Image (size,
  territory), Fibo 2.0 (needs Gemini), FLUX.1 Fill (non-commercial, and
  the crop and lay-back does its job), Iris-3B (no claim over SeedVR2;
  Enhance stays as it is).
- *First step:* ten edits on his photos through Qwen-Image-Edit-2511,
  run by hand outside the app, for his eyes, with its memory use and
  seconds per edit measured. Nothing is built on it before that.

**Second pass (2026-11-12), for his build.** His words: the app is
personal, never sold or published, so licence and login were never
filters; and the answer is to go past the easy one. The engine above
(Qwen-Image-Edit-2511) was chosen by licence and is replaced. Research
read that day:

- *The best engine his card runs today is Qwen-Image-2.1.* Quantised,
  its generator is about 7.2 GB beside an 8B encoder; one write-up
  measured about 5.5 seconds an edit on an RTX 5090, with 7 of 23 edits
  needing a second try. It produces up to about 4 megapixels. Its
  licence is "research or evaluation"; whether his own photos count is
  his call. FLUX 3 Image Klein produces up to 4K and takes 25 to 26 GB
  at 1 megapixel, Linux only so far. The model first recorded as
  "MiniMax H3-Image" is Pruna's P-H3-Image; its builds that fit 32 GB
  run in ComfyUI only.
- *No editor gives back the untouched pixels.* Plain Qwen-Image-2.1
  changes 12.8% of the pixels outside the edited object (a community
  add-on brings that to 7.5%), and the round trip through the model
  alone changes about 2%. Fidelity comes only from laying back the
  patch, which the editor already does for Remove.
- *The soft patch is everyone's problem, and nobody open has fixed it.*
  Adobe moved to 2K in January 2026; its own users still write
  "Resolution is too low" and name the mismatch of grain. Research
  (Patch-Adapter, Agent Banana, PixPerfect) shows the cure: structure at
  low resolution, the patch at full resolution, then a pass that fixes
  colour, seam and texture. No open tool restores a generated patch
  with an upscaler using the photo around it. No one has measured grain
  matching.
- *Checking and trying again pays; an elaborate agent does not.* The
  same editor with planning and checking gained 89 points in one arena;
  a NeurIPS 2026 study found a plain retry earns most of that. General
  vision models judge edits poorly by one judge-maker's account; a
  small open judge (EditScore, 4B) exists.
- *No product keeps an edit as a recipe* that a newer model can
  re-render, or re-finds the place to edit in each photo of a set.
- *Painter's studies are not a job for a generator.* A notan or a
  five-value study is arithmetic on the photo and redraws nothing; a
  relight can be kept as a map of brightness changes (PIXLRelight).

**Recommendation, second pass (Claude's; his yes owed).** A Generate
step whose result holds up at 100% on a 60 megapixel raw, which no
editor read does:

- *Engine:* Qwen-Image-2.1, quantised, in the Enhance runtime's Python.
  FLUX 3 Image Klein is the comparison, later, under WSL.
- *The patch is made at the photo's own size:* the area around the mask
  is cropped at native pixels and generated at up to 4 megapixels; a
  larger area is then rebuilt by Enhance (SeedVR2, already installed)
  with the surrounding photo in view; a last pass matches colour, seam
  and grain to the photo. Only the masked patch is laid back.
- *Every edit is checked, then tried again if it failed:* a measured
  check that the patch lines up and its edge matches, and a judge of
  whether it did what was asked (his chat model, or EditScore if his
  model judges poorly), picking the best of a few tries.
- *His chat model writes the long prompt* from his short instruction
  and the photo, as the engines' own makers advise.
- *An edit is kept as a recipe:* instruction, mask, seed, engine, crop.
  It can be re-rendered when a better engine arrives, and applied to a
  set of photos by re-finding the place in each, the way Remove From
  Other Photos does.
- *Set aside, with the reason:* Qwen-Image-Edit-2511 (lower ranked,
  larger); P-H3-Image (ComfyUI only); patches kept in the raw's linear
  light so they follow later exposure changes (no one has shown it, and
  an 8-bit patch holds nothing above white; first to check is where the
  editor applies patches relative to its exposure controls); painter's
  studies (they belong in Atelier as plain image arithmetic, not here).
- *First step, outside the app, on his photos:* ten edits through
  Qwen-Image-2.1; then three large fills taken through Enhance and the
  grain match, shown at 100% beside the plain result. That one
  experiment says whether the native-size patch is real.

**Unknown, second pass.** How Qwen-Image-2.1 takes a mask (its makers
show the mask passed as a second picture; the proper mask code is an
unmerged change to diffusers); its memory on a 5090 beside his chat
model; whether SeedVR2 on a patch invents texture of its own.

**Unknown.** Whether the mask pipeline loads the 2511 weights; VRAM and
seconds per edit for Qwen-Image-Edit-2511 at a quantised size; whether
an instruction editor extends a canvas well (Expand) or FLUX.1 Fill is
needed for that one job; which runtime (diffusers in the app's Python,
or stable-diffusion.cpp); Windows for each. ComfyUI stays off the table
(decided earlier, do not re-raise).
