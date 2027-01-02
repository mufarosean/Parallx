// companion-page.mjs — a helper of the companion probes: how a run is opened
// on Companion, and what its menu offers (the page of 2027-01-02: a run is a
// line, its steps are under it, a step's calls open to the raw text, and what
// is rare is in the run's ⋯). Not a probe.

/** Opens every step and every call of the run on that card, so all it kept is on the page. */
export async function openSteps(page, n) {
  for (let pass = 0; pass < 4; pass++) {
    const pressed = await page.evaluate((n) => {
      const card = Array.from(document.querySelectorAll(`[data-px-id="agents.run.card.${n}"]`)).find((e) => e.getClientRects().length);
      const shut = Array.from(card?.querySelectorAll('[data-px-id="agents.feed.list"] [role="button"][aria-expanded="false"]') ?? []).map((e) => e.getAttribute('data-px-id'));
      // Each press draws the steps again: the next is found anew, by its id.
      for (const id of shut) card.querySelector(`[data-px-id="${CSS.escape(id)}"]`)?.click();
      return shut.length;
    }, n);
    if (!pressed) return;
    await page.waitForTimeout(150);
  }
}

/** The words of an open menu's rows. */
const openMenuRows = (page) => page.evaluate(() => {
  const menus = Array.from(document.querySelectorAll('[role="menu"]')).filter((m) => m.getClientRects().length);
  return Array.from(menus.pop()?.querySelectorAll('[role^="menuitem"]') ?? []).map((r) => (r.textContent || '').trim());
});

/** What the run's ⋯ offers, by its labels: opened, read and shut again. */
export async function runMenu(page, n) {
  const there = await page.evaluate((id) => { const e = Array.from(document.querySelectorAll(`[data-px-id="${id}"]`)).find((x) => x.getClientRects().length && !x.hidden); e?.click(); return !!e; }, `agents.run.more.${n}`);
  if (!there) return [];
  await page.waitForTimeout(250);
  const rows = await openMenuRows(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  return rows;
}

/** With the ⋯ focused, by keys only: open it, go to that row, press it. Whether it was there. */
export async function pickByKeys(page, label) {
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  const rows = await openMenuRows(page);
  if (!rows.includes(label)) { await page.keyboard.press('Escape'); return false; }
  for (let i = 0; i <= rows.length + 1; i++) {
    const on = await page.evaluate(() => (document.activeElement?.getAttribute('role')?.startsWith('menuitem') ? document.activeElement.textContent : document.querySelector('[role="menu"] .context-menu-item--focused, [role="menu"] .focused')?.textContent ?? '').trim());
    if (on === label) { await page.keyboard.press('Enter'); return true; }
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(60);
  }
  await page.keyboard.press('Escape');
  return false;
}

/** By mouse: the run's ⋯, then that row. Whether it was there. */
export async function pickByMouse(page, n, label) {
  const box = await page.evaluate((id) => { const e = Array.from(document.querySelectorAll(`[data-px-id="${id}"]`)).find((x) => x.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, `agents.run.more.${n}`);
  if (!box) return false;
  await page.mouse.move(box.x - 60, box.y); await page.waitForTimeout(150);
  await page.mouse.click(box.x, box.y); await page.waitForTimeout(300);
  const row = await page.evaluate((label) => { const e = Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]')).filter((r) => r.getClientRects().length).find((r) => r.textContent.trim() === label); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, label);
  if (!row) { await page.keyboard.press('Escape'); return false; }
  await page.mouse.click(row.x, row.y);
  return true;
}

/** Opens every run on the page, every step and every call, by pressing each one that is shut: what is under them is then on screen. */
export async function openAll(page) {
  for (let pass = 0; pass < 6; pass++) {
    const pressed = await page.evaluate(() => {
      const box = Array.from(document.querySelectorAll('[data-px-id="agents.companion"]')).find((e) => e.getClientRects().length);
      const shut = Array.from(box?.querySelectorAll('[role="button"][aria-expanded="false"]') ?? []).filter((e) => e.getClientRects().length).map((e) => e.getAttribute('data-px-id'));
      for (const id of shut) box.querySelector(`[data-px-id="${CSS.escape(id)}"]`)?.click();
      return shut.length;
    });
    if (!pressed) return;
    await page.waitForTimeout(150);
  }
}

/** Shuts every run on the page: each is a line again. */
export async function shutRuns(page) {
  await page.evaluate(() => { for (const id of Array.from(document.querySelectorAll('[data-px-id="agents.companion"] .agents-line__open[aria-expanded="true"]')).map((e) => e.getAttribute('data-px-id')).reverse()) document.querySelector(`[data-px-id="${CSS.escape(id)}"]`)?.click(); });
  await page.waitForTimeout(300);
}

/** How a run ended, as its line says it to a screen reader: Running, Done, Not done or Taken back. */
export const STATE_OF = `(el) => (/, (Running|Done|Not done|Taken back)(?:,|$)/.exec(el.querySelector('.agents-line__open')?.getAttribute('aria-label') ?? '') ?? [])[1] ?? ''`;
