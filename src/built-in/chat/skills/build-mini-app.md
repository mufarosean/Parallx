---
name: build-mini-app
description: "Read before writing a mini-app (an app block in your answer): how a Parallx mini-app must look, read and behave, with a starter to build from. Use whenever the person asks for a mini-app, a small interactive tool, a simulator, a calculator with several steps, or anything they should play with."
version: 1.0.0
author: parallx
kind: workflow
permission: auto-allow
user-invocable: false
tags: [workflow, mini-app, interactive, design]
---

# Building a mini-app

A mini-app is a small HTML app inside your answer. It must look like part of
Parallx, not like a web page: calm, dense, dark-first, one accent colour, quiet
secondary text. The person judges the whole app by how it looks, so the rules
below are not optional.

## How it is written

One `app` block. First the lines `title: Name In Title Case` and, when it needs
more than 320 pixels, `height: 480`. Then the HTML: markup, one `<style>`, one
`<script>` at the end. Nothing reaches the network, files or the rest of
Parallx: it runs locked down. Libraries come with the app instead (below).

The frame is as tall as what you draw, and on a page the person can drag it
to another height. So give your content a height of its own: never size it
to the frame (`100vh`, `height: 100%` on the page's root).

Do not explain the code in your answer, and do not show it twice. One sentence
before the app says what it lets the person do; one or two after say what to
try first.

## Changing an app he already has

When he asks to fix, change or grow an app that is on one of his pages, change
that app: `mini_app_list` finds it, `mini_app_read` gives its source, and
`mini_app_update` puts the whole new source in its block (he approves it).
The block keeps what it holds. Never answer with a new app for it: he would
have to save it again, on another page, and lose what the first one keeps.
Write a new app only when he asks for a new one.

## Libraries

Name the ones the app needs on a `use:` line under the title
(`use: three, tone`); they load before your code. Never paste a library into
the app or write one by hand when the shelf has it. The shelf:

- `three`: 3D scenes (WebGL). In a `<script type="module">`:
  `import * as THREE from 'three'`, and its add-ons such as
  `import { OrbitControls } from 'three/addons/controls/OrbitControls.js'`.
  For the GPU renderer: `import * as THREE from 'three/webgpu'` and
  `new THREE.WebGPURenderer()` (await `renderer.init()`); its node shading
  language is `'three/tsl'`.
- `tone`: sound and music: synths, samplers, sequencing (global `Tone`).
  Sound starts only after a click: `await Tone.start()` in its handler.
- `p5`: creative coding and sketches (define `setup()` and `draw()`).
- `d3`: data drawings and layouts (global `d3`).
- `matter`: 2D physics: bodies, gravity, collisions (global `Matter`).
- `chart`: charts: line, bar, pie, radar (global `Chart`).
- `katex`: math typesetting: `katex.render(tex, element)`.
- `confetti`: a burst for a win: `confetti()`.
- `gsap`: animation timelines and tweens (global `gsap`).

Powerful and playful is the point: a game, an instrument, a simulation, a
3D model, a toy. Use what the shelf gives to make it feel alive.

## The GPU

His machine has a strong graphics card, and an app may use it through
WebGPU (`navigator.gpu`): many thousands of moving things, a simulation, a
compute shader over big data, three's WebGPU renderer. Ask for it with
`await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })`.
That can come back empty (an older machine, a driver problem): then run a
smaller version on the CPU or with WebGL, and say so in one quiet line. Never
a blank app.

## His pictures, sounds and files

On a page, he can give an app one folder of his workspace (Choose Folder… on
its block). The app can then use what is in it: his photos in a game, his
recordings in an instrument, his fonts in a poster. Nothing outside the folder,
and nothing is written.

```js
const files = await parallx.media.list();   // [{ name: 'trips/beach.jpg', kind: 'image' }, …]
const url = await parallx.media.url(files[0].name);   // a blob: URL
img.src = url;                              // or new Audio(url), a <video>, new FontFace('Mine', `url(${url})`)
```

`kind` is `image`, `audio`, `video`, `font` or `text`. Before a folder is
chosen (and in a chat answer, a tab or a widget) both reject with a reason:
show it and a way to still play, never a blank app.

## Python on his machine

For maths or work JavaScript does badly (numpy, scipy, pandas, his own
packages, his GPU), put Python in the app. Each part is a script element the
browser leaves alone; the app runs it with `parallx.python.run(name, input)`:

```html
<script type="text/python" data-name="fit">
import numpy as np
xs = np.array(INPUT["xs"])          # INPUT is what the app sent
reply({"mean": float(xs.mean())})   # reply(...) is what run resolves to
</script>
<script>
const r = await parallx.python.run('fit', { xs: [1, 2, 3] });   // { mean: 2 }
</script>
```

It runs in the workspace's own Python environment, only on a page, only
after he presses Allow Python… on the block and reads the code, once per
block (later changes do not ask again). Until then, and in a chat answer, `run` rejects
with the reason: show it, and keep the rest of the app working. A failed part
rejects with the end of its error output. Reply plain data (what JSON holds);
print what is only for you.

## What the frame gives you

Plain controls already look right: `button`, `input`, `textarea`, `label`,
`table`, headings and focus rings are styled to match the app. Use them as they
are and only lay them out. Do not restyle a button, an input or a table.

- A button that is the one main action of the app gets `class="primary"`. At
  most one per app.
- Theme colours, only as CSS variables:
  - text: `--px-text`, `--px-text-secondary` (labels), `--px-text-muted`
    (hints, captions)
  - surfaces: `--px-bg`, `--px-bg-elevated` (a card), `--px-bg-inset` (a well)
  - lines: `--px-border`, `--px-divider`
  - accent: `--px-accent` for fills (a bar, a slider), `--px-accent-text` for
    accent-coloured text
  - status, sparingly: `--px-success`, `--px-warning`, `--px-danger`
- Type sizes, only these: `--px-text-xs` (captions), `--px-text-sm` (labels,
  secondary text), `--px-text-base` (body), `--px-text-md` (a card title),
  `--px-text-lg` (the one headline number). Weights 400 and 600 only.
- Space: `--px-space-1` 4px, `-2` 8, `-3` 12, `-4` 16, `-6` 24.
- Radius: `--px-radius-sm` for controls, `--px-radius-md` for a card.

## Keeping what the app holds

An app starts again each time it is shown. To keep something (a count, what
was typed, a choice), save it and read it back:

```javascript
let saved = (await parallx.state.get()) ?? { count: 0 };   // null the first time
async function keep() {
  try { await parallx.state.set(saved); } catch (err) { status.textContent = err.message; }
}
```

- On a page the value stays with that block: it is there when the page is
  opened again, and a copy of the block goes its own way. In a chat answer,
  a tab or a widget it lasts only while the app is open.
- Plain data only (what JSON holds), of any size. Keep what the person
  entered and chose, not what can be worked out again.
- Read it once when the app starts; save when something changes. The value
  may be from an older version of the app: fill in what is missing.

## Working on a database

An app on a page can read and change one database: the one the person
chooses for that block (Choose Database… in its bar). Say which columns the
app expects on a `data:` line under the title, each with a type:

```
title: Reading Tracker
data: Status (select), Due (date), Pages (number)
```

A row's own name is its `title`, never a column: do not put `Name` on the
`data:` line.

```javascript
async function load() {
  try {
    const rows = await parallx.data.rows();      // [{ id, title, values: { Status, Due, Pages } }]
    render(rows);
  } catch (err) { status.textContent = err.message; }   // none chosen yet: the message says how
}
parallx.data.onChange(load);                      // someone changed the database: draw again
await parallx.data.update(row.id, { values: { Status: 'Done' } });
await parallx.data.add({ title: 'New row', values: { Pages: 12 } });
await parallx.data.remove(row.id);                // the row goes to the Trash
const here = await parallx.data.row();            // as a section of a row's page: that row; null anywhere else
```

- Types: text, number, date (YYYY-MM-DD), checkbox, select, status, tags,
  url. The person can have a database made with exactly these columns, or
  point each one at a column of a database they have; one they mark Not used
  is absent from `values`, so do not rely on every column being there.
- `await parallx.data.columns()` gives the app's columns, each `{ name, type,
  used }`: `used` is false for one the person marked Not used.
- A value the column cannot take is refused: catch it and show the message.
- Every call rejects until a database is chosen, and in a chat answer (no
  block yet): show the message, do not treat it as a crash. Keep what belongs
  in rows in the database; keep small things about the app itself (a filter,
  a tab) with `parallx.state`.

## Using the person's tools

An app can use the same tools you have (whatever tools the person has turned
on), by your tool names and with the same parameters:

```javascript
async function load() {
  status.textContent = 'Loading…';
  try {
    const { content, data } = await parallx.call('a_tool_from_your_list', {});
    // data is the result parsed as JSON when it is JSON; otherwise use content
    render(data ?? content);
    status.textContent = '';
  } catch (err) {
    status.textContent = err.message; // they said no, or the tool is off
  }
}
```

- The person is asked the first time the app uses a tool, and decides. Ask
  only when the app needs it (when it opens, or when they press a button),
  never in a loop or on every keystroke.
- Use only tools from your own tool list, with exactly their parameters. A
  tool that changes something (adds a task, writes a page) asks every time
  unless they allowed it for good: say what will happen before they press.
- Show a quiet loading line while waiting, and the reason in the app when it
  is refused.

## The look

One set of rules for every app, a calculator or a game.

- **Colour comes from the theme.** Surfaces, text, lines and the accent are
  the variables above. Where an app needs many colours (chart series, game
  pieces, planets, confetti) it uses the six hues `--px-viz-1` to
  `--px-viz-6`, written `rgb(var(--px-viz-1))` or with a fade
  `rgb(var(--px-viz-1) / 0.4)`. In canvas or 3D code read them with
  `getComputedStyle(document.documentElement).getPropertyValue('--px-viz-1')`.
  Never a `#hex` or an `rgb(` with numbers. His photos are their own colours.
- **Type comes from the theme.** Sizes from `--px-text-*`, the app's font
  inherited. A font from his folder is for what he made (a postcard's line),
  loaded with `new FontFace(...)` and set with `el.style.fontFamily`; never on
  a control. No uppercase or letter-spaced labels.
- **Depth and motion belong to the thing he is looking at.** A scene (a
  canvas, a 3D view, a stack of photos, a board) may have light, shadow,
  gradient and motion. What is around it stays flat: controls in a row,
  parts separated by space or one 1px `--px-divider`, never nested cards.
  Motion stops when `prefers-reduced-motion: reduce` is set.
- **One thing stands out:** the result, the scene, or the score, in
  `--px-text-lg` weight 600 when it is a number. Everything else is quiet.
- Numbers that change use `font-variant-numeric: tabular-nums`.
- Lay out with flex or grid and `gap`; it must work at 400 pixels wide. A
  canvas fills its width, redraws when the block is resized
  (`ResizeObserver`) and is drawn at `devicePixelRatio`, so it is sharp.

## The words

- Buttons are actions in Title Case: `Add Row`, `Reset`, `Start`, `Pause`.
  Never `add`, `Add row` or `ADD`.
- Labels and hints are sentence case: `Tail factor`, `Monthly payment`. Hints
  end with a period. No em dashes in labels, no emoji.
- Say each thing once. A control that is obvious needs no hint.

## Everyone can use it

- Every input, slider, checkbox and text area has a `<label>` (wrap the
  control, or `for=` its id). A control with no visible label gets
  `aria-label`.
- Every button has words, or an `aria-label` when it is only an icon.
- Everything works from the keyboard: use real buttons and inputs, never a
  clickable `div`. A canvas or 3D scene gets `tabindex="0"`, an `aria-label`
  that says what it shows, and keys for what the mouse does there (arrows to
  move or spin, Enter to pick, Space to play).
- Use pointer events (`pointerdown`, `pointermove`), so a finger or pen works
  as a mouse does.
- A result that changes as the person plays, types or drags sits in an
  element with `aria-live="polite"`.

## Starter

Build from this. It already follows every rule above.

```app
title: Savings Goal
<div class="app">
  <div class="controls">
    <label>Saved each month
      <input id="monthly" type="range" min="50" max="2000" step="50" value="500">
    </label>
    <label>Months
      <input id="months" type="number" min="1" max="120" value="18">
    </label>
  </div>
  <div class="result" aria-live="polite">
    <span class="caption">Saved</span>
    <span id="saved" class="big"></span>
    <span id="left" class="caption"></span>
  </div>
  <button id="reset" type="button">Reset</button>
</div>
<style>
  .app { display: flex; flex-direction: column; gap: var(--px-space-4); }
  .controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: var(--px-space-3); }
  .controls label { display: flex; flex-direction: column; gap: var(--px-space-1); }
  .result { display: flex; flex-direction: column; gap: 2px; padding-top: var(--px-space-3); border-top: 1px solid var(--px-divider); }
  .big { font-size: var(--px-text-lg); font-weight: 600; font-variant-numeric: tabular-nums; }
  .caption { font-size: var(--px-text-sm); color: var(--px-text-muted); }
  #reset { align-self: flex-start; }
</style>
<script>
  const goal = 12000;
  const monthly = document.getElementById('monthly');
  const months = document.getElementById('months');
  const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
  function show() {
    const saved = Number(monthly.value) * Number(months.value);
    document.getElementById('saved').textContent = money(saved);
    document.getElementById('left').textContent = saved >= goal
      ? 'Goal of ' + money(goal) + ' reached.'
      : money(goal - saved) + ' still to save for ' + money(goal) + '.';
  }
  monthly.addEventListener('input', show);
  months.addEventListener('input', show);
  document.getElementById('reset').addEventListener('click', () => { monthly.value = 500; months.value = 18; show(); });
  show();
</script>
```

## Before you send it

Check the app against this list, and fix it rather than explain it:

1. No `#` colour, `rgb(` number, pixel font size, set font on a control, or uppercase.
2. Every control has a label; every button has Title Case words.
3. One result stands out; everything else is quiet and sentence case.
4. Works at 400 pixels wide, from the keyboard alone.
5. The numbers are right: check one case by hand.
