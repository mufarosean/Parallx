import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error a plain .mjs script with no types
import { staleDependencies } from '../../scripts/ensure-deps.mjs';

describe('a launch installs what a pull added', () => {
  it('finds nothing to install in this checkout', () => {
    expect(staleDependencies()).toEqual([]);
  });
  it('names a shelf library that is not installed', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deps-'));
    const out = staleDependencies(dir) as string[];
    expect(out).toContain('matter-js (not installed)');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it('every launcher runs it before the build', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    expect(pkg.scripts.start).toMatch(/^node scripts\/prelaunch\.mjs && /);
    expect(pkg.scripts.dev).toMatch(/^node scripts\/prelaunch\.mjs && /);
    expect(fs.readFileSync('scripts/Parallx.vbs', 'utf8')).toContain('cmd /c node scripts/prelaunch.mjs && ');
    const prelaunch = fs.readFileSync('scripts/prelaunch.mjs', 'utf8');
    const install = prelaunch.indexOf('\ninstallStaleDependencies();');
    const build = prelaunch.indexOf("await import('./build.mjs')");
    expect(install).toBeGreaterThan(-1);
    expect(build).toBeGreaterThan(install);
  });
});
