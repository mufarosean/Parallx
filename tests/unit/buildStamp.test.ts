import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error a plain .mjs script with no types
import { BUILD_INPUTS, beginBuild, finishBuild, isBuildCurrent } from '../../scripts/buildStamp.mjs';

let root: string;
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const build = (mode = 'development') => {
  const inputs = beginBuild(root);
  write('dist/renderer/main.js', 'built');
  write('dist/renderer/main.css', 'built');
  finishBuild(root, inputs, mode);
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'build-stamp-'));
  write('src/main.ts', 'one');
  write('src/ui/kit.ts', 'kit');
  write('package.json', '{}');
  write('node_modules/.package-lock.json', '{}');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('a launch builds only when the build is not of the code on disk', () => {
  it('has nothing to build right after a build', () => {
    expect(isBuildCurrent(root)).toBe(false);
    build();
    expect(isBuildCurrent(root)).toBe(true);
  });

  const changes: [string, () => void][] = [
    ['a file is edited', () => write('src/main.ts', 'one, longer')],
    ['a file changes but keeps its size', () => { write('src/main.ts', 'two'); fs.utimesSync(path.join(root, 'src/main.ts'), 1, 1); }],
    ['a file is added', () => write('src/ui/new.ts', 'new')],
    ['a file is deleted', () => fs.rmSync(path.join(root, 'src/ui/kit.ts'))],
    ['a file is renamed', () => fs.renameSync(path.join(root, 'src/ui/kit.ts'), path.join(root, 'src/ui/kit2.ts'))],
    ['a package is installed', () => write('node_modules/.package-lock.json', '{"a":1}')],
    ['a built file is missing', () => fs.rmSync(path.join(root, 'dist/renderer/main.css'))],
    ['a built file was cut short', () => write('dist/renderer/main.js', 'bu')],
    ['a build started and never finished', () => { beginBuild(root); }],
    ['the stamp is unreadable', () => write('dist/.build-stamp.json', '{')],
    ['the last build was a production one', () => build('production')],
  ];
  it.each(changes)('builds when %s', (_name, change) => {
    build();
    change();
    expect(isBuildCurrent(root)).toBe(false);
  });

  it('builds again when a file changed while the last build ran', () => {
    const inputs = beginBuild(root);
    write('src/main.ts', 'edited during the build');
    write('dist/renderer/main.js', 'built');
    finishBuild(root, inputs, 'development');
    expect(isBuildCurrent(root)).toBe(false);
  });

  it('watches every script the build imports', () => {
    const scripts = ['build.mjs', ...[...fs.readFileSync('scripts/build.mjs', 'utf8').matchAll(/^import .* from '\.\/(.+?)'/gm)].map((m) => m[1])];
    for (const name of scripts) expect(BUILD_INPUTS).toContain(`scripts/${name}`);
  });
});
