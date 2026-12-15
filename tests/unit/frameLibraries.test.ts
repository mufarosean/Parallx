import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { FRAME_LIBRARIES, frameLibraryPackages, frameLibraryTags, parseFrameLibraries } from '../../src/ui/frameLibraries';
import { parseMiniApp } from '../../src/ui/answerFormApp';
import { SANDBOX_CSP, buildSandboxDocument } from '../../src/ui/sandboxedHtml';

const require = createRequire(import.meta.url);
const main = require('../../electron/frameLibraries.cjs') as { PACKAGES: string[]; serveFrameLibrary(p: string): Promise<Response> };
const bridge = require('../../electron/sandboxFrameBridge.cjs') as { SANDBOX_CSP: string };

describe('the libraries an app may use', () => {
  it('the main process serves exactly the shelf\'s packages, and every file on the shelf is installed', () => {
    expect([...main.PACKAGES].sort()).toEqual(frameLibraryPackages());
    for (const lib of Object.values(FRAME_LIBRARIES)) {
      for (const f of [...(lib.scripts ?? []), ...(lib.styles ?? []), ...Object.values(lib.imports ?? {}).filter((v) => !v.endsWith('/'))]) {
        expect(existsSync(path.join('node_modules', f)), f).toBe(true);
      }
    }
  });

  it('a use: line names libraries; unknown names are left out; the document loads them before the app', () => {
    const app = parseMiniApp('title: Synth\nuse: tone, three, nope, tone\n<button>Play</button>');
    expect(app?.libs).toEqual(['tone', 'three']);
    expect(parseFrameLibraries('')).toEqual([]);
    const doc = buildSandboxDocument('<p id="me">x</p>', '', { libs: app!.libs });
    const map = doc.indexOf('type="importmap"'), tone = doc.indexOf('parallx-frame://lib/tone/build/Tone.js'), body = doc.indexOf('id="me"');
    expect(map).toBeGreaterThan(-1); expect(tone).toBeGreaterThan(map); expect(body).toBeGreaterThan(tone);
    expect(frameLibraryTags(['katex'])).toContain('<link rel="stylesheet" href="parallx-frame://lib/katex/dist/katex.min.css">');
    expect(buildSandboxDocument('<p>x</p>', '')).not.toContain('src="parallx-frame://lib');
  });

  it('the frame policy allows the shelf and nothing else from outside, in both copies', () => {
    expect(SANDBOX_CSP).toBe(bridge.SANDBOX_CSP);
    expect(SANDBOX_CSP).toContain("script-src 'unsafe-inline' 'unsafe-eval' parallx-frame://lib");
    expect(SANDBOX_CSP).toContain("connect-src 'none'");
  });

  it('serves a shelf file with any-origin access, and nothing outside a shelf package', async () => {
    const ok = await main.serveFrameLibrary('/gsap/dist/gsap.min.js');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(ok.headers.get('Content-Type')).toContain('javascript');
    for (const bad of ['/lodash/index.js', '/gsap/../../package.json', '/gsap/%2e%2e/%2e%2e/package.json', '/gsap', '/gsap/nope.js']) {
      expect((await main.serveFrameLibrary(bad)).status, bad).toBe(404);
    }
  });

  it('the skill that writes apps names every library on the shelf', () => {
    const skill = readFileSync('src/built-in/chat/skills/build-mini-app.md', 'utf8');
    for (const name of Object.keys(FRAME_LIBRARIES)) expect(skill, name).toContain(`- \`${name}\``);
  });
});
