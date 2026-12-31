// styles.js — Habits' stylesheet. Colors and sizes are the app's tokens; the
// habit colors and the sky are its Tier 3 block in src/theme/px-tokens.css.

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

.hb-sky, .hb-sky-layer { position: absolute; inset: 0; }
.hb-sky { overflow: hidden; }
.hb-sky-layer { transition: opacity 1.4s; }
.hb-sky-night { background: var(--px-habits-night); }
.hb-sky-dusk { background: var(--px-habits-dusk); }
.hb-sky-day { background: var(--px-habits-day); }
.hb-sun { position: absolute; left: 50%; width: 32cqh; height: 32cqh; margin-left: -16cqh; border-radius: 50%; background: var(--px-habits-sun); box-shadow: 0 0 150px 60px var(--px-habits-glow); transition: top 1.4s cubic-bezier(.3, .9, .3, 1); }
.hb-hill { position: absolute; left: -10%; width: 120%; border-radius: 50% 50% 0 0 / 100% 100% 0 0; }
.hb-hill-far { bottom: 0; height: 26%; transform: rotate(-3deg) translate(-14%, 14%); background: var(--px-habits-hill-far); }
.hb-hill-near { bottom: 0; height: 17%; transform: rotate(2deg) translate(6%, 18%); background: var(--px-habits-hill-near); }
.hb-page.is-day, .hb-page.is-day .hb-when { color: var(--px-habits-sky-ink); }
.hb-page.is-day .hb-bar .px-btn, .hb-page.is-day .hb-bar .ui-segmented-control { background: var(--px-habits-glass); border-color: transparent; color: var(--px-habits-sky-ink); }
.hb-page.is-day .hb-bar .px-btn:hover:not(:disabled) { background: var(--px-habits-hill-near); }
.hb-page.is-day .hb-bar .ui-segmented-control__segment { color: var(--px-habits-sky-ink); }
.hb-page.is-day .hb-bar .ui-segmented-control__segment--active { background: var(--px-habits-sky-ink); color: var(--px-habits-ink); }
.hb-page.is-day :focus-visible { outline-color: var(--px-habits-sky-ink); }

.hb-rings { min-height: 100%; display: flex; flex-wrap: wrap; justify-content: center; align-content: space-evenly; row-gap: var(--px-space-3); }
.hb-ring-button { width: calc(100% / var(--hb-across)); display: grid; justify-items: center; align-content: start; gap: var(--px-space-2); font-size: var(--px-text-md); font-weight: 600; text-align: center; color: var(--px-habits-sky-ink); border-radius: var(--px-radius-lg); }
.hb-ring-button:hover { background: none; }
.hb-ring-name { text-shadow: 0 1px 6px var(--px-habits-hill-near); overflow-wrap: anywhere; }
.hb-ring { position: relative; width: var(--hb-ring); height: var(--hb-ring); border-radius: 50%; display: grid; place-items: center; background: var(--px-habits-glass); transition: transform var(--px-dur-base) var(--px-ease-spring), background var(--px-dur-slow), color var(--px-dur-slow); }
.hb-ring-button:hover .hb-ring { transform: scale(1.05); }
.hb-ring-button:active .hb-ring { transform: scale(.92); }
.hb-ring-button[aria-pressed="true"] .hb-ring { background: var(--px-habits-sky-ink); color: rgb(var(--hb-c)); box-shadow: 0 0 42px rgb(var(--hb-c)); }
.hb-ring-button.is-done-now .hb-ring { animation: hb-pop .5s; }
@keyframes hb-pop { 30% { transform: scale(1.2); } 60% { transform: scale(.95); } }
.hb-ring .hb-icon svg { width: calc(var(--hb-ring) * .4); height: calc(var(--hb-ring) * .4); }
.hb-arc { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); fill: none; stroke-width: 5; stroke-linecap: round; }
.hb-arc circle { stroke: var(--px-habits-sky-line); }
.hb-arc circle + circle { stroke: rgb(var(--hb-c)); transition: stroke-dashoffset .7s; }
.hb-ring-button[aria-pressed="true"] .hb-arc circle:first-child { stroke: rgba(var(--hb-c), .25); }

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

.hb-float { position: absolute; z-index: 3; pointer-events: none; font-size: var(--px-text-xl); font-weight: 700; white-space: nowrap; color: var(--px-habits-sky-ink); text-shadow: 0 1px 3px var(--px-habits-ink), 0 2px 12px var(--px-habits-ink); }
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

@container habits (max-width: 640px) {
  .hb-bar { padding: var(--px-space-4) var(--px-space-3) 0; }
  .hb-body { padding: var(--px-space-4) var(--px-space-3); }
  .hb-when { min-width: 0; flex: 1; font-size: var(--px-text-md); }
  .hb-row { flex-wrap: wrap; }
  .hb-row > .ui-segmented-control { width: 100%; }
  .hb-bar .ui-segmented-control__segment { flex: 1; padding: 0; }
  .hb-row-when > .hb-space { display: none; }
  .hb-ring-button { font-size: var(--px-text-sm); }
  .hb-week { grid-template-columns: 74px repeat(7, minmax(0, 1fr)); gap: 3px; }
  .hb-week .hb-name { display: grid; gap: 0; font-size: var(--px-text-xs); }
  .hb-month { gap: 3px; }
  .hb-date { padding: var(--px-space-1); }
  .hb-year { grid-template-columns: minmax(0, 1fr); }
}
`;

/** Put the stylesheet on the window; disposing takes it off. */
export function addStyles() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return { dispose: () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet); } };
}
