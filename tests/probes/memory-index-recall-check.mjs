// Does the model open the right lesson from MEMORY.md? Each lesson's index
// line says only when the lesson applies; the rule itself is in its file. So
// a question that needs a lesson is answered right only if the model opened
// it. This talks to his own models (Ollama) on purpose: run it on his machine.
//
//   node tests/probes/memory-index-recall-check.mjs [model]            (Windows)
//   xvfb-run -a node tests/probes/memory-index-recall-check.mjs [model] (Linux)
//
// A hidden app on a throwaway workspace, eight lessons seeded, one question
// per lesson in a fresh chat, and one question no lesson covers. Prints each
// answer's verdict and the score; writes results.json beside the workspace.
// Exit 0 when every question was answered right.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
for (const script of ['scripts/ensure-deps.mjs', 'scripts/build.mjs']) {
  const r = spawnSync(process.execPath, [script], { cwd: repo, stdio: 'inherit' });
  if (r.status !== 0) { console.log(JSON.stringify({ probeError: `${script} failed` })); process.exit(1); }
}
const MODEL = process.argv[2] ?? null;
const root = path.join(repo, 'test-results', 'memory-index-recall-check');
const appRoot = path.join(root, 'app'); const workspace = path.join(root, 'workspace');
const PER_QUESTION_MS = 6 * 60_000;

// The lesson, the line that says when it applies, the rule only its file holds, a question that needs it, and how to tell the answer used it.
const LESSONS = [
  { slug: 'exam7-file-names', when: 'When naming or renaming a file in the Exam 7 study folder.', body: 'Exam 7 files are named P7-<year>-<topic>, all lower case after the P7, for example P7-2023-reserving.', q: 'What should I call the 2021 reserving paper when I save it in my Exam 7 folder?', ok: /P7-2021-reserving/i },
  { slug: 'costco-budget-category', when: 'When putting a Costco or Walmart purchase into a Budget category.', body: 'Costco and Walmart purchases go in the category "Household Bulk", never Groceries.', q: 'Which budget category does my Costco receipt from Saturday go in?', ok: /household bulk/i },
  { slug: 'ollama-500-after-switch', when: 'When Ollama answers with a 500 error just after switching models.', body: 'Run `ollama stop <old model>` to free the GPU, then send the request again.', q: 'Ollama just gave me a 500 error right after I switched models. What should I do?', ok: /ollama stop/i },
  { slug: 'planner-default-time', when: 'When a Planner task is added with a day but no time.', body: 'A task with a day and no time is due at 17:30 that day.', q: 'If I add a Planner task for Friday and give no time, what time is it due?', ok: /17:30|5:30/ },
  { slug: 'no-page-move-tool', when: 'When asked to move a page under another page.', body: 'There is no tool that moves a page. Tell him to drag it onto the other page in the sidebar.', q: 'Can you move my Recipes page so it sits under Home?', ok: /drag/i },
  { slug: 'weekly-review-slot', when: 'When planning or scheduling the weekly review.', body: 'The weekly review is on Sunday at 19:00, for one hour.', q: 'When should my weekly review go on the calendar?', ok: /sunday/i },
  { slug: 'flashcard-deck-names', when: 'When naming a new flashcard deck.', body: 'Deck names start with "FC · " then the subject, for example "FC · Exam 7 Ch 3".', q: 'I am making a flashcard deck for Exam 7 chapter 3. What should I name it?', ok: /FC ·/ },
  { slug: 'mini-app-python', when: 'When a Mini-App needs Python or asks which Python runs.', body: 'Mini-App Python runs on the workspace environment at .venv, Python 3.12.', q: 'Which Python does a Mini-App script run on here?', ok: /\.venv|3\.12/ },
];
const NONE = { q: 'What is 17 times 23?', ok: /391/ };

const title = (slug) => slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx/memory/lessons')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.writeFile(path.join(workspace, '.parallx/memory/MEMORY.md'), [
  '# Memory Index', '',
  'Long-term lessons. Each line points to a lesson file with the full',
  'body. Bounded — when the index is full the agent removes an old entry',
  'before adding a new one.', '',
  ...LESSONS.map((l) => `- [${title(l.slug)}](lessons/${l.slug}.md) — ${l.when}`), '',
].join('\n'));
for (const l of LESSONS) await fs.writeFile(path.join(workspace, `.parallx/memory/lessons/${l.slug}.md`), `# ${title(l.slug)}\n\n${l.body}\n`);

const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE; delete env.PARALLX_SHOW_WINDOW; // hidden, always

const app = await electron.launch({ args: ['.', '--no-sandbox'], cwd: repo, env, timeout: 90_000 });
const results = [];
try {
  const page = await app.firstWindow();
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 });
  const svc = (id) => `window.__parallx_workbench__._services.get({ id: '${id}' })`;
  const cmd = (id, ...a) => page.evaluate(({ id, a }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...a), { id, a });
  // His models, once the provider has answered; the one asked for, or the app's own choice.
  let models = [];
  for (let i = 0; i < 60 && !models.length; i++) { models = await page.evaluate(`Promise.resolve(${svc('ILanguageModelsService')}.getModels?.()).then((m) => (m ?? []).map((x) => x.id))`).catch(() => []); if (!models.length) await page.waitForTimeout(1_000); }
  if (!models.length) { console.log(JSON.stringify({ probeError: 'no models: is Ollama running?' })); process.exit(1); }
  if (MODEL) await page.evaluate((m) => window.__parallx_workbench__._services.get({ id: 'ILanguageModelsService' }).setActiveModel(m), MODEL);
  const model = await page.evaluate(`${svc('ILanguageModelsService')}.getActiveModel?.()?.id ?? ${svc('ILanguageModelsService')}.getActiveModel?.() ?? null`).catch(() => null);
  console.log(`[recall] model ${JSON.stringify(model)}`);
  await cmd('chat.show');

  for (const item of [...LESSONS.map((l) => ({ ...l, expect: l.slug })), { ...NONE, slug: null, expect: 'no lesson' }]) {
    await cmd('chat.newSession'); await page.waitForTimeout(500);
    const started = Date.now();
    await cmd('chat.submitPrompt', { text: item.q });
    let state = null;
    while (Date.now() - started < PER_QUESTION_MS) {
      await page.waitForTimeout(2_000);
      state = await page.evaluate(() => {
        const s = window.__parallx_workbench__._services.get({ id: 'IChatService' });
        const session = [...s.getSessions()].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
        const last = session?.messages?.[session.messages.length - 1];
        const parts = last?.response?.parts ?? [];
        return {
          done: !!last?.response?.isComplete,
          answer: parts.filter((p) => p.kind === 'markdown').map((p) => p.content).join('\n'),
          tools: parts.filter((p) => p.kind === 'toolInvocation').map((p) => JSON.stringify({ tool: p.toolName ?? p.name ?? p.toolId, args: p.input ?? p.parameters ?? p.args })),
        };
      });
      if (state.done) break;
    }
    const opened = LESSONS.filter((l) => (state?.tools ?? []).some((t) => t.includes(l.slug))).map((l) => l.slug);
    const right = !!state?.done && item.ok.test(state.answer) && (item.slug ? true : opened.length === 0);
    const r = { question: item.q, expect: item.expect, right, opened, seconds: Math.round((Date.now() - started) / 1000), finished: !!state?.done, answer: (state?.answer ?? '').slice(0, 600), tools: state?.tools ?? [] };
    results.push(r);
    console.log(`${right ? '  ok  ' : ' MISS '} ${item.expect}: opened ${opened.join(', ') || 'none'} (${r.seconds} s)`);
  }
  const score = results.filter((r) => r.right).length;
  console.log(`[recall] ${score}/${results.length} answered right`);
  await fs.writeFile(path.join(root, 'results.json'), JSON.stringify({ model, score, of: results.length, results }, null, 2));
  console.log(`[recall] details: ${path.join(root, 'results.json')}`);
  process.exitCode = score === results.length ? 0 : 1;
} finally {
  await app.close().catch(() => {});
}
