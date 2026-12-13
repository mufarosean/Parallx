// check.mjs: the app's checks, said in a few lines.
//
//   node scripts/check.mjs            what the change can break: the typecheck, the ratchets
//                                     and compliance tests, and the unit tests that import a
//                                     changed file (changed since origin/dev, plus uncommitted)
//   node scripts/check.mjs --all      the typecheck, every unit test, and the build
//   node scripts/check.mjs --base X   changed since X instead of origin/dev
//
// One line for each check that passes; for one that fails, only the lines that say what
// failed. The whole suite prints about 190 KB when it passes, and that is not worth reading.
// Started through node itself, never a shell, so it runs on Windows and Linux alike.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..').replace(/^([a-z]):/, (_m, d) => `${d.toUpperCase()}:`);
const args = process.argv.slice(2);
const all = args.includes('--all');
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'origin/dev';
const tsc = path.join(root, 'node_modules/typescript/bin/tsc');
const vitest = path.join(root, 'node_modules/vitest/vitest.mjs');
const git = (...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const names = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

let failed = 0;
function run(name, cmd) {
  const started = Date.now();
  const r = spawnSync(process.execPath, cmd, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, CI: '1', FORCE_COLOR: '0', NO_COLOR: '1' } });
  const took = `${Math.round((Date.now() - started) / 1000)} s`;
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '');
  const tally = out.split('\n').filter((l) => /^\s*(Test Files|Tests)\s/.test(l)).map((l) => l.trim().replace(/\s+/g, ' ')).join(', ');
  if (r.status === 0) { console.log(`passed  ${name} (${took}${tally ? `; ${tally}` : ''})`); return; }
  failed++;
  const keep = out.split('\n').filter((l) => /error TS|FAIL|AssertionError|Error:|×|✗|expected|Unhandled|originated|stale|grew|gained|builds more|copied/.test(l)).slice(0, 60);
  console.log(`FAILED  ${name} (${took}${tally ? `; ${tally}` : ''})${r.error ? ` ${r.error.message}` : ''}`);
  console.log((keep.length ? keep : out.trim().split('\n').slice(-25)).map((l) => `    ${l.trimEnd()}`).join('\n'));
}

run('Typecheck (the app)', [tsc, '--noEmit']);
run('Typecheck (the tests)', [tsc, '-p', 'tsconfig.test.json']);
if (all) {
  run('Unit tests (all)', [vitest, 'run', '--reporter=dot']);
  run('Build', [path.join(root, 'scripts/build.mjs')]);
} else {
  run('Ratchets and compliance', [vitest, 'run', '--reporter=dot', 'Ratchet', 'Compliance', 'referenceDocs']);
  const changed = [...new Set([
    ...names(git('diff', '--name-only', `${base}...HEAD`)),
    ...names(git('diff', '--name-only', 'HEAD')),
    ...names(git('ls-files', '--others', '--exclude-standard')),
  ])].filter((f) => /^(src|ext|tests\/unit)\/.*\.(ts|tsx|js|mjs|cjs|json)$/.test(f) && fs.existsSync(path.join(root, f)));
  if (!changed.length) console.log(`nothing  no changed code under src, ext or tests/unit since ${base}`);
  else if (changed.length > 40) run(`Unit tests (all: ${changed.length} files changed)`, [vitest, 'run', '--reporter=dot']);
  else run(`Unit tests for the ${changed.length} changed file${changed.length === 1 ? '' : 's'}`, [vitest, 'related', '--run', '--reporter=dot', '--passWithNoTests', ...changed]);
}
process.exit(failed ? 1 : 0);
