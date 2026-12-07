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
.st-papers__h { font: 600 var(--px-text-base)/var(--px-leading-tight) var(--px-font-ui); color: var(--px-text); }
.st-papers__section { display: grid; gap: var(--px-space-1); }
.st-papers__sech { font-size: var(--px-text-sm); font-weight: 500; color: var(--px-text-secondary); padding: 0 var(--px-space-2); }
.st-papers__rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 0; }
.st-papers__row { display: grid; gap: 0; padding: var(--px-space-1) 0; border-radius: var(--px-radius-md); }
.st-papers__row--open { background: var(--px-accent-faint); box-shadow: inset 0 0 0 1px var(--px-accent-soft); }
.st-papers__pick { justify-content: flex-start; width: 100%; text-align: left; font-weight: 500; }
.st-papers__pick .px-btn__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-papers__row--open .st-papers__pick { color: var(--px-accent-text); }
.st-papers__line { font-size: var(--px-text-sm); color: var(--px-text-muted); padding: 0 var(--px-space-2); }
.st-papers__row--done .st-papers__line { color: var(--px-text-secondary); }
.st-papers__add { justify-self: start; }
.st-papers__none { color: var(--px-text-muted); font-size: var(--px-text-sm); }
.st-papers__detail { display: grid; gap: var(--px-space-4); min-width: 0; padding: var(--px-space-5); border-radius: var(--px-radius-lg); background: var(--px-bg-elevated); box-shadow: inset 0 0 0 1px var(--px-divider); }
.st-papers__acts { display: flex; flex-wrap: wrap; gap: var(--px-space-2); align-items: center; }
.st-papers__itemsh { font-size: var(--px-text-sm); font-weight: 500; color: var(--px-text-secondary); }
.st-papers__items { list-style: none; margin: calc(-1 * var(--px-space-3)) 0 0; padding: 0; display: grid; gap: 0; }
.st-papers__item { display: flex; align-items: center; gap: var(--px-space-1); min-width: 0; }
.st-papers__itemkind { flex: none; width: 4rem; font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-papers__itemname { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: var(--px-text-sm); }
.st-papers__wholeitem { display: inline-flex; align-items: center; gap: 0; }
.st-papers__pages { display: flex; align-items: center; gap: var(--px-space-2); }
.st-papers__whole { display: grid; gap: var(--px-space-2); padding-top: var(--px-space-4); border-top: 1px solid var(--px-divider); }
.st-papers__wholefiles { display: flex; flex-wrap: wrap; gap: var(--px-space-2); }
@container st-home (max-width: 40rem) {
  .st-papers__main { grid-template-columns: 1fr; gap: var(--px-space-5); }
}
`;
