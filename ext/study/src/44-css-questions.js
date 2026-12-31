// ═══════════════════════════════════════════════════════════════════════════
// SECTION 44: CSS OF QUESTIONS — the filters, the list, New Quiz
// ═══════════════════════════════════════════════════════════════════════════
//
// Written into the same <style id="study-styles"> as 40-css.js. Questions
// (63-questions.js) sits in Home's frame and keeps its measure.

const ST_CSS_QUESTIONS = `
.st-qs__bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--px-space-2); }
.st-qs__search { display: flex; flex: 1 1 9rem; min-width: 8rem; max-width: 16rem; }
.st-qs__search input { width: 100%; height: var(--px-control-h); }
.st-qs__n { font-size: var(--px-text-sm); color: var(--px-text-muted); font-variant-numeric: tabular-nums; }
.st-qs__filters, .st-qs__picked { flex: 1 1 0; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: var(--px-space-2); min-height: var(--px-control-h); }
.st-qs__filters[hidden], .st-qs__picked[hidden], .st-qs__main[hidden], .st-quiz__row[hidden] { display: none; }
.st-qs__main { display: grid; gap: var(--px-space-4); }
.st-qs__list { list-style: none; margin: 0; padding: var(--px-space-1) var(--px-space-3); border-radius: var(--px-radius-xl); background: var(--px-bg-elevated); box-shadow: inset 0 0 0 1px var(--px-border); }
.st-qs__row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; column-gap: var(--px-space-1); border-radius: var(--px-radius-md); }
.st-qs__row + .st-qs__row { border-top: 1px solid var(--px-divider); }
.st-qs__row--on { background: var(--px-surface-selected); }
.st-qs__open { display: grid; grid-template-columns: minmax(0, 1fr) 5.5rem 9rem 4.5rem 3.5rem; column-gap: var(--px-space-3); align-items: center; width: 100%; min-height: 40px; padding: 0 var(--px-space-2); border-radius: var(--px-radius-md); text-align: left; }
.st-qs__open:hover { background: var(--px-surface-hover); }
.st-qs__title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-qs__cell { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-qs__cell--day { text-align: right; }
.st-qs__cell--good { color: var(--px-success); }
.st-qs__cell--middling { color: var(--px-warning); }
.st-qs__cell--poor { color: var(--px-danger); }
.st-qs__star--on { color: var(--px-warning); }
.st-qs__star--on svg { fill: currentColor; }
.st-qs__more { opacity: 0; }
.st-qs__row:hover .st-qs__more, .st-qs__row:focus-within .st-qs__more, [data-input-modality="touch"] .st-qs__more { opacity: 1; }
@container st-home (max-width: 44rem) {
  .st-qs__open { grid-template-columns: minmax(0, 1fr) auto; row-gap: 0; padding-block: var(--px-space-1); }
  .st-qs__title { grid-column: 1 / -1; white-space: normal; }
  .st-qs__cell--kind, .st-qs__cell--day { display: none; }
  .st-qs__cell--result { text-align: right; }
}
.st-quiz { display: grid; gap: var(--px-space-3); padding: var(--px-space-1); }
.st-quiz__row { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr); align-items: center; gap: var(--px-space-3); min-height: var(--px-control-h); }
.st-quiz__label { font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-quiz__row .ui-dropdown { width: 100%; }
.st-quiz__area { display: grid; gap: var(--px-space-1); }
.st-quiz__area textarea { width: 100%; min-height: 6rem; resize: vertical; box-sizing: border-box; padding: var(--px-space-2); border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-inset); color: var(--px-text); font: inherit; }
`;
