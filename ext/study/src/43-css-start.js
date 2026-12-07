// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 43: CSS OF THE STUDY BAR — what Study puts in the bar over the material
// ═══════════════════════════════════════════════════════════════════════════════
//
// Written into the same <style id="study-styles"> as 40-css.js. The bar's
// frame (one line under the tabs, its padding, surface and divider) is the
// core's (.px-editor-bar); Study sets only how its words sit in it
// (74-start.js): the timer in even figures, the task cut short before the
// controls are, Stop and Done at the end.

const ST_CSS_START = `
/* ── The Study bar over the material ── */
.st-start__time { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--px-text); white-space: nowrap; }
.st-start__paused, .st-start__progress { color: var(--px-text-secondary); white-space: nowrap; }
.st-start__task { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--px-text); }
.st-start__paused:empty, .st-start__idle:empty { display: none; }
.st-start__gap { flex: 1 1 0; min-width: 0; }
`;
