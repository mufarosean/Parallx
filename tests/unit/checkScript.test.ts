// How the checks report and choose (scripts/check-lib.mjs, scripts/probes.mjs,
// scripts/token-report.mjs): a failure is said in its own few lines, a change that can break
// any test runs them all, every probe has a place in the map, and a leak is told apart from
// a file read on purpose.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pathToFileURL } from 'node:url';

// The scripts are plain .mjs with no types: loaded by path, as node loads them.
const script = (name: string): Promise<any> => import(/* @vite-ignore */ pathToFileURL(path.resolve(import.meta.dirname, '../../scripts', name)).href);
const { failuresOf, recordFlaky, selectTests } = await script('check-lib.mjs');
const { allProbes, areasOfFile, areasOfProbe, isHelper, whyHisMachine } = await script('probes.mjs');
const { LEAK, measure } = await script('token-report.mjs');

let dir: string;
const write = (file: string, text: string): void => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('a failed unit test, as the check says it', () => {
  it('gives the file, the line, the name and the first line of the message, and nothing of a passing test', () => {
    const report = { testResults: [
      { name: path.join(dir, 'tests/unit/a.test.ts'), status: 'failed', assertionResults: [
        { status: 'passed', fullName: 'a works', failureMessages: [] },
        { status: 'failed', fullName: 'a adds', failureMessages: [`AssertionError: expected 2 to be 3\n    at ${path.join(dir, 'tests/unit/a.test.ts')}:7:5\n    at runner.js:1:1`] },
      ] },
      { name: path.join(dir, 'tests/unit/b.test.ts'), status: 'failed', message: '\nError: Cannot find module x', assertionResults: [] },
    ] };
    expect(failuresOf(report, dir)).toEqual([
      { file: 'tests/unit/a.test.ts', line: 7, name: 'a adds', message: 'AssertionError: expected 2 to be 3' },
      { file: 'tests/unit/b.test.ts', line: null, name: '(the file did not load)', message: 'Error: Cannot find module x' },
    ]);
  });

  it('a flaky test is written down once, and counted when it comes back', () => {
    const t = { file: 'tests/unit/a.test.ts', name: 'a adds', message: 'm' };
    recordFlaky(dir, [t], 'Unit tests');
    const list = recordFlaky(dir, [t], 'Unit tests');
    expect(list.tests).toHaveLength(1);
    expect(list.tests[0].times).toBe(2);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'tests/flaky-tests.json'), 'utf8')).tests[0].name).toBe('a adds');
  });
});

describe('which unit tests a change runs', () => {
  beforeEach(() => {
    write('src/ui/kit.ts', '');
    write('src/theme/px-tokens.css', '');
    write('package.json', '{}');
    write('tests/unit/tokens.test.ts', "fs.readFileSync('src/theme/px-tokens.css')");
    write('tests/unit/lazy.test.ts', "await import('../../src/ui/kit')");
    write('tests/unit/other.test.ts', "import '../../src/else/thing'");
  });

  it('a stylesheet runs the tests that read it by name', () => {
    expect(selectTests(dir, ['src/theme/px-tokens.css'])).toEqual({ everything: '', related: [], named: ['tests/unit/tokens.test.ts'] });
  });

  it('code goes to the runner for its importers, and a test that loads it by name is added', () => {
    expect(selectTests(dir, ['src/ui/kit.ts'])).toEqual({ everything: '', related: ['src/ui/kit.ts'], named: ['tests/unit/lazy.test.ts'] });
  });

  it('a change that can break any test runs them all: the packages, the settings, the setup, the checks themselves', () => {
    for (const f of ['package.json', 'package-lock.json', 'vitest.config.ts', 'tsconfig.test.json', 'tests/unit/setup/domGeometry.ts', 'scripts/check-lib.mjs']) {
      expect(selectTests(dir, [f, 'src/ui/kit.ts']).everything, f).toBe(`${f} changed`);
    }
  });

  it('more than 40 changed files run them all', () => {
    const many = Array.from({ length: 41 }, (_v, i) => { write(`src/many/f${i}.ts`, ''); return `src/many/f${i}.ts`; });
    expect(selectTests(dir, many).everything).toBe('41 files changed');
  });

  it('a file that is gone, or outside the code, asks for nothing', () => {
    expect(selectTests(dir, ['src/gone.ts', 'docs/x.md'])).toEqual({ everything: '', related: [], named: [] });
  });
});

describe('the probe map', () => {
  it('every file in tests/probes is in an area, is a helper, or is marked as needing his machine', () => {
    const lost = (allProbes as string[]).filter((n) => !isHelper(n) && !areasOfProbe(n).length && !whyHisMachine(n));
    expect(lost).toEqual([]);
  });

  it('a change is led to its own tool, and the frame is not every tool', () => {
    expect(areasOfFile('ext/study/src/plan.js')).toEqual(['study']);
    expect(areasOfFile('src/built-in/worksheet/sheetFile.ts')).toEqual(['worksheets']);
    expect(areasOfFile('src/ui/kit.ts')).toEqual(['frame']);
    expect(areasOfProbe('sheet-file-probe.mjs')).toEqual(['worksheets']);
  });
});

describe('the token report', () => {
  const row = (o: unknown): string => JSON.stringify(o);
  const call = (id: string, command: string): string => row({ type: 'assistant', message: { id: `m${id}`, usage: { input_tokens: 1, cache_read_input_tokens: 10, output_tokens: 2 }, content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
  const result = (id: string, size: number): string => row({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'x'.repeat(size) }] } });

  it('a program that printed too much is a leak; a file read on purpose is not', () => {
    const m = measure([call('1', 'npx vitest run'), result('1', LEAK + 1), call('2', 'cat docs/big.md; ls node_modules'), result('2', LEAK + 1), call('3', 'node scripts/check.mjs'), result('3', 200)].join('\n'));
    expect(m.leaks.map((l: { ask: string }) => l.ask)).toEqual(['npx vitest run']);
    expect(m.total).toBe(2 * LEAK + 202);
    expect(m.tokens).toMatchObject({ replies: 3, input: 3, cacheRead: 30, output: 6 });
  });

  it('counts the whole unit suite each time it was run, and not one file of it', () => {
    const m = measure([call('1', 'cd app && npm run check:all'), result('1', 10), call('2', 'npx vitest run'), result('2', 10), call('3', 'npx vitest run tests/unit/a.test.ts'), result('3', 10), call('4', "cat > notes.md <<'EOF' npm run check:all EOF"), result('4', 10)].join('\n'));
    expect(m.suite).toBe(2);
  });
});
