// scripts/ensure-deps.mjs — install what a pull added before the app starts.
//
// The launchers build and start the app; they never ran `npm install`, so a
// package a pull added (the Mini-App library shelf) was missing until someone
// thought to install it, and an app using it failed. Each direct dependency
// in package.json is checked against node_modules and the lockfile's
// version; any missing or different runs one `npm install`. When all match,
// this costs a few milliseconds.
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = existsSync(path.join(root, 'package-lock.json')) ? JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8')) : null;

/** Direct dependencies that are not installed, or installed at another version than the lockfile names. */
export function staleDependencies(dir = root) {
  const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies });
  const optional = new Set(Object.keys(pkg.optionalDependencies ?? {}));
  const out = [];
  for (const name of names) {
    const file = path.join(dir, 'node_modules', name, 'package.json');
    if (!existsSync(file)) { if (!optional.has(name)) out.push(`${name} (not installed)`); continue; }
    const want = lock?.packages?.[`node_modules/${name}`]?.version;
    let have;
    try { have = JSON.parse(readFileSync(file, 'utf8')).version; } catch { have = null; }
    if (want && have && want !== have) out.push(`${name} (${have}, wants ${want})`);
  }
  return out;
}

/** Run one `npm install` when anything is missing or at another version; a failed install ends the process. */
export function installStaleDependencies() {
  const stale = staleDependencies();
  if (stale.length) {
    console.log(`[ensure-deps] installing: ${stale.join(', ')}`);
    const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.status !== 0) { console.error('[ensure-deps] npm install failed; the app may lack a package it needs.'); process.exit(r.status ?? 1); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) installStaleDependencies();
