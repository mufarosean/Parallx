// drawer.js — what the Budget's three drawers (transaction, asset or debt,
// goal) share: the labelled field. Each field's control is also put in the
// scene (docs/SELF_DESCRIBING_UI_DESIGN.md step 7) as `<scope>.<label slug>`,
// under the drawer's own surface: an input or textarea as an input, a
// makeDropdown wrapper as a select, both with their value as state.

export function drawerField(api, scope, labelText, control, hint) {
  const f = document.createElement('label'); f.className = 'budget-field';
  api.ui.createBlock(f, 'span', { className: 'budget-field-label', text: labelText });
  f.appendChild(control);
  if (hint) api.ui.createBlock(f, 'span', { className: 'budget-field-hint', text: hint });
  const typed = control.tagName === 'INPUT' || control.tagName === 'TEXTAREA';
  api.ui.declareControl(control, {
    id: `${scope}.${api.ui.sceneSlug(labelText)}`,
    label: labelText,
    kind: typed ? 'input' : 'select',
    ...(hint ? { hint } : {}),
    state: () => ({ kind: 'value', value: String(control.value ?? '') }),
  });
  return f;
}

/**
 * A drawer is a popover over a place: when it closes the keys go back to what
 * opened it, else the same control drawn again (its kit id, or the same
 * transaction's row), else the page's title. Call when the drawer opens (the
 * opener has the keys then); run what it returns when the drawer closes.
 */
export function keysBack(opener = document.activeElement) {
  const by = ['data-px-id', 'data-tx-id'].find((a) => opener?.hasAttribute?.(a));
  const key = by ? opener.getAttribute(by) : null;
  // Its own page: with two Budget tabs side by side, the other's controls are not this one's.
  const page = opener?.closest?.('.budget-editor') || document.querySelector('.budget-editor');
  // A row's neighbours, read now: a row confirmed or deleted is gone by the time the keys come back, and they go to the next row (else the one before).
  const near = [];
  if (by && opener?.parentElement) {
    const rows = [...opener.parentElement.querySelectorAll(`[${by}]`)];
    const at = rows.indexOf(opener);
    if (at >= 0) near.push(...rows.slice(at + 1, at + 2), ...rows.slice(Math.max(0, at - 1), at).reverse());
  }
  const nearKeys = near.map((el) => el.getAttribute(by));
  return () => requestAnimationFrame(() => {
    const now = document.activeElement;
    if (now && now !== document.body && now.isConnected) return; // something else took them meanwhile
    if (opener?.isConnected) { opener.focus(); return; }
    if (!page?.isConnected) return;
    const again = by ? [key, ...nearKeys].map((k) => page.querySelector(`[${by}="${CSS.escape(k)}"]`)).find(Boolean) : null;
    if (again) { again.focus(); return; }
    const title = page.querySelector('.px-page-header__title');
    if (title) { if (!title.hasAttribute('tabindex')) title.tabIndex = -1; title.focus({ preventScroll: true }); }
  });
}

/**
 * An empty drawer over the page, open: its title, Close, Escape and a press
 * beside it to leave, Tab kept inside, and the keys given back when it closes.
 * `answers` puts Cancel and the one that saves at its foot; Enter in a field saves too.
 */
export function openDrawer(api, { id, title }) {
  const giveBack = keysBack();
  const make = (host, tag, className, text) => api.ui.createBlock(host, tag, { className, text });
  const press = (button, run) => button.addEventListener('click', run);
  const overlay = make(document.body, 'div', 'budget-drawer-overlay');
  const drawer = make(overlay, 'div', 'budget-drawer');
  drawer.setAttribute('role', 'dialog'); drawer.setAttribute('aria-modal', 'true'); drawer.setAttribute('aria-label', title);
  api.ui.createSurface(drawer, { id, owner: 'budget', label: title });
  const tabs = api.ui.keepTabInside(drawer);
  const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); };
  function close() { tabs.dispose(); overlay.remove(); document.removeEventListener('keydown', onKey); giveBack(); }
  overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  const head = make(drawer, 'div', 'budget-drawer-head');
  const name = make(head, 'div', 'budget-drawer-title', title);
  name.setAttribute('role', 'heading'); name.setAttribute('aria-level', '3');
  press(api.ui.createIconButton(head, { id: `${id}.close`, icon: 'x', title: 'Close' }), close);
  const form = make(drawer, 'div', 'budget-drawer-body');
  const field = (label, control, host = form) => { host.appendChild(drawerField(api, id, label, control)); return control; };
  return {
    close, field, form,
    row: () => make(form, 'div', 'budget-field-row'),
    input(label, attrs, host) {
      const input = document.createElement('input');
      input.className = 'budget-input';
      for (const [k, v] of Object.entries(attrs)) if (k === 'value') input.value = v; else input.setAttribute(k, v);
      return field(label, input, host);
    },
    answers(label, icon, save) {
      const foot = make(drawer, 'div', 'budget-drawer-foot px-btn-row px-btn-row--fill');
      press(api.ui.createButton(foot, { id: `${id}.cancel`, label: 'Cancel' }), close);
      press(api.ui.createButton(foot, { id: `${id}.save`, label, icon, kind: 'primary' }), save);
      form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); save(); } });
    },
  };
}

/**
 * A drawer that is a form: `build` (drawer) fills it and returns `save` (now,
 * an ISO time) => the control that is missing something, or null once saved.
 * `deps.changed` runs after a save.
 */
export function openForm(api, deps, { id, title, add }, build) {
  const drawer = openDrawer(api, { id, title });
  const save = build(drawer);
  drawer.form.addEventListener('input', (e) => e.target.removeAttribute('aria-invalid'));
  let saving = false;
  drawer.answers(add ? title : 'Save', add ? 'plus' : 'check', async () => {
    if (saving) return; // a double click saves once
    saving = true;
    try {
      const missing = await save(new Date().toISOString());
      if (missing) { missing.setAttribute('aria-invalid', 'true'); missing.focus(); return; }
      drawer.close();
      deps.changed();
    } catch (e) { void api.window?.showErrorMessage?.('Could not save: ' + (e instanceof Error ? e.message : String(e))); }
    finally { saving = false; }
  });
}
