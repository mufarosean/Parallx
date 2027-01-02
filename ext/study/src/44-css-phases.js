// ═══════════════════════════════════════════════════════════════════════════
// SECTION 44: STYLES — a plan's phases, and the plan's form
// ═══════════════════════════════════════════════════════════════════════════

const ST_CSS_CAMPAIGN = `
/* A phase in a week's row reads as text; it is a button, and says so when it is on. */
.st-plan__weekphases .st-plan__phase { padding: 0 var(--px-space-1); margin: 0 calc(-1 * var(--px-space-1)); height: auto; font-size: inherit; color: inherit; }
.st-plan__weekphases .st-plan__phase + *, .st-plan__weekphases .st-plan__phaseword + * { margin-left: var(--px-space-3); }
.st-camp__row { display: grid; grid-template-columns: 88px minmax(0, 1fr); align-items: center; gap: var(--px-space-3); }
.st-camp__cell { display: flex; align-items: center; gap: var(--px-space-3); min-width: 0; }
.st-camp__cell > .ui-dropdown, .st-camp__cell > .ui-input-box { flex: 1; min-width: 0; }
/* A row whose answer there is none of. */
.st-camp__row[hidden] { display: none; }
.st-camp__row--top { align-items: start; }
.st-camp__row--top > .st-ask__label { line-height: var(--px-control-h); }
.st-camp__cell--list { flex-direction: column; align-items: stretch; gap: var(--px-space-2); }
.st-camp__cell--list > .px-btn, .st-form__foot { align-self: flex-start; }
.st-camp__cell--list > .st-ask__offs:empty, .st-camp__cell--list > .st-ask__none:empty { display: none; }
.st-form__foot { display: flex; align-items: center; gap: var(--px-space-1); margin-inline-start: calc(-1 * var(--px-space-2)); }
.st-form__hours { display: grid; gap: var(--px-space-2); padding-top: var(--px-space-2); border-top: 1px solid var(--px-divider); }
.st-form__catches { display: flex; flex-wrap: wrap; gap: var(--px-space-2) var(--px-space-4); }
.st-form__pace { display: inline-flex; align-items: center; gap: var(--px-space-2); }
.st-form__versions { flex: 1; min-width: 0; }
.st-form__phases { display: grid; container-type: inline-size; }
.st-form__phases:empty { display: none; }
.st-form__phase { display: grid; gap: var(--px-space-2); padding: var(--px-space-3) 0; border-top: 1px solid var(--px-divider); }
.st-form__phase:first-child { border-top: 0; padding-top: 0; }
.st-form__phaseline { display: flex; align-items: center; gap: var(--px-space-2); min-width: 0; }
.st-form__phaseline > .ui-input-box { flex: 1 1 9rem; min-width: 0; }
.st-form__phaselow { padding-inline-start: calc(9px + var(--px-space-2)); }
.st-form__work { flex: 1 1 auto; min-width: 0; justify-content: flex-start; }
.st-form__work .px-btn__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-form__phaselow > .ui-dropdown { flex: 0 0 9.5rem; }
.st-form__fit { flex: 0 0 5.5rem; text-align: end; font-size: var(--px-text-sm); color: var(--px-text-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-form__fit--over { color: var(--px-danger); font-weight: 600; }
@container (max-width: 480px) { .st-form__phaseline { flex-wrap: wrap; } }
@container (max-width: 420px) { .st-camp__row { grid-template-columns: 1fr; gap: var(--px-space-1); } }
`;
