import { describe, expect, it } from 'vitest';
import { createMiniAppPython, needsAllow, pythonKey, pythonParts, type MiniAppPythonRunner } from '../../src/built-in/chat/rendering/miniAppPython';
import { NO_PYTHON_HERE } from '../../src/ui/answerFormApp';
import { buildSandboxDocument } from '../../src/ui/sandboxedHtml';

const SRC = `title: Fit
<script type="text/python" data-name="fit">
reply({"n": len(INPUT["xs"])})
</script>
<script type='text/python'>print("main")</script>
<script>parallx.python.run('fit', { xs: [1] })</script>`;

/** A runner that "runs" by replying what the test says, through the same events the service fires. */
function fakeRunner(enabled: boolean, out: { stdout?: string; stderr?: string; exitCode?: number }) {
  const data: ((c: { runId: string; channel: 'stdout' | 'stderr'; chunk: string }) => void)[] = [];
  const exits: ((e: { runId: string; exitCode: number; error: null }) => void)[] = [];
  const ran: { path: string; args: readonly string[] }[] = [];
  const runner: MiniAppPythonRunner = {
    isEnabled: enabled,
    async runScript(path, args = []) {
      ran.push({ path, args });
      // Output and the end arrive before runScript resolves, as a fast script's can.
      for (const f of data) { if (out.stdout) f({ runId: 'r1', channel: 'stdout', chunk: out.stdout }); if (out.stderr) f({ runId: 'r1', channel: 'stderr', chunk: out.stderr }); }
      for (const f of exits) f({ runId: 'r1', exitCode: out.exitCode ?? 0, error: null });
      return { ok: true, handle: { runId: 'r1' } };
    },
    async cancelRun() {},
    onDidRunData: (f) => { data.push(f); return { dispose: () => data.splice(data.indexOf(f), 1) }; },
    onDidRunExit: (f) => { exits.push(f); return { dispose: () => exits.splice(exits.indexOf(f), 1) }; },
  };
  return { runner, ran };
}
const written = new Map<string, string>();
const files = { root: () => 'file:///ws', writeFile: async (u: string, c: string) => { written.set(u, c); } };
const KEY = pythonKey(pythonParts(SRC));

describe('a mini-app\'s own Python', () => {
  it('finds each part by name, a nameless one as main', () => {
    const parts = pythonParts(SRC);
    expect([...parts.keys()]).toEqual(['fit', 'main']);
    expect(parts.get('fit')).toContain('reply({"n"');
  });
  it('asks once per block, keeps that through code changes, and never for an app with no Python', () => {
    expect(needsAllow(SRC, {})).toBe(true);
    expect(needsAllow(SRC, { python: true })).toBe(false);
    expect(needsAllow(SRC.replace('len(', 'sum(len('), { python: true })).toBe(false);
    expect(needsAllow(SRC.replace('len(', 'sum(len('), { python: KEY })).toBe(false); // an older block keeps the code key it was allowed with
    expect(needsAllow('title: X\n<p>no python</p>', {})).toBe(false);
  });
  it('runs only what he allowed, in a workspace with Python on', async () => {
    const { runner, ran } = fakeRunner(true, { stdout: 'x' });
    await expect(createMiniAppPython(runner, files, () => SRC, () => undefined).run('fit', {})).rejects.toThrow(/Allow Python…/);
    await expect(createMiniAppPython(fakeRunner(false, {}).runner, files, () => SRC, () => KEY).run('fit', {})).rejects.toThrow(/Python is off/);
    await expect(createMiniAppPython(runner, files, () => SRC, () => KEY).run('nope', {})).rejects.toThrow(/no Python part named "nope"/);
    expect(ran).toHaveLength(0);
  });
  it('writes the part and its input in the workspace, runs it, and resolves to its last reply', async () => {
    const { runner, ran } = fakeRunner(true, { stdout: 'working\n\x1e{"n": 1}\nmore\n\x1e{"n": 3}\n' });
    const py = createMiniAppPython(runner, files, () => SRC, () => KEY);
    expect(await py.run('fit', { xs: [1, 2, 3] })).toEqual({ n: 3 });
    expect(ran[0].path).toBe(`.parallx/tmp/mini-apps/${KEY}-fit.py`);
    expect(ran[0].args).toEqual([`.parallx/tmp/mini-apps/${KEY}-fit.input.json`]);
    expect(written.get(`file:///ws/.parallx/tmp/mini-apps/${KEY}-fit.py`)).toMatch(/^import json[\s\S]*def reply[\s\S]*reply\(\{"n": len/);
    expect(JSON.parse(written.get(`file:///ws/.parallx/tmp/mini-apps/${KEY}-fit.input.json`)!)).toEqual({ xs: [1, 2, 3] });
  });
  it('a failed part rejects with the end of its error output', async () => {
    const { runner } = fakeRunner(true, { stderr: 'Traceback\n  line 2\nZeroDivisionError: division by zero\n', exitCode: 1 });
    await expect(createMiniAppPython(runner, files, () => SRC, () => KEY).run('fit', {})).rejects.toThrow(/ZeroDivisionError/);
  });
  it('the frame has parallx.python, and says why where it cannot run', () => {
    expect(buildSandboxDocument('<p>x</p>', '', { connect: true })).toContain("ask('parallxPython'");
    expect(NO_PYTHON_HERE).toMatch(/Allow Python…/);
  });
});
