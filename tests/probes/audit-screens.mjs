// audit-screens.mjs — every screen of the app a probe can walk, and how each is
// opened: the list the keyboard audit (keyboard-audit-probe.mjs) and the
// autopilot map (autopilot-map-probe.mjs) share, with the seeded workspace
// they run in. A new screen is added here once.

import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { createRequire } from 'node:module';
import { PROJECT_ROOT, cmd, openFile, tinyPdf } from './scene.mjs';
import { seedBeforeLaunch } from './audit-seed.mjs';

export const SCREENS = [
  ['boot'], ['start'], ['home.open'], ['explorer.open'], ['search.findInFiles'], ['worksheet.open'], ['planner.open'], ['planner.show', 'tasks'], ['planner.show', 'calendar'], // Planner's pages are chosen in its sidebar list now, not by tabs on the page: named here so each is still audited
  ['dashboard.open'], ['agents.show'], ['agents.showRoutines'], ['companion.openLearned'], ['tools.showInstalled'], ['chat.show'], ['agents.newRoutine'],
  ['settings.open'], ['settings.open', 'ai'], ['settings.open', 'document-reader'], ['theme-editor.open'], ['canvas.newPage'], ['planner.newTask'],
  ['workbench.view.show', 'view.terminal'], ['workbench.view.show', 'view.activityLog'], ['workbench.view.show', 'view.output'],
  ['workbench.view.show', 'view.indexingLog'], ['workbench.view.show', 'view.diagnostics'],
  ['pdf'], ['pdf.reading'], ['markdown'], ['worksheet.openScratch'], ['worksheet.newSheet', 'Audit Sheet'], ['workbench.action.quickOpen'], ['workbench.action.showCommands'],
  ['ext:workspaceGraph.open'], ['ext:budget.openTransactions'], ['ext:flashcards.open'], ['ext:conceptLab.open'],
  ['ext:media-organizer.openGrid'], ['ext:textGenerator.openHome'], ['ext:browser.newTab'], ['ext:study.open'],
  // Atelier's places share its one tab (getting around piece 4): its screens with a command of their own, audited as screens too.
  ['ext:media-organizer.openTagReview'], ['ext:media-organizer.findDuplicates'], ['ext:media-organizer.practiceSession'], ['ext:media-organizer.dailyStudy'],
  // Flashcards' places share its one tab (getting around piece 6): Study, Stats, Make Cards and Custom Study, audited as screens too.
  ['ext:flashcards.study'], ['ext:flashcards.stats'], ['ext:flashcards.generate'], ['ext:flashcards.customStudy'],
  // Budget's places share its one tab (getting around piece 8): Overview, Review, Plan (Limits, Bills, Trends, Reconcile), Net Worth and Goals, Merchants and Rules, Categories, Sync Log and Import / Export, audited as screens too.
  ['ext:budget.openDashboard'], ['ext:budget.openReviewQueue'], ['ext:budget.openPlan'], ['ext:budget.openRecurring'], ['ext:budget.openCashFlow'], ['ext:budget.openReconcile'],
  ['ext:budget.openSubscriptions'], ['ext:budget.openAccounts'], ['ext:budget.openRules'], ['ext:budget.openCategories'], ['ext:budget.openSyncLog'], ['ext:budget.openImportExport'],
  // Concept Lab's places share its one tab (getting around piece 9): a module each of the exam and concept kinds, audited as screens too.
  ['ext:conceptLab.open', 'mcmc-watch'], ['ext:conceptLab.open', 'mack-machinery'], ['ext:conceptLab.open', 'random-variable'],
  // Creations' places share its one tab and its things keep a tab each (getting around piece 10): Characters, Character Studio, Stories, New Story, Tables, Settings, and a character's own tab (its link, as a page opens it), audited as screens too.
  ['ext:textGenerator.openCharacters'], ['ext:textGenerator.newCharacter'], ['ext:textGenerator.openStories'], ['ext:textGenerator.newStory'], ['ext:textGenerator.openTables'], ['ext:textGenerator.openSettings'],
  ['canvas.openAppLink', 'parallx://creations/character?file=ada-lovelace.json'],
  // Tools and Extensions' list and a tool's page are places in one tab (getting around piece 11): a tool's page (its address, as a page link opens it), and the Browser's History page, audited as screens too.
  ['canvas.openAppLink', 'parallx://place/tools/tool?id=parallx.planner'], ['ext:browser.openUrl', 'about:history'],
  // Seeded content (audit-seed.mjs): what an empty workspace never shows.
  ['seed:page'], ['seed:conceptMap'], ['seed:database'], ['seed:study.progress'], ['seed:study.questions'], ['seed:study.questions.ticked'], ['seed:study.newQuiz'], ['seed:study.quiz'], ['seed:study.quiz.results'], ['seed:study.subject'], ['seed:study.unit'], ['seed:study.unit.picker'], ['seed:study.unit.matches'], ['seed:study.papers'], ['seed:study.papers.fileMenu'], ['seed:study.papers.tie'], ['seed:study.plan'], ['seed:study.plan.sheet'], ['seed:study.plan.settings'], ['seed:study.plan.settings.calendar'], ['seed:study.plan.addBreak'], ['seed:study.plan.campaign'], ['seed:study.newSubject'], ['seed:study.plan.replan'], ['seed:flashcards.deck'], ['seed:flashcards.study'], ['seed:imageEditor'], ['seed:imageEditor.generate'], ['seed:imageEditor.masks'], ['seed:imageEditor.masks.subject'], ['seed:plan.masks'], ['seed:plan.masks.words'], ['seed:clipEditor'], ['seed:clipFrames'], ['seed:clipFilm'], ['seed:chat'], ['seed:chat.timing'], ['seed:chat.citation'],
  // Painting Plans (behind the art tools setting, which the seed turns on).
  ['seed:plans'], ['seed:plans.new'], ...['Compose', 'Photo', 'Values', 'Colour', 'Transfer', 'beforeAfter', 'notes', 'myPaints', 'presets', 'board'].map((t) => [`seed:plan.${t}`]),
  // Colour Study: its home, a sheet on the wheel, the mix bench, My Paints, and a sheet with a plan's picture.
  ['seed:colour'], ...['sheet', 'bench', 'paints', 'picture'].map((t) => [`seed:colour.${t}`]),
  // Habits: its four views with habits in them, a habit's form, its goals, one opened, a goal's form, a new one said, and its Settings.
  ...['day', 'week', 'month', 'year', 'form', 'goals', 'goal', 'goal-form', 'goal-new'].map((v) => [`seed:habits.${v}`]), ['ext:habits.settings'],
  // Study's bar over a PDF (Start pressed on Home), last so its session runs under no other screen.
  ['seed:study.bar'],
];
export const EXTS = ['parallx.workspace-graph', 'parallx.budget', 'parallx-community.flashcards', 'parallx.concept-lab', 'parallx-community.media-organizer', 'parallx-community.creations-ai', 'parallx.browser', 'parallx.habits', 'parallx-community.study'];

/** A new app folder and workspace with the files the screens need; `name` keeps two probes apart. */
export async function auditWorkspace(name) {
  const stamp = Date.now();
  const appRoot = path.join(os.tmpdir(), `parallx-${name}-root-${stamp}`);
  const ws = path.join(os.tmpdir(), `parallx-${name}-ws-${stamp}`);
  await fs.mkdir(path.join(appRoot, 'data'), { recursive: true });
  await fs.mkdir(ws, { recursive: true });
  await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
  try { await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* ok */ }
  await fs.writeFile(path.join(ws, 'alpha.md'), '# Alpha\n\nA note.\n');
  await fs.writeFile(path.join(ws, 'reading.pdf'), tinyPdf());
  // A Markdown file, which opens as its page (with Edit Source and the tools' More Actions at its head).
  await fs.writeFile(path.join(ws, 'audit-notes.md'), '# Audit notes\n\nA paragraph with a [link](https://example.com).\n\n- One\n- Two\n');
  // What the document reader would have kept for it, so the PDF view's Reading side has facts and a found table to show.
  await createRequire(import.meta.url)('../../electron/doclingReadings.cjs').keep(appRoot, path.join(ws, 'reading.pdf'), { reading: {
    version: 1, ocr: false, pages: [{ page: 1, width: 612, height: 792, lines: [] }],
    blocks: [{ label: 'caption', page: 1, box: [72, 60, 300, 76], text: 'Table 1: A greeting' }],
    tables: [{ page: 1, box: [72, 80, 300, 140], rows: 1, cols: 1, cells: [{ r: 0, c: 0, rs: 1, cs: 1, text: 'Hello from Parallx' }] }],
  } });
  const seedPre = await seedBeforeLaunch(ws);
  return { appRoot, ws, seedPre };
}

export async function stubNativeDialogs(app) {
  await app.evaluate(({ shell }) => { shell.openExternal = async () => {}; shell.openPath = async () => ''; shell.showItemInFolder = () => {}; }).catch(() => {}); // a hidden run opens nothing on the desktop
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
    dialog.showSaveDialog = async () => ({ canceled: true, filePath: undefined });
    dialog.showMessageBox = async (_w, o) => { const opts = o ?? _w; const n = (opts?.buttons ?? ['OK']).length; return { response: typeof opts?.cancelId === 'number' ? opts.cancelId : n - 1, checkboxChecked: false }; };
    dialog.showOpenDialogSync = () => undefined; dialog.showSaveDialogSync = () => undefined; dialog.showMessageBoxSync = (_w, o) => { const opts = o ?? _w; return typeof opts?.cancelId === 'number' ? opts.cancelId : (opts?.buttons ?? ['OK']).length - 1; };
  }).catch(() => {});
}

export async function openScreen(page, first, args, { seedScreens, stuckDialogs = [] }) {
  const open = () => page.evaluate(() => { const l = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getClientRects().length && !e.classList.contains('parallx-notification')); const seen = l.length > 0 && l.at(-1).dataset.auditSeen === '1'; for (const e of l) e.dataset.auditSeen = '1'; return { any: l.length > 0, seen }; });
  await open();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // Escape on a page can itself ask something (End this quiz?): such a dialog, new since the presses, has had no Escape of its own yet.
  const now = await open();
  if (now.any && !now.seen) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
  const stuck = await page.evaluate(() => {
    const dialog = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getClientRects().length && !e.classList.contains('parallx-notification')).pop();
    if (!dialog) return null;
    const where = document.activeElement && dialog.contains(document.activeElement) ? 'the focus inside it' : `the focus outside it, on ${document.activeElement?.tagName.toLowerCase() ?? 'nothing'}`;
    // Closed here so the screens after it are the ones audited: from inside, where the dialog hears Escape.
    (dialog.querySelector('button, input, [tabindex]') ?? dialog).focus();
    return `${dialog.getAttribute('aria-label') || (dialog.textContent ?? '').trim().slice(0, 40)}: still open after Escape, with ${where}`;
  });
  if (stuck) {
    stuckDialogs.push(`${stuck} (before ${[first, ...args].join(' ')})`);
    console.log(`[stuck] ${stuck} (before ${[first, ...args].join(' ')})`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
  if (first === 'pdf') return openFile(page, 'reading.pdf');
  if (first === 'markdown') return openFile(page, 'audit-notes.md');
  // The PDF view's panel on its Reading side: how the document was read, and what was found.
  if (first === 'pdf.reading') {
    await openFile(page, 'reading.pdf');
    await page.waitForTimeout(800);
    const pane = page.locator('.pdf-editor-pane:visible').first();
    if (!(await pane.locator('.pdf-side-panel:visible').count())) await pane.locator('button[aria-label="Outline, Pages And Reading"]').click().catch(() => {});
    await pane.locator('.pdf-side-panel-header .ui-segmented-control__segment', { hasText: 'Reading' }).click().catch(() => {});
    await pane.locator('.pdf-reading table').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
    return;
  }
  if (first === 'boot') return;
  // Start: the empty editor, every tab closed.
  if (first === 'start') { for (let i = 0; i < 12 && await page.evaluate(() => !!document.querySelector('.editor-watermark.hidden')); i++) { await cmd(page, 'workbench.action.closeActiveEditor'); await page.waitForTimeout(200); } return; }
  if (first.startsWith('seed:')) return seedScreens[first]?.();
  const r = await cmd(page, first.replace(/^ext:/, ''), ...args);
  if (r !== true) console.log(`[open] ${first}: ${r}`);
}
