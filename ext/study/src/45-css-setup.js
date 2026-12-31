// ═══════════════════════════════════════════════════════════════════════════
// SECTION 45: STYLES — setting up a subject
// ═══════════════════════════════════════════════════════════════════════════

const ST_CSS_SETUP = `
.st-setup__table { margin-top: var(--px-space-4); container-type: inline-size; }
.st-setup__row { display: grid; grid-template-columns: minmax(0, 2.4fr) repeat(5, minmax(0, 1fr)); align-items: center; gap: var(--px-space-3); min-height: var(--px-control-h); border-top: 1px solid var(--px-divider); }
.st-setup__head { border-top: 0; color: var(--px-text-muted); font-size: var(--px-text-sm); }
.st-setup__name { display: flex; align-items: center; gap: var(--px-space-2); min-width: 0; cursor: grab; }
.st-setup__head .st-setup__cell:first-child, .st-setup__whole .st-setup__cell:first-child { padding-left: calc(9px + var(--px-space-2)); }
.st-setup__pname { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-setup__cell { display: inline-flex; align-items: center; }
.st-setup__yes { display: inline-flex; color: var(--px-success); }
.st-setup__no { color: var(--px-text-muted); }
.st-setup__whole .st-setup__wide { grid-column: span 5; }
.st-setup__offs:empty { display: none; }
.st-setup__days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--px-space-2); flex: 1; }
.st-setup__doing { font-size: var(--px-text-sm); color: var(--px-text-muted); margin-top: var(--px-space-3); }
.st-setup__doing:empty { display: none; }
.st-setup__loose { margin-top: var(--px-space-3); }
.st-setup__file { display: flex; align-items: center; gap: var(--px-space-3); margin-top: var(--px-space-3); }
.st-setup__fname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@container (max-width: 480px) { .st-setup__row { gap: var(--px-space-1); font-size: var(--px-text-sm); } }
`;
