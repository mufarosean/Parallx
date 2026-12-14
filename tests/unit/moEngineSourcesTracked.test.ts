// Every module Enhance's Python engine imports from its own folders is a file
// in the repo. An ignore rule once kept seedvr2/src/data out of git: Enhance
// worked on the machine that had the folder and nowhere else.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const repo = path.resolve(__dirname, '../..');
const engine = path.join(repo, 'ext/media-organizer/engine');

function pythonFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__pycache__' ? [] : pythonFiles(p);
    return e.name.endsWith('.py') ? [p] : [];
  });
}

/** Relative imports (`from ..a.b import c`) of one file, as the paths they must resolve to. */
function relativeImports(file: string): { line: string; target: string }[] {
  const out: { line: string; target: string }[] = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*from\s+(\.+)([\w.]*)\s+import\s/.exec(line);
    if (!m) continue;
    let base = path.dirname(file);
    for (let i = 1; i < m[1].length; i++) base = path.dirname(base);
    out.push({ line: line.trim(), target: m[2] ? path.join(base, ...m[2].split('.')) : base });
  }
  return out;
}

describe('Enhance engine sources', () => {
  const files = pythonFiles(engine);

  it('every relative import resolves to a module or package in the folder', () => {
    const missing: string[] = [];
    for (const file of files) {
      for (const imp of relativeImports(file)) {
        if (!fs.existsSync(`${imp.target}.py`) && !fs.existsSync(imp.target)) missing.push(`${path.relative(repo, file)}: ${imp.line}`);
      }
    }
    expect(files.length).toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });

  it('none of them is hidden from git by an ignore rule', () => {
    const rel = files.map((f) => path.relative(repo, f).split(path.sep).join('/'));
    let ignored = '';
    try { ignored = execFileSync('git', ['check-ignore', '--no-index', '--stdin'], { cwd: repo, input: rel.join('\n'), encoding: 'utf8' }); }
    catch (err) { const e = err as { status?: number; stdout?: string }; if (e.status !== 1) throw err; ignored = e.stdout ?? ''; } // 1: none ignored
    expect(ignored.split('\n').filter(Boolean)).toEqual([]);
  });
});
