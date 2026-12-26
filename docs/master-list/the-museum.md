# The Museum: a gallery you walk through (Atelier's pictures)

**Status (2026-12-26):** on the list, low. His words: "put it on master
list, not really my favorite idea". Not agreed to build; nothing is in the
app. Do not bring it up as the next thing to do. Step Inside
(`step-inside.md`) is the one he liked.

**Why it came up.** Asked whether he wanted a new place or a new power, he
said "both". This was the one idea made for that answer.

**What it is.** An album becomes a room: his pictures framed and lit on
the walls, walked through with W A S D or by clicking the floor. A picture
is flat from across the room and gains depth as you come near; a click
steps inside it. It is Step Inside with somewhere to live, so it would
come after Step Inside, if at all.

## The demo

One room with nine old paintings as stand-ins (painters named by eye). The
page and a 23 s clip were sent to him; they are not in the project.
`docs/mockups/museum/` keeps the scripts and `stills.jpg`. It needs three.js
0.188, the two models named in `step-inside.md`, and pictures in `art/`.

- Depth and the painted-in layer are made as in Step Inside, on a finer
  grid (540 across).
- Each picture is a real opening in the wall, cut with the stencil buffer.
- How deep a picture goes is worked out from where you stand, so it does
  not show past its own painted edges. This is worth taking for Step
  Inside too: it is what removed the streaks at the sides.
- Tried with real keys and mouse: walking, Enter or a click to step in,
  Escape or the button to step out, and the end wall stops you.

## Not known, not good enough

- Never run on a graphics card, so how smooth it is was not seen.
- Edges are ragged on thin branches.
- Touch was not tried, and a screen reader gets nothing from the room.
- Whether he would come back to it after a week. Ten of his own paintings
  in the demo would answer that before any building.
