// check-lib.mjs: what every check of the app shares (scripts/check.mjs, the stop hook,
// scripts/probes.mjs). Written 2026-12-21 on his order: testing must not eat tokens, lose
// quality or ignore a failure.
//
//   - A run's whole output goes to a file. What is printed is one line for a pass, and for a
//     failure only the test's name, its file and line, and what it expected.
//   - A failed test is run again alone before anyone looks into it. Fails again: real.
//     Passes: flaky, written to tests/flaky-tests.json and said aloud. Never skipped.
//   - Every run is added to a ledger (seconds, bytes printed), so a check that starts to
//     print too much shows in `npm run tokens`.
//
// Its behaviour is tested: tests/unit/checkScript.test.ts.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** A check that prints more than this when it fails, or more than a line when it passes, is leaking. */
export const PRINT_BUDGET = 3000;
const MAX_FAILURES_SHOWN = 12;
const MAX_FILES_RERUN = 20;
const clean = (text) => String(text ?? '').replace(/\x1b\[[0-9;]*m/g, '');
const rel = (root, file) => path.relative(root, file).split(path.sep).join('/');
const today = () => new Date().toISOString().slice(0, 10);

/** Where full outputs and the ledger are kept: inside .git, so never in the working tree and never committed. */
export function resultsDir(root) {
  let dir;
  try { dir = path.resolve(root, execFileSync('git', ['rev-parse', '--git-dir'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), 'parallx-check'); }
  catch { dir = path.join(root, 'test-results', 'check'); }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** One line in the ledger for a run of anything. */
export function logRun(root, row) {
  try { fs.appendFileSync(path.join(resultsDir(root), 'runs.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), ...row })}\n`); } catch { /* a read-only checkout */ }
}
export function readRuns(root) {
  try { return fs.readFileSync(path.join(resultsDir(root), 'runs.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}

/** The failed tests in a vitest JSON report: file, line, name, and the first line of what went wrong. */
export function failuresOf(report, root) {
  const out = [];
  for (const f of report?.testResults ?? []) {
    const file = rel(root, f.name);
    const bad = (f.assertionResults ?? []).filter((a) => a.status === 'failed');
    for (const a of bad) {
      const text = clean(a.failureMessages?.[0] ?? '');
      const at = text.replace(/\\/g, '/').match(new RegExp(`${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+)`));
      out.push({ file, line: at ? Number(at[1]) : a.location?.line ?? null, name: a.fullName ?? a.title, message: text.split('\n')[0].slice(0, 300) });
    }
    if (f.status === 'failed' && !bad.length) out.push({ file, line: null, name: '(the file did not load)', message: clean(f.message).split('\n').find((l) => l.trim())?.trim().slice(0, 300) ?? '' });
  }
  return out;
}
const key = (t) => `${t.file}\n${t.name}`;

/** Adds tests that failed in a run and passed alone to the list he reads. Returns the list. */
export function recordFlaky(root, tests, where) {
  const file = path.join(root, 'tests', 'flaky-tests.json');
  let list = { tests: [] };
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first one */ }
  for (const t of tests) {
    const had = list.tests.find((x) => x.file === t.file && x.name === t.name);
    if (had) { had.last = today(); had.times = (had.times ?? 1) + 1; had.message = t.message; }
    else list.tests.push({ file: t.file, name: t.name, first: today(), last: today(), times: 1, where, message: t.message });
  }
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`); } catch { /* read-only */ }
  return list;
}

/**
 * Runs vitest with its results written to a file. `args` is what follows `vitest` (`run`, or
 * `related --run a.ts`). Returns what failed, what was flaky, and the few lines to print.
 */
export function runVitest({ root, name, args, timeout, rerun = true, outDir = resultsDir(root) }) {
  const vitest = path.join(root, 'node_modules/vitest/vitest.mjs');
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
  const env = { ...process.env, CI: '1', FORCE_COLOR: '0', NO_COLOR: '1' };
  const started = Date.now();
  const once = (tag, cmd) => {
    const json = path.join(outDir, `${slug}${tag}.json`);
    const log = path.join(outDir, `${slug}${tag}.log`);
    fs.rmSync(json, { force: true });
    const left = timeout ? Math.max(1000, timeout - (Date.now() - started)) : undefined;
    const r = spawnSync(process.execPath, [vitest, ...cmd, '--reporter=json', `--outputFile=${json}`], { cwd: root, encoding: 'utf8', timeout: left, maxBuffer: 512 * 1024 * 1024, env });
    const text = clean(`${r.stdout ?? ''}\n${r.stderr ?? ''}`);
    try { fs.writeFileSync(log, text); } catch { /* read-only */ }
    let report = null;
    try { report = JSON.parse(fs.readFileSync(json, 'utf8')); } catch { /* the runner died before it could write */ }
    return { status: r.status, error: r.error, text, report, log };
  };

  const first = once('', args);
  const total = first.report?.numTotalTests ?? null;
  let failures = first.report ? failuresOf(first.report, root) : [];
  let flaky = [];
  // The runner itself failed (no report, or a failure outside any test): say what it printed.
  const broke = first.status !== 0 && !failures.length;
  if (!broke && failures.length && rerun) {
    const files = [...new Set(failures.map((f) => f.file))];
    if (files.length <= MAX_FILES_RERUN) {
      const again = once('-alone', ['run', ...files]);
      if (again.report) {
        const still = new Set(failuresOf(again.report, root).map(key));
        // A file that did not load the second time fails every test in it.
        const dead = new Set(failuresOf(again.report, root).filter((f) => f.name === '(the file did not load)').map((f) => f.file));
        flaky = failures.filter((f) => !still.has(key(f)) && !dead.has(f.file));
        failures = failures.filter((f) => still.has(key(f)) || dead.has(f.file));
        if (flaky.length) recordFlaky(root, flaky, name);
      }
    }
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  const ok = !broke && !failures.length;
  const lines = [];
  const count = total === null ? '' : `; ${total} test${total === 1 ? '' : 's'}`;
  if (ok) lines.push(`passed  ${name} (${seconds} s${count})`);
  else if (broke) {
    const keep = first.text.split('\n').filter((l) => /FAIL|Error|×|✗|expected|Unhandled/.test(l)).slice(0, 15);
    lines.push(`FAILED  ${name} (${seconds} s)${first.error ? ` ${first.error.message}` : ''}`);
    for (const l of (keep.length ? keep : first.text.trim().split('\n').slice(-15))) lines.push(`    ${l.trimEnd().slice(0, 300)}`);
  } else {
    lines.push(`FAILED  ${name} (${seconds} s; ${failures.length} of ${total} failed, each run again alone and failing still)`);
    for (const f of failures.slice(0, MAX_FAILURES_SHOWN)) { lines.push(`    ${f.file}${f.line ? `:${f.line}` : ''}  ${f.name}`); if (f.message) lines.push(`        ${f.message}`); }
    if (failures.length > MAX_FAILURES_SHOWN) lines.push(`    and ${failures.length - MAX_FAILURES_SHOWN} more, in ${first.log.replace(/\.log$/, '.json')}`);
  }
  for (const f of flaky) lines.push(`FLAKY   ${f.file}  ${f.name}\n        failed in the run, passed alone: ${f.message}\n        written to tests/flaky-tests.json; name it to him, and commit that file`);
  const printed = lines.join('\n');
  logRun(root, { what: name, seconds, tests: total, failed: failures.length, flaky: flaky.length, printed: printed.length, ok });
  return { ok, broke, failures, flaky, total, seconds, lines, printed, log: first.log };
}

/** Any other command (the typecheck, the build): one line for a pass, the error lines for a failure. */
export function runCommand({ root, name, cmd, keep = /error TS|Error:|error:|✘|FAIL/, timeout }) {
  const started = Date.now();
  const r = spawnSync(process.execPath, cmd, { cwd: root, encoding: 'utf8', timeout, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, CI: '1', FORCE_COLOR: '0', NO_COLOR: '1' } });
  const seconds = Math.round((Date.now() - started) / 1000);
  const text = clean(`${r.stdout ?? ''}\n${r.stderr ?? ''}`);
  const ok = r.status === 0;
  const lines = [];
  if (ok) lines.push(`passed  ${name} (${seconds} s)`);
  else {
    const all = text.split('\n').filter((l) => keep.test(l));
    lines.push(`FAILED  ${name} (${seconds} s${all.length > 15 ? `; ${all.length} errors, the first 15` : ''})${r.error ? ` ${r.error.message}` : ''}`);
    for (const l of (all.length ? all.slice(0, 15) : text.trim().split('\n').slice(-15))) lines.push(`    ${l.trimEnd().slice(0, 300)}`);
  }
  const printed = lines.join('\n');
  logRun(root, { what: name, seconds, printed: printed.length, ok });
  return { ok, seconds, lines, printed };
}

// ── Which unit tests a change can break ─────────────────────────────────────
/** A change to one of these can break any test: the whole suite runs. */
const EVERYTHING = [/^package(-lock)?\.json$/, /^vitest\.config\./, /^tsconfig.*\.json$/, /^tests\/unit\/setup\//, /^scripts\/check(-lib)?\.mjs$/];
const CODE = /\.(ts|tsx|js|mjs|cjs)$/;
const WATCHED = /^(src|ext|electron|scripts|tests\/unit)\//;

/**
 * From the changed files: `everything` (why the whole suite must run, or ''), `related`
 * (code for `vitest related`, which follows static imports), and `named` (tests that name a
 * changed file in their text: a stylesheet or manifest read from disk, a dynamic import).
 */
export function selectTests(root, changed) {
  const files = [...new Set(changed)].filter((f) => fs.existsSync(path.join(root, f)));
  const trigger = changed.find((f) => EVERYTHING.some((re) => re.test(f)));
  const watched = files.filter((f) => WATCHED.test(f));
  const related = watched.filter((f) => CODE.test(f));
  if (trigger) return { everything: `${trigger} changed`, related, named: [] };
  if (related.length > 40) return { everything: `${related.length} files changed`, related, named: [] };
  // What a test would have to say to be reading this file: `folder/name` for code, the file's name otherwise.
  const needles = watched.filter((f) => !/^tests\/unit\/.*\.test\.ts$/.test(f)).map((f) => {
    const parts = f.split('/');
    return CODE.test(f) ? `${parts.at(-2)}/${parts.at(-1).replace(CODE, '')}` : parts.at(-1);
  });
  const named = [];
  if (needles.length) {
    const dir = path.join(root, 'tests/unit');
    let tests = [];
    try { tests = fs.readdirSync(dir).filter((n) => n.endsWith('.test.ts')); } catch { /* no tests */ }
    for (const n of tests) {
      let text = '';
      try { text = fs.readFileSync(path.join(dir, n), 'utf8'); } catch { continue; }
      if (needles.some((needle) => text.includes(needle))) named.push(`tests/unit/${n}`);
    }
  }
  return { everything: '', related, named: named.filter((t) => !related.includes(t)) };
}
