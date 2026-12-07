// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 41: CSS OF HOME AND PLAN'S SECOND ROUND — the views as a set, his
// own marked, the plan's settings, its phases over their weeks, New Plan's form
// ═══════════════════════════════════════════════════════════════════════════════
//
// Written into the same <style id="study-styles"> as 40-css.js (injectStyles
// adds it after its own rules); kept apart so each file reads in one sitting.

const ST_CSS_PLAN = `
/* ── The views as a set, beside the header (61-page-parts.js): one compact segmented control, the one shown marked by its fill and aria-current. ── */
.st-views { display: inline-flex; align-items: stretch; gap: 0; border: 1px solid var(--px-border); border-radius: var(--px-radius-md); overflow: hidden; flex: none; }
.st-views__item { border-radius: 0; }
.st-views__item + .st-views__item { border-left: 1px solid var(--px-border); }
.st-views__item[aria-current="page"] { font-weight: 600; background: var(--px-accent-faint); color: var(--px-accent-text); }
/* The set clips what is outside its buttons, so a view's focus ring is drawn inside it, as the kit's segmented control draws its own. */
.st-views__item:focus-visible { outline: var(--px-focus-width) solid var(--px-accent); outline-offset: calc(-1 * var(--px-focus-width)); box-shadow: none; z-index: 1; }
@media (forced-colors: active) {
  .st-views__item[aria-current="page"] { outline: 2px solid Highlight; outline-offset: -2px; }
  /* Focus, inside too, in the text colour: told apart from the current view's Highlight. */
  .st-views__item:focus-visible { outline: var(--px-focus-width) solid CanvasText; outline-offset: calc(-1 * var(--px-focus-width)); }
}

/* ── His own: a task he placed, said in words and by the pin, not by colour alone. ── */
.st-home__mine { flex: none; display: inline-flex; align-items: center; gap: 2px; font-size: var(--px-text-xs); color: var(--px-text-secondary); }
.st-home__mineicon { display: inline-flex; color: var(--px-accent-text); }
.st-home__hint { font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-home__weekdetail { color: var(--px-text-muted); font-weight: 400; }

/* ── Plan: its settings, its phases named once over their weeks, a week's papers. ── */
.st-plan__phases { display: grid; gap: var(--px-space-4); }
.st-plan__phase { display: grid; gap: var(--px-space-1); min-width: 0; }
.st-plan__phaseh { font-weight: 600; }
.st-plan__weekpapers { flex: 1; min-width: 0; color: var(--px-text-muted); overflow-wrap: anywhere; }
.st-plan__weekpapers:empty { visibility: hidden; }
.st-plan__setrow { display: flex; align-items: center; flex-wrap: wrap; gap: var(--px-space-2) var(--px-space-3); }
.st-plan__spare { display: flex; align-items: center; flex-wrap: wrap; gap: var(--px-space-2) var(--px-space-3); font-size: var(--px-text-sm); color: var(--px-text-secondary); }

/* ── New Plan's form and Add Break's preview (the kit's dialog, wide): dates side by side, time off as ranges, the papers in their order. ── */
.st-ask__form { display: grid; gap: var(--px-space-3); }
.st-ask__dates { display: flex; flex-wrap: wrap; gap: var(--px-space-3); }
.st-ask__dates > .st-ask__field { flex: 1 1 14rem; min-width: 0; }
.st-ask__offbox, .st-ask__paperbox { display: grid; gap: var(--px-space-2); }
.st-ask__offs { display: grid; gap: var(--px-space-2); }
.st-ask__off { display: flex; align-items: center; flex-wrap: wrap; gap: var(--px-space-2); }
.st-ask__to, .st-ask__none { color: var(--px-text-muted); font-size: var(--px-text-sm); }
.st-ask__papers { display: grid; gap: 1px; }
.st-ask__paper { display: flex; align-items: center; gap: var(--px-space-2); min-height: var(--px-control-h); padding: 0 var(--px-space-2); border-radius: var(--px-radius-md); background: var(--px-bg-inset); }
.st-ask__paperdrag { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--px-space-2); align-self: stretch; cursor: grab; }
.st-ask__papername { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.st-ask__preview { display: grid; gap: var(--px-space-2); padding-top: var(--px-space-3); border-top: 1px solid var(--px-divider); }
.st-ask__previewh { font-weight: 600; }
.st-ask__previewwords { font-size: var(--px-text-sm); color: var(--px-text-secondary); }
.st-ask__previewweeks { display: grid; gap: var(--px-space-3); max-height: 22rem; overflow-y: auto; }
`;
