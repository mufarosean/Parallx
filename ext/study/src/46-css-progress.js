// ═══════════════════════════════════════════════════════════════════════════
// SECTION 44: CSS OF PROGRESS — its blocks, the weeks' bars, the papers' lines
// ═══════════════════════════════════════════════════════════════════════════
//
// Written into the same <style id="study-styles"> as 40-css.js. The page and
// its header are Home's; a paper's bar is the kit's (.px-stacked-bar).

const ST_CSS_PROGRESS = `
/* No actions beside the views: their edge is the page's own. */
.st-home__side:not(:has(.px-page-header__actions button)) { margin-inline-end: 0; }
.st-prog__main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(14rem, 16rem); gap: var(--px-space-5); align-items: start; }
.st-prog__main[hidden], .st-prog__card[hidden] { display: none; }
.st-prog__col { display: grid; gap: var(--px-space-5); min-width: 0; }
.st-prog__card { display: grid; gap: var(--px-space-4); min-width: 0; padding: var(--px-space-5); border: 1px solid var(--px-border); border-radius: var(--px-radius-xl); background: var(--px-bg-elevated); }
.st-prog__top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--px-space-2); }
.st-prog__title { margin: 0; font-size: var(--px-text-md); font-weight: 600; }
.st-prog__body { display: grid; gap: var(--px-space-3); min-width: 0; }
.st-prog__plot { display: flex; align-items: stretch; gap: var(--px-space-2); height: 10rem; }
.st-prog__week { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; gap: var(--px-space-2); min-width: 0; }
.st-prog__rise { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; width: 100%; min-height: 0; }
.st-prog__bar { flex: none; height: calc((100% - 1.5rem) * var(--st-part, 0)); width: min(100%, 2.75rem); min-height: 2px; border-radius: var(--px-radius-sm) var(--px-radius-sm) 0 0; background: var(--px-accent); }
.st-prog__week:hover .st-prog__bar { background: var(--px-accent-hover); }
.st-prog__value, .st-prog__weekname, .st-prog__legend { font-size: var(--px-text-xs); color: var(--px-text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-prog__value { flex: none; margin-bottom: var(--px-space-1); }
.st-prog__legend { display: flex; flex-wrap: wrap; gap: var(--px-space-1) var(--px-space-4); }
.st-prog__key { display: inline-flex; align-items: center; gap: var(--px-space-1); }
.st-prog__papers, .st-prog__list { list-style: none; margin: 0; padding: 0; }
.st-prog__list--long { max-height: 15rem; overflow-y: auto; }
.st-prog__papers > li + li, .st-prog__list > li + li { border-top: 1px solid var(--px-divider); }
.st-prog__paper { display: grid; grid-template-columns: 9rem minmax(0, 1fr) 4.5rem; align-items: center; gap: var(--px-space-4); width: 100%; padding: var(--px-space-2) 0; text-align: start; }
.st-prog__papername, .st-prog__rowname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-prog__figure { color: var(--px-text-muted); font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; text-align: end; white-space: nowrap; }
.st-prog__row { display: flex; align-items: center; gap: var(--px-space-2); width: 100%; padding: var(--px-space-2) 0; font-size: var(--px-text-sm); text-align: start; }
.st-prog__rowname { flex: 1; min-width: 0; }
.st-prog__open { color: var(--px-accent-text); font-size: var(--px-text-xs); font-weight: 600; }
.st-prog__big { font-family: var(--px-font-display); font-size: var(--px-text-3xl); line-height: 1; }
.st-prog__due { display: flex; align-items: center; justify-content: space-between; gap: var(--px-space-3); }
.st-prog__none { color: var(--px-text-muted); }
@container st-home (max-width: 44rem) {
  .st-prog__main { grid-template-columns: minmax(0, 1fr); }
  .st-prog__paper { grid-template-columns: minmax(0, 1fr) 4.5rem; }
  .st-prog__paper .px-stacked-bar { grid-column: 1 / -1; grid-row: 2; }
}
@media (forced-colors: active) {
  .st-prog__bar { background: Highlight; }
}
`;
