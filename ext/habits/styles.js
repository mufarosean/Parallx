// styles.js — Habits' stylesheet. Colors and sizes are the app's tokens; the
// habit colors are its Tier 3 block in src/theme/px-tokens.css.

const CSS = `
.hb-page { position: relative; height: 100%; overflow: hidden; display: grid; grid-template-rows: auto minmax(0, 1fr); container: habits / size; background: var(--px-bg); color: var(--px-text); }
.hb-bar { position: relative; z-index: 2; display: grid; gap: var(--px-space-3); padding: var(--px-space-5) var(--px-space-6) 0; --px-control-h: 34px; }
.hb-row { display: flex; align-items: center; gap: var(--px-space-2); }
.hb-space { flex: 1; }
.hb-bar .px-btn { border-radius: var(--px-radius-full); }
.hb-bar .ui-segmented-control { border-radius: var(--px-radius-full); }
.hb-bar .ui-segmented-control__segment { border-radius: var(--px-radius-full); height: 28px; padding: 0 var(--px-space-4); }
.hb-money { font-size: calc(var(--px-text-xl) * 1.6); font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; margin-right: var(--px-space-2); }
.hb-money.is-up { animation: hb-up .5s; }
@keyframes hb-up { 35% { transform: scale(1.13); } }
.hb-when { font-size: var(--px-text-lg); font-weight: 600; min-width: 15rem; text-align: center; outline-offset: 4px; }
.hb-body { position: relative; z-index: 1; overflow: auto; padding: var(--px-space-5) var(--px-space-6) var(--px-space-6); }

.hb-tiles { display: grid; gap: var(--px-space-3); grid-template-columns: repeat(var(--hb-across), minmax(0, 1fr)); max-width: calc(var(--hb-across) * 440px); grid-auto-rows: clamp(132px, calc((100cqh - 150px) / var(--hb-down) - var(--px-space-3)), 280px); }
.hb-tile { position: relative; overflow: hidden; display: grid; align-content: space-between; padding: var(--px-space-5); border-radius: 18px; background: var(--px-bg-elevated); border: 1px solid var(--px-border); transition: transform var(--px-dur-fast), color var(--px-dur-slow), border-color var(--px-dur-slow); }
.hb-tile:hover { background: var(--px-bg-elevated); border-color: var(--px-border-strong); }
.hb-tile:active { transform: scale(.97); }
.hb-tile:focus-visible { outline-offset: 2px; }
.hb-tile::before { content: ""; position: absolute; left: var(--hb-x, 50%); top: var(--hb-y, 50%); width: 10px; height: 10px; margin: -5px; border-radius: 50%; background: rgb(var(--hb-c)); transform: scale(0); transition: transform .55s cubic-bezier(.3, .8, .3, 1); }
.hb-tile[aria-pressed="true"] { color: var(--px-habits-ink); border-color: rgb(var(--hb-c)); }
.hb-tile[aria-pressed="true"]::before { transform: scale(130); }
.hb-tile > span { position: relative; }
.hb-tile-top { display: flex; justify-content: space-between; align-items: start; }
.hb-tile-xp { font-size: var(--px-text-base); font-weight: 600; color: var(--px-text-secondary); }
.hb-tile[aria-pressed="true"] .hb-tile-xp { color: inherit; }
.hb-tile-name { display: block; margin-bottom: var(--px-space-3); font-size: var(--px-text-xl); font-weight: 600; line-height: 1.15; overflow-wrap: anywhere; }
.hb-tile-goal { display: flex; align-items: center; gap: var(--px-space-1); margin: calc(-1 * var(--px-space-2)) 0 var(--px-space-3); font-size: var(--px-text-base); font-weight: 600; color: var(--px-text-secondary); }
.hb-tile[aria-pressed="true"] .hb-tile-goal { color: inherit; }
.hb-tile-goal > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hb-tile-week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; }
.hb-tile-week span { height: 8px; border-radius: 9px; background: var(--px-surface-active); }
.hb-tile-week .is-done { background: rgb(var(--hb-c)); }
.hb-tile-week .is-shown { outline: 1.5px solid var(--px-text-muted); outline-offset: 1.5px; }
.hb-tile[aria-pressed="true"] .hb-tile-week span { background: color-mix(in srgb, var(--px-habits-ink) 16%, transparent); }
.hb-tile[aria-pressed="true"] .hb-tile-week .is-done { background: var(--px-habits-ink); }
.hb-tile[aria-pressed="true"] .hb-tile-week .is-shown { outline-color: var(--px-habits-ink); }

.hb-icon { display: inline-grid; place-items: center; flex: none; }
.hb-icon svg { display: block; }
.hb-name { display: flex; align-items: center; gap: var(--px-space-2); min-height: 44px; font-size: var(--px-text-md); font-weight: 600; border-radius: var(--px-radius-sm); }
.hb-name .hb-icon { color: rgb(var(--hb-c)); }
.hb-name > span:last-child { overflow: hidden; text-overflow: ellipsis; }
.hb-head { text-align: center; font-size: var(--px-text-sm); color: var(--px-text-secondary); }
.hb-head strong { display: block; font-size: var(--px-text-lg); color: var(--px-text); width: 2em; margin: 0 auto; border-radius: var(--px-radius-full); }
.hb-head.is-today strong { background: var(--px-accent); color: var(--px-text-on-accent); }

.hb-week { display: grid; grid-template-columns: minmax(120px, 1.7fr) repeat(7, minmax(0, 1fr)); gap: var(--px-space-2); align-items: center; }
.hb-square { height: 48px; border-radius: var(--px-radius-lg); display: grid; place-items: center; color: transparent; background: color-mix(in oklab, rgb(var(--hb-c)) 15%, var(--px-bg)); transition: background var(--px-dur-base), transform var(--px-dur-fast); }
.hb-square:hover:not(:disabled) { background: color-mix(in oklab, rgb(var(--hb-c)) 30%, var(--px-bg)); transform: scale(1.03); }
.hb-square[aria-pressed="true"], .hb-square[aria-pressed="true"]:hover { background: rgb(var(--hb-c)); color: var(--px-habits-ink); }
.hb-square:disabled { opacity: .35; cursor: default; }

.hb-month { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-template-rows: auto; grid-auto-rows: minmax(64px, 1fr); gap: var(--px-space-2); min-height: 100%; }
.hb-date { display: grid; align-content: space-between; padding: var(--px-space-2); font-size: var(--px-text-base); font-weight: 600; background: var(--px-bg-elevated); border: 1px solid var(--px-border); border-radius: var(--px-radius-lg); }
.hb-date:hover:not(:disabled) { border-color: var(--px-accent); }
.hb-date:disabled { opacity: .4; cursor: default; }
.hb-date.is-today { box-shadow: inset 0 0 0 1px var(--px-accent); border-color: var(--px-accent); }
.hb-dots { display: flex; flex-wrap: wrap; gap: 3px; min-height: 11px; }
.hb-dots span { width: 11px; height: 11px; border-radius: 3px; background: rgb(var(--hb-c)); }

.hb-year { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--px-space-3); }
.hb-card { padding: var(--px-space-1) var(--px-space-4) var(--px-space-4); border-radius: var(--px-radius-lg); background: color-mix(in oklab, rgb(var(--hb-c)) 12%, var(--px-bg)); border: 1px solid color-mix(in oklab, rgb(var(--hb-c)) 30%, var(--px-bg)); }
.hb-card-head { display: flex; align-items: center; gap: var(--px-space-3); font-size: var(--px-text-lg); font-weight: 700; font-variant-numeric: tabular-nums; }
.hb-card .hb-name:hover, .hb-week .hb-name:hover { background: none; text-decoration: underline; text-underline-offset: 4px; }
.hb-wall { display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, 1fr); grid-auto-columns: minmax(0, 1fr); gap: 2px; height: 84px; }
.hb-wall span { border-radius: 2px; background: color-mix(in oklab, rgb(var(--hb-c)) 17%, var(--px-bg)); }
.hb-wall .is-done { background: rgb(var(--hb-c)); }
.hb-wall .is-out { visibility: hidden; }

.hb-float { position: absolute; z-index: 3; pointer-events: none; font-size: var(--px-text-xl); font-weight: 700; white-space: nowrap; color: var(--px-text); }
.hb-bit { position: absolute; z-index: 3; pointer-events: none; width: 11px; height: 11px; border-radius: 2px; }

.hb-settings { height: 100%; overflow: auto; background: var(--px-bg); }
.hb-settings-body { max-width: 640px; padding: 0 var(--px-space-6) var(--px-space-6); display: grid; gap: var(--px-space-5); }
.hb-list { list-style: none; margin: 0; padding: 0; }
.hb-list li { display: flex; align-items: center; gap: var(--px-space-1); border-bottom: 1px solid var(--px-divider); }
.hb-grip { display: grid; place-items: center; width: 24px; height: 32px; color: var(--px-text-faint); cursor: grab; touch-action: none; }
.hb-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: var(--px-space-4); }
.hb-field { display: grid; gap: var(--px-space-1); align-content: start; }
.hb-field-label { font-size: var(--px-text-sm); font-weight: 600; color: var(--px-text-secondary); }
.hb-field-wrong { margin: 0; font-size: var(--px-text-sm); color: var(--px-danger); }
.hb-field-wrong:empty { display: none; }
.hb-editor { display: grid; gap: var(--px-space-4); }
.hb-editor-head { display: flex; align-items: center; gap: var(--px-space-3); }
.hb-face { flex: none; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: rgb(var(--hb-c)); color: var(--px-habits-ink); }
.hb-editor-head .hb-field { flex: 1; }
.hb-icons { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); align-content: start; gap: 2px; height: 128px; overflow: auto; padding: 2px; }
.hb-icons .px-record { height: 40px; display: grid; place-items: center; border-radius: var(--px-radius-md); }
.hb-icons .px-record[aria-checked="true"] { background: rgb(var(--hb-c)); color: var(--px-habits-ink); }
.hb-column { padding: var(--px-space-2) 0; }
.hb-column-head { display: flex; align-items: center; justify-content: space-between; padding: 0 var(--px-space-3); }
.hb-column .hb-name { min-height: 28px; padding: 0 var(--px-space-3); font-size: var(--px-text-base); font-weight: 400; border-radius: 0; }

.hb-goals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--px-space-3); }
.hb-goal { position: relative; overflow: hidden; height: 172px; border-radius: 18px; background: var(--px-bg-elevated); border: 1px solid var(--px-border); transition: transform var(--px-dur-fast); }
.hb-goal:hover { background: var(--px-bg-elevated); border-color: var(--px-border-strong); }
.hb-goal:active { transform: scale(.985); }
.hb-goal:focus-visible { outline-offset: 2px; }
.hb-goal-face { position: absolute; inset: 0; display: grid; align-content: space-between; padding: var(--px-space-5); }
.hb-goal-face.is-filled { background: rgb(var(--hb-c)); color: var(--px-habits-ink); clip-path: inset(0 calc(100% - var(--hb-part)) 0 0); transition: clip-path .9s cubic-bezier(.3, .8, .3, 1); }
.hb-goal-top { display: flex; align-items: center; gap: var(--px-space-3); font-size: var(--px-text-lg); font-weight: 700; }
.hb-goal-top > span:nth-child(2) { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hb-goal-by { font-size: var(--px-text-base); font-weight: 600; color: var(--px-text-secondary); white-space: nowrap; }
.is-filled .hb-goal-by { color: inherit; }
.hb-goal-got { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 var(--px-space-3); font-size: var(--px-text-md); font-weight: 600; line-height: 1; }
.hb-goal-got strong { font-size: calc(var(--px-text-xl) * 2.5); font-weight: 700; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
.hb-goal-title { font-size: var(--px-text-lg); font-weight: 600; overflow-wrap: anywhere; }
.hb-goal-page { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: var(--px-space-6); align-items: start; }
.hb-goal-page.is-steps { grid-template-columns: minmax(0, 760px); }
.hb-goal-side { display: grid; gap: var(--px-space-5); }
.hb-goal-page .hb-goal-got strong { font-size: calc(var(--px-text-xl) * 3.4); }
.hb-tenths { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 5px; }
.hb-tenths span { height: 8px; border-radius: 9px; background: var(--px-surface-active); }
.hb-tenths .is-done { background: rgb(var(--hb-c)); }
.hb-chart { display: block; width: 100%; height: 250px; overflow: visible; }
.hb-chart text { font-size: var(--px-text-sm); fill: var(--px-text-secondary); }
.hb-chart .is-rule { stroke: var(--px-border); }
.hb-chart .is-target { stroke: rgb(var(--hb-c)); stroke-width: 3; stroke-dasharray: 2 7; stroke-linecap: round; }
.hb-chart .is-line { fill: none; stroke: rgb(var(--hb-c)); stroke-width: 4; stroke-linejoin: round; stroke-linecap: round; }
.hb-chart circle { fill: rgb(var(--hb-c)); }
.hb-goal-log .px-btn { width: 100%; height: 44px; justify-content: center; border-radius: var(--px-radius-full); border-color: transparent; background: rgb(var(--hb-c)); color: var(--px-habits-ink); font-weight: 600; }
.hb-goal-log .px-btn:hover { background: color-mix(in srgb, rgb(var(--hb-c)) 88%, var(--px-text)); color: var(--px-habits-ink); }
.hb-entries { list-style: none; margin: var(--px-space-2) 0 0; padding: 0; }
.hb-entries li { display: flex; align-items: center; gap: var(--px-space-2); min-height: 44px; border-bottom: 1px solid var(--px-divider); font-size: var(--px-text-md); }
.hb-entries li > span { flex: 1; color: var(--px-text-secondary); }
.hb-entries strong { font-variant-numeric: tabular-nums; }
.hb-step { display: flex; align-items: center; gap: var(--px-space-3); width: 100%; min-height: 54px; border-bottom: 1px solid var(--px-divider); font-size: var(--px-text-lg); font-weight: 600; }
.hb-step-mark { display: grid; place-items: center; flex: none; width: 28px; height: 28px; border-radius: 50%; border: 2px solid var(--px-border-strong); color: transparent; }
.hb-step[aria-pressed="true"] { color: var(--px-text-secondary); }
.hb-step[aria-pressed="true"] .hb-step-mark { background: rgb(var(--hb-c)); border-color: rgb(var(--hb-c)); color: var(--px-habits-ink); }

.hb-new { width: min(680px, 100%); margin: 0 auto; padding-top: clamp(var(--px-space-4), 9cqh, 110px); display: grid; gap: var(--px-space-3); --px-control-h: 38px; }
.hb-new-title { margin-bottom: var(--px-space-2); font-family: var(--px-font-display); font-size: calc(var(--px-text-xl) * 1.6); line-height: 1.15; }
.hb-new-say input { height: 64px; padding: 0 var(--px-space-5); font-size: var(--px-text-xl); font-weight: 600; border-radius: var(--px-radius-lg); }
.hb-new-line { margin: 0 0 var(--px-space-3); font-size: var(--px-text-lg); font-weight: 600; }
.hb-new > .hb-row { margin-top: var(--px-space-3); }
.hb-ask-number .px-number-field__unit { margin-left: var(--px-space-3); font-size: var(--px-text-lg); font-weight: 600; }
.hb-ask-number .px-number-field .ui-input-box { width: 190px; }
.hb-ask-number .px-number-field .ui-input-box-input { width: 100%; height: 76px; font-size: calc(var(--px-text-xl) * 1.9); font-weight: 700; text-align: center; }
.hb-step-fields { display: grid; gap: var(--px-space-2); }
.hb-step-fields .hb-row { flex-wrap: nowrap; }
.hb-step-fields .hb-row > :first-child { flex: 1; }
.hb-pick { display: grid; grid-template-columns: 48px minmax(0, 1fr) 28px; align-items: center; gap: var(--px-space-4); min-height: 76px; padding: var(--px-space-3) var(--px-space-4); border-radius: 16px; background: var(--px-bg-elevated); border: 1px solid var(--px-border); }
.hb-pick:hover { background: var(--px-bg-elevated); border-color: var(--px-border-strong); }
.hb-pick-face { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: var(--px-surface-active); transition: background var(--px-dur-base); }
.hb-pick-text strong { display: block; font-size: var(--px-text-lg); }
.hb-pick-text span, .hb-pick[aria-pressed="false"] strong { color: var(--px-text-secondary); }
.hb-pick-on { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; border: 2px solid var(--px-border-strong); color: transparent; }
.hb-pick[aria-pressed="true"] .hb-pick-face { background: rgb(var(--hb-c)); color: var(--px-habits-ink); }
.hb-pick[aria-pressed="true"] .hb-pick-on { background: var(--px-text); border-color: var(--px-text); color: var(--px-bg); }

@container habits (max-width: 640px) {
  .hb-bar { padding: var(--px-space-4) var(--px-space-3) 0; }
  .hb-body { padding: var(--px-space-4) var(--px-space-3); }
  .hb-when { min-width: 0; flex: 1; font-size: var(--px-text-md); }
  .hb-row { flex-wrap: wrap; }
  .hb-row > .ui-segmented-control { width: 100%; order: 1; }
  .hb-bar .ui-segmented-control__segment { flex: 1; padding: 0; }
  .hb-row-when > .hb-space { display: none; }
  .hb-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 160px; gap: var(--px-space-2); }
  .hb-tile { padding: var(--px-space-3); }
  .hb-tile-name { font-size: var(--px-text-md); }
  .hb-tile-week { gap: 3px; }
  .hb-week { grid-template-columns: 74px repeat(7, minmax(0, 1fr)); gap: 3px; }
  .hb-week .hb-name { display: grid; gap: 0; font-size: var(--px-text-xs); }
  .hb-month { gap: 3px; }
  .hb-date { padding: var(--px-space-1); }
  .hb-year, .hb-goals, .hb-goal-page { grid-template-columns: minmax(0, 1fr); }
  .hb-goal { height: 150px; }
  .hb-new { padding-top: var(--px-space-4); }
}
`;

/** Put the stylesheet on the window; disposing takes it off. */
export function addStyles() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return { dispose: () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet); } };
}
