// header-search.js — the search in a page's header, for Transactions and
// Merchants and Rules: an icon that becomes a field in its own place. Escape
// clears it and gives the keys back to the icon; left empty, it closes itself.

/**
 * `button` () => the icon; `id` the field's id in the scene; `label`,
 * `placeholder` its words. `onType` (text) on each keystroke, `onClear` () on
 * Escape. Returns { open (value, takeKeys), focus () => whether it was open, dispose }.
 */
export function headerSearch(api, { button, id, label, placeholder, onType, onClear }) {
  let field = null, slot = null;
  function close(keys) {
    if (!field) return;
    const icon = button();
    field.dispose(); field = null; slot.remove();
    if (icon) { icon.hidden = false; if (keys) icon.focus(); }
  }
  return {
    open(value = '', takeKeys = true) {
      const icon = button();
      if (!icon || field) return;
      slot = api.ui.createBlock(null, 'span', { className: 'budget-tx-search' });
      icon.before(slot);
      icon.hidden = true;
      field = api.ui.createInput(slot, { id, label, placeholder, value });
      const input = slot.querySelector('input');
      input.addEventListener('input', () => onType(input.value));
      input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(true); onClear(); } });
      input.addEventListener('blur', () => { if (!input.value.trim()) close(false); });
      if (takeKeys) input.focus();
    },
    focus() { if (field) slot.querySelector('input').focus(); return !!field; },
    dispose() { field?.dispose(); field = null; },
  };
}
