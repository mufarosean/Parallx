// check.mjs: the app's checks, said in a few lines.
//
//   node scripts/check.mjs            what the change can break: the typecheck, the ratchets
//                                     and compliance tests, and the unit tests that import or
//                                     name a changed file (changed since origin/dev, plus
//                                     uncommitted)
//   node scripts/check.mjs --all      the typecheck, every unit test, and the build
//   node scripts/check.mjs --base X   changed since X instead of origin/dev
//
// One line for each check that passes. For one that fails: the test's name, its file and
// line, and what it expected; the whole output is kept in a file, not printed. A failed test
// is run again alone first: one that then passes is flaky, and is written to
// tests/flaky-tests.json. The rules are in tests/README.md; the work is in check-lib.mjs.
// Started through node itself, never a shell, so it runs on Windows and Linux alike.
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { PRINT_BUDGET, logRun, resultsDir, runCommand, runVitest, selectTests } from './check-lib.mjs';
import { staleDependencies } from './ensure-deps.mjs';

const root = path.resolve(import.meta.dirname, '..').replace(/^([a-z]):/, (_m, d) => `${d.toUpperCase()}:`);
const args = process.argv.slice(2);
const all = args.includes('--all');
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'origin/dev';
const tsc = path.join(root, 'node_modules/typescript/bin/tsc');
const git = (...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const names = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

let failed = 0;
let printed = 0;
const say = (text) => { console.log(text); printed += text.length + 1; };
const report = (r) => { say(r.lines.join('\n')); if (!r.ok) failed++; return r; };

// The machine first: packages a pull added and nobody installed fail tests that have nothing
// to do with the change (three of them on 2026-12-21, in a container installed from an older commit).
const stale = staleDependencies();
if (stale.length) {
  const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', env: { ...process.env, ONNXRUNTIME_NODE_INSTALL_CUDA: process.env.ONNXRUNTIME_NODE_INSTALL_CUDA ?? 'skip' } });
  const left = staleDependencies();
  if (left.length) { say(`FAILED  Packages match package.json: ${left.slice(0, 8).join(', ')}${left.length > 8 ? ` and ${left.length - 8} more` : ''}\n    npm install did not put it right${r.status ? ` (exit ${r.status})` : ''}; nothing below can be trusted until it does.`); failed++; }
  else say(`fixed   Packages: ${stale.length} were not what package.json asks for; installed`);
} else say('passed  Packages match package.json');

report(runCommand({ root, name: 'Typecheck (the app)', cmd: [tsc, '--noEmit'] }));
report(runCommand({ root, name: 'Typecheck (the tests)', cmd: [tsc, '-p', 'tsconfig.test.json'] }));
if (all) {
  report(runVitest({ root, name: 'Unit tests (all)', args: ['run'] }));
  report(runCommand({ root, name: 'Build', cmd: [path.join(root, 'scripts/build.mjs')] }));
} else {
  const changed = [...new Set([
    ...names(git('diff', '--name-only', `${base}...HEAD`)),
    ...names(git('diff', '--name-only', 'HEAD')),
    ...names(git('ls-files', '--others', '--exclude-standard')),
  ])];
  const pick = selectTests(root, changed);
  if (pick.everything) report(runVitest({ root, name: `Unit tests (all: ${pick.everything})`, args: ['run'] }));
  else {
    report(runVitest({ root, name: 'Ratchets and compliance', args: ['run', 'Ratchet', 'Compliance', 'referenceDocs'] }));
    const picked = [...pick.related, ...pick.named];
    if (!picked.length) say(`nothing no changed code under src, ext, electron, scripts or tests/unit since ${base}`);
    else report(runVitest({ root, name: `Unit tests for the ${pick.related.length} changed file${pick.related.length === 1 ? '' : 's'}${pick.named.length ? ` and ${pick.named.length} that name one` : ''}`, args: ['related', '--run', '--passWithNoTests', ...picked] }));
  }
}
if (failed) say(`    whole outputs: ${path.relative(root, resultsDir(root))}`);
if (printed > PRINT_BUDGET) say(`LEAK    this report is ${printed} characters; a check's budget is ${PRINT_BUDGET}. Make what printed too much say less (scripts/check-lib.mjs).`);
logRun(root, { what: all ? 'check --all' : 'check', printed, ok: !failed, whole: true });
process.exit(failed ? 1 : 0);
