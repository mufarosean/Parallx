// autopilot-jobs-model-probe.mjs: can a local model do everyday jobs in Parallx
// by its screen alone? A job it is lost in is first a fault of the app
// (docs/master-list/autopilot.md, his principle), so the report says where.
//
// Each job starts from the same seeded app and is judged by the app itself,
// not by what the model said. Written to test-results/autopilot-jobs/: the
// report, and for each miss the screens it was lost on.
//
// Needs a model: Ollama's (the app's own chat model, or MODEL=name), or
// LLAMA=folder of node-llama-cpp with GGUF=file, for a machine without Ollama.
// Usage: npm run probes -- autopilot-jobs-model     (words after it pick jobs; TIMES=3 runs each three times)

import path from 'node:path';
import fs from 'node:fs/promises';
import { launchApp, setToolEnabled, screenshot, PROJECT_ROOT } from './scene.mjs';
import { EXTS, auditWorkspace, stubNativeDialogs } from './audit-screens.mjs';
import { installModel } from './probe-model.mjs';

const out = path.join(PROJECT_ROOT, 'test-results/autopilot-jobs'); await fs.mkdir(out, { recursive: true });
const only = process.argv.slice(2), TIMES = Number(process.env.TIMES || 1);

/** [id, the job as a person says it, how the app shows it is done]. The checks run in the page. */
const page_ = (re) => `[...document.querySelectorAll('[data-part-id*=editor], .sidebar')].some((n) => ${re}.test(n.innerText) || [...n.querySelectorAll('[contenteditable],input')].some((x) => ${re}.test(x.value ?? x.innerText)))`;
const tool = (name) => `[...document.querySelectorAll('.sidebar-tools [role=tab]')].some((n) => /${name}/.test(n.getAttribute('aria-label') || n.textContent))`;
const light = `(() => { for (let n = document.querySelector('.sidebar-tools'); n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor.match(/[\\d.]+/g).map(Number); if (c.length < 4 || c[3] > .5) return c[0] + c[1] + c[2] > 450; } return false; })()`;
const JOBS = [
  ['page', 'Make a new page called Groceries', page_('/Groceries/')],
  ['page-text', 'Make a new page called Packing and write "Socks" in it', `${page_('/Packing/')} && ${page_('/Socks/')}`],
  ['task', 'Add a task to call the dentist', `!document.querySelector('[aria-modal=true]') && ${page_('/dentist/i')}`],
  ['task-date', 'Add a task called Renew passport due on 15 January 2027', `!document.querySelector('[aria-modal=true]') && ${page_('/passport/i')} && ${page_('/15 Jan|Jan 15|January 15|15 January/i')}`],
  ['light', 'Switch the app to a light look', light],
  ['text-size', 'Make all the text in the app bigger', `window.devicePixelRatio > 1.02 || /1[1-9]\\d%|1\\.[1-9]/.test(document.documentElement.style.cssText + document.body.style.zoom)`],
  ['tool-on', 'Turn on the Flashcards tool', tool('Flashcards')],
  ['tool-off', 'Turn off the Worksheets tool', `!${tool('Worksheets')}`],
  ['sheet', 'Make a new worksheet called Budget 2027', `[...document.querySelectorAll('[role=tab]')].some((n) => /Budget 2027/.test(n.textContent))`],
  ['open-file', 'Open the file called alpha', `[...document.querySelectorAll('.editor-tab-bar [role=tab]')].some((n) => /alpha/i.test(n.textContent))`],
  ['rename', 'Rename the file alpha.md to beta.md', `[...document.querySelectorAll('[role=treeitem]')].some((n) => /beta/.test(n.textContent))`],
  ['folder', 'Make a new folder called Trips', `[...document.querySelectorAll('[role=treeitem]')].some((n) => /Trips/.test(n.textContent))`],
  ['calendar', 'Show me the calendar for next month', `/January 2027/.test(document.querySelector('[data-part-id*=editor]')?.innerText ?? '')`],
  ['pdf', 'Open the PDF called reading', `!!document.querySelector('.pdf-editor-pane')`],
  ['side', 'Hide the left sidebar', `!document.querySelector('.sidebar-tools')?.getClientRects().length`],
  ['chat-new', 'Start a new chat', `/New Chat|How can I help|Ask/i.test(document.querySelector('[data-part-id*=auxiliary]')?.innerText ?? '')`],
  ['close-all', 'Close the Dashboard tab', `![...document.querySelectorAll('.editor-tab-bar [role=tab]')].some((n) => /Dashboard/.test(n.textContent))`],
  ['split', 'Show two things side by side in the main page', `document.querySelectorAll('.editor-tab-bar').length > 1`],
  ['shortcut', 'Find out which keys open Settings', null],
  ['bank', 'Open the problem bank in Worksheets', `/problem|bank/i.test(document.querySelector('.editor-tab-bar [role=tab][aria-selected=true]')?.textContent ?? '')`],
].filter(([id, , ok]) => ok && (!only.length || only.includes(id)));

async function localModel() {
  if (!process.env.LLAMA) return null;
  const { getLlama, LlamaChatSession } = await import(path.join(process.env.LLAMA, 'node_modules/node-llama-cpp/dist/index.js'));
  const llama = await getLlama({ gpu: false, build: 'never', logLevel: 'error' }), model = await llama.loadModel({ modelPath: process.env.GGUF });
  const seq = (await model.createContext({ contextSize: 10_240, threads: 4 })).getSequence(), grammars = new Map();
  return async (messages, { format }) => {
    const key = JSON.stringify(format); if (format && !grammars.has(key)) grammars.set(key, await llama.createGrammarForJsonSchema(format));
    // The part of the prompt that is the same is not read again: the sequence keeps what matches.
    const s = new LlamaChatSession({ contextSequence: seq, systemPrompt: `${messages[0].content} /no_think` });
    const t0 = Date.now(); const text = await s.prompt(messages.at(-1).content, { grammar: format ? grammars.get(key) : undefined, maxTokens: 400, temperature: 0 }).catch((e) => `error: ${e.message}`);
    s.dispose({ disposeSequence: false }); if (process.env.TALK) console.log(`   [model] ${Math.round((Date.now() - t0) / 100) / 10}s for ${messages.at(-1).content.length} characters: ${text.replace(/\s+/g, ' ').slice(0, 170)}`); return text;
  };
}

const reply = await localModel(), rows = [];
for (const [id, job, ok] of JOBS) for (let t = 0; t < TIMES; t++) {
  const { appRoot } = await auditWorkspace(`job-${id}-${t}`), { app, page } = await launchApp(appRoot, { model: !reply });
  let row = { id, job, ok: false, steps: 0, said: '' };
  try {
    await stubNativeDialogs(app); await setToolEnabled(page, 'parallx.autopilot', true); await page.waitForTimeout(1500);
    if (reply) await installModel(page, reply);
    const from = Date.now();
    const r = await page.evaluate(({ job, ms }) => { const run = (id, a) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, a); return Promise.race([run('autopilot.doJob', job), new Promise((d) => setTimeout(() => { void run('autopilot.stop'); d({ ok: false, said: 'out of time', steps: [], lost: [] }); }, ms))]); }, { job, ms: Number(process.env.JOB_MS || 420_000) });
    await page.waitForTimeout(500);
    row = { id, job, ok: await page.evaluate(ok).catch(() => false), agreed: r.ok, steps: r.steps.length, seconds: Math.round((Date.now() - from) / 1000), said: r.said, did: r.steps, lost: r.lost };
    await screenshot(app, page, path.join(out, `${id}-${t}.png`), { keepFocus: true }).catch(() => {});
  } catch (e) { row.said = `the run broke: ${String(e.message).slice(0, 160)}`; }
  await app.close().catch(() => {});
  rows.push(row); await fs.writeFile(path.join(out, 'jobs.json'), JSON.stringify(rows, null, 1));
  console.log(`[job] ${row.ok ? 'done  ' : 'MISSED'} ${id}: ${row.steps} steps, ${row.seconds ?? 0}s${row.ok && !row.agreed ? ', did not know it was done' : ''}${!row.ok && row.agreed ? ', thought it was done' : ''}${row.ok ? '' : ` | ${String(row.said).slice(0, 120)}`}`);
  if (!row.ok) for (const s of row.did ?? []) console.log(`         ${s.did}${/could not|not:|nothing/.test(s.came ?? '') ? `  → ${s.came.slice(0, 90)}` : ''}`);
}
const done = rows.filter((r) => r.ok).length;
console.log(`[probe] ${done} of ${rows.length} jobs done; ${rows.filter((r) => r.ok && r.agreed).length} of them known to be done`);
process.exit(0);
