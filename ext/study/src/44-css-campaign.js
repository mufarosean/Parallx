// ═══════════════════════════════════════════════════════════════════════════
// SECTION 44: STYLES — a plan's phases and the campaign's dialog
// ═══════════════════════════════════════════════════════════════════════════

const ST_CSS_CAMPAIGN = `
/* A phase in a week's row reads as text; it is a button, and says so when it is on. */
.st-plan__weekphases .st-plan__phase { padding: 0 var(--px-space-1); margin: 0 calc(-1 * var(--px-space-1)); height: auto; font-size: inherit; color: inherit; }
.st-plan__weekphases .st-plan__phase + *, .st-plan__weekphases .st-plan__phaseword + * { margin-left: var(--px-space-3); }
.st-camp__row { display: grid; grid-template-columns: 88px minmax(0, 1fr); align-items: center; gap: var(--px-space-3); }
.st-camp__cell { display: flex; align-items: center; gap: var(--px-space-3); min-width: 0; }
.st-camp__cell > .ui-dropdown, .st-camp__cell > .px-input, .st-camp__cell > .ui-input { flex: 1; min-width: 0; }
.st-camp__cover { font-size: var(--px-text-sm); color: var(--px-text-muted); }
@container (max-width: 420px) { .st-camp__row { grid-template-columns: 1fr; gap: var(--px-space-1); } }
`;
