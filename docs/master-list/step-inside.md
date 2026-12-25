# Step Inside: a photo you can move around in (Atelier)

**Status (2026-12-25):** liked, not agreed to build. His words: "I like
the idea. but I dont think we should build it yet. Create a new master
list document." Nothing is in the app. A rough demo was made and sent to
him the same day.

**Why it came up.** He asked for work that is visual and exciting and
needs little from him: "Something to make me be excited to build again. I
remember when I added enhance to atelier, that felt cutting edge. Or when
I added an in-house browser to parallx."

**What it is.** Open a photo in Atelier and press Step Inside. The flat
picture gets real depth: as the mouse moves, near things slide over far
ones and what was hidden comes into view. In the demo's desk picture a
letter "B" on a shelf comes out from behind the laptop.

**What he gets.** It works on every photo he already has, with nothing to
draw, write or set up beyond one download. You lean around inside a
photo; you do not walk off into it.

**What it could grow into** (ideas, none agreed): photos in the library
that shift gently as the mouse passes; changing the focus of a photo
after it was taken; saving a slow camera move as a clip.

## How the demo works

1. **Depth.** Depth Anything 3 Large as ONNX
   (`onnx-community/depth-anything-v3-large`, Apache 2.0, 1.38 GB,
   revision `d72462fe`) reads how far away each part of the photo is, and
   the camera's angle of view.
2. **What was hidden.** Round each edge, the strip behind the nearer thing
   is painted in by LaMa. It is the same file Atelier's Remove already
   downloads (same SHA-256, `1faef530…`), so that half is in the app.
3. **Two layers in 3D.** The photo, cut where depth jumps, stands in front
   of the painted-in layer. WebGL2 draws both; a small camera moves.

Measured in the cloud container on 4 processor cores, no graphics card:
depth 5 to 11 s and the fill 6 to 7 s a photo. Not timed on his 5090.

The scripts are `docs/mockups/step-inside/` (`depth.py.txt`,
`layers.py.txt`, `page.py.txt`, run in that order in one folder; they
expect `m/` with the models, `img/` with the photos and an `out/`).
`stills.jpg` shows each picture from the right, the middle and the left.
They are a prototype, not a start for the build's code.

## What is not good enough yet

- Edges smear when looked at closely: leaves, a table's back leg, rocks
  near the camera. This is where most of the work is.
- Clouds show faint lines; the model finds depth in the sky.
- The view runs out at the sides, so the picture is shown slightly
  cropped and the movement is kept small.
- Only three sample pictures were tried, chosen as likely to work. Not
  tried: his photos, a face close up, people in motion, night, glass,
  mirrors, water, very large files.

## Before building

- Try it on about ten of his own photos first, faces among them. If those
  do not impress him, stop there.
- Read how the best do it and how they hide the edges. Only Apple's paper
  was read for this.
- How it looks and where the button goes in Atelier: mock-ups for his
  pick. None were drawn.
- Moving must also work by keys and by touch, and a person who asked for
  less motion gets a still photo until they move it.

## Models looked at

- **Apple SHARP:** a photo to a 3D scene in under a second on a data
  centre card (arXiv 2512.10685), and probably better looking than this
  demo. Set aside: its licence allows "Research Purposes" only. It is
  also meant for small movements, not "walking around".
- **MoGe-2:** marked CC BY-NC-SA 4.0 by its authors, which allows
  personal use. Not tried; the ONNX repositories hold no model file.
- **TripoSplat** (reported MIT, about 60 s on a 5090): from a search
  summary, not read; it may suit single objects more than whole scenes.
