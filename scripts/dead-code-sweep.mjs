// Dead-code sweep: `npm run sweep` (node scripts/dead-code-sweep.mjs [section]).
//
// Lists, by name, what the code base holds and nothing uses:
//
//   files     a file in src/ that nothing the app starts from reaches
//   services  a service that is registered and that nothing asks for
//   commands  a command registered by hand that no code, menu, key or
//             manifest names, so no one can run it
//   exports   an export in src/ that no file references, its own included
//   testOnly  an export or a method in src/ that only tests reference
//   members   a method of a class in src/ named nowhere else
//   ext       a top-level function, class or const in ext/ or electron/
//             referenced nowhere, its own file included
//   settings  a setting a manifest declares that no code reads by its key
//             or last segment, or a bound schema whose config field nothing
//             outside the settings code reads
//   css       a stylesheet nothing imports, and a class no code names
//
// A hit is a candidate, not a verdict: a name reached only through a
// string, a computed key or the extension API shows up here too. Read the
// file before deleting. A system whose parts all name each other shows up
// under services, or not at all when it asks for its own: ask what starts it.
// Exported types are left out on purpose: an unused exported interface costs
// nothing and most of them are the shape of a public object.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Repo-relative, '/'-separated on every platform, so the patterns below read the same on Windows. */
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'vendor']);
const SKIP_FILES = [/\.d\.ts$/, /\.generated\.ts$/, /ext\/study\/main\.js$/, /readability\.js$/, /\/test\//];

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => e.name.endsWith(x)) && !SKIP_FILES.some((re) => re.test(rel(p)))) out.push(p);
  }
  return out;
}

// Block comments only where they start a token, so a glob like `**/*.md`
// inside a string does not swallow code up to the next `*/`.
const stripComments = (s) =>
  s.replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

const at = (dir, ...exts) => walk(path.join(ROOT, dir), exts);
const srcFiles = at('src', '.ts');
const extFiles = at('ext', '.js');
const electronFiles = at('electron', '.cjs', '.mjs', '.js');
const allFiles = [...srcFiles, ...at('tests', '.ts', '.mjs', '.js'), ...extFiles, ...electronFiles, ...at('scripts', '.mjs', '.cjs', '.js'), ...at('electron', '.html')];
// What study's source is bundled from, and the extensions' manifests, name things too.
const alsoNaming = [...walk(path.join(ROOT, 'ext'), ['.json', '.css']), path.join(ROOT, 'ext/study/main.js')].filter((p) => fs.existsSync(p));

const raw = new Map(allFiles.map((p) => [p, fs.readFileSync(p, 'utf8')]));
const code = new Map([...raw].map(([p, s]) => [p, stripComments(s)]));
const isTest = (p) => rel(p).startsWith('tests/');

// Every name once over: name -> file -> how often. Each question after is a lookup.
const names = new Map();
for (const [p, t] of [...code, ...alsoNaming.map((p) => [p, fs.readFileSync(p, 'utf8')])]) {
  for (const m of t.matchAll(/[A-Za-z_$][\w$]*/g)) {
    let by = names.get(m[0]);
    if (!by) names.set(m[0], (by = new Map()));
    by.set(p, (by.get(p) ?? 0) + 1);
  }
}
/** How often a name is used: in its own file, elsewhere in the app, in tests. */
function uses(name, own) {
  const n = { own: 0, app: 0, tests: 0 };
  for (const [p, count] of names.get(name) ?? []) n[p === own ? 'own' : isTest(p) ? 'tests' : 'app'] += count;
  return n;
}
const appText = [...code].filter(([p]) => !isTest(p)).map(([, t]) => t).join('\n') + alsoNaming.map((p) => fs.readFileSync(p, 'utf8')).join('\n');

const report = { files: [], services: [], commands: [], exports: [], testOnly: [], members: [], ext: [], settings: [], css: [] };

// ── files: what the app starts from, and everything it imports from there ──
{
  const build = fs.readFileSync(path.join(ROOT, 'scripts/build.mjs'), 'utf8');
  const resolve = (from, spec) => {
    const base = spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : undefined;
    if (!base) return undefined;
    return [base, base.replace(/\.js$/, '.ts'), `${base}.ts`, path.join(base, 'index.ts')].find((p) => raw.has(p));
  };
  const reached = new Set();
  const go = (p) => {
    if (reached.has(p)) return;
    reached.add(p);
    for (const m of code.get(p).matchAll(/(?:from|import|require|URL)\s*\(?\s*['"]([^'"]+)['"]/g)) { const to = resolve(p, m[1]); if (to) go(to); }
  };
  const named = (p) => build.includes(rel(p));
  for (const p of srcFiles) if (named(p)) go(p);
  for (const p of [...extFiles, ...electronFiles]) go(p);
  for (const p of srcFiles) if (!reached.has(p)) report.files.push(`${rel(p)} (${raw.get(p).split('\n').length} lines)`);
}

// ── services ──
for (const f of srcFiles) {
  for (const m of code.get(f).matchAll(/\bconst (I[A-Z]\w+)\s*(?::[^=]+)?=\s*createServiceIdentifier/g)) {
    const id = m[1];
    const asked = new RegExp(`\\b(?:get|tryGet|getService|service)\\s*(?:<[^;]*?>)?\\(\\s*(?:\\w+\\.)?${id}\\b|@${id}\\b`);
    if (!asked.test(appText)) report.services.push(`${rel(f)}: ${id}`);
  }
}

// ── commands: registered in code, offered nowhere ──
{
  const manifest = [...raw].filter(([p]) => /manifest\.ts$|parallx-manifest\.json$/.test(rel(p))).map(([, t]) => t).join('\n') + alsoNaming.filter((p) => p.endsWith('.json')).map((p) => fs.readFileSync(p, 'utf8')).join('\n');
  for (const f of srcFiles) {
    for (const m of code.get(f).matchAll(/registerCommand\(\s*'([\w.-]+)'/g)) {
      if (manifest.includes(`'${m[1]}'`) || manifest.includes(`"${m[1]}"`)) continue;
      const said = appText.split(`'${m[1]}'`).length + appText.split(`"${m[1]}"`).length + appText.split(`\`${m[1]}\``).length - 3;
      if (said <= 1) report.commands.push(`${rel(f)}: ${m[1]}`);
    }
  }
}

// ── exports, members ──
const EXPORT_DECL = /^export\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(function\*?|class|const|let|var|enum)\s+([A-Za-z_$][\w$]*)/gm;
const MEMBER = /^ {2}(?:public\s+|static\s+|override\s+)*(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_]\w*)\s*(?:<[^>\n]*>)?\([^\n]*\{\s*(?:$|.*\}$)/gm;
const KEYWORDS = new Set(['constructor', 'if', 'for', 'while', 'switch', 'return', 'function', 'catch', 'dispose']);
for (const f of srcFiles) {
  const own = code.get(f);
  for (const [, kind, name] of own.matchAll(EXPORT_DECL)) {
    if (name.length < 3) continue;
    const n = uses(name, f);
    if (n.app > 0 || n.own > 1) continue;
    (n.tests > 0 ? report.testOnly : report.exports).push(`${rel(f)}: ${kind} ${name}`);
  }
  if (!/\bclass\s/.test(own)) continue;
  for (const [, name] of own.matchAll(MEMBER)) {
    if (KEYWORDS.has(name)) continue;
    const n = uses(name, f);
    if (n.app > 0 || n.own > 1) continue;
    (n.tests > 0 ? report.testOnly : report.members).push(`${rel(f)}: method ${name}`);
  }
}

const TOP_DECL = /^(?:export\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
for (const f of [...extFiles, ...electronFiles]) {
  for (const [, name] of code.get(f).matchAll(TOP_DECL)) {
    if (name.length < 3) continue;
    const n = uses(name, f);
    if (n.own + n.app + n.tests <= 1) report.ext.push(`${rel(f)}: ${name}`);
  }
}

// ── settings ──
// A manifest key is read by its full string or its last segment. A bound
// schema (aiSettings) reads a field of the unified config instead, so the
// field its `read` names is what must be used outside the settings code.
const MANIFEST_KEY = /^\s*'([a-z][\w-]*(?:\.[\w-]+)+)':\s*\{/gm;
const SCHEMA_ENTRY = /\bkey:\s*'([a-z][\w-]*(?:\.[\w-]+)+)'[\s\S]*?read:\s*\(\w+\)\s*=>\s*\w+(?:\.\w+)*\.(\w+)/g;
const declared = [];
for (const [f, t] of raw) {
  if (/SettingsSchemas\.ts$/.test(rel(f))) for (const m of t.matchAll(SCHEMA_ENTRY)) declared.push({ key: m[1], field: m[2], where: f });
  if (/manifest\.ts$/.test(rel(f)) || /^ext\/[^/]+\/main\.js$/.test(rel(f))) for (const m of t.matchAll(MANIFEST_KEY)) declared.push({ key: m[1], where: f });
}
for (const { key, field, where } of declared) {
  const word = field ?? key.slice(key.lastIndexOf('.') + 1);
  let reads = 0;
  for (const [p, n] of names.get(word) ?? []) {
    if (p === where || isTest(p) || (field && rel(p).includes('/aiSettings/'))) continue;
    reads += n;
  }
  if (!field && reads === 0) for (const [p, t] of code) if (p !== where && !isTest(p) && (t.includes(`'${key}'`) || t.includes(`"${key}"`))) reads++;
  if (reads === 0) report.settings.push(`${key}${field ? ` (field ${field})` : ''} (declared in ${rel(where)})`);
}

// ── css: a class is named whole, or built from a stem ending in '-' ──
const stems = new Set([...appText.matchAll(/[A-Za-z][\w-]{4,}(?=\$\{)|[A-Za-z][\w-]*-(?=['"`])|[A-Za-z][\w-]{4,}(?=['"`]\s*\+)/g)].map((m) => m[0]).filter((t) => !/^(parallx|ui|px)-?$/.test(t)));
// Classes other people's code puts on the page: highlighting, the code editor, the PDF reader, the page editor's tables.
const THEIRS = /^(hljs|cm|ProseMirror|tiptap|katex)-|^(canvasWrapper|annotationLayer|xfaLayer|textLayer|linkAnnotation|selectedCell|resize-cursor|tableWrapper|column-resize-handle)$/;
const cssWords = new Set(appText.match(/[A-Za-z_][\w-]*/g));
for (const f of walk(path.join(ROOT, 'src'), ['.css'])) {
  const base = path.basename(f);
  const text = fs.readFileSync(f, 'utf8');
  if (!appText.includes(base) && !walk(path.join(ROOT, 'src'), ['.css']).some((o) => o !== f && fs.readFileSync(o, 'utf8').includes(base))) { report.css.push(`${rel(f)}: the whole file`); continue; }
  const gone = [...new Set([...text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/:not\([^)]*\)/g, '').matchAll(/\.([A-Za-z][\w-]*)(?=[^{}]*\{)/g)].map((m) => m[1]))]
    .filter((c) => !cssWords.has(c) && !THEIRS.test(c) && ![...stems].some((s) => c.startsWith(s)));
  if (gone.length) report.css.push(`${rel(f)}: ${gone.map((c) => `.${c}`).join(' ')}`);
}

const only = process.argv[2];
for (const [section, lines] of Object.entries(report)) {
  if (only && only !== section) continue;
  console.log(`\n## ${section} (${lines.length})`);
  for (const line of lines.sort()) console.log(line);
}
