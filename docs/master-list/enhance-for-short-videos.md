# Enhance for short videos: bigger resolution

**His words (2026-11-12):** "Let's talk about the idea of enhancing
videos." Asked what enhancing means and for what footage: "short videos,
bigger resolution." Then: "add to master list." Later the same day:
"run video enhancement. you have my full permission to use gpu."

**Built (2026-11-12).** Enhance Video… and Enhance GIF… on one item in
the library, at 2x, on the engine photos use: a dialog with what the
clip becomes and about how long it takes, a three-second preview with
the original beside it, the run with Stop, and a stopped run carried on
from its kept frames. The result is a new file beside the original with
its sound and the original's tags, albums, rating and details. How it
works, what was measured on his card and what the measurements decided
are in `docs/ENHANCE.md` (part 3).

**Measured on his 5090.** Ten seconds of 720p became 2560 x 1440 in 10
minutes 41 seconds; five seconds of 360p became 720p in about a minute
and a half. It needs 21 to 24 GB of the card, so the chat model is set
aside for a run (the dialog offers it). By eye the result is clearly
sharper than the original; by the numbers it is sharper than real
footage of that size, which is the model's known over-sharpening.

**Owed.** A run from the dialog on one of his own clips (every run so
far is on public test footage, and the dialog itself was checked with a
stand-in for the model), and his verdict on the look.

**Left, none agreed.** 4x. Several clips in one go. 1080p to 4K (not
measured; the result's long side stops at 2,560 pixels today). Enhance
from the clip editor. Newer engines (FastVR, FlashVSR+) if they come to
Windows; the research is kept below.

**Research (2026-11-12, at his request: "Research the latest enhancement
techniques and find github repositories doing the same thing, I can't be
the only one").** Read: the field's curated paper list, the READMEs of
the main repositories, one independent benchmark on an RTX 5090. Claims
are the authors' unless marked measured; Claude ran nothing.

- The field: SeedVR2 (June 2025) is no longer the newest but is still the
  quality reference; the copy in the extension (v2.5.24, December 2025)
  is upstream's latest. The 2026 wave is one-step streaming models built
  on video generators (Wan 2.1 and 2.2), with flat memory at any length.
- Newer engines, all Apache-2.0 code: FlashVSR+ (October 2026; claims
  whole-frame 4K in 24 GB; Linux only; input sides divisible by 128),
  FastVR (Alibaba, September 2026; any scale; 1080p in about 12 GB; no
  independent test found; Windows not confirmed), ReCaVSR and RelayVSR
  (September 2026; Linux only, 4x only), SoL-Refiner (NVIDIA; made for
  AI-generated drafts, not camera footage). His machine is Windows.
- Measured by others on a 5090 (ai-upscaler-benchmark, June 2026):
  SeedVR2 7B fp8 at 1080p output, groups of 5 frames, 0.35 frames a
  second at about 25 GB: about 85 minutes per minute of 30 fps footage,
  about 15 minutes for a 10-second clip. Groups of 9 at 1080p reach 31
  GB and at 4K run out of memory. Decoding back to pixels took about 73
  of 85 seconds: the slow part is the decode, not the model. The first
  FlashVSR at 2x: 0.80 frames a second at 31 GB; 4x ran out of memory.
- SeedVR2's model card warns it over-sharpens lightly degraded video,
  which is the case of a clean clip made bigger.
- Projects doing the same: VRGDG SeedVR2 TensorRT Studio (closest: a
  local Windows app on SeedVR2, a faster decode, a short preview first,
  a before/after wipe, resumable chunks; an 8-second clip to 2K in about
  8 minutes on a 5090), SeedVR2-Lite (a desktop app, batch and resume,
  newer compressed weights), TE-Speed-SeedVR2 (a streaming decode and
  automatic chunking; a ComfyUI node, so technique only), LocalSR and
  QualityScaler (older frame-by-frame models, sound and timing kept).
