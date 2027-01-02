// study-setup-steps.mjs: New Subject as a person fills it in, for every Study probe that sets a subject up
//
// New Subject is one form (ext/study/src/62-setup.js): the folder, a name, the
// days and hours, his questions. What the folder holds is read by itself, the
// syllabus in it too, and stands in a table; Create makes the subject and,
// given an exam date, its plan. A probe says what is its own (the folder, the
// papers it expects); how the form is reached and pressed is here alone.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) {
  const end = Date.now() + ms;
  for (;;) {
    let v = null;
    try { v = await fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(step);
  }
}

const FORM = '[role="dialog"]:has([data-px-id="study.subject.folder"])';
const part = (page, id) => page.locator(`[data-px-id="${id}"]`).locator('visible=true').first();
/** Is New Subject on screen? */
export const subjectFormOpen = (page) => page.evaluate((css) => [...document.querySelectorAll(css)].some((n) => n.getClientRects().length > 0), FORM);
/** Every word on New Subject, for a message. */
export const subjectFormText = (page) => page.evaluate((css) => { const n = [...document.querySelectorAll(css)].find((x) => x.getClientRects().length); return n ? String(n.innerText).replace(/\s+/g, ' ').trim() : ''; }, FORM);

/** New Subject opened by its command (or by `open`, a probe's own way in). */
export async function openSubjectForm(page, open = null) {
  if (open) await open();
  else await page.evaluate(() => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.newSubject').catch(() => {}); });
  if (!(await until(() => subjectFormOpen(page)))) throw new Error('New Subject did not open');
  await sleep(300);
}

/** One of a drop-down's choices, pressed: throws with what it offers when `label` is not there. */
export async function chooseInForm(page, id, label) {
  const item = '.ui-dropdown__item';
  await part(page, id).click();
  await page.locator(item).locator('visible=true').first().waitFor({ timeout: 4000 });
  const offered = (await page.locator(item).locator('visible=true').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  const at = offered.indexOf(label);
  if (at < 0) { await page.keyboard.press('Escape'); throw new Error(`"${label}" is not offered (${id}): ${offered.join(' | ').slice(0, 300)}`); }
  await page.locator(item).locator('visible=true').nth(at).click();
  await sleep(250);
  return offered;
}

/** A date typed into one of the form's date fields (YYYY-MM-DD), through the month it opens. Returns the words the field then shows. */
export async function typeFormDate(page, id, iso) {
  await part(page, id).click();
  const box = page.locator('[role="dialog"][aria-label^="Choose"] input').locator('visible=true').first();
  await box.click({ timeout: 4000 });
  await page.keyboard.press('Control+A');
  await page.keyboard.type(iso);
  await page.keyboard.press('Enter');
  await sleep(250);
  return (await part(page, id).innerText()).replace(/\s+/g, ' ').trim();
}

/** A field typed over: the input itself, or the one inside it. */
export async function typeFormField(page, id, text) {
  const n = part(page, id);
  const f = (await n.evaluate((e) => e.tagName)) === 'INPUT' ? n : n.locator('input').first();
  await f.click();
  await page.keyboard.press('Control+A');
  if (String(text)) await page.keyboard.type(String(text)); else await page.keyboard.press('Delete');
  await sleep(120);
}

/** What was found, a row a paper in the form's order: [{ name, guide, source, notes, questions, problems }], its line for the whole exam and the files it asks about. */
export const formFound = (page) => page.evaluate((css) => {
  const form = [...document.querySelectorAll(css)].find((n) => n.getClientRects().length);
  if (!form) return null;
  const text = (n) => String(n?.textContent || '').replace(/\s+/g, ' ').trim();
  const rows = [...form.querySelectorAll('.st-setup__list .st-setup__row')].map((r) => {
    const cells = [...r.querySelectorAll('.st-setup__cell')];
    const has = (i) => /Found/.test(text(cells[i]));
    const n = (i) => Number(text(cells[i])) || 0;
    return { name: r.getAttribute('data-name'), guide: has(1), source: has(2), notes: has(3), questions: n(4), problems: n(5) };
  });
  return { rows, whole: text(form.querySelector('.st-setup__wide')), asked: [...form.querySelectorAll('.st-setup__fname')].map(text) };
}, FORM);

/** The form once it lists these papers in this order (a syllabus gives the order once it is read). Null when it does not in time. */
export const formLists = (page, names, ms = 25_000) => until(async () => { const f = await formFound(page); return f && JSON.stringify(f.rows.map((r) => r.name)) === JSON.stringify(names) ? f : null; }, ms, 200);

/** Create pressed, and the form gone. Throws with what the form says when it stays. */
export async function createFromForm(page, ms = 60_000) {
  await part(page, 'study.subject.confirm').click();
  if (!(await until(async () => !(await subjectFormOpen(page)), ms, 250))) throw new Error(`New Subject stayed after Create: ${(await subjectFormText(page)).slice(-300)}`);
  await sleep(300);
}

const PLAN = '[role="dialog"]:has([data-px-id="study.newPlan.name"])';
const planFormOpen = (page) => page.evaluate((css) => [...document.querySelectorAll(css)].some((n) => n.getClientRects().length > 0), PLAN);

/**
 * The plan's form, which opens after New Subject: its dates and hours typed,
 * `phases` by Suggest, and Create; with no exam it is let go. True when a
 * plan was made.
 */
export async function planFromForm(page, { start, exam, hours } = {}) {
  if (!(await until(() => planFormOpen(page), 20_000))) throw new Error('the plan\'s form did not open after New Subject');
  await sleep(1200);
  if (!exam) { await page.locator(`${PLAN} button`).filter({ hasText: /^Cancel$/ }).first().click(); await until(async () => !(await planFormOpen(page)), 5000); return false; }
  if (start) await typeFormDate(page, 'study.newPlan.start', start);
  await typeFormDate(page, 'study.newPlan.exam', exam);
  for (const [day, h] of Object.entries(hours || {})) await typeFormField(page, `study.newPlan.hours.${day}`, h);
  await sleep(400); await part(page, 'study.newPlan.suggest').click();
  if (!(await until(() => page.evaluate(() => !!document.querySelector('.st-form__phase')), 8000))) throw new Error('Suggest gave no phases');
  await sleep(400); await page.locator(`${PLAN} .px-btn--primary`).first().click();
  if (!(await until(async () => !(await planFormOpen(page)), 30_000, 250))) throw new Error(`the plan's form stayed after Create: ${await page.evaluate(() => document.querySelector('.st-ask__why')?.textContent || '')}`);
  await sleep(300); return true;
}

/**
 * A subject set up through the form: { folder (from the workspace's root, as
 * offered), name, questions (a database's title), exam and start (dates),
 * hours ({ Mon: 2 … }), papers (their names in the order the form must come to
 * list them) }, each only when given. `onRead(found)` runs once the papers are
 * listed, `beforeCreate` just before Create. Returns what the form had found.
 */
export async function setUpSubject(page, { open = null, folder, name, questions, exam, start, hours, papers = null, onRead = null, beforeCreate = null } = {}) {
  await openSubjectForm(page, open);
  if (folder !== undefined) await chooseInForm(page, 'study.subject.folder', folder || 'Choose a folder');
  if (questions) await chooseInForm(page, 'study.subject.questions', questions);
  let found = null;
  if (papers) {
    found = await formLists(page, papers);
    if (onRead) await onRead(found);
    if (!found) throw new Error(`New Subject does not list the papers ${papers.join(', ')} (it lists ${((await formFound(page))?.rows || []).map((r) => r.name).join(', ') || 'none'})`);
  }
  if (name) await typeFormField(page, 'study.subject.name', name);
  if (beforeCreate) await beforeCreate();
  found = (await formFound(page)) || found;
  await createFromForm(page);
  await planFromForm(page, { start, exam, hours });
  return found;
}

/**
 * Problems put on papers in Study's own record, with the app closed: `d` its
 * open database, `list` [{ paperId, title }]. A problem is a question
 * answered on a sheet, its worked solution from column H on. Returns their ids.
 */
export function addProblems(d, list, { label = 'Probe workbook', now = Date.now() } = {}) {
  const cell = (v) => ({ v, t: typeof v === 'number' ? 2 : 1 });
  const question = d.prepare("INSERT INTO st_questions (material_id, concept_id, format, stem, answer, origin, paper_id, created_at) VALUES (0, 0, 'sheet', ?, '', 'sheet', ?, ?)");
  const sheet = d.prepare("INSERT INTO st_sheets (question_id, workbook, solution_col, kind, source, source_label, grp, grp_label) VALUES (?, ?, 7, 'quant', 'rf', ?, ?, ?)");
  return list.map(({ paperId, title }, i) => {
    const id = Number(question.run(title, paperId, now - (list.length - i) * 86400000).lastInsertRowid);
    const paper = String(d.prepare('SELECT name FROM st_papers WHERE id = ?').get(paperId)?.name || '');
    const book = { id: 'wb', sheetOrder: ['s1'], sheets: { s1: { id: 's1', name: 'Sheet1', rowCount: 40, columnCount: 14, cellData: {
      0: { 0: cell(title), 7: cell('SOLUTION') }, 2: { 1: cell('Given the following information:') }, 4: { 1: cell('Accident Year'), 2: cell('Reported') },
      5: { 1: cell(2021), 2: cell(1200), 7: cell('Ultimate'), 8: cell(1500) }, 7: { 1: cell('Question: estimate the ultimate loss.') } } } } };
    sheet.run(id, JSON.stringify(book), label, paper.toLowerCase().replace(/[^a-z0-9]+/g, ''), paper);
    return id;
  });
}
