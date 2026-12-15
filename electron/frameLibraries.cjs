// frameLibraries.cjs — serves the libraries a sandboxed app may use, at
// parallx-frame://lib/<package>/<file>, from the installed package.
//
// Only the packages on the shelf (src/ui/frameLibraries.ts; a test keeps the
// two in step) and only files inside them. Responses allow any origin: the
// frame's origin is opaque, and a module import needs the header.

const path = require('node:path');
const fs = require('node:fs/promises');

const PACKAGES = ['canvas-confetti', 'chart.js', 'd3', 'gsap', 'katex', 'matter-js', 'p5', 'three', 'tone'];

const TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json' };

const _roots = new Map();
function packageRoot(name) {
  if (!_roots.has(name)) {
    let root = null;
    try { root = path.dirname(require.resolve(`${name}/package.json`)); } catch { root = path.join(__dirname, '..', 'node_modules', name); }
    _roots.set(name, root);
  }
  return _roots.get(name);
}

/** The response for a lib URL's path (`/<package>/<file>`), or a 404. */
async function serveFrameLibrary(pathname) {
  const parts = decodeURIComponent(pathname).replace(/^\/+/, '').split('/');
  const pkg = parts.shift();
  if (!PACKAGES.includes(pkg) || !parts.length || parts.some((p) => !p || p === '..' || p === '.')) return new Response('', { status: 404 });
  const root = packageRoot(pkg);
  const file = path.join(root, ...parts);
  if (!file.startsWith(root + path.sep)) return new Response('', { status: 404 });
  try {
    const body = await fs.readFile(file);
    return new Response(body, { headers: { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=3600' } });
  } catch { return new Response('', { status: 404 }); }
}

module.exports = { PACKAGES, serveFrameLibrary };
