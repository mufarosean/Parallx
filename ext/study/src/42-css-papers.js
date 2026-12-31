// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 42: CSS OF PAPERS — the list by section, the paper open beside it,
// the whole exam's files under them
// ═══════════════════════════════════════════════════════════════════════════════
//
// Written into the same <style id="study-styles"> as 40-css.js (injectStyles
// adds it after its own rules). Papers (62-papers.js) sits in Home's frame
// (.st-home, .st-home__in) and keeps Home's measure and rhythm: two columns
// on a wide pane, one under the other on a narrow one.

const ST_CSS_PAPERS = `
/* ── Papers: the list on the left, the paper open on the right ── */
.st-papers__main { display: grid; grid-template-columns: minmax(14rem, 20rem) minmax(0, 1fr); gap: var(--px-space-8); align-items: start; }
.st-papers__main[hidden], .st-papers__whole[hidden] { display: none; }
.st-papers__list { display: grid; gap: var(--px-space-4); min-width: 0; }
.st-papers__section { display: grid; gap: var(--px-space-1); }
.st-papers__sech { font-size: var(--px-text-sm); font-weight: 500; color: var(--px-text-muted); }
.st-papers__rows { list-style: none; margin: 0; padding: 0; display: grid; }
.st-papers__pick { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: var(--px-space-3); align-items: center; width: 100%; min-height: 38px; padding: var(--px-space-1) var(--px-space-3); border-radius: var(--px-radius-md); text-align: left; }
.st-papers__pick:hover { background: var(--px-surface-hover); }
.st-papers__row--open .st-papers__pick { background: var(--px-surface-selected); }
.st-papers__mark { display: inline-flex; color: var(--px-text-muted); }
.st-papers__mark--some { color: var(--px-accent-text); }
.st-papers__mark--done { color: var(--px-success); }
.st-papers__name { min-width: 0; overflow-wrap: anywhere; }
.st-papers__day { font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-papers__add { justify-self: start; }
.st-papers__none { color: var(--px-text-muted); font-size: var(--px-text-sm); }
.st-papers__detail { min-width: 0; padding: var(--px-space-5); border-radius: var(--px-radius-xl); background: var(--px-bg-elevated); box-shadow: inset 0 0 0 1px var(--px-border); }
.st-papers__detail .st-paper { gap: var(--px-space-3); }
.st-papers__detail .st-paper__head { flex-wrap: nowrap; align-items: center; justify-content: space-between; }
.st-papers__whole { display: grid; gap: var(--px-space-3); padding-top: var(--px-space-4); border-top: 1px solid var(--px-divider); }
@container st-home (max-width: 40rem) {
  .st-papers__main { grid-template-columns: 1fr; gap: var(--px-space-5); }
}
`;
