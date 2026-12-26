// stage.js — how it shows that Autopilot has the app: a soft light at the
// window's edges, a pointer where it is about to press, and a bar that says
// what it is doing, with Take Over and Stop always there.
//
// Read from the browsers that do this (docs/master-list/autopilot.md, piece
// 3): the light never blocks a click; with less motion asked for it stays
// still; a question waits for the person's own answer. Nothing here is ever
// read or pressed by Autopilot itself (the reader leaves out data-autopilot).

export const STAGE_CSS = `
.ap-light { position: fixed; inset: 0; pointer-events: none; z-index: var(--px-z-tooltip); border-radius: var(--px-radius-md); box-shadow: inset 0 0 0 1.5px var(--px-accent), inset 0 0 24px 0 var(--px-accent-soft); opacity: .7; transition: opacity var(--px-dur-slow) var(--px-ease); }
.ap-light.is-acting { opacity: 1; }
.ap-light.is-waiting { opacity: .35; }
.ap-pointer { position: fixed; left: 0; top: 0; width: 28px; height: 28px; pointer-events: none; z-index: var(--px-z-tooltip); color: var(--px-text); transition: transform var(--px-dur-slow) var(--px-ease); filter: drop-shadow(0 1px 2px var(--px-border)); }
.ap-pointer svg { width: 100%; height: 100%; display: block; }
.ap-arrow { fill: currentColor; stroke: var(--px-accent-strong); stroke-width: 2; stroke-linejoin: round; }
.ap-ring { position: absolute; left: -9px; top: -9px; width: 22px; height: 22px; border-radius: var(--px-radius-full); border: 2px solid var(--px-accent); opacity: 0; }
.ap-pointer.is-pressing .ap-ring { animation: ap-press var(--px-dur-settle) var(--px-ease-out); }
@keyframes ap-press { from { opacity: .9; transform: scale(.4); } to { opacity: 0; transform: scale(1.5); } }
.ap-bar { position: fixed; left: 50%; bottom: 34px; transform: translateX(-50%); z-index: var(--px-z-tooltip); display: flex; align-items: center; gap: var(--px-space-3); max-width: min(640px, calc(100vw - 48px)); padding: var(--px-space-2) var(--px-space-2) var(--px-space-2) var(--px-space-4); background: var(--px-bg-elevated); border: 1px solid var(--px-border); border-radius: var(--px-radius-lg); box-shadow: var(--px-shadow-lg); color: var(--px-text); font-size: var(--px-text-sm); }
.ap-bar.is-passing { pointer-events: none; }
.ap-words { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.ap-now { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.ap-job { color: var(--px-text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ap-acts { display: flex; gap: var(--px-space-2); flex: none; }
@media (prefers-reduced-motion: reduce) { .ap-light { transition: none; opacity: .7; } .ap-pointer { transition: none; } .ap-pointer.is-pressing .ap-ring { animation: none; opacity: .8; } }
`;

const ARROW = 'M4 2.5 20 11l-7 2-3 7z', SVG = 'http://www.w3.org/2000/svg';
function arrow() {
  const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); path.setAttribute('d', ARROW); path.setAttribute('class', 'ap-arrow'); svg.append(path); return svg;
}

const TAKE_OVER = { id: 'takeOver', label: 'Take Over', icon: 'hand', command: 'autopilot.takeOver' };
const STOP = { id: 'stop', label: 'Stop', icon: 'square', command: 'autopilot.stop' };
const HAND_BACK = { id: 'handBack', label: 'Hand Back', icon: 'play', command: 'autopilot.handBack', kind: 'primary' };
const YES = { id: 'yes', label: 'Yes', icon: 'check', command: 'autopilot.yes', kind: 'primary' };
const NO = { id: 'no', label: 'No', icon: 'x', command: 'autopilot.no' };

/** ui: api.ui, the app's own kit. Its buttons run Autopilot's commands, so a spoken "stop" or "yes" is the same press. */
export function createStage(ui, job) {
  const block = (parent, className, text) => ui.createBlock(parent, 'div', { className, text });
  const mine = (e, attrs) => { e.setAttribute('data-autopilot', ''); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const style = new CSSStyleSheet(); style.replaceSync(STAGE_CSS); document.adoptedStyleSheets = [...document.adoptedStyleSheets, style];
  const light = mine(block(document.body, 'ap-light'), { 'aria-hidden': 'true' }), pointer = mine(block(document.body, 'ap-pointer'), { 'aria-hidden': 'true' });
  const bar = mine(block(document.body, 'ap-bar'), { role: 'region', 'aria-label': 'Autopilot' }), words = block(bar, 'ap-words');
  const now = block(words, 'ap-now', 'Looking at the screen…'), acts = block(bar, 'ap-acts'); now.setAttribute('role', 'status'); block(words, 'ap-job', job);
  pointer.append(arrow()); block(pointer, 'ap-ring');
  let at = { x: window.innerWidth / 2, y: window.innerHeight / 2 }, back = null;
  const put = () => { pointer.style.transform = `translate(${at.x}px, ${at.y}px)`; }; put();
  const show = (list) => { acts.textContent = ''; for (const b of list) ui.createButton(acts, { id: `autopilot.${b.id}`, label: b.label, icon: b.icon, command: b.command, kind: b.kind ?? 'secondary', size: 'sm' }); };
  const working = () => { light.className = 'ap-light'; show([TAKE_OVER, STOP]); }; working();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    say(t) { now.textContent = t; },
    /** Go to where it is about to act. Resolves once the pointer is there. */
    async goTo(p) { light.classList.add('is-acting'); if (!p) return; at = p; put(); await new Promise((r) => setTimeout(r, still ? 60 : 280)); pointer.classList.remove('is-pressing'); void pointer.offsetWidth; pointer.classList.add('is-pressing'); },
    rest() { light.classList.remove('is-acting'); },
    /** The bar lets presses through while the screen is read and worked, so it never stands in the way. */
    async through(run) { bar.classList.add('is-passing'); try { return await run(); } finally { bar.classList.remove('is-passing'); } },
    /** Out of the picture while one is taken. */
    async away(run) { const all = [light, pointer, bar]; for (const e of all) e.style.visibility = 'hidden'; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); try { return await run(); } finally { for (const e of all) e.style.visibility = ''; } },
    working,
    waiting(t) { light.className = 'ap-light is-waiting'; now.textContent = t; show([HAND_BACK, STOP]); },
    /** Ask yes or no, and wait for the person. */
    ask({ question, why }) {
      return new Promise((done) => {
        light.className = 'ap-light is-waiting'; now.textContent = `${question} ${why ?? ''}`.trim();
        const was = document.activeElement;
        back = (v) => { back = null; working(); if (was?.isConnected) was.focus?.(); done(v); };
        show([YES, NO]); acts.querySelector('button')?.focus();
      });
    },
    /** The answer to the open question, from its buttons, a command or a spoken word. True when there was one. */
    answer(value) { if (!back) return false; back(value); return true; },
    asking: () => !!back,
    close() { back?.(false); for (const e of [light, pointer, bar]) e.remove(); document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== style); },
  };
}
