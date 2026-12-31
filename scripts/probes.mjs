// probes.mjs: the real-app probes a change calls for, run hidden, said in a line each.
//
//   node scripts/probes.mjs                the probes of every area the change touched
//                                          (changed since origin/dev, plus uncommitted)
//   node scripts/probes.mjs --list         only say which those are
//   node scripts/probes.mjs --area study   one area's probes (tests/probes/areas.json)
//   node scripts/probes.mjs sheet-file     probes whose name holds this word
//   --jobs N (2)   how many hidden apps at once     --base X   changed since X
//
// A probe's whole output goes to a file. A pass is one line; a failure is its failed checks.
// A failed probe is run again alone: one that then passes is flaky and is written to
// tests/flaky-tests.json. The app is built first when the code is newer than the build.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PRINT_BUDGET, logRun, recordFlaky, resultsDir, runCommand } from './check-lib.mjs';

const root = path.resolve(import.meta.dirname, '..').replace(/^([a-z]):/, (_m, d) => `${d.toUpperCase()}:`);
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const taken = new Set(['--area', '--jobs', '--base'].flatMap((n) => (argv.includes(n) ? [argv.indexOf(n), argv.indexOf(n) + 1] : [])));
const words = argv.filter((a, i) => !taken.has(i) && !a.startsWith('--'));
const base = flag('--base') ?? 'origin/dev';
const jobs = Math.max(1, Number(flag('--jobs') ?? 2));
const TIMEOUT = 20 * 60_000;

const map = JSON.parse(fs.readFileSync(path.join(root, 'tests/probes/areas.json'), 'utf8'));
const every = fs.readdirSync(path.join(root, 'tests/probes')).filter((n) => !fs.statSync(path.join(root, 'tests/probes', n)).isDirectory());
const matches = (name, patterns) => patterns.some((p) => new RegExp(p).test(name));
export const isHelper = (name) => matches(name, map.helpers);
export const whyHisMachine = (name) => Object.entries(map.hisMachine).find(([p]) => new RegExp(p).test(name))?.[1] ?? '';
export const areasOfProbe = (name) => Object.entries(map.areas).filter(([, a]) => matches(name, a.probes)).map(([k]) => k);
export const areasOfFile = (file) => Object.entries(map.areas).filter(([, a]) => a.paths.some((p) => file.startsWith(p))).map(([k]) => k);
export const allProbes = every;

// Every folder a run makes carries this mark; only a marked one is ever cleared.
const RUN_MARK = '.probe-run';
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** Results older than a week go: each run leaves an app's whole data folder. */
export function clearOldRuns(results, now = Date.now()) {
  for (const name of fs.readdirSync(results)) {
    const mark = path.join(results, name, RUN_MARK);
    try { if (now - fs.statSync(mark).mtimeMs > KEEP_MS) fs.rmSync(path.join(results, name), { recursive: true, force: true }); } catch { /* not a run's */ }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) await main();

async function main() {
  let printed = 0;
  const say = (text) => { console.log(text); printed += text.length + 1; };
  const git = (...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
  const lines = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean);
  const runnable = every.filter((n) => /\.(mjs|cjs)$/.test(n) && !isHelper(n));

  let picked;
  if (words.length) picked = runnable.filter((n) => words.some((w) => n.includes(w)));
  else if (flag('--area')) picked = runnable.filter((n) => areasOfProbe(n).includes(flag('--area')));
  else {
    const changed = [...new Set([...lines(git('diff', '--name-only', `${base}...HEAD`)), ...lines(git('diff', '--name-only', 'HEAD')), ...lines(git('ls-files', '--others', '--exclude-standard'))])];
    const code = changed.filter((f) => /^(src|ext|electron)\//.test(f));
    const areas = [...new Set(code.flatMap(areasOfFile))];
    const unclaimed = code.filter((f) => !areasOfFile(f).length);
    // A probe that was itself changed or added is always run.
    const own = changed.filter((f) => f.startsWith('tests/probes/')).map((f) => path.basename(f));
    picked = runnable.filter((n) => own.includes(n) || areasOfProbe(n).some((a) => areas.includes(a)));
    say(`areas   ${areas.length ? areas.join(', ') : 'none'} (from ${code.length} changed file${code.length === 1 ? '' : 's'})`);
    if (unclaimed.length) say(`unmapped  no area claims ${unclaimed.slice(0, 5).join(', ')}${unclaimed.length > 5 ? ` and ${unclaimed.length - 5} more` : ''}: choose probes by name for these`);
  }
  const away = picked.filter((n) => whyHisMachine(n));
  const here = picked.filter((n) => !whyHisMachine(n));
  if (argv.includes('--list')) {
    for (const n of here) say(`  ${n}`);
    for (const n of away) say(`  ${n} (not here: ${whyHisMachine(n)})`);
    return;
  }
  if (!here.length) { say('nothing no probe to run here'); for (const n of away) say(`not run ${n}: ${whyHisMachine(n)}`); return; }

  // The app loads dist/: code newer than the build means the probes would test the old app.
  const built = (() => { try { return fs.statSync(path.join(root, 'dist/renderer/main.js')).mtimeMs; } catch { return 0; } })();
  const newer = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const p = path.join(dir, e.name); if (e.isDirectory() ? newer(p) : fs.statSync(p).mtimeMs > built) return true; } return false; };
  if (!built || ['src', 'ext'].some((d) => newer(path.join(root, d)))) {
    const b = runCommand({ root, name: 'Build (the code was newer than the build)', cmd: [path.join(root, 'scripts/build.mjs')] });
    say(b.lines.join('\n'));
    if (!b.ok) process.exit(1);
  }

  const out = resultsDir(root);
  fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
  clearOldRuns(path.join(root, 'test-results'));
  const one = (name, tag = '') => new Promise((resolve) => {
    const dir = path.join(root, 'test-results', `${name.replace(/\.(mjs|cjs)$/, '')}${tag}`);
    const file = path.join(root, 'tests/probes', name);
    // A probe starts from nothing: what an earlier run left in its folder is not this run's.
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, RUN_MARK), '');
    // Its temporary files, and its app's: gone when it ends, however it ends.
    const temp = path.join(root, 'test-results', 'probe-temp', path.basename(dir));
    fs.mkdirSync(temp, { recursive: true });
    const cmd = process.platform === 'linux' ? ['xvfb-run', '-a', process.execPath, file, dir] : [process.execPath, file, dir];
    const started = Date.now();
    const child = spawn(cmd[0], cmd.slice(1), { cwd: root, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', TEMP: temp, TMP: temp, TMPDIR: temp } });
    let text = '';
    child.stdout.on('data', (d) => { text += d; });
    child.stderr.on('data', (d) => { text += d; });
    const timer = setTimeout(() => { text += '\nFAIL the probe did not finish in 20 minutes'; child.kill('SIGKILL'); }, TIMEOUT);
    child.on('close', (status) => {
      clearTimeout(timer);
      try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 }); } catch { /* held open: the next run of it starts by clearing */ }
      text = text.replace(/\x1b\[[0-9;]*m/g, '');
      fs.writeFileSync(path.join(out, `probe-${name}${tag}.log`), text);
      const all = text.split('\n');
      const bad = all.filter((l) => /^\s*(FAIL|BREACH|UNCHECKED|✗|×)|\bFAIL\b|Error:|\[probe\] (stopped|failed)/.test(l) && !/^\[agent-proxy\]/.test(l));
      const oks = all.filter((l) => /^\s*(ok|✓|PASS)\b/i.test(l)).length;
      resolve({ name, ok: status === 0, seconds: Math.round((Date.now() - started) / 1000), bad: bad.length ? bad : all.filter((l) => l.trim()).slice(-4), oks });
    });
  });

  const results = [];
  const queue = [...here];
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) results.push(await one(queue.shift())); }));
  results.sort((a, b) => here.indexOf(a.name) - here.indexOf(b.name));
  let failed = 0;
  const flaky = [];
  for (const r of results) {
    if (r.ok) { say(`passed  ${r.name} (${r.seconds} s${r.oks ? `; ${r.oks} checks` : ''})`); logRun(root, { what: `probe ${r.name}`, seconds: r.seconds, ok: true }); continue; }
    const again = await one(r.name, '-alone');
    if (again.ok) {
      flaky.push({ file: `tests/probes/${r.name}`, name: r.bad[0]?.trim().slice(0, 200) ?? '(the probe)', message: 'failed beside other probes, passed alone' });
      say(`FLAKY   ${r.name}: failed once, passed when run again alone\n        ${r.bad[0]?.trim().slice(0, 200) ?? ''}\n        written to tests/flaky-tests.json; name it to him, and commit that file`);
    } else {
      failed++;
      say(`FAILED  ${r.name} (${again.seconds} s; failed twice)`);
      for (const l of again.bad.slice(0, 8)) say(`    ${l.trim().slice(0, 240)}`);
      if (again.bad.length > 8) say(`    and ${again.bad.length - 8} more lines, in ${path.relative(root, path.join(out, `probe-${r.name}-alone.log`))}`);
    }
    logRun(root, { what: `probe ${r.name}`, seconds: r.seconds + again.seconds, ok: again.ok, flaky: again.ok ? 1 : 0 });
  }
  if (flaky.length) recordFlaky(root, flaky, 'probes');
  for (const n of away) say(`not run ${n}: ${whyHisMachine(n)}`);
  const budget = PRINT_BUDGET + 100 * here.length;
  if (printed > budget) say(`LEAK    this report is ${printed} characters; its budget is ${budget}. Make the probe that printed too much say less.`);
  logRun(root, { what: 'probes', printed, ok: !failed, whole: true });
  process.exit(failed ? 1 : 0);
}
