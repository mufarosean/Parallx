// frameLibraries.ts — the libraries an app in a sandboxed frame may use.
//
// An app loads nothing from outside (no network). These come with the app
// instead: each is served from its installed package at
// parallx-frame://lib/<package>/<file> (electron/frameLibraries.cjs, which
// serves only the packages named here). A Mini-App names the ones it wants on
// a `use:` line (`use: three, tone`); the frame's document then loads them
// before the app's own code.

/** Where a library's files are served from. */
export const FRAME_LIB_BASE = 'parallx-frame://lib/';

export interface FrameLibrary {
  /** What it is for, said to the model that writes an app. */
  readonly about: string;
  /** Classic scripts, loaded in order: each sets a global. */
  readonly scripts?: readonly string[];
  readonly styles?: readonly string[];
  /** Module imports (an import map): `import * as THREE from 'three'` in a `<script type="module">`. */
  readonly imports?: Readonly<Record<string, string>>;
}

/** The shelf. Paths are `<package>/<file>`. Keep the packages in step with electron/frameLibraries.cjs (a test checks). */
export const FRAME_LIBRARIES: Readonly<Record<string, FrameLibrary>> = {
  three: { about: '3D scenes: `import * as THREE from \'three\'` (WebGL), or `\'three/webgpu\'` for the GPU renderer, and `import { OrbitControls } from \'three/addons/controls/OrbitControls.js\'` in a `<script type="module">`', imports: { three: 'three/build/three.module.js', 'three/webgpu': 'three/build/three.webgpu.js', 'three/tsl': 'three/build/three.tsl.js', 'three/addons/': 'three/examples/jsm/' } },
  tone: { about: 'sound and music: synths, samplers, sequencing (global `Tone`; start it from a click with `await Tone.start()`)', scripts: ['tone/build/Tone.js'] },
  p5: { about: 'creative coding and sketches (global mode: define `setup()` and `draw()`)', scripts: ['p5/lib/p5.min.js'] },
  d3: { about: 'data drawings and layouts (global `d3`)', scripts: ['d3/dist/d3.min.js'] },
  matter: { about: '2D physics: bodies, gravity, collisions (global `Matter`)', scripts: ['matter-js/build/matter.min.js'] },
  chart: { about: 'charts: line, bar, pie, radar (global `Chart`)', scripts: ['chart.js/dist/chart.umd.js'] },
  katex: { about: 'math typesetting (global `katex`: `katex.render(tex, element)`)', scripts: ['katex/dist/katex.min.js'], styles: ['katex/dist/katex.min.css'] },
  confetti: { about: 'confetti bursts for a win (global `confetti()`)', scripts: ['canvas-confetti/dist/confetti.browser.js'] },
  gsap: { about: 'animation timelines and tweens (global `gsap`)', scripts: ['gsap/dist/gsap.min.js'] },
};

/** The packages the shelf serves from. */
export function frameLibraryPackages(): string[] {
  const out = new Set<string>();
  for (const lib of Object.values(FRAME_LIBRARIES)) {
    for (const p of [...(lib.scripts ?? []), ...(lib.styles ?? []), ...Object.values(lib.imports ?? {})]) out.add(p.split('/')[0]);
  }
  return [...out].sort();
}

/** `three, tone`: the shelf's names, in order, each once; names not on the shelf are left out. */
export function parseFrameLibraries(line: string): string[] {
  const out: string[] = [];
  for (const part of line.split(/[,\s]+/)) {
    const name = part.trim().toLowerCase();
    if (name && FRAME_LIBRARIES[name] && !out.includes(name)) out.push(name);
  }
  return out;
}

/** The tags that load `names` in a frame's head: one import map (if any library has imports), then styles, then scripts. */
export function frameLibraryTags(names: readonly string[]): string {
  const libs = names.map((n) => FRAME_LIBRARIES[n]).filter(Boolean);
  if (!libs.length) return '';
  const imports: Record<string, string> = {};
  for (const lib of libs) for (const [k, v] of Object.entries(lib.imports ?? {})) imports[k] = FRAME_LIB_BASE + v;
  const map = Object.keys(imports).length ? `<script type="importmap">${JSON.stringify({ imports })}</script>\n` : '';
  const styles = libs.flatMap((l) => l.styles ?? []).map((s) => `<link rel="stylesheet" href="${FRAME_LIB_BASE}${s}">`).join('\n');
  const scripts = libs.flatMap((l) => l.scripts ?? []).map((s) => `<script src="${FRAME_LIB_BASE}${s}"></script>`).join('\n');
  return [map, styles, scripts].filter(Boolean).join('\n');
}
