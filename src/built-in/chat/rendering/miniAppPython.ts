// miniAppPython.ts — a Mini-App's own Python, run on his machine.
//
// An app may carry Python in its source, each part in a
// `<script type="text/python" data-name="fit">` element (the browser leaves
// it alone). On a page, Allow Python… on the block shows him that code; once
// he allows it, `parallx.python.run('fit', input)` runs the part in the
// workspace's own Python environment (pythonEnvService, the one the
// Notebook and the chat's Python tools use: his packages, his GPU) and
// resolves to what it replied. He allows a block once ("I should
// only need to allow it once on a mini-app"); later
// changes to its code are his own edits or ones he approved in the chat
// (mini_app_update), so they do not ask again. Nothing runs where Python is off for the
// workspace, and nothing runs in a chat answer, a tab or a widget.

import { escapeHtml } from '../../../ui/format.js';
import { htmlFragment } from '../../../ui/answerForms.js';
import { showDialog } from '../../../ui/dialog.js';
import type { FramePythonSource } from '../../../ui/sandboxedHtml.js';

export const ALLOW_PYTHON = 'Allow Python…';
const ALLOW_PYTHON_COMMAND = 'chat.miniApp.allowPython';

/** What the run service gives (IPythonEnvService). */
export interface MiniAppPythonRunner {
  readonly isEnabled: boolean;
  runScript(scriptPath: string, args?: readonly string[]): Promise<{ ok: boolean; handle?: { runId: string }; error?: string }>;
  cancelRun(runId: string): Promise<void>;
  readonly onDidRunData: (fn: (c: { runId: string; channel: 'stdout' | 'stderr'; chunk: string }) => void) => { dispose(): void };
  readonly onDidRunExit: (fn: (e: { runId: string; exitCode: number; error: { code: string; message: string } | null }) => void) => { dispose(): void };
}

/** Where the scripts are written (the workspace's first folder) and how. */
export interface MiniAppPythonFiles {
  readonly root: () => string | null;
  writeFile(uri: string, content: string): Promise<void>;
}

const PART = /<script\b[^>]*\btype\s*=\s*["']text\/python["'][^>]*>([\s\S]*?)<\/script>/gi;
const NAME = /\bdata-name\s*=\s*["']([\w-]+)["']/i;

/** The app's Python parts by name (a part with no data-name is `main`). */
export function pythonParts(src: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of String(src ?? '').matchAll(PART)) {
    const name = NAME.exec(m[0].slice(0, m[0].indexOf('>') + 1))?.[1] ?? 'main';
    out.set(name, m[1].replace(/^\n/, ''));
  }
  return out;
}

/** A key for exactly this code (FNV-1a over every part): names the files a run writes. */
export function pythonKey(parts: ReadonlyMap<string, string>): string {
  const text = JSON.stringify([...parts].sort(([a], [b]) => a.localeCompare(b)));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `py-${(h >>> 0).toString(16)}-${text.length}`;
}

/** Whether the block's app has Python and he has not allowed the block yet (an older block keeps a code key: that is allowed too). */
export function needsAllow(src: string, config: Readonly<Record<string, unknown>>): boolean {
  return pythonParts(src).size > 0 && !config.python;
}

/** Read input, give `reply`: what each part runs under. The reply is the last line that starts with the record separator. */
const PREAMBLE = `import json as _pj, sys as _ps
INPUT = _pj.load(open(_ps.argv[1], encoding="utf-8")) if len(_ps.argv) > 1 else None
def reply(value):
    _ps.stdout.write("\\n\\x1e" + _pj.dumps(value) + "\\n"); _ps.stdout.flush()
`;
const MARK = '\x1e';

/** `parallx.python` for a block: runs a part, once allowed, and resolves to its reply (null when it gave none). */
export function createMiniAppPython(runner: MiniAppPythonRunner, files: MiniAppPythonFiles, srcOf: () => string, allowedOf: () => unknown): FramePythonSource {
  return {
    async run(name, input) {
      const parts = pythonParts(srcOf());
      const code = parts.get(name);
      if (code === undefined) throw new Error(parts.size ? `This app has no Python part named "${name}".` : 'This app has no Python.');
      if (!allowedOf()) throw new Error('This app\'s Python is not allowed yet. Use Allow Python… on its block; it shows you the code first.');
      if (!runner.isEnabled) throw new Error('Python is off for this workspace. Turn it on in Settings, under Python.');
      const root = files.root();
      if (!root) throw new Error('No workspace folder is open.');
      const key = pythonKey(parts);
      const rel = `.parallx/tmp/mini-apps/${key}-${name}`;
      await files.writeFile(`${root}/${rel}.py`, PREAMBLE + code);
      await files.writeFile(`${root}/${rel}.input.json`, JSON.stringify(input ?? null));

      // Listen before starting: a fast script's output can arrive before runScript resolves.
      const out = new Map<string, { stdout: string; stderr: string }>();
      const ended = new Map<string, { exitCode: number; error: { message: string } | null }>();
      let wake: (() => void) | null = null;
      const subs = [
        runner.onDidRunData((c) => { const o = out.get(c.runId) ?? { stdout: '', stderr: '' }; o[c.channel] += c.chunk; out.set(c.runId, o); }),
        runner.onDidRunExit((e) => { ended.set(e.runId, e); wake?.(); }),
      ];
      try {
        const started = await runner.runScript(`${rel}.py`, [`${rel}.input.json`]);
        if (!started.ok || !started.handle) throw new Error(started.error ?? 'The Python could not start.');
        const id = started.handle.runId;
        while (!ended.has(id)) await new Promise<void>((r) => { wake = r; });
        const exit = ended.get(id)!;
        const o = out.get(id) ?? { stdout: '', stderr: '' };
        if (exit.exitCode !== 0 || exit.error) {
          const tail = o.stderr.trim().split('\n').slice(-6).join('\n');
          throw new Error(exit.error?.message ?? (tail || `The Python stopped (exit ${exit.exitCode}).`));
        }
        const line = o.stdout.split('\n').reverse().find((l) => l.startsWith(MARK));
        return line ? JSON.parse(line.slice(1)) : null;
      } finally { for (const s of subs) s.dispose(); }
    },
  };
}

/** Allow Python…: show him every part, and on Allow keep the key for exactly this code. */
export function openAllowPython(appTitle: string, src: string, allow: () => void): void {
  const parts = pythonParts(src);
  if (!parts.size) return;
  const dialog = showDialog({
    id: 'chat.miniApp.python',
    title: 'Allow Python',
    description: `${appTitle} runs this Python on your computer, in this workspace's Python, with your files and your rights. You are asked once for this block.`,
    primary: { label: 'Allow', icon: 'check', command: ALLOW_PYTHON_COMMAND },
    onClose: () => { _allow = null; },
  });
  dialog.body.replaceChildren(htmlFragment([...parts].map(([name, code]) =>
    `<p class="px-af-block__hint">${escapeHtml(name)}</p><pre class="px-af-block__source" tabindex="0" aria-label="Python part ${escapeHtml(name)}">${escapeHtml(code)}</pre>`).join('')));
  _allow = () => { dialog.close(); allow(); };
}

let _allow: (() => void) | null = null;
/** The dialog's Allow (a command, as the kit's dialog buttons are). */
export const ALLOW_PYTHON_COMMAND_ID = ALLOW_PYTHON_COMMAND;
export function allowShownPython(): void { const a = _allow; a?.(); }
